/**
 * Lot 1a (OBJ-07, OBJ-08): a ground pile offers neither lock nor trap. On a temporary scene, the GM drops an item (a pile):
 *  1. its settings window has no Lock and no trap section, no conversion button; the GM menu offers no « Lock »;
 *  2. the same pile locked as in an existing world: the Lock section is shown read-only with « Make it a container », saving the
 *     window keeps it locked, the menu offers « Unlock », and a player's forged take is refused (it still works);
 *  3. « Make it a container »: the region is a placed container on the same tile (`tile`, `wasPile`, tile `objectTile`), its window
 *     shows the lock as editable and offers « Back to a pile »;
 *  4. « Back to a pile »: it is the pile it was (same flag, tile `pileTile`).
 * Without the bench's player client: step 2's forged take is skipped. Restored: the viewed scene; the test scene and stores deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/tas-sans-verrou.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PREFIX = `
  const scene = game.scenes.get(args.scene);
  const region = scene.regions.get(args.region);
  const b = region.behaviors.find(x => x.type === "darsh-loot.container");
  const tile = scene.tiles.get(args.tile);
  const loc = key => game.i18n.localize("DLO." + key);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  /** The container window, rendered: its section legends, disabled fields, conversion button. */
  async function sheet() {
    await b.sheet.render({ force: true });
    for ( let i = 0; i < 20 && !b.sheet.rendered; i++ ) await wait(100);
    await wait(400);
    const el = b.sheet.element;
    const legends = [...el.querySelectorAll("fieldset > legend")].map(l => l.textContent.trim());
    const lockInput = el.querySelector('[name="system.locked"]');
    return { legends, lockShown: !!lockInput, lockDisabled: !!lockInput?.disabled, button: el.querySelector(".dlo-pile-convert button")?.textContent.trim() ?? null };
  }
  const menuLabels = async () => (await import("/modules/darsh-loot/scripts/runtime/container-menu.mjs")).gmContainerEntries(b).map(e => e.label);`;

export default {
  name: "loot — lot 1a: a pile has neither lock nor trap; make it a container and back",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const scene = await Scene.create({ name: "DAS Loot — piles (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        flags: { "darsh-loot": { test: true } } });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const [token] = actor ? await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 500, y: 400 }]) : [];
      const item = await Item.create({ name: "DAS test rope", type: "loot", flags: { "darsh-loot": { test: true } } });
      return { previous, scene: scene.id, item: item.uuid, itemId: item.id, tokenUuid: token?.uuid ?? null };`);
    if ( !ctx.expect(setup?.scene, `test scene created (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      const scene = game.scenes.get(args.scene);
      for ( const app of foundry.applications.instances.values() ) if ( app.document?.parent?.parent === scene ) await app.close();
      const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await scene?.delete();
      for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" ) await a.delete(); }
      await game.items.get(args.itemId)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    const drop = (await ctx.call("call-module-api", { moduleId: "darsh-loot", fn: "groundDrop", args: { itemUuid: setup.item, x: 650, y: 450 },
      waitMs: 8000 }))?.result;
    if ( !ctx.expect(drop?.region && drop?.tile, `GM drop: a pile (${JSON.stringify(drop)})`) ) return;
    Object.assign(setup, { region: drop.region, tile: drop.tile.id });
    await pause(1000);

    // 1. A plain pile.
    const plain = await gm(`${PREFIX}
      const s = await sheet(); await b.sheet.close();
      return { ...s, lock: loc("TrapSections.Lock.Legend"), trap: loc("TrapSections.Trap.Legend"), menu: await menuLabels(), lockLabel: loc("ContainerMenu.Lock") };`, setup);
    ctx.log(`plain pile window: ${JSON.stringify(plain?.legends)}`);
    ctx.expect(plain && !plain.legends.includes(plain.lock) && !plain.lockShown, "a pile's window has no Lock section");
    ctx.expect(plain && !plain.legends.includes(plain.trap), "a pile's window has no Trap section");
    ctx.expect(plain && !plain.button, "no conversion button on a plain pile");
    ctx.expect(plain && !plain.menu.includes(plain.lockLabel), `the GM menu offers no « Lock » on a pile (${JSON.stringify(plain?.menu)})`);

    // 2. Locked as in an existing world.
    const locked = await gm(`${PREFIX}
      await b.update({ "system.locked": true, "system.dc": 12 });
      const s = await sheet();
      await b.sheet.submit(); await wait(800);
      return { ...s, stillLocked: b.system.locked, dc: b.system.dc, make: loc("PileConvert.Make"), menu: await menuLabels(),
        unlock: loc("ContainerMenu.Unlock"), lock: loc("TrapSections.Lock.Legend") };`, setup);
    ctx.expect(locked?.legends?.includes(locked.lock) && locked.lockShown && locked.lockDisabled, `a locked pile shows its lock read-only (${JSON.stringify(locked)})`);
    ctx.expect(locked?.button === locked?.make, `« ${locked?.make} » is offered`);
    ctx.expect(locked?.stillLocked && (locked.dc === 12), "saving the window keeps the lock and its DC");
    ctx.expect(locked?.menu?.includes(locked.unlock), "the GM menu offers « Unlock » on a locked pile");
    if ( setup.tokenUuid ) {
      const take = await ctx.asPlayer(`
        const b = game.scenes.get(args.scene).regions.get(args.region).behaviors.contents[0];
        try { await game.users.activeGM.query("darsh-loot.take", { source: { kind: "container", uuid: b.uuid }, looter: args.tokenUuid,
          itemIds: [], coins: true, force: true }, { timeout: 15000 }); return "accepted"; }
        catch(err) { return "refused: " + err.message; }`, setup);
      ctx.log(`player's forged take on the locked pile: ${take}`);
      const lockedText = await gm(`return game.i18n.localize("DLO.Lock.Locked");`);
      ctx.expect(take === `refused: ${lockedText}`, "the locked pile still refuses a take, because it is locked");
    }

    // 3. Make it a container.
    const made = await gm(`${PREFIX}
      await sheet();
      b.sheet.element.querySelector(".dlo-pile-convert button")?.click();
      await wait(1500);
      const s = await sheet(); await b.sheet.close();
      return { ...s, flags: region.flags["darsh-loot"], tileFlags: scene.tiles.get(args.tile)?.flags["darsh-loot"], back: loc("PileConvert.Back"),
        locked: b.system.locked };`, setup);
    ctx.log(`converted: ${JSON.stringify({ flags: made?.flags, tile: made?.tileFlags })}`);
    ctx.expect(made?.flags?.tile === setup.tile && !made.flags.pile && made.flags.wasPile?.tile === setup.tile, "the region is a placed container on the same tile, the pile kept");
    ctx.expect(made?.tileFlags?.objectTile && !made.tileFlags.pileTile, "its tile is an object's tile");
    ctx.expect(made?.lockShown && !made.lockDisabled && made.locked, "its lock is kept and editable");
    ctx.expect(made?.button === made?.back, `« ${made?.back} » is offered`);

    // 4. Back to a pile.
    const back = await gm(`${PREFIX}
      await sheet();
      b.sheet.element.querySelector(".dlo-pile-convert button")?.click();
      await wait(1500);
      await b.sheet.close();
      return { flags: region.flags["darsh-loot"], tileFlags: scene.tiles.get(args.tile)?.flags["darsh-loot"] };`, setup);
    ctx.expect(back?.flags?.pile?.tile === setup.tile && !back.flags.tile && !back.flags.wasPile, `a pile again (${JSON.stringify(back)})`);
    ctx.expect(back?.tileFlags?.pileTile && !back.tileFlags.objectTile, "its tile is a pile's tile again");
  }
};
