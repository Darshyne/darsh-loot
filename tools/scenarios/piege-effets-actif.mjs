/**
 * TRP-212: the effects of a trap that go on for as long as it has gone off, at the GM and on the real client of « claude player »:
 *  1. waiting, nothing; gone off, the visual on it and the one in its zone, and its sounds, on both sides, still there seconds later and not
 *     played once besides;
 *  2. the sound: louder nearer, muffled behind a wall, none beyond its reach; a visual the player cannot see is not shown to them;
 *  3. the player's page is reloaded: they find them again;
 *  4. the trap moved: they follow it; disarmed, put out of play, destroyed: nothing left; no image for the players: the zone's alone;
 *  5. one that rearms at once: for the time of its strike; one that acts each round: until the combat ends; one that rearms by its delay;
 *  6. two traps with the same sound: one over, the other is still heard, nobody moving; a file that is missing, and a trap that fails:
 *     said once, nothing left of it, the others go on.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const TRAP = "toolclips/tools/token-select.webm", ZONE = "icons/environment/traps/spiked-wall.webp", SOUNDS = ["sounds/lock.wav", "sounds/notify.wav"];
const loop = src => ({ mode: "pick", src, loop: true });

const FX = `const lp = await import("/modules/darsh-loot/scripts/runtime/trap-loops.mjs"), fx = await import("/modules/darsh-loot/scripts/runtime/trap-effects.mjs");
  const now = () => { const all = lp.trapLoopsRunning(); return { visuals: all.filter(p => p.visual), sounds: all.filter(p => !p.visual), once: [...fx.trapEffectsShown(), ...fx.trapSoundsHeard()].length, locked: game.audio.locked }; };
  const settle = async (test, ms=6000) => { for ( const end = Date.now() + ms; (Date.now() < end) && !test(now()); ) await wait(100); return now(); };
  const on = r => r.visuals.length === 2, off = r => !r.visuals.length && !r.sounds.length;
  const states = await import("/modules/darsh-loot/scripts/runtime/trap-token-state.mjs");
  const fireUp = token => states.setTrapState(states.tokenTrap(token), "sprung");   // a trap just pasted has not gone off
  const put = async id => { await states.setTrapState(states.tokenTrap(trap()), id); await wait(600); };`;

export default {
  name: "loot — TRP-212: a trap's effects that go on while it has gone off",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, effects that go on");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(FX + code, extra), player = (code, extra) => set.player(FX + code, extra);
    set.s.trap = await gm(`
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const actor = await fromUuid(args.darts);
      await actor.update({ "prototypeToken.flags.darsh-loot.trap": { rearm: "gm", effectOn: "cells", animation: args.zone, sound: args.zoneSound, onTrap: { animation: args.on, sound: args.onSound } } });
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "das fx zone", levels: args.level ? [args.level] : [], shapes: [{ type: "rectangle", x: 500, y: 600, width: 100, height: 300 }] }]);
      const data = (await actor.getTokenDocument({ x: 500, y: 500, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
      foundry.utils.mergeObject(data, { flags: { "darsh-loot": { trap: { effectRegion: zone.uuid } } } });
      const [t] = await scene.createEmbeddedDocuments("Token", [data]); await wait(1500); return t.id;`,
    { zone: loop(ZONE), zoneSound: loop(SOUNDS[1]), on: loop(TRAP), onSound: loop(SOUNDS[0]) });
    if ( !ctx.expect(set.s.trap, "the trap is placed") ) return;
    const both = async code => { const r = { GM: await gm(code), player: await player(code) }; ctx.log(JSON.stringify(r)); return Object.entries(r); };
    const strike = () => gm(`const w = scene.tokens.get(args.walker); await w.update({ x: 800, y: 500 }, { teleport: true }); await wait(400); await w.update({ x: 500, y: 500 }); w.object.control({ releaseOthers: true }); await wait(1500); return true;`);

    // 1. Waiting, then gone off.
    for ( const [who, r] of await both("return now();") ) ctx.expect(!r.visuals.length && !r.sounds.length, `${who}: waiting, nothing`);
    await strike();
    const first = await both("return settle(on);");
    for ( const [who, r] of first ) {
      const at = src => r.visuals.find(v => v.src === src);
      ctx.expect(r.visuals.length === 2 && at(TRAP)?.x === 550 && at(TRAP)?.y === 550 && !at(TRAP).cut && at(ZONE)?.cut && at(ZONE)?.y === 750, `${who}: on the trap, and in its zone cut to its shape`);
      ctx.expect(r.visuals.every(v => v.shown) && (r.sounds.length === 2) && !r.once, `${who}: both shown, two sounds, none played once besides`);
    }
    for ( const [who, r] of await both(`canvas.primary.sortChildren(); const at = c => canvas.primary.children.indexOf(c), boxes = canvas.primary.children.filter(c => c.look);
      return { zone: at(boxes.find(c => c.mask)), trap: at(boxes.find(c => !c.mask)), hero: at(scene.tokens.get(args.hero).object.mesh) };`) ) ctx.expect(r.zone >= 0 && r.zone < r.hero && r.hero < r.trap, `${who}: in the zone beneath the tokens, on the trap above them`);
    await new Promise(r => setTimeout(r, 6000));
    for ( const [who, r] of await both("return now();") ) ctx.expect(r.visuals.length === 2 && r.sounds.length === 2, `${who}: still there seconds later`);

    // 2. Sound and sight.
    // Heard at the GM's with the hero in hand: the audio of the player's page waits for a real click. Seen at the player's.
    const hear = async (what, code) => {
      const sounds = await gm(`const made = await (async () => { ${code} })(); scene.tokens.get(args.hero).object.control({ releaseOthers: true }); await wait(1800); return now();`);
      const r = { ...sounds, visuals: (await player("return now();")).visuals }; ctx.log(`${what} ${JSON.stringify(r)}`); return r;
    };
    const far = await hear("40 ft", "return true;");
    const loud = r => Math.max(0, ...r.sounds.map(s => s.playing ? s.volume : 0));
    const near = await hear("10 ft", `await scene.tokens.get(args.hero).update({ x: 700, y: 600 }, { teleport: true }); return true;`);
    const walled = await hear("10 ft, a wall", `const [w] = await scene.createEmbeddedDocuments("Wall", [{ c: [650, 300, 650, 1100] }]); return w.id;`);
    const gone = await hear("beyond", `await scene.deleteEmbeddedDocuments("Wall", scene.walls.map(w => w.id)); await scene.tokens.get(args.hero).update({ x: 1900, y: 1400 }, { teleport: true }); return true;`);
    ctx.expect(loud(far) > 0 && loud(near) > loud(far), `louder nearer (${loud(far).toFixed(2)} → ${loud(near).toFixed(2)})`);
    ctx.expect(loud(walled) > 0 && walled.sounds.every(s => s.muffled) && near.sounds.every(s => !s.muffled), "muffled behind a wall, not in the open");
    ctx.expect(loud(gone) === 0, "not heard beyond its reach");
    ctx.expect(near.visuals.every(v => v.shown) && walled.visuals.length === 2 && walled.visuals.every(v => !v.shown), "behind a wall, the player is not shown them");
    ctx.expect(gone.visuals.every(v => v.shown), "the wall gone, they are shown again");

    // 3. Reloaded.
    await gm(`await scene.tokens.get(args.hero).update({ x: 1200, y: 900 }, { teleport: true }); return true;`);
    await player(`window.dasBefore = true; setTimeout(() => location.reload(), 200); return true;`);
    await new Promise(r => setTimeout(r, 6000));
    let back = null;
    for ( const end = Date.now() + 60000; !back && (Date.now() < end); ) {
      back = await player("if ( window.dasBefore || !game.ready ) return null; return settle(on, 5000);").catch(() => null);
      if ( !back ) await new Promise(r => setTimeout(r, 1500));
    }
    ctx.log(`reloaded ${JSON.stringify(back)}`);
    ctx.expect(back?.visuals.length === 2 && back.visuals.every(v => v.shown) && back.sounds.length === 2, "the page reloaded, the player finds them again");

    // 4. Moved, then each state.
    await gm(`await trap().update({ x: 300, y: 500 }, { teleport: true }); await wait(1200); return true;`);
    for ( const [who, r] of await both(`return settle(r => r.visuals.some(v => (v.src === "${TRAP}") && (v.x === 350)));`) ) ctx.expect(r.visuals.length === 2 && r.visuals.some(v => v.src === TRAP && v.x === 350), `${who}: the trap moved, its effect follows`);
    await gm(`await trap().update({ "flags.darsh-loot.trap.noImage": true }); return true;`);
    const [[, mine], [, theirs]] = await both(`await wait(1000); return now();`);
    ctx.expect(mine.visuals.length === 2 && theirs.visuals.map(v => v.src).join() === ZONE && theirs.sounds.length === 2, "« No image for the players »: the zone's alone at the player's, the sounds stay");
    await gm(`await trap().update({ "flags.darsh-loot.trap.noImage": false }); return true;`);
    for ( const id of ["disarmed", "destroyed", "spotted"] ) {
      await gm(`await put("sprung"); return true;`);
      const lit = await both("return settle(on);");
      await gm(`await put("${id}"); return true;`);
      const out = await both("return settle(off);");
      for ( const i of [0, 1] ) ctx.expect(lit[i][1].visuals.length === 2 && !out[i][1].visuals.length && !out[i][1].sounds.length, `${out[i][0]}: gone off, then ${id}: nothing left`);
    }

    // 5. Rearming at once; each round. Set off by the GM's code: a walker stops at the edge of a trap already spotted.
    const fire = () => gm(`const { fireTrap } = await import(S + "runtime/traps.mjs"); const r = await fireTrap(trapHandle(trap()), scene.tokens.get(args.walker)); return r;`);
    await gm(`await trap().update({ x: 500, y: 500, "flags.darsh-loot.trap": { rearm: "time", delay: 0 } }, { teleport: true }); await wait(800); return true;`);
    const during = player("return settle(on, 9000);");
    await new Promise(r => setTimeout(r, 2500));
    ctx.expect(await fire(), "set off");
    ctx.expect((await during).visuals.length === 2, "one that rearms at once: there while it strikes");
    for ( const [who, r] of await both("return settle(off, 8000);") ) ctx.expect(!r.visuals.length && !r.sounds.length, `${who}: nothing left once it has struck`);
    await gm(`await scene.tokens.get(args.walker).update({ x: 800, y: 500 }, { teleport: true }); await trap().update({ "flags.darsh-loot.trap": { eachRound: true, rearm: "never" } }); await put("spotted");
      const c = await Combat.create({ scene: scene.id, active: true }); await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.hero, sceneId: scene.id, initiative: 20 }]); await c.startCombat(); await wait(1500); return true;`);
    ctx.expect(await fire(), "set off in the combat");
    for ( const [who, r] of await both("return settle(on);") ) ctx.expect(r.visuals.length === 2, `${who}: one that acts each round, there after its first strike`);
    await gm(`for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete(); await wait(800); return true;`);
    for ( const [who, r] of await both("return settle(off);") ) ctx.expect(!r.visuals.length && !r.sounds.length, `${who}: the combat over, nothing left`);
    await gm(`await trap().update({ "flags.darsh-loot.trap": { eachRound: false, rearm: "time", delay: 10 } }); await put("sprung"); return true;`);
    const late = await gm("const lit = await settle(on); await game.time.advance(660); const out = await settle(off); await game.time.advance(-660); return { lit: lit.visuals.length, out: out.visuals.length + out.sounds.length };");
    ctx.expect(late.lit === 2 && late.out === 0, `rearmed by its delay: nothing left (${JSON.stringify(late)})`);

    // 6. The same sound twice, a missing file, a failure.
    const shared = await gm(`await trap().update({ "flags.darsh-loot.trap": { rearm: "gm" } }); await put("sprung"); scene.tokens.get(args.hero).object.control({ releaseOthers: true });
      const data = trap().toObject(); delete data._id; Object.assign(data, { x: 900, hidden: false }); data.flags["darsh-loot"].trap.onTrap.sound.src = "sounds/das-absent.wav"; data.flags["darsh-loot"].trap.effectRegion = null;
      const [twin] = await scene.createEmbeddedDocuments("Token", [data]); await wait(600); await fireUp(twin); const heard = id => now().sounds.filter(s => (s.trap === id) && s.playing && (s.volume > 0)).length;
      await settle(r => r.sounds.length === 4); await wait(1500); const before = [heard(trap().id), heard(twin.id)]; await twin.delete({ isUndo: true }); await wait(1500);
      return { before, after: heard(trap().id), left: now().sounds.length + now().visuals.length };`);
    ctx.log(JSON.stringify(shared));
    ctx.expect(shared.before[1] === 1 && shared.after === 2 && shared.left === 4, "two traps with one sound, a missing file beside it: one trap deleted, the other is still heard and nothing is left of the first");
    const broken = await gm(`const Real = CONFIG.Canvas.soundSourceClass; let thrown = 0; CONFIG.Canvas.soundSourceClass = class extends Real { initialize(d) { if ( d.path === "sounds/dice.wav" ) { thrown++; throw new Error("das test"); } return super.initialize(d); } };
      try { const data = trap().toObject(); delete data._id; Object.assign(data, { x: 900, hidden: false }); const bad = foundry.utils.deepClone(data); bad.flags["darsh-loot"].trap.onTrap.sound.src = "sounds/dice.wav"; data.y = 900;
        const kids = () => canvas.primary.children.filter(c => c.look).length, before = kids(), [a, b] = await scene.createEmbeddedDocuments("Token", [bad, data]).then(all => [all.find(t => t.y < 900), all.find(t => t.y === 900)]); await wait(600); await fireUp(a); await fireUp(b); await wait(1500); await a.update({ name: "das again" }); await wait(800);
        const r = { thrown, bad: now().visuals.filter(v => v.trap === a.id).length, deaf: now().sounds.filter(v => v.trap === a.id).length, good: now().visuals.filter(v => v.trap === b.id).length, kids: kids() - before }; await scene.deleteEmbeddedDocuments("Token", [a.id, b.id], { isUndo: true }); return r; }
      finally { CONFIG.Canvas.soundSourceClass = Real; }`);
    ctx.log(JSON.stringify(broken));
    ctx.expect(broken.thrown === 1 && broken.bad === 2 && !broken.deaf && broken.good === 2 && broken.kids === 4, "sounds that fail: none left of them, tried once; its visuals and the trap after it go on");
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
