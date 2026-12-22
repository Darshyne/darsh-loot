/**
 * TRP-22, the owner's decision of 2026-12-22: a trapped door stays closed when its trap goes off, and opens on the next try once the trap
 * has been played. A real player client and the GM's:
 *  1. the player clicks the door: hurt, still closed, told so, the door makes no sound; the next click opens it;
 *  2. locked, with its key: unlocked and closed, the opening sets the trap off; picked: the same; forced: unlocked, closed, the trap off;
 *  3. a single-use lever, the door locked: the trap goes off on its user, the door stays locked, the lever springs back; then it opens;
 *  4. a GM's click with a character near: it goes off, closed; still being played: the GM is asked, « Open anyway »; the player then opens
 *     it; the GM's right-click entry does the same;
 *  5. nobody near: a GM opens it, the trap stays armed; a player: the Core's rule (its setting `doorReach`, skipped when the Core has none)
 *     refuses them, spotted or not in the same words, once; that rule off, or Theatre of the mind: the trap goes off on nobody, closed, the
 *     GM told, the next try opens; a lever pulled far from the door sets the trap off; a door already open keeps its state;
 *  6. a trap with nothing to launch: closed that time, open the next;
 *  7. a write that passes the hooks: the trap goes off, the door closes again;
 *  8. a revealed secret door; the GM's page reloaded while the trap waits for its turn: the door opens.
 * Everything is found by id. Restored: the settings, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const scene = game.scenes.get(args.scene);
  const door = () => scene.walls.get(args.door);
  const trap = () => door().getFlag("darsh-loot", "trap");
  const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
  const L = key => game.i18n.localize("DLO." + key);
  // The core's own click on the door's icon, the answers to it, and the door sounds this client plays.
  const click = async (ms=1500) => {
    const said = [], sounds = [], warn = ui.notifications.warn, wall = door().object, play = wall._playDoorSound;
    ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
    wall._playDoorSound = function(i) { sounds.push(i); return play.call(this, i); };
    const watch = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100);
    const before = hp();
    try { wall.doorControl._onMouseDown({ button: 0, stopPropagation() {} }); await wait(ms); }
    finally { clearInterval(watch); ui.notifications.warn = warn; delete wall._playDoorSound; }
    return { ds: door().ds, lost: before - hp(), armed: trap()?.armed, closed: said.includes(L("TrappedTrap.Door.StaysClosed")), playing: said.includes(L("TrappedTrap.Door.StillPlaying")), sounds };
  };`;

/** An item with one damage activity: always 5, no roll to make, no save. */
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

const SETUP = `
  const user = game.users.find(u => u.name === "claude player");
  if ( !user ) return { missing: true };
  const TEST = { "darsh-loot": { test: true } };
  const advanced = game.settings.get("darsh-loot", "advancedTraps");
  await game.settings.set("darsh-loot", "advancedTraps", false);
  const previous = canvas.scene?.id ?? null;
  const scene = await Scene.create({ name: "DAS Loot — a door held closed (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
  await scene.view();
  for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
  const hero = await Actor.create({ name: "DAS door opener", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
    system: { attributes: { hp: { value: 200, max: 200 } } }, items: [{ name: "DAS test key", type: "loot" }] });
  const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 400, y: 400 }]);
  const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [500, 400, 500, 500], door: 1, doorSound: "woodBasic" }]);
  const trapActor = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
  const [lever] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS lever", shapes: [{ type: "rectangle", x: 400, y: 300, width: 100, height: 100 }],
    behaviors: [{ type: "darsh-loot.mechanism", name: "DAS lever", system: { label: "DAS lever", mode: "once", actions: [{ type: "door", mode: "open", target: wall.uuid }] } }] }]);
  await new Promise(r => setTimeout(r, 1000));
  return { advanced, previous, scene: scene.id, hero: hero.id, token: token.id, door: wall.id, trapActor: trapActor.uuid, lever: lever.id };`;

const CLEAN = `
  await game.settings.set("darsh-loot", "advancedTraps", args.advanced);
  for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
  if ( args.previous ) await game.scenes.get(args.previous)?.view();
  await scene.delete();
  await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
  if ( game.paused ) await game.togglePause(false, { broadcast: true });
  return true;`;

const VIEW = `
  const scene = game.scenes.get(args.scene); await scene.view();
  for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
  return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, may: game.user.can("WALL_DOORS") };`;

const CLOSED = 0, OPEN = 1, LOCKED = 2;

export default {
  name: "loot — TRP-22: a trapped door stays closed when its trap goes off, by every path (click, key, pick, force, lever, GM, reload)",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(SETUP, { DART }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.door, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(CLEAN));
    const there = await ctx.asPlayer(VIEW, s);
    if ( !ctx.expect(there?.on && !there.gm && there.may, `the player's client shows the scene and may use doors (${JSON.stringify(there)})`) ) return;
    const tell = r => JSON.stringify(r);
    const reset = (ds=CLOSED, changes={}, wall={}) => gm(`
      const { resetTrap } = await import(S + "runtime/traps.mjs");
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      await door().update({ ds: 0 });
      await door().update({ door: 1, ds: args.ds, "flags.dnd5e-combat.lock": { pickDc: 10, forceDc: 10, key: "DAS test key" }, ...args.wall,
        "flags.darsh-loot.trap": { enabled: true, armed: true, disarmed: false, masked: false, actor: args.trapActor, activity: "", trigger: "open", rearm: "never", delay: 0,
          hidden: { enabled: true, passive: 0, found: false }, ...args.changes } });
      await resetTrap(door());
      const b = scene.regions.get(args.lever).behaviors.contents[0];
      await b.update({ "system.used": false, "system.active": false });
      await scene.tokens.get(args.token).update({ x: 400, y: 400 }, { animate: false, teleport: true });
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await wait(500); return { ds: door().ds, armed: trap().armed };`, { ds, changes, wall });
    const play = how => gm(`const act = fromUuidSync(args.trapActor).items.contents[0].system.activities.contents[0];
      if ( args.play === "real" ) delete act.use; else act.use = () => new Promise(() => {});
      return true;`, { play: how });
    const click = () => player("return click();");
    const held = r => (r?.ds === CLOSED) && r.closed && (r.armed === false);

    // 1. The player's click.
    await reset();
    const first = await click(), second = await click();
    ctx.expect(held(first) && first.lost === 5 && !first.sounds.length, `the player opens it: hurt, still closed, told so, no door sound (${tell(first)})`);
    ctx.expect(second?.ds === OPEN && !second.lost && second.sounds.length === 1, `the next click opens it (${tell(second)})`);

    // Below the trap's smallest size: that size is for what one steps on, the trap goes off all the same.
    await reset(CLOSED, { minSize: "grg" });
    const small = [await click(), await click()];
    ctx.expect(held(small[0]) && small[0].lost === 5 && small[1]?.ds === OPEN, `a creature below the trap's smallest size: it goes off, then the door opens (${tell(small)})`);

    // 2. A lock: key, pick, force.
    const LOCK = `const ask = (method, total) => game.users.activeGM.query("dnd5e-combat.doorLock", { wall: door().uuid, token: scene.tokens.get(args.token).uuid, method, total }, { timeout: 15000 });
      const said = [], warn = ui.notifications.warn; ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
      const before = hp(); const r = await ask(args.method, args.total); await wait(2500); ui.notifications.warn = warn;
      return { outcome: r?.outcome, ds: door().ds, armed: trap().armed, lost: before - hp(), told: said.includes(L("TrappedTrap.Door.StaysClosed")) };`;
    for ( const [method, total] of [["key", null], ["pick", 30]] ) {
      await reset(LOCKED);
      const unlocked = await player(LOCK, { method, total });
      const opening = await click(), after = await click();
      ctx.expect(unlocked?.outcome === "success" && unlocked.ds === CLOSED && unlocked.armed && !unlocked.lost, `${method}: unlocked, the trap waits for the opening (${tell(unlocked)})`);
      ctx.expect(held(opening) && opening.lost === 5 && after?.ds === OPEN, `${method}: then the opening sets it off, closed; the next one opens (${tell([opening, after])})`);
    }
    await reset(LOCKED, { trigger: "pick" });
    const failed = await player(LOCK, { method: "pick", total: 1 });
    ctx.expect(failed?.outcome === "failure" && failed.lost === 5 && failed.ds === LOCKED, `a failed pick sets off a trap set for it, the door stays locked (${tell(failed)})`);
    await reset(LOCKED);
    const forced = await player(LOCK, { method: "force", total: 30 });
    const publicLine = await gm(`return game.messages.contents.slice(-8).filter(m => m.content.includes(game.i18n.format("DLO.TrappedTrap.Door.Holds", { name: "DAS door opener" })) && !m.whisper.length).length;`);
    ctx.expect(publicLine === 1, `forced: the table reads once that the door still holds (${publicLine})`);
    const pushed = await click();
    ctx.expect(forced?.outcome === "success" && forced.ds === CLOSED && forced.lost === 5 && forced.told, `forced: the trap goes off, the door unlocked but closed, its player told (${tell(forced)})`);
    ctx.expect(pushed?.ds === OPEN && !pushed.lost, `forced: the next try opens it (${tell(pushed)})`);

    // 3. A single-use lever, pulled by the player.
    // It also turns a light on and off, and opens another door without a trap: each must happen once, on the pull that opens the door.
    await gm(`const [light] = await scene.createEmbeddedDocuments("AmbientLight", [{ x: 900, y: 200, hidden: true, config: { dim: 5 } }]);
      const [other] = await scene.createEmbeddedDocuments("Wall", [{ c: [900, 400, 900, 500], door: 1 }]);
      const b = scene.regions.get(args.lever).behaviors.contents[0];
      await b.update({ "system.actions": [{ type: "light", mode: "toggle", target: light.uuid }, { type: "door", mode: "toggle", target: other.uuid }, ...b.toObject().system.actions] });
      return true;`);
    const EXTRA = `(() => { const [l, o] = scene.regions.get(args.lever).behaviors.contents[0].system.actions.map(a => fromUuidSync(a.target)); return { lit: !l.hidden, other: o.ds }; })()`;
    const PULL = `const { actuate } = await import(S + "runtime/mechanisms.mjs");
      const said = [], warn = ui.notifications.warn; ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
      const watch = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100);
      const before = hp(); await actuate(scene.regions.get(args.lever), scene.tokens.get(args.token)); await wait(2500); clearInterval(watch); ui.notifications.warn = warn;
      return { ds: door().ds, lost: before - hp(), used: scene.regions.get(args.lever).behaviors.contents[0].system.used, told: said.includes(L("TrappedTrap.Door.StaysClosed")), ...${EXTRA} };`;
    await reset(LOCKED);
    const pull = await player(PULL), again = await player(PULL);
    ctx.expect(pull?.ds === LOCKED && pull.lost === 5 && !pull.used && pull.told && !pull.lit && pull.other === CLOSED, `a single-use lever: the trap goes off, the door stays locked, the lever springs back and does nothing else, its player told (${tell(pull)})`);
    ctx.expect(again?.ds === OPEN && !again.lost && again.used && again.lit && again.other === OPEN, `pulled again: the door opens, the light and the other door change once (${tell(again)})`);

    await reset(LOCKED, { minSize: "grg" });
    const smallPull = [await player(PULL), await player(PULL)];
    ctx.expect(smallPull[0]?.lost === 5 && smallPull[0].ds === LOCKED && smallPull[1]?.ds === OPEN, `the lever pulled by a creature below that size: the same (${tell(smallPull)})`);

    // 4. The GM's click, and the way out.
    await reset();
    const master = await gm("return click();");
    ctx.expect(held(master) && master.lost === 5, `a GM's click with a character near: the trap goes off, the door stays closed (${tell(master)})`);
    const WAYOUT = `
      const dialog = () => [...foundry.applications.instances.values()].find(a => a.rendered && (a.title === L("TrappedTrap.ReleaseTitle")));
      const go = async action => { const p = click(3000); const d = await until(dialog, 2500); d?.element.querySelector('button[data-action="' + action + '"]')?.click(); return { asked: !!d, ds: (await p).ds }; };
      const seen = [], info = ui.notifications.info; ui.notifications.info = function(m, ...rest) { seen.push(m); return info.call(this, m, ...rest); };
      const r = {}; try { r.no = await go("no"); r.yes = await go("yes"); } finally { ui.notifications.info = info; }
      return { ...r, told: seen.filter(m => m.includes(foundry.utils.escapeHTML(game.i18n.localize("DLO.TrappedTrap.ReleaseWhy")))).length };`;
    await play("stuck");
    await reset();
    const stuck = [await click(), await click()];
    const way = await gm(WAYOUT);
    ctx.expect(held(stuck[0]) && stuck[1]?.ds === CLOSED && stuck[1].playing, `the trap still being played: closed, the player told (${tell(stuck)})`);
    ctx.expect(way?.no.asked && way.no.ds === CLOSED && way.yes.asked && way.yes.ds === OPEN && way.told === 1, `the GM is asked: left closed, then opened anyway, the GMs told once (${tell(way)})`);
    await gm(`await door().update({ ds: 0 }); return true;`);
    const freed = await click();
    ctx.expect(freed?.ds === OPEN, `once opened anyway, the player opens it too (${tell(freed)})`);
    await reset();
    await click();
    const entry = await gm(`canvas.tokens.releaseAll();
      const e = game.modules.get("dnd5e-combat").api.ui.doorMenu(door().object).find(e => e.label === L("TrapMenu.ReleaseDoor"));
      await e?.run(); await wait(300); return !!e;`);
    const byEntry = await click();
    ctx.expect(entry && byEntry?.ds === OPEN, `the GM's right-click entry lets it open (${tell([entry, byEntry])})`);
    await play("real");

    // 5. Nobody near; a door already open.
    await reset();
    const known = await player(`return [...game.messages.keys()];`);
    const told = await gm(`const list = [], own = ui.notifications.info; ui.notifications.info = function(m, ...rest) { list.push(m); return own.call(this, m, ...rest); };
      globalThis.dloNotes = { list, own }; return true;`);
    const alone = await gm(`await scene.tokens.get(args.token).update({ x: 1300, y: 800 }, { animate: false, teleport: true }); await wait(500); return click();`);
    ctx.expect(alone?.ds === OPEN && alone.armed, `nobody near: the GM opens it, the trap stays armed (${tell(alone)})`);
    const why = await gm(`const { list, own } = globalThis.dloNotes; ui.notifications.info = own; delete globalThis.dloNotes; return list.filter(m => m.includes("10 ft")).length;`);
    const received = await player(`return game.messages.filter(m => !args.known.includes(m.id)).length;`, { known });
    ctx.expect(told && why === 1 && received === 0, `the GM is told why the trap did not go off, the player's client receives no message (${why}, ${received})`);
    const shut = await gm(`await scene.tokens.get(args.token).update({ x: 400, y: 400 }, { animate: false, teleport: true }); await wait(1000); const ds = door().ds; return { ds, ...(await click().then(r => ({ after: r.ds, armed: r.armed }))) };`);
    ctx.expect(shut?.ds === OPEN && shut.after === CLOSED && shut.armed, `an open trapped door stays open, and closing it sets nothing off (${tell(shut)})`);

    // A player far from it. The distance rule is the Core's, for any door: refused once, in the same words, the trap untouched.
    const FAR = `const said = [], warn = ui.notifications.warn; ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
      try { door().object.doorControl._onMouseDown({ button: 0, stopPropagation() {} }); await wait(2000); } finally { ui.notifications.warn = warn; }
      return { ds: door().ds, armed: trap().armed, said, windows: document.querySelectorAll(".application.dialog").length };`;
    const away = () => gm(`await scene.tokens.get(args.token).update({ x: 1300, y: 800 }, { animate: false, teleport: true }); await wait(500); return true;`);
    const spot = found => gm(`await door().update({ "flags.darsh-loot.trap.hidden.found": args.found }); return true;`, { found });
    const core = await gm(`const has = game.settings.settings.has("dnd5e-combat.doorReach"); return { has, rule: has ? game.settings.get("dnd5e-combat", "doorReach") : null, theater: game.modules.get("dnd5e-combat").api.theater.active() };`);
    const setCore = (rule, theater=false) => gm(`if ( args.has ) await game.settings.set("dnd5e-combat", "doorReach", args.rule);
      const { theater } = game.modules.get("dnd5e-combat").api; if ( theater.active() !== args.theater ) await theater.set(args.theater); await wait(800); return true;`, { has: core.has, rule, theater });
    ctx.restore(() => setCore(core.rule, core.theater));
    // Spotted: clicked next to the door, then « open anyway » from far away, the question still on screen.
    const walkAway = async () => {
      await reset(); await spot(true);
      const asked = await player(`globalThis.dloSaid = { list: [], own: ui.notifications.warn }; ui.notifications.warn = function(m, ...rest) { globalThis.dloSaid.list.push(m); return globalThis.dloSaid.own.call(this, m, ...rest); };
        door().object.doorControl._onMouseDown({ button: 0, stopPropagation() {} });
        return !!(await until(() => document.querySelector('.application.dialog button[data-action="open"]'), 4000));`);
      const start = await player("return hp();");
      await away();
      return { asked, ...(await player(`document.querySelector('.application.dialog button[data-action="open"]')?.click(); await wait(2500);
        const { list, own } = globalThis.dloSaid; ui.notifications.warn = own; delete globalThis.dloSaid;
        return { ds: door().ds, armed: trap().armed, lost: args.start - hp(), said: list, windows: document.querySelectorAll(".application.dialog").length };`, { start })) };
    };
    if ( core.has ) {
      await setCore(true);
      const left = await walkAway();
      ctx.expect(left.asked && left.ds === CLOSED && left.armed && !left.lost && !left.windows && left.said.length === 1, `the Core's rule on, « open anyway » once far away: refused with the Core's sentence, the trap still armed (${tell(left)})`);
      const afar = [];
      await setCore(true);
      for ( const found of [false, true] ) { await reset(); await spot(found); await away(); afar.push(await player(FAR)); }
      ctx.expect(afar.every(r => r?.ds === CLOSED && r.armed && r.said.length === 1 && !r.windows) && tell(afar[0]) === tell(afar[1]), `the Core's rule on, a player far from it, spotted or not: refused once in the same words, the trap still armed (${tell(afar)})`);
      await reset();
      await gm(`await scene.tokens.get(args.token).update({ x: 300, y: 400 }, { animate: false, teleport: true }); await wait(500); return true;`);
      const edge = [await click(), await click()];
      ctx.expect(held(edge[0]) && edge[0].lost === 5 && edge[1]?.ds === OPEN, `the Core's rule on, one square between them: allowed, the trap goes off on the opener, then it opens (${tell(edge)})`);
    } else ctx.log("this Core has no distance rule for doors: only its absence is played");
    // Its rule off, Theatre of the mind, or an older Core: as from near, on nobody.
    for ( const [what, theater, found, changes] of [["rule off", false, false, {}], ["rule off, spotted", false, true, {}], ["rule off, rearmed at once", false, false, { rearm: "time", delay: 0 }], ["Theatre of the mind", true, false, {}]] ) {
      await setCore(theater, theater);
      await reset(CLOSED, changes); await spot(found); await away();
      await gm(`const list = [], own = ui.notifications.info; ui.notifications.info = function(m, ...rest) { list.push(m); return own.call(this, m, ...rest); }; globalThis.dloNotes = { list, own }; return true;`);
      const tries = [await click(), await click()];
      const notes = await gm(`const { list, own } = globalThis.dloNotes; ui.notifications.info = own; delete globalThis.dloNotes;
        return list.filter(m => m === foundry.utils.escapeHTML(game.i18n.format("DLO.TrappedTrap.Door.SetOffFromAfar", { user: "claude player" }))).length;`);
      ctx.expect(tries[0]?.ds === CLOSED && tries[0].closed && !tries[0].lost && (!!changes.rearm || !tries[0].armed) && tries[1]?.ds === OPEN && !tries[1].lost && notes === 1,
        `${what}, a player far from it: the trap goes off on nobody, closed, the GM told once, the next try opens (${tell([tries, notes])})`);
    }
    await setCore(false);
    const gone = await walkAway();
    ctx.expect(gone.asked && gone.ds === CLOSED && !gone.armed && !gone.lost && !gone.windows && gone.said.length === 1, `rule off, the same: the trap goes off on nobody, closed, nothing asked again (${tell(gone)})`);
    await reset();
    await gm(`await door().update({ "flags.darsh-loot.trap.armed": false, "flags.darsh-loot.trap.disarmed": true }); return true;`);   // `reset` puts the trap back in play
    await away();
    const harmless = await player(FAR);
    ctx.expect(harmless?.ds === OPEN && !harmless.said.length, `the same door, its trap disarmed: opens from afar as before (${tell(harmless)})`);
    await setCore(core.rule, core.theater);
    // A lever pulled far from the door: the trap goes off all the same.
    await reset(LOCKED);
    await gm(`await scene.regions.get(args.lever).behaviors.contents[0].update({ "system.reach": false }); return true;`);
    await away();
    const remote = await player(PULL);
    ctx.expect(remote?.ds === LOCKED && remote.lost === 5 && !remote.used, `a lever far from the door: the trap goes off, the door stays locked (${tell(remote)})`);
    await gm(`await scene.regions.get(args.lever).behaviors.contents[0].update({ "system.reach": true }); return true;`);

    // 6. Nothing to launch.
    await reset(CLOSED, { actor: null });
    const none = [await click(), await click()];
    ctx.expect(held(none[0]) && !none[0].lost && none[1]?.ds === OPEN, `a trap with nothing to launch: closed that time, open the next (${tell(none)})`);

    // 7. A write that passes the hooks.
    await reset();
    const past = await player(`const before = hp(); await door().update({ ds: 1 }, { noHook: true }); await wait(2500); return { ds: door().ds, armed: trap().armed, lost: before - hp() };`);
    ctx.expect(past?.ds === CLOSED && past.armed === false && past.lost === 5, `opened past the hooks: the trap goes off, the door closes again (${tell(past)})`);

    await reset(LOCKED);
    // Foundry refuses that write to a player on a locked door: only a GM's macro can do it.
    const relocked = await gm(`await door().update({ ds: 1 }, { noHook: true }); await wait(2500); return { ds: door().ds, armed: trap().armed };`);
    ctx.expect(relocked?.ds === LOCKED && relocked.armed === false, `the same on a locked door: locked again (${tell(relocked)})`);

    // 8. A secret door; the GM's page reloaded while the trap waits for its turn.
    await reset(CLOSED, {}, { door: 2 });
    const secret = await gm("return [await click(), await click()];");
    ctx.expect(held(secret?.[0]) && secret[1].ds === OPEN, `a secret door opened by the GM: the same (${tell(secret)})`);
    await gm(`await game.settings.set("darsh-loot", "advancedTraps", true); return true;`);
    await reset(CLOSED, { initiative: 1 });
    const waiting = [await click(), await click()];
    const before = await ctx.engine("status");
    await ctx.engine("reload").catch(() => {});
    let back = null;
    for ( const end = Date.now() + 120000; (Date.now() < end) && !back; ) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== before.bootedAt) ) back = now;
    }
    await new Promise(r => setTimeout(r, 3000));
    await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true }); return true;`);
    const reloaded = await click();
    ctx.expect(waiting.every(r => r?.ds === CLOSED) && back && reloaded?.ds === OPEN, `the GM's page reloaded while the trap waits: the door is not locked out (${tell([waiting, !!back, reloaded])})`);
  }
};
