/**
 * TRP-225 to TRP-227: a trap's sound that goes on, at the GM and on the real client of « claude player »:
 *  1. one made before, no silence written: round and round, as before;
 *  2. a silence: it comes in, plays, goes out, rests — a token that moves meanwhile does not wake it —, then plays again;
 *     A player whose page just opened hears it from their first click on (a browser keeps a page silent until then);
 *  3. how loud: its own volume, for one that goes on and for one played once;
 *  4. cut by the GM from its menu: silence for both, its image stays; put back; rearmed, no longer cut;
 *  5. cut by the player from the menu of its square, a real right click: for them alone; put back (the Core gives a player this menu with a token in hand).
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const IMAGE = "icons/environment/traps/spiked-wall.webp", SOUND = "sounds/notify.wav";

const FX = `const lp = await import("/modules/darsh-loot/scripts/runtime/trap-loops.mjs"), states = await import("/modules/darsh-loot/scripts/runtime/trap-token-state.mjs");
  const mark = () => scene.tokens.get(args.trap), now = () => { const all = lp.trapLoopsRunning(); return { visuals: all.filter(p => p.visual).length, sounds: all.filter(p => !p.visual) }; };
  const put = async id => { await states.setTrapState(states.tokenTrap(mark()), id); };
  const sound = async changes => { await put("disarmed"); await wait(900); await mark().update({ "flags.darsh-loot.trap.sound": changes }); await put("sprung"); scene.tokens.get(args.hero).object.control({ releaseOthers: true }); };
  const watch = async (ms, during) => { const seen = [], from = Date.now(); during?.(); while ( Date.now() - from < ms ) { const s = now().sounds[0]; seen.push({ t: Date.now() - from, v: s?.playing ? s.volume : 0, rest: !!s?.resting, on: !!s?.playing }); await wait(50); } return seen; };
  const spans = seen => { const out = []; for ( const s of seen ) { const last = out.at(-1); if ( last && (last.rest === s.rest) ) { last.to = s.t; last.top = Math.max(last.top, s.v); last.on ||= s.on; } else out.push({ rest: s.rest, from: s.t, to: s.t, first: s.v, top: s.v, on: s.on }); } return out; };`;

export default {
  name: "loot — TRP-225 to 227: a trap's sound that goes on: its silence, its volume, and cut",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, a sound that goes on");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(FX + code, extra), player = (code, extra) => set.player(FX + code, extra), log = (what, r) => ctx.log(`${what}: ${JSON.stringify(r)}`);
    set.s.trap = await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const actor = await fromUuid(args.darts); await actor.update({ "prototypeToken.flags.darsh-loot.trap": { rearm: "gm", effectOn: "cells", sound: args.sound, onTrap: { animation: args.image } } });
      const data = (await actor.getTokenDocument({ x: 700, y: 500, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
      const [t] = await scene.createEmbeddedDocuments("Token", [data]); await wait(900); await scene.tokens.get(args.hero).update({ x: 900, y: 500 }, { teleport: true }); await wait(600); return t.id;`,
    { sound: { mode: "pick", src: SOUND, loop: true }, image: { mode: "pick", src: IMAGE, loop: true } });
    if ( !ctx.expect(set.s.trap, "the trap is placed") ) return;

    const old = await gm(`await sound({}); await wait(1500); const seen = await watch(4000); return { length: now().sounds.length, still: seen.every(s => s.on && (s.v > 0) && !s.rest), loud: seen.at(-1).v, locked: game.audio.locked };`);
    log("old", old);
    ctx.expect(old.still && !old.locked, "no silence written: round and round, never silent");

    await gm(`await sound({ pause: 2 }); return true;`);
    const slow = await gm(`const seen = await watch(7500, () => { for ( const [at, x] of [[2100, 1000], [2500, 900], [3000, 1000], [3600, 900], [5400, 1000], [5900, 900]] ) setTimeout(() => scene.tokens.get(args.hero).update({ x }, { teleport: true }), at); }); return spans(seen);`);
    log("breath", slow);
    const rests = slow.filter((s, i) => s.rest && (i > 0) && (i < slow.length - 1)), plays = slow.filter(s => !s.rest);
    ctx.expect(rests.length && rests.every(s => s.top === 0 && !s.on && Math.abs(s.to - s.from - 2000) < 400), "played, then two seconds of silence, whoever moves meanwhile");
    ctx.expect(plays.length >= 2 && plays.slice(1).filter(s => s.to - s.from > 200).every(s => (s.first < s.top / 2)) && plays.slice(0, 2).every(s => s.top > 0), "then again, coming in little by little");

    const woken = await player(`scene.tokens.get(args.hero).object.control({ releaseOthers: true }); await wait(600); const locked = game.audio.locked, before = now().sounds[0]?.playing;
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); const seen = spans(await watch(6000)); return { locked, before, after: game.audio.locked, seen };`);
    log("woken", woken);
    ctx.expect(!woken.before && !woken.after && woken.seen.some(s => !s.rest && (s.top > 0)) && woken.seen.some(s => s.rest && (s.top === 0)), "the player, from their first click: heard, with its silences");

    const loud = await gm(`const at = async volume => { await sound({ pause: 0, volume }); await wait(1800); return now().sounds[0]?.volume ?? null; }; return [await at(0.8), await at(0.2)];`);
    const once = await gm(`const real = foundry.audio.AudioHelper.play, said = []; foundry.audio.AudioHelper.play = (data, ...more) => { said.push(data); return real.call(foundry.audio.AudioHelper, data, ...more); };
      try { await put("disarmed"); await mark().update({ "flags.darsh-loot.trap.sound": { loop: false, volume: 0.3 } }); await put("spotted"); await wait(300); const { fireTrap } = await import(S + "runtime/traps.mjs"); await fireTrap(trapHandle(mark()), scene.tokens.get(args.walker)); await wait(800); }
      finally { foundry.audio.AudioHelper.play = real; } return said.filter(d => d.src === "${SOUND}").map(d => d.volume);`);
    log("volumes", { loud, once });
    ctx.expect(loud[1] > 0 && Math.abs((loud[0] / loud[1]) - 4) < 0.2, "a quarter of the volume, four times less loud");
    ctx.expect(once?.join() === "0.3", "the one played once, at its own volume");

    // Heard: an ambient sound is, by a user who has a token in hand there.
    const ear = "scene.tokens.get(args.hero).object.control({ releaseOthers: true }); await wait(1500); return now();", both = async () => ({ gm: await gm(ear), player: await player(ear) });
    const heard = ({ sounds }) => (sounds.length === 1) && sounds[0].playing && (sounds[0].volume > 0);
    const press = label => gm(`const e = entries(), one = e.find(x => x.label === text("TrapSound." + args.label)); await one?.run(); return { found: !!one, labels: e.map(x => x.label).filter(l => l.includes("son") || l.includes("sound")) };`, { label });
    await gm(`await sound({ loop: true, volume: 0.8, pause: 0 }); return true;`);
    const on = await both(), cut = await press("Cut"), silent = await both(), back = await press("Restore"), again = await both();
    log("GM", { on, cut, silent, back, again });
    ctx.expect(heard(on.gm) && heard(on.player), "gone off: heard on both sides");
    ctx.expect(cut?.found && ["gm", "player"].every(w => !silent[w].sounds.length && silent[w].visuals === 1), "« Cut the trap's sound »: silence on both sides, its image stays");
    ctx.expect(back?.found && ["gm", "player"].every(w => heard(again[w])), "« Put the trap's sound back »: heard again on both sides");
    await press("Cut");
    const rearmed = await gm(`const { resetTrap } = await import(S + "runtime/traps.mjs"); const was = settings().soundCut; await resetTrap(trapHandle(mark())); const idle = entries().some(e => [text("TrapSound.Cut"), text("TrapSound.Restore")].includes(e.label)); const is = settings().soundCut; await put("sprung"); return { was, is, idle };`);
    log("rearmed", rearmed);
    ctx.expect(rearmed.was === true && rearmed.is === false && !rearmed.idle, "rearmed: no longer cut, and nothing offered while nothing is heard");

    const own = label => player(`const menu = await import(S + "runtime/trap-ground-menu.mjs"), t = mark().object; await canvas.animatePan({ x: t.center.x, y: t.center.y, duration: 0 }); await wait(400);
      scene.tokens.get(args.hero).object.control({ releaseOthers: true }); await wait(200); const p = canvas.clientCoordinatesFromCanvas(t.center);
      // The menu is made at the click: what it needs is waited for before.
      const ready = () => t.visible && (states.tokenState(states.tokenTrap(mark()))?.id === "sprung") && canvas.tokens.controlled.length; for ( let i = 0; (i < 40) && !ready(); i++ ) await wait(100);
      menu.openSquareMenu({ clientX: p.x, clientY: p.y });
      const want = game.i18n.localize("DLO.TrapSound." + args.label), find = () => [...document.querySelectorAll("body *")].filter(e => !e.children.length || e.matches("button, li, a")).filter(e => e.textContent.trim() === want); await wait(300);
      const all = find(), one = all.at(-1), menus = all.length ? null : { shown: [...document.querySelectorAll("[class*=combat-menu]")].map(m => m.textContent.replace(/\\s+/g, " ").trim().slice(0, 200)), visible: t.visible, hand: canvas.tokens.controlled.length, at: [Math.round(p.x), Math.round(p.y)] }; (one?.closest("button, li, a, [role=menuitem]") ?? one)?.click(); await wait(900); return { found: all.length, menus, ...now() };`, { label });
    const mine = await own("CutMine"), theirs = await gm(ear), mineBack = await own("RestoreMine");
    log("player", { mine, theirs, mineBack });
    ctx.expect(mine?.found && !mine.sounds.length && mine.visuals === 1, "the player, right click on the trap, « Cut this sound for me »: silence for them, the image stays");
    ctx.expect(heard(theirs), "the GM still hears it");
    ctx.expect(mineBack?.found && heard(mineBack), "put back: heard again");
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
