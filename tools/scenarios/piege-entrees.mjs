/**
 * TRP-199: whichever way a creature enters, it ends on the square it was stepping onto, and the trap it set off strikes it.
 * Foundry records an entry on the very edge of the trigger, astride two squares; `piege-mi-chemin` only enters from the left.
 * Each case is dragged by the GM, then by a real PLAYER; both screens note where the creature is drawn when the trap's card appears.
 *  1. a rectangle entered from the right, from below, by a corner; a circle that covers less than half of the square stepped onto; a Large
 *     creature from the left and from the right, a Tiny one;
 *  2. the square it is put on lies in a second armed trap: that one goes off too, once;
 *  3. a plate that sets off an armed trap placed elsewhere: the creature stops on the plate, the trap goes off once; then two creatures at
 *     once: both stop, one press;
 *  4. a trap spotted by passive Perception at the entry itself: only measured, whether its card
 *     names it to the player (`measure passive`); in every other case the card must not.
 * Restored: the viewed scene, the pause; the test documents are deleted.
 */
import { pageScript } from "../lib/page-script.mjs";

/** The creature is put on its square without animation, and the core draws it there at its next frames: 4 to 34 ms measured, in ms. */
const REDRAW = 100;
const HOME = 500, SECRET = "DAS secret spikes";
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(50); } return null; };
  const scene = game.scenes.get(args.scene), hero = () => scene.tokens.get(args.token), second = () => scene.tokens.get(args.second);
  const go = (t, p) => t.move([{ x: p.x, y: p.y, elevation: 0, level: t._source.level, action: "walk", snapped: true, explicit: true, checkpoint: true }], { method: "dragging" });
  const drawn = () => { const o = hero()?.object; return o ? { x: Math.round(o.position.x), y: Math.round(o.position.y) } : null; };
  /** Each card: whether the creature is written on the expected square by then, and how long after it is drawn there (late; null: not within 1.5 s). */
  const watch = square => { globalThis.dasCards?.off(); const list = [];
    const id = Hooks.on("createChatMessage", m => {
      const { x, y } = square, now = hero()._source, card = { id: m.id, at: drawn(), written: (now.x === x) && (now.y === y), late: null }, start = performance.now();
      const look = () => { const d = drawn(), ms = Math.round(performance.now() - start);
        if ( d && (Math.abs(d.x - x) < 2) && (Math.abs(d.y - y) < 2) ) card.late = ms; else if ( ms < 1500 ) requestAnimationFrame(look); };
      list.push(card); look();
    });
    globalThis.dasCards = { list, off: () => { Hooks.off("createChatMessage", id); delete globalThis.dasCards; } }; return true; };
`;
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };
const BLOCK = { type: "rectangle", x: 1200, y: 200, width: 200, height: 200 };
const at = (x, y) => ({ x, y });
const CASES = [
  { name: "from the right", shape: BLOCK, from: at(1900, 200), to: at(1200, 200), square: at(1300, 200) },
  { name: "from below", shape: BLOCK, from: at(1200, 900), to: at(1200, 200), square: at(1200, 300) },
  { name: "by a corner", shape: BLOCK, from: at(1700, 700), to: at(1200, 200), square: at(1300, 300) },
  { name: "a circle, less than half of the square", shape: { type: "circle", x: 1340, y: 250, radius: 80 }, from: at(600, 200), to: at(1500, 200), square: at(1200, 200) },
  { name: "Large, from the left", size: 2, shape: BLOCK, from: at(500, 200), to: at(1300, 200), square: at(1100, 200) },
  { name: "Large, from the right", size: 2, shape: BLOCK, from: at(1800, 200), to: at(1000, 200), square: at(1300, 200) },
  { name: "Tiny, from the right", size: 0.5, shape: BLOCK, from: at(1900, 200), to: at(1200, 200), square: at(1350, 200) },
  { name: "its square lies in a second trap", shape: BLOCK, beside: { type: "rectangle", x: 1230, y: 200, width: 170, height: 200 }, from: at(600, 200), to: at(1300, 200), square: at(1200, 200), times: 2 },
  { name: "a plate that sets off a trap", plate: BLOCK, from: at(600, 200), to: at(1600, 200), square: at(1200, 200) },
  { name: "passive", passive: true, shape: BLOCK, from: at(600, 200), to: at(1300, 200), square: at(1200, 200) }
];

export default {
  name: "loot — TRP-199: whichever way a creature enters a trap, it stands on the square it stepped onto and is struck",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const s = {}, show = value => JSON.stringify(value);
    const gm = pageScript(ctx, TOOLS, () => s);
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const made = await Scene.create({ name: "DAS Loot — ways in (test)", width: 2400, height: 1200, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      const system = { attributes: { hp: { value: 500, max: 500 }, movement: { walk: 120 } } };
      const walker = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system });
      const other = await Actor.create({ name: "DAS second walker", type: "npc", flags: TEST, system });
      const dart = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
      const tokens = await made.createEmbeddedDocuments("Token", [
        { name: walker.name, actorId: walker.id, actorLink: true, disposition: 1, x: ${HOME}, y: 200 }, { name: other.name, actorId: other.id, x: 200, y: 900 }]);
      return { previous, paused, scene: made.id, hero: walker.id, dart: dart.uuid, token: tokens.find(t => t.actorId === walker.id).id, second: tokens.find(t => t.actorId === other.id).id };`, { DART }));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      globalThis.dasCards?.off(); globalThis.dasFired?.off();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
      if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
      return true;`));
    const VIEW = `for ( const end = Date.now() + 20000; !game.scenes.has(args.scene) && (Date.now() < end); ) await wait(100);
      await game.scenes.get(args.scene).view();
      return !!(await until(() => (canvas.scene?.id === args.scene) && canvas.ready && canvas.tokens.get(args.token), 15000));`;
    if ( !ctx.expect((await gm(VIEW)) && (await player(VIEW)), "both clients show the scene") ) return;

    /** The case's regions made anew, the creatures at their start; each firing is noted. */
    const setUp = c => gm(`
      const c = args.c, flags = { "darsh-loot": { test: true } };
      globalThis.dasFired?.off();
      // Without the module's « Delete the whole trap? », which would refuse the deletion and wait for an answer.
      if ( scene.regions.size ) await scene.deleteEmbeddedDocuments("Region", scene.regions.map(r => r.id), { dloTrapAsk: false });
      if ( scene.regions.size ) throw new Error("the regions of the case before are still there");
      const trap = (shape, more={}) => ({ name: "DAS trap zone", flags, shapes: [shape], behaviors: [{ type: "darsh-loot.trap", name: "DAS trap zone",
        system: { actor: args.dart, rearm: "gm", label: ${JSON.stringify(SECRET)}, hidden: { enabled: true, dc: c.passive ? 1 : 30, passive: c.passive ? 30 : 0 }, ...more } }] });
      if ( c.shape ) await scene.createEmbeddedDocuments("Region", [trap(c.shape), ...(c.beside ? [trap(c.beside)] : [])]);
      if ( c.plate ) {
        const [area] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS effect area", flags, shapes: [{ ...c.plate }] }]);
        const [far] = await scene.createEmbeddedDocuments("Region", [trap({ type: "rectangle", x: 100, y: 1000, width: 100, height: 100 }, { effectRegion: area.uuid })]);
        await scene.createEmbeddedDocuments("Region", [{ name: "DAS plate", flags, shapes: [c.plate], behaviors: [{ type: "darsh-loot.mechanism", name: "DAS plate",
          system: { label: "DAS plate", activation: "enter", mode: "always", actions: [{ type: "trap", target: far.behaviors.contents[0].uuid }] } }] }]);
      }
      const size = c.size ?? 1;
      await scene.updateEmbeddedDocuments("Token", [{ _id: args.token, ...c.from, width: size, height: size }, { _id: args.second, x: 200, y: 900 }], { animate: false, teleport: true });
      await game.actors.get(args.hero).update({ "system.attributes.hp.value": 500 });
      await second().actor.update({ "system.attributes.hp.value": 500 });
      const list = [], presses = [];
      const a = Hooks.on("darsh-loot.trapFired", d => list.push({ trap: d.region?.id ?? null, who: d.triggerer?.id ?? null, targets: d.targets.map(t => t.id), at: drawn() }));
      const b = Hooks.on("darsh-loot.mechanismActuated", d => presses.push(d.looter?.id ?? null));
      globalThis.dasFired = { list, presses, off: () => { Hooks.off("darsh-loot.trapFired", a); Hooks.off("darsh-loot.mechanismActuated", b); delete globalThis.dasFired; } };
      await wait(400); return watch(c.square);`, { c });
    const outcome = () => gm(`
      await until(() => globalThis.dasFired.list.length, 6000); await wait(1800);
      const spot = t => ({ x: t._source.x, y: t._source.y });
      return { fired: globalThis.dasFired.list, presses: globalThis.dasFired.presses, cards: globalThis.dasCards.list, lost: 500 - game.actors.get(args.hero).system.attributes.hp.value,
        lostSecond: 500 - second().actor.system.attributes.hp.value, hero: spot(hero()), second: spot(second()) };`);
    const same = (p, q) => !!p && (Math.abs(p.x - q.x) < 2) && (Math.abs(p.y - q.y) < 2);

    for ( const c of CASES ) for ( const mover of ["GM", "player"] ) {
      const what = `${c.name}, moved by the ${mover}`, times = c.times ?? 1;
      await setUp(c); await player("return watch(args.square);", { square: c.square });
      await (mover === "GM" ? gm : player)(`go(hero(), args.to).catch(err => console.warn(err.message)); return true;`, { to: c.to });
      const r = await outcome();
      const cards = await player("return globalThis.dasCards.list;");
      {
        const read = await player(`return game.messages.contents.slice(-4).map(m => ({ alias: m.speaker.alias, named: document.querySelector('[data-message-id="' + m.id + '"]')?.textContent.includes(${JSON.stringify(SECRET)}) ?? null }));`);
        if ( c.passive ) ctx.log(`measure passive, moved by the ${mover}: ${show(read)}`);
        else ctx.expect(!read.some(m => m.named), `${what}: its card does not name it to the player`);
      }
      ctx.log(`${what}: ${show({ ...r, playerCards: cards })}`);
      ctx.expect((r.fired.length === times) && (new Set(r.fired.map(f => f.trap)).size === times), `${what}: ${times} trap(s) go off, once each (${show(r.fired.map(f => f.trap))})`);
      ctx.expect(r.lost === 5 * times, `${what}: the creature is struck (${r.lost} lost)`);
      ctx.expect(same(r.hero, c.square), `${what}: on the square it stepped onto (${show(r.hero)}, expected ${show(c.square)})`);
      ctx.expect([r.cards, cards].every(list => list.length && list.every(card => card.written && (card.late !== null) && (card.late <= REDRAW))),
        `${what}: written and drawn there on both screens at every card (GM ${show(r.cards.map(card => [card.written, card.late]))} ms after it, player ${show(cards.map(card => [card.written, card.late]))})`);
    }

    // Two creatures reach the plate at once.
    const c = CASES.find(x => x.plate);
    await setUp(c);
    await gm(`await second().update({ x: ${c.from.x}, y: 300 }, { animate: false, teleport: true }); await wait(200);
      go(hero(), { x: ${c.to.x}, y: 200 }).catch(err => console.warn(err.message)); go(second(), { x: ${c.to.x}, y: 300 }).catch(err => console.warn(err.message)); return true;`);
    const r = await outcome();
    ctx.log(`two on the plate: ${show(r)}`);
    ctx.expect((r.fired.length === 1) && (r.presses.length === 1), `two on the plate: one press, one trap (${r.presses.length}, ${r.fired.length})`);
    ctx.expect(same(r.hero, at(1200, 200)) && same(r.second, at(1200, 300)), `two on the plate: both stopped on their squares (${show([r.hero, r.second])})`);
  }
};
