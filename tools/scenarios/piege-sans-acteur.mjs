/**
 * TRP-111, TRP-112: a saved trap always does something sensible. GM and player clients, a chest on a temporary scene:
 *  1. « Trap this chest » then « Save » with no trap chosen: a window gives the reason; « Choose a trap » goes back to the settings;
 *     « Save anyway » keeps the trap out of play, its window and its menu entry say why; a trap chosen and saved puts it in play;
 *  2. a trap in play with nothing to play (no actor, actor gone, actor without activity), the chest opened by the player: the chest
 *     opens, the trap keeps its state, the GMs get one private message whose button opens the settings, no warning in the console;
 *  3. a compendium trap actor: played by one world copy, made in the trap actors' folder; the player's token is damaged; two traps at
 *     once share it; an actor imported by hand from the same entry, under another name, is reused.
 * Everything is found by id. Restored: the setting, the viewed scene; the test scene, actors, stores and combats are deleted.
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
  const advanced = game.settings.get("darsh-loot", "advancedTraps");
  await game.settings.set("darsh-loot", "advancedTraps", false);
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
  return { advanced, previous, scene: scene.id, user: user.id, hero: hero.id, token: token.id, chest: region.behaviors.contents[0].uuid };`;

const CLEAN = `
  await game.settings.set("darsh-loot", "advancedTraps", args.advanced);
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
  name: "loot — TRP-111, TRP-112: a trap with nothing to play, a trap from a compendium",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(SETUP, { title: "DAS Loot — trap with nothing to play (test)" }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.chest, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(CLEAN + `
      if ( args.pack ) await game.packs.get(args.pack)?.deleteCompendium();
      return true;`));
    const there = await ctx.asPlayer(VIEW, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;
    s.good = await gm(`return (await Actor.create({ name: "DAS dart trap", type: "npc", flags: { "darsh-loot": { test: true } }, items: [args.DART] })).uuid;`, { DART });

    // 1. « Save » with no trap chosen.
    const ask = `const { createAndOpen } = await import(S + "runtime/trap-gesture.mjs");
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
      const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
      const editor = () => TrapEditor.open.get(args.chest);
      const dialog = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="hold"]'));
      const save = async action => { const p = editor().submit(); const d = await until(dialog); const text = d?.element.textContent ?? ""; d?.element.querySelector('button[data-action="' + action + '"]')?.click(); await p; await wait(500);
        return { asked: !!d, text: text.includes(game.i18n.localize("DLO.TrapEditor.NoTrap.Text")) }; };
      const look = () => ({ masked: trap().masked, enabled: trap().enabled, actor: trap().actor, flag: chest().getFlag("darsh-loot", "noTrapOut") ?? null, window: !!editor()?.rendered });
      const label = () => { canvas.tokens.releaseAll(); return game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 550, y: 450 }).map(e => e.label).includes(game.i18n.localize("DLO.TrapMenu.ConfigureNoTrap")); };`;
    const first = await gm(ask + `
      await createAndOpen({ carrier: chest() }); await until(() => editor()?.rendered);
      const back = { ...(await save("back")), ...look() };
      const hold = { ...(await save("hold")), ...look(), label: label() };
      openTrapEditor(chest()); await until(() => editor()?.rendered); await wait(300);
      const notice = editor().element.querySelector(".dlo-trap-none")?.textContent.includes(game.i18n.localize("DLO.TrapEditor.NoTrap.HintOut")) === true;
      editor().draft = { ...editor().draft, actor: args.good };
      await editor().submit(); await wait(500);
      return { back, hold, notice, chosen: { ...look(), label: label() } };`);
    ctx.expect(first?.back.asked && first.back.text && first.back.window && first.back.masked, `« Save » with no trap chosen: the reason; back to the settings, nothing closed (${JSON.stringify(first?.back)})`);
    ctx.expect(first?.hold.asked && !first.hold.window && first.hold.masked === true && first.hold.enabled && first.hold.label, `« Save anyway »: kept out of play, its menu entry says why (${JSON.stringify(first?.hold)})`);
    ctx.expect(first?.notice, "its window says why it is out of play");
    ctx.expect(first?.chosen.masked === false && first.chosen.actor === s.good && !first.chosen.flag && !first.chosen.label, `a trap chosen and saved: in play (${JSON.stringify(first?.chosen)})`);

    // 2. Nothing to play.
    s.empty = await gm(`return (await Actor.create({ name: "DAS empty trap", type: "npc", flags: { "darsh-loot": { test: true } } })).uuid;`);
    for ( const [what, actor] of [["no trap chosen", null], ["actor gone", "Actor.dasTestNoActor00"], ["actor without activity", s.empty]] ) {
      const known = await gm(`
        await chest().update({ "system.trap": { actor: args.actor, activity: "", armed: true, disarmed: false, triggeredAt: null, masked: false, hidden: { found: false, passive: 0 } } });
        const w = globalThis.dloWarns = { list: [], was: console.warn };
        console.warn = (...a) => { if ( String(a[0]).startsWith("darsh-loot") ) w.list.push(a.join(" ")); return w.was.apply(console, a); };
        return game.messages.contents.map(m => m.id);`, { actor });
      const p = await player(`await openSource(source(), scene.tokens.get(args.token)); await wait(1200); const r = opened(); await closeAll(); return r;`);
      const after = await gm(`
        const w = globalThis.dloWarns; console.warn = w.was; delete globalThis.dloWarns;
        const fresh = game.messages.contents.filter(m => !args.known.includes(m.id) && m.getFlag("darsh-loot", "trapSettings"));
        const gms = game.users.filter(u => u.isGM).map(u => u.id).sort().join();
        const html = fresh[0] ? await fresh[0].renderHTML() : null;
        html?.querySelector("button.dlo-trap-open")?.click();
        const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
        const app = await until(() => TrapEditor.open.get(args.chest)?.rendered && TrapEditor.open.get(args.chest), 4000);
        await app?.close();
        return { messages: fresh.length, right: [...(fresh[0]?.whisper ?? [])].sort().join() === gms, settings: !!app, warns: w.list,
          armed: trap().armed, disarmed: trap().disarmed, found: trap().hidden.found };`, { known });
      // The same trap is reported once per half-minute: waited for before the next case.
      ctx.expect(p === true, `${what}: the chest opens at the player's`);
      ctx.expect(after?.armed && !after.disarmed && !after.found && !after.warns.length, `${what}: the trap keeps its state, no console warning (${JSON.stringify(after)})`);
      ctx.expect(after?.messages === 1 && after.right && after.settings, `${what}: one private message to the GMs, its button opens the settings (${JSON.stringify(after)})`);
      await new Promise(r => setTimeout(r, 30500));
    }

    // 2b. Disarming it fails: a failure, not « it goes off ».
    const failed = await player(`return game.users.activeGM.query("darsh-loot.disarm", { behavior: args.chest, looter: scene.tokens.get(args.token).uuid, total: 0 }, { timeout: 15000 });`,
      { ready: await gm(`await chest().update({ "system.trap.failure": "trigger", "system.trap.hidden.found": true, "system.trap.disarmDc": 10 }); await wait(500); return true;`) });
    const still = await gm(`return trap().armed;`);
    ctx.expect(failed?.fired === false && still === true, `a failed disarm of a trap with nothing to play: failed, it does not go off (${JSON.stringify([failed, still])})`);

    // 3. A compendium trap actor.
    Object.assign(s, await gm(`
      const pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ label: "DAS test traps", type: "Actor" });
      const actor = await Actor.create({ name: "DAS pack trap", type: "npc", flags: { "darsh-loot": { test: true } }, items: [args.DART] }, { pack: pack.collection });
      const [r2] = await scene.createEmbeddedDocuments("Region", [{ name: "Second chest", shapes: [{ type: "rectangle", x: 400, y: 600, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Second chest", system: { trap: { enabled: true, actor: actor.uuid } } }] }]);
      await chest().update({ "system.trap": { actor: actor.uuid, armed: true, disarmed: false, triggeredAt: null } });
      return { pack: pack.collection, packed: actor.uuid, second: r2.behaviors.contents[0].uuid };`, { DART }));
    const COPIES = `const copies = () => game.actors.filter(a => a._stats.compendiumSource === args.packed);
      const hp = () => game.actors.get(args.hero).system.attributes.hp.value;
      const fire = async uuids => { const { springTrap, resetTrap } = await import(S + "runtime/traps.mjs"); for ( const u of uuids ) await resetTrap(fromUuidSync(u));
        const before = hp(); const fired = await Promise.all(uuids.map(u => springTrap(fromUuidSync(u), scene.tokens.get(args.token), "open"))); await until(() => hp() < before, 8000); await wait(500); return { fired, lost: before - hp() }; };`;
    const packed = await gm(COPIES + `
      const start = copies().length, r = await fire([args.chest, args.second]);
      const [c] = copies();
      return { start, ...r, copies: copies().length, folder: !!c?.folder?.getFlag("darsh-loot", "trapActors"), trap: trap().actor === args.packed };`);
    ctx.expect(packed?.start === 0 && packed.copies === 1 && packed.folder && packed.trap && packed.fired.every(Boolean),
      `two traps at once on a compendium actor: one world copy, in the trap actors' folder, the traps unchanged (${JSON.stringify(packed)})`);
    ctx.expect(packed?.lost > 0, `the opener is damaged (${JSON.stringify(packed)})`);
    const again = await gm(COPIES + `const r = await fire([args.chest]); return { ...r, copies: copies().length };`);
    ctx.expect(again?.copies === 1 && again.lost > 0, `fired again: the same copy (${JSON.stringify(again)})`);
    const byHand = await gm(COPIES + `
      await Actor.deleteDocuments(copies().map(a => a.id));
      const mine = await game.actors.importFromCompendium(game.packs.get(args.pack), args.packed.split(".").pop(), { name: "Renamed by the GM" });
      const r = await fire([args.chest]);
      return { ...r, copies: copies().map(a => a.name), same: copies()[0]?.id === mine.id };`);
    ctx.expect(byHand?.same && byHand.copies.length === 1 && byHand.lost > 0, `an actor already imported from the same entry is reused, whatever its name (${JSON.stringify(byHand)})`);
  }
};
