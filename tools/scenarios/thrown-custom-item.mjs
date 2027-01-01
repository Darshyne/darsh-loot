/**
 * Issue #34, third part: a customised thrown weapon (an SRD dagger renamed, with an added activity and an effect), and a dead merchant's
 * goods. Real throws through the Core; the dice of the GM's client are fixed (a d20 gives 8, « stuck or fallen » gives stuck).
 *  1. thrown by an NPC, missed: as it is on the ground;
 *  2. unchanged (0.15.1): a creature's own weapon, as in its compendium, falls as its gear version — also when the creature was imported in
 *     another language (name, texts, metric units, the translation module's notes), or its text was reworded since;
 *  3. thrown by a character of the GM (a hit waits for its player's damage roll otherwise), stuck in a creature that dies: the player
 *     searches the corpse and gets it as it was, on the line of the same weapon;
 *  4. a dead merchant: the corpse lists the goods under their own name and gives them as on the stall.
 * Without the bench's player client: not applicable. Restored: the viewed scene, the settings, the dice; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<path of this file>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const show = x => JSON.stringify(x);
const CUSTOM = "<p>DAS test custom</p>";

export default {
  name: "loot — a customised weapon thrown, or left by a dead merchant, stays as it is",
  levels: ["full"],
  kind: "regression",
  fails: "thrown by an NPC",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 9000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const pack = game.packs.get("dnd5e.equipment24"), bestiary = game.packs.get("dnd5e.actors24");
      const index = pack ? await pack.getIndex({ fields: ["type", "system.identifier"] }) : [];
      const dagger = index.find(i => (i.type === "weapon") && (i.system?.identifier === "dagger"))?.uuid;
      // A creature of the SRD that carries a throwable weapon made from a compendium one.
      let creature = null, own = null;
      for ( const entry of (bestiary ? [...await bestiary.getIndex()] : []).filter(e => /^(Guard|Gladiator|Mage|Cultist|Kobold Warrior|Goblin Minion|Warrior Infantry)$/i.test(e.name)) ) {
        const doc = await fromUuid(entry.uuid);
        own = doc?.items.find(i => (i.type === "weapon") && i.system.properties?.has("gear") && i.system.properties.has("thr") && i._stats.compendiumSource)?.id ?? null;
        if ( own ) { creature = entry.uuid; break; }
      }
      if ( !player || !dagger || !creature ) return { missing: { player: !player, dagger, creature } };
      const wanted = { whoLoots: "all", reach: 300, thrownWeapons: true, dropMode: "on", corpseLoot: true };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        settings: Object.fromEntries(Object.keys(wanted).map(k => [k, game.settings.get("darsh-loot", k)])) };
      const flags = { "darsh-loot": { test: true, rolled: true } };
      const scene = await Scene.create({ name: "DAS Loot — thrown custom item (test)", width: 2000, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags });
      const hp = value => ({ attributes: { hp: { value, max: 20 }, ac: { override: 99 } } });
      const make = (name, type, more={}) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg", system: hp(20), flags, ...more });
      const pc = await make("DAS test thrower", "character", { ownership: { [player.id]: 3 } });
      await pc.deleteEmbeddedDocuments("Item", pc.items.map(i => i.id));
      const friend = await make("DAS test friend", "character");
      await friend.deleteEmbeddedDocuments("Item", friend.items.map(i => i.id));
      const npc = await make("DAS test knife man", "npc");
      const target = await make("DAS test target", "npc");
      const merchant = await make("DAS test merchant", "npc", { flags: { "darsh-loot": { ...flags["darsh-loot"], merchant: { enabled: true } } } });
      const stock = await Actor.implementation.create(foundry.utils.mergeObject(game.actors.fromCompendium(await fromUuid(creature)), { flags }));
      const add = async (actor, quantity) => {
        const data = game.items.fromCompendium(await fromUuid(dagger));
        data.system.quantity = quantity;
        const [item] = await actor.createEmbeddedDocuments("Item", [data]);
        await item.update({ name: "DAS test fang", "system.description.value": args.custom });
        await item.createActivity("save", { name: "DAS test activity" }, { renderSheet: false });
        await item.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test effect", img: "icons/svg/aura.svg", transfer: true }]);
        return item.id;
      };
      const items = { pc: await add(pc, 1), npc: await add(npc, 2), merchant: await add(merchant, 2), stock: own };
      // The very same dagger as the character's: two made apart would have activities and effects of their own, and stay on two lines.
      const twin = pc.items.get(items.pc).toObject();
      twin.system.quantity = 2;
      items.friend = (await friend.createEmbeddedDocuments("Item", [twin]))[0].id;
      await stock.items.get(own).update({ "system.quantity": 3 });
      await merchant.items.get(items.merchant).setFlag("darsh-loot", "shop", { base: 2 });
      const all = { pc: [pc, 300], friend: [friend, 600], npc: [npc, 400], stock: [stock, 500], merchant: [merchant, 200], target: [target, 900] };
      const made = await scene.createEmbeddedDocuments("Token", Object.values(all).map(([a, x]) => ({ name: a.name, actorId: a.id, actorLink: true, x, y: 300, width: 1, height: 1, elevation: 0 })));
      for ( const [k, v] of Object.entries(wanted) ) await game.settings.set("darsh-loot", k, v);
      await scene.view();
      for ( let i = 0; i < 20 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      globalThis.dasTestUniform = CONFIG.Dice.randomUniform;
      CONFIG.Dice.randomUniform = () => 0.6;
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, items, creature,
        actors: Object.fromEntries(Object.entries(all).map(([k, [a]]) => [k, a.id])),
        tokens: Object.fromEntries(Object.entries(all).map(([k, [a]]) => [k, made.find(t => t.actorId === a.id).uuid])) };`, { custom: CUSTOM });
    if ( setup?.missing ) { ctx.log(`no player client or no SRD content: not applicable (${show(setup.missing)})`); return; }
    if ( !ctx.expect(setup?.viewed, `scene and tokens ready, viewed by the GM (${show(setup)})`) ) return;
    ctx.restore(() => gm(`
      if ( globalThis.dasTestUniform ) { CONFIG.Dice.randomUniform = globalThis.dasTestUniform; delete globalThis.dasTestUniform; }
      for ( const app of [...foundry.applications.instances.values()] ) if ( app.id?.startsWith("darsh-loot-") ) await app.close().catch(() => {});
      const p = args.previous;
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => Object.values(args.actors).includes(a.id) || String(a.getFlag("darsh-loot", "containerOf") ?? "").includes(args.scene));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      for ( const [k, v] of Object.entries(p.settings) ) await game.settings.set("darsh-loot", k, v);
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** The weapons an actor holds, or a pile; \`gear\`: made by dnd5e as the gear version of a creature's item. */
    const READ = `const read = a => a.items.filter(i => (i.type === "weapon") && !/^unarmed/i.test(i.name)).map(i => ({ name: i.name, quantity: i.system.quantity, custom: i.system.description.value === args.custom,
      activities: i.system.activities.size, effects: i.effects.size, stall: i.getFlag("darsh-loot", "shop") !== undefined, gear: !!i.getFlag("dnd5e", "gearSource") }));`;
    const held = actor => gm(`${READ} return read(game.actors.get(args.id));`, { id: setup.actors[actor], custom: CUSTOM });
    const FANG = { name: "DAS test fang", custom: true, activities: 2, effects: 1, stall: false };
    const isFang = (list, quantity) => (list?.length === 1) && Object.entries({ ...FANG, quantity }).every(([k, v]) => list[0][k] === v);

    /** A real throw at the target. */
    const throwIt = async who => {
      const u = await ctx.use({ tokenId: setup.tokens[who].split(".").pop(), itemId: setup.items[who], activityType: "attack",
        targetTokenIds: [setup.tokens.target.split(".").pop()], usageConfig: { attackMode: "thrown" } });
      return (await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(err => ({ step: err.message })))?.step;
    };
    /** What lies on the ground, then the ground is cleared. */
    const ground = async () => {
      for ( let i = 0; i < 20; i++ ) {
        const found = await gm(`${READ}
          const scene = game.scenes.get(args.scene), pile = scene.regions.find(r => r.getFlag("darsh-loot", "pile"));
          const store = pile && fromUuidSync(pile.behaviors.contents[0].system.actor ?? "", { strict: false });
          if ( !store?.items.size ) return null;
          const list = read(store);
          await pile.delete();   // its tile goes with it
          return list;`, { scene: setup.scene, custom: CUSTOM });
        if ( found ) return found;
        await pause(500);
      }
      return null;
    };
    const search = (who, itemIds) => ctx.asPlayer(`
      try { await game.users.activeGM.query("darsh-loot.take", args, { timeout: 20000 }); return {}; } catch(err) { return { error: String(err?.message ?? err) }; }`,
    { source: { kind: "corpse", uuid: setup.tokens[who] }, looter: setup.tokens.pc, itemIds, coins: false });
    const die = who => gm(`const a = game.actors.get(args.id); await a.update({ "system.attributes.hp.value": 0 });
      for ( let i = 0; i < 20 && !a.statuses.has("dead"); i++ ) await new Promise(r => setTimeout(r, 100));   // the Core sets it
      if ( !a.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: true, overlay: true });
      const { lootView } = await import("/modules/darsh-loot/scripts/adapter/dnd5e.mjs");
      return lootView(a).entries.map(e => ({ id: e.id, name: e.name }));`, { id: setup.actors[who] });
    const disarm = () => gm(`const a = game.actors.get(args.id); await a.deleteEmbeddedDocuments("Item", a.items.map(i => i.id)); return true;`, { id: setup.actors.pc });

    // 1. An NPC's throw, missed.
    await throwIt("npc");
    let got = await ground();
    ctx.expect(isFang(got, 1), `thrown by an NPC: as it is on the ground (${show(got)})`);

    // 2. A creature's own weapon, as in its compendium.
    const before = await held("stock");
    await throwIt("stock");
    got = await ground();
    ctx.expect((got?.length === 1) && (got[0].quantity === 1) && got[0].gear,
      `a creature's own weapon: its gear version, as before (${show(before)} → ${show(got)})`);

    await gm(`const item = game.actors.get(args.actor).items.get(args.item), { name, system: { range, weight } } = item.toObject();
      const metres = v => v ? Math.round(v * 30) / 100 : v;
      await item.update({ name: "Arme de test", "system.description.value": "<p>Texte traduit</p>", "system.weight": { value: weight.value / 2, units: "kg" },
        "system.range": { value: metres(range.value), long: metres(range.long), reach: metres(range.reach), units: "m" },
        "flags.babele": { translated: true, hasTranslation: true, originalName: name, lang: "fr" } });
      for ( const a of item.system.activities ) await item.updateActivity(a.id, { name: "Attaque de test" });
      return true;`, { actor: setup.actors.stock, item: setup.items.stock });
    await throwIt("stock");
    got = await ground();
    ctx.expect((got?.length === 1) && got[0].gear && (got[0].name !== "Arme de test"), `imported in another language: its gear version too (${show(got)})`);

    // 3. A character's throw, stuck in the creature, then searched.
    await gm(`await game.actors.get(args.id).update({ "system.attributes.ac.override": 1 }); return true;`, { id: setup.actors.target });
    const step = await throwIt("friend");
    let stuck = [];
    for ( let i = 0; i < 20 && !stuck.length; i++ ) { await pause(500); stuck = await held("target"); }
    ctx.expect(isFang(stuck, 1), `thrown by a character: stuck in the creature (${step}, ${show(stuck)})`);
    const listed = await die("target");
    ctx.expect(show(listed?.map(e => e.name)) === show(["DAS test fang"]), `the corpse lists it under its own name (${show(listed)})`);
    let r = await search("target", listed.map(e => e.id));
    got = await held("pc");
    ctx.expect(isFang(got, 2), `taken back from the corpse: as it was, on its line (${r?.error ?? show(got)})`);

    // 4. The merchant is dead.
    await disarm();
    const goods = await die("merchant");
    ctx.expect(show(goods?.map(e => e.name)) === show(["DAS test fang"]), `a dead merchant lists its goods under their own name (${show(goods)})`);
    r = await search("merchant", goods.map(e => e.id));
    got = await held("pc");
    ctx.expect(isFang(got, 2), `taken from a dead merchant: as on the stall (${r?.error ?? show(got)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
