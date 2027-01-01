/**
 * TRP-225: one file played by two sources, at the instants where one passes it to the other (at the GM; the phases are read on the sound):
 *  1. during a play, the token is let go of then taken again, an ambient sound with the same file having been heard before: the play begins
 *     again from its start, and does not go round;
 *  2. during the fade out, the hero passes to another trap with the same file: the silence comes all the same, the other trap's own.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const SOUND = "sounds/drums.wav";

const FX = `const states = await import(S + "runtime/trap-token-state.mjs"), SOUND = "${SOUND}";
  const file = game.audio.create({ src: SOUND, context: game.audio.environment, singleton: true });
  const put = async (id, state) => { await states.setTrapState(states.tokenTrap(scene.tokens.get(id)), state); };
  const hero = scene.tokens.get(args.hero), go = async x => { await hero.update({ x, y: 500 }, { teleport: true, animate: false }); hero.object.control({ releaseOthers: true }); };
  const when = async (is, ms) => { const from = Date.now(); while ( !is() && (Date.now() - from < ms) ) await wait(20); return is(); };
  const on = () => file.playing && (file.volume > 0.02);
  /** Waits for a silence, then for the play that follows it. */
  const start = async () => (await when(() => !on(), 6000)) && (await when(on, 4000));
  const state = () => ({ on: on(), at: Math.round(file.currentTime * 10) / 10, loop: file.loop, volume: Math.round(file.volume * 100) / 100 });`;

export default {
  name: "loot — TRP-225: two sources play the same file, passed on during a play and during its fade",
  levels: ["full"],
  kind: "regression",
  fails: "before the second review of TRP-225: a play taken up again went round from anywhere, and a passage during the fade skipped the silence",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "one sound, passed on");
    if ( !set ) return;
    const gm = async (what, code, extra) => { const r = await set.gm(FX + code, extra); ctx.log(`${what}: ${JSON.stringify(r)}`); return r; };
    Object.assign(set.s, await gm("placed", `if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const actor = await fromUuid(args.darts); await actor.update({ "prototypeToken.flags.darsh-loot.trap": { rearm: "gm", effectOn: "cells", sound: { mode: "pick", src: SOUND, loop: true, pause: 2 } } });
      const at = async x => (await actor.getTokenDocument({ x, y: 500, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
      const made = await scene.createEmbeddedDocuments("Token", [await at(300), await at(1000)]); await wait(900); return { a: made.find(t => t.x === 300).id, b: made.find(t => t.x === 1000).id };`));
    if ( !ctx.expect(set.s.a && set.s.b, "two traps with the same file") ) return;

    // The ambient sound is heard first, so the layer speaks to it when nobody hears the file.
    const first = await gm("ambient", `await scene.createEmbeddedDocuments("AmbientSound", [{ x: 1750, y: 550, radius: 10, path: SOUND, volume: 0.8, walls: false, ...(args.level ? { levels: [args.level] } : {}) }]);
      await go(1700); const heard = await when(on, 3000); await put(args.a, "sprung"); await go(400); await wait(600); return { heard, locked: game.audio.locked, first: [...canvas.sounds.sources].find(s => s.data.path === SOUND)?.object?.document.documentName ?? null };`);
    ctx.expect(first?.heard && !first.locked && (first.first === "AmbientSound"), "the ambient sound heard, and the first the layer knows of");
    const playing = await gm("playing", `return start();`);   // apart: the bridge answers within ten seconds
    const again = await gm("again", `await wait(1000); const before = state(); hero.object.release(); const quiet = await when(() => !file.playing, 1500); await wait(300);
      hero.object.control(); return { before, quiet, heard: await when(on, 1000), after: state() };`);
    const whole = await gm("whole", `const from = state(); await when(() => !on(), 7000); return { from, to: Math.round(file.currentTime * 10) / 10, quiet: !on() };`);
    ctx.expect(playing && again?.before.on && again.quiet, "the token let go of during a play: nothing is heard");
    ctx.expect(again?.heard && !again.after.loop && (again.after.at < 1), "taken again: the play begins again from its start, and does not go round");
    ctx.expect(whole?.quiet, "and it has its silence after");

    await gm("second", `await scene.sounds.contents[0].delete(); await scene.tokens.get(args.b).update({ "flags.darsh-loot.trap.sound.pause": 3 }); await put(args.b, "sprung"); await go(400); await wait(300); return true;`);
    const play = await gm("play", `return { began: await start() };`);
    const passed = await gm("passed", `const full = file.volume > 0 && await when(() => file.volume > 0.3, 1500) ? file.volume : 0; const fading = full && await when(() => file.playing && (file.volume < full * 0.85) && (file.currentTime > 3), 6000);
      const at = state(); await go(900); const after = state(); await when(() => !on(), 2000); const from = Date.now(); await when(on, 4500); return { full, fading, at, after, silence: Date.now() - from };`);
    ctx.expect(play?.began && passed?.fading && passed.after.on, "the hero passes to the other trap during the fade");
    ctx.expect(Math.abs((passed?.silence ?? 0) - 3000) < 600, "the silence comes all the same, the other trap's own");
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
