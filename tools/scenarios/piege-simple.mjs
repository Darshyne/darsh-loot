/**
 * TRP-116 to TRP-118: the GM's own trap, from the trap settings window. GM client, a chest on a temporary scene:
 *  1. « Edit » (TRP-116): on a world actor, the chosen activity's dnd5e sheet, or the actor's when the choice is automatic; the window
 *     follows a change made there; locked, with its reason, for a compendium actor and for its shared world copy; the actor deleted
 *     while the window is open: the window stays.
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
    system: { attributes: { hp: { value: 200, max: 200 }, ac: { calc: "flat", flat: 15 } } } });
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
  }
};
