/**
 * TRP-216 to TRP-223: a grouped trap's token takes its zones along, a zone moved goes alone. At the GM, and on the real client of « claude player »:
 *  1. the effect area moved, by an update and dragged with the mouse, raised, sent to another level: the token and the trigger stay;
 *  2. the token dragged with the mouse (once unlocked, TRP-160), then turned on the spot: both zones follow, the one moved alone keeps its new place around the token;
 *     sent to another level: both follow, one the GM had put on a third level included (TRP-220); Ctrl+Z on the tokens brings all three back;
 *  3. Ctrl+Z on the tokens, twice: token and zones back; Ctrl+Z on the regions: that zone alone back;
 *  4. gone off, the picture that goes on in the zone follows the zone moved alone, the one on the trap stays, on both sides;
 *  5. the trigger moved alone: its former square does nothing, its new one sets the trap off; the player's client has it at the same place;
 *  6. pasted, the copy keeps the place of the zone moved; ungrouped, the token moves alone; grouped again, from there;
 *  7. a zone two traps share follows the token moved, the other token stays, the GM is told; moved by hand, nothing and no message;
 *  8. a trapped chest takes its effect area along, the area moved leaves the chest.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const ON = "icons/svg/fire.svg", ZONE = "icons/environment/traps/spiked-wall.webp";

const MOVES = `
  const R = name => scene.regions.find(r => r.name === name);
  const box = r => { const s = r._source.shapes[0], b = r.bounds; return [b.x, b.y, b.width, b.height].map(Math.round).join(); };
  const at = () => { const t = trap()._source; return { token: [t.x, t.y].join(), trigger: box(R("das trigger")), effect: box(R("das effect")) }; };
  const shift = async (r, dx, dy) => { await r.update({ shapes: r._source.shapes.map(s => ({ ...s, x: s.x + dx, y: s.y + dy })) }); await wait(1000); };
  /** A drag of the left button on the canvas, as the GM's hand makes it. */
  const drag = async (a, b) => {
    const view = canvas.app.view, from = canvas.clientCoordinatesFromCanvas(a), to = canvas.clientCoordinatesFromCanvas(b);
    const fire = (type, p, buttons) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
    fire("pointermove", from, 0); await wait(100);
    fire("pointerdown", from, 1); await wait(150);
    for ( let i = 1; i <= 8; i++ ) { fire("pointermove", { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }, 1); await wait(50); }
    fire("pointerup", to, 0); await wait(100);
  };
  const notices = async run => {
    const told = [], info = ui.notifications.info;
    ui.notifications.info = function(text, ...rest) { told.push(String(text)); return info.call(this, text, ...rest); };
    try { await run(); } finally { ui.notifications.info = info; }
    return told;
  };
`;
const LOOPS = `const lp = await import("/modules/darsh-loot/scripts/runtime/trap-loops.mjs");
  const pictures = () => Object.fromEntries(lp.trapLoopsRunning().filter(p => p.visual).map(p => [p.src, [p.x, p.y].map(Math.round).join()]));`;

export default {
  name: "loot — TRP-216 to 223: a trap's token takes its zones along, a zone moved goes alone",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, a zone alone");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(MOVES + code, extra), show = v => JSON.stringify(v);
    const player = (code, extra) => set.player(MOVES + code, extra);
    const same = (now, want, what) => ctx.expect(!!now && Object.entries(want).every(([k, v]) => now[k] === v), `${what} (${show(now)})`);

    s.trap = await gm(`
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const { token } = await drop("Actor", args.darts, 450, 450);
      if ( !token ) return null;
      const zone = (name, x) => ({ name, shapes: [{ type: "rectangle", x, y: 400, width: 100, height: 200 }], levels: args.level ? [args.level] : [], flags: { [L]: { trapZone: token.id } } });
      await scene.createEmbeddedDocuments("Region", [zone("das trigger", 600), zone("das effect", 800)]);
      const loop = src => ({ mode: "pick", src, loop: true });
      await trapHandle(token).update({ triggerRegion: R("das trigger").uuid, effectRegion: R("das effect").uuid, effectOn: "cells", animation: loop(args.zoneImg), onTrap: { animation: loop(args.onImg) } });
      await wait(800);
      return token.id;`, { zoneImg: ZONE, onImg: ON });
    if ( !ctx.expect(s.trap, "a trap dropped, with two zones") ) return;

    // 1. The effect area alone.
    const alone = await gm(`
      const start = at(); await shift(R("das effect"), 100, 0); const moved = at();
      await canvas.animatePan({ x: 900, y: 600, scale: 0.6, duration: 0 }); canvas.regions.activate({ tool: "select" }); R("das effect").object.control({ releaseOthers: true }); await wait(400);
      await drag({ x: 950, y: 500 }, { x: 1050, y: 500 }); await wait(1300); const dragged = at();
      canvas.regions.releaseAll(); canvas.tokens.activate();
      return { start, moved, dragged };`);
    ctx.log(`alone: ${show(alone)}`);
    same(alone?.start, { token: "400,400", trigger: "600,400,100,200", effect: "800,400,100,200" }, "before");
    same(alone?.moved, { token: "400,400", trigger: "600,400,100,200", effect: "900,400,100,200" }, "the effect area moved: alone");
    same(alone?.dragged, { token: "400,400", trigger: "600,400,100,200", effect: "1000,400,100,200" }, "dragged with the mouse: alone");
    const high = await gm(`
      const r = R("das effect"), read = () => ({ zone: [r._source.elevation?.bottom, r._source.elevation?.top, [...(r._source.levels ?? [])].join()], token: [trap()._source.elevation ?? 0, trap()._source.level],
        trigger: [...(R("das trigger")._source.levels ?? [])].join() });
      await r.update({ elevation: { bottom: 0, top: 10 } }, { dloNoFollow: true }); await wait(300); const before = read();
      await r.update({ elevation: { bottom: 10, top: 20 } }); await wait(900); const raised = read();
      const [below] = await scene.createEmbeddedDocuments("Level", [{ name: "das below", elevation: { bottom: -20, top: 0 } }]); await wait(500);
      await r.update({ levels: [below.id] }); await wait(900); const sent = read();
      await r.update({ levels: args.level ? [args.level] : [], elevation: { bottom: null, top: null } }, { dloNoFollow: true }); await wait(500);
      return { before, raised, sent, below: below.id };`);
    ctx.log(`height: ${show(high)}`);
    ctx.expect(high?.raised.zone[0] === 10 && show(high.raised.token) === show(high.before.token), "raised: alone");
    ctx.expect(high?.sent.zone[2] === high?.below && show(high.sent.token) === show(high.before.token) && high.sent.trigger === high.before.trigger, "sent to another level: alone");

    // 2. The token leads. Another level first: the trigger is on the token's, the effect area on a third one.
    const floors = `const floors = () => ({ token: trap()._source.level, trigger: [...R("das trigger")._source.levels].join(), effect: [...R("das effect")._source.levels].join(), at: show(at()) });
      const show = v => JSON.stringify(v);`;
    const sent = await gm(`${floors}
      const [third] = await scene.createEmbeddedDocuments("Level", [{ name: "das third", elevation: { bottom: 40, top: 60 } }]); await wait(400);
      await R("das effect").update({ levels: [third.id] }); await wait(900); const apart = floors();
      await trap().update({ level: args.below }); await wait(1500); const down = floors();
      canvas.tokens.activate(); canvas.tokens.releaseAll(); await canvas.tokens.undoHistory(); await wait(1500);
      return { third: third.id, apart, down, back: floors() };`, { below: high?.below });
    ctx.log(`levels: ${show(sent)}`);
    ctx.expect(sent?.apart.effect === sent?.third && sent.apart.token === sent.apart.trigger && sent.apart.token !== high?.below, "before: the effect area on a level of its own");
    ctx.expect(sent && [sent.down.token, sent.down.trigger, sent.down.effect].every(l => l === high?.below) && sent.down.at === sent.apart.at, "the token sent to another level: both zones with it, at the same place");
    ctx.expect(sent && [sent.back.token, sent.back.trigger, sent.back.effect].every(l => l === sent.apart.token) && sent.back.at === sent.apart.at, "Ctrl+Z: all three back on the token's level");

    // The mouse, then a turn. A trap dropped is locked (TRP-160): no drag until the GM unlocks it. Token's centre after the move: 450, 550.
    const led = await gm(`await canvas.animatePan({ x: 900, y: 600, scale: 0.6, duration: 0 }); canvas.tokens.activate({ tool: "select" }); trap().object.control({ releaseOthers: true }); await wait(400);
      const byHand = async () => { await drag({ x: 450, y: 450 }, { x: 450, y: 550 }); await wait(1800); return at(); };
      const held = await byHand(); await trap().update({ locked: false }); await wait(300); const moved = await byHand(); canvas.tokens.releaseAll(); await trap().update({ rotation: 90 }); await wait(1200); return { held, moved, turned: at() };`);
    ctx.log(`led: ${show(led)}`);
    same(led?.held, { token: "400,400", trigger: "600,400,100,200", effect: "1000,400,100,200" }, "locked, the token dragged with the mouse: nothing moves");
    same(led?.moved, { token: "400,500", trigger: "600,500,100,200", effect: "1000,500,100,200" }, "unlocked, the token dragged with the mouse: both follow, the offset kept");
    same(led?.turned, { token: "400,500", trigger: "300,700,200,100", effect: "300,1100,200,100" }, "the token turned: both turn around it, from where they are");

    // 3. Ctrl+Z.
    const undone = await gm(`canvas.tokens.activate(); canvas.tokens.releaseAll();
      await canvas.tokens.undoHistory(); await wait(1300); const turn = at(); await canvas.tokens.undoHistory(); await wait(1500); const move = at();
      await trap().object?.movementAnimationPromise; return { turn, move, rotation: trap()._source.rotation };`);
    ctx.log(`undone: ${show(undone)}`);
    same(undone?.turn, { token: "400,500", trigger: "600,500,100,200", effect: "1000,500,100,200" }, "Ctrl+Z: the turn undone, zones included");
    same(undone?.move, { token: "400,400", trigger: "600,400,100,200", effect: "1000,400,100,200" }, "Ctrl+Z again: the move undone, zones included");
    const zoneBack = await gm(`await shift(R("das effect"), 0, 300); const moved = at(); canvas.regions.activate(); canvas.regions.releaseAll(); await canvas.regions.undoHistory(); await wait(1200); canvas.tokens.activate(); return { moved, back: at() };`);
    same(zoneBack?.moved, { token: "400,400", effect: "1000,700,100,200" }, "the effect area moved again: alone");
    same(zoneBack?.back, { token: "400,400", trigger: "600,400,100,200", effect: "1000,400,100,200" }, "Ctrl+Z on the regions: that zone alone is back");

    // 4. What goes on in the zone goes with the zone.
    const sides = async code => ({ GM: await gm(LOOPS + code), player: await player(LOOPS + code) });
    await gm(`const st = await import(S + "runtime/trap-token-state.mjs"); await st.setTrapState(st.tokenTrap(trap()), "sprung"); await wait(1500); return true;`);
    const before = await sides(`for ( let i = 0; i < 40 && Object.keys(pictures()).length < 2; i++ ) await wait(100); return pictures();`);
    await gm(`await shift(R("das effect"), -100, 100); return true;`);
    const after = await sides(`for ( let i = 0; i < 40 && pictures()[args.zoneImg] === args.was; i++ ) await wait(100); return pictures();`.replace("args.zoneImg", show(ZONE)).replace("args.was", show("1050,500")));
    ctx.log(`pictures: ${show({ before, after })}`);
    for ( const who of ["GM", "player"] ) {
      ctx.expect(before[who]?.[ZONE] === "1050,500" && before[who][ON] === "450,450", `${who}: gone off, a picture in the zone and one on the trap`);
      ctx.expect(after[who]?.[ZONE] === "950,600" && after[who][ON] === "450,450", `${who}: the zone moved alone: its picture with it, the trap's stays`);
    }

    // 5. The trigger alone; the trap goes off where its zone is now.
    const fired = await gm(`
      const st = await import(S + "runtime/trap-token-state.mjs"); await st.setTrapState(st.tokenTrap(trap()), "hidden"); await wait(500);
      await shift(R("das trigger"), 0, 500);
      const seen = [], id = Hooks.on("darsh-loot.trapFired", d => { seen.push(d.triggerer?.id ?? null); }), walker = scene.tokens.get(args.walker);
      await walker.update({ x: 600, y: 200 }, { teleport: true }); await wait(400); await walker.update({ x: 600, y: 400 }); await wait(1500); const former = seen.length;
      await walker.update({ x: 500, y: 900 }, { teleport: true }); await wait(400); await walker.update({ x: 600, y: 900 }); await until(() => seen.length > former, 5000); await wait(800);
      Hooks.off("darsh-loot.trapFired", id); await walker.update({ x: 100, y: 1300 }, { teleport: true });
      return { former, now: seen.length, at: at() };`);
    ctx.log(`fired: ${show(fired)}`);
    same(fired?.at, { token: "400,400", trigger: "600,900,100,200", effect: "900,500,100,200" }, "the trigger moved: alone");
    ctx.expect(fired?.former === 0 && fired.now === 1, "its former square does nothing, its new one sets the trap off");
    const there = await player(`return { ...at(), own: R("das trigger").isOwner, move: R("das trigger").canUserModify(game.user, "update", { _id: R("das trigger").id }) };`);
    same(there, { ...fired?.at, own: false, move: false }, "the player's client has them at the same places, and may not move them");

    // 6. Copied; ungrouped; grouped again.
    const pasted = await gm(`
      const had = new Set(scene.tokens.map(t => t.id)); canvas.tokens.activate(); canvas.tokens.releaseAll(); canvas.tokens.clipboard = { objects: [trap().object], cut: false };
      await canvas.tokens.pasteObjects({ x: 1450, y: 150 });
      const made = await until(() => scene.tokens.find(t => !had.has(t.id)), 4000); await until(() => (made.getFlag(L, "trapPasted") === undefined) && autoRegionOf(made), 6000); await wait(800);
      const own = made.getFlag(L, "trap"), rel = uuid => { const b = fromUuidSync(uuid).bounds; return [b.x - made._source.x, b.y - made._source.y].map(Math.round).join(); };
      const out = { trigger: rel(own.triggerRegion), effect: rel(own.effectRegion) };
      await scene.deleteEmbeddedDocuments("Region", [own.triggerRegion, own.effectRegion].map(u => u.split(".").at(-1)), { dloTrapDelete: true, isUndo: true }); await made.delete({ dloTrapDelete: true }); await wait(500);
      return out;`);
    same(pasted, { trigger: "200,500", effect: "500,100" }, "pasted: its zones at the places the original's have now");
    const free = await gm(`
      await trapHandle(trap()).update({ linked: false }); await wait(300); await trap().update({ x: 300, y: 400 }); await wait(1200); const out = at();
      await shift(R("das effect"), 100, 0); const zone = at();
      await trapHandle(trap()).update({ linked: true }); await wait(300); await trap().update({ x: 300, y: 300 }); await wait(1200); return { out, zone, again: at() };`);
    ctx.log(`free: ${show(free)}`);
    same(free?.out, { token: "300,400", trigger: "600,900,100,200", effect: "900,500,100,200" }, "ungrouped: the token moves alone");
    same(free?.zone, { token: "300,400", trigger: "600,900,100,200", effect: "1000,500,100,200" }, "ungrouped: the zone moves alone");
    same(free?.again, { token: "300,300", trigger: "600,800,100,200", effect: "1000,400,100,200" }, "grouped again: they follow, from where they are");

    // 7. Shared with another trap.
    const shared = await gm(`
      const { token: other } = await drop("Actor", args.darts, 1450, 1150); await other.update({ name: "DAS other trap" });
      await trapHandle(other).update({ effectRegion: R("das effect").uuid, effectOn: "cells" }); await wait(500);
      const byToken = await notices(async () => { await trap().update({ x: 300, y: 400 }); await wait(1300); }), led = { ...at(), other: [other._source.x, other._source.y].join() };
      const byHand = await notices(() => shift(R("das effect"), 0, 100)), hand = { ...at(), other: [other._source.x, other._source.y].join() };
      const want = game.i18n.format("DLO.TrapFollow.SharedZone", { names: "DAS other trap" }); await other.delete({ dloTrapDelete: true }); await wait(500);
      return { byToken, led, byHand, hand, want };`);
    ctx.log(`shared: ${show(shared)}`);
    same(shared?.led, { token: "300,400", effect: "1000,500,100,200", other: "1400,1100" }, "a shared zone follows the token moved, the other trap's token stays");
    ctx.expect(shared?.byToken.filter(t => t === shared.want).length === 1, `the GM is told once (${show(shared?.byToken)})`);
    same(shared?.hand, { token: "300,400", effect: "1000,600,100,200", other: "1400,1100" }, "a shared zone moved by hand: alone");
    ctx.expect(shared && !shared.byHand.some(t => t.includes("DAS other trap")), "and no message");

    // 8. A trapped chest.
    const chest = await gm(`
      const levels = args.level ? [args.level] : [], [tile] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/chest.svg" }, x: 1550, y: 550, width: 100, height: 100, levels }]);
      await scene.createEmbeddedDocuments("Region", [{ name: "das gas", levels, shapes: [{ type: "rectangle", x: 1700, y: 500, width: 200, height: 200 }] }]);
      await scene.createEmbeddedDocuments("Region", [{ name: "das chest", levels, shapes: [{ type: "rectangle", x: 1500, y: 500, width: 100, height: 100 }], flags: { [L]: { tile: tile.id } },
        behaviors: [{ type: "darsh-loot.container", name: "DAS chest", system: { label: "DAS chest", trap: { enabled: true, effectRegion: R("das gas").uuid } } }] }]); await wait(1000);
      const now = () => ({ chest: box(R("das chest")), gas: box(R("das gas")), tile: [tile._source.x, tile._source.y].join() });
      const start = now(); await shift(R("das gas"), 0, 200); const gas = now(); await tile.update({ x: 1550, y: 650 }); await wait(1200); const image = now(); await shift(R("das chest"), 100, 0); return { start, gas, image, region: now() };`);
    ctx.log(`chest: ${show(chest)}`);
    same(chest?.start, { chest: "1500,500,100,100", gas: "1700,500,200,200", tile: "1550,550" }, "a trapped chest");
    same(chest?.gas, { chest: "1500,500,100,100", gas: "1700,700,200,200", tile: "1550,550" }, "its effect area moved: the chest stays");
    same(chest?.image, { chest: "1500,600,100,100", gas: "1700,800,200,200", tile: "1550,650" }, "the chest moved by its image: its area follows, once");
    same(chest?.region, { chest: "1600,600,100,100", gas: "1800,800,200,200", tile: "1650,650" }, "the chest moved by its zone: its image and its area follow, once");
  }
};
