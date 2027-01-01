/**
 * TRP-195, TRP-196: a pasted trap token is a fresh trap with zones of its own. At the GM, with Foundry's own copy and paste, and on the
 * real client of « claude player »:
 *  1. a spotted, damaged trap with a drawn trigger and effect area is pasted: the copy is armed, hidden, never found, whole; its two zones
 *     are laid at the same place around it; the original has not changed; the player sees nothing of the copy;
 *  2. a creature on the copy's trigger sets the copy off, not the original;
 *  3. Ctrl+Z takes the copy and its zones;
 *  4. pasted on another scene: no zone, one notification;
 *  5. out of play and brought to 0 HP by hand: still out of play and unseen; back in play, destroyed.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const PASTE = `
  const { trapMasked } = await import(S + "adapter/trapped.mjs");
  const { tokenState } = await import(S + "runtime/trap-token-state.mjs");
  const { maskTrapGroup } = await import(S + "runtime/trap-mask.mjs");
  const zones = await import(S + "runtime/trap-zones.mjs");
  const hp = t => t.actor.system.attributes.hp.value;
  const box = r => { const b = r?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null; };
  const read = t => { const h = trapHandle(t); return { x: t.x, y: t.y, state: tokenState(h).id, hidden: t.hidden, found: h.hidden.found, hp: hp(t), dc: h.trap.disarmDc,
    trigger: box(zones.partRegion(h, "trigger")), effect: box(zones.partRegion(h, "effect")),
    uuids: [zones.partRegion(h, "trigger")?.uuid ?? null, zones.partRegion(h, "effect")?.uuid ?? null],
    flags: Object.keys(t.flags[L] ?? {}), mark: t.flags["dnd5e-combat"]?.attackable === true, disposition: t.disposition }; };
  /** Ctrl+C then Ctrl+V with the mouse there. */
  const paste = async (x, y) => {
    if ( !canvas.tokens.active ) canvas.tokens.activate();
    const before = new Set(canvas.scene.tokens.map(t => t.id));
    canvas.tokens.releaseAll(); trap().object?.control();
    if ( trap().object && !canvas.tokens.copyObjects().includes(trap().object) ) canvas.tokens.clipboard = { objects: [trap().object], cut: false };
    await canvas.tokens.pasteObjects({ x, y });
    const made = await until(() => canvas.scene.tokens.find(t => !before.has(t.id)), 4000);
    if ( made ) await until(() => (made.getFlag(L, "trapPasted") === undefined) && autoRegionOf(made), 6000);
    await wait(1200);
    return made;
  };
`;

export default {
  name: "loot — TRP-195/196: a pasted trap token is a fresh trap with zones of its own",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, pasted");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(PASTE + code, extra);

    s.trap = await gm(`
      await fromUuidSync(args.darts).update({ "system.attributes.ac.override": 12, "system.attributes.hp.max": 20, "system.attributes.hp.value": 20 });
      const { token } = await drop("Actor", args.darts, 450, 450);
      if ( !token ) return null;
      const zone = (name, x) => ({ name, shapes: [{ type: "rectangle", x, y: 400, width: 100, height: 100 }], levels: args.level ? [args.level] : [], flags: { [L]: { trapZone: token.id } } });
      const [a, b] = await scene.createEmbeddedDocuments("Region", [zone("trigger", 600), zone("effect", 700)]);
      const trigger = [a, b].find(r => r.name === "trigger"), effect = [a, b].find(r => r.name === "effect");
      await trapHandle(token).update({ triggerRegion: trigger.uuid, effectRegion: effect.uuid, destructible: true, disarmDc: 23, "hidden.found": true, "source.hidden.found": true });
      await token.actor.update({ "system.attributes.hp.value": 7 });
      await wait(1000);
      return token.id;`);
    if ( !ctx.expect(s.trap, "a trap dropped, with two drawn zones") ) return;

    // 1. Pasted.
    const pasted = await gm(`
      const before = read(trap()), made = await paste(450, 950);
      return { before, after: read(trap()), copy: made && read(made), id: made?.id, regions: scene.regions.size };`);
    ctx.log(`pasted: ${JSON.stringify(pasted)}`);
    const { before, after, copy } = pasted ?? {};
    ctx.expect(before?.state === "spotted" && before.hp === 7 && !before.hidden, "before: the original is spotted and damaged");
    if ( !ctx.expect(copy, "the copy is there") ) return;
    s.copy = pasted.id;
    ctx.expect(copy.state === "hidden" && copy.hidden && !copy.found && copy.hp === 20 && !copy.mark, `the copy is a fresh trap: hidden, never found, whole, no target (${copy.state}, ${copy.hp} HP)`);
    ctx.expect(copy.dc === 23, "with the GM's own disarm DC, not its actor's");
    ctx.expect(copy.trigger?.join() === `${copy.x + 200},${copy.y},100,100` && copy.effect?.join() === `${copy.x + 300},${copy.y},100,100`, `its zones at the same place around it (${JSON.stringify([copy.trigger, copy.effect])})`);
    ctx.expect(!copy.uuids.some(u => before.uuids.includes(u)), "zones of its own, none shared");
    ctx.expect(JSON.stringify(after) === JSON.stringify(before), "the original has not changed");
    const seen = await player(`return { copy: !!canvas.tokens.get(args.copy)?.visible, trap: !!canvas.tokens.get(args.trap)?.visible };`);
    ctx.expect(seen?.trap && !seen.copy, `the player sees the original, not the copy (${JSON.stringify(seen)})`);

    // 2. It goes off by itself.
    const fired = await gm(`
      const seen = [], id = Hooks.on("darsh-loot.trapFired", d => { seen.push(d.triggerer?.id ?? null); });
      const copy = scene.tokens.get(args.copy), walker = scene.tokens.get(args.walker);
      await walker.update({ x: copy.x + 200, y: copy.y + 100 }, { teleport: true }); await wait(400);
      await walker.update({ x: copy.x + 200, y: copy.y }); await until(() => seen.length, 8000); await wait(1500);
      Hooks.off("darsh-loot.trapFired", id);
      await walker.update({ x: 100, y: 1300 }, { teleport: true });
      return { seen, copy: read(copy).state, trap: read(trap()).state };`);
    ctx.expect(fired?.seen.length === 1 && fired.copy === "sprung" && fired.trap === "spotted", `its own trigger sets it off, not the original (${JSON.stringify(fired)})`);

    // 3. Undone.
    const undone = await gm(`
      const sizes = () => ({ tokens: scene.tokens.size, regions: scene.regions.size });
      const was = sizes(), made = await paste(1050, 950), then = sizes(), history = canvas.tokens.history.slice(-3).map(e => e.type + " " + JSON.stringify(e.data).slice(0, 160));
      canvas.tokens.releaseAll(); await canvas.tokens.undoHistory();
      await until(() => scene.regions.size === was.regions, 5000); await wait(500);
      return { was, history, then, now: sizes(), left: !!made && scene.tokens.has(made.id) };`);
    ctx.expect(undone && undone.then.regions === undone.was.regions + 3 && !undone.left && JSON.stringify(undone.now) === JSON.stringify(undone.was), `Ctrl+Z takes the copy and its zones (${JSON.stringify(undone)})`);

    // 4. On another scene.
    const away = await gm(`
      const other = await Scene.create({ name: "DAS Loot — pasted elsewhere (test)", width: 1000, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: { [L]: { test: true } } });
      const told = [], warn = ui.notifications.warn; ui.notifications.warn = function(text, ...rest) { told.push(text); return warn.call(this, text, ...rest); };
      let out;
      try {
        canvas.tokens.releaseAll(); canvas.tokens.clipboard = { objects: [trap().object], cut: false };
        await other.view(); await until(() => (canvas.scene?.id === other.id) && canvas.ready && !canvas.loading, 20000); await wait(800);
        canvas.tokens.activate(); await canvas.tokens.pasteObjects({ x: 450, y: 450 });
        const made = await until(() => other.tokens.contents[0], 4000);
        await until(() => made && (made.getFlag(L, "trapPasted") === undefined) && autoRegionOf(made), 6000); await wait(1000);
        out = made && { ...read(made), regions: other.regions.size };
      } finally {
        ui.notifications.warn = warn;
        await scene.view(); await until(() => (canvas.scene?.id === scene.id) && canvas.ready && !canvas.loading, 20000); await wait(800);
        await other.delete();
      }
      return { out, told };`);
    ctx.log(`elsewhere: ${JSON.stringify(away)}`);
    ctx.expect(away?.out && away.out.state === "hidden" && !away.out.trigger && !away.out.effect && away.out.regions === 1, "on another scene: a fresh trap on its own squares");
    ctx.expect(away?.told.length === 1 && away.told[0].includes("DAS test darts"), `and the GM is told once (${JSON.stringify(away?.told)})`);

    // 5. Out of play.
    const out = await gm(`
      const copy = scene.tokens.get(args.copy);
      await (await import(S + "runtime/traps.mjs")).resetTrap(copy); await wait(600);
      await maskTrapGroup(trapHandle(copy), true); await wait(600);
      await copy.actor.update({ "system.attributes.hp.value": 0 }); await wait(1200);
      const masked = { ...read(copy), out: trapMasked(trapHandle(copy)) };
      await maskTrapGroup(trapHandle(copy), false); await wait(1000);
      return { masked, back: read(copy) };`);
    ctx.log(`out of play: ${JSON.stringify(out)}`);
    ctx.expect(out?.masked.out && out.masked.state === "out" && out.masked.hidden && !out.masked.found, "at 0 HP it stays out of play and unseen");
    ctx.expect(out?.back.state === "destroyed" && out.back.hidden && !out.back.found, `back in play: destroyed, still unseen (${out?.back.state})`);
  }
};
