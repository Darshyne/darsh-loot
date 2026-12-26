/**
 * What a player sees of a spotted trap: every square of its trigger and of its effect area (owner, 2026-12-26). The origin's image of a
 * created trap stands inside both regions; drawn along that image, a 2 × 2 trigger and its 3 × 3 effect area both shrank to one square
 * and the player could not tell where not to step. On a temporary scene, a trap as the creation tool makes it, its trigger enlarged to
 * 2 × 2 squares, read at the GM (colours by piece off: the players' outline) and on the real client of « claude player »:
 *  1. hidden: the player's client draws nothing, the image is hidden;
 *  2. the trigger found (the origin with it): the trigger is drawn 200 × 200, the effect area 300 × 300, each along its own shape; the
 *     origin along its image, inside one square; the GM's client, by piece, draws the same sizes;
 *  3. a hazard (one area, its own image inside): drawn along its 300 × 300 area for the player.
 * Everything is found by id. Restored: the viewed and the active scene, the test scene and the test actor deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const api = game.modules.get(L).api;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
`;

export default {
  name: "loot — a player sees every square of a spotted trap's trigger and effect area",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => (await ctx.call("run-script", { code: TOOLS + code, args: { scene: null, ...s, ...extra }, waitMs: 30000 }))?.result;
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && user && a.testUserPermission(user, "OWNER"));
      if ( !actor ) return { missing: true };
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const made = await Scene.create({ name: "DAS Loot — a trap's shapes for a player (test)", width: 1600, height: 1200, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: { [L]: { test: true } } });
      const darts = await Actor.implementation.create({ name: "DAS test trap (shapes)", type: "npc", flags: { [L]: { test: true } } });
      const level = made.levels.contents[0]?.id ?? null;
      const [token] = await made.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 900, y: 900, elevation: 0,
        ...(level ? { level } : {}), sight: { enabled: true, range: 120 } }]);
      return { previous, scene: made.id, token: token.id, level, actor: darts.uuid };`));
    if ( s.scene ) ctx.restore(() => gm(`
      const p = args.previous;
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
      await scene?.delete();
      await fromUuidSync(args.actor, { strict: false })?.delete();
      return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( s.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(s.scene, "test scene made") ) return;

    // A trap with a 3 × 3 area around (400,400)–(500,500); its trigger enlarged to 2 × 2 squares, the origin's image left on its square.
    s.t = await gm(`
      await scene.activate(); await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 15000); await wait(1500);
      const made = await api.createTrap({ scene, point: { x: 450, y: 450 }, area: "one", level: args.level, name: "DAS test shapes", actor: args.actor });
      await wait(800);
      const trap = made.behavior, trigger = fromUuidSync(trap.system.triggerRegion), origin = fromUuidSync(trap.system.source.uuid), area = trap.parent;
      await trap.update({ "system.linked": false }); await wait(300);
      const shape = trigger.shapes[0].toObject();
      await trigger.update({ shapes: [{ ...shape, width: 200, height: 200 }] }); await wait(1000);
      const box = r => { const b = r.object?.bounds ?? r.bounds; return b ? [Math.round(b.width), Math.round(b.height)] : null; };
      return { behavior: trap.uuid, trigger: trigger.uuid, origin: origin.uuid, area: area.uuid, image: made.image.id,
        boxes: { trigger: box(trigger), origin: box(origin), area: box(area) } };`);
    ctx.log(`made: ${JSON.stringify(s.t)}`);
    if ( !ctx.expect(s.t?.trigger && s.t.origin && s.t.area && (s.t.trigger !== s.t.area), `a trap with three regions (${JSON.stringify(s.t?.boxes)})`) ) return;

    const READ = `
      const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
      highlight.redraw();
      const state = highlight.highlightState();
      const of = uuid => state.outline.find(o => o.uuid === uuid) ?? null;`;
    const look = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      for ( let i = 0; i < 60 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== scene.id)); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1000));
      canvas.tokens.get(args.token)?.control({ releaseOthers: true });
      ${READ}
      const tile = scene.tiles.get(args.t.image);
      return { gm: game.user.isGM, image: !tile.hidden && !!tile.object?.visible, lines: state.traps, effects: state.effects,
        trigger: of(args.t.trigger), origin: of(args.t.origin), area: of(args.t.area), hazard: args.h ? of(args.h.area) : null };`, s);

    // 1. Hidden.
    const hidden = await look();
    if ( !ctx.expect(hidden && !hidden.gm && !hidden.image && hidden.lines === 0 && hidden.effects === 0, `hidden: the player sees nothing (${JSON.stringify(hidden)})`) ) return;

    // 2. Found.
    await gm(`await fromUuidSync(args.t.behavior).update({ "system.hidden.found": true }); await wait(1500); return true;`);
    const seen = await look();
    ctx.log(`found, the player: ${JSON.stringify(seen)}`);
    const is = (o, w, h) => !!o?.size && (Math.abs(o.size[0] - w) <= 2) && (Math.abs(o.size[1] - h) <= 2);
    ctx.expect(seen?.image, "found: the origin's image shows to the player");
    ctx.expect(seen?.trigger?.shape === "own" && is(seen.trigger, 200, 200), `the player: the trigger is drawn over its 2 × 2 squares (${JSON.stringify(seen?.trigger)})`);
    ctx.expect(seen?.area?.shape === "own" && seen.area.style === "effect" && is(seen.area, 300, 300), `the player: the effect area is drawn over its 3 × 3 squares (${JSON.stringify(seen?.area)})`);
    ctx.expect(seen?.origin?.shape === "image" && !!seen.origin.size && seen.origin.size[0] <= 102 && seen.origin.size[1] <= 102,
      `the player: the origin is drawn along its image, inside one square (${JSON.stringify(seen?.origin)})`);
    const gmSide = await gm(`
      const { setting } = await import(S + "shared.mjs");
      ${READ}
      const piece = (uuid, role) => state.pieces?.find(p => (p.uuid === uuid) && (p.role === role))?.size ?? null;
      return { byPiece: !!state.pieces, trigger: piece(args.t.trigger, "trigger"), area: piece(args.t.area, "area"),
        outline: { trigger: of(args.t.trigger), area: of(args.t.area) } };`);
    ctx.log(`found, the GM: ${JSON.stringify(gmSide)}`);
    ctx.expect(gmSide?.byPiece && is({ size: gmSide.trigger }, 200, 200) && is({ size: gmSide.area }, 300, 300),
      `the GM, by piece: the same sizes (${JSON.stringify([gmSide?.trigger, gmSide?.area])})`);
    ctx.expect(is(gmSide?.outline.trigger, 200, 200) && is(gmSide?.outline.area, 300, 300), "the GM's plain outline (colours by piece off) would draw them the same");

    // 3. A hazard: one area, visible at once.
    s.h = await gm(`
      const made = await api.createTrap({ scene, point: { x: 1050, y: 450 }, area: "one", level: args.level, name: "DAS test hazard shapes", hazard: true, actor: args.actor });
      await wait(1200);
      return made?.behavior ? { behavior: made.behavior.uuid, area: made.behavior.parent.uuid, tiles: scene.tiles.size } : null;`);
    if ( !ctx.expect(s.h?.area, "a hazard made") ) return;
    const hazard = await look();
    ctx.log(`hazard, the player: ${JSON.stringify(hazard?.hazard)}`);
    ctx.expect(hazard?.hazard?.shape === "own" && is(hazard.hazard, 300, 300), `the player: the hazard is drawn over its whole area (${JSON.stringify(hazard?.hazard)})`);
  }
};
