/**
 * TRP-124 to TRP-131 (2026-12-26, owner's request) — a trap's source is a region with its own image. On a temporary ACTIVE scene of two
 * levels (ground 0–20, upper 20–40), a token of « claude player »'s character on the ground:
 *  1. (TRP-124) a created trap: three regions, the image linked to the source region only, the trap naming that region; with « The
 *     square alone », two regions (trigger and effect area in one, and the source) and the image; an exported trap carries no scene id;
 *  2. (TRP-125, TRP-126) ungrouped: the source region moved, raised → its image does the same, the rest stays; sent upstairs → its image too, and the
 *     whole trap with it (TRP-12); the image
 *     moved, raised, turned, resized → alone, even out of its region. Grouped: the source region or the trigger moved → the three
 *     regions and the image, once; the image moved → alone;
 *  3. (TRP-129, TRP-125) the window, advanced view: the source card names the region and its image, « Move the image » edits the tile;
 *     « Cancel » puts the image and the region back;
 *  4. (TRP-127) on the PLAYER's client: image hidden, nothing drawn; source spotted → the image shows and the source's square is
 *     outlined, the region itself never shown; out of play → hidden again; back in play → shown;
 *  5. (TRP-131) the source region's « Hidden » box alone takes the trap out of play; deleted: the three regions and the image go;
 *     restored: all back, still linked;
 *  6. (TRP-130) a trap as it was made before (origin = a tile linked to the trigger): it still moves as before; a « Save » that fails
 *     puts everything back; « Save » with nothing changed converts it; a second one makes no second region; a tile the GM placed
 *     is left a tile.
 * Needs the bench's player client (step 4). Restored: active scene, the test scene, the test actor, open windows.
 *
 * On the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this file>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const api = game.modules.get(L).api;
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const { openTrapEditor, saveTrap } = await import(S + "runtime/trap-editor.mjs");
  const { carrierOf } = await import(S + "adapter/trap-carrier.mjs");
  const { trapHandle, trapMasked } = await import(S + "adapter/trapped.mjs");
  const { maskTrapGroup } = await import(S + "runtime/trap-mask.mjs");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
  const R = id => scene.regions.get(id), T = id => scene.tiles.get(id);
  const ids = made => ({ behavior: made.behavior.uuid, trigger: made.trigger.id, effect: made.effect.id, source: made.origin.id, image: made.image.id });
  /** Where each of the four stands: x, y, floor, level. */
  const place = (doc, box) => [box.x, box.y, (doc.documentName === "Tile") ? doc._source.elevation : doc._source.elevation.bottom, [...doc._source.levels].join()];
  const at = t => ({ ...Object.fromEntries(["trigger", "effect", "source"].map(k => [k, R(t[k]) ? place(R(t[k]), R(t[k])._source.shapes[0]) : null])),
    image: T(t.image) ? place(T(t.image), T(t.image)._source) : null });
  const shift = (region, dx, dy) => region.update({ shapes: region.toObject().shapes.map(s => ({ ...s, x: s.x + dx, y: s.y + dy })) });
  const trap = async (x, y, name) => ids(await api.createTrap({ scene, point: { x, y }, area: "one", level: args.ground, name }));
  const actorUuid = async () => (game.actors.find(a => a.getFlag(L, "sourceTest")) ?? await Actor.create({ name: "DAS test source trap", type: "npc",
    flags: { [L]: { test: true, sourceTest: true } } })).uuid;`;

/** Whether `after` is `before`, moved for the elements of `moves` only (each [dx, dy, dz, level]; an unset floor counts as 0 when raised). */
function moved(before, after, moves) {
  if ( !before || !after ) return false;
  return Object.keys(before).every(k => {
    if ( !before[k] || !after[k] ) return false;
    const [dx = 0, dy = 0, dz = 0, level] = moves[k] ?? [];
    const [x, y, z, l] = before[k];
    return JSON.stringify(after[k]) === JSON.stringify([x + dx, y + dy, dz ? ((z ?? 0) + dz) : z, level ?? l]);
  });
}

async function shape(ctx, gm, setup) {
  const r = await gm(`
    const t = await trap(450, 450, "DAS test shape");
    const b = fromUuidSync(t.behavior);
    return { t, regions: scene.regions.size, tiles: scene.tiles.size, named: b.system.source.uuid === R(t.source).uuid,
      links: ["trigger", "effect", "source"].map(k => R(t[k]).getFlag(L, "tile") ?? null), distinct: new Set(Object.values(t)).size, at: at(t),
      hidden: T(t.image).hidden };`, setup);
  ctx.log(`shape: ${JSON.stringify(r)}`);
  ctx.expect(r?.regions === 3 && r.tiles === 1 && r.named && r.distinct === 5,
    `three regions and one tile, the trap names its source region (${JSON.stringify([r?.regions, r?.tiles, r?.named])})`);
  ctx.expect(r?.links?.[0] === null && r.links[1] === null && r.links[2] === r.t.image && r.hidden,
    `the image is the source region's only, born hidden (${JSON.stringify(r?.links)})`);
  ctx.expect(!!r?.at?.source && JSON.stringify(r.at.source) === JSON.stringify(r.at.trigger), `the source is on the trigger's square, on its level (${JSON.stringify(r?.at)})`);
  await squareAlone(ctx, gm, setup);
  return r?.t;
}

async function squareAlone(ctx, gm, setup) {
  const r = await gm(`
    const { exportTrap } = await import(S + "core/trap-export.mjs");
    const { deleteTrapPlan, planTrapDeletion } = await import(S + "runtime/trap-delete.mjs");
    const count = () => [scene.regions.size, scene.tiles.size].join();
    const before = count();
    const made = await api.createTrap({ scene, point: { x: 1450, y: 1050 }, area: "cell", level: args.ground, name: "DAS test alone" });
    const out = { before, after: count(), one: made.trigger.id === made.effect.id, apart: made.origin.id !== made.trigger.id,
      named: made.behavior.system.source.uuid === made.origin.uuid, linked: made.origin.getFlag(L, "tile") === made.image.id,
      trigger: made.trigger.getFlag(L, "tile") ?? null, kind: made.origin.getFlag(L, "trapSource"),
      squares: [made.trigger, made.origin].map(r => r._source.shapes.map(s => [s.x, s.y, s.width, s.height])) };
    const file = JSON.stringify(exportTrap(carrierOf(made.behavior).draft, { name: "alone" }));
    out.leaked = [made.trigger, made.origin, made.image].some(d => file.includes(d.id));
    await deleteTrapPlan(scene, planTrapDeletion(scene, { starts: [made.origin.uuid] })); await wait(800);
    return { ...out, gone: count() };`, setup);
  ctx.log(`the square alone: ${JSON.stringify(r)}`);
  ctx.expect(r?.before === "3,1" && r.after === "5,2" && r.one && r.apart && r.named && r.linked && (r.kind === true) && (r.trigger === null)
    && JSON.stringify(r.squares[0]) === JSON.stringify(r.squares[1]),
  `« The square alone »: one region for trigger and area, a source region of its own with the image (${JSON.stringify(r)})`);
  ctx.expect(r?.leaked === false, "exported: the file names neither the source region nor its image, as for any element of the scene");
  ctx.expect(!!r && (r.gone === r.before), `deleted from its source region: its two regions and its image go (${r?.gone})`);
}

async function moves(ctx, gm, setup, t) {
  const args = { ...setup, t };
  const step = code => gm(`const t = args.t; const before = at(t); ${code}; await wait(1200); return { before, after: at(t) };`, args);
  const check = async (what, code, wanted) => {
    const r = await step(code);
    ctx.expect(moved(r?.before, r?.after, wanted), `${what} (${JSON.stringify(r)})`);
  };
  const lock = on => gm(`await fromUuidSync(args.t.behavior).update({ "system.linked": ${on} }); await wait(300); return true;`, args);
  await lock(false);
  await check("ungrouped, source region moved: its image goes with it, the rest stays", "await shift(R(t.source), 300, 100)", { source: [300, 100], image: [300, 100] });
  await check("ungrouped, source region raised: its image as high", "await R(t.source).update({ elevation: { bottom: 10, top: null } })", { source: [0, 0, 10], image: [0, 0, 10] });
  await check("ungrouped, raised again: as much", "await R(t.source).update({ elevation: { bottom: 15, top: null } })", { source: [0, 0, 5], image: [0, 0, 5] });
  // A change of level takes the whole trap, grouped or not (TRP-12).
  const level = id => Object.fromEntries(["trigger", "effect", "source", "image"].map(k => [k, [0, 0, 0, id]]));
  await check("source region sent upstairs: its image too, and the trap with it (TRP-12)", "await R(t.source).update({ levels: [args.upper] })", level(setup.upper));
  await check("and back down", "await R(t.source).update({ levels: [args.ground], elevation: { bottom: 0, top: null } })",
    { ...level(setup.ground), source: [0, 0, -15, setup.ground], image: [0, 0, -15, setup.ground] });
  await check("ungrouped, trigger moved: alone", "await shift(R(t.trigger), 0, 100)", { trigger: [0, 100] });
  await check("ungrouped, image moved out of its region: alone", "await T(t.image).update({ x: T(t.image).x + 400 })", { image: [400, 0] });
  await check("ungrouped, source region moved: the image keeps its offset", "await shift(R(t.source), 0, 100)", { source: [0, 100], image: [0, 100] });
  await lock(true);
  const all = (dx, dy) => ({ trigger: [dx, dy], effect: [dx, dy], source: [dx, dy], image: [dx, dy] });
  await check("grouped, source region moved: the three regions and the image, once", "await shift(R(t.source), 100, 0)", all(100, 0));
  await check("grouped, trigger moved: the three regions and the image, once", "await shift(R(t.trigger), 0, 100)", all(0, 100));
  await check("grouped, image moved: alone", "await T(t.image).update({ x: T(t.image).x - 200, y: T(t.image).y + 50 })", { image: [-200, 50] });
  await check("grouped, image raised and sent upstairs: alone", "await T(t.image).update({ elevation: 25, levels: [args.upper] })", { image: [0, 0, 25, setup.upper] });
  const look = await gm(`
    const t = args.t;
    await T(t.image).update({ elevation: 0, levels: [args.ground] }); await wait(500);
    const shapes = () => JSON.stringify(["trigger", "effect", "source"].map(k => R(t[k])._source.shapes));
    const before = shapes();
    await T(t.image).update({ rotation: 45, width: 250, height: 150 }); await wait(1200);
    return { same: shapes() === before, tile: [T(t.image).rotation, T(t.image).width, T(t.image).height] };`, args);
  ctx.expect(look?.same && look.tile.join() === "45,250,150", `grouped, image turned and resized: the image alone changes (${JSON.stringify(look)})`);
}

async function windowSide(ctx, gm, setup, t) {
  const r = await gm(`
    const t = args.t;
    const out = { before: at(t) };
    const app = openTrapEditor(fromUuidSync(t.behavior));
    await until(() => app.rendered && app.element.querySelector('[data-action="editRegions"]'));
    app.changeTab("advanced", "view");
    await wait(400);
    const row = () => app.element.querySelector(".dlo-trap-tools"), chain = app.element.querySelector(".dlo-trap-chain");
    const button = action => row()?.querySelector('[data-action="' + action + '"]');
    const word = key => game.i18n.localize("DLO.TrapEditor." + key);
    Object.assign(out, { labels: ["lock", "editRegions", "editImage"].map(a => button(a)?.textContent.trim()),
      expected: [word("Lock.Unlock"), word("SceneEdit.Regions"), word("SceneEdit.Image")], enabled: ["lock", "editRegions", "editImage"].every(a => button(a)?.disabled === false),
      under: chain?.nextElementSibling === row() && row().nextElementSibling?.tagName === "FIELDSET", inFooter: !!app.element.querySelector('footer [data-action="lock"]'),
      removed: app.element.querySelectorAll('[data-action="pick"], [data-action="clearElement"], [data-action="editOnScene"], [data-draft="source.uuid"], [data-draft="triggerRegion"], [data-draft="effectRegion"]').length,
      named: app.element.textContent.includes(R(t.source).name) && app.element.textContent.includes(R(t.trigger).name),
      ids: [...app.element.querySelectorAll("details.dlo-trap-id code")].map(c => c.textContent), image: app.element.querySelector('fieldset[data-card="origin"]').textContent.includes(word("Element.Image")) });
    const bar = () => document.querySelector(".dlo-scene-edit-bar");
    const edit = async (action, move) => {
      button(action)?.click();
      const done = await until(() => bar()?.querySelector(".dlo-scene-edit-done"));
      const layer = (canvas.activeLayer === canvas.tiles) ? "tiles" : (canvas.activeLayer === canvas.regions) ? "regions" : "other";
      const controlled = () => canvas.activeLayer.controlled.map(o => o.document.id);
      const seen = { layer, tool: ui.controls.tool?.name, minimized: app.minimized, first: controlled(), picks: [] };
      for ( const pick of bar()?.querySelectorAll("button[data-role]") ?? [] ) {
        pick.click(); await wait(150);
        seen.picks.push([pick.dataset.role, controlled().join(), pick.textContent.trim()]);
      }
      await move(); await wait(1000);
      done?.click();
      await until(() => !app.minimized && !bar(), 4000); await wait(300);
      return { ...seen, released: controlled().length === 0 };
    };
    out.turnedStart = [T(t.image).rotation, T(t.image).width];
    out.image1 = await edit("editImage", () => T(t.image).update({ x: T(t.image).x + 100, rotation: 90, width: 150 }));
    out.regions1 = await edit("editRegions", () => shift(R(t.trigger), 0, 100));   // grouped: the three go
    out.during = at(t);
    out.turned = [T(t.image).rotation, T(t.image).width];
    button("lock")?.click(); await until(() => fromUuidSync(t.behavior).system.linked === false); await wait(500);
    out.freeLabel = button("lock")?.textContent.trim();
    button("editRegions")?.click();
    await until(() => bar()); await shift(R(t.source), 100, 0); await wait(1000);   // ungrouped: that one alone
    bar()?.querySelector(".dlo-scene-edit-done")?.click(); await until(() => !app.minimized, 4000); await wait(300);
    out.free = at(t);
    button("lock")?.click(); await until(() => fromUuidSync(t.behavior).system.linked !== false); await wait(500);
    await app.cancel(); await until(() => !app.rendered); await wait(1200);
    out.after = at(t);
    out.turnedBack = [T(t.image).rotation, T(t.image).width];
    return out;`, { ...setup, t });
  ctx.log(`window: ${JSON.stringify(r)}`);
  ctx.expect(r?.enabled && r.under && !r.inFooter && JSON.stringify(r.labels) === JSON.stringify(r.expected),
    `one row of three buttons under the « Trigger … Effect area » line, none in the footer (${JSON.stringify(r?.labels)})`);
  ctx.expect(r?.removed === 0 && r.named && r.image && r.ids?.some(i => i.endsWith(t.trigger)) && r.ids.some(i => i.endsWith(t.source)),
    `the parts name their element and give its id to copy, with nothing to pick, clear or paste (${r?.removed}, ${r?.ids})`);
  const i1 = r?.image1, r1 = r?.regions1;
  ctx.expect(i1?.layer === "tiles" && i1.tool === "select" && i1.minimized && i1.first.join() === t.image && !i1.picks.length && i1.released,
    `« Edit the image »: Tiles layer, the image selected (${JSON.stringify(i1)})`);
  ctx.expect(r1?.layer === "regions" && r1.tool === "select" && r1.first.join() === t.trigger && r1.released
    && r1.picks.map(p => p.slice(0, 2).join()).join(" ") === `trigger,${t.trigger} origin,${t.source} area,${t.effect}`,
  `« Edit the regions »: Regions layer, the trigger selected, one button for each region selects it (${JSON.stringify(r1)})`);
  ctx.expect(JSON.stringify(r?.turned) === "[90,150]" && JSON.stringify(r.turnedBack) === JSON.stringify(r.turnedStart),
    `the image turned and resized, « Cancel » puts that back too (${JSON.stringify([r?.turnedStart, r?.turned, r?.turnedBack])})`);
  ctx.expect(r?.freeLabel !== r?.labels?.[0] && moved(r?.during, r?.free, { source: [100, 0], image: [100, 0] }),
    `ungrouped: the source region moves with its image, the others stay (${JSON.stringify(r?.free)})`);
  ctx.expect(moved(r?.before, r?.during, { trigger: [0, 100], effect: [0, 100], source: [0, 100], image: [100, 100] }),
    `during the edits: the image alone, then the whole trap (${JSON.stringify(r?.during)})`);
  ctx.expect(moved(r?.before, r?.after, {}), `« Cancel » puts the image and the regions back (${JSON.stringify(r?.after)})`);
}

async function playerSide(ctx, gm, setup) {
  const t = await gm(`const t = await trap(650, 1450, "DAS test seen"); await wait(1000); return t;`, setup);
  const look = () => ctx.asPlayer(`
    const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.ground ) await scene.view({ level: args.ground });
    for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000));
    canvas.tokens.get(args.token)?.control({ releaseOthers: true });
    const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
    highlight.redraw();
    const tile = scene.tiles.get(args.t.image), region = scene.regions.get(args.t.source), s = highlight.highlightState();
    return { gm: game.user.isGM, image: !tile.hidden && !!tile.object?.visible, region: !!region.object?.visible, traps: s.traps, pieces: s.pieces ?? null };`,
  { ...setup, t });
  const write = code => gm(`const t = args.t, b = fromUuidSync(t.behavior); ${code}; await wait(1200);
    return { image: T(t.image).hidden, regions: ["trigger", "effect", "source"].map(k => R(t[k]).hidden), masked: trapMasked(trapHandle(b)) };`, { ...setup, t });
  const s = { born: await look() };
  await write(`await b.update({ "system.source.likeTrigger": false, "system.source.hidden.found": true })`);   // found on its own (TRP-136)
  s.found = await look();
  const out = await write(`await maskTrapGroup(trapHandle(b), true)`);
  s.out = await look();
  const back = await write(`await maskTrapGroup(trapHandle(b), false)`);
  s.back = await look();
  ctx.log(`player: ${JSON.stringify({ s, out, back })}`);
  if ( !ctx.expect(s.born && !s.born.gm, `a player client (${JSON.stringify(s.born)})`) ) return;
  ctx.expect(!s.born.image && !s.born.region && s.born.traps === 0, `not spotted: no image, no region, no line (${JSON.stringify(s.born)})`);
  ctx.expect(s.found?.image && !s.found.region && s.found.traps === 1 && s.found.pieces === null,
    `source spotted: its image and one outline, the region itself not shown (${JSON.stringify(s.found)})`);
  ctx.expect(out?.masked && out.image && out.regions.every(h => h) && !s.out.image && s.out.traps === 0,
    `out of play: the three regions and the image hidden (${JSON.stringify([out, s.out])})`);
  ctx.expect(back && !back.masked && !back.image && back.regions.every(h => !h) && s.back.image && s.back.traps === 1,
    `back in play: the image shown again (${JSON.stringify([back, s.back])})`);
}

async function block(ctx, gm, setup, t) {
  const r = await gm(`
    const t = args.t, b = () => fromUuidSync(t.behavior, { strict: false });
    const { planTrapDeletion, deleteTrapPlan, restoreTrap } = await import(S + "runtime/trap-delete.mjs");
    const before = at(t), size = [scene.regions.size, scene.tiles.size];
    await R(t.source).update({ hidden: true }); await wait(800);
    const eye = trapMasked(trapHandle(b()));
    await R(t.source).update({ hidden: false }); await wait(800);
    const plan = planTrapDeletion(scene, { starts: [T(t.image).uuid] });
    const id = await deleteTrapPlan(scene, plan); await wait(800);
    const gone = [t.trigger, t.effect, t.source].every(i => !R(i)) && !T(t.image), left = [size[0] - scene.regions.size, size[1] - scene.tiles.size];
    const restored = await restoreTrap(id); await wait(1200);
    return { eye, kept: plan.kept.length, gone, left, restored, before, after: at(t), link: R(t.source)?.getFlag(L, "tile") === t.image,
      named: b()?.system.source.uuid === R(t.source)?.uuid };`, { ...setup, t });
  ctx.log(`block: ${JSON.stringify(r)}`);
  ctx.expect(r?.eye === true, "the source region's « Hidden » box alone takes the trap out of play");
  ctx.expect(r?.gone && r.left.join() === "3,1" && r.kept === 0, `deleted from its image: the three regions and the image go (${JSON.stringify(r?.left)})`);
  ctx.expect(r?.restored && moved(r.before, r.after, {}) && r.link && r.named, `restored: everything back, still linked (${JSON.stringify(r?.after)})`);
}

/** A trap as the creation tool left it before TRP-124: no source region, the tile is the origin and the trigger's image. */
async function olderTrap(ctx, gm, setup) {
  const r = await gm(`
    const NO = { dloNoFollow: true, isUndo: true, dloTrapDelete: true };
    const t = await trap(1450, 450, "DAS test older"), b = fromUuidSync(t.behavior);
    await b.update({ "system.source.uuid": T(t.image).uuid, "system.actor": await actorUuid() });
    await R(t.source).delete(NO);
    await R(t.trigger).update({ ["flags." + L + ".tile"]: t.image }, NO);
    await T(t.image).update({ elevation: 5 }, NO);
    await wait(500);
    const own = { ...t, source: t.trigger };
    const start = at(own);
    await T(t.image).update({ x: T(t.image).x + 100 }); await wait(1200);
    const asBefore = at(own);
    const picture = () => JSON.stringify([scene.regions.map(x => x.toObject()), scene.tiles.map(x => x.toObject())]);
    const before = picture();
    const draft = { label: b.system.label, triggerRegion: b.system.triggerRegion, source: { uuid: b.system.source.uuid } };
    let failed = null;
    // The trap's own write, the last one, is refused: what the conversion wrote before it must be undone.
    const carrier = carrierOf(b);
    const target = { uuid: b.uuid, _source: b._source, canUserModify: () => true, update: async () => { throw new Error("refused by the test"); } };
    let made = 0;
    const seen = Hooks.on("createRegion", () => { made++; });
    try { await saveTrap({ ...carrier, target }, { "system.disarmDc": 17 }, { draft }); }
    catch(err) { failed = err.message.replace(/\\s+/g, " ").slice(0, 120); }
    Hooks.off("createRegion", seen);
    await wait(800);
    return { t, start, asBefore, failed, made, undone: picture() === before };`, setup);
  ctx.log(`older trap: ${JSON.stringify(r)}`);
  const all = [100, 0];
  ctx.expect(moved(r?.start, r?.asBefore, { trigger: all, effect: all, source: all, image: all }), `an older trap still moves as before, by its tile (${JSON.stringify(r?.asBefore)})`);
  ctx.expect(r?.failed && r.made === 1 && r.undone, `a « Save » that fails after the conversion: every region and tile as before (${JSON.stringify([r?.failed, r?.made])})`);
  return r?.t;
}

async function conversion(ctx, gm, setup) {
  const t = await olderTrap(ctx, gm, setup);
  if ( !t ) return;
  const r = await gm(`
    const t = args.t, b = fromUuidSync(t.behavior), out = {};
    const save = async () => {
      const app = openTrapEditor(b);
      await until(() => app.rendered && app.element.querySelector('[data-action="editRegions"]')); await wait(500);
      await app.submit(); await until(() => !app.rendered); await wait(1200);
      return !app.rendered;
    };
    const size = scene.regions.size;
    out.saved = await save();
    out.added = scene.regions.size - size;
    const src = fromUuidSync(b.system.source.uuid);
    out.source = { kind: src?.documentName, colour: String(src?._source.color).toLowerCase(), created: src?.getFlag(L, "trapSource"), image: src?.getFlag(L, "tile") === t.image,
      hidden: src?.hidden, shape: src?._source.shapes?.[0], trigger: R(t.trigger)._source.shapes[0], elevation: src?._source.elevation, levels: [...(src?._source.levels ?? [])] };
    out.trigger = R(t.trigger).getFlag(L, "tile") ?? null;
    out.tile = { hidden: T(t.image).hidden, elevation: T(t.image).elevation };
    out.again = await save(); out.addedAgain = scene.regions.size - size;
    const now = { ...t, source: src?.id };
    out.before = at(now); await T(t.image).update({ x: T(t.image).x + 200 }); await wait(1000); out.alone = at(now);
    // A tile the GM placed, named as the origin: left a tile.
    const [statue] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/statue.svg" }, x: 1500, y: 1000, width: 100, height: 100, levels: [args.ground] }]);
    await b.update({ "system.source.uuid": statue.uuid }); await wait(500);
    const n = scene.regions.size;
    await save();
    out.gmTile = (b.system.source.uuid === statue.uuid) && (scene.regions.size === n);
    return out;`, { ...setup, t });
  ctx.log(`conversion: ${JSON.stringify(r)}`);
  const s = r?.source;
  ctx.expect(r?.saved && r.added === 1 && s.kind === "Region" && s.colour === "#8e6fc8" && s.created && s.image && s.hidden === false && s.shape?.x === s.trigger.x
    && s.shape.y === s.trigger.y && s.shape.width === 100 && s.elevation.bottom === 5 && s.levels.join() === setup.ground,
  `« Save », nothing changed: a purple source region on the tile's square, at its level and height (${JSON.stringify(s)})`);
  ctx.expect(r?.trigger === null && r.tile.hidden === true && r.tile.elevation === 5, `the trigger lets go of the tile, still hidden (${JSON.stringify([r?.trigger, r?.tile])})`);
  ctx.expect(r?.again && r.addedAgain === 1, `saved again: no second region (${r?.addedAgain})`);
  ctx.expect(moved(r?.before, r?.alone, { image: [200, 0] }), `converted: the image now moves alone (${JSON.stringify(r?.alone)})`);
  ctx.expect(r?.gmTile, "a tile the GM placed as origin stays a tile, no region made");
}

export default {
  name: "loot — TRP-124 to TRP-131: a trap's source is a region with its own image",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const made = await Scene.create({ name: "DAS Loot — trap source region (test)", width: 2400, height: 2000, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: { [L]: { test: true } } });
      const ground = made.levels.contents[0];
      await ground.update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await made.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      return { previous, scene: made.id, ground: ground.id, upper: upper.id, actor: actor?.id ?? null };`, { scene: null });
    if ( setup?.scene ) {
      ctx.restore(() => gm(`
        for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
        const p = args.previous;
        if ( p.active ) await game.scenes.get(p.active)?.activate();
        if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
        await scene?.delete();
        for ( const a of game.actors.filter(a => a.getFlag(L, "sourceTest")) ) await a.delete();
        return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    }
    if ( !ctx.expect(setup?.scene, "test scene made") ) return;
    await gm(`scene.activate(); return !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 15000));`, setup);
    await pause(1500);

    const t = await shape(ctx, gm, setup);
    if ( !t ) return;
    await moves(ctx, gm, setup, t);
    await windowSide(ctx, gm, setup, t);
    if ( setup.actor && (typeof ctx.asPlayer === "function") ) {
      setup.token = await gm(`
        const actor = game.actors.get(args.actor);
        const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 1400, elevation: 0,
          level: args.ground, sight: { enabled: true, range: 120 } }]);
        return token.id;`, setup);
      await playerSide(ctx, gm, setup);
    }
    else ctx.log("no player client or no character of « claude player »: player side not applicable");
    await block(ctx, gm, setup, t);
    await conversion(ctx, gm, setup);
  }
};
