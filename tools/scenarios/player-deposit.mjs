/**
 * Players' deposit (2026-12-06, Virlix on Discord, user's decision): a player puts items and coins of their character into a
 * container on the map, when the GM allows it (world setting `playerDeposit`, the container's « Players' deposit » box).
 * Played on the bench: GM client and the real player client. On a temporary ACTIVE scene, « claude player »'s character next to
 * four containers — A ticked, B not ticked, C ticked but locked, D ticked but far away:
 *  1. setting « No » (the default): a deposit into A is refused, the item stays on the sheet;
 *  2. « Marked containers only »: two of three gems go into A — the store holds 2, the sheet 1, a chat card says so;
 *     B (not ticked) refuses;
 *  3. « Every container »: B takes one;
 *  4. C, locked, refuses; D, out of reach, refuses with a forceable refusal; forced, it goes in and the GM gets a whispered note;
 *  5. coins: 4 gp go into A;
 *  6. the window: opened by the player on A it shows the deposit hint, and an item dragged onto it goes in;
 *  7. the map: an item dragged onto A (not a pile) goes in — no ground pile is created.
 * Restored: the active and viewed scenes, the settings, the character's items and purse, the test actors.
 *
 * Run on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this path>"`.
 */
export default {
  name: "loot — players' deposit into containers (setting, ticked box, lock, reach, coins, window and map drop)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const S = (k, v) => game.settings.set("darsh-loot", k, v);
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !player || !actor ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const KEYS = ["playerDeposit", "reach", "announce", "dropMode", "combatLoot"];
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null, active: game.scenes.active?.id ?? null,
        settings: Object.fromEntries(KEYS.map(k => [k, game.settings.get("darsh-loot", k)])),
        purse: { ...actor.system.currency }, items: actor.items.map(i => i.id) };
      const scene = await Scene.create({ name: "DAS Loot — players' deposit (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        ownership: { default: 2 }, flags: TEST });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 400, y: 300,
        elevation: 0, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }]);
      const rect = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      const chest = (name, x, y, system) => ({ name, shapes: rect(x, y), flags: TEST,
        behaviors: [{ type: "darsh-loot.container", name: "Chest", system: { label: name, rolled: true, sound: "", ...system } }] });
      const regions = await scene.createEmbeddedDocuments("Region", [
        chest("DAS vault A", 500, 300, { deposit: true }),
        chest("DAS chest B", 400, 400, { deposit: false }),
        chest("DAS locked C", 300, 300, { deposit: true, locked: true }),
        chest("DAS far D", 1200, 300, { deposit: true })]);
      await S("playerDeposit", "off"); await S("reach", 5); await S("announce", "all"); await S("dropMode", "on");
      const items = await actor.createEmbeddedDocuments("Item", [
        { name: "DAS deposit gem", type: "loot", system: { quantity: 3 }, flags: TEST },
        { name: "DAS deposit rope", type: "loot", system: { quantity: 1 }, flags: TEST },
        { name: "DAS deposit lamp", type: "loot", system: { quantity: 1 }, flags: TEST },
        { name: "DAS deposit flask", type: "loot", system: { quantity: 1 }, flags: TEST },
        { name: "DAS deposit chalk", type: "loot", system: { quantity: 1 }, flags: TEST },
        { name: "DAS deposit bell", type: "loot", system: { quantity: 1 }, flags: TEST }]);
      await actor.update({ "system.currency.gp": (actor.system.currency.gp ?? 0) + 10 });
      await scene.activate();
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      // Each chest gets its store (created by the GM client when the region is born).
      for ( let i = 0; i < 40 && regions.some(r => !r.behaviors.contents[0].system.actor); i++ ) await new Promise(r => setTimeout(r, 250));
      const by = n => items.find(i => i.name === n)?.id;
      return { previous, scene: scene.id, actor: actor.id, token: token.uuid, viewed: canvas.scene?.id === scene.id,
        stores: regions.every(r => !!r.behaviors.contents[0].system.actor),
        chests: Object.fromEntries(regions.map(r => [r.name.slice(-1), r.behaviors.contents[0].uuid])),
        items: { gem: by("DAS deposit gem"), rope: by("DAS deposit rope"), lamp: by("DAS deposit lamp"), flask: by("DAS deposit flask"),
          chalk: by("DAS deposit chalk"), bell: by("DAS deposit bell") } };`);
    if ( setup?.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(setup?.viewed && setup.stores, `test scene viewed, four containers with their store (${JSON.stringify({ viewed: setup?.viewed, stores: setup?.stores })})`) ) return;
    ctx.restore(() => gm(`
      const p = args.previous;
      for ( const app of foundry.applications.instances.values() ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      const sceneUuid = game.scenes.get(args.scene)?.uuid ?? "Scene." + args.scene;
      await game.scenes.get(args.scene)?.delete();
      for ( const [k, v] of Object.entries(p.settings) ) await game.settings.set("darsh-loot", k, v);
      const actor = game.actors.get(args.actor);
      if ( actor ) {
        await actor.update({ "system.currency": p.purse });
        const extra = actor.items.filter(i => !p.items.includes(i.id)).map(i => i.id);
        if ( extra.length ) await actor.deleteEmbeddedDocuments("Item", extra);
      }
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test") || String(a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(sceneUuid));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const who = await ctx.asPlayer(`return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null };`);
    if ( !ctx.expect(who && !who.gm && who.activeGM, `a player client (${who?.user}) with an active GM (${who?.activeGM})`) ) return;

    const setMode = mode => gm(`await game.settings.set("darsh-loot", "playerDeposit", args.mode); return true;`, { mode });
    /** The player's request to the GM, as the deposit gesture sends it; `{ ok, result }` or `{ error }`. */
    const deposit = (k, what, extra={}) => ctx.asPlayer(`
      try {
        const result = await game.users.activeGM.query("darsh-loot.deposit", { source: { kind: "container", uuid: args.chest },
          looter: args.token, item: null, quantity: null, coins: null, ...args.what, ...args.extra }, { timeout: 20000 });
        return { ok: true, result };
      } catch(err) { return { error: String(err?.message ?? err) }; }`, { chest: setup.chests[k], token: setup.token, what, extra });
    /** What a store and the sheet hold: `{ store: { name: qty }, sheet: { name: qty }, gp: { store, sheet } }`. */
    const state = k => gm(`
      const behavior = fromUuidSync(args.chest);
      const store = fromUuidSync(behavior.system.actor);
      const actor = game.actors.get(args.actor);
      const count = a => Object.fromEntries(a.items.filter(i => i.name.startsWith("DAS deposit")).map(i => [i.name.slice(12), i.system.quantity]));
      return { store: count(store), sheet: count(actor), gp: { store: store.system.currency.gp ?? 0, sheet: actor.system.currency.gp ?? 0 } };`,
    { ...setup, chest: setup.chests[k] });
    const cards = () => gm(`return game.messages.filter(m => m.getFlag("darsh-loot", "deposit")).length;`);

    // 1. Default « No »: refused.
    const r1 = await deposit("A", { item: setup.items.gem, quantity: 1 });
    const s1 = await state("A");
    ctx.expect(r1?.error && !s1.store.gem && (s1.sheet.gem === 3), `setting « No »: the deposit is refused (${JSON.stringify(r1)}, ${JSON.stringify(s1)})`);

    // 2. « Marked »: A takes two gems, B refuses.
    await setMode("marked");
    const before = await cards();
    const accepts = await ctx.asPlayer(`return game.modules.get("darsh-loot").api.acceptsDeposit(fromUuidSync(args.a));`, { a: setup.chests.A });
    ctx.expect(accepts === true, `« Marked »: the player's client sees A as taking deposits (${accepts})`);
    const r2 = await deposit("A", { item: setup.items.gem, quantity: 2 });
    await new Promise(r => setTimeout(r, 800));
    const s2 = await state("A");
    ctx.expect(r2?.ok && (s2.store.gem === 2) && (s2.sheet.gem === 1), `« Marked »: two gems go into A, one stays (${JSON.stringify(r2)}, ${JSON.stringify(s2)})`);
    ctx.expect((await cards()) > before, "a chat card tells the deposit");
    const r2b = await deposit("B", { item: setup.items.rope, quantity: 1 });
    ctx.expect(r2b?.error && ((await state("B")).sheet.rope === 1), `« Marked »: B, not ticked, refuses (${JSON.stringify(r2b)})`);

    // 3. « Every container »: B takes it.
    await setMode("all");
    const r3 = await deposit("B", { item: setup.items.rope, quantity: 1 });
    const s3 = await state("B");
    ctx.expect(r3?.ok && (s3.store.rope === 1) && !s3.sheet.rope, `« Every container »: B takes the rope (${JSON.stringify(r3)}, ${JSON.stringify(s3)})`);

    // 4. Locked C refuses; far D refuses, then forced.
    const r4 = await deposit("C", { item: setup.items.lamp, quantity: 1 });
    ctx.expect(r4?.error && ((await state("C")).sheet.lamp === 1), `a locked container refuses (${JSON.stringify(r4)})`);
    const r4d = await deposit("D", { item: setup.items.lamp, quantity: 1 });
    ctx.expect(r4d?.error && ((await state("D")).sheet.lamp === 1), `out of reach: refused (${JSON.stringify(r4d)})`);
    const told = await gm(`return game.messages.filter(m => m.getFlag("darsh-loot", "forced")).length;`);
    const r4f = await deposit("D", { item: setup.items.lamp, quantity: 1 }, { force: true });
    await new Promise(r => setTimeout(r, 800));
    const s4 = await state("D");
    const told2 = await gm(`return game.messages.filter(m => m.getFlag("darsh-loot", "forced")).length;`);
    ctx.expect(r4f?.ok && (s4.store.lamp === 1), `out of reach, forced: the lamp goes into D (${JSON.stringify(r4f)}, ${JSON.stringify(s4)})`);
    ctx.expect(told2 > told, `the GM is told the reach was overridden (${told} → ${told2})`);

    // 5. Coins.
    const s5a = await state("A");
    const r5 = await deposit("A", { coins: { gp: 4 } });
    const s5 = await state("A");
    ctx.expect(r5?.ok && (s5.gp.store === s5a.gp.store + 4) && (s5.gp.sheet === s5a.gp.sheet - 4), `4 gp go into A (${JSON.stringify(s5a.gp)} → ${JSON.stringify(s5.gp)})`);

    // 6. The window: the hint, and an item dragged onto it.
    await setMode("marked");
    const w = await ctx.asPlayer(`
      const behavior = fromUuidSync(args.a);
      const token = fromUuidSync(args.token);
      await game.modules.get("darsh-loot").api.openContainer(behavior, token);
      await new Promise(r => setTimeout(r, 1500));
      const app = [...foundry.applications.instances.values()].find(a => a.id === "darsh-loot-container-" + behavior.id);
      if ( !app ) return { opened: false };
      const hint = !!app.element.querySelector(".dlo-deposit-hint");
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: token.actor.items.get(args.flask).uuid }));
      app.element.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      await new Promise(r => setTimeout(r, 2500));
      await app.close();
      return { opened: true, hint };`, { a: setup.chests.A, token: setup.token, flask: setup.items.flask });
    const s6 = await state("A");
    ctx.expect(w?.opened && w.hint, `the player's window on A shows the deposit hint (${JSON.stringify(w)})`);
    ctx.expect((s6.store.flask === 1) && !s6.sheet.flask, `an item dropped onto the window goes into A (${JSON.stringify(s6)})`);

    // 7. The map: an item dropped onto A goes in, no ground pile.
    const piles = () => gm(`return game.scenes.get(args.scene).regions.filter(r => r.getFlag("darsh-loot", "pile")).length;`, setup);
    const p0 = await piles();
    const m = await ctx.asPlayer(`
      const token = fromUuidSync(args.token);
      canvas.tokens.get(token.id)?.control({ releaseOthers: true });
      const data = { type: "Item", uuid: token.actor.items.get(args.chalk).uuid, x: 550, y: 350 };
      Hooks.call("dropCanvasData", canvas, data);
      await new Promise(r => setTimeout(r, 3000));
      return true;`, { token: setup.token, chalk: setup.items.chalk });
    const s7 = await state("A");
    const p1 = await piles();
    ctx.expect(m && (s7.store.chalk === 1) && !s7.sheet.chalk, `an item dropped on A on the map goes in (${JSON.stringify(s7)})`);
    ctx.expect(p1 === p0, `no ground pile was made (${p0} → ${p1})`);

    // 8. The same drop beside the chest (not on it) still makes a ground pile.
    await ctx.asPlayer(`
      const token = fromUuidSync(args.token);
      Hooks.call("dropCanvasData", canvas, { type: "Item", uuid: token.actor.items.get(args.bell).uuid, x: 350, y: 250 });
      await new Promise(r => setTimeout(r, 3000));
      return true;`, { token: setup.token, bell: setup.items.bell });
    ctx.expect((await piles()) === p0 + 1, "an item dropped beside the chests still falls into a ground pile");
  }
};
