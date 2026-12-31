/**
 * TRP-198 to TRP-200: a creature on its way to a trap, and something happens before it is seen arriving. When it strikes on an undisturbed
 * way is `piege-mi-chemin`. A zone trap that never rearms by itself; a player's character walks ten squares into it, dragged by the PLAYER:
 *  1. two creatures enter, the GM's one nearer: the trap goes off once, both end on their squares, both struck (both are recorded in it);
 *  2. the player moves off again at once: brought back, struck; 3. the GM moves it off: nothing goes off, it stays where the GM put it;
 *  4. the player moves it off to another level: brought back to the square and the level where it entered;
 *  5. the GM is viewing another scene, another level, 6. leaves for another level mid-way: it goes off without waiting, the creature on its
 *     square. Nobody is struck: the creature is not on that screen, so it cannot be targeted (older than TRP-198; `lost` is only logged);
 *  7. the GM's window is hidden, from the start then mid-way: the same. SIMULATED (`document.hidden` answers true, `visibilitychange` is
 *     sent): the bench cannot really hide a window;
 *  8. the player's page is reloaded mid-way (their client disconnects): it goes off all the same.
 * Restored: the viewed scene, the pause; the test documents are deleted.
 */
const EDGE = 1200, START = 200, Y = 200;
/** Its centre a quarter of a square before the edge: seen there from then on (as in `piege-mi-chemin`). */
const NEAR = EDGE - 75;

const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(50); } return null; };
  const scene = game.scenes.get(args.scene), hero = () => scene.tokens.get(args.token), second = () => scene.tokens.get(args.second);
  const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
  /** Where this screen draws the creature when the trap's card appears. */
  const watch = () => { globalThis.dasCards?.off(); const list = [];
    const id = Hooks.on("createChatMessage", () => list.push(hero()?.object?.position.x ?? null));
    globalThis.dasCards = { list, off: () => { Hooks.off("createChatMessage", id); delete globalThis.dasCards; } }; return true; };
  const place = t => ({ x: t._source.x, y: t._source.y, level: t._source.level });
  const go = (t, x, more={}) => t.move([{ x, y: t._source.y, elevation: t._source.elevation, level: t._source.level, action: "walk", snapped: true, explicit: true, checkpoint: true, ...more }], { method: "dragging" });
`;
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

export default {
  name: "loot — TRP-198 to TRP-200: a creature disturbed on its way to a trap",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const s = {}, show = value => JSON.stringify(value), pause = ms => new Promise(r => setTimeout(r, ms));
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const data = { width: 2000, height: 800, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false,
        environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST };
      const made = await Scene.create({ ...data, name: "DAS Loot — disturbed on the way (test)" }), away = await Scene.create({ ...data, name: "DAS Loot — elsewhere (test)" });
      const ground = made.levels.contents[0];
      await ground.update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await made.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      const system = { attributes: { hp: { value: 500, max: 500 }, movement: { walk: 120 } } };
      const walker = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system });
      const other = await Actor.create({ name: "DAS second walker", type: "npc", flags: TEST, system });
      const dart = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
      const tokens = await made.createEmbeddedDocuments("Token", [
        { name: walker.name, actorId: walker.id, actorLink: true, disposition: 1, x: ${START}, y: ${Y}, level: ground.id },
        { name: other.name, actorId: other.id, x: 200, y: 500, level: ground.id }]);
      const [region] = await made.createEmbeddedDocuments("Region", [{ name: "DAS trap zone", flags: TEST, levels: [ground.id], shapes: [{ type: "rectangle", x: ${EDGE}, y: 100, width: 200, height: 300 }],
        behaviors: [{ type: "darsh-loot.trap", name: "DAS trap zone", system: { actor: dart.uuid, rearm: "gm", hidden: { enabled: true, dc: 30, passive: 0 } } }] }]);
      return { previous, paused, scene: made.id, away: away.id, ground: ground.id, upper: upper.id, hero: walker.id, token: tokens.find(t => t.actorId === walker.id).id,
        second: tokens.find(t => t.actorId === other.id).id, trap: region.behaviors.contents[0].uuid };`, { DART }));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      delete document.hidden; globalThis.dasFired?.off();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete(); await game.scenes.get(args.away)?.delete();
      await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
      if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
      return true;`));
    const VIEW = `for ( const end = Date.now() + 20000; !game.scenes.has(args.scene) && (Date.now() < end); ) await wait(100);
      const viewed = game.scenes.get(args.scene); await viewed.view({ level: args.ground });
      return !!(await until(() => (canvas.scene?.id === args.scene) && canvas.ready && canvas.tokens.get(args.token), 15000));`;
    if ( !ctx.expect((await gm(VIEW)) && (await player(VIEW)), "both clients show the scene, on the ground") ) return;

    /** Back to the start, the trap armed; from now on the GM's client notes each firing, and where the creature is drawn there. */
    const reset = () => gm(`
      delete document.hidden; globalThis.dasFired?.off();
      const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      await scene.view({ level: args.ground });
      await until(() => (canvas.scene?.id === args.scene) && canvas.ready && hero().object, 15000);
      const home = { elevation: 0, level: args.ground };
      await scene.updateEmbeddedDocuments("Token", [{ _id: args.token, x: ${START}, y: ${Y}, ...home }, { _id: args.second, x: 200, y: 500, ...home }], { animate: false, teleport: true });
      await resetTrap(fromUuidSync(args.trap));
      await game.actors.get(args.hero).update({ "system.attributes.hp.value": 500 });
      await second().actor.update({ "system.attributes.hp.value": 500 });
      const list = [], entered = [];
      const a = Hooks.on("darsh-loot.trapFired", d => list.push({ t: Date.now(), who: d.triggerer?.id ?? null, drawn: hero().object?.position.x ?? null }));
      const b = Hooks.on("moveToken", d => entered.push({ id: d.id, t: Date.now(), x: d._source.x }));
      const back = { low: null }, live = () => { if ( !globalThis.dasFired ) return; const x = hero()?.object?.position.x;
        if ( list.length && (x !== undefined) ) back.low = Math.min(back.low ?? x, x); requestAnimationFrame(live); };
      requestAnimationFrame(live);
      globalThis.dasFired = { list, entered, back, off: () => { Hooks.off("darsh-loot.trapFired", a); Hooks.off("moveToken", b); delete globalThis.dasFired; } };
      await wait(400); return true;`);
    /** Three seconds after it went off (or did not in 5): what is left. */
    const outcome = () => gm(`
      await until(() => globalThis.dasFired.list.length, 5000); await wait(2500);
      const { list, entered } = globalThis.dasFired, first = entered.find(e => e.id === args.token);
      return { fired: list.length, who: list[0]?.who ?? null, drawn: list[0]?.drawn ?? null, after: list[0] ? list[0].t - first.t : null, low: globalThis.dasFired.back.low, lost: 500 - hp(), lostSecond: 500 - second().actor.system.attributes.hp.value, hero: place(hero()), second: place(second()),
        armed: fromUuidSync(args.trap).system.armed };`);
    const start = () => player(`go(hero(), ${EDGE}).catch(err => console.warn(err.message)); await wait(500); return place(hero());`);
    const onSquare = p => (p.y === Y) && (p.x === EDGE) && (p.level === s.ground);
    const struck = (r, what) => {
      ctx.log(`${what}: ${show(r)}`);
      ctx.expect((r.fired === 1) && (r.lost === 5), `${what}: the trap went off once and struck (${r.fired} time(s), ${r.lost} lost)`);
      ctx.expect(onSquare(r.hero), `${what}: the creature is on the square where it entered (${show(r.hero)})`);
    };
    const seen = (r, what) => ctx.expect((r.drawn >= NEAR) && (r.low >= NEAR), `${what}: not before it is seen there, and not seen leaving afterwards (drawn at ${Math.round(r.drawn)}, then never before ${Math.round(r.low)})`);
    const atOnce = (r, what) => ctx.expect((r.after !== null) && (r.after < 1500), `${what}: without waiting for the drawing (${r.after} ms after the entry, 1.8 s of walk)`);

    // 1. Two creatures.
    await reset();
    await gm(`await second().update({ x: 700, y: 300 }, { animate: false, teleport: true }); await wait(200); return true;`);
    await start();
    await gm(`go(second(), ${EDGE}).catch(err => console.warn(err.message)); return true;`);
    let r = await outcome();
    ctx.log(`two creatures: ${show(r)}`);
    ctx.expect((r.fired === 1) && (r.who === s.second), `two creatures: it goes off once, for the first to arrive (${r.fired}, ${r.who === s.second})`);
    ctx.expect(onSquare(r.hero) && (r.second.x === EDGE) && (r.second.y === 300), `two creatures: both on their squares (${show([r.hero, r.second])})`);
    ctx.expect((r.lost === 5) && (r.lostSecond === 5), `two creatures: each struck once (${r.lost}, ${r.lostSecond})`);

    // 2. The player moves off again at once.
    await reset(); await player("return watch();"); await start();
    const left = await player(`go(hero(), 300).catch(err => console.warn(err.message)); return await until(() => hero()._source.x === 300, 1000);`);
    r = await outcome();
    ctx.expect(left, "the player moves off again: their client did write the second move");
    struck(r, "the player moves off again"); seen(r, "the player moves off again");
    const there = await player(`return { ...place(hero()), drawn: hero().object.position.x, card: globalThis.dasCards.list.at(-1) ?? null, off: globalThis.dasCards.off() };`);
    ctx.expect(onSquare(there) && (Math.abs(there.drawn - EDGE) < 1), `the player moves off again: seen back on the square on the player's screen (${show(there)})`);
    ctx.expect(there.card >= NEAR, `the player moves off again: on the player's screen too, drawn there when the card appears (${there.card})`);

    // 3. The GM moves it off.
    await reset(); await start();
    await gm(`go(hero(), 300).catch(err => console.warn(err.message)); return true;`);
    r = await outcome();
    ctx.log(`the GM moves it off: ${show(r)}`);
    ctx.expect((r.fired === 0) && r.armed && (r.lost === 0), `the GM moves it off: nothing goes off, the trap stays armed (${show(r)})`);
    ctx.expect(r.hero.x === 300, `the GM moves it off: it stays where the GM put it (${r.hero.x})`);

    // 4. The player moves it off to another level.
    await reset(); await start();
    await player(`go(hero(), 500, { level: args.upper, elevation: 20, action: "displace" }).catch(err => console.warn(err.message)); return await until(() => hero()._source.level === args.upper, 1000);`)
      .then(up => ctx.expect(up, "to another level: the player's client did write it"));
    struck(await outcome(), "to another level");

    // 5 to 7. The GM's screen does not draw the creature.
    await reset();
    await gm(`await game.scenes.get(args.away).view(); await until(() => (canvas.scene?.id === args.away) && canvas.ready, 10000); return true;`);
    await start(); r = await outcome(); ctx.log(`the GM on another scene: ${show(r)}`);
    ctx.expect((r.fired === 1) && onSquare(r.hero), `the GM on another scene: it goes off once, the creature on its square (${show(r)})`);
    atOnce(r, "the GM on another scene");
    const UP = `await scene.view({ level: args.upper }); return true;`;
    const fired = (r, what) => { ctx.log(`${what}: ${show(r)}`); ctx.expect((r.fired === 1) && onSquare(r.hero), `${what}: it goes off once, the creature on its square`); };
    await reset(); await gm(UP); await start(); r = await outcome(); fired(r, "the GM on another level"); atOnce(r, "the GM on another level");
    await reset(); await start(); await gm(UP); fired(await outcome(), "the GM goes to another level mid-way");
    const HIDE = `Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); return true;`;
    await reset(); await gm(HIDE); await start();
    r = await outcome(); struck(r, "the GM's window hidden (simulated)"); atOnce(r, "the GM's window hidden (simulated)");
    await reset(); await start(); await gm(HIDE);
    struck(await outcome(), "the GM's window hidden mid-way (simulated)");

    // 8. The player's client disconnects mid-way.
    await reset();
    await player(`window.dasBefore = true; go(hero(), ${EDGE}).catch(() => {}); setTimeout(() => location.reload(), 250); return true;`);
    r = await outcome(); struck(r, "the player disconnects mid-way"); seen(r, "the player disconnects mid-way");
    let back = null;
    for ( const stop = Date.now() + 60000; !back && (Date.now() < stop); await pause(1000) )
      back = await ctx.asPlayer(`return !window.dasBefore && !!globalThis.game?.ready && !!canvas?.ready;`).catch(() => null);
    ctx.expect(back, "the player's page is back");
  }
};
