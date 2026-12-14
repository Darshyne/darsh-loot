/**
 * Issue darsh-loot#30 — on a scene whose Token Vision is OFF, a player could not click, search or highlight a container, a ground
 * pile, a lever or a spotted trap: `pointSeen` asked the core's `testVisibility`, which answers `game.user.isGM` when no vision
 * source is active (client/canvas/groups/visibility.mjs:843-846) — always false for a player there.
 *
 * Played on a real player client (« claude player », the bench's player instance), once on a scene with Token Vision OFF and once
 * with it ON, same layout: the character stands at (300,300); a chest A beside it, a chest B behind a sight wall, a chest C far
 * away, a hidden chest H not yet found, and a pile the player drops on the ground. For each, what the player's client offers (the
 * cursor over it, the « Search » entry of the cell menu) and what the active GM answers to a take request.
 *   Token Vision OFF: A and the pile are offered; H is not; B is offered but the GM refuses it (a wall is in the way), C too (far).
 *   Token Vision ON: as before, except that B, behind the wall, is not even seen (so not offered), and the GM still refuses it.
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/player-no-token-vision.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`). Without the bench's player
 * client: not applicable. Restored: active scene, both scenes and their stores, the test items.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "loot — a player finds, searches and highlights what is at reach, on a scene without Token Vision (#30) and with it",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;
    const who = await ctx.asPlayer(`return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null };`);
    if ( !ctx.expect(who && !who.gm && who.activeGM, `a player client (${who?.user}) with an active GM (${who?.activeGM})`) ) return;
    const previous = await gm(`return { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, paused: game.paused };`);

    for ( const tokenVision of [false, true] ) {
      const tag = tokenVision ? "Token Vision ON" : "Token Vision OFF";
      const setup = await gm(`
        const player = game.users.find(u => u.name === "claude player");
        const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
        if ( !player || !actor ) return { missing: true };
        const scene = await Scene.create({ name: "DAS Loot — no token vision (test)", width: 2000, height: 2000, padding: 0,
          grid: { size: 100, distance: 5 }, tokenVision: args.tokenVision, environment: { darknessLevel: 0, globalLight: { enabled: true } },
          flags: { "darsh-loot": { test: true } } });
        const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 300,
          sight: { enabled: true, range: 60 } }]);
        // A sight wall on the line x = 400 (between the character and chest B).
        await scene.createEmbeddedDocuments("Wall", [{ c: [400, 200, 400, 500], move: 20, sight: 20, light: 20, sound: 20 }]);
        const rect = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
        const container = (name, x, y, system = {}) => ({ name, shapes: rect(x, y), behaviors: [{ type: "darsh-loot.container", name, system }] });
        const regions = await scene.createEmbeddedDocuments("Region", [
          container("Chest A (test)", 200, 300), container("Chest B (test)", 400, 300), container("Chest C (test)", 300, 900),
          container("Chest H (test)", 300, 200, { hidden: { enabled: true, dc: 30, passive: 0 } })]);
        const items = await actor.createEmbeddedDocuments("Item", [
          { name: "DAS test lantern", type: "loot", system: { quantity: 1 }, flags: { "darsh-loot": { test: true } } }]);
        await scene.activate();
        if ( game.paused ) game.togglePause(false, { broadcast: true });
        for ( let i = 0; i < 40 && regions.some(r => !r.behaviors.contents[0].system.actor); i++ ) await new Promise(r => setTimeout(r, 250));
        return { scene: scene.id, actor: actor.id, token: token.id, tokenUuid: token.uuid, item: items[0].uuid,
          chests: Object.fromEntries(regions.map(r => [r.name.split(" ")[1], r.behaviors.contents[0].uuid])),
          centers: Object.fromEntries(regions.map(r => [r.name.split(" ")[1], { x: r.shapes[0].x + 50, y: r.shapes[0].y + 50 }])) };`, { tokenVision });
      if ( setup?.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
      if ( !ctx.expect(setup?.scene, `[${tag}] test scene created and active (${JSON.stringify(setup)})`) ) return;
      ctx.restore(() => gm(`
        const scene = game.scenes.get(args.scene);
        const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
        for ( const app of foundry.applications.instances.values() ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
        if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
        else if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
        await scene?.delete();
        for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" ) await a.delete(); }
        const actor = game.actors.get(args.actor);
        const left = actor?.items.filter(i => i.getFlag("darsh-loot", "test")).map(i => i.id) ?? [];
        if ( left.length ) await actor.deleteEmbeddedDocuments("Item", left);
        if ( args.previous.paused && !game.paused ) game.togglePause(true, { broadcast: true });
        return true;`, { ...setup, previous }).catch(err => ctx.log(`cleanup: ${err.message}`)));
      await pause(2500);

      // The player views the scene, controls the character and drops the item on the cell below it (the canvas gesture).
      const dropped = await ctx.asPlayer(`
        const scene = game.scenes.get(args.scene);
        if ( canvas.scene?.id !== scene.id ) await scene.view();
        for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 1500));
        canvas.tokens.get(args.token)?.control({ releaseOthers: true });
        Hooks.call("dropCanvasData", canvas, { type: "Item", uuid: args.item, x: 350, y: 450 });
        await new Promise(r => setTimeout(r, 4000));
        return { vision: canvas.visibility.tokenVision, controlled: canvas.tokens.controlled.length };`, { scene: setup.scene, token: setup.token, item: setup.item });
      ctx.expect(dropped?.vision === tokenVision && dropped.controlled === 1,
        `[${tag}] the player client sees this scene with Token Vision ${tokenVision ? "on" : "off"} and controls the character (${JSON.stringify(dropped)})`);
      const pile = await gm(`
        const r = game.scenes.get(args.scene).regions.find(r => r.getFlag("darsh-loot", "pile"));
        if ( !r ) return null;
        const b = r.bounds;
        return { uuid: r.behaviors.contents[0]?.uuid, center: { x: b.x + (b.width / 2), y: b.y + (b.height / 2) } };`, { scene: setup.scene });
      if ( !ctx.expect(pile?.uuid, `[${tag}] the dropped item became a pile (${JSON.stringify(pile)})`) ) continue;

      /** What the player's client offers at a point (the cursor over it, the cell menu) and what the GM says to a take request. */
      const probe = (name, uuid, point) => ctx.asPlayer(`
        const view = canvas.app.view;
        const move = async p => {
          const c = canvas.clientCoordinatesFromCanvas(p);
          view.dispatchEvent(new PointerEvent("pointermove", { clientX: c.x, clientY: c.y, bubbles: true }));
          await new Promise(r => setTimeout(r, 450));
          return document.body.dataset.darshLootCursor ?? null;
        };
        await move({ x: 1900, y: 1900 });
        const cursor = await move(args.point);
        await move({ x: 1900, y: 1900 });
        const entries = [];
        Hooks.call("dnd5e-combat.groundMenu", entries, { token: canvas.tokens.get(args.token), point: args.point });
        let take;
        try {
          await game.users.activeGM.query("darsh-loot.take", { source: { kind: "container", uuid: args.uuid }, looter: args.tokenUuid,
            itemIds: [], coins: false }, { timeout: 20000 });
          take = { ok: true };
        } catch(err) { take = { error: String(err?.message ?? err) }; }
        return { cursor, search: entries.some(e => e.label === game.i18n.localize("DLO.Window.SearchContainer")), take };`,
      { point, uuid, token: setup.token, tokenUuid: setup.tokenUuid });

      const A = await probe("A", setup.chests.A, setup.centers.A);
      const P = await probe("pile", pile.uuid, pile.center);
      const B = await probe("B", setup.chests.B, setup.centers.B);
      const C = await probe("C", setup.chests.C, setup.centers.C);
      const H = await probe("H", setup.chests.H, setup.centers.H);
      ctx.log(`[${tag}] A ${JSON.stringify(A)}, pile ${JSON.stringify(P)}, B ${JSON.stringify(B)}, C ${JSON.stringify(C)}, H ${JSON.stringify(H)}`);

      // At reach and seen: found by the mouse, « Search » offered, the GM does not refuse.
      for ( const [name, p] of [["chest A", A], ["pile", P]] ) {
        ctx.expect(p.cursor === "loot", `[${tag}] ${name}: the search cursor shows over it (${p.cursor})`);
        ctx.expect(p.search, `[${tag}] ${name}: the cell menu offers « Search »`);
        ctx.expect(p.take.ok, `[${tag}] ${name}: the GM accepts the request (${JSON.stringify(p.take)})`);
      }
      // Behind a wall: the GM refuses on both scenes; with Token Vision the player does not even see it, without it the client offers it.
      ctx.expect(/wall/i.test(B.take.error ?? ""), `[${tag}] chest B behind the wall: the GM refuses (${JSON.stringify(B.take)})`);
      if ( tokenVision ) ctx.expect(!B.cursor && !B.search, `[${tag}] chest B behind the wall: not seen, so neither cursor nor « Search » (${B.cursor}, ${B.search})`);
      // Out of reach: the cursor says « too far », no search entry needed to be refused; the GM refuses.
      ctx.expect(/far/i.test(C.take.error ?? ""), `[${tag}] chest C far away: the GM refuses (${JSON.stringify(C.take)})`);
      ctx.expect(["far", "go"].includes(C.cursor), `[${tag}] chest C far away: the cursor says too far (${C.cursor})`);
      // Hidden, not found: invisible to the player, and refused.
      ctx.expect(!H.cursor && !H.search, `[${tag}] hidden chest H: no cursor, no « Search » (${H.cursor}, ${H.search})`);
      ctx.expect(!!H.take.error && !/wall|far/i.test(H.take.error), `[${tag}] hidden chest H: the GM refuses it as not found (${JSON.stringify(H.take)})`);
    }
  }
};
