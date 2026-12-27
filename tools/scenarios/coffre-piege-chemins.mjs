/**
 * TRP-113, the review of 2026-12-22: nothing gets into a chest while its trap is being played, whatever the path. A real player client
 * and the GM's, whose window with a token in hand stands for a second player's:
 *  1. trap on « pick » and « open », a combat running: a failed pick sets it off and the GM's window waits; the next pick succeeds: unlocked,
 *     closed; a direct take, share or deposit is refused; the GM is asked, « Open anyway » opens it for everyone, the GMs are told once,
 *     and it stays open to all while that window is still open;
 *  2. two unlocks at once: both find it closed, then it opens;
 *  3. a content window open on another client closes when the trap goes off;
 *  4. an activity that never ends: the GM's right-click entry frees the chest;
 *     (4b) the trap taken out of play meanwhile frees it too; (4c) the GMs' own requests are refused to a player;
 *  5. rearming at once: the GM's reset ends the pass; set off twice at the same world time, by two openers: the first one's window closes;
 *  6. free mode, an unlinked token of the assigned character: it takes the trap, the chest stays closed, a take is refused;
 *  7. the GM's page reloaded while the trap's window is open: the chest opens.
 * Everything is found by id. Restored: the settings, the viewed scene, the player's character; the test documents are deleted.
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
  // A client that has just joined may receive the new scene a moment later.
  for ( let i = 0; (i < 100) && !game.scenes.has(args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
  const scene = game.scenes.get(args.scene); await scene.view();
  for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
  return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`;

/** The trap's activity, at the GM's, replaced: `slow` ends after 6 s, `stuck` never. */
const PLAY = `const act = fromUuidSync(args.trapActor).items.contents[0].system.activities.contents[0];
  if ( args.play === "real" ) delete act.use;
  else act.use = () => new Promise(r => { if ( args.play === "slow" ) setTimeout(r, 6000); });
  return true;`;

export default {
  name: "loot — TRP-113: a chest held closed by its trap, by every path (locks, takes, other windows, free mode, reload)",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(SETUP, { title: "DAS Loot — a chest held closed (test)" }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.chest, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    s.character = await gm(`return game.users.get(args.user).character?.id ?? null;`);
    s.deposits = await gm(`return game.settings.get("darsh-loot", "playerDeposit");`);
    ctx.restore(() => gm(`await game.users.get(args.user).update({ character: args.character }); await game.settings.set("darsh-loot", "playerDeposit", args.deposits);` + CLEAN + "return true;"));
    const there = await ctx.asPlayer(VIEW, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;
    Object.assign(s, await gm(`
      const trapActor = (await Actor.create({ name: "DAS dart trap", type: "npc", flags: { "darsh-loot": { test: true } }, items: [args.DART] })).uuid;
      const other = await Actor.create({ name: "DAS second opener", type: "character", flags: { "darsh-loot": { test: true } }, system: { attributes: { hp: { value: 200, max: 200 } } } });
      const [t] = await scene.createEmbeddedDocuments("Token", [{ name: other.name, actorId: other.id, actorLink: true, x: 600, y: 400 }]);
      await game.settings.set("darsh-loot", "playerDeposit", "marked");
      await chest().update({ "system.trap.masked": true, "system.deposit": true });
      const { ensureContainer } = await import(S + "runtime/containers.mjs");
      await ensureContainer(chest());
      const store = await until(() => fromUuidSync(chest().system.actor ?? "", { strict: false }));
      await store.createEmbeddedDocuments("Item", [{ name: "DAS test lantern", type: "loot" }]);
      return { trapActor, second: t.id, item: store.items.contents[0].id };`, { DART }));
    const tell = r => JSON.stringify(r);

    const reset = (changes={}, locked=false) => gm(`
      const { resetTrap } = await import(S + "runtime/traps.mjs");
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      await closeAll();
      await chest().update({ "system.locked": args.locked, "system.dc": 10, "system.trap": { enabled: true, actor: args.trapActor, activity: "", trigger: "open", rearm: "never", delay: 0,
        masked: false, hidden: { enabled: true, passive: 0 }, ...args.changes } });
      await resetTrap(chest());
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await wait(500); return true;`, { changes, locked });
    const play = how => gm(PLAY, { play: how });
    /** A combat on this scene, the second opener alone in it: a trap that goes off then waits for the GM's window. */
    const fight = () => gm(`const c = await Combat.implementation.create({ scene: scene.id });
      await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.second, sceneId: scene.id, initiative: 10 }]);
      await c.activate(); await c.startCombat(); await wait(500); return true;`);
    const ASK = `const ask = async (name, payload) => { try { return { ok: await game.users.activeGM.query("darsh-loot." + name, { source: { kind: "container", uuid: args.chest },
        looter: scene.tokens.get(args.token)?.uuid ?? null, ...payload }, { timeout: 15000 }) }; } catch(err) { return { refused: err.message }; } };
      const still = game.i18n.localize("DLO.TrappedTrap.StillPlaying").split("{name}")[1];
      const held = r => !!r.refused?.includes(still);`;
    const open = () => player(`
      const watch = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100);
      const hp = game.actors.get(args.hero).system.attributes.hp.value;
      const done = await Promise.race([openSource(source(), scene.tokens.get(args.token)).then(() => true), wait(12000).then(() => false)]);
      await wait(1500); clearInterval(watch);
      const r = { shown: opened(), done, lost: hp - game.actors.get(args.hero).system.attributes.hp.value, armed: trap().armed };
      await closeAll(); return r;`);
    const shut = r => !!r && r.done && !r.shown;

    // 1. A failed pick, then a good one, while the GM's window is open.
    await reset({ trigger: "both" }, true);
    await fight();
    const picks = await player(ASK + `
      await openSource(source(), scene.tokens.get(args.token)); await wait(500);
      const before = opened();
      const fail = await ask("unlock", { method: "pick", total: 0 });
      await until(() => trap().triggeredAt !== null, 8000); await wait(1500);
      const kept = opened();   // still locked: the window shows its lock, no content
      const good = await ask("unlock", { method: "pick", total: 30 });
      await wait(1500);
      const r = { before, fail, kept, good, locked: chest().system.locked, shown: opened(),
        take: await ask("take", { itemIds: [args.item], coins: false }), share: await ask("shareCoins", {}), deposit: await ask("deposit", { coins: { gp: 1 } }) };
      return { ...r, held: [r.take, r.share, r.deposit].map(held) };`);
    ctx.expect(picks?.before && picks.fail.ok?.ok === false && picks.good.ok?.ok && picks.good.ok.playing === true && !picks.locked && !picks.shown,
      `a failed pick sets it off, the next one unlocks the chest: it stays closed (${tell(picks)})`);
    ctx.expect(picks?.held.every(Boolean), `a direct take, share or deposit meanwhile is refused with the reason (${tell(picks?.held)})`);
    const forced = await gm(`
      const dialog = () => [...foundry.applications.instances.values()].find(a => a.rendered && (a.title === game.i18n.localize("DLO.TrappedTrap.ReleaseTitle")));
      const go = async action => { const p = openSource(source(), scene.tokens.get(args.second)); const d = await until(dialog); d?.element.querySelector('button[data-action="' + action + '"]')?.click(); await p; await wait(800); return { asked: !!d, shown: opened() }; };
      const seen = [], info = ui.notifications.info; ui.notifications.info = function(m, ...rest) { seen.push(m); return info.call(this, m, ...rest); };
      const r = {}; try { r.no = await go("no"); r.yes = await go("yes"); } finally { ui.notifications.info = info; }
      r.told = seen.filter(m => m.includes(foundry.utils.escapeHTML(game.i18n.localize("DLO.TrappedTrap.ReleaseWhy")))).length; await closeAll(); return r;`);
    const freed = await open();
    ctx.expect(forced?.no.asked && !forced.no.shown && forced.yes.asked && forced.yes.shown, `the GM is asked: left closed, then opened anyway (${tell(forced)})`);
    ctx.expect(forced?.told === 1, `the GMs are told once that it was opened anyway (${tell(forced)})`);
    ctx.expect(freed?.shown, `once a GM opened it anyway, the player opens it too (${tell(freed)})`);
    const WINDOW = `const judge = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList.contains("dlo-trap-window"));`;
    const waits = await gm(WINDOW + `const c = game.combats.find(c => c.started && (c.scene?.id === scene.id)); return { window: !!judge(), combatants: c.combatants.size, round: c.round, turn: c.turn };`);
    const during = await open();
    await gm(WINDOW + `judge()?.element.querySelector('button[data-action="cancel"]')?.click(); await wait(800);
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete(); return true;`);
    ctx.expect(waits?.window && waits.combatants === 1 && waits.round === 1 && waits.turn === 0 && during?.shown, `the GM's window still open, the turn order untouched: the player still opens it (${tell([waits, during])})`);

    // 2. Two unlocks at once.
    await play("slow");
    await reset({}, true);
    const twice = await player(ASK + `
      await openSource(source(), scene.tokens.get(args.token)); await wait(500);
      const both = await Promise.all([ask("unlock", { method: "pick", total: 30 }), ask("unlock", { method: "pick", total: 30 })]);
      await wait(1000);
      return { both, shown: opened(), locked: chest().system.locked };`);
    await new Promise(r => setTimeout(r, 7000));
    const later = await open();
    ctx.expect(!twice?.shown && !twice?.locked && twice?.both.every(r => r.ok?.ok) && twice.both.filter(r => r.ok.fired).length === 1 && twice.both.filter(r => r.ok.playing).length === 1,
      `two unlocks at once: one sets it off, the other finds it still played, the chest stays closed (${tell(twice)})`);
    ctx.expect(later?.shown, `the trap over, it opens (${tell(later)})`);

    // 3. A window already open on another client.
    await reset({ masked: true });
    const other = await gm(`await openSource(source(), scene.tokens.get(args.second)); await wait(500); const r = opened(); await chest().update({ "system.trap.masked": false }); return r;`);
    const sprung = await open();
    const closed = await gm(`const r = !opened(); await closeAll(); return r;`);
    ctx.expect(other && shut(sprung) && closed, `a content window open elsewhere closes when the trap goes off (${tell([other, sprung, closed])})`);

    // 4. An activity that never ends.
    await play("stuck");
    await reset();
    const a = await open(), b = await open();
    const entry = await gm(`canvas.tokens.releaseAll();
      const e = game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 550, y: 450 }).find(e => e.label === game.i18n.localize("DLO.TrapMenu.Release"));
      await e?.run(); await wait(300); return !!e;`);
    const c = await open();
    await reset();
    const heldAgain = [await open(), await open()];
    await gm(`await chest().update({ "system.trap.masked": true }); await wait(500); return true;`);   // what its settings window writes
    const outOfPlay = await open();
    ctx.expect(heldAgain.every(shut) && outOfPlay?.shown && !outOfPlay.lost, `taken out of play while it is being played: the chest opens (${tell([heldAgain, outOfPlay])})`);
    await play("real");
    ctx.expect(shut(a) && shut(b) && entry && c?.shown, `an activity that never ends: closed, until the GM's right-click entry frees the chest (${tell([a, b, entry, c])})`);

    // 4c. What only a GM may ask: a player's request is refused, nothing happens.
    await reset();
    const asked = await player(ASK + `const r = {}; for ( const name of ["releaseTrap", "trapFire", "trapActorCopy"] ) r[name] = await ask(name, { target: args.chest, uuid: args.trapActor });
      return { refused: Object.values(r).every(x => x.refused?.includes(game.i18n.localize("DLO.TrapCreate.GmOnly"))), r, armed: trap().armed };`);
    ctx.expect(asked?.refused && asked.armed, `a player asking to release, set off or copy: refused (${tell(asked)})`);

    // 5. The pass ends with the GM's reset.
    await reset({ rearm: "time", delay: 0 });
    const first = await open();
    await gm(`const { resetTrap } = await import(S + "runtime/traps.mjs"); await resetTrap(chest()); await wait(500); return true;`);
    const again = await open();
    ctx.expect(shut(first) && first.lost > 0 && shut(again) && again.lost > 0, `set off, reset by the GM: the same character's next opening sets it off again (${tell([first, again])})`);

    // 5b. Set off, opened again by the same character who keeps the window; a second opener sets it off, at the same world time.
    await reset({ rearm: "time", delay: 0 });
    const setOff = await open();
    const answer = `const watch = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100); `;   // it is spotted by now: « open anyway »
    const keeps = await player(answer + `await openSource(source(), scene.tokens.get(args.token)); await wait(1000); clearInterval(watch); return { shown: opened(), at: trap().triggeredAt };`);
    const second = await gm(answer + `await Promise.race([openSource(source(), scene.tokens.get(args.second)), wait(12000)]); await wait(1500); clearInterval(watch); const r = { shown: opened(), at: trap().triggeredAt }; await closeAll(); return r;`);
    const kept = await player(`const r = opened(); await closeAll(); return r;`);
    ctx.expect(shut(setOff) && keeps?.shown && !second?.shown && second?.at === keeps.at && kept === false, `set off twice at the same world time: the window kept open closes (${tell([setOff, keeps, second, kept])})`);

    // 6. Free mode, an unlinked token.
    await play("slow");
    await gm(`await game.users.get(args.user).update({ character: args.hero }); await scene.setFlag("darsh-loot", "freeMode", "always");
      await scene.tokens.get(args.token).update({ actorLink: false }); await wait(500); return true;`);
    await reset({}, true);
    const free = await player(ASK + `
      const unlocked = await ask("unlock", { looter: null, method: "pick", total: 30 });
      await wait(700);
      const take = await ask("take", { looter: null, itemIds: [args.item], coins: false });
      const spring = await ask("freeSpring", { target: args.chest });
      return { unlocked, take, held: held(take), spring, locked: chest().system.locked, shown: opened() };`);
    ctx.expect(free?.unlocked.ok?.ok && free.unlocked.ok.fired === true && !free.locked && !free.shown && free.held && free.spring.ok?.playing === true,
      `free mode, unlinked token: the trap goes off on it, the chest unlocked but closed, a take refused (${tell(free)})`);
    await play("real");
    await gm(`await scene.unsetFlag("darsh-loot", "freeMode"); await scene.tokens.get(args.token).update({ actorLink: true }); await wait(500); return true;`);

    // 7. The GM's page reloaded while the trap's window is open.
    await reset();
    await fight();
    const waiting = [await open(), await open()];
    const before = await ctx.engine("status");
    await ctx.engine("reload").catch(() => {});
    let back = null;
    for ( const end = Date.now() + 120000; (Date.now() < end) && !back; ) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== before.bootedAt) ) back = now;
    }
    await new Promise(r => setTimeout(r, 3000));
    const reloaded = await open();
    ctx.expect(waiting.every(shut) && back && reloaded?.shown, `the GM's page reloaded while its window is open: the chest is not locked out (${tell([waiting, !!back, reloaded])})`);
  }
};
