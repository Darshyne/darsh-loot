/**
 * TRP-198, TRP-199: a trap set off by a walk must strike when the creature is SEEN on its trigger, not while it is still drawn on its way.
 * Owner's observation (2026-12-31): « the trap goes off almost halfway along the path, hits, and the target finishes its move afterwards ».
 *
 * Failed on 0.29.1: Foundry sends its « entered » event when the move is WRITTEN, before it is drawn, and nothing waited for the
 * drawing (now runtime/arrival.mjs). What happens when the way is disturbed: `piege-arrivee`. Each case logs a measurement (`measure …`): for every moment (trap fired, chat card, hit points lost), the time since the
 * move started and where the creature stood, as drawn and as written, in squares before the trigger's edge (negative: past it).
 *
 * Every case is played by the GM and by a real PLAYER client, and both screens are measured:
 *  1. drags (`TokenDocument#move`, `method: "dragging"`, what the core's own drop calls): long into the zone, long across it, short, with a
 *     waypoint placed on the way;
 *  2. the engine's walk (a click to move): into the zone and across it;
 *  3. the long drag and the click in a running combat;
 *  4. the other carriers: a trap token on its squares, a hazard (which strikes on entry but does not stop the creature);
 *     a trap token striking with its attack's own area, a mechanism's plate that opens a door;
 *  5. a zone whose trap asks for a saving throw: the card is judged; when the save is asked or rolled is only measured (`others`).
 * Held: on both screens, no card and no damage while the creature is drawn more than a quarter of a square before the edge.
 * Restored: the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const SIZE = 100, EDGE = 1200, FAR = 200;
/** How far before the edge the creature may still be drawn when it is struck, in squares. */
const TOLERANCE = 0.25;

const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(50); } return null; };
  const scene = game.scenes.get(args.scene);
  const hero = () => scene.tokens.get(args.token);
  const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
  /** Where the creature's centre is, in squares before the trigger's edge: drawn on this screen, and written in the document. */
  const spot = () => { const t = hero(), ahead = x => Math.round((${EDGE} - x - ${SIZE / 2}) / ${SIZE / 100}) / 100;
    return { t: Date.now(), drawn: ahead(t.object.position.x), written: ahead(t._source.x) }; };
  /** Record this screen until \`stop\`: the drawn path, and each moment that matters. The two browsers share the machine's clock. */
  const record = () => {
    globalThis.dasTrace?.stop();
    const seen = [], path = [spot()], hooks = [];
    const on = (name, label) => hooks.push([name, Hooks.on(name, (...a) => { const k = label(...a); if ( k ) seen.push({ k, ...spot() }); })]);
    on("moveToken", d => (d.id === args.token) && "move");
    on("stopToken", d => (d.id === args.token) && "stop");
    on("darsh-loot.trapFired", () => "fired");
    on("createChatMessage", m => "card:" + m.type);
    on("updateActor", (a, c) => (a.id === args.hero) && foundry.utils.hasProperty(c, "system.attributes.hp") && "damage");
    on("updateWall", (w, c) => ("ds" in c) && "door");
    on("renderApplicationV2", a => "window:" + a.constructor.name);
    let frames = 0, live = true;
    const tick = () => { if ( !live ) return; frames++; const s = spot(), last = path.at(-1); if ( s.drawn !== last.drawn ) path.push(s); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const start = Date.now();
    globalThis.dasTrace = { path, seen, stop: () => { live = false; for ( const [n, id] of hooks ) Hooks.off(n, id); delete globalThis.dasTrace;
      return { seen, frames, seconds: (Date.now() - start) / 1000, background: document.hidden, from: path[0], last: path.at(-1), hp: hp() }; } };
    return true;
  };
  /** Walk, then wait for the creature to be drawn still and for the trap to have struck. */
  const walk = async (points, click) => {
    const before = hp(), start = Date.now();
    let moved;
    if ( click ) {
      const { moveTo } = await import("/modules/dnd5e-combat/scripts/runtime/engine/actions.mjs");
      const p = points.at(-1);
      moved = moveTo(hero(), { x: p.x + 50, y: p.y + 50 });
    } else {
      moved = hero().move(points.map(p => ({ ...p, elevation: 0, level: hero()._source.level, action: "walk", snapped: true, explicit: true, checkpoint: true })), { method: "dragging" });
    }
    await Promise.race([moved.catch(err => console.warn(err.message)), wait(6000)]);
    await until(() => ((hp() < before) || globalThis.dasTrace.seen.some(e => e.k === "door")) && (Date.now() - globalThis.dasTrace.path.at(-1).t > 700) && (Date.now() - start > 1200), 6000);
    return start;
  };`;

/** One activity: 5 damage, no roll to make, no save. */
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

const SAVE = { name: "Gas", type: "feat", system: { activities: { dasGas0000000000: { _id: "dasGas0000000000", type: "save",
  save: { ability: ["con"], dc: { calculation: "", formula: "30" } }, damage: { onSave: "none", parts: [{ custom: { enabled: true, formula: "5" }, types: ["poison"] }] } } } } };

/** The same damage in a line from the trap token: the trap's effect is this area (TRP-157). */
const BOLT = { name: "Bolt", type: "feat", system: { activities: { dasBolt000000000: { _id: "dasBolt000000000", type: "damage",
  range: { units: "self", override: true }, target: { template: { count: "1", units: "ft", type: "line", size: "60", width: "5" }, affects: {}, override: true, prompt: false },
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["lightning"] }] } } } } };

/** Rows of the scene: the zone trap, the trap token, the hazard, the zone trap with a save, the trap token with its own area, the plate. */
const ROW = { zone: 200, token: 600, hazard: 1000, save: 1400, own: 1800, plate: 2200 };
const INSIDE = EDGE + SIZE, BEYOND = EDGE + (4 * SIZE);
const CASES = [
  { name: "drag, long, ends inside", to: [INSIDE] },
  { name: "drag, long, crosses", to: [BEYOND] },
  { name: "drag, short (2 squares)", from: EDGE - (2 * SIZE), to: [EDGE] },
  { name: "drag, a waypoint on the way", to: [700, INSIDE] },
  { name: "click, ends inside", to: [INSIDE], click: true },
  { name: "click, crosses", to: [BEYOND], click: true },
  { name: "drag, long, in combat", to: [INSIDE], combat: true },
  { name: "click, in combat", to: [INSIDE], click: true, combat: true },
  { name: "trap token, long drag", to: [EDGE], row: "token" },
  { name: "hazard, long drag across", to: [BEYOND], row: "hazard" },
  { name: "save, long drag", to: [INSIDE], row: "save", card: true },
  { name: "trap token, its own attack area", to: [EDGE], row: "own" },
  { name: "plate, long drag across", to: [BEYOND], row: "plate", door: true }
];

export default {
  name: "loot — TRP-25: a trap strikes when the creature is seen on its trigger, not while it is still drawn on its way",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const s = {}, show = value => JSON.stringify(value);
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, (await ctx.call("run-script", { code: `
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const scene = await Scene.create({ name: "DAS Loot — struck on the way (test)", width: 2200, height: 2500, padding: 0, grid: { size: ${SIZE}, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const hero = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { hp: { value: 500, max: 500 }, movement: { walk: 120 } } } });
      const actor = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
      const gas = await Actor.create({ name: "DAS gas trap", type: "npc", flags: TEST, items: [args.SAVE] });
      const bolt = await Actor.create({ name: "DAS bolt trap", type: "npc", flags: TEST, items: [args.BOLT] });
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [100, 2400, 200, 2400], door: 1, ds: 0 }]);
      const made = await scene.createEmbeddedDocuments("Token", [
        { name: bolt.name, actorId: bolt.id, x: ${EDGE}, y: ${ROW.own}, flags: { "darsh-loot": { test: true,
          trap: { enabled: true, effectOn: "attack", rearm: "gm", armed: true, hidden: { enabled: true, dc: 30, passive: 0 } } } } },
        { name: hero.name, actorId: hero.id, actorLink: true, disposition: 1, x: ${FAR}, y: ${ROW.zone} },
        { name: actor.name, actorId: actor.id, x: ${EDGE}, y: ${ROW.token}, flags: { "darsh-loot": { test: true,
          trap: { enabled: true, effectOn: "cells", rearm: "gm", armed: true, hidden: { enabled: true, dc: 30, passive: 0 } } } } }]);
      const zone = (name, y, system) => ({ name, flags: TEST, shapes: [{ type: "rectangle", x: ${EDGE}, y: y - 100, width: 200, height: 300 }],
        behaviors: [{ type: "darsh-loot.trap", name, system: { actor: actor.uuid, rearm: "gm", hidden: { enabled: true, dc: 30, passive: 0 }, ...system } }] });
      const regions = await scene.createEmbeddedDocuments("Region", [zone("DAS trap zone", ${ROW.zone}, {}), zone("DAS hazard", ${ROW.hazard}, { variant: "hazard", hidden: { enabled: false } }),
        zone("DAS gas zone", ${ROW.save}, { actor: gas.uuid }),
        { name: "DAS plate", flags: TEST, shapes: [{ type: "rectangle", x: ${EDGE}, y: ${ROW.plate} - 100, width: 200, height: 300 }], behaviors: [{ type: "darsh-loot.mechanism", name: "DAS plate",
          system: { label: "DAS plate", activation: "enter", mode: "always", actions: [{ type: "door", mode: "toggle", target: door.uuid }] } }] }]);
      await new Promise(r => setTimeout(r, 1500));
      const behavior = name => regions.find(r => r.name === name).behaviors.contents[0].uuid;
      return { previous, paused, scene: scene.id, hero: hero.id, token: made.find(t => t.actorId === hero.id).id,
        traps: { zone: behavior("DAS trap zone"), token: made.find(t => t.actorId === actor.id).uuid, hazard: behavior("DAS hazard"), save: behavior("DAS gas zone"), own: made.find(t => t.actorId === bolt.id).uuid } };`, args: { DART, SAVE, BOLT }, waitMs: 30000 }))?.result);
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    if ( !ctx.expect(!!s.traps, `the test scene is ready (${show(s)})`) ) return;
    ctx.restore(() => gm(`
      globalThis.dasTrace?.stop();
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
      if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
      return true;`));
    const there = await ctx.asPlayer(`
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.token)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, speed: CONFIG.Token.movement.defaultSpeed };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${show(there)})`) ) return;

    /** Back to the start, unhurt, the trap armed and unseen; a combat or none. */
    const reset = c => gm(`
      const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      await hero().update({ x: args.x, y: args.y, elevation: 0 }, { animate: false, teleport: true });
      if ( !["hazard", "plate"].includes(args.row) ) await resetTrap(fromUuidSync(args.traps[args.row]));
      await game.actors.get(args.hero).update({ "system.attributes.hp.value": 500 });
      if ( args.combat ) {
        const c = await Combat.implementation.create({ scene: scene.id });
        await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: scene.id, initiative: 10 }]);
        await c.activate(); await c.startCombat();
      }
      await wait(args.combat ? 900 : 400); return true;`, { x: c.from ?? FAR, y: ROW[c.row ?? "zone"], row: c.row ?? "zone", combat: !!c.combat });

    const table = [];
    for ( const c of CASES ) for ( const mover of ["GM", "player"] ) {
      await reset(c);
      const args = { points: c.to.map(x => ({ x, y: ROW[c.row ?? "zone"] })), click: !!c.click };
      const WALK = `record(); const start = await walk(args.points, args.click); return { start, ...globalThis.dasTrace.stop() };`;
      const other = mover === "GM" ? player : gm;
      await other("return record();");
      const mine = await (mover === "GM" ? gm : player)(WALK, args);
      const theirs = await other("return globalThis.dasTrace.stop();");
      const screens = mover === "GM" ? { GM: mine, player: theirs } : { GM: theirs, player: mine };
      const row = { case: c.name, mover };
      for ( const [screen, r] of Object.entries(screens) ) {
        const at = test => { const e = r.seen.find(test); return e && { ms: e.t - mine.start, drawn: e.drawn, written: e.written }; };
        row[screen] = { fired: at(e => e.k === "fired"), card: at(e => e.k.startsWith("card:")), damage: at(e => e.k === (c.door ? "door" : "damage")),
          still: { ms: r.last.t - mine.start, drawn: r.last.drawn }, fps: Math.round(r.frames / r.seconds), background: r.background,
          ...(c.card ? { others: r.seen.filter(e => /^(card|window):/.test(e.k)).map(e => `${e.k}@${e.t - mine.start}(${e.drawn})`).join(" ") } : {}),
          moves: r.seen.filter(e => ["move", "stop"].includes(e.k)).map(e => `${e.k}@${e.t - mine.start}→${e.written}`).join(" ") };
      }
      table.push(row);
      ctx.log(`measure ${show(row)}`);
      const what = `${c.name}, moved by the ${mover}`;
      if ( !ctx.expect(c.card ? (row.GM.card && row.player.card) : (row.GM.damage && row.player.damage), `${what}: the trap struck`) ) continue;
      ctx.expect([row.GM.fps, row.player.fps].every(f => f >= 10), `${what}: both screens really draw (${row.GM.fps} and ${row.player.fps} frames a second)`);
      for ( const screen of ["GM", "player"] ) {
        const early = ["card", "damage"].filter(k => row[screen][k]?.drawn > TOLERANCE);
        ctx.expect(!early.length, `${what}: on the ${screen}'s screen the creature is on the trigger when it is struck`
          + ` (card ${row[screen].card?.drawn} and damage ${row[screen].damage?.drawn} squares before the edge, drawn still at ${row[screen].still.ms} ms)`);
      }
    }
  }
};
