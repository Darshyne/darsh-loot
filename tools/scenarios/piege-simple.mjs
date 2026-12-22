/**
 * TRP-116 to TRP-118: the GM's own trap, from the trap settings window. GM client, a chest on a temporary scene:
 *  1. « Edit » (TRP-116): on a world actor, the chosen activity's dnd5e sheet, or the actor's when the choice is automatic; the window
 *     follows a change made there; locked, with its reason, for a compendium actor and for its shared world copy; the actor deleted
 *     while the window is open: the window stays.
 *  2. « Create a simple trap » (TRP-117): the empty form says what is missing and saves nothing; « Cancel » leaves no actor nor folder;
 *     the dart (+8 to hit, 2d10 piercing) and the gas (DC 13 Constitution, Poisoned) are typed in, saved, then set off on a token: the
 *     attack's roll is 1d20 + 8 and nothing else, the damage falls only on a hit; the save's DC is 13, the condition stays on a failure
 *     only and has no duration; half damage, damage only.
 *  3. Edited again (TRP-118): the form comes back filled; two traps on one actor are told; « Cancel » writes nothing; a DC, then another
 *     condition, then another kind are written on the same actor, the same activity id, and played; an actor changed beyond the form shows
 *     its summary; a « Save » refused puts the actor back; a hazard's window has the form too.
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
      statuses: [...hero.statuses], exhaustion: hero.system.attributes.exhaustion, lasts: hero.effects.map(e => e.duration?.value ?? null) };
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
      // Closed: gone from the open windows. "rendered" is false for an instant too, when the window is drawn again.
      const save = async () => { await editor().submit(); return !!(await until(() => !editor(), 4000)); };
      const census = () => ({ actors: game.actors.size, folders: game.folders.size });`;
    const empty = await gm(FORM + `
      const before = census();
      await own();
      const offered = !!$('[data-action="newSimple"]');
      await click('[data-action="newSimple"]');
      const shown = { name: $('[data-simple="name"]')?.placeholder, power: !!$('[data-application-part="simple"] [data-draft="activity"]'), notice: !!$(".dlo-trap-none"), raw: raw(), typed: Object.keys(editor().simple?.edits ?? { none: 1 }).length };
      // A button that is its own icon: drawn with the icons' font, or it shows an empty box.
      const cross = getComputedStyle($('[data-action="dropSimple"]'), "::before");
      shown.cross = { font: /Font ?Awesome/i.test(cross.fontFamily) && document.fonts.check(cross.fontWeight + " 14px " + cross.fontFamily.split(",")[0]), family: cross.fontFamily };
      const closed = await save();
      const problems = editor()?.element.querySelectorAll(".dlo-simple-problem").length;
      await change('[data-simple="kind"]', "save");
      const fields = { bonus: !!$('[data-simple="bonus"]'), dc: !!$('[data-simple="dc"]'), half: !!$('[data-simple="half"]'), conditions: [...$('[data-simple="condition"]').options].map(o => o.value) };
      await type({ ability: "con", dc: "13", condition: "poisoned" });
      const still = editor().element.querySelectorAll(".dlo-simple-problem").length;
      await click('[data-action="cancel"]'); await until(() => !editor());
      return { offered, shown, closed, problems, fields, still, before, after: census(), actor: chest().system.trap.actor };`);
    ctx.expect(empty?.offered && !empty.shown.raw.length && !empty.shown.power && !empty.shown.notice && empty.shown.typed === 0 && empty.shown.name.includes("Test chest"),
      `the form opens, empty, named after the trap (${JSON.stringify(empty?.shown)})`);
    ctx.expect(empty?.shown.cross.font, `the form's cross is drawn with the icons' font (${JSON.stringify(empty?.shown.cross)})`);
    ctx.expect(empty && !empty.closed && empty.problems === 2 && empty.still === 0, `an empty form is not saved, each field says why, until it is right (${JSON.stringify([empty?.closed, empty?.problems, empty?.still])})`);
    ctx.expect(empty && !empty.fields.bonus && empty.fields.dc && empty.fields.half && empty.fields.conditions.includes("poisoned") && empty.fields.conditions.includes("exhaustion") && !empty.fields.conditions.includes("burning"),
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
      // A failure, then a success, both far from the DC: next to it, the Core offers the GM a success at a cost and waits.
      const r = await gm(FIRE + `return fire({ "system.abilities.con.save.roll.bonus": args.bonus });`, { bonus: seen.failed ? "+20" : "-20" });
      const failed = r?.d20?.total < 13, right = !!r?.d20 && (r.statuses.includes("poisoned") === failed) && (r.lost === 0) && r.lasts.every(d => d === null);
      if ( !ctx.expect(right, `the gas, DC 13: ${failed ? "failed, Poisoned with no end" : "saved, nothing"} (${JSON.stringify(r)})`) ) break;
      seen[failed ? "failed" : "passed"] = true;
    }
    await gm(`await game.actors.get(args.hero).update({ "system.abilities.con.save.roll.bonus": "" });`);
    ctx.expect(seen.failed && seen.passed, `the gas: a failure and a success both seen (${JSON.stringify(seen)})`);

    const flame = await make({ kind: "save", ability: "dex", dc: "40", formula: "10", type: "fire", half: true });
    const burnt = await gm(FIRE + `const failed = await fire(); const a = (await fromUuid(chest().system.trap.actor)).items.contents[0];
      await a.update({ ["system.activities." + a.system.activities.contents[0].id + ".save.dc.formula"]: "1" });
      return { failed: failed.lost, saved: (await fire()).lost };`);
    ctx.expect(flame?.closed && burnt?.failed === 10 && burnt.saved === 5, `half damage on a success: 10, then 5 (${JSON.stringify(burnt)})`);
    const rock = await make({ kind: "damage", formula: "7", type: "bludgeoning", condition: "prone" });
    const fell = await gm(FIRE + "return fire();");
    ctx.expect(rock?.closed && fell?.lost === 7 && fell.statuses.includes("prone") && !fell.d20, `damage only: 7, Prone, no d20 (${JSON.stringify(fell)})`);

    const tiring = await make({ kind: "save", ability: "con", dc: "40", condition: "exhaustion" });
    const tired = await gm(FIRE + `const rested = await fire(), again = await fire({ "system.attributes.exhaustion": 3 });
      await hero.update({ "system.attributes.exhaustion": 0 });
      await open(); const read = [$('[data-simple="condition"]')?.value, $(".dlo-simple-trap").textContent.includes(game.i18n.localize("DLO.SimpleTrap.LevelHint"))]; await editor().close();
      return { rested: rested.exhaustion, again: again.exhaustion, read };`);
    ctx.expect(tiring?.closed && tired?.rested === 1 && tired.again === 4 && tired.read[0] === "exhaustion" && tired.read[1],
      `Exhaustion: one level more each time, 0 → 1 and 3 → 4, said in the form (${JSON.stringify(tired)})`);

    const enriched = await gm(`
      const item = (await fromUuid(chest().system.trap.actor)).items.contents[0], id = item.system.activities.contents[0].id, effect = item.effects.contents[0];
      const look = async (doc, path, value, back) => { await doc.update({ [path]: value }); await open();
        const out = { form: !!$("[data-simple]"), summary: $(".dlo-strike-summary")?.textContent.trim() ?? null }; await editor().close(); await doc.update({ [path]: back }); return out; };
      const out = { bonus: await look(item, "system.activities." + id + ".save.bonus", "1", ""), rider: await look(effect, "system.rider.statuses", ["prone"], []),
        filter: await look(effect, "system.conditions", '{"k":"details.type.value","v":"beast"}', "{}"), magical: await look(effect, "system.magical", true, false) };
      await open(); out.plain = !!$("[data-simple]"); await editor().close();
      out.dc = game.i18n.format("DND5E.SaveDC", { dc: 40, ability: CONFIG.DND5E.abilities.con.label }); return out;`);
    ctx.expect(enriched?.bonus.summary?.includes(enriched.dc), `the summary names the ability that saves (${JSON.stringify([enriched?.dc, enriched?.bonus.summary])})`);
    ctx.expect(enriched?.plain && ["bonus", "rider", "filter", "magical"].every(k => !enriched[k].form && enriched[k].summary),
      `enriched in its sheet: the summary, never the form; put back, the form again (${JSON.stringify(enriched)})`);

    const undone = await gm(FORM + `
      const { createAndOpen } = await import(S + "runtime/trap-gesture.mjs");
      const gesture = async (point, shared) => {
        const before = { ...census(), regions: scene.regions.size, tiles: scene.tiles.size };
        const born = await createAndOpen({ point }), app = await until(() => { const a = TrapEditor.open.get((born.behavior ?? born.carrier).uuid); return a?.rendered ? a : null; });
        const el = s => app.element.querySelector(s), set = async (f, v) => { const e = el('[data-simple="' + f + '"]'); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); await wait(300); };
        el('input[name="dlo-which"][value="own"]').click(); await wait(400); el('[data-action="newSimple"]').click(); await wait(400);
        await set("kind", "damage"); await set("formula", "4"); await set("type", "fire");
        app.actions.putInPlay = async () => { throw new Error("test: not in play"); };
        await app.submit(); await wait(600);
        const made = game.actors.size - before.actors, uuid = app.draft.actor, open = app.rendered;
        if ( shared ) await fromUuidSync(args.other).update({ "system.trap.actor": uuid });
        await app.cancel(); await until(() => scene.regions.size === before.regions, 4000); await wait(600);
        const after = { ...census(), regions: scene.regions.size, tiles: scene.tiles.size };
        return { made, open, actors: after.actors - before.actors, places: after.regions === before.regions && after.tiles === before.tiles, left: !!fromUuidSync(uuid) };
      };
      const alone = await gesture({ x: 350, y: 850 }), shared = await gesture({ x: 650, y: 850 }, true);
      await fromUuidSync(args.other).update({ "system.trap.actor": null });
      return { alone, shared };`);
    ctx.expect(undone?.alone.made === 1 && undone.alone.open && undone.alone.actors === 0 && undone.alone.places && !undone.alone.left,
      `a new trap saved but not put in play, then cancelled: its actor goes with it (${JSON.stringify(undone?.alone)})`);
    ctx.expect(undone?.shared.made === 1 && undone.shared.places && undone.shared.left, `its actor stays when another trap uses it (${JSON.stringify(undone?.shared)})`);

    // 3. Edited again.
    const READ = `
      const form = () => Object.fromEntries([...(editor()?.element.querySelectorAll("[data-simple]") ?? [])].map(el => [el.dataset.simple, el.type === "checkbox" ? el.checked : el.value]));
      const state = async uuid => { const a = await fromUuid(uuid), item = a.items.contents[0]; return { name: a.name, item: item.name, acts: item.system.activities.map(x => ({ id: x.id, type: x.type, bonus: x.attack?.bonus, dc: x.save?.dc.formula,
        effects: x.effects.map(e => e._id), dmg: x.damage?.parts.map(p => p.custom.formula) })), effects: item.effects.map(e => ({ id: e.id, s: [...e.statuses] })) }; };`;
    const again = await make({ kind: "save", ability: "con", dc: "13", condition: "poisoned", name: "DAS gas" });
    s.simple = again?.uuid;
    const filled = await gm(FORM + READ + `
      const before = JSON.stringify(await state(args.simple));
      await open(); const shown = form(), alone = !!$(".dlo-simple-shared"), clean = editor().unsaved; await editor().close();
      await fromUuidSync(args.other).update({ "system.trap.actor": args.simple });
      await open(); const shared = $(".dlo-simple-shared")?.textContent.trim(), edit = !!$('[data-action="editStrike"]:not(:disabled)');
      await type({ dc: "20", condition: "prone" }); const unsaved = editor().unsaved;
      await click('[data-action="cancel"]'); await until(() => !editor());
      return { shown, alone, clean, shared, edit, unsaved, raw: before === JSON.stringify(await state(args.simple)), told: game.i18n.localize("DLO.SimpleTrap.SharedOne") };`);
    ctx.expect(filled?.shown.name === "DAS gas" && filled.shown.kind === "save" && filled.shown.ability === "con" && filled.shown.dc === "13" && filled.shown.condition === "poisoned" && !filled.clean,
      `the form comes back filled, nothing to save yet (${JSON.stringify(filled?.shown)})`);
    ctx.expect(filled && !filled.alone && filled.shared === filled.told && filled.edit, `another trap on the same actor is told, only then; « Edit » is there too (${JSON.stringify([filled?.alone, filled?.shared, filled?.edit])})`);
    ctx.expect(filled?.unsaved && filled.raw, "« Cancel » writes nothing on the actor");
    const change = values => gm(FORM + READ + `
      const actors = game.actors.size, was = await state(args.simple);
      await open(); const typed = await type(args.values), closed = await save();
      return { typed, closed, made: game.actors.size - actors, same: chest().system.trap.actor === args.simple, was, now: await state(args.simple) };`, { values });
    const dc = await change({ dc: "40", name: "DAS thick gas" });
    ctx.expect(dc?.closed && dc.made === 0 && dc.same && dc.now.name === "DAS thick gas" && dc.now.item === "DAS thick gas" && dc.now.acts[0].dc === "40" && dc.now.acts[0].id === dc.was.acts[0].id
      && dc.now.effects[0].id === dc.was.effects[0].id, `the DC and the name written on the same actor, nothing else (${JSON.stringify(dc?.now)})`);
    const cond = await change({ condition: "prone" });
    ctx.expect(cond?.closed && cond.now.effects.length === 1 && cond.now.effects[0].s.join() === "prone" && cond.now.effects[0].id !== cond.was.effects[0].id
      && cond.now.acts[0].effects.join() === cond.now.effects[0].id, `another condition: another effect, the old one gone (${JSON.stringify(cond?.now)})`);
    const lasting = await gm(`
      const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
      const out = {};
      for ( const [name, duration] of Object.entries({ none: null, seconds: { seconds: 60 }, rounds: { rounds: 3 }, turns: { turns: 2 } }) ) {
        const data = fromUuidSync(args.simple).toObject(); delete data._id;
        if ( duration ) data.items[0].effects[0].duration = duration;
        const copy = await Actor.create(data), kept = copy.items.contents[0].effects.contents[0].toObject().duration;
        out[name] = { simple: !!simpleTrapOf(copy), kept: [kept.value ?? null, kept.units] };
        await copy.delete();
      }
      return out;`);
    ctx.expect(lasting?.none.simple && !lasting.seconds.simple && !lasting.rounds.simple && !lasting.turns.simple && lasting.seconds.kept.join() === "60,seconds"
      && lasting.rounds.kept.join() === "3,rounds" && lasting.turns.kept.join() === "2,turns",
    `a trap saved with a duration in the old fields keeps it, and is not taken for a simple one (${JSON.stringify(lasting)})`);
    const down = await gm(FIRE + "return fire();");
    ctx.expect(down?.statuses.includes("prone") && !down.statuses.includes("poisoned") && down.lost === 0, `it plays with the new DC and condition (${JSON.stringify(down)})`);
    const kind = await change({ kind: "attack", bonus: "8", formula: "2d10", type: "piercing", condition: "" });
    ctx.expect(kind?.closed && kind.now.acts.length === 1 && kind.now.acts[0].type === "attack" && kind.now.acts[0].id === kind.was.acts[0].id && kind.now.acts[0].dc === undefined && !kind.now.effects.length
      && !kind.now.acts[0].effects.length, `another kind: the same activity id, now an attack, no condition left (${JSON.stringify(kind?.now)})`);
    const shot = await gm(FIRE + 'return fire({ "system.attributes.ac.override": 1 });');
    ctx.expect(attackOk(shot) && ((shot.lost >= 2) || (shot.d20.die === 1)) && !shot.statuses.includes("prone"), `the gas become a dart plays as one (${JSON.stringify(shot)})`);
    const refused = await gm(FORM + READ + `
      const was = JSON.stringify(await state(args.simple));
      await open(); await type({ kind: "damage", formula: "3", type: "fire", condition: "prone", name: "DAS never" });
      const app = editor(); app.draft = { ...app.draft, disarmDc: 27 };
      const c = chest(); c.update = async () => { throw new Error("test: refused"); };
      const closed = await save(); delete c.update;
      const out = { closed, back: JSON.stringify(await state(args.simple)) === was, now: await state(args.simple), was: JSON.parse(was), typed: form().name };
      await editor()?.close(); return out;`);
    ctx.expect(refused && !refused.closed && refused.back && refused.typed === "DAS never", `a « Save » that fails: the actor is put back, the window keeps what was typed (${JSON.stringify(refused)})`);
    const beyond = await gm(FORM + READ + `
      const item = (await fromUuid(args.simple)).items.contents[0], id = item.system.activities.contents[0].id;
      await open(); const before = Object.keys(form()).length;
      await item.update({ ["system.activities." + id + ".damage.parts"]: [{ custom: { enabled: true, formula: "1d4" }, types: ["fire"] }, { custom: { enabled: true, formula: "1d6" }, types: ["cold"] }] }); await wait(600);
      const out = { before, after: Object.keys(form()).length, summary: [...editor().element.querySelectorAll(".dlo-strike-summary li")].map(l => l.textContent), edit: !!$('[data-action="editStrike"]:not(:disabled)'), raw: raw() };
      await editor().close(); return out;`);
    ctx.expect(beyond && beyond.before > 0 && beyond.after === 0 && beyond.summary.length === 1 && beyond.summary[0].includes("1d6") && beyond.edit && !beyond.raw.length,
      `changed beyond the form in its sheet: a summary and « Edit » (${JSON.stringify(beyond)})`);
    const hazard = await gm(`
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Test hazard", shapes: [{ type: "rectangle", x: 200, y: 700, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.trap", name: "Test hazard", system: { variant: "hazard" } }] }]);
      const b = region.behaviors.contents[0]; openTrapEditor(b);
      const app = await until(() => { const a = TrapEditor.open.get(b.uuid); return a?.rendered && a.element.querySelector('[data-action="newSimple"]') ? a : null; });
      app?.element.querySelector('[data-action="newSimple"]').click(); await wait(500);
      const shown = !!app?.element.querySelector('[data-simple="kind"]'); await app?.close(); return { variant: app?.draft.variant, shown };`);
    ctx.expect(hazard?.variant === "hazard" && hazard.shown, `a hazard's window has the form too (${JSON.stringify(hazard)})`);
  }
};
