/**
 * Lot 6 — free mode (OBJ-40 to OBJ-43, TRP-58), played on a real player client (« claude player ») with the active GM. On a temporary
 * GRIDLESS scene where the player's character has no token (automatic free mode): a chest F (two items), a locked chest L, a chest M
 * out of play (its region hidden), a trapped chest T (not spotted, goes off on opening), a second trapped chest T2, a merchant; and a
 * gridded scene B where the character's token stands far from a chest.
 *  1. the cursor over F shows « loot », over the merchant « shop », over M nothing;
 *  2. a real click on F opens the search window for the assigned character, the take goes to it; a forged request naming another
 *     character still gives to the assigned character (the GM decides);
 *  3. L is refused as locked, M as not found; the merchant sells to the assigned character with no token; the character deposits an
 *     item into F and the coin sharing of F passes the free-mode access (lot 6 review, point 6);
 *  3c. chest R, never rolled, with a treasure table: rolled by the GM for the player with no token, then taken (review 2, point 1);
 *  4. a click on T: nothing goes off and the window waits for the GM (« the GM decides » for the player, a forged take is refused
 *     meanwhile); the GM leaves the trap armed, then the window opens; a second click: the GM sets it off (no target), then it opens;
 *  4c. chest LT, locked and trapped: a locked or repeated request opens no GM window; a failed pick and a picked lock answer the
 *     player at once, the GM's window up meanwhile, the failed pick with its own text (review 2, points 4 to 6);
 *  5. no assigned character: the click on F says so, no window (OBJ-43);
 *  6. an UNLINKED token of the character on the scene: a click on T2 sets the trap off on it, no GM window (TRP-58, review 3e);
 *  7. the scene set to « never » through its configuration window (Grid tab field): the cursor over F says too far and the GM refuses
 *     a request (as before free mode);
 *  8. scene B, gridded, the character's token far away: « too far », as before; with no token there either (« automatic » is a
 *     gridless scene only, owner 2026-12-21); and, viewing B, a forged request on scene A's chest and merchant (A back to « always »)
 *     is refused (review, point 1).
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/mode-libre.mjs"` (on the
 * bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`). Without the bench's player client: not
 * applicable. Restored: active scene, the player's assigned character, the settings `advancedTraps`, `freeModeDefault`, `playerDeposit`, both
 * scenes with their stores, the merchant, the test items.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "loot — lot 6: free mode on a scene without grid or without token (player side and GM side)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;
    const who = await ctx.asPlayer(`return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null };`);
    if ( !ctx.expect(who && !who.gm && who.activeGM, `a player client (${who?.user}) with an active GM (${who?.activeGM})`) ) return;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !player || !actor ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, paused: game.paused,
        character: player.character?.id ?? null, advancedTraps: game.settings.get("darsh-loot", "advancedTraps"),
        freeModeDefault: game.settings.get("darsh-loot", "freeModeDefault"), playerDeposit: game.settings.get("darsh-loot", "playerDeposit"),
        gold: actor.system.currency.gp ?? 0 };
      await player.update({ character: actor.id });
      await game.settings.set("darsh-loot", "advancedTraps", false);
      await game.settings.set("darsh-loot", "freeModeDefault", "auto");
      await game.settings.set("darsh-loot", "playerDeposit", "all");
      const base = { width: 2000, height: 2000, padding: 0, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST };
      const scene = await Scene.create({ ...base, name: "DAS Loot — free mode (test)", grid: { type: CONST.GRID_TYPES.GRIDLESS, size: 100, distance: 5 } });
      const gridded = await Scene.create({ ...base, name: "DAS Loot — free mode, gridded (test)", grid: { size: 100, distance: 5 } });
      const rect = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      const chest = (name, x, y, system={}, extra={}) => ({ name, shapes: rect(x, y), ...extra,
        behaviors: [{ type: "darsh-loot.container", name, system: { displayName: name, ...system } }] });
      const table = await RollTable.implementation.create({ name: "DAS free test table", formula: "1d1", replacement: true, flags: TEST,
        results: [{ type: "text", range: [1, 1], weight: 1, name: "DAS free trinket", description: "DAS free trinket" }] });
      // A trap with nothing to play would not go off (TRP-111).
      const dart = await Actor.implementation.create({ name: "DAS free trap", type: "npc", flags: TEST, items: [{ name: "Dart", type: "feat", system: { activities: {
        dasDart000000000: { _id: "dasDart000000000", type: "damage", damage: { parts: [{ custom: { enabled: true, formula: "1" }, types: ["piercing"] }] } } } } }] });
      const trap = { enabled: true, actor: dart.uuid, armed: true, trigger: "open", rearm: "never", hidden: { enabled: true, dc: 30, passive: 0 } };
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const regions = named(await scene.createEmbeddedDocuments("Region", [
        chest("Chest F", 300, 1500), chest("Chest L", 600, 1500, { locked: true, dc: 10 }), chest("Chest M", 900, 1500, {}, { hidden: true }),
        chest("Chest T", 1200, 1500, { trap }), chest("Chest T2", 1500, 1500, { trap }),
        chest("Chest R", 300, 1200, { table: table.uuid, draws: 1 }),
        chest("Chest LT", 600, 1200, { locked: true, dc: 10, trap: { ...trap, trigger: "both" } })]),
        "Chest F", "Chest L", "Chest M", "Chest T", "Chest T2", "Chest R", "Chest LT");
      const [far] = await gridded.createEmbeddedDocuments("Region", [chest("Chest far", 1500, 1500)]);
      const [token] = await gridded.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 300 }]);
      const merchant = await Actor.implementation.create({ name: "DAS test merchant", type: "npc", img: "icons/svg/coins.svg",
        system: { attributes: { hp: { value: 10, max: 10 } }, currency: { gp: 0 } },
        flags: { "darsh-loot": { test: true, merchant: { enabled: true, infiniteCoins: true } } },
        items: [{ name: "DAS test rope", type: "loot", system: { quantity: 3, price: { value: 1, denomination: "gp" }, properties: ["gear"] }, flags: { "darsh-loot": { shop: { base: 3 } } } }] });
      const [stall] = await scene.createEmbeddedDocuments("Token", [{ name: merchant.name, actorId: merchant.id, actorLink: true, x: 1000, y: 300 }]);
      const all = [...regions, far];
      for ( let i = 0; i < 40 && all.some(r => !r.behaviors.contents[0].system.actor); i++ ) await new Promise(r => setTimeout(r, 250));
      const fill = async (region, names) => {
        const store = fromUuidSync(region.behaviors.contents[0].system.actor);
        await store.createEmbeddedDocuments("Item", names.map(name => ({ name, type: "loot", system: { quantity: 1 }, flags: TEST })));
      };
      await fill(regions[0], ["DAS free lantern", "DAS free rope"]);
      for ( const r of [regions[1], regions[2], regions[3], regions[4], far] ) await fill(r, ["DAS free coin purse"]);
      if ( (actor.system.currency.gp ?? 0) < 10 ) await actor.update({ "system.currency.gp": 10 });
      await scene.activate();
      if ( game.paused ) game.togglePause(false, { broadcast: true });
      const centre = r => ({ x: r.shapes[0].x + 50, y: r.shapes[0].y + 50 });
      const texts = Object.fromEntries(["Lock.Locked", "Refus.Introuvable", "Refus.Loin", "FreeMode.NoCharacter", "FreeMode.TrapTitle", "FreeMode.TrapWait",
        "FreeMode.TrapPending", "FreeMode.TrapFireNote", "FreeMode.TrapTextPick", "Share.Alone"]
        .map(k => [k, game.i18n.localize("DLO." + k)]));
      return { previous, dart: dart.id, table: table.id, player: player.id, actor: actor.id, scene: scene.id, gridded: gridded.id, merchant: merchant.id, stall: stall.id,
        tokenB: token.uuid, chests: Object.fromEntries(regions.map(r => [r.name.split(" ")[1], r.behaviors.contents[0].uuid])),
        centres: Object.fromEntries(regions.map(r => [r.name.split(" ")[1], centre(r)])), far: far.behaviors.contents[0].uuid, farCentre: centre(far),
        stallCentre: { x: 1050, y: 350 }, texts };`);
    if ( setup?.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(setup?.scene, `free-mode scenes created (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
      const stores = [args.scene, args.gridded].flatMap(id => game.scenes.get(id)?.regions.contents ?? [])
        .flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      else if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      for ( const id of [args.scene, args.gridded] ) await game.scenes.get(id)?.delete();
      for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" ) await a.delete(); }
      for ( const id of [args.merchant, args.dart] ) await game.actors.get(id)?.delete();
      await game.tables.get(args.table)?.delete();
      const actor = game.actors.get(args.actor);
      const left = actor?.items.filter(i => i.getFlag("darsh-loot", "test") || i.name.startsWith("DAS test rope") || (i.name === "DAS free trinket")).map(i => i.id) ?? [];
      if ( left.length ) await actor.deleteEmbeddedDocuments("Item", left);
      await actor?.update({ "system.currency.gp": args.previous.gold });
      await game.users.get(args.player)?.update({ character: args.previous.character });
      await game.settings.set("darsh-loot", "advancedTraps", args.previous.advancedTraps);
      await game.settings.set("darsh-loot", "freeModeDefault", args.previous.freeModeDefault);
      await game.settings.set("darsh-loot", "playerDeposit", args.previous.playerDeposit);
      if ( args.previous.paused && !game.paused ) game.togglePause(true, { broadcast: true });
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(2500);

    // The player's helpers: view a scene, hover a point (cursor), click a point (the real gesture), send a request to the GM.
    const HELPERS = `
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const view = async id => {
        if ( canvas.scene?.id !== id ) await game.scenes.get(id).view();
        for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== id)); i++ ) await sleep(250);
        await sleep(1200);
      };
      const at = (type, p) => { const c = canvas.clientCoordinatesFromCanvas(p);
        canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, bubbles: true, button: 0, pointerId: 1, isPrimary: true })); };
      const hover = async p => { at("pointermove", { x: 1900, y: 50 }); await sleep(400); at("pointermove", p); await sleep(500);
        return document.body.dataset.darshLootCursor ?? null; };
      const click = async p => { await hover(p); at("pointerdown", p); await sleep(80); at("pointerup", p); await sleep(2500); };
      const windows = () => [...foundry.applications.instances.values()].filter(a => a.id?.startsWith("darsh-loot-") && a.rendered);
      const ask = async (name, data) => { try { return { ok: await game.users.activeGM.query(name, data, { timeout: 20000 }) }; }
        catch(err) { return { error: String(err?.message ?? err) }; } };
      const warnings = [];
      const nwarn = ui.notifications.warn;
      ui.notifications.warn = (m, o) => { warnings.push(String(m)); return nwarn.call(ui.notifications, m, o); };
    `;
    const asPlayer = (body, args) => ctx.asPlayer(`${HELPERS}
      try { ${body} } finally { ui.notifications.warn = nwarn; }`, { ...setup, ...args });
    const actorHas = name => gm(`return game.actors.get(args.actor).items.filter(i => i.name === args.name).length;`, { actor: setup.actor, name });

    // 1–2. Cursor, click and take on chest F; a forged request.
    const first = await asPlayer(`
      await view(args.scene);
      const cursors = { F: await hover(args.centres.F), M: await hover(args.centres.M), stall: await hover(args.stallCentre) };
      await click(args.centres.F);
      const win = windows().find(a => a.source?.uuid === args.chests.F);
      const looter = win?.looter?.name ?? null;
      if ( win ) await win.handlers.onTake(win.source, win.looter, { itemIds: [win.source.actor.items.getName("DAS free lantern")?.id] });
      await sleep(1500);
      for ( const w of windows() ) await w.close();
      const forged = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.F }, looter: args.tokenB,
        itemIds: [], coins: true });
      const rope = fromUuidSync(args.chests.F).system.actor;
      const ropeId = fromUuidSync(rope)?.items.getName("DAS free rope")?.id;
      const forgedItem = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.F }, looter: null, itemIds: [ropeId] });
      return { cursors, opened: !!win, looter, forged, forgedItem, warnings };`);
    ctx.log(`chest F: ${JSON.stringify(first)}`);
    ctx.expect(first?.cursors?.F === "loot", `OBJ-40: the cursor over chest F shows « loot » with no token (${first?.cursors?.F})`);
    ctx.expect(first?.cursors?.stall === "shop", `OBJ-40: the cursor over the merchant shows « shop » (${first?.cursors?.stall})`);
    ctx.expect(!first?.cursors?.M, `OBJ-41: chest M, out of play, shows no cursor (${first?.cursors?.M})`);
    ctx.expect(first?.opened, "OBJ-40: one click on chest F opens its window, from any distance, with no token");
    ctx.expect(first?.looter && first.looter !== "", `OBJ-40: the window is the assigned character's (${first?.looter})`);
    ctx.expect(await actorHas("DAS free lantern") === 1, "OBJ-40: what the player took went to the assigned character");
    ctx.expect(first?.forgedItem?.ok && (await actorHas("DAS free rope") === 1),
      `security: a request naming no character (or another one) still gives to the assigned character (${JSON.stringify(first?.forgedItem)})`);

    // 3. Locked, out of play, merchant.
    const third = await asPlayer(`
      const take = uuid => ask("darsh-loot.take", { source: { kind: "container", uuid }, looter: null, itemIds: [], coins: true });
      const stall = canvas.scene.tokens.get(args.stall);
      const rope = stall.actor.items.getName("DAS test rope");
      const deal = await ask("darsh-loot.shopDeal", { source: { kind: "merchant", uuid: stall.uuid }, looter: null,
        buy: [{ id: rope.id, quantity: 1 }], sell: [] });
      return { L: await take(args.chests.L), M: await take(args.chests.M), deal };`);
    ctx.log(`locked, masked, merchant: ${JSON.stringify(third)}`);
    ctx.expect(third?.L?.error === setup.texts["Lock.Locked"], `OBJ-41: the locked chest stays locked (${JSON.stringify(third?.L)})`);
    ctx.expect(third?.M?.error === setup.texts["Refus.Introuvable"], `OBJ-41: the chest out of play is not found (${JSON.stringify(third?.M)})`);
    ctx.expect(third?.deal?.ok && (await actorHas("DAS test rope") === 1), `OBJ-40: the merchant sells to the assigned character with no token (${JSON.stringify(third?.deal)})`);

    // 3b. Deposit and coin sharing in free mode: the GM's deposit and share paths, for the assigned character with no token.
    const storeF = () => gm(`const s = fromUuidSync(fromUuidSync(args.chests.F).system.actor);
      return { lantern: s.items.filter(i => i.name === "DAS free lantern").length, gp: s.system.currency.gp ?? 0 };`, setup);
    await gm(`await fromUuidSync(fromUuidSync(args.chests.F).system.actor).update({ "system.currency.gp": 4 }); return true;`, setup);
    const moves = await asPlayer(`
      const lantern = game.actors.get(args.actor).items.getName("DAS free lantern");
      const deposit = await ask("darsh-loot.deposit", { source: { kind: "container", uuid: args.chests.F }, looter: null,
        item: lantern?.id ?? null, quantity: 1, coins: null });
      await sleep(800);
      const share = await ask("darsh-loot.shareCoins", { source: { kind: "container", uuid: args.chests.F }, looter: null });
      await sleep(800);
      return { deposit, share };`);
    const afterMoves = await storeF();
    ctx.log(`deposit and share in free mode: ${JSON.stringify(moves)}, chest F ${JSON.stringify(afterMoves)}`);
    ctx.expect(moves?.deposit?.ok && (afterMoves.lantern === 1) && (await actorHas("DAS free lantern") === 0),
      `OBJ-40: the assigned character deposits into chest F with no token (${JSON.stringify(moves?.deposit)})`);
    ctx.expect((moves?.share?.ok && (afterMoves.gp === (moves.share.ok.left?.gp ?? 0))) || (moves?.share?.error === setup.texts["Share.Alone"]),
      `OBJ-40: coin sharing passes the free-mode access — shared, or « alone » when the party has one member (${JSON.stringify(moves?.share)})`);

    // 3c. Chest R, never rolled, with a treasure table: the GM rolls it for the player with no token, the window shows its contents
    //     and the take reaches the store (review 2, point 1: the roll used to be refused and the window opened empty).
    const rolled = await asPlayer(`
      await click(args.centres.R);
      const win = windows().find(a => a.source?.uuid === args.chests.R);
      const names = win?.source?.actor?.items.map(i => i.name) ?? [];
      const trinket = win?.source?.actor?.items.getName("DAS free trinket");
      if ( win && trinket ) await win.handlers.onTake(win.source, win.looter, { itemIds: [trinket.id] });
      await sleep(1500);
      for ( const w of windows() ) await w.close();
      return { opened: !!win, names, rolled: fromUuidSync(args.chests.R).system.rolled, warnings };`);
    ctx.log(`chest R (treasure table, not rolled): ${JSON.stringify(rolled)}`);
    ctx.expect(rolled?.opened && rolled.rolled && rolled.names.includes("DAS free trinket") && (await actorHas("DAS free trinket") === 1),
      `OBJ-40: a never-rolled chest is rolled by the GM for a player with no token, and its contents are taken (${JSON.stringify(rolled)})`);

    // 4. Trapped chest T, no token: the click waits for the GM's answer (review 3a); a forged take is refused meanwhile.
    const gmDialog = `[...foundry.applications.instances.values()].find(a => a.rendered && (a.title === args.texts["FreeMode.TrapTitle"]))`;
    const openedT = `let opened = false;
      for ( let i = 0; (i < 40) && !opened; i++ ) { opened = windows().some(a => a.source?.uuid === args.chests.T); if ( !opened ) await sleep(250); }
      for ( const w of windows() ) await w.close();
      return { opened, warnings };`;
    const trapT = await asPlayer(`
      await click(args.centres.T);
      const early = windows().some(a => a.source?.uuid === args.chests.T);
      const waiting = !!document.querySelector("#notifications")?.textContent?.includes(args.texts["FreeMode.TrapWait"]);
      const forged = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.T }, looter: null, itemIds: [], coins: true });
      return { early, waiting, forged, warnings };`);
    const gmT = await gm(`
      let dialog = null;
      for ( let i = 0; (i < 20) && !dialog; i++ ) { dialog = ${gmDialog}; if ( !dialog ) await new Promise(r => setTimeout(r, 250)); }
      const text = dialog?.element.querySelector(".window-content")?.textContent?.trim() ?? null;
      dialog?.element.querySelector('[data-action="hold"]')?.click();
      await new Promise(r => setTimeout(r, 800));
      const trap = fromUuidSync(args.chests.T).system.trap;
      return { dialog: !!dialog, note: !!text?.includes(args.texts["FreeMode.TrapFireNote"]), text, armed: trap.armed, disarmed: trap.disarmed };`, setup);
    const afterHold = await asPlayer(openedT);
    ctx.log(`trapped chest T, no token: player ${JSON.stringify(trapT)}, GM ${JSON.stringify(gmT)}, then ${JSON.stringify(afterHold)}`);
    ctx.expect(!trapT?.early && trapT?.waiting, `TRP-58: the window waits for the GM, the player is told « the GM decides » (${JSON.stringify(trapT)})`);
    ctx.expect(trapT?.forged?.error === setup.texts["FreeMode.TrapPending"], `TRP-58: nothing can be taken from T before the GM answers (${JSON.stringify(trapT?.forged)})`);
    ctx.expect(gmT?.dialog && gmT?.note, `TRP-58: with no token, the GM gets the « Trap in free mode » window, which says what « Set it off » does (${gmT?.text})`);
    ctx.expect(gmT?.armed === true && !gmT?.disarmed, "TRP-58: nothing went off by itself, and « Do not set it off » leaves the trap armed");
    ctx.expect(afterHold?.opened, "TRP-58: once the GM answered, the trapped chest opens for the player");

    // 4b. Again: the GM sets the trap off (no target, the character has no token): the chest stays closed, the next try opens it (TRP-113).
    await asPlayer(`await click(args.centres.T); return true;`);
    const fired = await gm(`
      let dialog = null;
      for ( let i = 0; (i < 20) && !dialog; i++ ) { dialog = ${gmDialog}; if ( !dialog ) await new Promise(r => setTimeout(r, 250)); }
      dialog?.element.querySelector('[data-action="fire"]')?.click();
      for ( let i = 0; (i < 40) && fromUuidSync(args.chests.T).system.trap.armed; i++ ) await new Promise(r => setTimeout(r, 250));
      const trap = fromUuidSync(args.chests.T).system.trap;
      return { dialog: !!dialog, armed: trap.armed, disarmed: trap.disarmed };`, setup);
    const afterFire = await asPlayer(openedT);
    const nextTry = await asPlayer(`await click(args.centres.T); ${openedT}`);
    ctx.log(`« Set off the trap »: GM ${JSON.stringify(fired)}, then ${JSON.stringify([afterFire, nextTry])}`);
    ctx.expect(fired?.dialog && (fired?.armed === false), `TRP-58: « Set off the trap » sets it off (armed no more) (${JSON.stringify(fired)})`);
    ctx.expect(afterFire?.opened === false, "TRP-113: the trap went off, the chest stays closed");
    ctx.expect(nextTry?.opened, "TRP-113: the player's next try opens the chest, the GM is not asked again");

    // 4c. Chest LT, locked and trapped (lock and lid): a repeated or locked request opens no window; a failed pick and a picked lock
    //     answer the player at once while the GM's window is up; the failed pick has its own text (review 2, points 4, 5, 6).
    const lockFire = `const spring = () => ask("darsh-loot.freeSpring", { target: args.chests.LT });
      const pick = async total => { const t0 = Date.now(); const r = await ask("darsh-loot.unlock", { source: { kind: "container", uuid: args.chests.LT },
        looter: null, method: "pick", total }); return { ...r, ms: Date.now() - t0 }; };`;
    const dialogs = `[...foundry.applications.instances.values()].filter(a => a.rendered && (a.title === args.texts["FreeMode.TrapTitle"]))`;
    const gmHold = () => gm(`
      let found = [];
      for ( let i = 0; (i < 40) && !found.length; i++ ) { found = ${dialogs}; if ( !found.length ) await new Promise(r => setTimeout(r, 250)); }
      await new Promise(r => setTimeout(r, 1500));
      found = ${dialogs};
      const text = found[0]?.element.querySelector(".window-content")?.textContent?.trim() ?? null;
      for ( const d of found ) d.element.querySelector('[data-action="hold"]')?.click();
      await new Promise(r => setTimeout(r, 800));
      return { count: found.length, text };`, setup);
    const failed = await asPlayer(`${lockFire}
      const locked = [await spring(), await spring()];
      const fail = await pick(0);
      return { locked, fail };`);
    const gmFail = await gmHold();
    const pickPart = setup.texts["FreeMode.TrapTextPick"].split("{name}")[1].split("{container}")[0];
    ctx.log(`chest LT, failed pick: player ${JSON.stringify(failed)}, GM ${JSON.stringify(gmFail)}`);
    ctx.expect(failed?.locked?.every(r => r.error === setup.texts["Lock.Locked"]), `review 2, point 6: a locked container's lid request is refused, no window (${JSON.stringify(failed?.locked)})`);
    ctx.expect((failed?.fail?.ok?.ok === false) && (failed.fail.ms < 8000), `review 2, point 4: a failed pick answers the player at once (${JSON.stringify(failed?.fail)})`);
    ctx.expect((gmFail?.count === 1) && gmFail.text?.includes(pickPart), `review 2, point 5: the GM's window has the failed-pick text (${gmFail?.text})`);
    const picked = await asPlayer(`${lockFire}
      const ok = await pick(30);
      globalThis.dloRepeats = Promise.all([spring(), spring()]);
      await sleep(500);
      const pending = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.LT }, looter: null, itemIds: [], coins: true });
      return { ok, pending };`);
    const gmPicked = await gmHold();
    if ( picked ) picked.repeats = await ctx.asPlayer(`const r = await globalThis.dloRepeats; delete globalThis.dloRepeats; return r;`);
    ctx.log(`chest LT, picked: player ${JSON.stringify(picked)}, GM ${JSON.stringify(gmPicked)}`);
    ctx.expect(picked?.ok?.ok?.ok && (picked.ok.ms < 8000), `review 2, point 4: a picked lock answers the player before the GM's trap window is answered (${JSON.stringify(picked?.ok)})`);
    ctx.expect(picked?.pending?.error === setup.texts["FreeMode.TrapPending"], `review 2, point 4: nothing is taken while the GM decides (${JSON.stringify(picked?.pending)})`);
    ctx.expect(gmPicked?.count === 1, `review 2, point 6: the open after the lock and two repeated requests make one GM window (${gmPicked?.count})`);

    // 5. No assigned character (OBJ-43).
    await gm(`await game.users.get(args.player).update({ character: null }); return true;`, setup);
    await pause(1000);
    const none = await asPlayer(`
      await click(args.centres.F);
      const opened = windows().length;
      for ( const w of windows() ) await w.close();
      return { opened, warnings };`);
    await gm(`await game.users.get(args.player).update({ character: args.actor }); return true;`, setup);
    ctx.log(`no assigned character: ${JSON.stringify(none)}`);
    ctx.expect(none?.warnings?.some(w => w === setup.texts["FreeMode.NoCharacter"]) && !none.opened,
      `OBJ-43: with no assigned character the player is told so, and no window opens (${JSON.stringify(none)})`);

    // 6. The character gets an UNLINKED token on the scene: chest T2 goes off on that token, the GM is not asked (review 3e).
    await gm(`
      const actor = game.actors.get(args.actor);
      await game.scenes.get(args.scene).createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: false, x: 300, y: 300 }]);
      return true;`, setup);
    await pause(1500);
    const trapT2 = await asPlayer(`
      const fm = await import("/modules/darsh-loot/scripts/adapter/free-mode.mjs");
      const scene = game.scenes.get(args.scene);
      const diag = { free: fm.freeModeFor(scene, game.user), gridless: scene.grid?.isGridless, choice: fm.sceneFreeChoice(scene),
        viewed: canvas.scene?.id === scene.id, layer: canvas.activeLayer?.name };
      const cursor = await hover(args.centres.T2);
      await click(args.centres.T2);
      for ( const w of windows() ) await w.close();
      return { cursor, diag, warnings };`);
    await pause(2000);
    const gmT2 = await gm(`
      const dialog = [...foundry.applications.instances.values()].find(a => a.rendered && (a.title === args.texts["FreeMode.TrapTitle"]));
      await dialog?.close();
      const trap = fromUuidSync(args.chests.T2).system.trap;
      return { dialog: !!dialog, armed: trap.armed, disarmed: trap.disarmed };`, setup);
    ctx.log(`trapped chest T2 with the character's token: player ${JSON.stringify(trapT2)}, GM ${JSON.stringify(gmT2)}`);
    ctx.expect(trapT2?.cursor === "loot", `free mode stays on a gridless scene with the character's token (${trapT2?.cursor})`);
    ctx.expect(gmT2?.armed === false && !gmT2?.dialog, `TRP-58: with an unlinked token of the character on the scene, the trap goes off on it, the GM is not asked (${JSON.stringify(gmT2)})`);

    // 7. The scene set to « never » through its configuration window (the token removed again): as before free mode.
    const sceneField = await gm(`
      const scene = game.scenes.get(args.scene);
      const mine = scene.tokens.filter(t => t.actorId === args.actor).map(t => t.id);
      await scene.deleteEmbeddedDocuments("Token", mine);
      const sheet = scene.sheet;
      await sheet.render({ force: true });
      const name = 'select[name="flags.darsh-loot.freeMode"]';
      for ( let i = 0; (i < 20) && !sheet.element?.querySelector(name); i++ ) await new Promise(r => setTimeout(r, 200));
      const select = sheet.element?.querySelector(name);
      const field = { found: !!select, options: select ? [...select.options].map(o => o.value) : [], tab: select?.closest(".tab")?.dataset.tab ?? null };
      let saved = null;
      if ( select ) {
        select.value = "never";
        try { await sheet.submit(); saved = true; } catch(err) { saved = String(err?.message ?? err); }
      }
      if ( sheet.rendered ) await sheet.close();
      const flag = scene.getFlag("darsh-loot", "freeMode") ?? null;
      if ( flag !== "never" ) await scene.setFlag("darsh-loot", "freeMode", "never");
      return { field, saved, flag };`, setup);
    ctx.log(`scene configuration field: ${JSON.stringify(sceneField)}`);
    ctx.expect(sceneField?.field?.found && (sceneField.field.tab === "grid")
      && (JSON.stringify(sceneField.field.options) === JSON.stringify(["default", "auto", "always", "never"])),
      `OBJ-42: the scene's configuration window has the free-mode field in its Grid tab, with its four choices (${JSON.stringify(sceneField?.field)})`);
    ctx.expect(sceneField?.flag === "never", `OBJ-42: choosing « Never » there and saving writes it on the scene (${JSON.stringify(sceneField)})`);
    await pause(1500);
    const never = await asPlayer(`
      const cursor = await hover(args.centres.F);
      const take = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.F }, looter: game.actors.get(args.actor).uuid,
        itemIds: [], coins: true });
      return { cursor, take };`);
    ctx.log(`scene set to « never »: ${JSON.stringify(never)}`);
    ctx.expect(["far", "go"].includes(never?.cursor), `OBJ-42: « never » — the cursor says too far again (${never?.cursor})`);
    ctx.expect(never?.take?.error === setup.texts["Refus.Introuvable"], `OBJ-42: « never » — the GM refuses a character with no token, as before (${JSON.stringify(never?.take)})`);

    // 8. Gridded scene B, the character's token far from the chest: as before.
    const ids = await gm(`
      const scene = game.scenes.get(args.scene);
      await scene.setFlag("darsh-loot", "freeMode", "always");
      const store = fromUuidSync(fromUuidSync(args.chests.F).system.actor);
      const stall = scene.tokens.get(args.stall);
      await game.scenes.get(args.gridded).activate();
      return { lantern: store.items.getName("DAS free lantern")?.id ?? null, stall: stall.uuid, rope: stall.actor.items.getName("DAS test rope")?.id ?? null };`, setup);
    await pause(2000);
    const gridded = await asPlayer(`
      await view(args.gridded);
      const cursor = await hover(args.farCentre);
      const take = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.far }, looter: args.tokenB, itemIds: [], coins: true });
      const otherTake = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chests.F }, looter: null,
        itemIds: [args.ids.lantern], coins: true });
      const otherDeal = await ask("darsh-loot.shopDeal", { source: { kind: "merchant", uuid: args.ids.stall }, looter: null,
        buy: [{ id: args.ids.rope, quantity: 1 }], sell: [] });
      return { cursor, take, otherTake, otherDeal };`, { ids });
    ctx.log(`gridded scene with a token: ${JSON.stringify(gridded)}`);
    ctx.expect(["far", "go"].includes(gridded?.cursor), `compatibility: a gridded scene with the character's token, the chest far away shows « too far » (${gridded?.cursor})`);
    ctx.expect(gridded?.take?.error === setup.texts["Refus.Loin"], `compatibility: and the GM refuses it as too far (${JSON.stringify(gridded?.take)})`);
    // 8b. The character's token taken off scene B (gridded, « automatic »): no free mode there, refused as before lot 6 (owner 2026-12-21).
    await gm(`const b = game.scenes.get(args.gridded); await b.deleteEmbeddedDocuments("Token", b.tokens.filter(t => t.actorId === args.actor).map(t => t.id)); return true;`, setup);
    await pause(1500);
    const noToken = await asPlayer(`
      const cursor = await hover(args.farCentre);
      const take = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.far }, looter: game.actors.get(args.actor).uuid, itemIds: [], coins: true });
      return { cursor, take };`);
    ctx.log(`gridded scene, no token: ${JSON.stringify(noToken)}`);
    ctx.expect(["far", "go"].includes(noToken?.cursor) && (noToken?.take?.error === setup.texts["Refus.Introuvable"]),
      `OBJ-42: a gridded scene under « automatic », the player with no token: not free mode, refused as before (${JSON.stringify(noToken)})`);
    const kept = await storeF();
    ctx.expect(gridded?.otherTake?.error && gridded?.otherDeal?.error && (kept.lantern === 1) && (await actorHas("DAS test rope") === 1),
      `security: viewing scene B, a forged request on scene A's chest and merchant (A set to « always ») is refused, nothing moves (${JSON.stringify({ take: gridded?.otherTake, deal: gridded?.otherDeal })})`);
  }
};
