/**
 * Lot 3b (2026-12-21) — a locked trap moves as one block (TRP-08, TRP-12, TRP-85). On a temporary two-level scene, at the GM:
 *  1. the GM's right-click menu on a trap offers « Unlock the trap elements » (traps are locked by default, nothing written on them);
 *  2. moving the trigger slab moves the effect area and the origin tile by the same amount, and the slab's image (lot 1a) once;
 *  3. moving the origin tile moves the slab, its image and the area; moving the area moves the slab and the origin;
 *  4. unlocked through the menu: the slab moves alone (its image still follows it); locked again through the menu;
 *  5. the slab and the area dragged together (one update): the origin and the image move once, not twice;
 *  6. the slab sent to the upper level takes the area, the origin and the image there; an UNLOCKED trap's trigger too (TRP-12);
 *  7. a trapped door: its effect area moves alone, moving the origin moves the area (TRP-219); the door never moves (TRP-85);
 *     « Group » says that its area follows its source, or no more than « grouped » without a source (TRP-224);
 *  8. a trap token moved: its named effect area follows, its own region stays under it;
 *  9. (review) the GM drags the slab, then ONE Ctrl+Z: the whole trap is back; only the GM's own move is in the undo history;
 * 10. (review) the origin image resized: the slab and the area do not move;
 * 11. (TRP-96) a second trap shares the slab: moving the first trap's area tells the GM « Also moved » with the other's name; a lone
 *     locked trap moved: no such message.
 * Restored: the viewed scene, the test scene, the test actors.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const rect = id => { const s = scene.regions.get(id)._source.shapes[0]; return { x: s.x, y: s.y }; };
  const tile = id => { const t = scene.tiles.get(id)._source; return { x: t.x, y: t.y }; };
  const shift = (id, dx, dy) => ({ _id: id, shapes: scene.regions.get(id)._source.shapes.map(s => ({ ...s, x: s.x + dx, y: s.y + dy })) });
  const moveRegion = async (id, dx, dy) => { await scene.updateEmbeddedDocuments("Region", [shift(id, dx, dy)]); await wait(1500); };
  const handle = async uuid => (await import("/modules/darsh-loot/scripts/adapter/trapped.mjs")).trapHandle(fromUuidSync(uuid));
  const linked = async uuid => (await handle(uuid))?.trap.linked !== false;
  const state = () => ({ slab: rect(args.slab), slabImg: tile(args.slabImg), area: rect(args.area), origin: tile(args.origin) });`;

export default {
  name: "loot — lot 3b: a locked trap moves as one block (lock menu, follow, levels, door, trap token)",
  players: false,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await ctx.call("run-script", { waitMs: 30000, code: `
      const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — trap lock (test)", width: 3000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const ground = scene.levels.contents[0];
      await ground.update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await scene.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      const square = (x, y, n=1) => [{ type: "rectangle", x, y, width: 100 * n, height: 100 * n }];
      const img = (x, y) => ({ texture: { src: "icons/svg/trap.svg" }, x, y, width: 100, height: 100 });
      // Foundry does not always give documents created in one call back in the order asked: found back by place, name or actor.
      const imgs = await scene.createEmbeddedDocuments("Tile", [img(550, 550), img(950, 350), img(1950, 350), img(550, 1450)]);
      const [slabImg, origin, darts, uImg] = [[550, 550], [950, 350], [1950, 350], [550, 1450]].map(([x, y]) => imgs.find(t => (t.x === x) && (t.y === y)));
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [slab, area, blast, uSlab, uArea, tokenArea] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test slab", shapes: square(500, 500), flags: { "darsh-loot": { tile: slabImg.id } } },
        { name: "DAS test area", shapes: square(400, 700, 3) },
        { name: "DAS test door blast", shapes: square(1600, 400, 2) },
        { name: "DAS test loose slab", shapes: square(500, 1400) },
        { name: "DAS test loose area", shapes: square(800, 1400, 2) },
        { name: "DAS test token area", shapes: square(2400, 1200, 2) }]),
        "DAS test slab", "DAS test area", "DAS test door blast", "DAS test loose slab", "DAS test loose area", "DAS test token area");
      const hidden = { enabled: true, found: false };
      const [trap] = await area.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap L",
        system: { label: "Trap L", triggerRegion: slab.uuid, source: { uuid: origin.uuid, hidden }, hidden } }]);
      const [loose] = await uArea.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap U",
        system: { label: "Trap U", triggerRegion: uSlab.uuid, linked: false, hidden } }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1500, 300, 1500, 500], door: 1,
        flags: { "darsh-loot": { trap: { enabled: true, effectRegion: blast.uuid, source: { uuid: darts.uuid } } } } }]);
      const npc = await Actor.implementation.create({ name: "DAS test trap token", type: "npc", flags: TEST });
      const hand = await Actor.implementation.create({ name: "DAS test hand", type: "npc", flags: TEST });
      const byActor = (list, ...actors) => actors.map(a => list.find(t => t.actorId === a.id));
      const [trapToken, handToken] = byActor(await scene.createEmbeddedDocuments("Token", [
        { name: npc.name, actorId: npc.id, x: 2000, y: 1200, flags: { "darsh-loot": { trap: { enabled: true, effectRegion: tokenArea.uuid } } } },
        { name: hand.name, actorId: hand.id, x: 100, y: 100 }]),
        npc, hand);
      await scene.view({ level: ground.id });
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      const auto = await until(() => scene.regions.find(r => r.getFlag("darsh-loot", "trapToken") === trapToken.id));
      await new Promise(r => setTimeout(r, 1500));
      return { previous, scene: scene.id, upper: upper.id, ground: ground.id, slab: slab.id, slabImg: slabImg.id, area: area.id, origin: origin.id,
        trap: trap.uuid, loose: loose.uuid, uSlab: uSlab.id, uArea: uArea.id, uImg: uImg.id, door: door.id, blast: blast.id, darts: darts.id,
        trapToken: trapToken.id, tokenArea: tokenArea.id, auto: auto?.id ?? null, hand: handToken.uuid, viewed: canvas.scene?.id === scene.id };` })
      .then(r => r?.result);
    ctx.restore(() => gm(`
      const p = args.previous;
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test"));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( !ctx.expect(setup?.viewed && setup.auto, `scene ready, the trap token has its region (${JSON.stringify(setup)})`) ) return;

    // 1. The menu, locked by default.
    const menu = await gm(`
      const entries = [];
      Hooks.callAll("dnd5e-combat.groundMenu", entries, { token: fromUuidSync(args.hand), point: { x: 550, y: 550 } });
      const labels = entries.map(e => e.label);
      return { unlock: labels.includes(game.i18n.localize("DLO.TrapMenu.Unlock")), lock: labels.includes(game.i18n.localize("DLO.TrapMenu.Lock")),
        stored: foundry.utils.hasProperty(fromUuidSync(args.trap)._source, "system.linked") ? fromUuidSync(args.trap)._source.system.linked : "absent",
        linked: await linked(args.trap), labels };`, setup);
    ctx.expect(menu?.unlock && !menu.lock && menu.linked, `the GM's menu offers « Unlock the trap elements »; the trap reads locked (${JSON.stringify(menu)})`);

    // 2. Move the trigger slab.
    const s0 = await gm(`return state();`, setup);
    const s1 = await gm(`await moveRegion(args.slab, 100, 0); return state();`, setup);
    const moved = (a, b, dx, dy) => (b.x - a.x === dx) && (b.y - a.y === dy);
    ctx.expect(moved(s0.slab, s1.slab, 100, 0) && moved(s0.area, s1.area, 100, 0) && moved(s0.origin, s1.origin, 100, 0) && moved(s0.slabImg, s1.slabImg, 100, 0),
      `the slab moved: area, origin and the slab's image moved by the same amount (${JSON.stringify({ s0, s1 })})`);

    // 3. Move the origin, then the area.
    const s2 = await gm(`await scene.tiles.get(args.origin).update({ y: scene.tiles.get(args.origin)._source.y + 100 }); await wait(1500); return state();`, setup);
    ctx.expect(moved(s1.origin, s2.origin, 0, 100) && moved(s1.slab, s2.slab, 0, 100) && moved(s1.area, s2.area, 0, 100) && moved(s1.slabImg, s2.slabImg, 0, 100),
      `the origin moved: slab, its image and the area followed (${JSON.stringify(s2)})`);
    const s3 = await gm(`await moveRegion(args.area, -200, 0); return state();`, setup);
    ctx.expect(moved(s2.area, s3.area, -200, 0) && moved(s2.slab, s3.slab, -200, 0) && moved(s2.origin, s3.origin, -200, 0) && moved(s2.slabImg, s3.slabImg, -200, 0),
      `the area moved: slab, image and origin followed (${JSON.stringify(s3)})`);

    // 4. Unlock through the menu, move the slab alone, lock again.
    const s4 = await gm(`
      const run = async key => {
        const entries = [];
        Hooks.callAll("dnd5e-combat.groundMenu", entries, { token: fromUuidSync(args.hand), point: { x: rect(args.slab).x + 50, y: rect(args.slab).y + 50 } });
        const entry = entries.find(e => e.label === game.i18n.localize(key));
        if ( entry ) await entry.run();
        await wait(500);
        return !!entry;
      };
      const unlocked = await run("DLO.TrapMenu.Unlock");
      const after = await linked(args.trap);
      const before = state();
      await moveRegion(args.slab, 0, -100);
      const alone = state();
      const relocked = await run("DLO.TrapMenu.Lock");
      return { unlocked, after, before, alone, relocked, again: await linked(args.trap) };`, setup);
    ctx.expect(s4?.unlocked && s4.after === false, `« Unlock the trap elements » from the menu (${JSON.stringify(s4)})`);
    ctx.expect(s4 && moved(s4.before.slab, s4.alone.slab, 0, -100) && moved(s4.before.area, s4.alone.area, 0, 0) && moved(s4.before.origin, s4.alone.origin, 0, 0)
      && moved(s4.before.slabImg, s4.alone.slabImg, 0, -100), "unlocked: the slab moves alone (its image still follows it)");
    ctx.expect(s4?.relocked && s4.again === true, "« Lock the trap elements » from the menu: locked again");

    // 5. Two elements dragged together.
    const s5 = await gm(`
      const before = state();
      await scene.updateEmbeddedDocuments("Region", [shift(args.slab, 100, 100), shift(args.area, 100, 100)]);
      await wait(1800);
      return { before, after: state() };`, setup);
    ctx.expect(s5 && moved(s5.before.slab, s5.after.slab, 100, 100) && moved(s5.before.area, s5.after.area, 100, 100)
      && moved(s5.before.origin, s5.after.origin, 100, 100) && moved(s5.before.slabImg, s5.after.slabImg, 100, 100),
      `slab and area dragged together: origin and image moved once (${JSON.stringify(s5)})`);

    // 6. Another level: locked and unlocked traps.
    const s6 = await gm(`
      await scene.regions.get(args.slab).update({ levels: [args.upper] });
      await scene.regions.get(args.uSlab).update({ levels: [args.upper] });
      await wait(1800);
      const lv = d => [...(d?._source.levels ?? [])];
      return { area: lv(scene.regions.get(args.area)), origin: lv(scene.tiles.get(args.origin)), slabImg: lv(scene.tiles.get(args.slabImg)),
        looseArea: lv(scene.regions.get(args.uArea)), looseLinked: await linked(args.loose) };`, setup);
    const up = l => (l?.length === 1) && (l[0] === setup.upper);
    ctx.expect(up(s6?.area) && up(s6.origin) && up(s6.slabImg), `the slab sent upstairs takes the area, the origin and its image (${JSON.stringify(s6)})`);
    ctx.expect(up(s6?.looseArea) && s6.looseLinked === false, "an unlocked trap's trigger sent upstairs takes its area too (TRP-12)");

    // 7. The trapped door.
    const s7 = await gm(`
      const wall = () => [...scene.walls.get(args.door)._source.c];
      const b0 = { blast: rect(args.blast), darts: tile(args.darts), wall: wall() };
      await moveRegion(args.blast, 0, 200);
      const b1 = { blast: rect(args.blast), darts: tile(args.darts), wall: wall() };
      await scene.tiles.get(args.darts).update({ x: scene.tiles.get(args.darts)._source.x + 100 });
      await wait(1500);
      const b2 = { blast: rect(args.blast), darts: tile(args.darts), wall: wall() };
      return { b0, b1, b2 };`, setup);
    ctx.expect(s7 && moved(s7.b0.darts, s7.b1.darts, 0, 0) && moved(s7.b0.blast, s7.b1.blast, 0, 200) && moved(s7.b1.blast, s7.b2.blast, 100, 0),
      `the door's effect area moves alone, and follows its origin (${JSON.stringify(s7)})`);
    ctx.expect(s7 && (JSON.stringify(s7.b0.wall) === JSON.stringify(s7.b2.wall)), "the door never moves (TRP-85)");

    const said = await gm(`
      const { setTrapLinked } = await import("/modules/darsh-loot/scripts/runtime/trap-menu.mjs"), door = scene.walls.get(args.door), told = [], info = ui.notifications.info;
      ui.notifications.info = msg => { told.push(String(msg)); };
      try {
        await setTrapLinked(await handle(door.uuid), true);
        const source = door.toObject().flags["darsh-loot"].trap.source;
        await door.update({ "flags.darsh-loot.trap.source.uuid": null }); await wait(500);
        await setTrapLinked(await handle(door.uuid), true);
        await door.update({ "flags.darsh-loot.trap.source.uuid": source.uuid }); await wait(500);
      } finally { ui.notifications.info = info; }
      const words = key => game.i18n.localize("DLO.TrapMenu." + key).split("{name}").at(-1);
      return { told, follows: words("LockDoneDoor"), alone: words("LockDoneAlone") };`, setup);
    ctx.expect(said?.told.length === 2 && said.told[0].endsWith(said.follows) && said.told[1].endsWith(said.alone), `« Group » on a door: its area follows its source; without a source, grouped and no more (${JSON.stringify(said)})`);

    // 8. The trap token.
    const s8 = await gm(`
      const token = scene.tokens.get(args.trapToken);
      const b0 = { area: rect(args.tokenArea), auto: rect(args.auto), token: { x: token._source.x, y: token._source.y } };
      await token.update({ x: token._source.x + 100 });
      await wait(2000);
      const b1 = { area: rect(args.tokenArea), auto: rect(args.auto), token: { x: token._source.x, y: token._source.y } };
      return { b0, b1 };`, setup);
    ctx.expect(s8 && moved(s8.b0.token, s8.b1.token, 100, 0) && moved(s8.b0.area, s8.b1.area, 100, 0),
      `the trap token moved: its effect area followed (${JSON.stringify(s8)})`);
    ctx.expect(s8 && (s8.b1.auto.x === s8.b1.token.x) && (s8.b1.auto.y === s8.b1.token.y), "its own region stays under it (moved once)");

    // 9. One Ctrl+Z brings the whole trap back; the follow writes are not in the undo history.
    const s9 = await gm(`
      const hist = () => ({ regions: canvas.regions.history.length, tiles: canvas.tiles.history.length });
      const h0 = hist();
      const before = state();
      await moveRegion(args.slab, 200, 0);
      const moved = state();
      const h1 = hist();
      await canvas.regions.undoHistory();
      await wait(1800);
      const back = state();
      const h2 = hist();
      return { h0, h1, h2, before, moved, back };`, setup);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    ctx.expect(s9 && moved(s9.before.area, s9.moved.area, 200, 0) && moved(s9.before.origin, s9.moved.origin, 200, 0),
      `the slab dragged: the trap followed (${JSON.stringify(s9)})`);
    ctx.expect(s9 && (s9.h1.regions === s9.h0.regions + 1) && (s9.h1.tiles === s9.h0.tiles),
      "only the GM's own move is in the undo history (no follow write)");
    ctx.expect(s9 && same(s9.before, s9.back) && (s9.h2.regions === s9.h0.regions) && (s9.h2.tiles === s9.h0.tiles),
      "one Ctrl+Z: slab, image, area and origin back where they were, nothing new in the history");

    // 10. Resizing the origin image does not move the rest of the trap.
    const s10 = await gm(`
      const before = state();
      const t = scene.tiles.get(args.origin);
      // As a corner handle does: the top-left corner stays, so the anchor (the centre, V14) moves by half the growth.
      await t.update({ width: t._source.width + 100, height: t._source.height + 100, x: t._source.x + 50, y: t._source.y + 50 });
      await wait(1500);
      return { before, after: state() };`, setup);
    ctx.expect(s10 && same(s10.before.slab, s10.after.slab) && same(s10.before.area, s10.after.area) && same(s10.before.slabImg, s10.after.slabImg),
      `the origin image resized: slab and area stay (${JSON.stringify(s10)})`);

    // 11. TRP-96: the GM is told what followed outside the moved trap, once.
    const s11 = await gm(`
      const notices = [];
      const info = ui.notifications.info;
      ui.notifications.info = (msg, ...rest) => { notices.push(String(msg)); return info.call(ui.notifications, msg, ...rest); };
      const slab = scene.regions.get(args.slab);
      const sq = (x, y, n=1) => [{ type: "rectangle", x, y, width: 100 * n, height: 100 * n }];
      try {
        const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
        const [areaB, loneSlab, loneArea] = named(await scene.createEmbeddedDocuments("Region", [
          { name: "DAS test area B", shapes: sq(2200, 200, 2) }, { name: "DAS test lone slab", shapes: sq(2600, 600) },
          { name: "DAS test lone area", shapes: sq(2600, 800, 2) }]),
          "DAS test area B", "DAS test lone slab", "DAS test lone area");
        await areaB.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap B",
          system: { label: "Trap B", triggerRegion: slab.uuid, hidden: { enabled: true, found: false } } }]);
        await loneArea.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap Lone",
          system: { label: "Trap Lone", triggerRegion: loneSlab.uuid, hidden: { enabled: true, found: false } } }]);
        await wait(800);
        const b0 = rect(areaB.id);
        notices.length = 0;
        await moveRegion(args.area, 0, 100);
        const shared = notices.filter(n => n.includes("Trap B"));
        const b1 = rect(areaB.id);
        notices.length = 0;
        await moveRegion(loneArea.id, 100, 0);
        const lone = [...notices];
        return { shared, b0, b1, lone, all: notices, expected: game.i18n.format("DLO.TrapFollow.AlsoMoved", { names: "Trap B" }) };
      } finally { ui.notifications.info = info; }`, setup);
    ctx.expect(s11 && (s11.shared.length === 1) && (s11.shared[0] === s11.expected) && (s11.b1.y - s11.b0.y === 100),
      `moving trap L's area drags trap B through the shared slab: one « Also moved » naming it (${JSON.stringify(s11)})`);
    ctx.expect(s11 && !s11.lone.some(n => n.startsWith(s11.expected.split(":")[0])), "a lone trap moved: no « Also moved » message");
  }
};
