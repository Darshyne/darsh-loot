/**
 * TRP-159: a trap that acts each round, its line in the combat tracker, the GM's side and a real PLAYER client's.
 *  1. a combat starts on a scene holding one, hidden, and an ordinary trap: one line, for the GM alone; nothing of it at the player's;
 *  2. its turn, nobody in its squares: nothing said, still hidden, the turn passes;
 *  3. the player walks in: struck at once, still armed though it never rearms, the line shows its name at the player's;
 *  4. its turn: whoever stands there is struck, no window, the turn passes;
 *  5. disarmed: no line on either side; rearmed, out of play and back, the setting ticked on the ordinary trap, a token deleted;
 *  6. the combat ends: nothing left. The next one starts with the walker already on the trap: struck once in round 1, the turn untouched;
 *     a trap gone off for good out of combat has no line.
 * Restored: the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const NAME = "DAS whirling blades", SPRUNG = "icons/environment/traps/saw-steel.webp";
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const NAME = "${NAME}";
  const scene = game.scenes.get(args.scene), trap = () => scene.tokens.get(args.trap), plain = () => scene.tokens.get(args.plain);
  const hero = () => scene.tokens.get(args.token);
  const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
  const combat = () => game.combats.find(c => c.scene?.id === args.scene) ?? null;
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2));
  globalThis.dasStanding ??= dialogs().map(a => a.id);
  // Everything on this screen that names the trap: the tracker, the strip, a banner, the chat.
  const named = () => [...document.querySelectorAll("body *")].filter(e => !e.children.length && !["SCRIPT", "STYLE"].includes(e.tagName)
    && ((e.textContent + (e.getAttribute("alt") ?? "") + (e.dataset?.tooltip ?? "")).includes(NAME))).map(e => (e.closest("[id]")?.id ?? "") + "/" + e.className);
  const look = await import("/modules/darsh-loot/scripts/runtime/trap-token-look.mjs");
  const world = () => { const c = combat(); return { hp: hp(), round: c?.round ?? null, now: c?.combatant?.name ?? null, window: !!dialogs().find(a => !globalThis.dasStanding.includes(a.id)),
    lines: c?.turns.filter(t => !t.tokenId).map(t => ({ name: t.name, init: t.initiative, hidden: t.hidden, visible: t.visible })) ?? [], named: named(), messages: game.messages.size,
    img: c?.turns.find(t => !t.tokenId)?.img ?? null, own: look.trapLookState(trap().object).own,
    armed: trap()?.getFlag("darsh-loot", "trap")?.armed ?? null }; };
  const states = () => import("/modules/darsh-loot/scripts/runtime/trap-token-state.mjs");
  const state = async (token, id) => { const m = await states(); await m.setTrapState(m.tokenTrap(token), id); await wait(700); return world(); };`;

/** One activity: 5 damage, no roll to make, no save. */
const DART = { name: "Blades", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["slashing"] }] } } } } };

export default {
  name: "loot — TRP-159: a trap that acts each round has one line in the tracker while it is active, the GM's alone until it is spotted",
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
      const scene = await Scene.create({ name: "DAS Loot — acts each round (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const hero = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { hp: { value: 200, max: 200 }, movement: { walk: 30 } } } });
      const actor = await Actor.create({ name: args.NAME, type: "npc", flags: TEST, items: [args.DART] });
      const flags = extra => ({ "darsh-loot": { test: true, trap: { enabled: true, effectOn: "cells", rearm: "never", initiative: 15, armed: true, hidden: { enabled: true, dc: 30, passive: 0 }, ...extra } } });
      const made = await scene.createEmbeddedDocuments("Token", [
        { name: hero.name, actorId: hero.id, actorLink: true, disposition: 1, x: 300, y: 400 },
        { name: args.NAME, actorId: actor.id, x: 600, y: 400, flags: flags({ eachRound: true, images: { sprung: args.SPRUNG } }) },
        { name: "DAS plain trap", actorId: actor.id, x: 1200, y: 800, flags: flags({}) }]);
      await new Promise(r => setTimeout(r, 1500));
      // By name: the documents do not always come back in the order they were asked in.
      const [token, trap, plain] = [hero.name, args.NAME, "DAS plain trap"].map(name => made.find(t => t.name === name));
      return { order: made.map(t => t.name), previous, paused, scene: scene.id, hero: hero.id, token: token.id, trap: trap.id, plain: plain.id };`, args: { DART, NAME, SPRUNG }, waitMs: 30000 }))?.result);
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    if ( !ctx.expect(!!s.trap, `the test scene is ready (${show(s)})`) ) return;
    ctx.restore(() => gm(`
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
      // Whatever names the trap on the player's screen, even for a moment, from now until it is spotted.
      const NAME = ${JSON.stringify(NAME)};
      globalThis.dasSeen = [];
      globalThis.dasWatch = new MutationObserver(() => { if ( document.body.textContent.includes(NAME) ) globalThis.dasSeen.push(Date.now()); });
      globalThis.dasWatch.observe(document.body, { childList: true, subtree: true, characterData: true });
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${show(there)})`) ) return;

    const START = `
      const c = await Combat.implementation.create({ scene: scene.id });
      await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: scene.id, initiative: 10 }]);
      await c.activate(); await c.startCombat(); await wait(2500); return world();`;
    const one = (w, hidden) => (w.lines.length === 1) && (w.lines[0].name === NAME) && (w.lines[0].hidden === hidden);

    // 1. The combat starts.
    const start = await gm(START), unseen = await player("return world();");
    ctx.log(`started: ${show({ start, unseen })}`);
    ctx.expect(one(start, true) && (start.lines[0].init === 15) && (start.named.length > 0), `the GM: one line, hidden, at 15, none for the ordinary trap (${show(start)})`);
    ctx.expect((start.now === "DAS trap walker") && (start.round === 1) && (start.hp === 200), "the turn is the walker's, nobody struck");
    ctx.expect(!unseen.named.length && unseen.lines.every(l => !l.visible), `the player: nothing names it (${show(unseen)})`);

    // 2. Its turn, nobody there.
    const nobody = await gm(`await combat().nextTurn(); await until(() => (combat().round === 2) && (combat().combatant?.name === "DAS trap walker"), 8000); await wait(500); return world();`);
    ctx.expect((nobody.round === 2) && (nobody.now === "DAS trap walker") && one(nobody, true), `nobody in it: its turn passes, still hidden (${show(nobody)})`);
    ctx.expect((nobody.hp === 200) && (nobody.messages === start.messages), "and nothing is said nor struck");
    const seen = await player(`await wait(500); globalThis.dasWatch.disconnect(); return { ...world(), times: globalThis.dasSeen.length };`);
    ctx.expect(!seen.times && !seen.named.length, `the player's screen never named it, not even at its turn (${show(seen)})`);

    // 3. The player walks in.
    const walked = await player(`await hero().move({ x: 600, y: 400, action: "walk" }); await until(() => hp() < 200, 8000); await wait(1500); return world();`);
    const after = await gm("return world();");
    ctx.log(`walked in: ${show({ walked, after })}`);
    ctx.expect((after.hp === 195) && (after.armed === true) && !after.window, `struck at once, still armed, no window (${show(after)})`);
    ctx.expect(one(after, false) && one(walked, false) && walked.lines[0].visible && (walked.named.length > 0), "the same line now shows its name, at the player's too");

    // TRP-211: « gone off » from its first strike until its line leaves the tracker, on the token and on its line.
    ctx.expect(!nobody.own && (nobody.img !== SPRUNG) && [after, walked].every(w => (w.own === SPRUNG) && (w.img === SPRUNG)), `struck: its « gone off » image, on the scene and in the tracker, both sides (${show([nobody.own, nobody.img, after.img, walked.own])})`);

    // 4. Its turn, the walker still there.
    const turn = await gm(`await combat().nextTurn(); await until(() => (combat().round === 3) && (combat().combatant?.name === "DAS trap walker") && (hp() < 195), 10000); await wait(500); return world();`);
    ctx.expect((turn.hp === 190) && (turn.round === 3) && (turn.now === "DAS trap walker") && !turn.window, `at its turn it strikes who stands there, and passes (${show(turn)})`);
    ctx.expect(one(turn, false) && turn.armed, "it stays armed, one line");

    // 5. What takes the line away, and brings it back.
    const off = await gm(`return state(trap(), "disarmed");`), offPlayer = await player("return world();");
    ctx.expect(!off.lines.length && !offPlayer.lines.length, `disarmed: no line, GM and player (${show([off.lines, offPlayer.lines])})`);
    const again = await gm(`const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs"); await resetTrap(trap()); await wait(700); return world();`);
    ctx.expect((again.lines.length === 1) && !again.own && (again.img !== SPRUNG), `rearmed in the combat: its line is back, with its own image (${show(again.lines)})`);
    const removed = await gm(`return state(trap(), "out");`), back = await gm(`return state(trap(), "hidden");`);
    ctx.expect(!removed.lines.length && one(back, true), `out of play: none; hidden again: back, the GM's alone (${show([removed.lines, back.lines])})`);
    const ticked = await gm(`await plain().update({ "flags.darsh-loot.trap.eachRound": true, "flags.darsh-loot.trap.initiative": 3 }); await wait(700); return world();`);
    ctx.expect((ticked.lines.length === 2) && ticked.lines.some(l => l.init === 3), `the setting ticked on the other trap in the combat: a second line, at 3 (${show(ticked.lines)})`);
    const deleted = await gm(`await plain().delete({ dloTrapDelete: true }); await wait(700); return world();`);
    ctx.expect(deleted.lines.length === 1, "its token deleted: its line goes");

    // 6. The end, and the next combat.
    const ended = await gm(`await combat().delete(); await wait(700); return { combat: !!combat(), armed: trap().getFlag("darsh-loot", "trap").armed, own: look.trapLookState(trap().object).own, hp: hp() };`);
    ctx.expect(!ended.combat && ended.armed && !ended.own, `the combat over, nothing left, the trap armed (${show(ended)})`);
    const first = await gm(START);
    ctx.expect((first.hp === ended.hp - 5) && (first.round === 1) && (first.now === "DAS trap walker") && one(first, false),
      `the next one, the walker on the trap: struck once in round 1, the turn is the walker's (${show(first)})`);
    const spent = await gm(`await combat().delete(); await wait(500);
      await trap().update({ "flags.darsh-loot.trap.armed": false }); await wait(500);
      ${START}`);
    ctx.expect(!spent.lines.length && (spent.hp === first.hp), `gone off for good before the combat: no line, no strike (${show(spent)})`);
  }
};
