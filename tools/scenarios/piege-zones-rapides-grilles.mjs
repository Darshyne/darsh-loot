/**
 * TRP-235: quick zones on a hexagonal grid and without a grid, at the GM: the square clicked is the one saved, a second click takes it away,
 * and what was saved is read back the same. On hexes the trap's own space is one hex; without a grid, squares of one space around the click.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

export default {
  name: "loot — TRP-235: quick zones on hexes and without a grid",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "quick zones, grids");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), first = s.scene;
    const gm = (code, extra) => set.gm(QUICK + code, extra);
    const made = [];
    ctx.restore(() => set.gm(`for ( const id of args.made ) await game.scenes.get(id)?.delete(); return true;`, { scene: first, made }).catch(err => ctx.log(`cleanup: ${err.message}`)));
    try { await this.grids(ctx, { s, set, gm, made, show }); }
    finally { s.scene = first; }   // the library's own cleaning deletes the first scene
  },

  async grids(ctx, { s, set, gm, made, show }) {
    for ( const [name, type] of [["hexes", "HEXODDR"], ["no grid", "GRIDLESS"]] ) {
      s.scene = await set.gm(`return (await Scene.create({ name: "DAS Loot — quick zones, " + args.label + " (test)", width: 1500, height: 1500, padding: 0,
        grid: { type: CONST.GRID_TYPES[args.type], size: 100, distance: 5 }, flags: { [L]: { test: true } } })).id;`, { label: name, type });
      made.push(s.scene);
      await set.gm(`await scene.view(); return !!(await until(() => (canvas.scene === scene) && canvas.ready && !canvas.loading, 8000));`);
      s.trap = await gm(`await view(); const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
      if ( !ctx.expect(s.trap, `${name}: a trap dropped`) ) continue;
      const r = await gm(`
        await view(); const out = {}, point = { x: 850, y: 450 }, inside = (region, p) => region.polygonTree.testPoint(p);
        const center = canvas.grid.isGridless ? point : canvas.grid.getCenterPoint(point);
        out.opened = await openByMenu(); out.own = quickZonesState()?.trigger.length;
        await click(center.x, center.y); out.added = quickZonesState().trigger.length; await click(center.x + 10, center.y + 10); out.taken = quickZonesState().trigger.length;
        await click(center.x, center.y); await press("effect"); await click(center.x, center.y); const before = quickZonesState();
        out.saved = await confirmed(); const t = partRegion(h(), "trigger"), e = partRegion(h(), "effect");
        out.inside = [inside(t, center), inside(e, center), inside(t, { x: trap().x + 50, y: trap().y + 50 }), inside(e, { x: trap().x + 50, y: trap().y + 50 })];
        await openByMenu(); const again = quickZonesState(); out.same = [before, again].map(q => [[...q.trigger].sort(), [...q.effect].sort()].join("|")); await press("cancel"); return out;`);
      ctx.log(`${name}: ${show(r)}`);
      ctx.expect(r?.opened && r.own === 1, `${name}: it opens on the trap's own square`);
      ctx.expect(r?.added === 2 && r.taken === 1, `${name}: a click adds, a second inside the same square takes away`);
      ctx.expect(r?.saved.regions === 2 && r.inside.join() === "true,true,true,false", `${name}: saved where it was clicked (${show(r?.inside)})`);
      ctx.expect(r?.same[0] === r?.same[1], `${name}: opened again, the same squares`);
    }
  }
};
