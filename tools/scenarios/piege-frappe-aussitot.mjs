/**
 * TRP-151, TRP-166, TRP-32: a trap set off by a real PLAYER client, whose own token walks into its square.
 *  1. out of combat: it strikes at once. No combat, no pause, no GM's window, nobody Surprised; the damage is applied; what the player's
 *     chat and notices show is recorded;
 *  2. in a running combat: the same, struck at once, no window; the turn order untouched, no line for the trap in the tracker;
 *  3. in that combat, the GM's own « Set off the trap » (the menu's entry): the GM's window, nothing struck and no window at the player's
 *     until « Launch the trap ».
 * Restored: the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
  const hero = () => scene.tokens.get(args.token);
  const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
  const here = () => game.combats.filter(c => c.scene?.id === args.scene);
  const windowed = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList.contains("dlo-trap-window"));
  const world = () => ({ hp: hp(), combats: here().length, paused: game.paused, window: !!windowed(), surprised: hero().actor.statuses.has("surprised"),
    order: here()[0]?.turns.map(t => t.name) ?? null, round: here()[0]?.round ?? null, turn: here()[0]?.turn ?? null });`;

/** One activity: 5 damage, no roll to make, no save. */
const DART = { name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

/** The player walks into the trap; what this client saw in the next seconds. */
const WALK = `
  const plain = text => String(text ?? "").replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").trim();
  const known = new Set(game.messages.keys()), windows = new Set(foundry.applications.instances.keys()), notices = [];
  const own = ui.notifications.notify;
  ui.notifications.notify = function(m, ...rest) { notices.push(plain(m)); return own.call(this, m, ...rest); };
  try { await hero().move({ x: 600, y: 400, action: "walk" }); await wait(5000); }
  finally { delete ui.notifications.notify; if ( ui.notifications.notify !== own ) ui.notifications.notify = own; }
  const chat = [];
  for ( const m of game.messages.filter(m => !known.has(m.id) && m.visible) ) {
    const html = document.querySelector('.chat-log [data-message-id="' + m.id + '"]') ?? await m.renderHTML();
    chat.push([m.type, plain(html.querySelector(".message-sender")?.textContent), plain(html.querySelector(".message-content")?.textContent).slice(0, 160)].join(" | "));
  }
  return { gm: game.user.isGM, x: hero().x, ...world(), notices, chat,
    opened: [...foundry.applications.instances].filter(([id, a]) => !windows.has(id) && a.rendered).map(([, a]) => a.constructor.name + ": " + a.title) };`;

export default {
  name: "loot — TRP-151: TRP-166: a trap set off by a player strikes at once, in a combat too; only the GM's « Set off » opens the GM's window",
  players: true,

  async run(ctx) {
    const s = {}, show = value => JSON.stringify(value);
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = code => ctx.asPlayer(TOOLS + code, s);
    Object.assign(s, (await ctx.call("run-script", { code: `
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const scene = await Scene.create({ name: "DAS Loot — strikes at once (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const hero = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { hp: { value: 200, max: 200 }, movement: { walk: 30 } } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, disposition: 1, x: 300, y: 400 }]);
      const trap = await Actor.create({ name: "DAS dart trap", type: "npc", flags: TEST, items: [args.DART] });
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS trap square", flags: TEST, shapes: [{ type: "rectangle", x: 600, y: 400, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.trap", name: "DAS trap square", system: { actor: trap.uuid, rearm: "gm", hidden: { enabled: true, dc: 30, passive: 0 } } }] }]);
      return { previous, paused, scene: scene.id, hero: hero.id, token: token.id, trap: region.behaviors.contents[0].uuid };`, args: { DART }, waitMs: 30000 }))?.result);
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    if ( !ctx.expect(!!s.trap, `the test scene is ready (${show(s)})`) ) return;
    ctx.restore(() => gm(`
      await windowed()?.close();
      for ( const c of here() ) await c.delete();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
      if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
      return true;`));
    const there = await ctx.asPlayer(`
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.token)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${show(there)})`) ) return;

    // 1. Out of combat.
    const seen = await player(WALK);
    const calm = await gm(`await until(() => hp() < 200, 5000); await wait(1000); return { ...world(), armed: fromUuidSync(args.trap).system.armed };`);
    ctx.log(`out of combat: ${show({ seen, calm })}`);
    ctx.expect(calm.armed === false && calm.hp === 195, `out of combat: it goes off and the damage is applied (${show(calm)})`);
    ctx.expect(calm.combats === 0 && !calm.paused && !calm.window && !calm.surprised, "no combat, no pause, no GM's window, nobody Surprised");
    ctx.expect(!seen.gm && seen.hp === 195 && seen.combats === 0 && !seen.paused && !seen.surprised, "the player's client says the same");
    ctx.expect(seen.chat.length > 0 && !seen.opened.length, `the player reads it in the chat, no window opens (${show([seen.chat, seen.opened])})`);

    // 2. In a running combat.
    await gm(`
      const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      await resetTrap(fromUuidSync(args.trap));
      await hero().update({ x: 300, y: 400 }, { animate: false, teleport: true });
      await game.actors.get(args.hero).update({ "system.attributes.hp.value": 200 });
      const c = await Combat.implementation.create({ scene: scene.id });
      await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: scene.id, initiative: 10 }]);
      await c.activate(); await c.startCombat(); await wait(1000); return true;`);
    const seen2 = await player(WALK);
    const fight = await gm(`await until(() => hp() < 200, 5000); await wait(1000); return world();`);
    ctx.log(`in combat: ${show({ seen2, fight })}`);
    const untouched = w => (w.combats === 1) && (w.order?.join() === "DAS trap walker") && (w.round === 1) && (w.turn === 0) && !w.paused && !w.surprised;
    ctx.expect(fight.hp === 195 && !fight.window, `in combat: the damage at once, no GM's window (${show(fight)})`);
    ctx.expect(untouched(fight) && untouched(seen2), "the turn order untouched, no line for the trap, no pause, not Surprised (GM and player)");
    ctx.expect(seen2.hp === 195 && seen2.chat.length > 0 && !seen2.opened.length, `the player reads it in the chat, no window (${show([seen2.chat, seen2.opened])})`);

    // 3. The GM's own « Set off », the walker still standing in the square.
    const asked = await gm(`
      const { gmTrapEntries } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      const entry = gmTrapEntries(fromUuidSync(args.trap)).find(e => e.label === game.i18n.localize("DLO.TrapMenu.Fire"));
      await entry?.run(new Event("click")); await until(windowed, 5000); await wait(1500); return { entry: !!entry, ...world() };`);
    const meanwhile = await player(`return { ...world(), dialogs: [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2)).map(a => a.title) };`);
    ctx.expect(asked.entry && asked.window && asked.hp === 195 && untouched(asked), `« Set off »: the GM's window, nothing struck yet (${show(asked)})`);
    ctx.expect(meanwhile.hp === 195 && !meanwhile.window && !meanwhile.dialogs.length, `the player meanwhile: not hurt, no window (${show(meanwhile)})`);
    if ( !asked.window ) return;
    const struck = await gm(`windowed().element.querySelector('button[data-action="fire"]')?.click();
      await until(() => hp() < 195, 15000); await wait(1000); return world();`);
    ctx.expect(struck.hp === 190 && !struck.window && untouched(struck), `launched: struck, still no line in the tracker (${show(struck)})`);
  }
};
