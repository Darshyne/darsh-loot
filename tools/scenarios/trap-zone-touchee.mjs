/**
 * Lot 4b — the « Area hit » block of the trap window (TRP-76 to TRP-82), GM side. On a temporary square-grid scene with a trap zone whose
 * trigger is a slab elsewhere, a trapped chest and a trapped horizontal door:
 *  1. the zone shows the ten layouts; « 1 square around (3 × 3) » is drawn on the scene (local preview), « Save » writes one 3 × 3
 *     rectangle around the slab; reopened, that layout shows as chosen;
 *  2. a line of 12 squares from the slab (length typed, kept within 12);
 *  3. the chest: a cone in front, turned once (the opener west of it): a new effect area with one core cone (tip on the chest's west
 *     edge, 3 squares as radius, dnd5e's angle), linked as the chest's effect area;
 *  4. back to « only the opener »: the area made for it is removed and unlinked; then « the opener and their neighbours » is written;
 *  5. the door: a line of 2 squares in front, from the opener's square, across the wall; nothing of it in the Ctrl+Z history;
 *  6. a layout chosen, « Edit the regions » (TRP-134) on the zone, the region moved, « Done », then « Cancel »: the region gets its shape back,
 *     nothing else was written, the preview is gone;
 *  7. a hazard (with a core « Modify Movement Cost » behavior too: not shared) laid out « 1 square around » twice: its region does not grow nor slide, the layout stays chosen; « the square alone »
 *     brings it back to its first square (review of lot 4b, point 1);
 *  8. a region that is not the trap's alone is never reshaped (point 3): a zone whose region also holds a container shows why and writes
 *     nothing; a chest whose effect area is another trap's region gets a region of its own, the other one untouched; the chest's trap
 *     being masked (its region hidden), that new area is hidden too (point 5).
 * Restored: scene, open windows.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/trap-zone-touchee.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page helpers: open the window, click a layout, type a length, count the preview drawings. */
const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector(".dlo-trap-area")); await wait(300); return app; };
  const layout = async (app, id) => { app.element.querySelector('[data-action="areaLayout"][data-layout="' + id + '"]')?.click(); await wait(300); };
  const rotate = async app => { app.element.querySelector('[data-action="areaRotate"]')?.click(); await wait(300); };
  const length = async (app, n) => { const el = app.element.querySelector('[data-area="length"]'); if ( !el ) return false;
    el.value = String(n); el.dispatchEvent(new Event("change", { bubbles: true })); await wait(300); return true; };
  // A trap chosen (its actor need not exist here): « Save » asks nothing (TRP-111).
  const save = async app => { app.draft = { ...app.draft, actor: "Actor.dasTestNoActor00" }; await app.submit(); await until(() => !app.rendered, 4000); await wait(300); };
  const drawings = () => canvas.interface.children.filter(c => (c instanceof PIXI.Graphics) && !c.destroyed).length;
  const pressed = app => app.element.querySelector('[data-action="areaLayout"][aria-pressed="true"]')?.dataset.layout ?? null;
  const shapesOf = uuid => (fromUuidSync(uuid, { strict: false })?.toObject().shapes ?? []).map(s => ({ type: s.type, x: s.x, y: s.y,
    width: s.width, height: s.height, radius: s.radius, angle: s.angle, rotation: s.rotation, curvature: s.curvature }));`;

export default {
  name: "loot — lot 4b: the trap window's area layouts (3 × 3, line of 12, rotated cone, opener rules, cancel, hazard twice, shared regions)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — area layouts (test)", width: 2000, height: 1400, padding: 0,
        grid: { size: 100, distance: 5, type: 1 }, flags: TEST });
      const square = (x, y, w=100, h=100) => [{ type: "rectangle", x, y, width: w, height: h }];
      const [slab] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test slab", shapes: square(600, 300) }]);
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [zone, chest] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test trap zone", shapes: square(200, 200, 300, 300), behaviors: [{ type: "darsh-loot.trap", system: {
          label: "Darts", triggerRegion: slab.uuid, hidden: { enabled: true, dc: 15 }, disarmDc: 13 } }] },
        { name: "DAS test chest", shapes: square(1000, 300), behaviors: [{ type: "darsh-loot.container", system: { label: "Chest",
          trap: { enabled: true } } }] }]),
        "DAS test trap zone", "DAS test chest");
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1400, 800, 1500, 800], door: 1, flags: { "darsh-loot": { trap: { enabled: true } } } }]);
      await scene.view();
      const [hazard, shared] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test hazard", shapes: square(200, 1000), behaviors: [{ type: "darsh-loot.trap", system: { label: "Brambles",
          variant: "hazard" } }, { type: "modifyMovementCost", name: "Thorny ground" }] },
        { name: "DAS test shared", shapes: square(1600, 200, 200, 200), behaviors: [
          { type: "darsh-loot.trap", system: { label: "Needles", triggerRegion: slab.uuid } },
          { type: "darsh-loot.container", system: { label: "Crate" } }] }]),
        "DAS test hazard", "DAS test shared");
      return { previous, scene: scene.id, zone: zone.behaviors.contents[0].uuid, region: zone.uuid, chest: chest.behaviors.contents[0].uuid,
        door: door.uuid, slab: slab.uuid, hazard: hazard.behaviors.find(b => b.type === "darsh-loot.trap").uuid, hazardRegion: hazard.uuid,
        sharedZone: shared.behaviors.find(b => b.type === "darsh-loot.trap").uuid, shared: shared.uuid, chestRegion: chest.uuid };`);
    if ( !ctx.expect(setup?.zone, `scene with a zone, a chest and a door (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( app.constructor.name === "TrapEditor" ) await app.close();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1500);

    // 1. The zone: ten layouts, a 3 × 3 shown on the scene, written, chosen when reopened.
    const area3 = await gm(`
      const before = drawings();
      let app = await open(fromUuidSync(args.zone));
      const out = { layouts: [...app.element.querySelectorAll('[data-action="areaLayout"]')].map(b => b.dataset.layout),
        raw: (app.element.querySelector(".dlo-trap-area")?.textContent.match(/DLO\\.[A-Za-z.]+/g) ?? []) };
      await layout(app, "area3");
      out.preview = drawings() - before;
      out.chosen = pressed(app);
      await save(app);
      out.previewGone = drawings() === before;
      out.shapes = shapesOf(args.region);
      out.flag = fromUuidSync(args.region).getFlag("darsh-loot", "layout");
      app = await open(fromUuidSync(args.zone));
      out.reopened = pressed(app);
      await app.close();
      return out;`, setup);
    ctx.log(`3 × 3: ${JSON.stringify(area3)}`);
    ctx.expect(area3?.layouts?.join() === "single,area3,area5,cross,ring,pit,line,corridor,cone,custom" && !area3.raw.length,
      `the zone shows the ten layouts, translated (${area3?.layouts})`);
    ctx.expect(area3?.preview === 1 && area3.chosen === "area3", `the 3 × 3 is drawn on the scene while chosen (${area3?.preview})`);
    ctx.expect(area3?.previewGone, "the preview goes with the window");
    const r3 = area3?.shapes?.[0];
    ctx.expect(area3?.shapes?.length === 1 && r3.type === "rectangle" && r3.x === 500 && r3.y === 200 && r3.width === 300 && r3.height === 300,
      `one 3 × 3 rectangle around the slab (${JSON.stringify(area3?.shapes)})`);
    ctx.expect(area3?.flag?.id === "area3" && area3.reopened === "area3", `reopened, « 3 × 3 » shows as chosen (${area3?.reopened})`);

    // 2. A line of 12 from the slab (a typed 20 is kept at 12).
    const line = await gm(`
      const app = await open(fromUuidSync(args.zone));
      await layout(app, "line");
      const typed = await length(app, 20);
      const shown = app.element.querySelector('[data-area="length"]')?.value ?? null;
      await save(app);
      return { typed, shown, shapes: shapesOf(args.region) };`, setup);
    ctx.log(`line: ${JSON.stringify(line)}`);
    const rl = line?.shapes?.[0];
    ctx.expect(line?.typed && line.shown === "12", `the length is kept at 12 at most (${line?.shown})`);
    ctx.expect(line?.shapes?.length === 1 && rl.x === 600 && rl.y === 300 && rl.width === 1200 && rl.height === 100,
      `a line of 12 squares from the slab, the slab included (${JSON.stringify(line?.shapes)})`);

    // 3. The chest: a cone in front, turned once (opener west).
    const cone = await gm(`
      const chest = fromUuidSync(args.chest);
      const app = await open(chest);
      const out = { layouts: [...app.element.querySelectorAll('[data-action="areaLayout"]')].map(b => b.dataset.layout), first: pressed(app) };
      await layout(app, "frontCone");
      await rotate(app);
      await save(app);
      out.effect = chest.system.trap.effectRegion;
      const region = fromUuidSync(out.effect, { strict: false });
      out.shapes = shapesOf(out.effect);
      out.color = region?.color?.css ?? String(region?.color ?? "");
      out.angle = CONFIG.MeasuredTemplate.defaults.angle;
      return out;`, setup);
    ctx.log(`cone: ${JSON.stringify(cone)}`);
    ctx.expect(cone?.layouts?.join() === "opener,openerAround,front,frontCone,around3,around5,custom" && cone.first === "opener",
      `a chest: no « square alone », « only the opener » chosen today (${cone?.layouts})`);
    const c = cone?.shapes?.[0];
    ctx.expect(cone?.effect && cone.shapes.length === 1 && c.type === "cone" && c.x === 1000 && c.y === 350 && c.radius === 300
      && c.rotation === 180 && c.curvature === "round" && Math.abs(c.angle - cone.angle) < 0.01,
      `one core cone, tip on the chest's west edge, 3 squares, dnd5e's angle ${cone?.angle} (${JSON.stringify(cone?.shapes)})`);

    // 4. Back to « only the opener », then « the opener and their neighbours ».
    const opener = await gm(`
      const chest = fromUuidSync(args.chest);
      const made = chest.system.trap.effectRegion;
      let app = await open(chest);
      await layout(app, "opener");
      await save(app);
      const out = { unlinked: chest.system.trap.effectRegion === null, removed: !fromUuidSync(made, { strict: false }),
        noQuestion: !document.querySelector(".application.dlo-trap-delete, .dlo-trap-delete-dialog") };
      app = await open(chest);
      await layout(app, "openerAround");
      out.hint = !!app.element.querySelector(".dlo-trap-area .hint")?.textContent.trim();
      await save(app);
      out.mode = chest.system.trap.effectMode;
      app = await open(chest);
      out.reopened = pressed(app);
      await app.close();
      return out;`, setup);
    ctx.log(`opener: ${JSON.stringify(opener)}`);
    ctx.expect(opener?.unlinked && opener.removed && opener.noQuestion,
      `« only the opener »: the area made for the chest is removed and unlinked, without asking to delete the trap (${JSON.stringify(opener)})`);
    ctx.expect(opener?.mode === "openerAround" && opener.reopened === "openerAround", `« the opener and their neighbours » written (${opener?.mode})`);

    // 5. The door: a line of 2 in front, across the wall.
    const door = await gm(`
      const wall = fromUuidSync(args.door);
      const app = await open(wall);
      const out = { layouts: [...app.element.querySelectorAll('[data-action="areaLayout"]')].map(b => b.dataset.layout) };
      await layout(app, "front");
      await length(app, 2);
      const history = { walls: canvas.walls.history.length, regions: canvas.regions.history.length };
      await save(app);
      out.history = canvas.walls.history.length === history.walls && canvas.regions.history.length === history.regions;
      out.effect = wall.getFlag("darsh-loot", "trap")?.effectRegion ?? null;
      out.shapes = shapesOf(out.effect);
      return out;`, setup);
    ctx.log(`door: ${JSON.stringify(door)}`);
    const d = door?.shapes?.[0];
    ctx.expect(door?.layouts?.includes("sides"), "a door also has « both sides of the door »");
    ctx.expect(door?.history === true, "nothing of that « Save » went into the Walls or Regions Ctrl+Z history (no stray region on Ctrl+Z)");
    ctx.expect(door?.effect && door.shapes.length === 1 && d.x === 1400 && d.y === 800 && d.width === 100 && d.height === 200,
      `a line of 2 below the door, from the opener's square (${JSON.stringify(door?.shapes)})`);

    // 6. A layout chosen, « Edit the regions », the area moved, « Done », « Cancel »: all back.
    const cancel = await gm(`
      const shapes = () => JSON.stringify(fromUuidSync(args.region).toObject().shapes);
      const regions = () => game.scenes.get(args.scene).regions.size;
      const before = { shapes: shapes(), regions: regions(), drawings: drawings() };
      const app = await open(fromUuidSync(args.zone));
      await layout(app, "area5");
      app.changeTab("advanced", "view");
      await wait(300);
      const button = app.element.querySelector('[data-action="editRegions"]');
      const out = { button: !!button };
      if ( !button ) { await app.close(); return out; }
      button.click();
      const bar = await until(() => document.querySelector(".dlo-scene-edit-bar"));
      out.bar = !!bar;
      out.area = bar?.querySelector('[data-role="area"]')?.dataset.uuid === args.region;
      await fromUuidSync(args.region).update({ shapes: [{ type: "rectangle", x: 0, y: 0, width: 200, height: 200 }] });
      out.moved = shapes() !== before.shapes;
      bar?.querySelector(".dlo-scene-edit-done")?.click();
      await until(() => !app.minimized, 3000);
      app.element.querySelector('[data-action="cancel"]')?.click();
      await until(() => !app.rendered, 4000);
      await until(() => shapes() === before.shapes, 4000);
      out.back = shapes() === before.shapes;
      out.noNewRegion = regions() === before.regions;
      out.previewGone = drawings() === before.drawings;
      return out;`, setup);
    ctx.log(`cancel: ${JSON.stringify(cancel)}`);
    if ( !ctx.expect(cancel?.button && cancel.bar && cancel.area, "« Edit the regions » offers the zone's area") ) return;
    ctx.expect(cancel.moved && cancel.back, "« Cancel » after « Edit the regions »: the area gets its shape back");
    ctx.expect(cancel.noNewRegion && cancel.previewGone, "the layout chosen was not written, the preview is gone");

    // 7. A hazard laid out twice: it stays where it is.
    const hazard = await gm(`
      const twice = [];
      for ( let k = 0; k < 2; k++ ) {
        const app = await open(fromUuidSync(args.hazard));
        await layout(app, "area3");
        await save(app);
        twice.push(shapesOf(args.hazardRegion));
      }
      let app = await open(fromUuidSync(args.hazard));
      const chosen = pressed(app);
      await layout(app, "single");
      await save(app);
      return { twice, chosen, single: shapesOf(args.hazardRegion) };`, setup);
    ctx.log(`hazard: ${JSON.stringify(hazard)}`);
    const [h1, h2] = hazard?.twice ?? [];
    ctx.expect(h1?.length === 1 && h1[0].x === 100 && h1[0].y === 900 && h1[0].width === 300 && h1[0].height === 300,
      `a hazard's « 1 square around »: 3 × 3 around its square (${JSON.stringify(h1)})`);
    ctx.expect(JSON.stringify(h1) === JSON.stringify(h2) && hazard.chosen === "area3",
      `laid out again, it neither grows nor slides, and stays chosen (${JSON.stringify(h2)}, ${hazard?.chosen})`);
    const hs = hazard?.single?.[0];
    ctx.expect(hazard?.single?.length === 1 && hs.x === 200 && hs.y === 1000 && hs.width === 100 && hs.height === 100,
      `« the square alone » brings it back to its first square (${JSON.stringify(hazard?.single)})`);

    // 8. Never reshape a region that is not the trap's alone; a masked trap's new area is hidden.
    const shared = await gm(`
      const before = JSON.stringify(fromUuidSync(args.shared).toObject().shapes);
      let app = await open(fromUuidSync(args.sharedZone));
      const out = { blocked: app.element.querySelector(".dlo-trap-area-blocked")?.textContent.trim() ?? "",
        disabled: app.element.querySelector('[data-action="areaLayout"][data-layout="area3"]')?.disabled ?? null };
      await layout(app, "area3");
      await save(app);
      out.sharedKept = JSON.stringify(fromUuidSync(args.shared).toObject().shapes) === before;
      const otherBefore = JSON.stringify(fromUuidSync(args.region).toObject().shapes);
      const chest = fromUuidSync(args.chest);
      await chest.update({ "system.trap.effectRegion": args.region });
      await fromUuidSync(args.chestRegion).update({ hidden: true });
      app = await open(chest);
      await layout(app, "around3");
      await save(app);
      out.effect = chest.system.trap.effectRegion;
      out.own = !!out.effect && (out.effect !== args.region);
      out.otherKept = JSON.stringify(fromUuidSync(args.region).toObject().shapes) === otherBefore;
      out.hidden = fromUuidSync(out.effect, { strict: false })?.hidden ?? null;
      out.cells = shapesOf(out.effect).length;
      await fromUuidSync(args.chestRegion).update({ hidden: false });
      return out;`, setup);
    ctx.log(`shared: ${JSON.stringify(shared)}`);
    ctx.expect(shared?.blocked && shared.disabled === true && shared.sharedKept,
      `a zone whose region also holds a container: the reason shown, nothing reshaped (${shared?.blocked})`);
    ctx.expect(shared?.own && shared.otherKept, `a chest whose area is another trap's region: a region of its own, the other one untouched`);
    ctx.expect(shared?.hidden === true, `the masked chest's new area is hidden (${shared?.hidden})`);
  }
};
