/**
 * Lot 5 (5a, 5b) — the GM's gestures that make a trap, GM side, on a temporary viewed scene of two levels (ground, upper):
 *  1. (5a-1, TRP-42, TRP-99) make a trap and open its window: the window is open on the new trap; the cross removes the tile and the
 *     regions it made, « Cancel » too; « Save » with nothing changed keeps it. A square already holding a trap element asks first:
 *     giving up makes nothing, « Create anyway » makes it. A door whose trap was deleted: its new trap cancelled puts its former fields
 *     back, unchanged. A door that carries a trap: refused, « Open its trap » offered (TRP-110; every state: piege-unique).
 *  2. (5a-2, TRP-44 replaced, TRP-45) the canvas drop of a trap actor (world, prototype ticked « Trap » with its settings; the DMG's
 *     compendium actor when the module is installed): one hidden trap token (TRP-142), no window; an ordinary NPC is left to Foundry.
 *  3. (5a-3, TRP-45, TRP-101) the drop of a DMG trap item from the compendium: a trap on its DMG actor, nothing on the ground; a DMG
 *     hazard actor still gives a token; an item of the GM's own marked « trap »: an actor « Trap — <name> » made once, reused.
 *  4. (5b-1, TRP-46) the regions tool « Create a trap » exists at the GM's; one click on the map makes a trap, Escape makes nothing.
 *  5. (5b-2, TRP-47, TRP-48) the GM's cell menu with no token in hand (Core #470): « Create a trap here » / « Create a chest here » on
 *     an empty square only; on a trap's element, its « Settings »; « Trap this chest » on a chest that carries no trap.
 *  6. (review of 5a/5b) a window already open on the chest: a creation on it makes nothing and brings that window forward; « Save »
 *     with a change keeps the trap and the change; a player: a dropped trap actor is not vetoed, the square menu holds nothing new, no regions tool.
 *  7. (TRP-42, owner's choice A) a creation is out of play until « Save »: its regions hidden, its door or chest trap `masked`; a token
 *     crossing its square while the window is open sets off nothing; « Save » puts it in play and the same crossing sets it off; a
 *     window lost without its close path (a reload before « Save ») leaves the trap there, out of play.
 *  8. (TRP-42, pilot's review) a chest's trap made by a gesture, its window lost before « Save »: out of play, refused when set off; the
 *     square menu's « Trap settings » reopens it, marked out of play with its box ticked; unticked: back in play, and it goes off.
 *  9. (TRP-137) a hazard, by its own entries: the regions tool « Create a hazard » and « Create a hazard here » of the cell menu, on an
 *     empty square only. One region, its area; its window opens on « Which hazard? »; Escape and « Cancel » leave nothing; out of play
 *     until « Save »; saved, a player sees it outlined with nothing to find, and has neither entry.
 * Restored: viewed and active scene, the test scene, test actors and items, open windows.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/piege-geste.mjs"`
 * (on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const { createAndOpen } = await import("/modules/darsh-loot/scripts/runtime/trap-gesture.mjs");
  const { TrapEditor } = await import("/modules/darsh-loot/scripts/apps/trap-editor.mjs");
  const scene = game.scenes.get(args.scene);
  const count = () => ({ regions: scene.regions.size, tiles: scene.tiles.size, tokens: scene.tokens.size });
  const editorOf = uuid => TrapEditor.open.get(uuid) ?? null;
  /** This module's own dialogs: another module may keep one of its own open (BBMM's « New modules detected », 2026-12-26). */
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered
    && a.element?.classList.contains("dlo-loot"));
  /** The newest warning window: its buttons' actions, then a click on one of them. */
  const answer = async action => {
    const d = await until(() => dialogs().at(-1), 5000);
    if ( !d ) return null;
    const actions = [...d.element.querySelectorAll("button[data-action]")].map(b => b.dataset.action);
    d.element.querySelector('button[data-action="' + action + '"]')?.click();
    await until(() => !d.rendered, 4000);
    return actions;
  };
  /** A trap actor able to play, made once (deleted with the test's actors). */
  const dartTrap = async () => (game.actors.find(a => a.getFlag("darsh-loot", "testTrap")) ?? await Actor.create({ name: "DAS test dart trap", type: "npc",
    flags: { "darsh-loot": { test: true, testTrap: true } }, items: [{ name: "Dart", type: "feat", system: { activities: { dasDart000000000: {
      _id: "dasDart000000000", type: "damage", damage: { parts: [{ number: 1, denomination: 4, types: ["piercing"] }] } } } } }] })).uuid;
  const closed = app => (app ? until(() => !app.rendered, 4000) : null);
  /** JSON with sorted keys: two objects equal whatever order their keys were written in. */
  const canon = v => JSON.stringify(v, (k, x) => ((x && (typeof x === "object") && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));`;

/** 5a-1: create, open, cancel without a trace; « Save » unchanged keeps; an occupied square; a door. */
async function gestureBase(ctx, gm, setup) {
  const r = await gm(`
    const out = { start: count() };
    // The cross.
    let made = await createAndOpen({ point: { x: 450, y: 450 } });
    let app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
    out.opened = !!app; out.afterCreate = count(); out.level = [...(made?.trigger?.levels ?? [])];
    out.bornOut = !!made?.trigger?.hidden && !!made?.effect?.hidden;
    out.pill = !!app?.element.querySelector(".dlo-trap-pill.dlo-trap-warn .fa-eye-slash");
    await app?.close(); await closed(app);
    out.afterCross = await until(() => (count().regions === out.start.regions) && count(), 5000) || count();
    // « Cancel ».
    made = await createAndOpen({ point: { x: 650, y: 450 } });
    app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
    app?.element.querySelector('[data-action="cancel"]')?.click(); await closed(app);
    out.afterCancel = await until(() => (count().regions === out.start.regions) && count(), 5000) || count();
    // « Save », nothing changed: kept.
    made = await createAndOpen({ point: { x: 850, y: 450 } });
    app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
    if ( app ) app.draft.actor = await dartTrap();   // a trap chosen: « Save » asks nothing (TRP-111)
    await app?.submit(); await closed(app);
    await new Promise(r => setTimeout(r, 1500));
    out.afterSave = count(); out.kept = !!scene.regions.get(made?.effect?.id) && !!scene.regions.get(made?.origin?.id) && !!scene.tiles.get(made?.image?.id);
    out.inPlay = !scene.regions.get(made?.trigger?.id)?.hidden && !scene.regions.get(made?.effect?.id)?.hidden;
    // The same square again: asked first. Giving up makes nothing; « Create anyway » makes it.
    let pending = createAndOpen({ point: { x: 850, y: 450 } });
    out.occupiedButtons = await answer("cancel");
    out.gaveUp = (await pending) === null; out.afterGiveUp = count();
    pending = createAndOpen({ point: { x: 850, y: 450 } });
    await answer("create");
    const again = await pending;
    app = await until(() => editorOf(again?.behavior?.uuid)?.rendered && editorOf(again.behavior.uuid));
    out.anyway = !!again && (count().regions === out.afterSave.regions + 3);
    await app?.close(); await closed(app);
    out.afterAnyway = await until(() => (count().regions === out.afterSave.regions) && count(), 5000) || count();
    return out;`, setup);
  ctx.log(`base: ${JSON.stringify(r)}`);
  const s = r?.start;
  ctx.expect(r?.opened && r.afterCreate.regions === s.regions + 3 && r.afterCreate.tiles === s.tiles + 1 && r.afterCreate.tokens === s.tokens,
    `a trap made (3 regions, 1 tile, no token) and its window open (${JSON.stringify(r?.afterCreate)})`);
  ctx.expect(r?.level?.length === 1 && r.level[0] === setup.upper, `made on the viewed level (${r?.level})`);
  ctx.expect(r?.bornOut && !r.pill, `born out of play (its regions hidden), and its window does not show it as out of play`);
  ctx.expect(r?.afterCross?.regions === s?.regions && r.afterCross.tiles === s.tiles, `the cross leaves nothing (${JSON.stringify(r?.afterCross)})`);
  ctx.expect(r?.afterCancel?.regions === s?.regions && r.afterCancel.tiles === s.tiles, `« Cancel » leaves nothing (${JSON.stringify(r?.afterCancel)})`);
  ctx.expect(r?.kept && r.afterSave.regions === s.regions + 3, `« Save » unchanged keeps the trap (${JSON.stringify(r?.afterSave)})`);
  ctx.expect(r?.inPlay, `« Save » unchanged puts it in play (its regions shown)`);
  ctx.expect(r?.occupiedButtons?.includes("create") && r.gaveUp && r.afterGiveUp.regions === r.afterSave.regions,
    `an occupied square asks first; giving up makes nothing (${JSON.stringify(r?.occupiedButtons)})`);
  ctx.expect(r?.anyway && r.afterAnyway.regions === r.afterSave.regions, `« Create anyway » makes it; its cross removes it again`);

  const d = await gm(`
    const door = scene.walls.get(args.door);
    // Its trap deleted (« Delete the trap » switches it off): the door can carry a new one.
    await door.update({ "flags.darsh-loot.trap.enabled": false });
    const before = foundry.utils.deepClone(door._source.flags["darsh-loot"] ?? null);
    const made = await createAndOpen({ carrier: door });
    const app = await until(() => editorOf(door.uuid)?.rendered && editorOf(door.uuid));
    const during = door.getFlag("darsh-loot", "trap");
    await app?.close(); await closed(app);
    await until(() => door.getFlag("darsh-loot", "trap")?.enabled === false, 5000);
    const after = foundry.utils.deepClone(door._source.flags["darsh-loot"] ?? null);
    // Its trap back on, armed: refused; « Open its trap » opens its window and writes nothing.
    await door.update({ "flags.darsh-loot.trap.enabled": true, "flags.darsh-loot.trap.armed": true });
    const pending = createAndOpen({ carrier: door });
    const buttons = await answer("open");
    const opened = await until(() => editorOf(door.uuid)?.rendered && editorOf(door.uuid));
    const res = await pending;
    await opened?.close(); await closed(opened);
    return { made: !!made, during: { enabled: during?.enabled, armed: during?.armed, found: during?.hidden?.found, masked: during?.masked },
      same: canon(before) === canon(after), before, after, buttons, opened: !!opened, res: res === null,
      armed: door.getFlag("darsh-loot", "trap")?.armed };`, setup);
  ctx.log(`door: ${JSON.stringify(d)}`);
  ctx.expect(d?.made && d.during.enabled && d.during.armed && d.during.found === false && d.during.masked === true,
    `a door: a new trap, armed and hidden, out of play while its window is open (${JSON.stringify(d?.during)})`);
  ctx.expect(d?.same, `cancelled: the door's former fields are back unchanged (${JSON.stringify(d?.after)})`);
  ctx.expect(d?.buttons?.includes("open") && !d.buttons.includes("replace") && d.opened && d.res && d.armed === true,
    `a door that carries a trap: refused, no « replace »; « Open its trap » opens it and writes nothing (${JSON.stringify(d?.buttons)})`);
}

/** Review of 5a/5b: the open-window collision, « Save » with a change. */
async function reviewCases(ctx, gm, setup) {
  const r = await gm(`
    const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
    const out = {};
    // A window open on the chest (« Settings »), then a creation on it: nothing written, the window stays a plain one.
    const chest = scene.regions.get(args.chest).behaviors.contents[0];
    const before = foundry.utils.deepClone(chest._source.system.trap ?? null);
    const open = openTrapEditor(chest);
    await until(() => open?.rendered);
    out.collision = (await createAndOpen({ carrier: chest })) === null;
    out.chestSame = canon(chest._source.system.trap ?? null) === canon(before);
    out.stillPlain = open?.rendered && !open.created;
    await open?.close(); await closed(open);
    // « Save » with a change: kept, with the change.
    const kept = await createAndOpen({ point: { x: 1650, y: 650 } });
    const keptApp = await until(() => editorOf(kept?.behavior?.uuid)?.rendered && editorOf(kept.behavior.uuid));
    const el = keptApp?.element.querySelector('[data-draft="disarmDc"]');
    if ( el ) { el.value = "18"; el.dispatchEvent(new Event("change", { bubbles: true })); }
    if ( keptApp ) keptApp.draft.actor = await dartTrap();
    await keptApp?.submit(); await closed(keptApp);
    await new Promise(r => setTimeout(r, 1500));
    out.savedChange = { kept: !!scene.regions.get(kept?.effect?.id), disarmDc: kept?.behavior?.system?.disarmDc ?? null };
    if ( kept?.effect ) await scene.deleteEmbeddedDocuments("Region", [kept.trigger.id, kept.effect.id, kept.origin.id].filter(id => scene.regions.has(id)), { dloTrapDelete: true });
    if ( kept?.image && scene.tiles.has(kept.image.id) ) await scene.deleteEmbeddedDocuments("Tile", [kept.image.id], { dloTrapDelete: true });
    return out;`, setup);
  ctx.log(`review: ${JSON.stringify(r)}`);
  ctx.expect(r?.collision && r.chestSame && r.stillPlain, `a window open on the chest: a creation on it makes nothing, the window stays (${JSON.stringify(r)})`);
  ctx.expect(r?.savedChange?.kept && r.savedChange.disarmDc === 18, `« Save » with a change: the trap kept, with the change (${JSON.stringify(r?.savedChange)})`);
}

/**
 * TRP-42 (choice A): out of play until « Save ». A trap (not a hazard) that goes off stops the scene: it pauses the game, starts a
 * combat and waits for the GM's « Launch the trap » window — `darsh-loot.trapFired` only comes after that click. So « it goes off » is
 * read on the trap itself (`triggeredAt` set, no longer armed), then that window is cancelled, the combat deleted and the pause put back.
 * While that window waits, the scene stays stopped: a token moved then gets no answer (the former single call hung there, 2026-12-21),
 * so nothing moves after the trap went off.
 * Each step is its own call (one timeout each); whatever happens, a last call removes the walker, the traps, the combat and the window.
 */
async function outOfPlayUntilSave(ctx, gm, setup) {
  const LOCAL = `
    const { trapHandle, trapMasked } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
    const pause = ms => new Promise(r => setTimeout(r, ms));
    const state = () => { const b = fromUuidSync(args.made, { strict: false }); return { masked: trapMasked(trapHandle(b)),
      wentOff: (b?.system.triggeredAt ?? null) !== null, armed: b?.system.armed }; };
    const walker = () => scene.tokens.get(args.walker);`;
  const run = (code, extra) => gm(LOCAL + code, { ...setup, ...step, ...extra });
  const step = {};
  try {
    const made = await run(`
      const npc = await Actor.create({ name: "DAS test walker", type: "npc", flags: { "darsh-loot": { test: true } },
        system: { attributes: { hp: { value: 50, max: 50 } } } });
      const [w] = await scene.createEmbeddedDocuments("Token", [{ name: npc.name, actorId: npc.id, actorLink: false, x: 100, y: 1400, level: args.upper }]);
      const made = await createAndOpen({ point: { x: 450, y: 1450 }, force: true });
      const app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
      return { wasPaused: game.paused, actor: npc.id, walker: w.id, made: made?.behavior?.uuid ?? null, ids: [made?.trigger?.id, made?.effect?.id, made?.origin?.id, made?.image?.id], opened: !!app };`);
    Object.assign(step, made ?? {});
    const before = await run(`
      await walker().update({ x: 400, y: 1400 }); await pause(2500);
      const s = state();
      await walker().update({ x: 100, y: 1400 }); await pause(500);
      return { ...s, paused: game.paused, combats: game.combats.filter(c => c.scene?.id === scene.id).length };`);
    ctx.log(`window open, crossing: ${JSON.stringify({ made, before })}`);
    ctx.expect(made?.opened && before?.masked === true && !before.wentOff && before.armed === true && !before.combats,
      `window open: the new trap is out of play, a token crossing its square sets off nothing (${JSON.stringify(before)})`);
    const saved = await run(`
      const app = editorOf(args.made);
      if ( app ) app.draft.actor = await dartTrap();
      await app?.submit(); await closed(app); await pause(1500);
      return { closed: !app?.rendered, ...state() };`);
    const after = await run(`
      await walker().update({ x: 400, y: 1400 });
      await until(() => state().wentOff, 6000);
      return { ...state(), combats: game.combats.filter(c => c.scene?.id === scene.id).length };`);
    ctx.log(`saved, crossing again: ${JSON.stringify({ saved, after })}`);
    ctx.expect(saved?.closed && saved.masked === false, `« Save »: the window closes, the trap is in play (${JSON.stringify(saved)})`);
    ctx.expect(after?.wentOff && after.armed === false, `in play, the same crossing sets it off (${JSON.stringify(after)})`);
    // A window lost without its close path (a reload before « Save »): taken out of the open list, then closed as a plain window.
    const lost = await run(`
      const lost = await createAndOpen({ point: { x: 1650, y: 1450 }, force: true });
      const app = await until(() => editorOf(lost?.behavior?.uuid)?.rendered && editorOf(lost.behavior.uuid));
      if ( app ) { app.created = false; await app.close(); await closed(app); }
      await pause(1500);
      const b = fromUuidSync(lost?.behavior?.uuid ?? "", { strict: false });
      return { lostIds: [lost?.trigger?.id, lost?.effect?.id, lost?.origin?.id, lost?.image?.id], there: !!scene.regions.get(lost?.trigger?.id),
        masked: !!b && trapMasked(trapHandle(b)) };`);
    step.lostIds = lost?.lostIds ?? [];
    ctx.expect(lost?.there && lost.masked === true, `a window lost before « Save » (a reload): the trap stays, out of play (${JSON.stringify(lost)})`);
  } finally {
    const left = await run(`
      const fire = [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2)
        && a.element?.querySelector('button[data-action="cancel"]') && a.element?.querySelector('button[data-action="fire"]'));
      for ( const d of fire ) { d.element.querySelector('button[data-action="cancel"]').click(); await until(() => !d.rendered, 3000); }
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      if ( game.paused !== (args.wasPaused ?? game.paused) ) await game.togglePause(args.wasPaused, { broadcast: true });
      for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
      const ids = [...(args.ids ?? []), ...(args.lostIds ?? [])].filter(Boolean);
      const regions = ids.filter(id => scene.regions.has(id)), tiles = ids.filter(id => scene.tiles.has(id));
      if ( regions.length ) await scene.deleteEmbeddedDocuments("Region", regions, { dloTrapDelete: true });
      if ( tiles.length ) await scene.deleteEmbeddedDocuments("Tile", tiles, { dloTrapDelete: true });
      if ( args.walker && scene.tokens.has(args.walker) ) await scene.deleteEmbeddedDocuments("Token", [args.walker]);
      await game.actors.get(args.actor)?.delete();
      return { fireWindows: fire.length, paused: game.paused, combats: game.combats.filter(c => c.scene?.id === scene.id).length };`).catch(err => ({ error: err.message }));
    ctx.log(`out of play until Save, cleaned: ${JSON.stringify(left)}`);
  }
}

/** TRP-42: a chest's trap left out of play by a lost window is put back in play from its window (reopened by the square menu). */
async function chestBackInPlay(ctx, gm, setup) {
  const LOCAL = `
    const { trapHandle, trapMasked } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
    const { fireTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
    const pause = ms => new Promise(r => setTimeout(r, ms));
    const chest = () => scene.regions.get(args.chest)?.behaviors.contents.find(b => b.type === "darsh-loot.container");
    const state = () => { const b = chest(); return { enabled: b?.system.trap.enabled, field: b?.system.trap.masked, masked: !!b && trapMasked(trapHandle(b)),
      wentOff: (b?.system.trap.triggeredAt ?? null) !== null, regionHidden: scene.regions.get(args.chest)?.hidden }; };`;
  const extra = {};
  const run = code => gm(LOCAL + code, { ...setup, ...extra });
  try {
    const lost = await run(`
      const before = chest().toObject().system.trap;
      const made = await createAndOpen({ carrier: chest() });
      const app = await until(() => editorOf(made?.carrier?.uuid ?? made?.behavior?.uuid)?.rendered && editorOf(made.carrier?.uuid ?? made.behavior.uuid));
      if ( app ) { app.created = false; await app.close(); await closed(app); }
      await pause(1000);
      return { before, wasPaused: game.paused, made: made?.kind ?? null, opened: !!app, ...state(), refused: (await fireTrap(chest(), null)) === false };`);
    Object.assign(extra, { before: lost?.before, wasPaused: lost?.wasPaused });
    ctx.log(`chest, window lost: ${JSON.stringify({ ...lost, before: undefined })}`);
    ctx.expect(lost?.made === "container" && lost.opened && lost.enabled && lost.field === true && lost.masked && !lost.regionHidden && lost.refused,
      `a chest's new trap whose window is lost: kept, out of play (its own field; the chest shown), set off refused`);
    const back = await run(`
      const ui5 = game.modules.get("dnd5e-combat").api.ui;
      canvas.tokens.releaseAll();
      const entries = ui5.groundMenu({ x: 1550, y: 350 });
      const entry = entries.find(e => e.label === game.i18n.localize("DLO.TrapMenu.ConfigureNoTrap"));
      await entry?.run(new Event("click"));
      const app = await until(() => editorOf(chest().uuid)?.rendered && editorOf(chest().uuid)?.element.querySelector('[data-apply="masked"]') && editorOf(chest().uuid));
      const box = app?.element.querySelector('[data-apply="masked"]');
      const seen = { entry: !!entry, created: !!app?.created, pill: !!app?.element.querySelector(".dlo-trap-pill.dlo-trap-warn .fa-eye-slash"), ticked: !!box?.checked };
      if ( box ) { box.checked = false; box.dispatchEvent(new Event("change", { bubbles: true })); }
      await until(() => chest().system.trap.masked === false, 4000);
      await pause(500);
      const after = { ...state(), boxGone: !app?.element.querySelector('[data-apply="masked"]') };
      await app?.close(); await closed(app);
      return { seen, after };`);
    ctx.log(`chest, back in play: ${JSON.stringify(back)}`);
    ctx.expect(back?.seen.entry && !back.seen.created && back.seen.pill && back.seen.ticked,
      `reopened by the square menu's « Trap settings »: marked out of play, its box ticked (${JSON.stringify(back?.seen)})`);
    ctx.expect(back?.after.field === false && !back.after.masked && !back.after.regionHidden,
      `unticked: the chest's trap is back in play, the chest untouched (${JSON.stringify(back?.after)})`);
    const fired = await run(`
      await chest().update({ "system.trap.actor": await dartTrap() });
      const ok = await fireTrap(chest(), null);
      await until(() => state().wentOff, 6000);
      return { ok, ...state() };`);
    ctx.expect(fired?.ok && fired.wentOff, `back in play, it goes off (${JSON.stringify(fired)})`);
  } finally {
    const left = await run(`
      const fire = [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2)
        && a.element?.querySelector('button[data-action="cancel"]') && a.element?.querySelector('button[data-action="fire"]'));
      for ( const d of fire ) { d.element.querySelector('button[data-action="cancel"]').click(); await until(() => !d.rendered, 3000); }
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      if ( game.paused !== (args.wasPaused ?? game.paused) ) await game.togglePause(args.wasPaused, { broadcast: true });
      for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
      if ( args.before && chest() ) await chest().update({ "system.trap": args.before });
      return { fireWindows: fire.length, paused: game.paused, combats: game.combats.filter(c => c.scene?.id === scene.id).length, trap: chest()?.system.trap.enabled };`)
      .catch(err => ({ error: err.message }));
    ctx.log(`chest, cleaned: ${JSON.stringify(left)}`);
  }
}

/** A player: a trap actor dropped is left to Foundry, the square menu holds nothing of lot 5, no regions tool. */
async function playerSide(ctx) {
  if ( typeof ctx.asPlayer !== "function" ) { ctx.log("no player client: player side not checked"); return; }
  const p = await ctx.asPlayer(`
    const L = key => game.i18n.localize("DLO." + key);
    const trap = game.actors.find(a => a.getFlag("darsh-loot", "test") && a.name === "DAS test own trap") ?? null;
    const vetoed = trap ? (Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid: trap.uuid, x: 150, y: 150 }) === false) : null;
    const entries = canvas.ready ? game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 150, y: 150 }) : [];
    const mine = [L("PlaceMenu.CreateTrap"), L("PlaceMenu.CreateHazard"), L("PlaceMenu.CreateChest"), L("PlaceMenu.TrapChest"), L("PlaceMenu.TrapDoor")];
    return { gm: game.user.isGM, trap: !!trap, vetoed, lot5: entries.map(e => e.label).filter(l => mine.includes(l)),
      tool: !!ui.controls.controls?.regions?.tools?.["das-create-trap"] || !!ui.controls.controls?.regions?.tools?.["das-create-hazard"] };`);
  ctx.log(`player: ${JSON.stringify(p)}`);
  ctx.expect(p && !p.gm && p.trap && p.vetoed === false && !p.lot5?.length && !p.tool,
    `a player: a dropped trap actor is not vetoed, nothing of lot 5 in the square menu, no regions tool (${JSON.stringify(p)})`);
}

/** 5a-2, TRP-142: dropping a trap actor places a hidden trap token, no window; an ordinary NPC and a DMG hazard are left to Foundry. */
async function actorDrop(ctx, gm, setup) {
  const r = await gm(`
    const DMG = "Compendium.dnd-dungeon-masters-guide.actors.Actor.";
    const TEST = { "darsh-loot": { test: true } };
    const trapActor = await Actor.create({ name: "DAS test own trap", type: "npc", flags: TEST,
      prototypeToken: { flags: { "darsh-loot": { trap: { enabled: true, disarmDc: 19, rearm: "time", delay: 3 } } } } });
    const plain = await Actor.create({ name: "DAS test plain NPC", type: "npc", flags: TEST });
    const drop = async (uuid, x, y) => {
      const start = count(), had = new Set(scene.tokens.map(t => t.id));
      const vetoed = Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid, x, y }) === false;
      const token = vetoed ? await until(() => scene.tokens.find(t => !had.has(t.id))) : null;
      await until(() => !token || scene.regions.some(r => r.getFlag("darsh-loot", "trapToken") === token.id), 4000);
      const raw = token?.getFlag("darsh-loot", "trap");
      const out = { vetoed, made: !!token, actor: token?.baseActor?.uuid ?? null, source: token?.baseActor?._stats?.compendiumSource ?? null, hidden: token?.hidden ?? null,
        disarmDc: raw?.disarmDc ?? null, rearm: raw?.rearm ?? null, armed: raw?.armed ?? null, found: raw?.hidden?.found ?? null, effectOn: raw?.effectOn ?? null,
        tokens: count().tokens - start.tokens, tiles: count().tiles - start.tiles, windows: TrapEditor.open.size };
      if ( token ) await scene.deleteEmbeddedDocuments("Token", [token.id], { dloTrapAsk: false });
      await until(() => count().regions === start.regions, 4000);
      out.after = count().regions - start.regions;
      return out;
    };
    const own = await drop(trapActor.uuid, 450, 850);
    const npc = await drop(plain.uuid, 650, 850);
    const pack = game.packs.get("dnd-dungeon-masters-guide.actors");
    const dmg = pack ? await drop(DMG + "dmgFallingNetTra", 850, 850) : null;
    const hazard = pack ? await drop(DMG + "dmgWebs000000000", 1050, 850) : null;
    return { own, npc, dmg, hazard, pack: !!pack };`, setup);
  ctx.log(`actor drop: ${JSON.stringify(r)}`);
  ctx.expect(r?.own?.vetoed && r.own.made && r.own.tokens === 1 && r.own.tiles === 0 && r.own.hidden && r.own.windows === 0 && r.own.effectOn === "opener",
    `a trap actor of the world: one hidden trap token, no image, no window (${JSON.stringify(r?.own)})`);
  ctx.expect(r?.own?.disarmDc === 19 && r.own.rearm === "time" && r.own.armed === true && r.own.found === false,
    `its prototype token settings carried over; born armed and undiscovered`);
  ctx.expect(r?.own?.after === 0, `its token deleted: nothing left`);
  ctx.expect(r?.npc && !r.npc.vetoed && !r.npc.made, `an ordinary NPC: left to Foundry (its token, as before)`);
  if ( !r?.pack ) { ctx.log("DMG not installed: its actors not checked"); return; }
  ctx.expect(r.dmg?.vetoed && r.dmg.made && r.dmg.tokens === 1 && r.dmg.actor?.startsWith("Actor.") && r.dmg.source === "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra",
    `a DMG trap actor: a trap token of its world copy (${JSON.stringify(r.dmg)})`);
  ctx.expect(r.hazard && !r.hazard.vetoed && !r.hazard.made, `a DMG hazard (Webs): still an ordinary NPC token (TRP-101)`);
}

/** 5a-3: a DMG trap item from its compendium; an item on a sheet stays loot; an item of the GM's own marked « trap ». */
async function itemDrop(ctx, gm, setup) {
  const r = await gm(`
    const TEST = { "darsh-loot": { test: true } };
    const folderBefore = game.folders.find(f => f.getFlag("darsh-loot", "trapActors"))?.id ?? null;
    const drop = async (uuid, x, y) => {
      const start = count(), had = new Set(scene.tokens.map(t => t.id));
      const vetoed = Hooks.call("dropCanvasData", canvas, { type: "Item", uuid, x, y }) === false;
      const token = vetoed ? await until(() => scene.tokens.find(t => !had.has(t.id))) : null;
      await until(() => !token || scene.regions.some(r => r.getFlag("darsh-loot", "trapToken") === token.id), 4000);
      const raw = token?.getFlag("darsh-loot", "trap");
      const out = { vetoed, made: !!token, actor: token?.baseActor?.uuid ?? null, source: token?.baseActor?._stats?.compendiumSource ?? null, tiles: count().tiles - start.tiles };
      if ( token ) await scene.deleteEmbeddedDocuments("Token", [token.id], { dloTrapAsk: false });
      await until(() => count().regions === start.regions, 4000);
      out.after = count().regions - start.regions;
      return out;
    };
    const out = {};
    // The items sidebar menu: « Mark as trap (DAS) » offered.
    const options = [];
    Hooks.callAll("getItemContextOptions", { documentName: "Item" }, options);
    out.menu = options.map(o => o.label);
    if ( game.packs.get("dnd-dungeon-masters-guide.equipment") ) {
      out.dmg = await drop("Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgFallingNet000", 450, 1250);
    }
    const marked = await Item.create({ name: "DAS test bell trap", type: "equipment", flags: { "darsh-loot": { test: true, trap: true } } });
    out.marked1 = await drop(marked.uuid, 650, 1250);
    out.marked2 = await drop(marked.uuid, 850, 1250);
    const carriers = game.actors.filter(a => a.getFlag("darsh-loot", "fromItem") === marked.uuid);
    out.carriers = carriers.map(a => ({ name: a.name, type: a.system.details?.type?.custom, items: a.items.size, folder: a.folder?.name ?? null }));
    out.sameActor = (out.marked1.actor === carriers[0]?.uuid) && (out.marked2.actor === carriers[0]?.uuid);
    // The same marked item on a sheet: loot, not a trap.
    const holder = await Actor.create({ name: "DAS test holder", type: "npc", flags: TEST, items: [marked.toObject()] });
    const regionsBefore = new Set(scene.regions.map(r => r.id));
    out.sheet = Hooks.call("dropCanvasData", canvas, { type: "Item", uuid: holder.items.contents[0].uuid, x: 1050, y: 1250 }) === false;
    await new Promise(r => setTimeout(r, 1500));
    // The ground pile that drop made, and its store actor, removed here (not left to the scene's deletion).
    const piles = scene.regions.filter(r => !regionsBefore.has(r.id));
    const pileStores = piles.flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
    out.pile = piles.length;
    if ( piles.length ) await scene.deleteEmbeddedDocuments("Region", piles.map(r => r.id), { dloTrapDelete: true });
    for ( const uuid of pileStores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" && !a.pack ) await a.delete(); }
    for ( const a of carriers ) await a.delete();
    if ( !folderBefore ) await game.folders.find(f => f.getFlag("darsh-loot", "trapActors"))?.delete();
    return out;`, setup);
  ctx.log(`item drop: ${JSON.stringify(r)}`);
  ctx.expect(r?.menu?.includes("DLO.TrapActor.Mark") && r.menu.includes("DLO.TrapActor.Unmark"), `the items sidebar menu offers the trap mark (${r?.menu})`);
  if ( r?.dmg ) ctx.expect(r.dmg.vetoed && r.dmg.made && r.dmg.source === "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra"
    && r.dmg.tiles === 0 && r.dmg.after === 0, `a DMG trap item: a trap token of its DMG actor, nothing on the ground (${JSON.stringify(r.dmg)})`);
  else ctx.log("DMG not installed: its items not checked");
  ctx.expect(r?.marked1?.vetoed && r.marked1.made && r.marked2?.made && r.carriers?.length === 1 && r.sameActor,
    `a marked item: a trap on a carrier actor made once, reused at the second drop (${JSON.stringify(r?.carriers)})`);
  ctx.expect(r?.carriers?.[0]?.type === "Trap" && r.carriers[0].items === 1, `the carrier: a « Trap » NPC holding the item`);
  ctx.expect(r?.sheet === false, `the same item from a sheet: not a trap (left to the ground drop)`);
}

/** 5b-1: the regions tool « Create a trap »: one click on a square makes a trap; Escape makes nothing. */
async function regionsTool(ctx, gm, setup) {
  const r = await gm(`
    const { createTrapFromTool, TRAP_TOOL } = await import("/modules/darsh-loot/scripts/runtime/trap-tool.mjs");
    ui.controls.render({ reset: true });
    await new Promise(r => setTimeout(r, 500));
    const tool = ui.controls.controls?.regions?.tools?.[TRAP_TOOL] ?? null;
    const view = canvas.app.view;
    const clickAt = (x, y) => {
      const c = canvas.clientCoordinatesFromCanvas({ x, y });
      view.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: c.x, clientY: c.y }));
    };
    const start = count();
    let pending = createTrapFromTool();
    await new Promise(r => setTimeout(r, 300));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const escaped = await pending;
    const afterEscape = count();
    pending = createTrapFromTool();
    await new Promise(r => setTimeout(r, 300));
    clickAt(1450, 1050);
    const made = await pending;
    const app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
    const cell = made?.trigger?.shapes?.[0] ?? null;
    const out = { tool: tool ? { button: tool.button, icon: tool.icon, title: tool.title } : null, escaped: escaped === null,
      afterEscape: afterEscape.regions - start.regions, made: !!made, opened: !!app, cell: cell ? { x: cell.x, y: cell.y } : null,
      level: [...(made?.trigger?.levels ?? [])] };
    await app?.close(); await closed(app);
    await until(() => count().regions === start.regions, 4000);
    out.after = count().regions - start.regions;
    return out;`, setup);
  ctx.log(`regions tool: ${JSON.stringify(r)}`);
  ctx.expect(r?.tool?.button === true && r.tool.title === "DLO.TrapTool.Title", `the regions tools hold « Create a trap », a button (${JSON.stringify(r?.tool)})`);
  ctx.expect(r?.escaped && r.afterEscape === 0, `Escape: nothing made`);
  ctx.expect(r?.made && r.opened && r.cell?.x === 1400 && r.cell.y === 1000 && r.level[0] === setup.upper,
    `a click on a square: a trap there, on the viewed level, its window open (${JSON.stringify(r?.cell)})`);
  ctx.expect(r?.after === 0, `its window closed without « Save »: nothing left`);
}

/** TRP-137: a hazard by its own entries, the GM's side, then what the player sees of it once saved. */
async function hazardEntries(ctx, gm, setup) {
  const r = await gm(`
    const { createTrapFromTool, HAZARD_TOOL } = await import("/modules/darsh-loot/scripts/runtime/trap-tool.mjs");
    const ui5 = game.modules.get("dnd5e-combat").api.ui, button = game.modules.get("dnd5e-combat").api.createOnCanvas;
    const L = key => game.i18n.localize("DLO." + key);
    ui.controls.render({ reset: true }); await new Promise(r => setTimeout(r, 500));
    const tool = ui.controls.controls?.regions?.tools?.[HAZARD_TOOL] ?? null;
    const view = canvas.app.view;
    const clickAt = (x, y) => { const c = canvas.clientCoordinatesFromCanvas({ x, y });
      view.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: c.x, clientY: c.y })); };
    canvas.tokens.releaseAll();
    const start = count(), diff = () => [count().regions - start.regions, count().tiles - start.tiles].join();
    const out = { tool: tool ? { button: tool.button, icon: tool.icon, title: tool.title } : null };
    let pending = createTrapFromTool({ hazard: true });
    await new Promise(r => setTimeout(r, 300));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    out.escaped = (await pending) === null && diff() === "0,0";
    pending = createTrapFromTool({ hazard: true });
    await new Promise(r => setTimeout(r, 300));
    clickAt(1450, 1050);
    let made = await pending;
    let app = await until(() => editorOf(made?.behavior?.uuid)?.rendered && editorOf(made.behavior.uuid));
    const s = made?.behavior?._source.system;
    out.made = { diff: diff(), variant: s?.variant, hidden: s?.hidden?.enabled, minSize: s?.minSize, trigger: s?.triggerRegion, source: s?.source?.uuid,
      masked: made?.effect?.hidden, level: [...(made?.effect?.levels ?? [])].join(), inside: made?.effect?.testPoint({ x: 1450, y: 1050, elevation: 20 }) ?? null };
    out.legend = app?.element.querySelector(".dlo-trap-which-box legend")?.textContent.trim() === L("TrapEditor.Which.LegendHazard");
    out.title = app?.title;
    await app?.close(); await closed(app);
    await until(() => diff() === "0,0", 4000); out.cancelled = diff();
    // The cell menu: beside « Create a trap here », on an empty square, while « Create on canvas » is on.
    const wasOn = button?.active() ?? null;
    await button?.set(true);
    const entries = ui5.groundMenu({ x: 250, y: 1450 });
    const entry = entries.find(e => e.label === L("PlaceMenu.CreateHazard"));
    out.menu = { both: !!entry && entries.some(e => e.label === L("PlaceMenu.CreateTrap")), icon: entry?.icon };
    await entry?.run(new Event("click"));
    app = await until(() => [...TrapEditor.open.values()].find(a => a.rendered && a.created));
    if ( app ) { app.draft.actor = await dartTrap(); app.which = "own"; }
    const behavior = app?.carrier.doc;
    out.beforeSave = behavior?.region?.hidden;
    await app?.submit(); await closed(app); await new Promise(r => setTimeout(r, 1000));
    out.saved = { diff: diff(), hidden: behavior?.region?.hidden, variant: behavior?.system.variant };
    out.onHazard = ui5.groundMenu({ x: 250, y: 1450 }).map(e => e.label).filter(l => [L("PlaceMenu.CreateTrap"), L("PlaceMenu.CreateHazard")].includes(l));
    if ( wasOn !== null ) await button.set(wasOn);
    return { ...out, uuid: behavior?.uuid ?? null, region: behavior?.region?.id ?? null };`, setup);
  ctx.log(`hazard entries: ${JSON.stringify(r)}`);
  ctx.expect(r?.tool?.button === true && r.tool.title === "DLO.TrapTool.TitleHazard" && r.tool.icon.includes("biohazard"), `the regions tools hold « Create a hazard », with its own pictogram (${JSON.stringify(r?.tool)})`);
  ctx.expect(r?.escaped, "Escape: nothing made");
  ctx.expect(r?.made?.diff === "1,0" && r.made.variant === "hazard" && r.made.hidden === false && r.made.minSize === "tiny" && r.made.trigger === null && r.made.source === null
    && r.made.level === setup.upper, `a click on a square: a hazard there, born one, a single region on the viewed level and no image (${JSON.stringify(r?.made)})`);
  ctx.expect(r?.made?.masked === true && r.legend, `its window opens on « Which hazard? », the hazard out of play meanwhile (« ${r?.title} »)`);
  ctx.expect(r?.cancelled === "0,0", `its window closed without « Save »: nothing left (${r?.cancelled})`);
  ctx.expect(r?.menu?.both && r.menu.icon.includes("biohazard"), `an empty square: « Create a hazard here » beside « Create a trap here » (${JSON.stringify(r?.menu)})`);
  ctx.expect(r?.beforeSave === true && r.saved?.diff === "1,0" && r.saved.hidden === false && r.saved.variant === "hazard", `« Save »: kept, in play (${JSON.stringify(r?.saved)})`);
  ctx.expect(r?.onHazard?.length === 0, `on a hazard: nothing to create (${r?.onHazard})`);
  if ( typeof ctx.asPlayer === "function" ) {
    const p = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      await scene.view({ level: args.upper });
      for ( let i = 0; i < 60 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== scene.id)); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1000));
      const { allTraps, handleKnown, concealedTraps } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
      const h = allTraps(scene).find(t => t.uuid === args.uuid);
      return { gm: game.user.isGM, known: !!h && handleKnown(h), toFind: concealedTraps(scene).filter(t => t.doc?.uuid === args.uuid).length, hidden: scene.regions.get(args.region)?.hidden };`,
    { scene: setup.scene, upper: setup.upper, uuid: r?.uuid, region: r?.region });
    ctx.expect(p && !p.gm && p.known && p.toFind === 0 && p.hidden === false, `the player: the hazard is known from the start, nothing to find (${JSON.stringify(p)})`);
  }
  await gm(`const r = scene.regions.get(args.region); if ( r ) await r.delete({ dloTrapDelete: true }); return true;`, { ...setup, region: r?.region });
}

/** 5b-2: the GM's cell and door menus, with no token in hand (Core #470) and with one. */
async function placeMenu(ctx, gm, setup) {
  const r = await gm(`
    const ui5 = game.modules.get("dnd5e-combat").api.ui;
    const L = key => game.i18n.localize("DLO." + key);
    const labels = entries => entries.map(e => e.label);
    const run = async (entries, key) => { const e = entries.find(x => x.label === L(key)); if ( e ) await e.run(new Event("click")); return !!e; };
    canvas.tokens.releaseAll();
    const out = {};
    // The Core's « Create on canvas » button (TRP-115): off, nothing to create on an empty square; on for the rest, given back at the end.
    const button = game.modules.get("dnd5e-combat").api.createOnCanvas;
    const wasOn = button?.active() ?? null;
    await button?.set(false);
    out.off = button ? labels(ui5.groundMenu({ x: 250, y: 250 })) : [];
    await button?.set(true);
    // An empty square, no token in hand.
    let entries = ui5.groundMenu({ x: 250, y: 250 });
    out.empty = labels(entries);
    let start = count();
    await run(entries, "PlaceMenu.CreateTrap");
    let made = await until(() => [...TrapEditor.open.values()].find(a => a.rendered && a.created));
    out.created = !!made && (count().regions === start.regions + 3);
    await made?.close(); await closed(made);
    out.createdAfter = (await until(() => count().regions === start.regions, 4000)) ? 0 : count().regions - start.regions;
    entries = ui5.groundMenu({ x: 250, y: 250 });
    start = count();
    await run(entries, "PlaceMenu.CreateChest");
    await new Promise(r => setTimeout(r, 1000));
    const chestRegion = scene.regions.contents.find(r => r.behaviors.contents.some(b => b.type === "darsh-loot.container") && r.id !== args.chest);
    out.chest = { regions: count().regions - start.regions, tiles: count().tiles - start.tiles, levels: [...(chestRegion?.levels ?? [])] };
    for ( const app of foundry.applications.instances.values() ) if ( app.document?.parent === chestRegion ) await app.close();
    if ( chestRegion ) await scene.deleteEmbeddedDocuments("Region", [chestRegion.id], { dloTrapDelete: true });
    // A trap's element (the trap kept in step 1): its entries, « Settings » reopens it; nothing to create.
    entries = ui5.groundMenu({ x: 850, y: 450 });
    out.onTrap = labels(entries);
    await run(entries, "TrapMenu.Configure");
    const reopened = await until(() => [...TrapEditor.open.values()].find(a => a.rendered));
    out.reopened = !!reopened && !reopened.created;
    await reopened?.close(); await closed(reopened);
    // The chest with no trap: « Trap this chest ».
    entries = ui5.groundMenu({ x: 1550, y: 350 });
    out.onChest = labels(entries);
    const chest = scene.regions.get(args.chest).behaviors.contents[0];
    await run(entries, "PlaceMenu.TrapChest");
    const chestApp = await until(() => editorOf(chest.uuid)?.rendered && editorOf(chest.uuid));
    out.chestTrapped = chest.system.trap.enabled === true && chest.system.trap.masked === true && !chest.parent.hidden;
    await chestApp?.close(); await closed(chestApp);
    await until(() => chest.system.trap.enabled === false, 4000);
    out.chestBack = chest.system.trap.enabled;
    // The door (its trap live since step 1): its own entries, no « Trap this door ».
    out.door = labels(ui5.doorMenu(args.door));
    // With a token in hand: the same creation entries on an empty square.
    // An ordinary creature, by its name: the first test NPC found may be the trap actor, whose token's deletion opens the « Delete the
    // whole trap? » window, left open for the next scenarios.
    const actor = game.actors.find(a => a.getFlag("darsh-loot", "test") && a.name === "DAS test plain NPC");
    const [tok] = actor ? await scene.createEmbeddedDocuments("Token", [{ name: "DAS test hand", actorId: actor.id, x: 1700, y: 1300, level: args.upper }]) : [];
    if ( tok ) { await until(() => tok.object, 3000); tok.object?.control({ releaseOthers: true }); }
    out.withToken = tok ? labels(ui5.groundMenu({ x: 250, y: 650 })) : null;
    canvas.tokens.releaseAll();
    if ( tok ) await tok.delete();
    if ( wasOn !== null ) await button.set(wasOn);
    out.L = { create: L("PlaceMenu.CreateTrap"), chest: L("PlaceMenu.CreateChest"), trapChest: L("PlaceMenu.TrapChest"),
      trapDoor: L("PlaceMenu.TrapDoor"), configure: L("TrapMenu.Configure") };
    return out;`, setup);
  ctx.log(`place menu: ${JSON.stringify(r)}`);
  const L = r?.L ?? {};
  ctx.expect(r?.off && !r.off.includes(L.create) && !r.off.includes(L.chest), `« Create on canvas » off: an empty square offers nothing to create (${r?.off})`);
  ctx.expect(r?.empty?.includes(L.create) && r.empty.includes(L.chest), `an empty square, no token in hand: create a trap / a chest (${r?.empty})`);
  ctx.expect(r?.created && r.createdAfter === 0, `« Create a trap here »: made, its window open; closed: nothing left`);
  ctx.expect(r?.chest?.regions === 1 && r.chest.tiles === 1 && r.chest.levels[0] === setup.upper, `« Create a chest here »: a chest on the viewed level (${JSON.stringify(r?.chest)})`);
  ctx.expect(r?.onTrap?.includes(L.configure) && !r.onTrap.includes(L.create), `on a trap element: its entries, nothing to create (${r?.onTrap})`);
  ctx.expect(r?.reopened, `« Settings » reopens the trap's window (not as a creation)`);
  ctx.expect(r?.onChest?.includes(L.trapChest) && !r.onChest.includes(L.create), `a chest with no trap: « Trap this chest » (${r?.onChest})`);
  ctx.expect(r?.chestTrapped && r.chestBack === false, `trapped (its trap out of play, the chest itself shown), then its window closed without « Save »: the chest is as it was`);
  ctx.expect(r?.door?.includes(L.configure) && !r.door.includes(L.trapDoor), `a door with a live trap: its entries, no « Trap this door » (${r?.door})`);
  ctx.expect(r?.withToken?.includes(L.create), `with a token in hand: the same creation entries (${r?.withToken})`);
}

export default {
  name: "loot — lot 5: the GM's gestures that make a trap (create and open, drop, regions tool, cell menu)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const TEST = { "darsh-loot": { test: true } };
      const made = await Scene.create({ name: "DAS Loot — trap gestures (test)", width: 2000, height: 1600, padding: 0,
        grid: { size: 100, distance: 5 }, flags: TEST });
      const ground = made.levels.contents[0];
      await ground.update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await made.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      const [door] = await made.createEmbeddedDocuments("Wall", [{ c: [1200, 1000, 1200, 1100], door: 1, levels: [upper.id],
        flags: { "darsh-loot": { trap: { enabled: true, armed: false, rearm: "never", disarmDc: 13, label: "Old needle" }, trapTried: ["x"] } } }]);
      const [chest] = await made.createEmbeddedDocuments("Region", [{ name: "DAS test chest", levels: [upper.id],
        shapes: [{ type: "rectangle", x: 1500, y: 300, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "Chest" }] }]);
      return { previous, scene: made.id, ground: ground.id, upper: upper.id, door: door.id, chest: chest.id };`, { scene: null });
    if ( setup?.scene ) {
      ctx.restore(() => gm(`
        for ( const app of [...TrapEditor.open.values()] ) await app.close().catch(() => {});
        const p = args.previous;
        if ( p.active ) await game.scenes.get(p.active)?.activate();
        if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
        const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
        await scene?.delete();
        for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" && a.getFlag("darsh-loot", "containerOf") ) await a.delete(); }
        for ( const a of game.actors.filter(a => a.getFlag("darsh-loot", "test") || a.getFlag("darsh-loot", "fromItem")?.includes?.("DAS test")) ) await a.delete();
        for ( const i of game.items.filter(i => i.getFlag("darsh-loot", "test")) ) await i.delete();
        for ( const f of game.folders.filter(f => f.getFlag("darsh-loot", "test")) ) await f.delete();
        return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
      await gm(`scene.view({ level: args.upper }); return !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready && (canvas.level?.id === args.upper), 15000));`, setup);
      await pause(1500);
      setup.viewed = await gm(`return (canvas.scene?.id === scene.id) && (canvas.level?.id === args.upper);`, setup);
    }
    if ( !ctx.expect(setup?.scene && setup.viewed, `scene ready, the GM views the upper level (${JSON.stringify(setup)})`) ) return;

    await gestureBase(ctx, gm, setup);
    await reviewCases(ctx, gm, setup);
    await actorDrop(ctx, gm, setup);
    await itemDrop(ctx, gm, setup);
    await regionsTool(ctx, gm, setup);
    await hazardEntries(ctx, gm, setup);
    await placeMenu(ctx, gm, setup);
    await outOfPlayUntilSave(ctx, gm, setup);
    await chestBackInPlay(ctx, gm, setup);
    await playerSide(ctx);
  }
};
