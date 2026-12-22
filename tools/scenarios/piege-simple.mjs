/**
 * TRP-116 to TRP-118: the GM's own trap, from the trap settings window. GM client, a chest on a temporary scene:
 *  1. « Edit » (TRP-116): on a world actor, the chosen activity's dnd5e sheet, or the actor's when the choice is automatic; the window
 *     follows a change made there; locked, with its reason, for a compendium actor and for its shared world copy; the actor deleted
 *     while the window is open: the window stays.
 *  2. « Create a simple trap » (TRP-117): the empty form says what is missing and saves nothing; « Cancel » leaves no actor nor folder;
 *     the dart (+8 to hit, 2d10 piercing) and the gas (DC 13 Constitution, Poisoned) are typed in, saved, then set off on a token: the
 *     attack's roll is 1d20 + 8 and nothing else, the damage falls only on a hit; the save's DC is 13, the condition stays on a failure
 *     only and has no duration; half damage, damage only.
 * Everything is found by id. Restored: the settings, the viewed scene; the test scene, actors, pack and stores are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const scene = game.scenes.get(args.scene);
  const chest = () => fromUuidSync(args.chest);
  const editor = () => TrapEditor.open.get(args.chest);
  const open = async () => { openTrapEditor(chest()); await until(() => editor()?.rendered && editor().element.querySelector('[data-application-part="simple"]')); await wait(300); return editor(); };
  const $ = selector => editor()?.element.querySelector(selector);
  const change = async (selector, value) => { const el = $(selector); if ( !el ) return false; if ( el.type === "checkbox" ) el.checked = value; else el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true })); await wait(300); return true; };
  const click = async selector => { const el = $(selector); if ( !el ) return false; el.click(); await wait(400); return true; };
  const raw = () => editor().element.textContent.match(/DLO\\.[A-Za-z.]+/g) ?? [];`;

/** Two activities: « Edit » has a choice to follow. */
const TWO = { name: "Dart", type: "feat", system: { activities: {
  dasDart000000000: { _id: "dasDart000000000", type: "damage", name: "One dart", damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } },
  dasDart000000001: { _id: "dasDart000000001", type: "damage", name: "Two darts", damage: { parts: [{ custom: { enabled: true, formula: "10" }, types: ["piercing"] }] } } } } };

/** Setting the chest's trap off on the hero, and what came of it. */
const FIRE = `
  const hero = game.actors.get(args.hero), hp = () => hero.system.attributes.hp.value;
  const fire = async (ready={}) => {
    const { springTrap, resetTrap } = await import(S + "runtime/traps.mjs");
    await resetTrap(chest());
    await hero.deleteEmbeddedDocuments("ActiveEffect", hero.effects.map(e => e.id));
    await hero.update({ "system.attributes.hp.value": 200, ...ready }); await wait(300);
    const known = new Set(game.messages.map(m => m.id)), fresh = () => game.messages.filter(m => !known.has(m.id));
    const fired = await springTrap(chest(), scene.tokens.get(args.token), "open");
    // Settled: no new message and the same hit points for a while.
    let last = "", since = Date.now(); const end = Date.now() + 15000;
    while ( (Date.now() < end) && ((Date.now() - since) < 3000) ) { const now = fresh().length + "|" + hp() + "|" + hero.effects.size; if ( now !== last ) { last = now; since = Date.now(); } await wait(150); }
    const d20 = fresh().flatMap(m => m.rolls).find(r => r.dice[0]?.faces === 20);
    return { fired, d20: d20 ? { formula: d20.formula.replaceAll(" ", ""), total: d20.total, die: d20.dice[0].total } : null, lost: 200 - hp(),
      statuses: [...hero.statuses], lasts: hero.effects.map(e => e.duration?.value ?? null) };
  };`;

const SETUP = `
  const TEST = { "darsh-loot": { test: true } };
  const advanced = game.settings.get("darsh-loot", "advancedTraps");
  await game.settings.set("darsh-loot", "advancedTraps", false);
  const previous = canvas.scene?.id ?? null;
  const known = { actors: game.actors.map(a => a.id), folders: game.folders.map(f => f.id) };
  const scene = await Scene.create({ name: "DAS Loot — simple trap (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, flags: TEST });
  await scene.view();
  for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
  const hero = await Actor.create({ name: "DAS dart target", type: "character", flags: TEST,
    system: { attributes: { hp: { value: 200, max: 200 }, ac: { override: 15 } } } });
  const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 400, y: 400 }]);
  const chestAt = (name, x) => ({ name, shapes: [{ type: "rectangle", x, y: 400, width: 100, height: 100 }],
    behaviors: [{ type: "darsh-loot.container", name, system: { label: name, trap: { enabled: true } } }] });
  const [region] = await scene.createEmbeddedDocuments("Region", [chestAt("Test chest", 500)]);
  const [other] = await scene.createEmbeddedDocuments("Region", [chestAt("Other chest", 800)]);
  return { advanced, previous, known, scene: scene.id, hero: hero.id, token: token.id,
    chest: region.behaviors.contents[0].uuid, other: other.behaviors.contents[0].uuid };`;

const CLEAN = `
  await game.settings.set("darsh-loot", "advancedTraps", args.advanced);
  for ( const a of [...foundry.applications.instances.values()].filter(a => a.element?.classList.contains("dlo-trap-editor")) ) await a.close();
  if ( args.previous ) await game.scenes.get(args.previous)?.view();
  await scene.delete();
  // The bench plays alone: an actor or a folder that was not there is this scenario's.
  await Actor.deleteDocuments(game.actors.filter(a => !args.known.actors.includes(a.id)).map(a => a.id));
  await Folder.deleteDocuments(game.folders.filter(f => (f.type === "Actor") && !args.known.folders.includes(f.id)).map(f => f.id));
  if ( args.pack ) await game.packs.get(args.pack)?.deleteCompendium();
  return true;`;

export default {
  name: "loot — TRP-116 to TRP-118: the GM's own trap, « Edit » and the simple trap",

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => (await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    Object.assign(s, (await ctx.call("run-script", { code: SETUP, waitMs: 30000 }))?.result);
    if ( !ctx.expect(!!s.chest, `the test scene is ready (${JSON.stringify(s.chest)})`) ) return;
    ctx.restore(() => gm(CLEAN));

    // 1. « Edit ».
    Object.assign(s, await gm(`
      const TEST = { "darsh-loot": { test: true } };
      const pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ label: "DAS test simple traps", type: "Actor" });
      const data = { name: "DAS two darts", type: "npc", flags: TEST, items: [args.TWO] };
      const mine = await Actor.create(data), packed = await Actor.create(data, { pack: pack.collection });
      const { makeWorldCopy } = await import(S + "adapter/trap-actor.mjs");
      const copy = await makeWorldCopy(packed);
      return { pack: pack.collection, mine: mine.uuid, packed: packed.uuid, copy: copy.uuid };`, { TWO }));
    const edit = await gm(`
      const actor = await fromUuid(args.mine), item = actor.items.contents[0], sheets = () => ({ actor: actor.sheet.rendered,
        one: item.system.activities.get("dasDart000000000").sheet.rendered, two: item.system.activities.get("dasDart000000001").sheet.rendered });
      await open(); const app = editor();
      const none = !!$('[data-action="editStrike"]');
      app.which = "own"; app.draft = { ...app.draft, actor: args.mine }; await app.render(); await wait(300);
      const tip = $(".dlo-trap-edit-strike")?.dataset.tooltip === game.i18n.localize("DLO.TrapEditor.EditStrike.Tip");
      await click('[data-action="editStrike"]'); await until(() => actor.sheet.rendered); const auto = sheets(); await actor.sheet.close();
      await change('[data-draft="activity"]', "dasDart000000001");
      await click('[data-action="editStrike"]'); await until(() => sheets().two); const chosen = sheets();
      await item.update({ "system.activities.dasDart000000001.name": "Three darts" }); await wait(500);
      const follows = $('[data-draft="activity"]')?.textContent.includes("Three darts");
      await item.system.activities.get("dasDart000000001").sheet.close();
      return { none, tip, auto, chosen, follows, raw: raw() };`);
    ctx.expect(edit && !edit.none && edit.tip && !edit.raw.length, `no « Edit » without a trap chosen; on a world actor it is there, with its tooltip (${JSON.stringify(edit)})`);
    ctx.expect(edit?.auto.actor && !edit.auto.one && !edit.auto.two, `automatic: the actor's sheet (${JSON.stringify(edit?.auto)})`);
    ctx.expect(edit?.chosen.two && !edit.chosen.one && !edit.chosen.actor, `an activity chosen: its own sheet (${JSON.stringify(edit?.chosen)})`);
    ctx.expect(edit?.follows, "the window follows a change made in that sheet");
    const locked = await gm(`
      const out = {};
      for ( const which of ["packed", "copy"] ) {
        editor().draft = { ...editor().draft, actor: args[which], activity: "" }; await editor().render(); await wait(400);
        const button = $('[data-action="editStrike"]');
        out[which] = { disabled: button?.disabled, tip: $(".dlo-trap-edit-strike")?.dataset.tooltip };
      }
      out.packed.right = out.packed.tip === game.i18n.localize("DLO.TrapEditor.EditStrike.Compendium");
      out.copy.right = out.copy.tip === game.i18n.localize("DLO.TrapEditor.EditStrike.Copy");
      return out;`);
    ctx.expect(locked?.packed.disabled && locked.packed.right && locked.copy.disabled && locked.copy.right,
      `a compendium actor and its shared copy: locked, the tooltip says why (${JSON.stringify(locked)})`);
    const gone = await gm(`
      editor().draft = { ...editor().draft, actor: args.mine, disarmDc: 23 }; await editor().render(); await wait(400);
      await (await fromUuid(args.mine)).delete(); await wait(600);
      const out = { open: !!editor()?.rendered, dc: editor()?.draft.disarmDc, button: !!$('[data-action="editStrike"]') };
      await editor()?.close(); return out;`);
    ctx.expect(gone?.open && gone.dc === 23 && !gone.button, `its actor deleted meanwhile: the window stays, with what was typed (${JSON.stringify(gone)})`);

    // 2. « Create a simple trap ».
    const FORM = `
      const own = async () => { await open(); await click('input[name="dlo-which"][value="own"]'); };
      const type = async values => { for ( const [field, value] of Object.entries(values) ) if ( !(await change('[data-simple="' + field + '"]', value)) ) return "no field " + field; return "typed"; };
      const save = async () => { const app = editor(); await app.submit(); return !!(await until(() => !app.rendered, 4000)); };
      const census = () => ({ actors: game.actors.size, folders: game.folders.size });`;
    const empty = await gm(FORM + `
      const before = census();
      await own();
      const offered = !!$('[data-action="newSimple"]');
      await click('[data-action="newSimple"]');
      const shown = { name: $('[data-simple="name"]')?.placeholder, power: !!$('[data-draft="activity"]'), notice: !!$(".dlo-trap-none"), raw: raw(), values: JSON.stringify(editor().simple?.values) };
      const closed = await save();
      const problems = editor()?.element.querySelectorAll(".dlo-simple-problem").length;
      await change('[data-simple="kind"]', "save");
      const fields = { bonus: !!$('[data-simple="bonus"]'), dc: !!$('[data-simple="dc"]'), half: !!$('[data-simple="half"]'), conditions: [...$('[data-simple="condition"]').options].map(o => o.value) };
      await type({ ability: "con", dc: "13", condition: "poisoned" });
      const still = editor().element.querySelectorAll(".dlo-simple-problem").length;
      await click('[data-action="cancel"]'); await until(() => !editor());
      return { offered, shown, closed, problems, fields, still, before, after: census(), actor: chest().system.trap.actor };`);
    ctx.expect(empty?.offered && !empty.shown.raw.length && !empty.shown.power && !empty.shown.notice && empty.shown.name.includes("Test chest"),
      `the form opens, empty, named after the trap (${JSON.stringify(empty?.shown)})`);
    ctx.expect(empty && !empty.closed && empty.problems === 2 && empty.still === 0, `an empty form is not saved, each field says why, until it is right (${JSON.stringify([empty?.closed, empty?.problems, empty?.still])})`);
    ctx.expect(empty && !empty.fields.bonus && empty.fields.dc && empty.fields.half && empty.fields.conditions.includes("poisoned") && !empty.fields.conditions.includes("burning"),
      `a saving throw shows its own fields; dnd5e's conditions only (${JSON.stringify(empty?.fields)})`);
    ctx.expect(empty && JSON.stringify(empty.before) === JSON.stringify(empty.after) && !empty.actor, `« Cancel »: no actor, no folder, the trap unchanged (${JSON.stringify([empty?.before, empty?.after, empty?.actor])})`);

    const make = values => gm(FORM + `
      await chest().update({ "system.trap.actor": null, "system.trap.activity": "" });
      const before = census();
      await own(); await click('[data-action="newSimple"]');
      const typed = await type(args.values);
      const app = editor(), closed = await Promise.all([app.submit(), app.submit()]).then(() => until(() => !app.rendered, 4000));
      const actor = await fromUuid(chest().system.trap.actor ?? "").catch(() => null), item = actor?.items.contents[0];
      return { typed, closed: !!closed, made: game.actors.size - before.actors, uuid: actor?.uuid, name: actor?.name, type: actor?.type, creature: actor?.system.details.type.custom,
        folder: !!actor?.folder?.getFlag("darsh-loot", "trapActors"), owner: actor?.ownership.default, items: actor?.items.size, kinds: item?.system.activities.map(a => a.type), masked: chest().system.trap.masked };`, { values });
    const dart = await make({ kind: "attack", bonus: "+8", formula: "2D10", type: "piercing", name: "DAS dart" });
    ctx.expect(dart?.closed && dart.made === 1 && dart.name === "DAS dart" && dart.type === "npc" && dart.creature === "Trap" && dart.folder && dart.owner === 0 && dart.items === 1
      && dart.kinds.join() === "attack" && !dart.masked, `the dart: « Save », clicked twice, makes one trap actor, chosen, in the folder, no right for players (${JSON.stringify(dart)})`);
    const hits = await gm(FIRE + `
      const low = await fire({ "system.attributes.ac.override": 1 }), high = await fire({ "system.attributes.ac.override": 60 });
      return { low, high };`);
    const attackOk = r => r?.fired && (r.d20?.formula === "1d20+8") && (r.d20.total === r.d20.die + 8);
    ctx.expect(attackOk(hits?.low) && ((hits.low.lost >= 2 && hits.low.lost <= 40) || hits.low.d20.die === 1), `the dart on AC 1: 1d20 + 8, it hits, 2d10 damage (${JSON.stringify(hits?.low)})`);
    ctx.expect(attackOk(hits?.high) && ((hits.high.lost === 0) || hits.high.d20.die === 20), `the dart on AC 60: it misses, no damage (${JSON.stringify(hits?.high)})`);

    const gas = await make({ kind: "save", ability: "con", dc: "13", condition: "poisoned" });
    ctx.expect(gas?.closed && gas.made === 1 && gas.name.includes("Test chest") && gas.kinds.join() === "save", `the gas: one actor, named after the trap (${JSON.stringify(gas)})`);
    const seen = {};
    for ( let i = 0; (i < 12) && !(seen.failed && seen.passed); i++ ) {
      const r = await gm(FIRE + "return fire();");
      const failed = r?.d20?.total < 13, right = !!r?.d20 && (r.statuses.includes("poisoned") === failed) && (r.lost === 0) && r.lasts.every(d => d === null);
      if ( !ctx.expect(right, `the gas, DC 13: ${failed ? "failed, Poisoned with no end" : "saved, nothing"} (${JSON.stringify(r)})`) ) break;
      seen[failed ? "failed" : "passed"] = true;
    }
    ctx.expect(seen.failed && seen.passed, `the gas: a failure and a success both seen (${JSON.stringify(seen)})`);

    const flame = await make({ kind: "save", ability: "dex", dc: "40", formula: "10", type: "fire", half: true });
    const burnt = await gm(FIRE + `const failed = await fire(); const a = (await fromUuid(chest().system.trap.actor)).items.contents[0];
      await a.update({ ["system.activities." + a.system.activities.contents[0].id + ".save.dc.formula"]: "1" });
      return { failed: failed.lost, saved: (await fire()).lost };`);
    ctx.expect(flame?.closed && burnt?.failed === 10 && burnt.saved === 5, `half damage on a success: 10, then 5 (${JSON.stringify(burnt)})`);
    const rock = await make({ kind: "damage", formula: "7", type: "bludgeoning", condition: "prone" });
    const fell = await gm(FIRE + "return fire();");
    ctx.expect(rock?.closed && fell?.lost === 7 && fell.statuses.includes("prone") && !fell.d20, `damage only: 7, Prone, no d20 (${JSON.stringify(fell)})`);
  }
};
