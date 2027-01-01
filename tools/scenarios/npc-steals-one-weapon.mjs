/**
 * An NPC that steals from a character takes one weapon of a line, like a player's pickpocketing (owner's decision, 2026-12-26; journal
 * §3.3). GM side, SRD items, on a temporary scene, each theft with an imposed total:
 *  1. twelve daggers stored: the difficulty is the one of a single dagger, one dagger leaves marked as stolen, eleven stay in their line,
 *     the GM's whisper names one dagger; the rest of the line keeps its own try;
 *  2. a missed theft takes nothing and closes the line to this thief;
 *  3. opposites: a single dagger leaves whole, a stack of arrows leaves whole, daggers in hand are out of reach;
 *  4. the character's line cannot be reduced: nothing moves, the thief keeps nothing;
 *  5. a customised dagger stolen, the thief dead and searched: the character gets it back as it was, on its line (issue #34).
 * Restored: the viewed scene; the test documents are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/npc-steals-one-weapon.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const show = x => JSON.stringify(x);

export default {
  name: "loot — an NPC steals one weapon of a character's line",
  levels: ["full"],
  kind: "regression",
  fails: "a customised dagger",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const pack = game.packs.get("dnd5e.equipment24");
      const index = pack ? await pack.getIndex({ fields: ["type", "system.identifier"] }) : [];
      const find = (type, ids) => index.find(i => (i.type === type) && ids.includes(i.system?.identifier))?.uuid ?? null;
      const dagger = find("weapon", ["dagger"]), arrows = find("consumable", ["arrows", "arrow"]);
      if ( !dagger || !arrows ) return { missing: { dagger, arrows } };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const flags = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — NPC theft (test)", width: 2000, height: 1500, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags });
      const make = (name, type) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg", flags,
        system: { attributes: { hp: { value: 20, max: 20 } } } });
      const victim = await make("DAS test victim", "character"), thief = await make("DAS test thief", "npc");
      const made = await scene.createEmbeddedDocuments("Token", [[victim, 300], [thief, 400]].map(([a, x]) => ({ name: a.name, actorId: a.id, actorLink: true, x, y: 300 })));
      const uuid = a => made.find(t => t.actorId === a.id).uuid;
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, dagger, arrows, victim: uuid(victim), thief: uuid(thief) };`);
    if ( setup?.missing ) { ctx.log(`no SRD equipment: not applicable (${show(setup.missing)})`); return; }
    if ( !ctx.expect(setup?.viewed, "scene and tokens ready") ) return;
    ctx.restore(() => gm(`
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test"));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** The victim carries only this line, the thief nothing, no try noted; then the thefts, one per total. What each gave, what is left. */
    const steal = (of, quantity, totals, { equipped=false, broken=false }={}) => gm(`
      const { victimView } = await import("/modules/darsh-loot/scripts/adapter/theft.mjs");
      const victim = fromUuidSync(args.victim), thief = fromUuidSync(args.thief);
      for ( const t of [victim, thief] ) await t.actor.deleteEmbeddedDocuments("Item", t.actor.items.map(i => i.id));
      await victim.actor.update({ "flags.darsh-loot.-=tried": null });
      const data = foundry.utils.mergeObject(game.items.fromCompendium(await fromUuid(args.of)), { system: { quantity: args.quantity, equipped: args.equipped } });
      const [item] = await victim.actor.createEmbeddedDocuments("Item", [data]);
      const dc = victimView(victim.actor, thief.actor.id).entries.find(e => e.id === item.id)?.dc ?? null;
      const known = new Set(game.messages.keys());
      const results = [];
      if ( args.broken ) victim.actor.updateEmbeddedDocuments = async function() { delete victim.actor.updateEmbeddedDocuments; throw new Error("scenario: simulated server error"); };
      for ( const total of args.totals ) {
        const r = await game.modules.get("darsh-loot").api.npcSteal(thief, victim, item.id, { total }).catch(err => ({ error: err.message }));
        results.push(r?.error ? "error" : r.ok);
      }
      if ( args.broken ) delete victim.actor.updateEmbeddedDocuments;
      await new Promise(r => setTimeout(r, 500));
      const lines = t => t.actor.items.map(i => i.system.quantity);
      const said = game.messages.filter(m => !known.has(m.id) && m.getFlag("darsh-loot", "npcStole")).map(m => ({ text: m.content.replace(/<[^>]+>/g, ""), gmOnly: m.whisper.length > 0 && m.whisper.every(id => game.users.get(id)?.isGM) }));
      return { dc, results, victim: lines(victim), thief: lines(thief), same: victim.actor.items.has(item.id), name: item.name, said,
        stolen: thief.actor.items.every(i => i.getFlag("darsh-loot", "stolen")?.fromUuid === victim.actor.uuid) };`,
    { ...setup, of, quantity, totals, equipped, broken });
    const is = (a, b) => show(a) === show(b);

    // 1. Twelve daggers: judged on one, one taken.
    const single = await steal(setup.dagger, 1, [99]);
    const many = await steal(setup.dagger, 12, [99]);
    ctx.expect(Number.isFinite(single.dc) && (many.dc === single.dc), `twelve daggers are as hard to steal as one (DC ${many.dc} / ${single.dc})`);
    ctx.expect(is(many.results, [true]) && is(many.victim, [11]) && many.same && is(many.thief, [1]), `one dagger leaves, eleven stay in their line (${show(many)})`);
    ctx.expect(many.stolen, "it carries the mark « stolen from » the character");
    ctx.expect(many.said.length === 1 && many.said[0].gmOnly && many.said[0].text.includes(`${many.name} (1)`), `the GM alone reads that one was taken (${show(many.said)})`);
    const twice = await steal(setup.dagger, 3, [99, 99]);
    ctx.expect(is(twice.results, [true, true]) && is(twice.victim, [1]) && is(twice.thief, [1, 1]), `a second theft takes a second dagger (${show(twice)})`);

    // 2. Missed.
    const missed = await steal(setup.dagger, 3, [1, 99]);
    ctx.expect(is(missed.results, [false, null]) && is(missed.victim, [3]) && !missed.thief.length, `missed: nothing taken, this thief gets no second try (${show(missed)})`);

    // 3. Opposites.
    ctx.expect(is(single.results, [true]) && !single.victim.length && is(single.thief, [1]) && single.stolen, `a single dagger leaves whole (${show(single)})`);
    const arrows = await steal(setup.arrows, 20, [99, 99]);
    ctx.expect(is(arrows.results, [true, null]) && !arrows.victim.length && is(arrows.thief, [20]), `twenty arrows leave together (${show(arrows)})`);
    const held = await steal(setup.dagger, 3, [99], { equipped: true });
    ctx.expect((held.dc === null) && is(held.results, [null]) && is(held.victim, [3]) && !held.thief.length, `daggers in hand are out of reach (${show(held)})`);

    // 4. The line cannot be reduced.
    const broken = await steal(setup.dagger, 3, [99], { broken: true });
    ctx.expect(is(broken.results, ["error"]) && is(broken.victim, [3]) && !broken.thief.length && !broken.said.length, `a write that fails: the three daggers stay, the thief has none (${show(broken)})`);

    // 5. A customised dagger, taken back from the thief's corpse.
    const back = await gm(`
      const { lootView } = await import("/modules/darsh-loot/scripts/adapter/dnd5e.mjs");
      const victim = fromUuidSync(args.victim), thief = fromUuidSync(args.thief);
      for ( const t of [victim, thief] ) await t.actor.deleteEmbeddedDocuments("Item", t.actor.items.map(i => i.id));
      await victim.actor.update({ "flags.darsh-loot.-=tried": null });
      await thief.actor.setFlag("darsh-loot", "rolled", true);
      const data = foundry.utils.mergeObject(game.items.fromCompendium(await fromUuid(args.dagger)), { name: "DAS test fang",
        system: { quantity: 2, equipped: false, description: { value: "<p>DAS test custom</p>" } } });
      const [item] = await victim.actor.createEmbeddedDocuments("Item", [data]);
      await item.createActivity("save", { name: "DAS test activity" }, { renderSheet: false });
      const read = a => a.items.map(i => [i.name, i.system.quantity, i.system.description.value === "<p>DAS test custom</p>", i.system.activities.size, !!i.getFlag("darsh-loot", "stolen")]);
      try {
        await game.modules.get("darsh-loot").api.npcSteal(thief, victim, item.id, { total: 99 });
        const taken = read(thief.actor);
        await thief.actor.update({ "system.attributes.hp.value": 0 });
        for ( let i = 0; i < 20 && !thief.actor.statuses.has("dead"); i++ ) await new Promise(r => setTimeout(r, 100));   // the Core sets it
        if ( !thief.actor.statuses.has("dead") ) await thief.actor.toggleStatusEffect("dead", { active: true, overlay: true });
        const listed = lootView(thief.actor).entries.map(e => e.name);
        await CONFIG.queries["darsh-loot.take"]({ source: { kind: "corpse", uuid: args.thief }, looter: args.victim, itemIds: thief.actor.items.map(i => i.id), coins: false }, { user: game.user });
        return { taken, listed, victim: read(victim.actor) };
      } catch(err) { return { error: String(err?.message ?? err) }; }`, setup);
    ctx.expect(is(back.taken, [["DAS test fang", 1, true, 2, true]]) && is(back.listed, ["DAS test fang"]) && is(back.victim, [["DAS test fang", 2, true, 2, false]]),
      `a customised dagger stolen, then taken back from the thief's corpse: as it was, on its line (${show(back)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
