/**
 * TRP-111, TRP-112: a saved trap always does something sensible. GM and player clients, a chest on a temporary scene:
 *  1. « Trap this chest » then « Save » with no trap chosen: a window gives the reason; « Choose a trap » goes back to the settings;
 *     « Save anyway » keeps the new trap out of play, its window and its menu entry say why; the window's box puts it in play as it is
 *     (a trap the GM narrates), and it stays in play when saved again; a trap chosen and saved puts one kept out in play;
 *  2. a trap in play with nothing to launch (no actor, actor gone, actor without activity), the chest opened by the player: it goes off
 *     as any other (found, spent, the chest closed until the next try), the GMs are told once, in a notification, and no
 *     message names the trap (a whisper reaches every client), no warning in the console; a failed disarm sets it off too;
 *  3. a compendium trap actor: played by one world copy, made in the trap actors' folder; the player's token is damaged; two traps at
 *     once share it; an actor imported by hand from the same entry, under another name, is reused.
 *  4. an empty compendium actor set off three times: no copy; two different ones at once: one folder;
 *  5. a hazard with nothing to launch: its card all the same, no damage claimed;  6. a trap out of play by the GM's own choice stays out;
 *  7. a zone trap with no actor holding back a tile and a core behavior: the player's token is stopped once, both are released, a second
 *     crossing is free;  8. in advanced mode it pauses, starts the combat and opens the GM's window at its turn.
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
  let scene = null;   // just made by the GM: it may not have reached this client yet
  for ( let i = 0; i < 60 && !(scene = game.scenes.get(args.scene)); i++ ) await new Promise(r => setTimeout(r, 250));
  await scene.view();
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
        return { asked: !!d, text: text.includes(game.i18n.localize("DLO.TrapEditor.NoTrap.Text")), inPlay: text.includes(game.i18n.localize("DLO.TrapEditor.NoTrap.TextInPlay")) }; };
      const look = () => ({ masked: trap().masked, enabled: trap().enabled, actor: trap().actor, flag: chest().getFlag("darsh-loot", "noTrapOut") ?? null, window: !!editor()?.rendered });
      const label = () => { canvas.tokens.releaseAll(); return game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 550, y: 450 }).map(e => e.label).includes(game.i18n.localize("DLO.TrapMenu.ConfigureNoTrap")); };`;
    const first = await gm(ask + `
      await createAndOpen({ carrier: chest() }); await until(() => editor()?.rendered);
      const back = { ...(await save("back")), ...look() };
      const hold = { ...(await save("hold")), ...look(), label: label() };
      openTrapEditor(chest()); await until(() => editor()?.rendered); await wait(300);
      const notice = editor().element.querySelector(".dlo-trap-none")?.textContent.includes(game.i18n.localize("DLO.TrapEditor.NoTrap.HintOut")) === true;
      editor().changeTab?.("advanced", "view"); await wait(300);
      const box = editor().element.querySelector('input[data-apply="masked"]');
      if ( box ) { box.checked = false; box.dispatchEvent(new Event("change", { bubbles: true })); }
      await until(() => !trap().masked, 4000); await wait(500);
      const narrated = { box: !!box, ...look() };
      const again = { ...(await save("hold")), ...look() };
      await chest().update({ "system.trap.masked": true }); await chest().setFlag("darsh-loot", "noTrapOut", true);   // kept out again, as after « Save anyway »
      openTrapEditor(chest()); await until(() => editor()?.rendered); await wait(300);
      editor().draft = { ...editor().draft, actor: args.good };
      await editor().submit(); await wait(500);
      return { back, hold, notice, narrated, again, chosen: { ...look(), label: label() } };`);
    ctx.expect(first?.back.asked && first.back.text && first.back.window && first.back.masked, `« Save » with no trap chosen: the reason; back to the settings, nothing closed (${JSON.stringify(first?.back)})`);
    ctx.expect(first?.hold.asked && !first.hold.window && first.hold.masked === true && first.hold.enabled && first.hold.label, `« Save anyway »: kept out of play, its menu entry says why (${JSON.stringify(first?.hold)})`);
    ctx.expect(first?.notice, "its window says why it is out of play");
    ctx.expect(first?.narrated.box && first.narrated.masked === false && !first.narrated.flag && !first.narrated.actor, `its box unticked: in play with no trap chosen (${JSON.stringify(first?.narrated)})`);
    ctx.expect(first?.again.asked && first.again.inPlay && first.again.masked === false && !first.again.flag, `saved again while in play: told so, it stays in play (${JSON.stringify(first?.again)})`);
    ctx.expect(first?.chosen.masked === false && first.chosen.actor === s.good && !first.chosen.flag && !first.chosen.label, `a trap chosen and saved: in play (${JSON.stringify(first?.chosen)})`);

    // 2. Nothing to launch.
    s.empty = await gm(`return (await Actor.create({ name: "DAS empty trap", type: "npc", flags: { "darsh-loot": { test: true } } })).uuid;`);
    for ( const [what, actor] of [["no trap chosen", null], ["actor gone", "Actor.dasTestNoActor00"], ["actor without activity", s.empty]] ) {
      const known = await gm(`
        await chest().update({ "system.trap": { actor: args.actor, activity: "", armed: true, disarmed: false, triggeredAt: null, masked: false, hidden: { found: false, passive: 0 } } });
        ui.notifications.clear();   // a notice still shown or waiting would take this one as a new line
        const w = globalThis.dloWarns = { list: [], was: console.warn };
        console.warn = (...a) => { if ( String(a[0]).startsWith("darsh-loot") ) w.list.push(a.join(" ")); return w.was.apply(console, a); };
        w.notes = []; w.info = ui.notifications.info; ui.notifications.info = function(m, ...rest) { w.notes.push(m); return w.info.call(this, m, ...rest); };
        return game.messages.contents.map(m => m.id);`, { actor });
      const p = await player(`const go = async () => { await openSource(source(), scene.tokens.get(args.token)); await wait(1200); const r = opened(); await closeAll(); return r; };
        return [await go(), await go()];`);
      const after = await gm(`
        const w = globalThis.dloWarns; console.warn = w.was; ui.notifications.info = w.info; delete globalThis.dloWarns;
        const title = game.i18n.format("DLO.TrapReady.Title", { name: "Test chest" });
        const fresh = game.messages.contents.filter(m => !args.known.includes(m.id) && JSON.stringify(m.toObject()).includes(title));
        for ( const n of document.querySelectorAll("#notifications .notification") ) if ( n.textContent.includes(title) ) n.click();   // it stays until closed
        return { messages: fresh.length, notes: w.notes.filter(n => n.includes(title)), warns: w.list,
          armed: trap().armed, disarmed: trap().disarmed, found: trap().hidden.found };`, { known });
      // The same trap is reported once per half-minute: waited for before the next case.
      ctx.expect(p?.[0] === false && p[1] === true, `${what}: the chest stays closed at the player's, then opens on the next try (${JSON.stringify(p)})`);
      ctx.expect(after?.armed === false && after.disarmed && after.found && !after.warns.length, `${what}: the trap is found and spent, no console warning (${JSON.stringify(after)})`);
      ctx.expect(after?.messages === 0 && after.notes.length === 1, `${what}: the GM is told once, in a notification, and no message says it (${JSON.stringify(after)})`);
      await new Promise(r => setTimeout(r, 30500));
    }

    // 2b. Disarming it fails: it goes off.
    const failed = await player(`return game.users.activeGM.query("darsh-loot.disarm", { behavior: args.chest, looter: scene.tokens.get(args.token).uuid, total: 0 }, { timeout: 15000 });`,
      { ready: await gm(`await chest().update({ "system.trap.failure": "trigger", "system.trap.armed": true, "system.trap.disarmed": false, "system.trap.triggeredAt": null, "system.trap.hidden.found": true, "system.trap.disarmDc": 10 }); await wait(500); return true;`) });
    const still = await gm(`return trap().armed;`);
    ctx.expect(failed?.fired === true && still === false, `a failed disarm of a trap with nothing to launch: it goes off, spent (${JSON.stringify([failed, still])})`);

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
      const fire = async (uuids, { hurts=true }={}) => { const { springTrap, resetTrap } = await import(S + "runtime/traps.mjs"); for ( const u of uuids ) await resetTrap(fromUuidSync(u));
        const before = hp(); const fired = await Promise.all(uuids.map(u => springTrap(fromUuidSync(u), scene.tokens.get(args.token), "open"))); if ( hurts && fired.some(Boolean) ) await until(() => hp() < before, 8000); await wait(500); return { fired, lost: before - hp() }; };`;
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

    // 4. An EMPTY compendium actor set off three times: no copy. Two different ones at once, no folder yet: one folder.
    const rest = await gm(COPIES + `
      const make = (name, items) => Actor.create({ name, type: "npc", flags: { "darsh-loot": { test: true } }, items }, { pack: args.pack });
      const [empty, one, two] = [await make("DAS pack empty", []), await make("DAS pack one", [args.DART]), await make("DAS pack two", [args.DART])];
      const of = a => game.actors.filter(x => x._stats.compendiumSource === a.uuid).length;
      const use = (uuid, a) => fromUuidSync(uuid).update({ "system.trap.actor": a.uuid });
      await use(args.chest, empty);
      const none = []; for ( let i = 0; i < 3; i++ ) { await fire([args.chest], { hurts: false }); none.push(trap().armed); }
      const copied = of(empty);
      return { none, copied, one: one.uuid, two: two.uuid };`, { DART });
    ctx.expect(rest?.copied === 0 && rest.none.every(f => f === false), `an empty compendium actor set off three times: it goes off each time, no copy (${JSON.stringify(rest)})`);
    const folder = await gm(COPIES + `
      const [one, two] = [args.one, args.two].map(uuid => ({ uuid }));
      const of = a => game.actors.filter(x => x._stats.compendiumSource === a.uuid).length;
      const use = (uuid, a) => fromUuidSync(uuid).update({ "system.trap.actor": a.uuid });
      // The folder there is (the owner's perhaps) steps aside for the time of the check.
      const isOurs = f => (f.type === "Actor") && f.getFlag("darsh-loot", "trapActors");
      const old = game.folders.filter(isOurs);
      for ( const f of old ) await f.unsetFlag("darsh-loot", "trapActors");
      await use(args.chest, one); await use(args.second, two);
      const both = await fire([args.chest, args.second]);
      const fresh = game.folders.filter(isOurs);
      await wait(1000);
      const copies2 = [of(one), of(two)];
      await Actor.deleteDocuments(game.actors.filter(a => [one.uuid, two.uuid].includes(a._stats.compendiumSource)).map(a => a.id));
      for ( const f of fresh ) await f.delete();
      for ( const f of old ) await f.setFlag("darsh-loot", "trapActors", true);
      return { both: both.fired, folders: fresh.length, copies: copies2 };`, { one: rest?.one, two: rest?.two });
    ctx.expect(folder?.folders === 1 && folder.copies.join() === "1,1" && folder.both.every(Boolean), `two different compendium actors at once: one folder, one copy each (${JSON.stringify(folder)})`);

    // 5. A hazard with nothing to launch: its card, which claims no damage, and the GMs told.
    const hazard = await gm(`
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "Test mould", shapes: [{ type: "rectangle", x: 900, y: 700, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.trap", name: "Test mould", system: { label: "Test mould", variant: "hazard", hidden: { enabled: false } } }] }]);
      const known = game.messages.contents.map(m => m.id);
      const { fireTrap } = await import(S + "runtime/traps.mjs");
      const b = r.behaviors.contents[0]; await fireTrap(b, scene.tokens.get(args.token));
      await wait(500);
      const notes = [...document.querySelectorAll("#notifications .notification")].map(n => n.textContent);
      const fresh = game.messages.contents.filter(m => !known.includes(m.id));
      const text = game.i18n.format("DLO.Hazard.HitCard", { name: scene.tokens.get(args.token).name, hazard: "Test mould" });
      return { cards: fresh.filter(m => !m.whisper.length).length, said: fresh.some(m => m.content.includes(text)), told: notes.filter(n => n.includes(game.i18n.format("DLO.TrapReady.Title", { name: "Test mould" }))).length };`);
    ctx.expect(hazard?.cards === 1 && hazard.said && hazard.told === 1, `a hazard with nothing to launch: its card (« caught by »), the GMs told (${JSON.stringify(hazard)})`);

    // 5b. Five more, one after the other: one notice with them all, and the later notices still come (Foundry shows five at most).
    const five = await gm(`
      const { tellNothingToPlay } = await import(S + "runtime/trap-ready.mjs");
      ui.notifications.clear();   // this scenario's own « reset » notices take the other places for a few seconds
      const names = [1, 2, 3, 4, 5].map(i => "Test empty " + i);
      for ( const name of names ) tellNothingToPlay({ uuid: "test." + foundry.utils.randomID(), name }, "none");
      ui.notifications.info("Test later notice"); await wait(300);
      const shown = [...document.querySelectorAll("#notifications .notification")], mine = shown.filter(n => n.textContent.includes("Test empty"));
      const out = { notices: mine.length, named: names.filter(n => mine[0]?.textContent.includes(n)).length,
        lines: mine[0]?.querySelectorAll("br").length, later: shown.some(n => n.textContent.includes("Test later notice")) };
      tellNothingToPlay({ uuid: "test." + foundry.utils.randomID(), name: names[0] }, "none"); await wait(200);
      out.twice = mine[0]?.textContent.includes("×2");
      for ( const n of mine ) n.click(); await wait(200);
      tellNothingToPlay({ uuid: "test." + foundry.utils.randomID(), name: "Test empty 6" }, "none"); await wait(200);
      const next = [...document.querySelectorAll("#notifications .notification")].filter(n => n.textContent.includes("Test empty"));
      out.afterClose = next.map(n => n.textContent.includes("Test empty 1")); for ( const n of next ) n.click();
      return out;`);
    ctx.expect(five?.notices === 1 && five.named === 5 && five.lines === 4 && five.twice && five.later && JSON.stringify(five.afterClose) === "[false]",
      `five more traps with nothing to launch: one notice names them all, two of the same name are counted, a later one still shows, once closed it starts afresh (${JSON.stringify(five)})`);

    // 6. A trap the GM took out of play: saved with no trap chosen, then with one, it stays out.
    const kept = await gm(ask + `
      await chest().update({ "system.trap": { actor: null, masked: true } });
      await chest().unsetFlag("darsh-loot", "noTrapOut");
      openTrapEditor(chest()); await until(() => editor()?.rendered); await wait(300);
      await save("hold");
      const held = look();
      openTrapEditor(chest()); await until(() => editor()?.rendered); await wait(300);
      editor().draft = { ...editor().draft, actor: args.good };
      await editor().submit(); await wait(500);
      return { held, chosen: look() };`);
    ctx.expect(kept?.held.masked && !kept.held.flag && kept.chosen.masked === true && kept.chosen.actor === s.good, `out of play by the GM's choice: it stays out once a trap is chosen (${JSON.stringify(kept)})`);

    // 7. A pit no one has found: a tile and a core behavior held back, no trap actor (a trap the GM narrates).
    Object.assign(s, await gm(`
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 600, y: 200, width: 100, height: 100, texture: { src: "icons/svg/mystery-man.svg" } }]);
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "Test pit", shapes: [{ type: "rectangle", x: 600, y: 200, width: 100, height: 100 }],
        behaviors: [{ type: "pauseGame", name: "Test core behavior", system: { once: true } },
          { type: "darsh-loot.trap", name: "Test pit", system: { label: "Test pit", rearm: "never", hidden: { enabled: true, passive: 0, dc: 30 } } }] }]);
      await scene.tokens.get(args.token).update({ x: 300, y: 200 }, { animate: false }); await wait(1500);
      return { pit: r.id, pitTile: tile.id };`));
    const PIT = `const pit = () => scene.regions.get(args.pit); const zone = () => pit().behaviors.find(b => b.type === "darsh-loot.trap");
      const look = () => ({ tile: scene.tiles.get(args.pitTile).hidden, core: pit().behaviors.find(b => b.type === "pauseGame").disabled, armed: zone().system.armed, found: zone().system.hidden.found, x: scene.tokens.get(args.token).x });`;
    const cross = () => player(`const t = scene.tokens.get(args.token); await t.move({ x: 900, y: 200, action: "walk" }); await wait(3000); return t.x;`);
    const pitBefore = await gm(PIT + "return look();");
    const stopped = await cross();
    const pitAfter = await gm(PIT + `const r = look(); if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await pit().behaviors.find(b => b.type === "pauseGame").update({ disabled: true });   // its release is checked; it would stop the next walk
      await scene.tokens.get(args.token).update({ x: 300, y: 200 }, { animate: false, teleport: true }); await wait(1000); return r;`);
    const through = await cross();
    ctx.expect(pitBefore?.tile && pitBefore.core && pitBefore.armed, `before: the pit's tile hidden, its core behavior off (${JSON.stringify(pitBefore)})`);
    ctx.expect(stopped === 600 && !pitAfter?.tile && !pitAfter?.core && !pitAfter?.armed && pitAfter?.found, `the token stopped on it, the tile and the behavior released, the trap spent (${JSON.stringify([stopped, pitAfter])})`);
    ctx.expect(through === 900, `a second crossing is not stopped (${through})`);

    // 8. Advanced mode: the pause, the combat, the GM's window.
    const narrated = await gm(PIT + `
      const { resetTrap, fireTrap } = await import(S + "runtime/traps.mjs");
      await game.settings.set("darsh-loot", "advancedTraps", true);
      const pause = game.settings.get("darsh-loot", "trapPause"); await game.settings.set("darsh-loot", "trapPause", true);
      await zone().update({ "system.initiative": 40 });
      await resetTrap(zone());
      await scene.tokens.get(args.token).update({ x: 600, y: 200 }, { animate: false, teleport: true }); await wait(1000);
      if ( zone().system.armed ) await fireTrap(zone(), scene.tokens.get(args.token));
      const dialog = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList.contains("dlo-trap-window"));
      const combat = await until(() => game.combats.find(c => c.started && (c.scene?.id === scene.id)), 8000), paused = game.paused;
      await game.settings.set("darsh-loot", "trapPause", pause);
      for ( let i = 0; i < 4 && !(await until(dialog, 2000)); i++ ) await combat?.nextTurn();
      const d = dialog(); d?.element.querySelector('button[data-action="fire"]')?.click();
      await wait(1000);
      return { paused, combat: !!combat, window: !!d, armed: zone().system.armed };`);
    ctx.expect(narrated?.paused && narrated.combat && narrated.window && !narrated.armed, `advanced mode, nothing to launch: the pause, the combat, the GM's window (${JSON.stringify(narrated)})`);
  }
};
