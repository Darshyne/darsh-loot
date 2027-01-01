/**
 * TRP-203: a trap actor that carries zones is laid with them. At the GM, and on the real client of « claude player »:
 *  1. dropped: one hidden token, its trigger and its effect area around it, linked, named, grouped; no window; its actor is unchanged;
 *  2. the player sees nothing of it;
 *  3. a creature on its trigger sets it off: it hits who stands in its effect area, not who set it off; the player then sees it;
 *  4. Ctrl+Z on a second one takes its zones along, the first keeps its own;
 *  5. an actor that carries none drops alone; one Ctrl+Z takes it back too.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const ZONES = `
  const mine = id => scene.regions.filter(r => r.getFlag(L, "trapZone") === id);
  const box = r => { const b = r?.object?.bounds ?? r?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round).join() : null; };
  const named = uuid => fromUuidSync(uuid ?? "", { strict: false });
`;

export default {
  name: "loot — TRP-203: a trap actor laid with the zones it carries",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, laid");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(ZONES + code, extra), show = v => JSON.stringify(v);

    // 1. Dropped.
    const laid = await gm(`
      const actor = fromUuidSync(args.darts);
      await actor.update({ "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [
        { role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 1, width: 1, height: 1 }] }, { role: "effect", layout: { id: "line", rotation: 0, length: 5 } }] } });
      const kept = JSON.stringify(actor.prototypeToken.toObject()), before = count();
      const { vetoed, token } = await drop("Actor", args.darts, 450, 450);
      if ( !token ) return null;
      const raw = token.getFlag(L, "trap"), trigger = named(raw.triggerRegion), effect = named(raw.effectRegion);
      return { vetoed, trap: token.id, hidden: token.hidden, at: [token.x, token.y].join(), trigger: box(trigger), effect: box(effect), names: [trigger?.name, effect?.name],
        levels: [...(trigger?.levels ?? []), ...(effect?.levels ?? [])].every(l => l === args.level), linked: raw.linked, zones: raw.zones,
        more: { tokens: scene.tokens.size - before.tokens, regions: scene.regions.size - before.regions }, windows: TrapEditor.open.size,
        same: JSON.stringify(actor.prototypeToken.toObject()) === kept };`);
    ctx.log(`laid: ${show(laid)}`);
    if ( !ctx.expect(laid?.vetoed && laid.trap && laid.hidden && laid.at === "400,400", "one hidden trap token on its square") ) return;
    s.trap = laid.trap;
    ctx.expect(laid.trigger === "600,500,100,100" && laid.effect === "400,400,500,100" && laid.levels, `its two zones around it, on its level (${show([laid.trigger, laid.effect])})`);
    ctx.expect(laid.names.every(n => n?.includes("DAS test darts")) && laid.linked && !laid.zones, "named for it and grouped with it; the recipe stays on the actor");
    ctx.expect(laid.more.tokens === 1 && laid.more.regions === 3 && laid.windows === 0 && laid.same, `nothing else, no window, the actor unchanged (${show(laid.more)})`);

    // 2. The player.
    const unseen = await player(`return { gm: game.user.isGM, token: !!trap()?.object?.visible, lines: highlight.highlightState().traps };`);
    ctx.expect(unseen && !unseen.gm && !unseen.token && unseen.lines === 0, `the player sees nothing (${show(unseen)})`);

    // 3. It goes off.
    const fired = await gm(`
      let seen = null;
      const id = Hooks.on("darsh-loot.trapFired", d => { seen = { targets: d.targets.map(t => t.id), by: d.triggerer?.id, area: d.effectRegion?.uuid ?? null }; });
      const walker = scene.tokens.get(args.walker);
      await walker.update({ x: 600, y: 700 }, { teleport: true });
      const [beside] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test beside", actorId: fromUuidSync(args.plain).id, x: 800, y: 400, level: args.level }]);
      await wait(400);
      await walker.update({ x: 600, y: 500 });
      await until(() => seen, 6000);
      Hooks.off("darsh-loot.trapFired", id);
      return { seen, beside: beside.id, area: settings().effectRegion };`);
    ctx.log(`fired: ${show(fired)}`);
    ctx.expect(fired?.seen?.by === s.walker && fired.seen.targets.join() === fired.beside && fired.seen.area === fired.area,
      "stepped on, it hits who stands in its effect area, not who set it off");
    const seen = await player(`for ( let i = 0; i < 40 && !trap()?.object?.visible; i++ ) await wait(150); highlight.redraw(); return { token: !!trap()?.object?.visible };`);
    ctx.expect(seen?.token, "once it has gone off, the player sees it");

    // 4. Undone.
    const undone = await gm(`
      await until(() => settings().armed === false, 3000);
      const was = count(), { token } = await drop("Actor", args.darts, 450, 1050), then = count(), own = mine(token.id).length;
      const history = canvas.tokens.history.slice(-4).map(e => e.type + " " + JSON.stringify(e.data).slice(0, 200));
      canvas.tokens.activate(); canvas.tokens.releaseAll(); await canvas.tokens.undoHistory();
      await until(() => scene.regions.size === was.regions, 4000); await wait(400);
      return { made: token.id, history, was, then, own, now: count(), left: scene.tokens.has(token.id), first: mine(args.trap).length };`);
    ctx.log(`undone: ${show(undone)}`);
    ctx.expect(undone?.own === 2 && undone.then.regions === undone.was.regions + 3 && !undone.left && show(undone.now) === show(undone.was) && undone.first === 2,
      "Ctrl+Z takes the trap and its zones; the first one keeps its own");

    // 5. Without zones.
    const plain = await gm(`
      await fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap.zones": null });
      const before = count(), { token } = await drop("Actor", args.darts, 1050, 1050), raw = token?.getFlag(L, "trap"), made = scene.regions.size - before.regions;
      canvas.tokens.releaseAll(); await canvas.tokens.undoHistory(); await until(() => scene.regions.size === before.regions, 4000);
      return { left: scene.tokens.has(token?.id), regions: made, trigger: raw?.triggerRegion, effect: raw?.effectRegion, on: raw?.effectOn };`);
    ctx.expect(plain?.regions === 1 && plain.trigger === null && plain.effect === null && plain.on === "opener", `an actor that carries none drops alone (${show(plain)})`);
    ctx.expect(plain?.left === false, "one Ctrl+Z takes it back too");
  }
};
