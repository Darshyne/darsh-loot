/**
 * The DMG 2024's falling net: the roll to break free is not the roll to find the trap. Owner's report, 2026-12-26: a creature caught
 * in the net was offered a Perception check to free itself — the Core read the first roll link of the trap's text, which is the
 * detection link, the escape being written in plain words.
 *
 * A trap zone with the DMG's falling net (simple mode, `advancedTraps` off for the scenario), a creature that cannot make the
 * saving throw standing in it:
 *  1. the zone reads its detection from the trap's text: Perception DC 11 (the opposite case: detection keeps its roll);
 *  2. the trap goes off with its level 1–4 activity: the creature is Restrained; the Core's « Escape » offers Athletics DC 10, and
 *     the roll it makes is an Athletics check against 10;
 *  3. the same with the level 5–10 activity: Athletics DC 12 (the DC follows the activity that placed the effect);
 *  4. the opposite case: a Restrained effect from another item, whose text writes its own check as a roll link, keeps that check.
 * Also logged, not judged: what happens today to a Huge creature (the text makes it succeed automatically).
 * Restored: setting, scene, actors.
 *
 * On the bench: `npm run banc:passe -- --banc auto --moteur "<Core worktree>" --module darsh-loot "<worktree>" "<that path>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const NET = "dmgFallingNetTra";
const TIERS = [{ id: "6WqmHWV90mAkdAeH", levels: "1–4", dc: 10 }, { id: "rmt1MtwWIH7aBw3K", levels: "5–10", dc: 12 }];

const TOOLS = `
  const { fireTrap, resetTrap, applyTrapChecks } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
  const { escapableRestraintsOf } = await import("/modules/dnd5e-combat/scripts/adapter/effects/escape.mjs");
  const { escapeGrapple } = await import("/modules/dnd5e-combat/scripts/runtime/attack/grapple.mjs");
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const restraints = actor => escapableRestraintsOf(actor).map(r => ({ skill: r.skill, ability: r.ability, dc: r.dc, item: r.item?.name,
    origin: r.effect.system?.origin?.activity ?? r.effect._source?.origin ?? null }));
  const clear = actor => actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.map(e => e.id));
  /** Sets the trap off with this activity and waits for the creature to be Restrained. */
  const caught = async (behavior, activity, actor) => {
    await clear(actor);
    await behavior.update({ "system.activity": activity });
    await resetTrap(behavior);
    await fireTrap(behavior, null, { gm: true });
    return !!(await until(() => actor.statuses.has("restrained"), 8000));
  };
  /** Plays the Core's « Escape » for this token and records the check it rolls. */
  const escape = async token => {
    const actor = token.actor, seen = [];
    const skill = actor.rollSkill, check = actor.rollAbilityCheck;
    actor.rollSkill = function(config, ...rest) { seen.push({ skill: config?.skill, target: config?.target }); return skill.call(this, config, ...rest); };
    actor.rollAbilityCheck = function(config, ...rest) { seen.push({ ability: config?.ability, target: config?.target }); return check.call(this, config, ...rest); };
    try { await escapeGrapple(token); }
    finally { delete actor.rollSkill; delete actor.rollAbilityCheck; }
    return seen;
  };`;

export default {
  name: "loot — the DMG's falling net: breaking free is an Athletics check at the tier's DC, finding it stays Perception",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const pack = game.packs.find(p => (p.documentName === "Actor") && p.index.has(args.net));
      if ( !pack ) return { skipped: "no DMG 2024 compendium" };
      const previous = { scene: canvas.scene?.id ?? null, advanced: game.settings.get("darsh-loot", "advancedTraps") };
      await game.settings.set("darsh-loot", "advancedTraps", false);
      const TEST = { "darsh-loot": { test: true } };
      const data = game.actors.fromCompendium(await pack.getDocument(args.net));
      delete data._id;
      const trap = await Actor.create({ ...data, name: "DAS net (test)", flags: TEST });
      // A creature that fails every Dexterity save, and a Huge one.
      const weak = size => ({ type: "npc", flags: TEST, system: { traits: { size }, abilities: { dex: { value: 1, bonuses: { save: "-30" } } } } });
      const victim = await Actor.create({ name: "DAS net victim (test)", ...weak("med") });
      const giant = await Actor.create({ name: "DAS net giant (test)", ...weak("huge") });
      // Another restraint: an item whose own text writes its escape check as a roll link.
      const binder = await Actor.create({ name: "DAS net binder (test)", type: "npc", flags: TEST });
      const [snare] = await binder.createEmbeddedDocuments("Item", [{ name: "DAS test snare", type: "feat",
        system: { description: { value: "<p>A creature can make a [[/check acr 13]] check to slip out.</p>" } } }]);
      const scene = await Scene.create({ name: "DAS Loot — net trap (test)", width: 1000, height: 800, padding: 0,
        grid: { size: 100, distance: 5 }, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test net zone",
        shapes: [{ type: "rectangle", x: 300, y: 300, width: 200, height: 200 }],
        behaviors: [{ type: "darsh-loot.trap", name: "Net", system: { label: "Net", actor: trap.uuid, rearm: "gm", activity: args.tiers[0].id } }] }]);
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: victim.name, actorId: victim.id, actorLink: true, x: 300, y: 300 }]);
      const behavior = zone.behaviors.contents[0];
      await applyTrapChecks(behavior);
      const item = trap.items.contents[0];
      return { previous, scene: scene.id, actors: [trap.id, victim.id, giant.id, binder.id], victim: victim.id, giant: giant.id, token: token.id,
        zone: behavior.uuid, snare: snare.uuid, detect: { skill: behavior.system.hidden.skill, dc: behavior.system.hidden.dc },
        activities: item.system.activities.contents.map(a => a.id) };`, { net: NET, tiers: TIERS });
    if ( setup?.skipped ) { ctx.log(`skipped: ${setup.skipped}`); return; }
    if ( !ctx.expect(setup?.zone, `scene with a trap zone and the DMG's falling net (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      await game.settings.set("darsh-loot", "advancedTraps", args.previous.advanced);
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view();
      await game.scenes.get(args.scene)?.delete();
      for ( const id of args.actors ) await game.actors.get(id)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);
    if ( !ctx.expect(TIERS.every(t => setup.activities.includes(t.id)), `the net still has the activities this scenario names (${setup.activities.join(", ")})`) ) return;

    // 1. Detection keeps its own roll.
    ctx.expect(setup.detect?.skill === "prc" && setup.detect.dc === 11, `finding the trap: Perception DC 11 (${JSON.stringify(setup.detect)})`);

    // 2 and 3. Caught at two tiers: Athletics, at the DC of the activity that went off.
    for ( const tier of TIERS ) {
      const got = await gm(`
        const behavior = fromUuidSync(args.zone), actor = game.actors.get(args.victim);
        const out = { caught: await caught(behavior, args.tier.id, actor) };
        if ( !out.caught ) return out;
        out.offered = restraints(actor);
        out.rolled = await escape(canvas.scene.tokens.get(args.token));
        await new Promise(r => setTimeout(r, 1500));
        out.still = actor.statuses.has("restrained");
        await clear(actor);
        return out;`, { ...setup, tier });
      ctx.log(`levels ${tier.levels}: ${JSON.stringify(got)}`);
      if ( !ctx.expect(got?.caught, `levels ${tier.levels}: the net goes off and the creature is Restrained`) ) continue;
      const o = got.offered?.[0];
      ctx.expect(got.offered?.length === 1 && o.skill === "ath" && o.dc === tier.dc,
        `levels ${tier.levels}: « Escape » offers Athletics DC ${tier.dc} (${JSON.stringify(got.offered)})`);
      const r = got.rolled?.[0];
      ctx.expect(got.rolled?.length === 1 && r.skill === "ath" && r.target === tier.dc,
        `levels ${tier.levels}: the roll made is an Athletics check against ${tier.dc} (${JSON.stringify(got.rolled)})`);
    }

    // 4. Another restraint keeps the check its own text writes.
    const other = await gm(`
      const actor = game.actors.get(args.victim);
      await clear(actor);
      await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test snare", statuses: ["restrained"], origin: args.snare }]);
      const out = restraints(actor);
      await clear(actor);
      return out;`, setup);
    ctx.expect(other?.length === 1 && other[0].skill === "acr" && other[0].dc === 13,
      `another restraint keeps the check of its own text: Acrobatics DC 13 (${JSON.stringify(other)})`);

    // Logged only: a Huge creature in the net today (the text: it succeeds automatically).
    const huge = await gm(`
      const behavior = fromUuidSync(args.zone), actor = game.actors.get(args.giant);
      await canvas.scene.tokens.get(args.token)?.delete();
      const [token] = await canvas.scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 300, width: 3, height: 3 }]);
      const out = { caught: await caught(behavior, args.tier.id, actor), size: actor.system.traits.size };
      await clear(actor);
      await token.delete();
      return out;`, { ...setup, tier: TIERS[0] });
    ctx.log(`a Huge creature that fails the save, today: ${JSON.stringify(huge)} (the text makes it succeed automatically; not judged here)`);
  }
};
