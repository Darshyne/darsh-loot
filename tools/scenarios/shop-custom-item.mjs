/**
 * Issue #34 (Discord, Beardedtimo): a customised weapon bought from a merchant arrived as the plain weapon it was made from. SRD items,
 * changed by hand (name, image, description, added activity, effect), on a merchant's stall:
 *  1. bought by a real player client, whole, then part of a stack, then from unlimited stock; the same again bought by the GM;
 *  2. a customised armor, and a customised bag with a customised weapon in it;
 *  3. stacks: the same customised item joins its line; an item that only kept the name and the source of another stays apart, for a
 *     weapon and for a potion;
 *  4. sold back: the customised weapon is still itself on the stall, apart from a plain one of the same name, and can be bought again;
 *  5. unchanged: searched on a corpse, the same weapon is the compendium's.
 * Without the bench's player client: not applicable. Restored: the viewed scene, the settings; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<path of this file>"`.
 */
const show = x => JSON.stringify(x);

export default {
  name: "loot — a customised item bought from a merchant arrives exactly as it is on the stall",
  levels: ["essentials", "assisted", "full", "cinematic"],
  kind: "regression",
  fails: "customised weapon bought by the player",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 9000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const pack = game.packs.get("dnd5e.equipment24");
      const index = pack ? await pack.getIndex({ fields: ["type", "system.identifier"] }) : [];
      const find = (type, ...ids) => index.find(i => (i.type === type) && ids.includes(i.system?.identifier))?.uuid ?? null;
      const of = { weapon: find("weapon", "shortsword"), armor: find("equipment", "leather-armor", "leather"), bag: find("container", "backpack"),
        potion: find("consumable", "potion-of-healing") ?? index.find(i => (i.type === "consumable") && /healing/i.test(i.name))?.uuid ?? null };
      if ( !player || Object.values(of).some(u => !u) ) return { missing: { player: !player, ...of } };
      const keys = ["whoLoots", "reach"];
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        settings: Object.fromEntries(keys.map(k => [k, game.settings.get("darsh-loot", k)])) };
      const flags = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — custom item (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags });
      const make = (name, type, hp, more={}) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg",
        system: { attributes: { hp: { value: hp, max: 20 } }, currency: { gp: 5000 } }, flags, ...more });
      const buyer = await make("DAS test buyer", "character", 20, { ownership: { [player.id]: 3 } });
      const merchant = await make("DAS test merchant", "npc", 20, { flags: { "darsh-loot": { test: true, merchant: { enabled: true } } } });
      const corpse = await make("DAS test corpse", "npc", 0, { flags: { "darsh-loot": { test: true, rolled: true } } });
      const made = await scene.createEmbeddedDocuments("Token", [buyer, merchant, corpse].map((a, i) =>
        ({ name: a.name, actorId: a.id, actorLink: true, x: 300 + (i * 100), y: 300, elevation: 0 })));
      const token = a => made.find(t => t.actorId === a.id).uuid;
      await corpse.toggleStatusEffect("dead", { active: true, overlay: true });
      await game.settings.set("darsh-loot", "whoLoots", "all");
      await game.settings.set("darsh-loot", "reach", 300);
      await scene.view();
      for ( let i = 0; i < 20 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 200));
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, of,
        actors: { buyer: buyer.id, merchant: merchant.id, corpse: corpse.id }, tokens: { buyer: token(buyer), merchant: token(merchant), corpse: token(corpse) } };`);
    if ( setup?.missing ) { ctx.log(`no player client or no SRD equipment: not applicable (${show(setup.missing)})`); return; }
    if ( !ctx.expect(setup?.viewed, "scene and tokens ready, viewed by the GM") ) return;
    ctx.restore(() => gm(`
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
      const p = args.previous;
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = Object.values(args.actors).filter(id => game.actors.has(id));
      if ( left.length ) await Actor.implementation.deleteDocuments(left);
      for ( const [k, v] of Object.entries(p.settings) ) await game.settings.set("darsh-loot", k, v);
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const who = await ctx.asPlayer(`return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null };`);
    if ( !ctx.expect(who && !who.gm && who.activeGM, `a player client (${who?.user}) with an active GM (${who?.activeGM})`) ) return;

    /**
     * Gives an actor these items and nothing else. `custom`: changed by hand like a GM does (same compendium source); `named`: the name
     * it then takes (none: it keeps the original's). `inside`: what a bag holds. Returns the ids, in order.
     */
    const arm = (actor, items) => gm(`
      const actor = game.actors.get(args.actor);
      if ( actor.items.size ) await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id), { deleteContents: true });
      const add = async ({ of, custom, named, quantity=1, inside=[] }, container=null) => {
        const data = game.items.fromCompendium(await fromUuid(args.of[of]));
        data.system.container = container;
        if ( of !== "bag" ) data.system.quantity = quantity;
        const [item] = await actor.createEmbeddedDocuments("Item", [data]);
        if ( custom ) {
          await item.update({ ...(named ? { name: named } : {}), img: "icons/weapons/staves/staff-simple-gold.webp", "system.description.value": "<p>DAS test custom</p>" });
          if ( of !== "bag" ) await item.createActivity("save", { name: "DAS test activity" }, { renderSheet: false });
          await item.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test effect", img: "icons/svg/aura.svg", transfer: true }]);
        }
        for ( const i of inside ) await add(i, item.id);
        return item.id;
      };
      const ids = [];
      for ( const i of args.items ) ids.push(await add(i));
      return ids;`, { actor: setup.actors[actor], of: setup.of, items });
    /** What an actor holds: everything a player can see of each item, sorted. */
    const held = actor => gm(`
      const actor = game.actors.get(args.id);
      return actor.items.map(i => ({ name: i.name, quantity: i.system.quantity, img: i.img, custom: i.system.description.value === "<p>DAS test custom</p>",
        activities: [...(i.system.activities ?? [])].map(a => a.type + ":" + a.name).sort(), effects: i.effects.map(e => e.name).sort(),
        source: i._stats.compendiumSource, in: actor.items.get(i.system.container)?.name ?? null }))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));`, { id: setup.actors[actor] });
    const brief = list => show(list.map(i => `${i.quantity} ${i.name}${i.custom ? " (custom)" : ""}${i.in ? ` in ${i.in}` : ""}, ${i.activities.length} act., ${i.effects.length} eff.`));
    const lines = async actor => (await held(actor)).map(i => `${i.quantity} ${i.custom ? "custom" : "plain"}`).sort();
    const setStock = infiniteStock => gm(`await game.actors.get(args.id).setFlag("darsh-loot", "merchant", { enabled: true, infiniteStock: args.infiniteStock }); return true;`,
      { id: setup.actors.merchant, infiniteStock });

    /** A deal concluded by the player's client, or by the GM. The answer only comes once everything is written. */
    const deal = async (what, by="player") => {
      const data = { source: { kind: "merchant", uuid: setup.tokens.merchant }, looter: setup.tokens.buyer, buy: [], sell: [], ...what };
      const r = (by === "gm")
        ? await gm(`try { await CONFIG.queries["darsh-loot.shopDeal"](args, { user: game.user }); return {}; } catch(err) { return { error: String(err?.message ?? err) }; }`, data)
        : await ctx.asPlayer(`try { await game.users.activeGM.query("darsh-loot.shopDeal", args, { timeout: 20000 }); return {}; } catch(err) { return { error: String(err?.message ?? err) }; }`, data);
      if ( r?.error ) ctx.expect(false, `deal concluded by the ${by} (${r.error})`);
    };
    const as = (list, quantity) => list.map(i => ({ ...i, quantity }));
    const CANE = { of: "weapon", custom: true, named: "DAS test cane" };

    // 1. A customised weapon: the last one, part of a stack, unlimited stock — by the player, then by the GM.
    for ( const by of ["player", "gm"] ) {
      const label = `customised weapon bought by the ${by === "gm" ? "GM" : "player"}`;
      for ( const [stock, quantity, left, infinite] of [[1, 1, 0, false], [3, 2, 1, false], [2, 1, 2, true]] ) {
        await setStock(infinite);
        await arm("buyer", []);
        const [id] = await arm("merchant", [{ ...CANE, quantity: stock }]);
        const stall = await held("merchant");
        ctx.expect(stall.length === 1 && stall[0].custom && stall[0].effects.length === 1 && !!stall[0].source, `on the stall: ${brief(stall)}, still linked to the compendium`);
        await deal({ buy: [{ id, quantity }] }, by);
        const got = await held("buyer"), rest = await held("merchant");
        ctx.expect(show(got) === show(as(stall, quantity)), `${label}, ${quantity} of ${infinite ? "an unlimited stock" : stock}: received as on the stall (${brief(got)})`);
        ctx.expect(show(rest) === show(left ? as(stall, left) : []), `${label}: ${left} left on the stall, unchanged (${brief(rest)})`);
      }
    }
    await setStock(false);

    // 2. Armor, and a bag with its contents.
    for ( const [label, item] of [["armor", { of: "armor", custom: true, named: "DAS test coat" }],
      ["bag and what it holds", { of: "bag", custom: true, named: "DAS test satchel", inside: [CANE, { of: "potion", quantity: 3 }] }]] ) {
      await arm("buyer", []);
      const [id] = await arm("merchant", [item]);
      const stall = await held("merchant");
      await deal({ buy: [{ id, quantity: 1 }] });
      const got = await held("buyer");
      ctx.expect(show(got) === show(stall) && !(await held("merchant")).length, `customised ${label}: received as on the stall, which is empty (${brief(got)})`);
    }

    // 3. Stacks of the buyer.
    for ( const of of ["weapon", "potion"] ) {
      await arm("buyer", [{ of }]);
      const [id, plain] = await arm("merchant", [{ of, custom: true, quantity: 3 }, { of, quantity: 2 }]);
      await deal({ buy: [{ id, quantity: 1 }] });
      const apart = await lines("buyer");
      ctx.expect(show(apart) === show(["1 custom", "1 plain"]), `a customised ${of} that kept its name does not join the plain one (${show(apart)})`);
      await deal({ buy: [{ id, quantity: 1 }, { id: plain, quantity: 1 }] });
      const joined = await lines("buyer");
      ctx.expect(show(joined) === show(["2 custom", "2 plain"]), `a second ${of} of each joins its own line (${show(joined)})`);
    }

    // 4. Sold back, and bought again.
    const [mine, ordinary] = await arm("buyer", [{ of: "weapon", custom: true }, { of: "weapon" }]);
    const before = (await held("buyer")).filter(i => i.custom);
    await arm("merchant", [{ of: "weapon", quantity: 2 }]);
    await deal({ sell: [{ id: mine, quantity: 1 }, { id: ordinary, quantity: 1 }] });
    const stall = await held("merchant");
    ctx.expect(show(stall.filter(i => i.custom)) === show(before) && show(await lines("merchant")) === show(["1 custom", "3 plain"]),
      `sold back: the customised one keeps its own line on the stall, the plain one joins the plain ones (${brief(stall)})`);
    const again = await gm(`return game.actors.get(args.id).items.find(i => i.effects.size)?.id ?? null;`, { id: setup.actors.merchant });
    if ( again ) await deal({ buy: [{ id: again, quantity: 1 }] });
    ctx.expect(show(await held("buyer")) === show(before), `bought again: the same customised weapon (${brief(await held("buyer"))})`);

    // 5. A corpse still gives the compendium's weapon.
    await arm("buyer", []);
    const [loot] = await arm("corpse", [CANE]);
    const taken = await ctx.asPlayer(`try { await game.users.activeGM.query("darsh-loot.take", args, { timeout: 20000 }); return {}; } catch(err) { return { error: String(err?.message ?? err) }; }`,
      { source: { kind: "corpse", uuid: setup.tokens.corpse }, looter: setup.tokens.buyer, itemIds: [loot], coins: false });
    const searched = await held("buyer");
    ctx.expect(searched.length === 1 && !searched[0].custom && !searched[0].effects.length && (searched[0].name !== CANE.named),
      `searched on a corpse: the compendium's weapon, as before (${taken?.error ?? brief(searched)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
