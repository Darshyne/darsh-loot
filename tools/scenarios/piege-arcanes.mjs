/**
 * Lot 3e (2026-12-21, darsh-loot#18) — a magical trap is spotted and disarmed with Arcana (TRP-88, TRP-89). On a temporary scene,
 * at the GM, with a player character (owned by a player) whose Arcana is set very high:
 *  1. the zones accept `hidden.skill: "arc"` and `disarmCheck: "arc"`; a trap written before lot 3e reads thieves' tools;
 *  2. passive: walking within 30 ft, passive Arcana finds the Arcana trap; a Perception trap with the same DC stays hidden;
 *  3. search: an Arcana trap with no passive detection is found by the search, which rolls Arcana, told to the GM and not in the chat;
 *  4. disarm, Arcana trap: the roll is an Arcana check (dnd5e message `system.skill: "arc"`), the trap is disarmed;
 *  5. disarm, Arcana trap, Arcana now very low: an Arcana check, it fails, the trap stays armed (failure « nothing »);
 *  6. disarm, a trap left at the default: the roll is a thieves' tools check (`system.tool: "thief"`), as before.
 * Restored: the settings touched, the viewed scene; deleted: the test scene and actor.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const traps = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
  const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
  const behavior = id => scene.regions.get(id).behaviors.find(b => b.type === "darsh-loot.trap");
  const h = id => trapHandle(behavior(id));
  const token = scene.tokens.get(args.token);
  const rollsSince = known => game.messages.contents.filter(m => !known.has(m.id) && m.rolls?.length)
    .map(m => ({ type: m.type, skill: m.system?.skill ?? null, tool: m.system?.tool ?? null, total: m.rolls[0]?.total }));`;

export default {
  name: "loot — lot 3e: a magical trap spotted and disarmed with Arcana (TRP-88, TRP-89)",
  players: false,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await ctx.call("run-script", { waitMs: 30000, code: `
      const previous = { scene: canvas.scene?.id ?? null };
      const keys = ["searchDuration", "searchCooldown", "disarmDuration", "searchMerge"];
      const settings = Object.fromEntries(keys.map(k => [k, game.settings.get("darsh-loot", k)]));
      await game.settings.set("darsh-loot", "searchDuration", 0);
      await game.settings.set("darsh-loot", "searchCooldown", 0);
      await game.settings.set("darsh-loot", "disarmDuration", 0);
      await game.settings.set("darsh-loot", "searchMerge", false);
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — Arcana trap (test)", width: 2000, height: 1600, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      await scene.view();
      const owner = game.users.find(u => !u.isGM);
      const actor = await Actor.create({ name: "Lot3e mage", type: "character", flags: TEST,
        ownership: { default: 0, ...(owner ? { [owner.id]: 3 } : {}) },
        system: { skills: { arc: { bonuses: { check: "+30", passive: "+30" } } } } });
      const [tok] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 1000, y: 0, actorLink: true }]);
      const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [a, b, e, c, d] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "Lot3e A arcana", shapes: square(1200, 500) }, { name: "Lot3e B perception", shapes: square(800, 300) },
        { name: "Lot3e E search", shapes: square(800, 500) }, { name: "Lot3e C fail", shapes: square(1000, 700) },
        { name: "Lot3e D tools", shapes: square(1000, 900) }]),
        "Lot3e A arcana", "Lot3e B perception", "Lot3e E search", "Lot3e C fail", "Lot3e D tools");
      const trap = async (region, system) => (await region.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap",
        name: region.name, system: { label: region.name, failure: "nothing", ...system } }]))[0];
      const hidden = (skill, passive) => ({ enabled: true, found: false, skill, dc: 20, passive, radius: 15 });
      await trap(a, { hidden: hidden("arc", 30), disarmCheck: "arc", disarmDc: 15 });
      await trap(b, { hidden: hidden("prc", 30) });
      await trap(e, { hidden: { ...hidden("arc", 0), dc: 5 } });
      await trap(c, { hidden: { enabled: false }, disarmCheck: "arc", disarmDc: 15 });
      await trap(d, { hidden: { enabled: false }, disarmDc: 15 });
      return { previous, settings, scene: scene.id, actor: actor.id, token: tok.id, a: a.id, b: b.id, e: e.id, c: c.id, d: d.id,
        owner: !!owner };` });
    const s = setup?.result;
    ctx.expect(!!s?.scene, `test scene built${s ? "" : `: ${JSON.stringify(setup)?.slice(0, 300)}`}`);
    if ( !s?.scene ) return;
    ctx.expect(s.owner, "a player user owns the test character (passive spotting needs one)");

    try {
      // 1. Data
      const data = await gm(`return { aSkill: h(args.a).hidden.skill, aCheck: h(args.a).trap.disarmCheck, dCheck: h(args.d).trap.disarmCheck,
        passiveArc: token.actor.system.skills.arc.passive, passivePrc: token.actor.system.skills.prc.passive };`, s);
      ctx.expect(data?.aSkill === "arc" && data.aCheck === "arc", `an Arcana trap keeps its settings (${JSON.stringify(data)})`);
      ctx.expect(data?.dCheck === "thief", "a trap with no disarm check written reads thieves' tools");
      ctx.expect((data?.passiveArc >= 20) && (data.passivePrc < 20), `passive Arcana ${data?.passiveArc}, passive Perception ${data?.passivePrc}`);

      // 2. Passive spotting
      const passive = await gm(`await token.update({ x: 1000, y: 500 }); await wait(2500);
        return { a: h(args.a).hidden.found, b: h(args.b).hidden.found, e: h(args.e).hidden.found };`, s);
      ctx.expect(passive?.a === true, "passive Arcana finds the Arcana trap within 30 ft");
      ctx.expect(passive?.b === false, "the Perception trap with the same DC stays hidden from passive Perception");
      ctx.expect(passive?.e === false, "the trap with no passive detection stays hidden until searched");

      // 3. Search
      const search = await gm(`const known = new Set(game.messages.keys());
        const { requestSearch } = await import("/modules/darsh-loot/scripts/runtime/hidden.mjs");
        const told = [], info = ui.notifications.info;
        ui.notifications.info = function(m, ...rest) { told.push(String(m)); return info.call(this, m, ...rest); };
        try { await requestSearch(token); await wait(1500); } finally { ui.notifications.info = info; }
        return { e: h(args.e).hidden.found, rolls: rollsSince(known), told, arcana: game.i18n.localize("DND5E.SkillArc") };`, s);
      // No message for it: it would tell the players that something asks for Arcana. The GMs read the total.
      ctx.expect(search?.told?.some(t => t.includes(`${search.arcana}: `) || t.includes(`${search.arcana} : `)), `the search rolls Arcana, told to the GM (${JSON.stringify(search?.told)})`);
      ctx.expect(!search?.rolls?.some(r => r.skill === "arc"), `that roll is no chat message (${JSON.stringify(search?.rolls)})`);
      ctx.expect(search?.e === true, "the search finds the Arcana trap");

      // 4–6. Disarm
      const disarm = async (id, low=false) => gm(`
        if ( args.low ) await token.actor.update({ "system.skills.arc.bonuses.check": "-40" });
        const known = new Set(game.messages.keys());
        const result = await traps.requestDisarm(behavior(args.id), token, { confirm: false });
        await wait(800);
        const t = h(args.id).trap;
        return { result, disarmed: t.disarmed, armed: t.armed, rolls: rollsSince(known) };`, { ...s, id, low });
      const ok = await disarm(s.a);
      ctx.expect(ok?.rolls?.some(r => (r.type === "check") && (r.skill === "arc")), `disarming the Arcana trap rolls Arcana (${JSON.stringify(ok?.rolls)})`);
      ctx.expect(ok?.disarmed === true && ok.armed === false, `the Arcana trap is disarmed (${JSON.stringify(ok?.result)})`);
      const fail = await disarm(s.c, true);
      ctx.expect(fail?.rolls?.some(r => r.skill === "arc"), `a failed Arcana disarm rolls Arcana too (${JSON.stringify(fail?.rolls)})`);
      ctx.expect(fail?.disarmed === false && fail.armed === true && fail.result?.fired === false, `failed: still armed, not set off (${JSON.stringify(fail?.result)})`);
      const tools = await disarm(s.d);
      ctx.expect(tools?.rolls?.some(r => r.tool === "thief") && !tools.rolls.some(r => r.skill === "arc"),
        `a default trap still rolls thieves' tools (${JSON.stringify(tools?.rolls)})`);
    } finally {
      await ctx.call("run-script", { waitMs: 30000, args: s, code: `
        for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("darsh-loot", k, v);
        if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view();
        await game.scenes.get(args.scene)?.delete();
        await game.actors.get(args.actor)?.delete();
        return true;` });
    }
  }
};
