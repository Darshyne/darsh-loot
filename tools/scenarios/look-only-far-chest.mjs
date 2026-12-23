/**
 * A chest looked at from afar is not opened (2026-12-23). With « Left click searches » on « In reach », a click on a chest out of
 * reach opens its window to look only: the « too far » note, nothing to take. That look neither sets off the chest's trap « on
 * opening », nor plays its opening sound; the chest is opened by the first thing the character does with it once within reach.
 * A real player client, real pointer events:
 *  1. far away, a trapped chest (trap not spotted, « on opening », unlocked) with an opening sound: the click shows the content, the
 *     trap has not gone off, no opening sound was played;
 *  2. the character is put beside the chest: the window lets them take, the trap still has not gone off; « Take all » opens the chest
 *     — the trap goes off, the chest stays closed (TRP-113), nothing was taken;
 *  3. control, the trap removed: far away the look plays no sound; beside the chest « Take all » plays it and takes the content;
 *  4. control, beside the trapped chest from the start: the click sets the trap off, as it always did.
 * Restored: the player's client setting, the world's trap mode, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { LootWindow } = await import(S + "apps/loot-window.mjs");
  const scene = game.scenes.get(args.scene);
  const chest = () => fromUuidSync(args.chest);
  const trap = () => chest().system.trap;
  const hero = () => scene.tokens.get(args.token);
  const win = () => [...LootWindow.open.values()].find(a => a.rendered && (a.source.doc?.uuid === args.chest)) ?? null;
  const closeAll = async () => { for ( const a of [...LootWindow.open.values()] ) await a.close(); };
  const send = (type, p, buttons=0) => { const c = canvas.clientCoordinatesFromCanvas(p);
    canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, bubbles: true, cancelable: true, composed: true,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true })); };
  const played = (globalThis.dasLookPlayed ??= []);
  if ( !globalThis.dasLookAudio ) {
    const helper = foundry.audio.AudioHelper, original = helper.play;
    globalThis.dasLookAudio = original;
    helper.play = function(data, ...rest) { played.push(String(data?.src ?? "")); return original.call(this, data, ...rest); };
  }
  const opening = () => [].concat(CONFIG.Wall.doorSounds?.[chest().system.sound]?.open ?? []);
  const heard = () => played.filter(src => opening().includes(src)).length;
  const state = () => { const w = win(), el = w?.element;
    return { window: !!w, note: !!el?.querySelector(".dlo-blocked"), takeAll: el?.querySelector('[data-action="takeAll"]')?.disabled ?? null,
      fired: trap()?.triggeredAt ?? null, heard: heard(),
      left: fromUuidSync(chest().system.actor ?? "", { strict: false })?.items.size ?? null, cursor: document.body.dataset.darshLootCursor ?? null }; };
  /** Hover the chest, then a plain left click on it. */
  const click = async () => {
    const p = { x: args.at.x + 50, y: args.at.y + 50 };
    hero().object.control({ releaseOthers: true });
    send("pointermove", { x: 1450, y: 950 }); await wait(250);
    send("pointermove", p); await wait(150); send("pointermove", { x: p.x + 2, y: p.y + 2 }); await wait(450);
    const cursor = document.body.dataset.darshLootCursor ?? null;
    send("pointerdown", p, 1); await wait(80); send("pointerup", p);
    await until(() => win() || (trap()?.triggeredAt ?? null), 5000); await wait(1500);
    return cursor;
  };`;

/** An item with one damage activity: always 5, no roll to make, no save. */
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

const SETUP = `
  const user = game.users.find(u => u.name === "claude player");
  if ( !user ) return { missing: true };
  const TEST = { "darsh-loot": { test: true } };
  const previous = canvas.scene?.id ?? null, active = game.scenes.active?.id ?? null;
  // Simple traps: one that goes off starts no combat (in a combat the click on a chest out of reach is the Core's).
  const advanced = game.settings.get("darsh-loot", "advancedTraps");
  await game.settings.set("darsh-loot", "advancedTraps", false);
  const scene = await Scene.create({ name: args.title, width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
  await scene.activate();
  await scene.view();
  for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
  const hero = await Actor.create({ name: "DAS far looker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
    system: { attributes: { hp: { value: 200, max: 200 } } } });
  const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: args.far.x, y: args.far.y }]);
  const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Far chest", shapes: [{ type: "rectangle", x: args.at.x, y: args.at.y, width: 100, height: 100 }],
    behaviors: [{ type: "darsh-loot.container", name: "Far chest", system: { label: "Far chest", sound: Object.keys(CONFIG.Wall.doorSounds ?? {})[0] ?? "" } }] }]);
  const trapActor = (await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] })).uuid;
  await new Promise(r => setTimeout(r, 1000));
  const behavior = region.behaviors.contents[0];
  return { previous, active, advanced, scene: scene.id, user: user.id, hero: hero.id, token: token.id, chest: behavior.uuid, trapActor, sound: behavior.system.sound,
    reach: game.settings.get("darsh-loot", "reach"), paused: game.paused };`;

const CLEAN = `
  await game.settings.set("darsh-loot", "advancedTraps", args.advanced);
  for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
  await closeAll();
  const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
  if ( args.active ) await game.scenes.get(args.active)?.activate();
  if ( args.previous ) await game.scenes.get(args.previous)?.view();
  await scene.delete();
  await Actor.deleteDocuments([...stores, ...game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id)]);
  if ( args.paused && !game.paused ) await game.togglePause(true, { broadcast: true });
  return true;`;

const VIEW = `
  for ( let i = 0; (i < 100) && !game.scenes.has(args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
  const scene = game.scenes.get(args.scene); await scene.view();
  for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
  const was = game.settings.get("darsh-loot", "clickToLoot");
  await game.settings.set("darsh-loot", "clickToLoot", "reach");
  return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, was };`;

export default {
  name: "loot — a chest looked at from afar is not opened: no trap, no opening sound, until the character acts on it within reach",
  players: true,

  async run(ctx) {
    const s = { at: { x: 1100, y: 400 }, far: { x: 200, y: 400 }, near: { x: 1000, y: 400 } };
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    const tell = r => JSON.stringify(r);
    Object.assign(s, await gm(SETUP, { title: "DAS Loot — a chest looked at from afar (test)", DART }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.chest && !!s.sound, `the test scene is ready, the chest has an opening sound (${tell({ chest: s.chest, sound: s.sound })})`) ) return;
    ctx.restore(() => gm(CLEAN).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const there = await ctx.asPlayer(VIEW, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene, « Left click searches » on « In reach » (${tell(there)})`) ) return;
    // On the player's client, before it is closed: its setting, and the audio helper as it was.
    ctx.restorePlayer(`await game.settings.set("darsh-loot", "clickToLoot", args.was);
      if ( globalThis.dasLookAudio ) { foundry.audio.AudioHelper.play = globalThis.dasLookAudio; delete globalThis.dasLookAudio; delete globalThis.dasLookPlayed; }
      return true;`, { was: there.was });

    /** The chest as new: its content, its trap (or none), the hero at this place, nothing open. */
    const stage = (trapped, where) => gm(`
      const { resetTrap } = await import(S + "runtime/traps.mjs");
      const { ensureContainer } = await import(S + "runtime/containers.mjs");
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      await chest().update({ "system.locked": false, "system.trap": { enabled: true, actor: args.trapActor, activity: "", trigger: "open", rearm: "never", delay: 0,
        masked: false, hidden: { enabled: true, passive: 0, found: false } } });
      await resetTrap(chest());   // armed again, and nothing holds the chest closed any more
      if ( !args.trapped ) await chest().update({ "system.trap.enabled": false });
      // The trap's activity, replaced: it lasts 4 s and asks nothing (what is watched is that it went off, not what it does).
      fromUuidSync(args.trapActor).items.contents[0].system.activities.contents[0].use = () => new Promise(r => setTimeout(r, 4000));
      await ensureContainer(chest());
      const store = await until(() => fromUuidSync(chest().system.actor ?? "", { strict: false }));
      if ( !store.items.size ) await store.createEmbeddedDocuments("Item", [{ name: "DAS test lantern", type: "loot" }]);
      await hero().update(args.where, { animate: false, teleport: true });
      await wait(600); return true;`, { trapped, where });
    const reset = () => player(`await closeAll(); played.length = 0; await wait(300); return true;`);
    const look = () => player(`const cursor = await click(); return { ...state(), hover: cursor };`);
    const read = () => player(`await wait(800); return state();`);
    const takeAll = () => player(`
      win()?.element?.querySelector('[data-action="takeAll"]')?.click();
      await until(() => !win() || (trap()?.triggeredAt ?? null) || !state().left, 6000); await wait(1500);
      return state();`);
    const step = async near => { await gm(`await hero().update(args.where, { animate: false, teleport: true }); await wait(800); return true;`, { where: near }); return read(); };

    // 1. Far away, a trapped chest: the look shows the content and opens nothing.
    await stage(true, s.far); await reset();
    const far = await look();
    ctx.log(`far away, trapped: ${tell(far)}`);
    ctx.expect(far?.hover === "far" && far.window && far.note && far.takeAll === true, `far away the click opens the window to look only: « too far », nothing to take (${tell(far)})`);
    ctx.expect(far?.fired === null, `the look from afar did not set off the trap « on opening » (fired ${far?.fired})`);
    ctx.expect(far?.heard === 0, `the look from afar played no opening sound (${far?.heard})`);

    // 2. Beside the chest: the same window lets the character take; the first thing done opens the chest — the trap goes off.
    const beside = await step(s.near);
    ctx.log(`beside the chest, the window still open: ${tell(beside)}`);
    ctx.expect(beside?.window && !beside.note && beside.takeAll === false && beside.fired === null, `beside the chest the window lets take, the trap has not gone off yet (${tell(beside)})`);
    const sprung = await takeAll();
    ctx.log(`« Take all »: ${tell(sprung)}`);
    ctx.expect(sprung?.fired !== null && sprung?.left === 1, `« Take all » opens the chest first: its trap goes off and nothing is taken (${tell(sprung)})`);
    ctx.expect(!sprung?.window, `the chest stays closed while its trap is played: the window is gone (${tell(sprung)})`);

    // 3. Control, no trap: far away no sound; beside it « Take all » plays the opening sound and takes the content.
    await stage(false, s.far); await reset();
    const quiet = await look();
    ctx.expect(quiet?.window && quiet.note && quiet.heard === 0, `no trap, far away: the look plays no opening sound (${tell(quiet)})`);
    const close = await step(s.near);
    ctx.expect(close?.window && !close.note && close.heard === 0, `beside it the window lets take, still no sound (${tell(close)})`);
    const taken = await takeAll();
    ctx.log(`no trap, « Take all »: ${tell(taken)}`);
    ctx.expect(taken?.heard === 1 && taken.left === 0, `« Take all » opens the chest — its sound is played once — and takes the content (${tell(taken)})`);

    // 4. Control, beside the trapped chest from the start: the click sets the trap off, as always.
    await stage(true, s.near); await reset();
    const direct = await look();
    ctx.log(`beside a trapped chest, the click: ${tell(direct)}`);
    ctx.expect(direct?.hover === "loot" && direct.fired !== null && !direct.window, `beside the chest the click opens it: the trap goes off, the chest stays closed (${tell(direct)})`);
  }
};
