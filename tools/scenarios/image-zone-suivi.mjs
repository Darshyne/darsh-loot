/**
 * Lot 1a step 4 (OBJ-13, OBJ-46): an image and its zone follow each other, both ways. On a temporary scene (100 px grid), three
 * tiles and their linked zones (`flags.darsh-loot.tile`), as a placed chest has:
 *  A. a zone of the same footprint as its image (a rectangle drawn from its corner):
 *     1. the image moves → the zone moves the same; 2. it turns a quarter → the zone turns around the image's centre;
 *     3. it is resized → the zone scales in the image's frame; 4. the zone is moved as a whole → the image follows;
 *     5. a zone's size changed by hand → the image does not move; 6. the zone's elevation range raised → the image is raised.
 *  B. a zone enlarged by hand around its image: the image turns → the zone does not, and the GM is told; the image moves → it follows.
 *  C. a zone made of grid cells: the image moves one square → the cells move one square.
 *  D. two linked containers moved in one update (images, then zones): each lands under its own partner.
 * GM only, no player client needed. Restored: the viewed scene; the test scene deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/image-zone-suivi.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const PREFIX = `
  const scene = game.scenes.get(args.scene);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const r3 = v => Math.round(v * 1000) / 1000;
  const shapes = id => scene.regions.get(id)._source.shapes.map(s => JSON.parse(JSON.stringify(s, (k, v) => (typeof v === "number" ? r3(v) : v))));
  const tileOf = id => { const t = scene.tiles.get(id)._source; return { x: t.x, y: t.y, width: t.width, height: t.height, rotation: t.rotation, elevation: t.elevation }; };
  /** Run a change, wait for the active GM to follow, and catch the notices it shows meanwhile. */
  async function step(fn) {
    const notices = [];
    const info = ui.notifications.info;
    ui.notifications.info = (msg, ...rest) => { notices.push(String(msg)); return info.call(ui.notifications, msg, ...rest); };
    try { await fn(); await wait(1200); }
    finally { ui.notifications.info = info; }
    return notices;
  }`;

export default {
  name: "loot — lot 1a: an image and its zone follow each other both ways",
  players: false,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: PREFIX + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const created = await Scene.create({ name: "DAS Loot — image and zone (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        flags: { "darsh-loot": { test: true } } });
      await created.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== created.id) || !canvas.ready); i++ ) await wait(250);
      const tex = { src: "icons/svg/chest.svg", anchorX: 0.5, anchorY: 0.5 };
      const tiles = await created.createEmbeddedDocuments("Tile", [
        { name: "A", texture: tex, x: 300, y: 300, width: 100, height: 100 },
        { name: "B", texture: tex, x: 700, y: 300, width: 100, height: 100 },
        { name: "C", texture: tex, x: 950, y: 650, width: 100, height: 100 },
        { name: "D1", texture: tex, x: 250, y: 850, width: 100, height: 100 },
        { name: "D2", texture: tex, x: 550, y: 850, width: 100, height: 100 }]);
      const [a, b, c, d1, d2] = ["A", "B", "C", "D1", "D2"].map(n => tiles.find(t => t.name === n));
      const zone = (name, tile, shape, extra={}) => ({ name, visibility: CONST.REGION_VISIBILITY.LAYER, shapes: [shape],
        flags: { "darsh-loot": { tile: tile.id } }, ...extra });
      // Found back by name: the order of the created documents is not the order asked (seen on the bench).
      const made = await created.createEmbeddedDocuments("Region", [
        zone("A", a, { type: "rectangle", x: 250, y: 250, width: 100, height: 100 }, { elevation: { bottom: 0, top: 10 } }),
        zone("B", b, { type: "rectangle", x: 550, y: 150, width: 300, height: 300 }),
        zone("C", c, { type: "grid", offsets: [{ i: 6, j: 9 }], origin: { x: 950, y: 650 } }),
        zone("D1", d1, { type: "rectangle", x: 200, y: 800, width: 100, height: 100 }),
        zone("D2", d2, { type: "rectangle", x: 500, y: 800, width: 100, height: 100 })]);
      const [za, zb, zc, zd1, zd2] = ["A", "B", "C", "D1", "D2"].map(n => made.find(r => r.name === n));
      return { previous, scene: created.id, a: a.id, b: b.id, c: c.id, za: za.id, zb: zb.id, zc: zc.id,
        d1: d1.id, d2: d2.id, zd1: zd1.id, zd2: zd2.id };`);
    if ( !ctx.expect(setup?.scene && setup?.zc, `test scene, three tiles and their zones (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await scene?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    // A1: the image moves; the zone moves the same.
    let r = await gm(`await step(() => scene.tiles.get(args.a).update({ x: 400, y: 350 })); return shapes(args.za)[0];`, setup);
    ctx.expect((r?.x === 350) && (r?.y === 300) && (r?.width === 100), `A1 image moved → zone moved by the same (${JSON.stringify(r)})`);

    // A2: a quarter turn around the image's centre (400, 350): the corner (350, 300) goes to (450, 300), rotation 90.
    r = await gm(`await step(() => scene.tiles.get(args.a).update({ rotation: 90 })); return shapes(args.za)[0];`, setup);
    ctx.expect((r?.x === 450) && (r?.y === 300) && (r?.rotation === 90), `A2 image turned → zone turned around its centre (${JSON.stringify(r)})`);

    // A3: the image twice as wide (its own width, now upright on the map): the zone twice as wide in the image's frame.
    r = await gm(`await step(() => scene.tiles.get(args.a).update({ width: 200 })); return shapes(args.za)[0];`, setup);
    ctx.expect((r?.width === 200) && (r?.height === 100) && (r?.x === 450) && (r?.y === 250), `A3 image resized → zone scaled with it (${JSON.stringify(r)})`);

    // A4: the zone moved as a whole → the image follows.
    r = await gm(`await step(() => { const z = scene.regions.get(args.za); const s = z._source.shapes[0];
      return z.update({ shapes: [{ ...s, x: s.x + 100, y: s.y + 100 }] }); }); return tileOf(args.a);`, setup);
    ctx.expect((r?.x === 500) && (r?.y === 450) && (r?.width === 200) && (r?.rotation === 90), `A4 zone moved → image followed (${JSON.stringify(r)})`);

    // A5: the zone's size changed by hand → the image stays.
    r = await gm(`await step(() => { const z = scene.regions.get(args.za); const s = z._source.shapes[0];
      return z.update({ shapes: [{ ...s, width: s.width + 50 }] }); }); return tileOf(args.a);`, setup);
    ctx.expect((r?.x === 500) && (r?.y === 450) && (r?.width === 200), `A5 zone resized by hand → image unchanged (${JSON.stringify(r)})`);

    // A6: the zone's elevation range raised as a whole → the image is raised.
    r = await gm(`await step(() => scene.regions.get(args.za).update({ elevation: { bottom: 5, top: 15 } })); return tileOf(args.a);`, setup);
    ctx.expect(r?.elevation === 5, `A6 zone raised → image raised (${JSON.stringify(r)})`);

    // B: a zone enlarged by hand: the image turns → the zone does not, the GM is told; the image moves → the zone follows.
    r = await gm(`const before = shapes(args.zb)[0];
      const notices = await step(() => scene.tiles.get(args.b).update({ rotation: 45 }));
      return { before, after: shapes(args.zb)[0], notices };`, setup);
    const told = await gm(`return game.i18n.localize("DLO.TileFollow.HandEdited").split("(")[0].trim();`);
    ctx.expect(r && (JSON.stringify(r.before) === JSON.stringify(r.after)), `B1 hand-made zone: the image turned, the zone did not (${JSON.stringify(r?.after)})`);
    ctx.expect(r?.notices?.some(n => n.startsWith(told)), `B1 the GM is told (${JSON.stringify(r?.notices)})`);
    r = await gm(`await step(() => scene.tiles.get(args.b).update({ x: 800 })); return shapes(args.zb)[0];`, setup);
    ctx.expect((r?.x === 650) && (r?.y === 150) && (r?.width === 300), `B2 hand-made zone follows the move (${JSON.stringify(r)})`);

    // C: grid cells follow a move of one square.
    r = await gm(`await step(() => scene.tiles.get(args.c).update({ x: 1050 })); return shapes(args.zc)[0];`, setup);
    const cell = r?.offsets?.[0];
    ctx.expect((r?.origin?.x === 1050) && (cell?.i === 6) && (cell?.j === 10), `C grid zone moved one square with its image (${JSON.stringify(r)})`);

    // D (lot 1a review): two linked containers moved in ONE update — the core hands every document of a batch the same options
    // object, so each note must stay its own: each zone lands under its own image, then each image under its own zone.
    r = await gm(`await step(() => scene.updateEmbeddedDocuments("Tile", [{ _id: args.d1, x: 350 }, { _id: args.d2, x: 750, y: 750 }]));
      return { z1: shapes(args.zd1)[0], z2: shapes(args.zd2)[0] };`, setup);
    ctx.expect((r?.z1?.x === 300) && (r?.z1?.y === 800) && (r?.z2?.x === 700) && (r?.z2?.y === 700),
      `D1 two images moved together: each zone under its own image (${JSON.stringify(r)})`);
    r = await gm(`await step(() => { const s1 = scene.regions.get(args.zd1)._source.shapes[0], s2 = scene.regions.get(args.zd2)._source.shapes[0];
      return scene.updateEmbeddedDocuments("Region", [{ _id: args.zd1, shapes: [{ ...s1, y: s1.y - 100 }] },
        { _id: args.zd2, shapes: [{ ...s2, x: s2.x + 100 }] }]); });
      return { t1: tileOf(args.d1), t2: tileOf(args.d2) };`, setup);
    ctx.expect((r?.t1?.x === 350) && (r?.t1?.y === 750) && (r?.t2?.x === 850) && (r?.t2?.y === 750),
      `D2 two zones moved together: each image under its own zone (${JSON.stringify(r)})`);
  }
};
