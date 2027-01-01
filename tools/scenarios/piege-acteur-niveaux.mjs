/**
 * TRP-203: where a trap actor's zones land. At the GM:
 *  1. dropped on the upper level, viewed: token and zones there, a height limit counted from the token's;
 *  2. on a scene without squares: the trap alone, on its own squares, and one notification that names it.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-203: a trap actor's zones on another level, and on a scene that cannot have them",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, levels");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    s.upper = await gm(`
      await fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [
        { role: "trigger", shapes: [{ type: "rectangle", x: 1, y: 0, width: 2, height: 1 }], elevation: { bottom: 0, top: 5 } }, { role: "effect", layout: { id: "area3", rotation: 0, length: null } }] } });
      await scene.levels.contents[0].update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await scene.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      return upper.id;`);
    if ( !ctx.expect(s.upper, "a second level") ) return;
    await gm(`await scene.view({ level: args.upper }); return !!(await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === args.upper), 7000));`);

    const up = await gm(`
      const { token } = await drop("Actor", args.darts, 450, 450);
      if ( !token ) return null;
      const raw = token.getFlag(L, "trap"), [a, b] = [raw.triggerRegion, raw.effectRegion].map(u => fromUuidSync(u ?? "", { strict: false }));
      return { level: token.level, height: token.elevation, levels: [[...(a?.levels ?? [])], [...(b?.levels ?? [])]], limits: a && [a.elevation.bottom, a.elevation.top],
        open: b && [b._source.elevation.bottom, b._source.elevation.top] };`);
    ctx.log(`upper: ${show(up)}`);
    ctx.expect(up?.level === s.upper && up.levels.every(l => l.join() === s.upper), "token and zones on the level viewed");
    ctx.expect(up && up.limits?.join() === [up.height, up.height + 5].join() && up.open.every(v => v === null), `a height limit counts from the token's (${show([up?.height, up?.limits])})`);

    s.other = await gm(`return (await Scene.create({ name: "DAS Loot — trap actor, gridless (test)", width: 1500, height: 1500, padding: 0, grid: { type: CONST.GRID_TYPES.GRIDLESS, size: 100, distance: 5 }, flags: { [L]: { test: true } } })).id;`);
    ctx.restore(() => gm(`await game.scenes.get(args.other)?.delete(); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await gm(`const other = game.scenes.get(args.other); await other.view(); return !!(await until(() => (canvas.scene === other) && canvas.ready && !canvas.loading, 7000));`);
    const bare = await gm(`
      const other = game.scenes.get(args.other), told = [], warn = ui.notifications.warn;
      ui.notifications.warn = function(text, ...rest) { told.push(text); return warn.call(this, text, ...rest); };
      try {
        Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid: args.darts, x: 450, y: 450 }, { shiftKey: false });
        const token = await until(() => other.tokens.contents[0], 5000);
        await until(() => autoRegionOf(token), 2000); await wait(300);
        const raw = token?.getFlag(L, "trap");
        return { told, regions: other.regions.size, trigger: raw?.triggerRegion, effect: raw?.effectRegion };
      } finally { ui.notifications.warn = warn; }`);
    const hits = await gm(`return text("TrapToken.Hits.opener");`);
    ctx.log(`gridless: ${show(bare)}`);
    ctx.expect(bare?.regions === 1 && bare.trigger === null && bare.effect === null, "a scene without squares: the trap alone, on its own squares");
    ctx.expect(bare?.told.length === 1 && bare.told[0].includes("DAS test darts") && bare.told[0].includes(hits), `the GM is told once, and what it hits instead (${show(bare?.told)})`);
  }
};
