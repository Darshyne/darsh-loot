/**
 * TRP-22, « Move here » beyond a trapped door: the engine walks to the door, opens it and goes on, trying up to three times when it finds it
 * still closed. One gesture must set the trap off once, ask once and say why once; the walk stops at the door. A player, then a character
 * the GM moves; the trap not spotted, spotted (the player is asked first), still being played (the GM is asked).
 * The engine's own « No path » line is counted apart (it says so when a door stays closed), and only logged.
 * Everything is found by id. Restored: the settings, the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const door = () => scene.walls.get(args.door);
  const hero = () => scene.tokens.get(args.token);
  const L = key => game.i18n.localize(key);
  const hp = () => hero().actor.system.attributes.hp.value;
  /** « Move here » beyond the door: what is said, how many windows open, where the character ends. \`answer\`: the button to press, once. */
  const walk = async (answer=null, ms=6000) => {
    const said = [], back = {}, windows = new Set(), dialog = a => (a instanceof foundry.applications.api.DialogV2) && a.rendered;
    // A window already on screen (one the client opened while loading, say) is not this gesture's; named so that it can be recognised.
    const standing = [...foundry.applications.instances.values()].filter(dialog), there = new Set(standing.map(a => a.id));
    for ( const k of ["info", "warn", "error"] ) { back[k] = ui.notifications[k]; ui.notifications[k] = function(m, ...rest) { said.push(m); return back[k].call(this, m, ...rest); }; }
    const watch = setInterval(() => { for ( const a of foundry.applications.instances.values() ) {
      if ( !dialog(a) || there.has(a.id) || windows.has(a.id) ) continue;
      windows.add(a.id);
      if ( answer ) setTimeout(() => a.element?.querySelector('button[data-action="' + answer + '"]')?.click(), 700);
    } }, 50);
    const before = hp();
    try {
      hero().object.control({ releaseOthers: true }); await wait(100);
      const entry = game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 850, y: 450 }).find(e => e.label === L("DND5ECOMBAT.Menu.SeDeplacer"));
      await entry?.run(new Event("click")); await wait(ms);
    } finally { clearInterval(watch); for ( const k of Object.keys(back) ) ui.notifications[k] = back[k]; }
    const own = ["StaysClosed", "StillPlaying"].map(k => L("DLO.TrappedTrap.Door." + k));
    return { ds: door().ds, armed: door().getFlag("darsh-loot", "trap").armed, lost: before - hp(), x: hero()._source.x, windows: windows.size, already: standing.map(a => a.title),
      reasons: said.filter(m => own.includes(m)).length, noPath: said.filter(m => m === L("DND5ECOMBAT.Deplacement.AucunChemin")).length, other: said.filter(m => !own.includes(m) && (m !== L("DND5ECOMBAT.Deplacement.AucunChemin"))) };
  };`;

const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

export default {
  name: "loot — TRP-22: « Move here » beyond a trapped door, one question and one reason (player and GM)",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const paused = game.paused, previous = canvas.scene?.id ?? null;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const scene = await Scene.create({ name: "DAS Loot — walk through a trapped door (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const hero = await Actor.create({ name: "DAS door walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 200, max: 200 } } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 200, y: 400 }]);
      // A wall from one side of the scene to the other: the door is the only way.
      await scene.createEmbeddedDocuments("Wall", [{ c: [500, 0, 500, 400] }, { c: [500, 500, 500, 1000] }]);
      const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [500, 400, 500, 500], door: 1 }]);
      const trapActor = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
      await new Promise(r => setTimeout(r, 1000));
      return { paused, previous, scene: scene.id, hero: hero.id, token: token.id, door: wall.id, trapActor: trapActor.uuid };`, { DART }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.door, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(`
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([args.hero, args.trapActor.split(".")[1]].filter(id => game.actors.has(id)));
      if ( args.paused ) await game.togglePause(true, { broadcast: true });
      return true;`));
    const there = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, may: game.user.can("WALL_DOORS") };`, s);
    if ( !ctx.expect(there?.on && !there.gm && there.may, `the player's client shows the scene and may use doors (${JSON.stringify(there)})`) ) return;

    const tell = r => JSON.stringify(r);
    const reset = (found=false, play="real") => gm(`
      const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      await door().update({ ds: 0, "flags.darsh-loot.trap": { enabled: true, armed: true, disarmed: false, masked: false, actor: args.trapActor, activity: "", trigger: "open", rearm: "never", delay: 0,
        hidden: { enabled: true, passive: 0, found: args.found } } });
      await resetTrap(door());
      if ( args.found ) await door().update({ "flags.darsh-loot.trap.hidden.found": true });
      const act = fromUuidSync(args.trapActor).items.contents[0].system.activities.contents[0];
      if ( args.play === "real" ) delete act.use; else act.use = () => new Promise(() => {});
      await hero().update({ x: 200, y: 400 }, { animate: false, teleport: true });
      await wait(1500); return true;`, { found, play });
    const stopped = r => (r?.ds === 0) && (r.armed === false) && (r.lost === 5) && (r.reasons === 1) && (r.x < 500) && !r.other.length;
    const through = async (who, label) => {
      const walks = [await who("return walk();")];
      await gm("await hero().update({ x: 200, y: 400 }, { animate: false, teleport: true }); await door().update({ ds: 0 }); await wait(1000); return true;");
      walks.push(await who("return walk();"));
      ctx.expect(walks.every(w => w?.x >= 500 && !w.lost && !w.reasons && !w.windows && !w.noPath), `${label}: the trap over, one gesture goes through, and again once the door was closed (${tell(walks)})`);
    };

    // 1. Not spotted.
    for ( const [who, label] of [[player, "the player"], [gm, "the GM moving the character"]] ) {
      await reset();
      const r = await who("return walk();");
      ctx.expect(stopped(r) && !r.windows, `${label}, not spotted: one trap, one reason, no window, stopped at the door (${tell(r)})`);
      await through(who, label);
    }

    // 2. Spotted: the player is asked, once; the GM is not.
    await reset(true);
    const cancel = await player(`return walk("cancel");`);
    ctx.expect(cancel?.windows === 1 && cancel.ds === 0 && cancel.armed && !cancel.lost && !cancel.reasons, `the player, spotted, gives up: one window, nothing happens (${tell(cancel)})`);
    await reset(true);
    const open = await player(`return walk("open");`);
    ctx.expect(stopped(open) && open.windows === 1, `the player, spotted, opens anyway: one window, one trap, one reason (${tell(open)})`);
    await reset(true);
    const master = await gm("return walk();");
    ctx.expect(stopped(master) && !master.windows, `the GM, spotted: one trap, one reason (${tell(master)})`);

    // 3. Still being played.
    await reset(false, "stuck");
    await player("return walk(null, 3000);");
    const wait = await player("return walk();");
    ctx.expect(wait?.reasons === 1 && !wait.windows && wait.ds === 0, `still being played, the player: one reason (${tell(wait)})`);
    const asked = await gm(`return walk("no");`);
    ctx.expect(asked?.windows === 1 && asked.ds === 0, `still being played, the GM: asked once, not three times (${tell(asked)})`);
    ctx.log(`the engine's « No path » lines in one gesture: ${[cancel, open, master, wait, asked].map(r => r?.noPath).join()}`);
  }
};
