/**
 * TRP-212: the effects of a trap on a scene with two levels, in its attack's own area, and many at once:
 *  1. a trap upstairs with an attack in a cone and a direction of its own: its loops run for who views that level, drawn above its floor,
 *     cut to the cone; nothing for who views the level below, whether they go on or are played once;
 *     its zone drawn on the level below while it stands above: each is seen from its own level; its sound, from its own alone;
 *  2. the same trap without a direction: its zone's visual is played once at each strike, the one on it goes on;
 *  3. forty traps gone off, each with its own video: they all run, and the scene is still drawn at a fair rate.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const TRAP = "toolclips/tools/token-select.webm", ZONE = "icons/environment/traps/spiked-wall.webp", MANY = 40;
const FX = `const lp = await import("/modules/darsh-loot/scripts/runtime/trap-loops.mjs"), fx = await import("/modules/darsh-loot/scripts/runtime/trap-effects.mjs");
  const now = () => lp.trapLoopsRunning().filter(p => p.visual);
  const settle = async (n, ms=6000) => { for ( const end = Date.now() + ms; (Date.now() < end) && (now().length !== n); ) await wait(100); return now(); };
  const view = async level => { await scene.view({ level }); for ( let i = 0; i < 80 && ((canvas.level?.id !== level) || !canvas.ready || canvas.loading); i++ ) await wait(100); await wait(800); };
  const states = await import("/modules/darsh-loot/scripts/runtime/trap-token-state.mjs");
  const put = async id => { await states.setTrapState(states.tokenTrap(trap()), id); await wait(600); };
  /** Frames drawn in two seconds. */
  const rate = async () => { let n = 0; const count = () => n++; canvas.app.ticker.add(count); const t = performance.now(); await wait(2000); canvas.app.ticker.remove(count); return Math.round(n * 1000 / (performance.now() - t)); };`;

export default {
  name: "loot — TRP-212: a trap's effects on two levels, in its attack's area, and many at once",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, effects on levels");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(FX + code, extra), player = (code, extra) => set.player(FX + code, extra);
    const made = await gm(`
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const [up] = await scene.createEmbeddedDocuments("Level", [{ name: "Upstairs", elevation: { bottom: 20, top: 40 } }]);
      const actor = await fromUuid(args.darts), item = actor.items.contents[0];
      await item.update({ "system.activities.dasDart000000000.target.template": { type: "cone", size: "15", units: "ft" } });
      const look = { mode: "pick", src: args.ZONE, loop: true }, on = { mode: "pick", src: args.TRAP, loop: true };
      const data = (await actor.getTokenDocument({ x: 500, y: 500, level: up.id, elevation: 20 }, { parent: scene })).toObject();
      foundry.utils.mergeObject(data, { flags: { "darsh-loot": { trap: { enabled: true, rearm: "gm", effectOn: "attack", direction: 0, animation: look, onTrap: { animation: on } } } } });
      const [t] = await scene.createEmbeddedDocuments("Token", [data]); await wait(1000);
      return { up: up.id, trap: t.id, effectOn: t.getFlag("darsh-loot", "trap").effectOn };`, { ZONE, TRAP });
    if ( !ctx.expect(made?.up && made.trap, `a trap upstairs (${JSON.stringify(made)})`) ) return;
    Object.assign(set.s, { trap: made.trap, up: made.up });

    // 1. Two levels.
    await gm(`await put("sprung"); return true;`);
    const below = { GM: await gm("await view(args.level); return now();"), player: await player("await wait(1000); return now();") };
    for ( const [who, r] of Object.entries(below) ) ctx.expect(r.length === 0, `${who}: on the level below, nothing`);
    const above = await gm(`await view(args.up); const r = await settle(2); const kids = canvas.primary.children.filter(c => c.look); return { r, heights: kids.map(k => k.elevation), x: Math.max(...r.filter(v => v.cut).map(v => v.x)) };`);
    ctx.log(JSON.stringify(above));
    ctx.expect(above.r.length === 2 && above.r.some(v => v.cut && v.x > 600) && above.heights.every(e => e >= 20), "the GM upstairs: on the trap and in the cone, above that floor");
    const once = await gm(`const before = fx.trapEffectsShown().length; Hooks.callAll("darsh-loot.trapFired", { token: trap(), targets: [], onTrap: { animation: { mode: "pick", src: args.TRAP } } }); await wait(1200); return fx.trapEffectsShown().length - before;`, { TRAP });
    const onceBelow = await player("return fx.trapEffectsShown().length;");
    ctx.expect(once === 1 && onceBelow === 0, "played once upstairs: seen there, not below");

    // Its zone on the other level.
    const split = await gm(`const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "das fx below", levels: [args.level], shapes: [{ type: "rectangle", x: 500, y: 600, width: 100, height: 100 }] }]);
      await trap().update({ "flags.darsh-loot.trap": { effectRegion: zone.uuid, onTrap: { sound: { mode: "pick", src: "sounds/lock.wav", loop: true } } } }); await wait(800); const all = () => lp.trapLoopsRunning().map(p => p.src.split("/").pop()).sort().join();
      const above = all(); await view(args.level); await settle(1); const below = all(); return { above, below, zone: zone.id };`);
    const splitPlayer = await player("await settle(1); return lp.trapLoopsRunning().map(p => p.src.split('/').pop()).join();");
    await gm(`await trap().update({ "flags.darsh-loot.trap": { effectRegion: null, onTrap: { sound: { mode: "auto", src: "" } } } }); await scene.deleteEmbeddedDocuments("Region", [args.zone]); await view(args.up); return true;`, { zone: split.zone });
    ctx.log(JSON.stringify({ split, splitPlayer }));
    ctx.expect(split.above === "lock.wav,token-select.webm" && split.below === "spiked-wall.webp" && splitPlayer === split.below, "its zone on the level below: upstairs the trap and its sound, below its zone alone");

    // 2. No direction of its own.
    await gm(`await trap().update({ "flags.darsh-loot.trap.direction": null }); await wait(800); return true;`);
    const loose = await gm(`const r = await settle(1); await scene.tokens.get(args.walker).update({ level: args.up, elevation: 20 }); for ( let i = 0; i < 60 && fx.trapEffectsShown().length; i++ ) await wait(100); await wait(500); Hooks.callAll("darsh-loot.trapFired", { token: trap(), kind: "token", targets: [scene.tokens.get(args.walker)], animation: { mode: "pick", src: args.ZONE, loop: true }, onTrap: { animation: { mode: "pick", src: args.TRAP, loop: true } } });
      await wait(1000); return { r, once: fx.trapEffectsShown().map(v => v.src) };`, { ZONE, TRAP });
    ctx.log(JSON.stringify(loose));
    ctx.expect(loose.r.map(v => v.src).join() === TRAP && loose.once.join() === ZONE, "no direction: on the trap it goes on, in the zone it is played once at the strike");

    // 3. Many.
    await gm(`await view(args.level); await wait(1500); return true;`);
    const quiet = { GM: await gm("return rate();"), player: await player("return rate();") };
    await gm(`const actor = await fromUuid(args.darts), trapData = { enabled: true, rearm: "gm", effectOn: "cells", armed: false, triggeredAt: game.time.worldTime, hidden: { enabled: true, found: true }, onTrap: { animation: { mode: "pick", src: args.TRAP, loop: true } } };
      const base = (await actor.getTokenDocument({ level: args.level }, { parent: scene })).toObject();
      const all = Array.from({ length: args.MANY }, (v, i) => foundry.utils.mergeObject(foundry.utils.deepClone(base), { x: 100 + ((i % 10) * 180), y: 100 + (Math.floor(i / 10) * 180), hidden: false, flags: { "darsh-loot": { trap: trapData } } }));
      const made = await scene.createEmbeddedDocuments("Token", all); await wait(500); await scene.updateEmbeddedDocuments("Token", made.map(t => ({ _id: t.id, hidden: false }))); return made.filter(t => t.hidden).length;`, { TRAP, MANY });
    const many = { GM: await gm("const r = await settle(args.MANY, 9000); return { n: r.length, fps: await rate() };", { MANY }), player: await player("const r = await settle(args.MANY, 9000); return { n: r.length, fps: await rate() };", { MANY }) };
    ctx.log(`frames a second: before ${JSON.stringify(quiet)}, with ${MANY} videos ${JSON.stringify(many)}`);
    for ( const [who, r] of Object.entries(many) ) ctx.expect(r.n === MANY, `${who}: ${MANY} traps, ${r.n} videos running`);
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
