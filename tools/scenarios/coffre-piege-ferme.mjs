/**
 * TRP-113: a chest whose trap goes off when it is opened stays closed until the trap has been played, opened by the real player client:
 *  1. rearming « never »: the first try sets it off and shows no content, the second opens it;
 *  2. rearming after a delay of 0: set off, then the same character opens it on the next try, then it goes off again;
 *  3. out of play, disarmed: it opens at once;
 *  4. locked: the lock gives way, the trap goes off, the chest is unlocked but its window closes; the next try opens it;
 *  5. the trap fails while it is played: the chest is not locked out, the next try opens it;
 *  6. a combat running (TRP-166): struck at once, no window, the next try opens; set off by hand by the GM (TRP-172):
 *     armed until the GM clicks the creature, which is struck; the next try opens it;
 *  7. no combat (TRP-151): the trap strikes at once, with no combat, no pause and no window; the next try opens it;
 *  8. a GM with no token in hand opens it, nothing goes off.
 * Everything is found by id. Restored: the viewed scene; the test scene, actors, stores and combats are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { trapHandle, trapMasked } = await import(S + "adapter/trapped.mjs");
  const { openSource } = await import(S + "runtime/open.mjs");
  const { resolveSource } = await import(S + "adapter/sources.mjs");
  const { LootWindow } = await import(S + "apps/loot-window.mjs");
  const scene = game.scenes.get(args.scene);
  const chest = () => fromUuidSync(args.chest);
  const trap = () => chest().system.trap;
  const source = () => resolveSource({ kind: "container", uuid: args.chest });
  const opened = () => [...LootWindow.open.values()].some(a => a.rendered && (a.source.doc?.uuid === args.chest));
  const closeAll = async () => { for ( const a of [...LootWindow.open.values()] ) await a.close(); };`;

/** An item with one damage activity: always 5, no roll to make, no save. */
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

const SETUP = `
  const user = game.users.find(u => u.name === "claude player");
  if ( !user ) return { missing: true };
  const TEST = { "darsh-loot": { test: true } };
  const previous = canvas.scene?.id ?? null;
  const scene = await Scene.create({ name: args.title, width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
  await scene.view();
  for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
  const hero = await Actor.create({ name: "DAS chest opener", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
    system: { attributes: { hp: { value: 200, max: 200 } } } });
  const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 400, y: 400 }]);
  const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Test chest", shapes: [{ type: "rectangle", x: 500, y: 400, width: 100, height: 100 }],
    behaviors: [{ type: "darsh-loot.container", name: "Test chest", system: { label: "Test chest" } }] }]);
  await new Promise(r => setTimeout(r, 1000));
  return { previous, scene: scene.id, user: user.id, hero: hero.id, token: token.id, chest: region.behaviors.contents[0].uuid };`;

const CLEAN = `
  for ( const a of [...foundry.applications.instances.values()].filter(a => a.element?.classList.contains("dlo-trap-editor")) ) { a.created = false; await a.close(); }
  for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
  await closeAll();
  const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
  if ( args.previous ) await game.scenes.get(args.previous)?.view();
  await scene.delete();
  await Actor.deleteDocuments([...stores, ...game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id)]);
  if ( game.paused ) await game.togglePause(false, { broadcast: true });`;

const VIEW = `
  const scene = game.scenes.get(args.scene); await scene.view();
  for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
  return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`;

export default {
  name: "loot — TRP-113: a chest whose trap goes off stays closed",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(SETUP, { title: "DAS Loot — a sprung chest stays closed (test)" }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.chest, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(CLEAN + "return true;"));
    const there = await ctx.asPlayer(VIEW, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;
    s.trapActor = await gm(`return (await Actor.create({ name: "DAS dart trap", type: "npc", flags: { "darsh-loot": { test: true } }, items: [args.DART] })).uuid;`, { DART });

    /** GM: the chest and its trap as new. */
    const reset = (changes={}, locked=false) => gm(`
      await chest().update({ "system.locked": args.locked, "system.dc": 1, "system.trap": { enabled: true, actor: args.trapActor, activity: "", trigger: "open", rearm: "never", delay: 0,
        armed: true, disarmed: false, triggeredAt: null, masked: false, hidden: { enabled: true, found: false, passive: 0 }, ...args.changes } });
      await wait(500); return true;`, { changes, locked });
    /** The player opens the chest; a spotted trap's question is answered « open anyway ». Is its content shown? */
    const open = () => player(`
      let gated = false;
      const watch = setInterval(() => { const b = document.querySelector('.application.dialog button[data-action="open"]'); if ( b ) { gated = true; b.click(); } }, 100);
      const hp = scene.tokens.get(args.token).actor.system.attributes.hp.value;
      const done = await Promise.race([openSource(source(), scene.tokens.get(args.token)).then(() => true), wait(12000).then(() => false)]);
      await wait(1500); clearInterval(watch);
      const r = { shown: opened(), done, gated, lost: hp - scene.tokens.get(args.token).actor.system.attributes.hp.value, fired: trap().triggeredAt !== null, armed: trap().armed };
      await closeAll(); return r;`);
    const shut = r => !!r && r.done && !r.shown;
    const tell = r => JSON.stringify(r);

    // 1. Never.
    await reset();
    let a = await open(), b = await open();
    ctx.expect(shut(a) && a.fired && a.lost > 0, `never: the trap goes off, the content is not shown (${tell(a)})`);
    ctx.expect(b?.shown && !b.lost, `never: the next try opens it (${tell(b)})`);

    // Below the trap's smallest size: that size is for what one steps on.
    await reset({ minSize: "grg" });
    a = await open(); b = await open();
    ctx.expect(shut(a) && a.fired && a.lost > 0 && b?.shown, `a creature below the trap's smallest size: it goes off all the same, then the chest opens (${tell([a, b])})`);

    // 2. A delay of 0.
    await reset({ rearm: "time", delay: 0 });
    a = await open(); b = await open();
    const c = await open();
    ctx.expect(shut(a) && a.lost > 0 && b?.shown && !b.lost, `a delay of 0: closed, then opened by the same character (${tell([a, b])})`);
    ctx.expect(shut(c) && c.lost > 0, `a delay of 0: opened again later, it goes off again (${tell(c)})`);

    // 3. Out of play, disarmed.
    await reset({ masked: true });
    a = await open();
    ctx.expect(a?.shown && !a.fired, `out of play: opens, nothing goes off (${tell(a)})`);
    await reset({ disarmed: true, armed: false });
    a = await open();
    ctx.expect(a?.shown && !a.fired, `disarmed: opens (${tell(a)})`);

    // 4. Locked.
    await reset({}, true);
    const lock = await player(`
      const { requestUnlock } = await import(S + "runtime/containers.mjs");
      const t = scene.tokens.get(args.token);
      await openSource(source(), t); await wait(500);
      const before = opened();
      const seen = []; const watch = setInterval(() => seen.push([chest().system.locked, opened()]), 20);
      const answer = await requestUnlock(source(), t, "pick");
      await wait(1500); clearInterval(watch);
      return { before, answer, locked: chest().system.locked, after: opened(), fired: trap().triggeredAt !== null };`);
    ctx.expect(lock?.before && lock.answer?.ok && lock.answer.fired && !lock.locked && !lock.after && lock.fired, `locked: unlocked, the trap goes off, the window closes (${tell(lock)})`);
    a = await open();
    ctx.expect(a?.shown, `locked: the next try opens it (${tell(a)})`);

    // 5. The trap fails.
    await reset();
    await gm(`const act = fromUuidSync(args.trapActor).items.contents[0].system.activities.contents[0];
      globalThis.dloUse = act; act.use = async () => { throw new Error("test failure"); }; return true;`);
    a = await open(); b = await open();
    await gm(`delete globalThis.dloUse?.use; delete globalThis.dloUse; return true;`);
    ctx.expect(shut(a) && b?.shown, `the trap fails while played: the next try opens the chest (${tell([a, b])})`);

    // 6. A combat running.
    await gm(`const combat = await Combat.implementation.create({ scene: scene.id });
      await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: scene.id, initiative: 10 }]);
      await combat.activate(); await combat.startCombat(); return true;`);
    await reset();
    a = await open(); b = await open();
    ctx.expect(shut(a) && a.fired && a.lost > 0 && b?.shown, `in combat: struck at once, closed, the next try opens it (${tell([a, b])})`);
    await reset();
    const byHand = await gm(`
      const { gmFire } = await import(S + "runtime/traps.mjs"); const { pickOpen } = await import(S + "runtime/pick.mjs");
      const hero = scene.tokens.get(args.token), hp = () => hero.actor.system.attributes.hp.value, was = hp();
      const run = gmFire(chest());
      for ( let i = 0; i < 50 && !pickOpen(); i++ ) await wait(100);
      const out = { asked: pickOpen(), armed: trap().armed };
      const p = canvas.clientCoordinatesFromCanvas(hero.object.center);
      canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button: 0, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true }));
      out.fired = await run; await wait(2500);
      return { ...out, lost: was - hp(), after: trap().armed };`);
    const after = await open();
    ctx.expect(byHand?.asked && byHand.armed && byHand.fired && byHand.lost > 0 && !byHand.after, `set off by hand: the creature clicked is struck, no window (${tell(byHand)})`);
    ctx.expect(after?.shown, `then it opens (${tell(after)})`);

    // 7. No combat: the trap strikes at once.
    await gm(`for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      if ( game.paused ) await game.togglePause(false, { broadcast: true }); await wait(500); return true;`);
    await reset();
    const dialogs = known => gm(`return [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2))
      .map(a => a.id + " " + a.title).filter(d => !args.known.includes(d));`, { known });
    const before = await dialogs([]);   // another module's window can stand open on the bench since the world was loaded
    ctx.log(`dialogs already open: ${tell(before)}`);
    a = await open();
    const calm = await gm(`return { combats: game.combats.filter(c => c.scene?.id === scene.id).length, paused: game.paused };`);
    calm.windows = await dialogs(before);
    b = await open();
    ctx.expect(shut(a) && a.fired && a.lost > 0 && calm?.combats === 0 && !calm.paused && !calm.windows.length, `out of combat: struck at once, no combat, no pause, no window (${tell([a, calm])})`);
    ctx.expect(b?.shown && !b.lost, `out of combat: the next try opens it (${tell(b)})`);

    // 8. The GM, no token in hand.
    await reset();
    const master = await gm(`canvas.tokens.releaseAll(); await openSource(source(), null); await wait(800); const r = { shown: opened(), armed: trap().armed }; await closeAll(); return r;`);
    ctx.expect(master?.shown && master.armed, `a GM with no token in hand: opens, nothing goes off (${tell(master)})`);
  }
};
