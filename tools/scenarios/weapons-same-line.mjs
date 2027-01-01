/**
 * Identical weapons share one inventory line when they change hands (Discord, Ceddy and Buck: a dagger thrown then picked up made a new
 * line; core/same-weapon.mjs, journal §3.8 and §3.10). With a REAL player client, SRD daggers, on a temporary scene:
 *  1. a dagger really thrown through the Core (spent by dnd5e, fallen by Loot & Trade), picked up by the player: back on its line;
 *  2. thrown from a line in hand (equipped), the last one included: back on that very line, still in hand (owner's decision, 2026-12-26);
 *     a stored line of the same dagger is left alone;
 *  3. stay apart, from a stored line and from one in hand: a +1 dagger, a modified one of the same name, one that can be attuned, one with
 *     charges, an unidentified one, a stolen one, an enchanted one;
 *  4. a consumable (arrows) stacks as before; a corpse's dagger, a gift, a trade and a purchase join the line, a sale joins the stall;
 *     A gift never goes into the receiver's hand;
 *  5. two characters take the same two daggers at the same moment: two daggers move, not four;
 *  6. two identical daggers planted in a creature: a pickpocket takes one, then the other; its corpse searched gives both at once.
 * Without the bench's player client: not applicable. Restored: the viewed scene, the settings; the test documents are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/weapons-same-line.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const show = x => JSON.stringify(x);

export default {
  name: "loot — identical weapons picked up, given, traded or bought join the same line",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const pack = game.packs.get("dnd5e.equipment24");
      const index = pack ? await pack.getIndex({ fields: ["type", "system.identifier"] }) : [];
      const find = (type, id) => index.find(i => (i.type === type) && (i.system?.identifier === id))?.uuid ?? null;
      const dagger = find("weapon", "dagger"), arrows = find("consumable", "arrows") ?? find("consumable", "arrow");
      if ( !player || !dagger || !arrows ) return { missing: { player: !player, dagger, arrows } };
      const keys = ["whoLoots", "reach", "giveMode", "thrownWeapons", "dropMode", "pickpocket"];
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        settings: Object.fromEntries(keys.map(k => [k, game.settings.get("darsh-loot", k)])) };
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — same line (test)", width: 3000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        ownership: { default: 2 }, flags: TEST });
      const stock = async (uuid, over={}) => foundry.utils.mergeObject(game.items.fromCompendium(await fromUuid(uuid)), over);
      const hp = value => ({ attributes: { hp: { value, max: 20 }, ac: { calc: "flat", flat: 99 } } });
      const make = (name, type, system, extra={}) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg", system, ...extra,
        flags: foundry.utils.mergeObject({ "darsh-loot": { test: true } }, extra.flags ?? {}) });
      const gear = async q => [await stock(dagger, { "system.quantity": q })];
      const thrower = await make("DAS test thrower", "character", { ...hp(20), currency: { gp: 50 } }, { ownership: { [player.id]: 3 } });
      const friend = await make("DAS test friend", "character", hp(20));
      const target = await make("DAS test target", "npc", hp(20));
      const corpse = await make("DAS test corpse", "npc", hp(0), { flags: { "darsh-loot": { rolled: true } } });
      const merchant = await make("DAS test merchant", "npc", { ...hp(20), currency: { gp: 50 } }, { flags: { "darsh-loot": { merchant: { enabled: true } } } });
      // Added after the creature exists: dnd5e then marks them as its gear, which can be taken or sold.
      await corpse.createEmbeddedDocuments("Item", await gear(2));
      await merchant.createEmbeddedDocuments("Item", await gear(5));
      const all = { thrower: [thrower, 300], friend: [friend, 400], corpse: [corpse, 200], merchant: [merchant, 500], target: [target, 900] };
      const made = await scene.createEmbeddedDocuments("Token", Object.values(all).map(([a, x]) => ({ name: a.name, actorId: a.id, actorLink: true, x, y: 300, elevation: 0 })));
      const tokens = Object.fromEntries(Object.entries(all).map(([k, [a]]) => [k, made.find(t => t.actorId === a.id).uuid]));
      await corpse.toggleStatusEffect("dead", { active: true, overlay: true });
      for ( const [k, v] of Object.entries({ whoLoots: "all", reach: 300, giveMode: "direct", thrownWeapons: true, dropMode: "on", pickpocket: "on" }) ) await game.settings.set("darsh-loot", k, v);
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1000));
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, player: player.id, dagger, arrows, tokens,
        actors: Object.fromEntries(Object.entries(all).map(([k, [a]]) => [k, a.id])) };`);
    if ( setup?.missing ) { ctx.log(`no player client or no SRD equipment: not applicable (${show(setup.missing)})`); return; }
    if ( !ctx.expect(setup?.viewed, `scene and tokens ready, viewed by the GM (${show({ viewed: setup?.viewed })})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
      const p = args.previous;
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test") || (a.getFlag("darsh-loot", "containerOf") ?? "").includes(args.scene));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      for ( const [k, v] of Object.entries(p.settings) ) await game.settings.set("darsh-loot", k, v);
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const who = await ctx.asPlayer(`return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null };`);
    if ( !ctx.expect(who && !who.gm && who.activeGM, `a player client (${who?.user}) with an active GM (${who?.activeGM})`) ) return;

    /** Gives an actor these items and nothing else: `[{ of, system, flags… }]`, laid over the SRD item. Returns their ids, in order. */
    const arm = (actor, items) => gm(`
      const actor = game.actors.get(args.actor);
      await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id));
      const ids = [];
      for ( const { of, ...over } of args.items ) {
        const [item] = await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(game.items.fromCompendium(await fromUuid(of)), over)]);
        ids.push(item.id);
      }
      return ids;`, { actor: setup.actors[actor], items });
    const dagger = (quantity, system={}, extra={}) => ({ of: setup.dagger, system: { quantity, equipped: false, ...system }, ...extra });
    /** The lines of an actor, « quantity » or « quantity in hand », sorted. */
    const lines = actor => gm(`return game.actors.get(args.id).items.filter(i => ["weapon", "consumable"].includes(i.type))
      .map(i => i.system.quantity + (i.system.equipped ? " in hand" : "")).sort();`, { id: setup.actors[actor] });
    const expectLines = async (actor, wanted, label) => {
      const now = await lines(actor);
      ctx.expect(show(now) === show([...wanted].sort()), `${label}: ${show(now)} (expected ${show(wanted)})`);
    };
    /** A request sent to the GM by the player's client. */
    const ask = (name, data) => ctx.asPlayer(`
      try { return { answer: await game.users.activeGM.query("darsh-loot." + args.name, args.data, { timeout: 30000 }) ?? null }; }
      catch(err) { return { error: String(err?.message ?? err) }; }`, { name, data });
    /** The piles of the scene that hold something: the container behavior to take from, the item ids. */
    const piles = () => gm(`return game.scenes.get(args.scene).regions.filter(r => r.getFlag("darsh-loot", "pile")).map(r => {
      const b = r.behaviors.contents[0]; const store = fromUuidSync(b?.system.actor ?? "", { strict: false });
      return { uuid: b?.uuid, items: store?.items.map(i => i.id) ?? [], quantities: store?.items.map(i => i.system.quantity) ?? [] }; }).filter(p => p.items.length);`, setup);
    const { thrower, friend, corpse, merchant } = setup.tokens;
    const pickUp = async () => {
      const [pile] = await piles();
      const r = pile ? await ask("take", { source: { kind: "container", uuid: pile.uuid }, looter: thrower, itemIds: pile.items, coins: false }) : { error: "no pile" };
      if ( r.error ) ctx.expect(false, `picked up by the player (${r.error})`);
      await pause(400);
      return pile;
    };
    const dropThenPickUp = async (itemId, quantity=1) => {
      const r = await ask("drop", { item: `Actor.${setup.actors.thrower}.Item.${itemId}`, x: 350, y: 550, scene: setup.scene, level: null, dropper: thrower, quantity });
      if ( r.error ) ctx.expect(false, `dropped by the player (${r.error})`);
      await pause(1200);
      return pickUp();
    };

    /** A real throw at the target (armor class 99: it misses, save a natural 20 that may lodge the dagger — then thrown again). */
    const targetId = setup.tokens.target.split(".").pop();
    const throwOne = async itemId => {
      for ( let n = 0; n < 4; n++ ) {
        const u = await ctx.use({ tokenId: thrower.split(".").pop(), itemId, activityType: "attack", targetTokenIds: [targetId], usageConfig: { attackMode: "thrown" } });
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        for ( let i = 0; i < 20; i++ ) {
          if ( (await piles()).length ) return true;
          const lodged = await gm(`const a = game.actors.get(args.target); const ids = a.items.filter(i => i.type === "weapon").map(i => i.id);
            if ( !ids.length ) return false;
            await a.deleteEmbeddedDocuments("Item", ids);
            const mine = game.actors.get(args.thrower).items.get(args.item);
            await mine.update({ "system.quantity": mine.system.quantity + 1 });
            return true;`, { ...setup.actors, item: itemId });
          if ( lodged ) break;
          await pause(500);
        }
      }
      return false;
    };

    // 1. Thrown, picked up: one line again.
    let [mine] = await arm("thrower", [dagger(3)]);
    ctx.expect(await throwOne(mine), "a dagger really thrown lies on the ground");
    await expectLines("thrower", ["2"], "thrown: dnd5e has spent one");
    await pickUp();
    await expectLines("thrower", ["3"], "thrown then picked up by the player: one line");

    // 2. From a line in hand.
    const inHand = quantity => dagger(quantity, { equipped: true });
    for ( const [label, held, left, wanted] of [["one of three", [inHand(3)], ["2 in hand"], ["3 in hand"]], ["the last one", [inHand(1)], ["0 in hand"], ["1 in hand"]],
      ["one of two, a spare one stored", [inHand(2), dagger(1)], ["1 in hand", "1"], ["2 in hand", "1"]]] ) {
      [mine] = await arm("thrower", held);
      ctx.expect(await throwOne(mine), `${label}: thrown from the line in hand, it lies on the ground`);
      await expectLines("thrower", left, `${label}: thrown`);
      await pickUp();
      await expectLines("thrower", wanted, `${label}: picked up, back in hand`);
      ctx.expect(await gm(`return game.actors.get(args.thrower).items.get(args.mine)?.system.equipped === true;`, { ...setup.actors, mine }), `${label}: the same line, still in hand`);
    }

    // 3. Never merged: the second line is dropped and picked up next to two ordinary daggers.
    const enchantment = { effects: [{ name: "DAS test enchantment", type: "enchantment", img: "icons/svg/aura.svg", changes: [] }] };
    const stolen = { flags: { "darsh-loot": { stolen: { from: "DAS test victim", fromUuid: "Actor.none", time: 0 } } } };
    for ( const [label, other] of [["a +1 dagger", dagger(1, { magicalBonus: 1 }, { name: "Dagger +1" })], ["a modified dagger of the same name", dagger(1, { magicalBonus: 1 })],
      ["a dagger to attune", dagger(1, { attunement: "required" })], ["a dagger with charges", dagger(1, { uses: { max: "3", spent: 0 } })], ["an unidentified dagger", dagger(1, { identified: false })],
      ["a stolen dagger", dagger(1, {}, stolen)], ["an enchanted dagger", dagger(1, {}, enchantment)]] ) {
      const ids = await arm("thrower", [dagger(2), other]);
      await dropThenPickUp(ids[1]);
      await expectLines("thrower", ["1", "2"], `${label} stays apart`);
      const beside = await arm("thrower", [inHand(2), other]);
      await dropThenPickUp(beside[1]);
      await expectLines("thrower", ["2 in hand", "1"], `${label} stays apart from the line in hand`);
      // The other way round: an ordinary dagger does not join it either.
      const alone = await arm("thrower", [other, dagger(1)]);
      await dropThenPickUp(alone[1]);
      await expectLines("thrower", ["1", "1"], `an ordinary dagger does not join ${label}`);
    }

    // 4. The other ways to change hands.
    const [arrowsId] = await arm("thrower", [{ of: setup.arrows, system: { quantity: 20 } }]);
    await dropThenPickUp(arrowsId, 5);
    await expectLines("thrower", ["20"], "arrows stack as before");

    await arm("thrower", [dagger(1)]);
    const dead = await gm(`return game.actors.get(args.corpse).items.map(i => i.id);`, setup.actors);
    let r = await ask("take", { source: { kind: "corpse", uuid: corpse }, looter: thrower, itemIds: dead, coins: false });
    await pause(400);
    await expectLines("thrower", ["3"], `a corpse's two daggers join the line (${r.error ?? "taken"})`);

    [mine] = await arm("thrower", [dagger(3)]);
    await arm("friend", [dagger(1)]);
    r = await ask("give", { giver: thrower, receiver: friend, item: mine, quantity: 2 });
    await pause(400);
    await expectLines("friend", ["3"], `a gift joins the receiver's line (${r.error ?? "given"})`);
    await expectLines("thrower", ["1"], "and leaves the giver's");

    [mine] = await arm("thrower", [dagger(2)]);
    await arm("friend", [inHand(1)]);
    r = await ask("give", { giver: thrower, receiver: friend, item: mine, quantity: 1 });
    await pause(400);
    await expectLines("friend", ["1 in hand", "1"], `a gift does not go into the receiver's hand (${r.error ?? "given"})`);
    await arm("friend", [dagger(3)]);

    const opened = await ask("tradeOpen", { from: `Actor.${setup.actors.thrower}`, to: `Actor.${setup.actors.friend}` });
    const trade = opened.answer?.id;
    await pause(800);
    r = await ask("tradeUpdate", { id: trade, offer: { items: [{ id: mine, quantity: 1 }], coins: {} } });
    await pause(400);
    const rev = await gm(`const { TradeWindow } = await import("/modules/darsh-loot/scripts/apps/trade-window.mjs"); return TradeWindow.open.get(args.trade)?.trade?.rev ?? null;`, { trade });
    const agreed = await ask("tradeAccept", { id: trade, value: true, rev });
    await gm(`await CONFIG.queries["darsh-loot.tradeAccept"]({ id: args.trade, value: true, rev: args.rev }, { user: game.user }); return true;`, { trade, rev });
    await pause(1000);
    await expectLines("friend", ["4"], `a trade joins the receiver's line (${opened.error ?? r.error ?? agreed.error ?? "done"})`);

    await arm("thrower", [dagger(2)]);
    const stall = () => gm(`return game.actors.get(args.merchant).items.map(i => ({ id: i.id, quantity: i.system.quantity }));`, setup.actors);
    const deal = async what => { const d = await ask("shopDeal", { source: { kind: "merchant", uuid: merchant }, looter: thrower, buy: [], sell: [], ...what }); await pause(600); return d.error ?? "done"; };
    let done = await deal({ buy: [{ id: (await stall())[0].id, quantity: 2 }] });
    await expectLines("thrower", ["4"], `two daggers bought join the line (${done})`);
    mine = await gm(`return game.actors.get(args.thrower).items.contents[0].id;`, setup.actors);
    done = await deal({ sell: [{ id: mine, quantity: 1 }] });
    await expectLines("thrower", ["3"], `one sold (${done})`);
    await expectLines("merchant", ["4"], "the stall keeps one line, as before");

    // 5. Two takers at the same moment.
    [mine] = await arm("thrower", [dagger(3)]);
    await arm("friend", [dagger(1)]);
    await ask("drop", { item: `Actor.${setup.actors.thrower}.Item.${mine}`, x: 350, y: 550, scene: setup.scene, level: null, dropper: thrower, quantity: 2 });
    await pause(1200);
    const [pile] = await piles();
    const both = await gm(`
      const take = (looter, user) => CONFIG.queries["darsh-loot.take"]({ source: { kind: "container", uuid: args.pile.uuid }, looter, itemIds: args.pile.items, coins: false }, { user });
      return (await Promise.allSettled([take(args.thrower, game.users.get(args.player)), take(args.friend, game.user)])).map(x => x.status);`,
    { pile, thrower, friend, player: setup.player });
    await pause(500);
    const [a, b] = [await lines("thrower"), await lines("friend")];
    ctx.expect(a.length === 1 && b.length === 1 && (Number(a[0]) + Number(b[0]) === 4) && !(await piles()).length,
      `two takers at once: four daggers in all, on one line each (${show(a)} / ${show(b)}, ${show(both)})`);

    // 6. Two daggers planted in the target, by the very call a throw that hits makes (runtime/throw.mjs).
    const plant = async () => {
      const [id] = await arm("thrower", [dagger(2)]);
      await arm("target", []);
      await gm(`const { moveItem } = await import("/modules/darsh-loot/scripts/adapter/drop.mjs");
        for ( let i = 0; i < 2; i++ ) await moveItem(game.actors.get(args.thrower), game.actors.get(args.target), args.id, 1);
        return true;`, { ...setup.actors, id });
      return gm(`return game.actors.get(args.target).items.map(i => i.id);`, setup.actors);
    };
    const planted = await plant();
    await expectLines("target", ["2"], "two identical daggers planted: one line on the creature");
    for ( const [left, got, label] of [[["1"], ["1"], "a first theft takes one dagger, the other stays"], [[], ["1", "1"], "a second theft takes the other"]] ) {
      r = await ask("steal", { source: { kind: "pocket", uuid: setup.tokens.target }, looter: thrower, itemId: planted[0], total: 99 });
      await pause(500);
      await expectLines("target", left, `${label} (${r.error ?? show(r.answer)})`);
      await expectLines("thrower", got, "the thief's daggers");
    }
    const both2 = await plant();
    await gm(`await fromUuidSync(args.target).actor.toggleStatusEffect("dead", { active: true, overlay: true }); return true;`, setup.tokens);
    await arm("thrower", [inHand(1)]);
    r = await ask("take", { source: { kind: "corpse", uuid: setup.tokens.target }, looter: thrower, itemIds: both2, coins: false });
    await pause(400);
    await expectLines("target", [], `searched once dead, both are taken (${r.error ?? "taken"})`);
    await expectLines("thrower", ["3 in hand"], "and join the line in hand");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
