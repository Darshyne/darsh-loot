/**
 * Lot 1a (OBJ-30): « Masked from players » held everywhere. On a temporary scene, a chest (a tile turned into a container zone, a
 * lantern inside), a trap zone, and a token of « claude player »'s character next to them:
 *  1. menu: the GM's ground-menu entries on the chest offer « Mask from players » and no « Lock » on a pile; masking hides the
 *     region and the chest's tile;
 *  2. player side: the masked chest is not among the containers the player sees, a forged « take » is refused and the lantern
 *     stays; a forged « disarm » of the masked (but spotted) trap zone is refused;
 *  3. to discover + masked: set « to discover » while masked, passive Perception finds nothing; shown again, the tile stays
 *     hidden (still to discover) — the two memos no longer undo each other; found, the tile comes back;
 *  4. the region's own « Hidden » box masks the tiles too, and unticking it gives them back;
 *  5. traps: a masked trapped chest does not go off when opened, a masked trap zone does not go off (fireTrap), and neither is
 *     offered to passive Perception.
 * Without the bench's player client: not applicable. Restored: the viewed scene; the test scene and the chest's store are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/objets-masques.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const IMPORTS = `
  const S = "/modules/darsh-loot/scripts/";
  const menu = await import(S + "runtime/container-menu.mjs");
  const traps = await import(S + "runtime/traps.mjs");
  const hiddenAdapter = await import(S + "adapter/hidden.mjs");
  const trapped = await import(S + "adapter/trapped.mjs");
  const scene = game.scenes.get(args.scene);
  const region = scene.regions.get(args.region);
  const chest = region.behaviors.find(b => b.type === "darsh-loot.container");
  const tile = scene.tiles.get(args.tile);
  const trapRegion = scene.regions.get(args.trapRegion);
  const trap = trapRegion.behaviors.find(b => b.type === "darsh-loot.trap");
  const token = scene.tokens.get(args.token);
  const wait = ms => new Promise(r => setTimeout(r, ms));`;

export default {
  name: "loot — lot 1a: masked from players is held everywhere",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    /** A module test function, asked then polled until it has settled (the connector waits 8 s at most per call). */
    async function api(fn, args) {
      let r = await ctx.call("call-module-api", { moduleId: "darsh-loot", fn, args, waitMs: 8000 });
      for ( let i = 0; r && (r.settled === false) && (i < 10); i++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 8000 });
      return r?.result;
    }

    // The scene: the player's character, a chest tile turned into a container, a trap zone beside it.
    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !player || !actor ) return { missing: true };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const scene = await Scene.create({ name: "DAS Loot — masked (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        flags: { "darsh-loot": { test: true } } });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 400, y: 400 }]);
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/chest.svg" }, x: 600, y: 400, width: 100, height: 100 }]);
      const [trapRegion] = await scene.createEmbeddedDocuments("Region", [{ name: "Trap (test)",
        shapes: [{ type: "rectangle", x: 400, y: 600, width: 100, height: 100 }],
        behaviors: [{ name: "Trap", type: "darsh-loot.trap", system: { armed: true, hidden: { enabled: true, found: true } } }] }]);
      await new Promise(r => setTimeout(r, 1000));
      return { previous, scene: scene.id, token: token.id, tokenUuid: token.uuid, tile: tile.id, trapRegion: trapRegion.id };`);
    if ( setup?.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(setup?.scene, `test scene created (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      const scene = game.scenes.get(args.scene);
      const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await scene?.delete();
      for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" ) await a.delete(); }
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const zone = await api("zoneFromTile", { tileId: setup.tile, kind: "container", name: "Chest (test)" });
    if ( !ctx.expect(zone?.id, `chest zone made from the tile (${JSON.stringify(zone?.id)})`) ) return;
    Object.assign(setup, { region: zone.id });
    await pause(1500);
    const stocked = await gm(`${IMPORTS}
      for ( let i = 0; i < 20 && !chest.system.actor; i++ ) await wait(250);
      const store = fromUuidSync(chest.system.actor ?? "", { strict: false });
      if ( !store ) return { store: null };
      const [lantern] = await store.createEmbeddedDocuments("Item", [{ name: "DAS test lantern", type: "loot" }]);
      return { store: store.uuid, item: lantern.id, chest: chest.uuid, trap: trap.uuid };`, setup);
    if ( !ctx.expect(stocked?.store, `the chest has its store (${JSON.stringify(stocked)})`) ) return;
    Object.assign(setup, stocked);

    // 1. The GM's menu on the chest, then « Mask from players ».
    const masked = await gm(`${IMPORTS}
      const loc = key => game.i18n.localize("DLO." + key);
      const labels = menu.gmContainerEntries(chest).map(e => e.label);
      const entry = menu.gmContainerEntries(chest).find(e => e.label === loc("ContainerMenu.Hide"));
      await entry?.run();
      await wait(1500);
      return { labels, mask: loc("ContainerMenu.Hide"), lock: loc("ContainerMenu.Lock"), ran: !!entry, regionHidden: region.hidden,
        tileHidden: scene.tiles.get(args.tile).hidden, memo: region.getFlag("darsh-loot", "gmHidden") ?? null };`, setup);
    ctx.log(`GM menu: ${JSON.stringify(masked?.labels)}`);
    ctx.expect(masked?.ran, `« ${masked?.mask} » is offered to the GM on the chest`);
    ctx.expect(masked?.labels?.includes(masked.lock), "a container (not a pile) still offers « Lock »");
    ctx.expect(masked?.regionHidden && masked?.tileHidden, `masked: region and tile hidden (${JSON.stringify(masked)})`);
    ctx.expect(masked?.memo && (masked.memo[setup.tile] === false), "the tile's state before masking is kept");

    // 2. Player side: not seen, a forged take and a forged disarm are refused.
    await gm(`${IMPORTS} await trapRegion.update({ hidden: true }); return true;`, setup);
    await pause(1000);
    const player = await ctx.asPlayer(`
      const S = "/modules/darsh-loot/scripts/";
      const containers = (await import(S + "adapter/container-behavior.mjs")).sceneContainers(game.scenes.get(args.scene));
      const ask = async (name, payload) => {
        try { await game.users.activeGM.query(name, payload, { timeout: 15000 }); return "accepted"; }
        catch(err) { return "refused: " + err.message; }
      };
      const take = await ask("darsh-loot.take", { source: { kind: "container", uuid: args.chest }, looter: args.tokenUuid,
        itemIds: [args.item], coins: false });
      const disarm = await ask("darsh-loot.disarm", { behavior: args.trap, looter: args.tokenUuid, total: 40 });
      return { user: game.user.name, gm: game.user.isGM, seen: containers.some(b => b.uuid === args.chest), take, disarm };`, setup);
    ctx.log(`player client: ${JSON.stringify(player)}`);
    if ( !ctx.expect(player && !player.gm, `a player client answered (${player?.user})`) ) return;
    ctx.expect(!player.seen, "the masked chest is not among the containers the player sees");
    ctx.expect(String(player.take).startsWith("refused"), `a forged take on the masked chest is refused (${player.take})`);
    ctx.expect(String(player.disarm).startsWith("refused"), `a forged disarm of the masked trap is refused (${player.disarm})`);
    const after = await gm(`${IMPORTS}
      const store = fromUuidSync(args.store);
      return { lantern: store.items.has(args.item), trapArmed: trap.system.armed, disarmed: !!trap.system.disarmed };`, setup);
    ctx.expect(after?.lantern, "the lantern is still in the chest");
    ctx.expect(after?.trapArmed && !after?.disarmed, `the masked trap is still armed (${JSON.stringify(after)})`);

    // 3. To discover while masked: nothing found; shown again, still hidden; found, back.
    const discovery = await gm(`${IMPORTS}
      await chest.update({ "system.hidden": { enabled: true, found: false, dc: 1, passive: 60, skill: "prc" } });
      await wait(1500);
      const offered = hiddenAdapter.concealedThings(scene).length > 0;
      return { offered, tileHidden: scene.tiles.get(args.tile).hidden, concealed: !!region.getFlag("darsh-loot", "concealed") };`, setup);
    ctx.expect(discovery && !discovery.offered, `masked and to discover: not offered to Perception (${JSON.stringify(discovery)})`);
    const passive = await api("hiddenPassive", { tokenId: setup.token });
    await pause(1000);
    const notFound = await gm(`${IMPORTS} return { found: chest.system.hidden.found };`, setup);
    ctx.expect(notFound && !notFound.found, `passive Perception does not find the masked chest (${JSON.stringify(passive)})`);
    const shown = await gm(`${IMPORTS}
      const loc = key => game.i18n.localize("DLO." + key);
      const entry = menu.gmContainerEntries(chest).find(e => e.label === loc("ContainerMenu.Show"));
      await entry?.run();
      await wait(1500);
      return { ran: !!entry, regionHidden: region.hidden, tileHidden: scene.tiles.get(args.tile).hidden, memo: region.getFlag("darsh-loot", "gmHidden") ?? null };`, setup);
    ctx.expect(shown?.ran && !shown.regionHidden && !shown.memo, `shown to players again (${JSON.stringify(shown)})`);
    ctx.expect(shown?.tileHidden, "shown again but still to discover: the tile stays hidden");
    await api("hiddenPassive", { tokenId: setup.token });
    await pause(1500);
    let found = await gm(`${IMPORTS} return { found: chest.system.hidden.found, tileHidden: scene.tiles.get(args.tile).hidden };`, setup);
    ctx.log(`passive Perception once shown: ${found?.found ? "found" : "not found (sight on the bench), marked found by the GM"}`);
    if ( !found?.found ) {
      await api("hiddenSet", { regionId: setup.region, found: true });
      await pause(1000);
      found = await gm(`${IMPORTS} return { found: chest.system.hidden.found, tileHidden: scene.tiles.get(args.tile).hidden };`, setup);
    }
    ctx.expect(found?.found && !found.tileHidden, `found: the tile comes back (${JSON.stringify(found)})`);
    // Witness: the same forged take, now that the chest is shown and found, is no longer refused as « not found ».
    const witness = await ctx.asPlayer(`
      try { await game.users.activeGM.query("darsh-loot.take", { source: { kind: "container", uuid: args.chest }, looter: args.tokenUuid,
        itemIds: [args.item], coins: false }, { timeout: 15000 }); return "accepted"; }
      catch(err) { return "refused: " + err.message; }`, setup);
    ctx.expect(witness !== player.take, `witness: shown and found, the same take gets another answer (${witness})`);

    // 4. The region's own « Hidden » box.
    const box = await gm(`${IMPORTS}
      await region.update({ hidden: true }); await wait(1500);
      const on = scene.tiles.get(args.tile).hidden;
      await region.update({ hidden: false }); await wait(1500);
      return { on, off: scene.tiles.get(args.tile).hidden };`, setup);
    ctx.expect(box?.on && !box.off, `the region's own Hidden box masks and shows the tile (${JSON.stringify(box)})`);

    // 5. Traps: a masked trapped chest opened, a masked trap zone fired.
    const fired = await gm(`${IMPORTS}
      await chest.update({ "system.trap": { enabled: true, armed: true, trigger: "open", hidden: { enabled: true, found: false } } });
      await region.update({ hidden: true }); await wait(1500);
      const chestFired = await traps.springTrap(chest, token, "open");
      const zoneFired = await traps.fireTrap(trap, token);
      const offered = trapped.concealedTraps(scene).length;
      await wait(500);
      const h = trapped.trapHandle(region.behaviors.get(chest.id));
      return { chestFired, zoneFired, offered, chestArmed: h?.trap.armed, zoneArmed: trap.system.armed, masked: trapped.trapMasked(h) };`, setup);
    ctx.expect(fired && !fired.chestFired && fired.chestArmed, `opening the masked trapped chest sets nothing off (${JSON.stringify(fired)})`);
    ctx.expect(fired && !fired.zoneFired && fired.zoneArmed, "the masked trap zone does not go off");
    ctx.expect(fired?.offered === 0, "no masked trap is offered to passive Perception");
  }
};
