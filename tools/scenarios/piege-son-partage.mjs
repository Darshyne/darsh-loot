/**
 * TRP-225: one file played by two sources, at the GM (Foundry has one sound for one file, played for the source heard the loudest):
 *  1. two traps going round and round: the one that is not heard is disarmed, the other goes on without a break;
 *  2. an ambient sound of the scene nearer than a trap with silences: it is heard without a break, near the trap and out of its reach;
 *  3. that sound gone: the trap has its silences again;
 *  4. two traps with different silences, from one to the other: each keeps its own, and no play goes round a second time.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const SOUND = "sounds/notify.wav";

const FX = `const states = await import(S + "runtime/trap-token-state.mjs"), SOUND = "${SOUND}";
  const file = game.audio.create({ src: SOUND, context: game.audio.environment, singleton: true });
  const put = async (id, state) => { await states.setTrapState(states.tokenTrap(scene.tokens.get(id)), state); };
  const silence = async (id, pause) => { await put(id, "disarmed"); await scene.tokens.get(id).update({ "flags.darsh-loot.trap.sound.pause": pause }); await put(id, "sprung"); };
  const go = async x => { const t = scene.tokens.get(args.hero); await t.update({ x, y: 500 }, { teleport: true, animate: false }); t.object.control({ releaseOthers: true }); await wait(700); };
  const watch = async ms => { const out = [], from = Date.now(); while ( Date.now() - from < ms ) { const on = file.playing && (file.volume > 0.02), t = Date.now() - from, last = out.at(-1);
    if ( last?.on === on ) { last.to = t; last.low = Math.min(last.low, file.volume); } else out.push({ on, from: t, to: t, low: file.volume }); await wait(40); } return out.map(s => ({ on: s.on, ms: s.to - s.from, low: Math.round(s.low * 100) / 100 })); };`;

const unbroken = seen => (seen?.length === 1) && seen[0].on && (seen[0].low > 0.3);
/** Without the first and the last, cut by the watch. */
const inside = seen => (seen ?? []).slice(1, -1);
const breathes = (seen, rest) => inside(seen).some(s => !s.on) && inside(seen).every(s => s.on ? (s.ms < 1000) : (Math.abs(s.ms - rest) < 500));

export default {
  name: "loot — TRP-225: two sources play the same file, a trap's silences never cut the other",
  levels: ["full"],
  kind: "regression",
  fails: "before the fix of TRP-225's review: a trap disarmed cut the other's sound, and a trap's silence cut an ambient sound",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "one sound, two sources");
    if ( !set ) return;
    const gm = async (what, code, extra) => { const r = await set.gm(FX + code, extra); ctx.log(`${what}: ${JSON.stringify(r)}`); return r; };
    Object.assign(set.s, await gm("placed", `if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const actor = await fromUuid(args.darts); await actor.update({ "prototypeToken.flags.darsh-loot.trap": { rearm: "gm", effectOn: "cells", sound: { mode: "pick", src: SOUND, loop: true } } });
      const at = async x => (await actor.getTokenDocument({ x, y: 500, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
      const made = await scene.createEmbeddedDocuments("Token", [await at(300), await at(1000)]); await wait(900); return { a: made.find(t => t.x === 300).id, b: made.find(t => t.x === 1000).id };`));
    if ( !ctx.expect(set.s.a && set.s.b, "two traps with the same file") ) return;

    const two = await gm("two", `await put(args.a, "sprung"); await put(args.b, "sprung"); await go(900); await wait(600); await go(400); await wait(900); const locked = game.audio.locked; const stop = file.stop; let stops = 0; file.stop = function(...a) { stops++; return stop.apply(this, a); }; setTimeout(() => put(args.b, "disarmed"), 500);
      try { const seen = await watch(3000); return { locked, stops, seen, off: states.tokenState(states.tokenTrap(scene.tokens.get(args.b))).id }; } finally { delete file.stop; }`);
    ctx.expect(!two?.locked && (two?.off === "disarmed") && !two.stops && unbroken(two.seen), "the farther trap disarmed: the nearer is heard without a break, its sound never stopped");

    await gm("ambient", `await silence(args.a, 1); await go(500); await scene.createEmbeddedDocuments("AmbientSound", [{ x: 550, y: 550, radius: 40, path: SOUND, volume: 0.8, walls: false, ...(args.level ? { levels: [args.level] } : {}) }]); await wait(1500); return scene.sounds.size;`);
    const near = await gm("near", `return watch(5000);`);
    ctx.expect(unbroken(near), "an ambient sound nearer than a trap with silences: heard without a break");
    await gm("away", `await scene.sounds.contents[0].update({ x: 1750, y: 550 }); await go(1700); await wait(1200); return true;`);
    const away = await gm("far", `return watch(5000);`);
    ctx.expect(unbroken(away), "and out of the trap's reach");

    await gm("gone", `await scene.sounds.contents[0].delete(); await go(400); await wait(1500); return scene.sounds.size;`);
    const back = await gm("back", `return watch(6000);`);
    ctx.expect(breathes(back, 1000), "that sound gone, the trap has its silences again");

    await gm("second", `await silence(args.b, 3); await wait(500); return true;`);
    const other = await gm("other", `await go(900); return watch(7600);`), again = await gm("again", `await go(400); return watch(7600);`);
    ctx.expect(other?.slice(1).every(s => !s.on || (s.ms < 1000)) && inside(other).slice(1).some(s => !s.on && (Math.abs(s.ms - 3000) < 500)), "the other trap, nearer: its own silence, each play once");
    ctx.expect(again?.every(s => !s.on || (s.ms < 1000)) && inside(again).slice(1).some(s => !s.on && (Math.abs(s.ms - 1000) < 500)), "back to the first: its own silence, each play once");
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
