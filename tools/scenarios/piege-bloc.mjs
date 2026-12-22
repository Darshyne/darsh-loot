/**
 * Lot 3a (2026-12-21) — a trap is one block (TRP-09, TRP-10, TRP-50, TRP-51, TRP-83, TRP-84). On a temporary scene, at the GM:
 *  1. two trap zones share one trigger slab; one has a tile as origin; a trapped chest has an effect area. The groups are read from the
 *     links already there: nothing is written on the traps (TRP-50, TRP-51);
 *  2. deleting the first trap's effect area is refused, ONE confirmation opens; « Cancel »: nothing changed;
 *  3. again, « Delete the trap »: its area and its origin tile go, the shared slab stays and the other trap still has it (TRP-83);
 *     a private message to the GM carries « Restore the trap »;
 *  4. the button recreates the area and the tile with the same ids: the trap reads its trigger and origin again (TRP-84);
 *  5. deleting the chest's effect area: the area goes, the chest, its region, its behavior and its store stay; the trap is off (TRP-10);
 *  6. the slab and the second trap's area deleted together: one confirmation for both, naming both traps;
 *  7. the GM's right-click menu on a trap has « Delete the trap »; it goes through the same confirmation;
 *  8. a zone whose trigger is a chest's region (the chest made from a tile): deleting the zone keeps the chest's region AND its tile
 *     (review of 2026-12-21: a kept block element keeps what it uses);
 *  9. lot 3a-4: « Disable (out of play) » from the GM's menu on Trap A masks its whole group (area, remote slab, origin tile); a token
 *     walking onto the masked slab sets nothing off; a forged disarm from « claude player » (trap spotted, token beside it) is refused;
 *     « Put back in play » shows the group again, the tile as it was;
 * 10. lot 3a-4: the slab's own core « Hidden » box masks the whole group too (area follows), and shows it back;
 * 11. a zone whose image is both its linked tile and its origin: disabled, then put back in play — the player sees the image again;
 * 12. a trap token out of play is invisible to players, and visible again once put back in play;
 * 13. a trap sharing the slab with Trap A: disabling Trap A names it to the GM as out of play too.
 * Needs the bench's player client (step 9): without it, not applicable.
 * Restored: the viewed scene, the test scene and its stores, the messages.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/piege-bloc.mjs"`
 * (on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<that path>"`).
 */
const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a.options?.classes?.includes("dlo-trap-delete") && a.rendered);
  const answer = async yes => {
    const d = await until(() => dialogs()[0] ?? null);
    if ( !d ) return { open: 0 };
    await new Promise(r => setTimeout(r, 300));
    const out = { open: dialogs().length, text: d.element.innerText, raw: d.element.innerHTML.includes("DLO.") };
    d.element.querySelector('button[data-action="' + (yes ? "yes" : "no") + '"]').click();
    await until(() => !dialogs().length);
    await new Promise(r => setTimeout(r, yes ? 1500 : 300));
    return out;
  };
  const scene = game.scenes.get(args.scene);
  const has = (kind, id) => scene.getEmbeddedCollection(kind).has(id);
  const trapOf = uuid => { const b = fromUuidSync(uuid, { strict: false }); return b ? { trigger: b.system.triggerRegion, source: b.system.source?.uuid } : null; };`;

export default {
  name: "loot — lot 3a: a trap is one block (delete the whole trap, keep the chest and the shared slab, restore, mask the group)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await ctx.call("run-script", { waitMs: 30000, code: `
      const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — trap block (test)", width: 2000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const square = (x, y, n=1) => [{ type: "rectangle", x, y, width: 100 * n, height: 100 * n }];
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/trap.svg" }, x: 900, y: 300, width: 100, height: 100 }]);
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [slab, areaA, areaB, chest, blast] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test slab", shapes: square(500, 500) },
        { name: "DAS test area A", shapes: square(400, 400, 3) },
        { name: "DAS test area B", shapes: square(500, 800, 2) },
        { name: "DAS test chest", shapes: square(1300, 300), behaviors: [{ type: "darsh-loot.container" }] },
        { name: "DAS test chest blast", shapes: square(1200, 200, 3) }]),
        "DAS test slab", "DAS test area A", "DAS test area B", "DAS test chest", "DAS test chest blast");
      const hidden = { enabled: true, found: false };
      await areaA.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap A",
        system: { label: "Trap A", triggerRegion: slab.uuid, source: { uuid: tile.uuid, hidden }, hidden } }]);
      await areaB.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap B",
        system: { label: "Trap B", triggerRegion: slab.uuid, hidden } }]);
      const npc = await Actor.implementation.create({ name: "DAS test hand", type: "npc", flags: TEST });
      const [hand] = await scene.createEmbeddedDocuments("Token", [{ name: npc.name, actorId: npc.id, x: 100, y: 100 }]);
      const store = chest.behaviors.contents[0];
      await store.update({ "system.trap.enabled": true, "system.trap.effectRegion": blast.uuid });
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      await new Promise(r => setTimeout(r, 1500));
      const actor = await until(() => fromUuidSync(scene.regions.get(chest.id).behaviors.contents[0].system.actor ?? "", { strict: false }));
      return { previous, scene: scene.id, since: Date.now() - 1, tile: tile.id, slab: slab.id, areaA: areaA.id, areaB: areaB.id, chest: chest.id, blast: blast.id,
        trapA: areaA.behaviors.contents[0].uuid, trapB: areaB.behaviors.contents[0].uuid, hand: hand.uuid, store: store.uuid, actor: actor?.uuid ?? null,
        viewed: canvas.scene?.id === scene.id };` }).then(r => r?.result);
    ctx.restore(() => gm(`
      for ( const d of dialogs() ) await d.close();
      const p = args.previous;
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test") || (a.getFlag("darsh-loot", "containerOf") ?? "").includes(args.scene));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      const cards = game.messages.filter(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "trapRestore")).map(m => m.id);
      if ( cards.length ) await ChatMessage.implementation.deleteDocuments(cards);
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( !ctx.expect(setup?.viewed && setup.actor, `scene ready, the chest has its store (${JSON.stringify(setup)})`) ) return;

    // 1. The groups, read from what is there.
    const groups = await gm(`
      const api = game.modules.get("darsh-loot").api;
      const { sceneTrapGroups } = await import("/modules/darsh-loot/scripts/adapter/trap-group.mjs");
      const { traps, index } = sceneTrapGroups(scene);
      const slab = scene.regions.get(args.slab).uuid;
      return { count: traps.length, kinds: traps.map(t => t.kind).sort(), slabTraps: (index.get(slab) ?? []).length,
        tileIn: (index.get(scene.tiles.get(args.tile).uuid) ?? []).length, api: !!api };`, setup);
    ctx.expect(groups?.count === 3 && groups.kinds.join() === "container,zone,zone" && groups.slabTraps === 2 && groups.tileIn === 1,
      `three traps read as blocks; the slab belongs to both zones, the tile to trap A (${JSON.stringify(groups)})`);

    // 2. Refused, one confirmation, cancelled.
    const cancelled = await gm(`
      const out = await scene.deleteEmbeddedDocuments("Region", [args.areaA]);
      const dialog = await answer(false);
      return { returned: out.length, dialog, area: has("Region", args.areaA), tile: has("Tile", args.tile), trap: trapOf(args.trapA) };`, setup);
    ctx.expect(cancelled?.returned === 0 && cancelled.dialog.open === 1 && !cancelled.dialog.raw, `the deletion is held, one confirmation opens (${JSON.stringify(cancelled?.dialog)})`);
    ctx.expect(/Trap A/.test(cancelled?.dialog.text ?? "") && /DAS test slab/.test(cancelled?.dialog.text ?? "") && /Trap B/.test(cancelled?.dialog.text ?? ""),
      "the confirmation names the trap, and the slab kept because Trap B uses it");
    ctx.expect(cancelled?.area && cancelled.tile && cancelled.trap?.trigger, "« Cancel »: nothing deleted");

    // 3. Confirmed.
    const deleted = await gm(`
      await scene.deleteEmbeddedDocuments("Region", [args.areaA]);
      const dialog = await answer(true);
      const card = await until(() => game.messages.find(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "trapRestore")));
      return { dialog: dialog.open, area: has("Region", args.areaA), tile: has("Tile", args.tile), slab: has("Region", args.slab),
        trapB: trapOf(args.trapB), slabUuid: scene.regions.get(args.slab)?.uuid, card: card ? { bare: !/Trap A|Trap B|slab/.test(JSON.stringify(card.toObject())), shown: /Trap A/.test((await card.renderHTML()).textContent), whisper: card.whisper, gm: card.whisper.every(id => game.users.get(id)?.isGM) } : null };`, setup);
    ctx.expect(deleted?.dialog === 1 && !deleted.area && !deleted.tile, `« Delete the trap »: its area and its origin tile are gone (${JSON.stringify(deleted)})`);
    ctx.expect(deleted?.slab && deleted.trapB?.trigger === deleted.slabUuid, "the shared slab stays, Trap B still uses it (TRP-83)");
    ctx.expect(deleted?.card?.whisper.length === 1 && deleted.card.gm, "a private message to the GM");
    ctx.expect(deleted?.card?.bare && deleted.card.shown, `it names the trap on the GM's screen, not in what every client receives (${JSON.stringify(deleted?.card)})`);

    // 4. Restore.
    const restored = await gm(`
      const card = game.messages.find(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "trapRestore"));
      const html = await card.renderHTML();
      document.body.append(html);
      const button = html.querySelector("button.dlo-trap-restore");
      const before = { found: !!button, disabled: button?.disabled };
      button?.click();
      await until(() => has("Region", args.areaA) && has("Tile", args.tile), 8000);
      await new Promise(r => setTimeout(r, 1000));
      html.remove();
      const area = scene.regions.get(args.areaA);
      const behavior = area?.behaviors.contents.find(b => b.type === "darsh-loot.trap");
      return { before, area: !!area, tile: has("Tile", args.tile), sameId: behavior?.uuid === args.trapA, trap: trapOf(args.trapA),
        slab: scene.regions.get(args.slab)?.uuid, tileUuid: scene.tiles.get(args.tile)?.uuid };`, setup);
    ctx.expect(restored?.before.found && !restored.before.disabled, `the button is there and live (${JSON.stringify(restored?.before)})`);
    ctx.expect(restored?.area && restored.tile && restored.sameId && restored.trap?.trigger === restored.slab && restored.trap.source === restored.tileUuid,
      `« Restore the trap »: area, behavior and tile back with their ids, the links hold (${JSON.stringify(restored)})`);

    // 5. The chest's effect area.
    const chest = await gm(`
      await scene.deleteEmbeddedDocuments("Region", [args.blast]);
      const dialog = await answer(true);
      const store = fromUuidSync(args.store, { strict: false });
      return { dialog: dialog.open, text: dialog.text, blast: has("Region", args.blast), chest: has("Region", args.chest), store: !!store,
        trap: store?.system.trap.enabled, effect: store?.system.trap.effectRegion ?? null, actor: !!fromUuidSync(args.actor, { strict: false }) };`, setup);
    ctx.expect(chest?.dialog === 1 && !chest.blast, `the chest's effect area is deleted (${JSON.stringify(chest)})`);
    ctx.expect(chest?.chest && chest.store && chest.actor && (chest.trap === false) && !chest.effect,
      "the chest, its behavior and its store stay; only its trap is off (TRP-10)");

    // 6. Two elements at once: one confirmation.
    const both = await gm(`
      await scene.deleteEmbeddedDocuments("Region", [args.slab, args.areaB]);
      const dialog = await answer(false);
      return { dialog, slab: has("Region", args.slab), areaB: has("Region", args.areaB) };`, setup);
    ctx.expect(both?.dialog.open === 1 && /Trap A/.test(both.dialog.text) && /Trap B/.test(both.dialog.text) && both.slab && both.areaB,
      `the slab and Trap B's area together: one confirmation naming both traps; cancelled, both stay (${JSON.stringify(both?.dialog?.open)})`);

    // 7. The GM's menu.
    const menu = await gm(`
      const label = game.i18n.localize("DLO.TrapDelete.Menu");
      const entries = [];
      Hooks.callAll("dnd5e-combat.groundMenu", entries, { token: fromUuidSync(args.hand), point: { x: 550, y: 850 } });
      const entry = entries.find(e => e.label === label);
      if ( !entry ) return { found: false, labels: entries.map(e => e.label) };
      entry.run();
      const dialog = await answer(true);
      return { found: true, dialog: dialog.open, areaB: has("Region", args.areaB), slab: has("Region", args.slab) };`, setup);
    ctx.expect(menu?.found && menu.dialog === 1 && !menu.areaB, `the GM's « Delete the trap » entry, through the confirmation (${JSON.stringify(menu)})`);
    ctx.expect(menu?.slab, "the slab is still Trap A's: it stays");

    // 8. A zone triggered by a chest's region: the chest keeps its region and its image.
    const onChest = await gm(`
      const [image] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/chest.svg" }, x: 1650, y: 1250, width: 100, height: 100 }]);
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [box, gas] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test chest two", shapes: [{ type: "rectangle", x: 1600, y: 1200, width: 100, height: 100 }],
          flags: { "darsh-loot": { tile: image.id } }, behaviors: [{ type: "darsh-loot.container" }] },
        { name: "DAS test gas", shapes: [{ type: "rectangle", x: 1500, y: 1100, width: 300, height: 300 }] }]),
        "DAS test chest two", "DAS test gas");
      await gas.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap C",
        system: { label: "Trap C", triggerRegion: box.uuid, hidden: { enabled: true, found: false } } }]);
      await new Promise(r => setTimeout(r, 800));
      await scene.deleteEmbeddedDocuments("Region", [gas.id]);
      const dialog = await answer(true);
      return { dialog: dialog.open, text: dialog.text, gas: has("Region", gas.id), box: has("Region", box.id), image: has("Tile", image.id),
        container: scene.regions.get(box.id)?.behaviors.some(b => b.type === "darsh-loot.container") ?? false };`, setup);
    ctx.expect(onChest?.dialog === 1 && !onChest.gas, `the zone triggered by a chest is deleted (${JSON.stringify(onChest)})`);
    ctx.expect(onChest?.box && onChest.container && onChest.image, "the chest keeps its region, its container and its image tile");

    // 9. Mask Trap A from the GM's menu: the whole group; its remote trigger does not set it off; a player's disarm is refused.
    const masked = await gm(`
      const trapped = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !actor ) return { missing: true };
      const [pc] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 600, y: 500 }]);
      const behavior = fromUuidSync(args.trapA);
      await behavior.update({ "system.hidden.found": true });   // spotted: only the mask can refuse the disarm
      const tileBefore = scene.tiles.get(args.tile).hidden;
      const label = game.i18n.localize("DLO.ContainerMenu.Hide");
      const entries = [];
      Hooks.callAll("dnd5e-combat.groundMenu", entries, { token: fromUuidSync(args.hand), point: { x: 450, y: 450 } });
      const entry = entries.find(e => e.label === label);
      if ( !entry ) return { found: false, labels: entries.map(e => e.label) };
      await entry.run();
      const all = await until(() => scene.regions.get(args.slab)?.hidden && scene.regions.get(args.areaA)?.hidden && scene.tiles.get(args.tile)?.hidden, 5000);
      const armedBefore = behavior.system.armed;
      await fromUuidSync(args.hand).update({ x: 500, y: 500 });
      await new Promise(r => setTimeout(r, 2500));
      return { found: true, all: !!all, tileBefore, armedBefore, armed: behavior.system.armed, masked: trapped.trapMasked(trapped.trapHandle(behavior)),
        pc: pc.uuid };`, setup);
    if ( masked?.missing ) { ctx.log("no character owned by « claude player »: steps 9-10 not applicable"); return; }
    ctx.expect(masked?.found && masked.all && masked.masked, `« Disable (out of play) » masks area, remote slab and origin tile (${JSON.stringify(masked)})`);
    ctx.expect(masked?.armedBefore && masked.armed, "a token walking onto the masked remote slab sets nothing off");
    const forged = await ctx.asPlayer(`
      try { await game.users.activeGM.query("darsh-loot.disarm", { behavior: args.trapA, looter: args.pc, total: 40 }, { timeout: 15000 }); return "accepted"; }
      catch(err) { return "refused: " + err.message; }`, { trapA: setup.trapA, pc: masked?.pc });
    ctx.expect(String(forged).startsWith("refused"), `a forged disarm of the masked trap is refused (${forged})`);
    const shown = await gm(`
      const label = game.i18n.localize("DLO.ContainerMenu.Show");
      const entries = [];
      Hooks.callAll("dnd5e-combat.groundMenu", entries, { token: fromUuidSync(args.hand), point: { x: 450, y: 450 } });
      const entry = entries.find(e => e.label === label);
      if ( !entry ) return { found: false, labels: entries.map(e => e.label) };
      await entry.run();
      const back = await until(() => !scene.regions.get(args.slab)?.hidden && !scene.regions.get(args.areaA)?.hidden, 5000);
      await new Promise(r => setTimeout(r, 500));
      return { found: true, back: !!back, tile: scene.tiles.get(args.tile).hidden, memo: scene.tiles.get(args.tile).getFlag("darsh-loot", "trapMaskWas") ?? null };`, setup);
    ctx.expect(shown?.found && shown.back && (shown.tile === masked?.tileBefore) && (shown.memo === null),
      `« Put back in play »: the group is shown, the tile as it was (${JSON.stringify(shown)})`);

    // 10. The slab's own core « Hidden » box: the whole group follows.
    const box = await gm(`
      await scene.regions.get(args.slab).update({ hidden: true });
      const on = await until(() => scene.regions.get(args.areaA)?.hidden, 5000);
      await scene.regions.get(args.slab).update({ hidden: false });
      const off = await until(() => !scene.regions.get(args.areaA)?.hidden, 5000);
      return { on: !!on, off: !!off };`, setup);
    ctx.expect(box?.on && box.off, `the slab's own Hidden box masks and shows the whole group (${JSON.stringify(box)})`);

    // 11-13. Through the same function as the menu entry (runtime/trap-mask.mjs).
    const more = await gm(`
      const { maskTrapGroup } = await import("/modules/darsh-loot/scripts/runtime/trap-mask.mjs");
      const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
      const shownTrap = { enabled: false, found: false };
      // 11. Image = linked tile = origin.
      const [idol] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/statue.svg" }, x: 1550, y: 450, width: 100, height: 100 }]);
      const [shrine] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test shrine",
        shapes: [{ type: "rectangle", x: 1500, y: 400, width: 200, height: 200 }], flags: { "darsh-loot": { tile: idol.id } } }]);
      const [idolTrap] = await shrine.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap I",
        system: { label: "Trap I", source: { uuid: idol.uuid, hidden: shownTrap }, hidden: shownTrap } }]);
      await new Promise(r => setTimeout(r, 800));
      const idolBefore = scene.tiles.get(idol.id).hidden;
      await maskTrapGroup(trapHandle(idolTrap), true);
      await until(() => scene.tiles.get(idol.id).hidden, 4000);
      const idolOut = scene.tiles.get(idol.id).hidden;
      await maskTrapGroup(trapHandle(idolTrap), false);
      await until(() => !scene.tiles.get(idol.id).hidden, 4000);
      await new Promise(r => setTimeout(r, 800));
      // 12. A shown trap token.
      const npc = game.actors.find(a => a.getFlag("darsh-loot", "test") && a.name === "DAS test hand");
      const [statue] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test statue", actorId: npc.id, x: 1600, y: 1600,
        flags: { "darsh-loot": { trap: { enabled: true, hidden: shownTrap } } } }]);
      await new Promise(r => setTimeout(r, 1200));
      const tokenBefore = scene.tokens.get(statue.id).hidden;
      await maskTrapGroup(trapHandle(scene.tokens.get(statue.id)), true);
      await new Promise(r => setTimeout(r, 1200));
      const tokenOut = scene.tokens.get(statue.id).hidden;
      await maskTrapGroup(trapHandle(scene.tokens.get(statue.id)), false);
      await new Promise(r => setTimeout(r, 1200));
      // 13. Trap D shares the slab with Trap A.
      const [areaD] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test area D", shapes: [{ type: "rectangle", x: 300, y: 1300, width: 200, height: 200 }] }]);
      await areaD.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Trap D",
        system: { label: "Trap D", triggerRegion: scene.regions.get(args.slab).uuid, hidden: { enabled: true, found: false } } }]);
      await new Promise(r => setTimeout(r, 800));
      const others = await maskTrapGroup(trapHandle(fromUuidSync(args.trapA)), true);
      const text = game.i18n.format("DLO.TrapMask.AlsoOut", { names: others.join(", ") });
      await maskTrapGroup(trapHandle(fromUuidSync(args.trapA)), false);
      return { idol: idol.id, idolBefore, idolOut, idolBack: scene.tiles.get(idol.id).hidden, idolMemo: scene.tiles.get(idol.id).getFlag("darsh-loot", "trapMaskWas") ?? null,
        statue: statue.id, tokenBefore, tokenOut, tokenBack: scene.tokens.get(statue.id).hidden, others, text };`, setup);
    ctx.expect(more && !more.idolBefore && more.idolOut && !more.idolBack && (more.idolMemo === null),
      `an image that is both linked tile and origin: hidden out of play, visible again once put back (${JSON.stringify(more)})`);
    const seen = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      return { idol: scene.tiles.get(args.idol)?.hidden, statue: scene.tokens.get(args.statue)?.hidden };`, { scene: setup.scene, idol: more?.idol, statue: more?.statue });
    ctx.expect(seen && (seen.idol === false) && (seen.statue === false), `the player sees the image and the trap token again (${JSON.stringify(seen)})`);
    ctx.expect(more && !more.tokenBefore && more.tokenOut && !more.tokenBack, "a trap token out of play is invisible to players, visible again once put back");
    ctx.expect(more?.others?.includes("Trap D") && !/DLO\./.test(more.text), `the GM is told Trap D is out of play too (${more?.text})`);
  }
};
