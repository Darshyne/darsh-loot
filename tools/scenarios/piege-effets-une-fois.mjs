/**
 * TRP-212, TRP-213: the effects chosen for a trap, played once at the GM and on the real client of « claude player »:
 *  1. a zone ahead of the trap: a visual on the trap, half as large again as it, and one in the zone, cut to its shape and turned its way; the
 *     two sounds once each; all gone once played;
 *  2. no zone: the visual is on the creature struck;
 *  3. « No image for the players »: the GM alone sees the one on the trap, the zone's stays for all;
 *  4. a player on another scene sees and hears nothing; no file chosen, nothing is played.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const TRAP = "toolclips/tools/token-select.webm", ZONE = "icons/environment/traps/spiked-wall.webp", SOUNDS = ["sounds/lock.wav", "sounds/notify.wav"];
const pick = src => ({ mode: "pick", src });

const FX = `const fx = await import("/modules/darsh-loot/scripts/runtime/trap-effects.mjs");
  /** What was shown, and heard, until \`ms\` have gone by. */
  const watch = async ms => { const seen = new Map(), before = fx.trapSoundsHeard().length;
    for ( const end = Date.now() + ms; Date.now() < end; await wait(60) ) for ( const v of fx.trapEffectsShown() ) seen.set([v.src, v.x, v.y].join(), v);
    return { seen: [...seen.values()], heard: fx.trapSoundsHeard().slice(before) }; };`;

export default {
  name: "loot — TRP-212: a trap's effects, played once on it and in its zone",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, effects");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(FX + code, extra), player = (code, extra) => set.player(FX + code, extra);
    const id = await gm(`
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const actor = await fromUuid(args.darts);
      await actor.update({ "prototypeToken.flags.darsh-loot.trap": { rearm: "time", delay: 0, animation: args.zone, sound: args.zoneSound, onTrap: { animation: args.on, sound: args.onSound } } });
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "das fx zone", levels: args.level ? [args.level] : [], shapes: [{ type: "rectangle", x: 500, y: 600, width: 100, height: 300 }] }]);
      const data = (await actor.getTokenDocument({ x: 500, y: 500, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
      foundry.utils.mergeObject(data, { flags: { "darsh-loot": { trap: { effectRegion: zone.uuid } } } });
      const [t] = await scene.createEmbeddedDocuments("Token", [data]); await wait(1500); return t.id;`,
    { zone: pick(ZONE), zoneSound: pick(SOUNDS[1]), on: pick(TRAP), onSound: pick(SOUNDS[0]) });
    if ( !ctx.expect(id, "the trap is placed") ) return;
    const CLEAR = `for ( const end = Date.now() + 7000; Date.now() < end && fx.trapEffectsShown().length; ) await wait(100); return !fx.trapEffectsShown().length;`;
    const FX_WATCH = `return watch(7500);`;
    const strike = async (see=FX_WATCH) => {
      await gm(`await scene.tokens.get(args.walker).update({ x: 800, y: 500 }, { teleport: true }); await wait(500); return true;`);
      await gm(CLEAR);
      await player(CLEAR);
      const theirs = player(see);
      await new Promise(r => setTimeout(r, 2500));
      const mine = await gm(`scene.tokens.get(args.walker).update({ x: 500, y: 500 }); return watch(7000);`);
      const both = { GM: mine, player: await theirs };
      ctx.log(JSON.stringify(both));
      return both;
    };
    const at = (side, src) => side?.seen.filter(v => v.src === src) ?? [];

    // 1. A zone ahead of the trap.
    for ( const [who, side] of Object.entries(await strike()) ) {
      const [on] = at(side, TRAP), [zone] = at(side, ZONE);
      ctx.expect(side?.seen.length === 2 && on && zone, `${who}: one visual on the trap, one in its zone`);
      ctx.expect(on && !on.cut && (on.x === 550) && (on.y === 550) && (Math.abs(Math.max(on.width, on.height) - 150) < 0.01), `${who}: on the trap, half as large again as it`);
      ctx.expect(zone?.cut && (zone.x === 550) && (zone.y === 750) && (Math.max(zone.width, zone.height) >= 300), `${who}: over the whole zone, cut to its shape`);
      ctx.expect(side?.heard.join() === SOUNDS.join(), `${who}: each sound once (${side?.heard.join()})`);
    }

    ctx.expect(await gm(CLEAR) && await player(CLEAR), "nothing left on either side once played");

    ctx.expect(await player(`return trap().object?.visible && trap().object.mesh.visible;`, { trap: id }), "the player sees the trap that has gone off");

    // 2. Nobody but who set it off.
    await gm(`await scene.tokens.get(args.id).update({ "flags.darsh-loot.trap": { effectRegion: null, effectOn: "opener" } }); return true;`, { id });
    for ( const [who, side] of Object.entries(await strike()) ) {
      const [zone] = at(side, ZONE);
      ctx.expect(zone && !zone.cut && (zone.x === 550) && (zone.y === 550), `${who}: no zone, on the creature struck`);
    }

    // 3. No image for the players.
    await gm(`await scene.tokens.get(args.id).update({ "flags.darsh-loot.trap.noImage": true }); return true;`, { id });
    const hidden = await strike();
    ctx.expect(at(hidden.GM, TRAP).length === 1, "« No image for the players »: the GM sees the one on the trap");
    ctx.expect(at(hidden.player, TRAP).length === 0 && at(hidden.player, ZONE).length === 1, "the player sees the other alone");

    // 4. Elsewhere, then nothing chosen.
    const other = await gm(`return (await Scene.create({ name: "DAS Loot — elsewhere (test)", width: 600, height: 600, padding: 0, ownership: { default: 2 }, flags: { [L]: { test: true } } })).id;`);
    ctx.restore(() => gm(`await game.scenes.get(args.other)?.delete(); return true;`, { other }));
    const away = await strike(`const other = game.scenes.get("${other}");
      await other.view(); const seen = await watch(7500); await scene.view(); return { ...seen, away: true };`);
    ctx.expect(away.player?.away && !away.player.seen.length && !away.player.heard.length, "a player on another scene: nothing seen, nothing heard");
    await gm(`await scene.tokens.get(args.id).update({ "flags.darsh-loot.trap": { animation: { mode: "auto" }, sound: { mode: "auto" }, onTrap: { animation: { mode: "none" }, sound: { mode: "auto" } } } }); return true;`, { id });
    for ( const [who, side] of Object.entries(await strike()) ) ctx.expect(side && !side.seen.length && !side.heard.length, `${who}: no file chosen, nothing played`);
    ctx.expect((await ctx.clientErrors()).length === 0, "no error in the console");
  }
};
