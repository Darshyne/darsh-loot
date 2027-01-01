/**
 * Issue #34, second part: a customised weapon (an SRD shortsword renamed, with an added activity and an effect) that leaves an NPC.
 *  1. stolen by a real player client from a merchant: as on the stall, marked stolen, one weapon of the line at a time; the pockets
 *     window lists it under its own name;
 *  2. given by an NPC (the GM) to the character: as it is; a customised potion does not join a plain one of the same name;
 *  3. traded by an NPC (the GM) with the player, who agrees in their own client: as it is;
 *  4. unchanged: stolen from an ordinary creature, it is the compendium's weapon.
 * Without the bench's player client: not applicable. Restored: the viewed scene, the settings; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<path of this file>"`.
 */
const show = x => JSON.stringify(x);
const CUSTOM = "<p>DAS test custom</p>";

export default {
  name: "loot — a customised item stolen from a merchant, given or traded by an NPC stays as it is",
  levels: ["essentials", "assisted", "full", "cinematic"],
  kind: "regression",
  fails: "traded by an NPC",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 9000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const pack = game.packs.get("dnd5e.equipment24");
      const index = pack ? await pack.getIndex({ fields: ["type", "system.identifier"] }) : [];
      const sword = index.find(i => (i.type === "weapon") && (i.system?.identifier === "shortsword"))?.uuid;
      const potion = index.find(i => (i.type === "consumable") && /potion of healing$/i.test(i.name))?.uuid;
      if ( !player || !sword || !potion ) return { missing: { player: !player, sword, potion } };
      const wanted = { whoLoots: "all", reach: 300, giveMode: "direct", pickpocket: "on", theftHostile: false };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        settings: Object.fromEntries(Object.keys(wanted).map(k => [k, game.settings.get("darsh-loot", k)])) };
      const flags = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — NPC custom item (test)", width: 1500, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags });
      const make = (name, type, more={}) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg",
        system: { attributes: { hp: { value: 20, max: 20 } } }, flags, ...more });
      const pc = await make("DAS test rogue", "character", { ownership: { [player.id]: 3 } });
      const merchant = await make("DAS test merchant", "npc", { flags: { "darsh-loot": { test: true, merchant: { enabled: true } } } });
      const npc = await make("DAS test villager", "npc");
      await pc.deleteEmbeddedDocuments("Item", pc.items.map(i => i.id));
      const add = async (actor, uuid, quantity, custom, name) => {
        const data = game.items.fromCompendium(await fromUuid(uuid));
        data.system.quantity = quantity;
        const [item] = await actor.createEmbeddedDocuments("Item", [data]);
        if ( !custom ) return item.id;
        await item.update({ ...(name ? { name } : {}), img: "icons/weapons/staves/staff-simple-gold.webp", "system.description.value": args.custom });
        await item.createActivity("save", { name: "DAS test activity" }, { renderSheet: false });
        await item.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test effect", img: "icons/svg/aura.svg", transfer: true }]);
        return item.id;
      };
      const items = { stall: await add(merchant, sword, 2, true, "DAS test cane"), given: await add(npc, sword, 3, true, "DAS test cane"),
        potion: await add(npc, potion, 1, true), mine: await add(pc, potion, 1, false) };
      const made = await scene.createEmbeddedDocuments("Token", [pc, merchant, npc].map((a, i) =>
        ({ name: a.name, actorId: a.id, actorLink: true, x: 300 + (i * 100), y: 300, elevation: 0 })));
      const token = a => made.find(t => t.actorId === a.id).uuid;
      for ( const [k, v] of Object.entries(wanted) ) await game.settings.set("darsh-loot", k, v);
      await scene.view();
      for ( let i = 0; i < 20 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 200));
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, items,
        actors: { pc: pc.id, merchant: merchant.id, npc: npc.id }, tokens: { pc: token(pc), merchant: token(merchant), npc: token(npc) } };`, { custom: CUSTOM });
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

    /** What an actor holds, as a player can see it, sorted. */
    const held = actor => gm(`
      return game.actors.get(args.id).items.map(i => ({ name: i.name, quantity: i.system.quantity, img: i.img, custom: i.system.description.value === args.custom,
        activities: [...(i.system.activities ?? [])].map(a => a.type + ":" + a.name).sort(), effects: i.effects.map(e => e.name).sort(),
        stolen: !!i.getFlag("darsh-loot", "stolen"), stall: i.getFlag("darsh-loot", "shop") !== undefined }))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));`, { id: setup.actors[actor], custom: CUSTOM });
    const brief = list => show(list.map(i => `${i.quantity} ${i.name}${i.custom ? " (custom)" : ""}, ${i.activities.length} act., ${i.effects.length} eff.${i.stolen ? ", stolen" : ""}${i.stall ? ", stall marks" : ""}`));
    const swords = list => list.filter(i => !/potion/i.test(i.name));
    const clear = () => gm(`const a = game.actors.get(args.pc); await a.deleteEmbeddedDocuments("Item", a.items.filter(i => i.type === "weapon").map(i => i.id)); return true;`, setup.actors);
    const steal = (victim, itemId) => ctx.asPlayer(`
      try { return await game.users.activeGM.query("darsh-loot.steal", args, { timeout: 20000 }); } catch(err) { return { error: String(err?.message ?? err) }; }`,
    { source: { kind: "pocket", uuid: setup.tokens[victim] }, looter: setup.tokens.pc, itemId, total: 99 });
    const give = (item, quantity) => gm(`try { return await CONFIG.queries["darsh-loot.give"](args, { user: game.user }); } catch(err) { return { error: String(err?.message ?? err) }; }`,
      { giver: setup.tokens.npc, receiver: setup.tokens.pc, item, quantity });

    // 1. The stall, robbed.
    await gm(`await game.actors.get(args.id).items.get(args.item).setFlag("darsh-loot", "shop", { base: 2 }); return true;`, { id: setup.actors.merchant, item: setup.items.stall });
    const listed = await gm(`const { pocketView } = await import("/modules/darsh-loot/scripts/adapter/theft.mjs");
      return pocketView(game.actors.get(args.merchant), args.pc).entries.map(e => e.name);`, setup.actors);
    ctx.expect(show(listed) === show(["DAS test cane"]), `the merchant's pockets list it under its own name (${show(listed)})`);
    const [stall] = await held("merchant");
    let r = await steal("merchant", setup.items.stall);
    let got = swords(await held("pc"));
    ctx.expect(show(got) === show([{ ...stall, quantity: 1, stolen: true, stall: false }]), `stolen from a merchant: as on the stall, and marked stolen (${r?.error ?? brief(got)})`);
    const rest = await held("merchant");
    ctx.expect(show(rest) === show([{ ...stall, quantity: 1 }]), `one left on the stall, unchanged (${brief(rest)})`);

    // 2. An NPC's gift.
    await clear();
    const source = swords(await held("npc"))[0];
    r = await give(setup.items.given, 1);
    got = swords(await held("pc"));
    ctx.expect(show(got) === show([{ ...source, quantity: 1 }]), `given by an NPC: as it is (${r?.error ?? brief(got)})`);
    r = await give(setup.items.potion, 1);
    const potions = (await held("pc")).filter(i => /potion/i.test(i.name)).map(i => `${i.quantity} ${i.custom ? "custom" : "plain"}`).sort();
    ctx.expect(show(potions) === show(["1 custom", "1 plain"]), `a customised potion given does not join the plain one (${r?.error ?? show(potions)})`);

    // 3. A trade: the GM holds the NPC's side, the player the character's.
    await clear();
    const opened = await gm(`try {
      const q = (name, data) => CONFIG.queries["darsh-loot.trade" + name](data, { user: game.user });
      const { id } = await q("Open", { from: "Actor." + args.npc, to: "Actor." + args.pc });
      await q("Update", { id, offer: { items: [{ id: args.item, quantity: 1 }], coins: {} } });
      const { TradeWindow } = await import("/modules/darsh-loot/scripts/apps/trade-window.mjs");
      const trade = TradeWindow.open.get(id)?.trade;
      await q("Accept", { id, value: true, rev: trade?.rev });
      return { id, rev: trade?.rev, offered: trade?.a.items.map(i => i.name) };
    } catch(err) { return { error: String(err?.message ?? err) }; }`, { ...setup.actors, item: setup.items.given });
    r = opened?.error ? opened : await ctx.asPlayer(`try { await game.users.activeGM.query("darsh-loot.tradeAccept", { id: args.id, value: true, rev: args.rev }, { timeout: 20000 }); return {}; }
      catch(err) { return { error: String(err?.message ?? err) }; }`, opened);
    got = swords(await held("pc"));
    ctx.expect(show(got) === show([{ ...source, quantity: 1 }]), `traded by an NPC: as it is, as the window showed it (${r?.error ?? `${show(opened.offered)} → ${brief(got)}`})`);

    // 4. An ordinary creature's pocket.
    await clear();
    r = await steal("npc", setup.items.given);
    got = swords(await held("pc"));
    ctx.expect(got.length === 1 && !got[0].custom && got[0].stolen && (got[0].name !== source.name), `stolen from an ordinary creature: the compendium's weapon, as before (${r?.error ?? brief(got)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
