/**
 * Lot 3d (2026-12-21) — hazards (TRP-53 to TRP-56, TRP-87). On a temporary scene, at the GM:
 *  1. a hazard created as one (`api.createTrap({ hazard: true })`, TRP-137): one region, its area, no trigger, no origin, no image; visible from
 *     the start, also read so by « claude player » (TRP-53); nothing public turns it into a trap (`api.setHazard` is gone, TRP-138);
 *  2. a creature walks into it: struck once (`darsh-loot.trapFired` with `kind: "hazard"`, only that creature, a public card), not
 *     stopped, no pause, no combat (TRP-55, TRP-87);
 *  3. it walks on inside the hazard: nothing more (several squares of the same hazard count once); out and back in: struck again;
 *  4. in combat, its turn starts inside: struck; out and back in during that same turn: nothing more (TRP-54); its next turn: struck;
 *  4b. a jump of the combat that passes over its turn (`skipped`): nothing (lot 3d review, point 1);
 *  4c. two creatures entering together, in combat: struck one after the other, once each, both remembered; out and back in together
 *      in that turn: nothing (review, points 3 and 4);
 *  4d. a plain trap zone converted by the inner function (`api.mcp.hazardSet`, as an older version did) keeps what it had: made a trap
 *      again, hidden and Small as before (review, point 2);
 *  4e. a zone with a distant trigger converted the same way: stepping on the old trigger does nothing; a trap again: the trigger works again
 *      (one area per hazard: the owner's decision, 2026-12-21);
 *  5. the box « can be disarmed » unticked: a disarm from « claude player » is refused; ticked: accepted (TRP-56).
 * Needs the bench's player client (steps 1 and 5): without it, those parts are not applicable.
 * Restored: the viewed scene, the test scene, its combat, actors and messages.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/danger.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`).
 */
const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const walker = () => scene.tokens.get(args.walker);
  const hazard = () => fromUuidSync(args.hazard, { strict: false });
  const fired = () => (globalThis.dloDangerFired ?? []).length;
  const cards = () => game.messages.contents.filter(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "feedback")
    && String(m.getFlag("darsh-loot", "feedback").token).endsWith(args.walker)).length;
  const walk = async (x, y) => { const before = fired(); await walker().update({ x, y }); await pause(2500); return fired() - before; };`;

export default {
  name: "loot — lot 3d: hazards (visible, entry and turn start, once per turn, no pause or combat, disarm only if ticked)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await ctx.call("run-script", { waitMs: 30000, code: `
      const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
      const previous = { scene: canvas.scene?.id ?? null, paused: game.paused };
      if ( game.paused ) game.togglePause(false, { broadcast: true });   // a world starts paused: the hazard must not be what pauses it
      const TEST = { "darsh-loot": { test: true } };
      const pack = game.packs.find(p => (p.documentName === "Actor") && p.index.has("dmgPoisonedDarts"));
      if ( !pack ) return { missing: "the DMG 2024 compendium (dmgPoisonedDarts)" };
      const data = game.actors.fromCompendium(await pack.getDocument("dmgPoisonedDarts"));
      delete data._id;
      const source = await Actor.implementation.create({ ...data, name: "DAS test mould", flags: TEST });
      const scene = await Scene.create({ name: "DAS Loot — hazard (test)", width: 2000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const before = { regions: scene.regions.size, tiles: scene.tiles.size };
      const made = await game.modules.get("darsh-loot").api.createTrap({ hazard: true, scene, point: { x: 650, y: 650 }, area: "one",
        level: scene.levels.contents[0]?.id ?? null, name: "Brown mould", actor: source });
      const zone = made.effect;
      const born = { regions: scene.regions.size - before.regions, tiles: scene.tiles.size - before.tiles, origin: made.origin, image: made.image,
        same: made.trigger === made.effect, shape: zone.shapes.map(s => [s.x, s.y, s.width, s.height]).join(";"), name: zone.name };
      const npc = await Actor.implementation.create({ name: "DAS test walker", type: "npc", flags: TEST,
        system: { attributes: { hp: { value: 50, max: 50 } } } });
      const other = await Actor.implementation.create({ name: "DAS test bystander", type: "npc", flags: TEST,
        system: { attributes: { hp: { value: 50, max: 50 } } } });
      // Foundry does not always give documents created in one call back in the order asked: found back by actor.
      const byActor = (list, ...actors) => actors.map(a => list.find(t => t.actorId === a.id));
      const [walker, bystander] = byActor(await scene.createEmbeddedDocuments("Token", [
        { name: npc.name, actorId: npc.id, actorLink: false, x: 100, y: 100 },
        { name: other.name, actorId: other.id, actorLink: false, x: 1500, y: 1500 }]),
        npc, other);
      globalThis.dloDangerFired = [];
      globalThis.dloDangerHook = Hooks.on("darsh-loot.trapFired", p => globalThis.dloDangerFired.push({ kind: p.kind,
        targets: (p.targets ?? []).map(t => t.id), behavior: p.behavior?.uuid ?? null }));
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      await new Promise(r => setTimeout(r, 1000));
      const behavior = scene.regions.get(zone.id).behaviors.contents[0];
      return { previous, scene: scene.id, zone: zone.id, hazard: behavior.uuid, walker: walker.id, bystander: bystander.id,
        actors: [source.id, npc.id, other.id], since: Date.now() - 1, born, publicSwitch: "setHazard" in game.modules.get("darsh-loot").api, viewed: canvas.scene?.id === scene.id };` }).then(r => r?.result);

    ctx.restore(() => gm(`
      Hooks.off("darsh-loot.trapFired", globalThis.dloDangerHook);
      delete globalThis.dloDangerFired;
      // Step 4e's trap went off: its « Launch the trap » window waits for the GM.
      const fire = [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2)
        && a.element?.querySelector('button[data-action="cancel"]') && a.element?.querySelector('button[data-action="fire"]'));
      for ( const d of fire ) { d.element.querySelector('button[data-action="cancel"]').click(); await until(() => !d.rendered, 3000); }
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      const ids = game.messages.contents.filter(m => m.timestamp >= args.since).map(m => m.id);
      if ( ids.length ) await ChatMessage.implementation.deleteDocuments(ids);
      if ( args.previous?.scene ) await game.scenes.get(args.previous.scene)?.view();
      if ( args.previous?.paused && !game.paused ) game.togglePause(true, { broadcast: true });
      await scene?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.has(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( setup?.missing ) { ctx.log(`${setup.missing} is missing: not applicable`); return; }
    if ( !ctx.expect(setup?.viewed, `scene ready (${JSON.stringify(setup)})`) ) return;

    // 1. Visible from the start (TRP-53), at the GM and at the player's.
    const made = await gm(`const b = hazard(); return { variant: b.system.variant, disarmable: b.system.disarmable,
      enabled: b.system.hidden.enabled, found: b.system.hidden.found, minSize: b.system.minSize, trigger: b.system.triggerRegion,
      source: b.system.source.uuid, memo: b.getFlag("darsh-loot", "beforeHazard") ?? null };`, setup);
    const born = setup.born;
    ctx.expect(born.regions === 1 && born.tiles === 0 && !born.origin && !born.image && born.same && born.shape === "500,500,300,300" && born.name === "Brown mould",
      `a hazard created: one region, its area, no image (${JSON.stringify(born)})`);
    ctx.expect(setup.publicSwitch === false, "the public API no longer turns a trap into a hazard (no api.setHazard)");
    ctx.expect(made?.variant === "hazard" && made.disarmable === false && made.enabled === false && made.found === true && made.minSize === "tiny"
      && made.trigger === null && made.source === null && made.memo === null,
    `born a hazard: visible, any size, no trigger, no origin, no former trap, not disarmable by default (${JSON.stringify(made)})`);
    const seen = await ctx.asPlayer(`const read = () => fromUuidSync(args.hazard, { strict: false });
      for ( let i = 0; (i < 50) && (read()?.system.variant !== "hazard"); i++ ) await new Promise(r => setTimeout(r, 100));   // the update may still be on its way
      const b = read();
      return b ? { enabled: b.system.hidden.enabled, found: b.system.hidden.found, variant: b.system.variant, hidden: b.parent.hidden } : "none";`, setup);
    if ( seen === undefined ) ctx.log("no player client: the player's view is not applicable");
    else ctx.expect(seen?.variant === "hazard" && seen.enabled === false && seen.hidden === false, `the player reads it visible (${JSON.stringify(seen)})`);

    // 2. Walking in: struck once, alone; not stopped; no pause, no combat (TRP-55, TRP-87).
    const entry = await gm(`
      const n = await walk(600, 600);
      const last = globalThis.dloDangerFired.at(-1) ?? null;
      return { n, last, x: walker().x, y: walker().y, paused: game.paused, combats: game.combats.filter(c => c.scene?.id === args.scene).length,
        cards: cards(), armed: hazard().system.armed, disarmed: hazard().system.disarmed };`, setup);
    ctx.expect(entry?.n === 1 && entry.last?.kind === "hazard" && entry.last.targets.join() === setup.walker,
      `entering: struck once, only the creature, kind "hazard" (${JSON.stringify(entry)})`);
    ctx.expect((Math.abs(entry?.x - 600) < 5) && (Math.abs(entry?.y - 600) < 5), "the creature is not stopped: it reaches where it was going");
    ctx.expect(entry?.paused === false && entry.combats === 0, "no pause, no combat");
    ctx.expect(entry?.cards >= 1, "a public card for everyone (feedback)");
    ctx.expect(entry?.armed === true && entry.disarmed === false, "nothing « fired » written: still active, never needs rearming");

    // 3. On inside: nothing more; out and back in: again.
    const inside = await gm(`return { on: await walk(700, 700), out: await walk(1100, 1100), back: await walk(600, 700) };`, setup);
    ctx.expect(inside?.on === 0, `walking on inside the same hazard: nothing more (${JSON.stringify(inside)})`);
    ctx.expect(inside?.out === 0 && inside.back === 1, "out and back in, out of combat: struck again");

    // 4. In combat: its turn starts inside → struck; out and in again in that turn → nothing; its next turn → struck.
    // (one short call per move: the connector waits 30 s at most per call)
    const started = await gm(`
      const before = fired();
      const combat = await Combat.implementation.create({ scene: scene.id, active: true });
      await combat.createEmbeddedDocuments("Combatant", [
        { tokenId: args.walker, sceneId: scene.id, actorId: walker().actorId, initiative: 20 },
        { tokenId: args.bystander, sceneId: scene.id, actorId: scene.tokens.get(args.bystander).actorId, initiative: 5 }]);
      await combat.startCombat();
      await until(() => fired() > before, 8000);
      await pause(1500);
      return { start: fired() - before, memory: foundry.utils.deepClone(hazard().system.hazardHits), combat: combat.id };`, setup);
    const again = await gm(`return { out: await walk(1100, 1100), back: await walk(600, 600) };`, setup);
    const turn = async () => gm(`
      const combat = game.combats.get(args.combat);
      const before = fired();
      await combat.nextTurn();
      await until(() => fired() > before, 6000);
      await pause(1500);
      return { n: fired() - before, turn: combat.turn, round: combat.round, paused: game.paused };`, { ...setup, combat: started?.combat });
    const other = await turn();
    const next = await turn();
    const fight = { ...started, ...again, bystander: other?.n, next: next?.n, round: next?.round, paused: next?.paused };
    ctx.expect(fight?.start === 1 && fight.memory?.turn === `${fight.combat}:1:0` && fight.memory.ids?.join() === setup.walker,
      `its turn starts inside: struck, remembered for this turn (${JSON.stringify(fight)})`);
    ctx.expect(fight?.back === 0, "out and back in during that same turn: nothing more (once per turn)");
    ctx.expect(fight?.bystander === 0, "another creature's turn outside the hazard: nothing");
    ctx.expect(fight?.next === 1 && fight.round === 2, "its next turn, still inside: struck again");
    ctx.expect(fight?.paused === false, "never a pause");

    // 4b. A jump over its turn (round 2 → round 3, bystander's turn): its turn start is `skipped`, nothing strikes.
    const jump = await gm(`
      const combat = game.combats.get(args.combat);
      const before = fired();
      await combat.update({ round: combat.round + 1, turn: 1 });
      await pause(2500);
      return { n: fired() - before, round: combat.round, turn: combat.turn, inside: walker().regions.size };`, { ...setup, combat: started?.combat });
    ctx.expect(jump?.n === 0 && jump.turn === 1, `a turn passed over (skipped) while inside: nothing (${JSON.stringify(jump)})`);

    // 4c. Two creatures entering together (one update): two strikes, one each, both remembered; together out and in again: nothing.
    // (one short call per move: the connector waits 30 s at most per call)
    const MOVE = `const move = async (a, b, n) => { const before = fired();
        await scene.updateEmbeddedDocuments("Token", [{ _id: args.walker, ...a }, { _id: args.bystander, ...b }]);
        if ( n ) await until(() => fired() >= before + n, 6000);
        await pause(2500); return fired() - before; };`;
    await gm(`await walk(1100, 1100); return true;`, setup);
    const both = await gm(MOVE + `
      const both = await move({ x: 600, y: 600 }, { x: 700, y: 700 }, 2);
      return { both, struck: globalThis.dloDangerFired.slice(-both).map(f => f.targets.join()),
        memory: foundry.utils.deepClone(hazard().system.hazardHits) };`, setup);
    const pairOut = await gm(MOVE + `return await move({ x: 1100, y: 1100 }, { x: 1500, y: 1500 });`, setup);
    const pairAgain = await gm(MOVE + `return await move({ x: 600, y: 600 }, { x: 700, y: 700 });`, setup);
    const together = { ...both, out: pairOut, again: pairAgain };
    const pair = [setup.walker, setup.bystander].sort().join();
    ctx.expect(together?.both === 2 && [...(together.struck ?? [])].sort().join() === pair,
      `two creatures entering together: two strikes, one each (${JSON.stringify(together)})`);
    ctx.expect([...(together?.memory?.ids ?? [])].sort().join() === pair, "both are remembered for this turn (no lost write)");
    ctx.expect(together?.again === 0, "out and back in together during that turn: nothing more");

    // 4d. A plain trap zone converted by the inner function, as an older version did, then a trap again: what it had before (hidden, Small).
    const back = await gm(`
      const { hazardSet } = game.modules.get("darsh-loot").api.mcp;
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test plain zone", shapes: [{ type: "rectangle", x: 1700, y: 100, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.trap", name: "Plain", system: { label: "Plain" } }] }]);
      const b = zone.behaviors.contents[0];
      const read = () => ({ variant: b.system.variant, enabled: b.system.hidden.enabled, found: b.system.hidden.found, minSize: b.system.minSize,
        memo: b.getFlag("darsh-loot", "beforeHazard") ?? null });
      const start = read();
      await hazardSet({ uuid: b.uuid });
      const switched = read();
      await hazardSet({ uuid: b.uuid, hazard: false });
      const trap = read();
      await zone.delete({ dloTrapDelete: true });
      return { start, switched, trap };`, setup);
    ctx.expect(back?.start?.variant === "trap" && back.start.enabled === true, "a new trap zone is a hidden trap (the default)");
    ctx.expect(back?.switched?.variant === "hazard" && back.switched.enabled === false && back.switched.found && !!back.switched.memo,
      `converted: visible, what it had kept (${JSON.stringify(back?.switched)})`);
    ctx.expect(back?.trap?.variant === "trap" && back.trap.enabled === true && back.trap.found === false && back.trap.minSize === "sm"
      && back.trap.memo === null, `made a trap again: hidden and Small as before, the memo forgotten (${JSON.stringify(back)})`);

    // 4e. A zone whose trigger is elsewhere: made a hazard, the old trigger does nothing; a trap again, it works again (one area:
    // the owner's decision, 2026-12-21 — core/hazards.mjs HAZARD_ONE_AREA).
    // (one short call per action, each logged: the connector waits 30 s at most per call)
    const step = async (label, code, extra={}) => { const t0 = Date.now(); const r = await gm(code, { ...setup, ...extra });
      ctx.log(`4e ${label}: ${Date.now() - t0} ms ${JSON.stringify(r)}`); return r; };
    const FAR = `const b = () => scene.regions.get(args.area).behaviors.contents[0]; const { hazardSet } = game.modules.get("darsh-loot").api.mcp;`;
    await step("combat ended", `for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete(); return true;`);
    await step("walker away", `return await walk(1700, 1700);`);
    const far = await step("zone made", `
      const [slab] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test far trigger",
        shapes: [{ type: "rectangle", x: 1200, y: 200, width: 200, height: 200 }] }]);
      const [area] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test far area",
        shapes: [{ type: "rectangle", x: 200, y: 1200, width: 200, height: 200 }] }]);
      await area.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Far trap",
        system: { label: "Far trap", triggerRegion: slab.uuid } }]);
      await pause(1500);
      return { slab: slab.uuid, area: area.id };`);
    const asHazard = await step("made a hazard", FAR + `await hazardSet({ uuid: b().uuid }); await pause(1500);
      return { trigger: b().system.triggerRegion, memo: b().getFlag("darsh-loot", "beforeHazard")?.triggerRegion ?? null };`, far);
    const onOld = await step("on the old trigger", `const n = await walk(1250, 250); await walk(1700, 250); return n;`);
    const asTrap = await step("a trap again", FAR + `await hazardSet({ uuid: b().uuid, hazard: false }); await pause(1500);
      return b().system.triggerRegion;`, far);
    // A trap (no actor here) shows it went off by its own state: no longer armed, found (runtime/traps.mjs fireTrap).
    const onTrigger = await step("on the trigger", FAR + `const before = fired(); await walk(1250, 250);
      const went = { armed: b().system.armed, found: b().system.hidden.found };
      const last = globalThis.dloDangerFired.slice(before).map(f => f.kind);
      return { went, last, combats: game.combats.filter(c => c.scene?.id === args.scene).length, paused: game.paused };`, far);
    ctx.expect(onTrigger?.combats === 0 && onTrigger.paused === false, `a trap out of combat: no combat, no pause (TRP-151; ${JSON.stringify(onTrigger)})`);
    await step("walker away again", `return await walk(1700, 1700);`);
    const distant = { slab: far?.slab, asHazard, onOld, asTrap, went: onTrigger?.went, last: onTrigger?.last ?? [] };
    ctx.expect(distant?.asHazard?.trigger === null && distant.asHazard.memo === distant.slab && distant.onOld === 0,
      `made a hazard: the distant trigger is cleared (kept in the memo) and stepping on it does nothing (${JSON.stringify(distant)})`);
    ctx.expect(distant?.asTrap === distant?.slab && (distant.went?.armed === false) && (distant.went.found === true)
      && !distant.last.includes("hazard"),
      "a trap again: its trigger is given back and sets the trap off");

    // 5. Disarm: refused while the box is unticked; accepted once ticked (TRP-56).
    const pc = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !actor ) return { missing: true };
      const proto = await actor.getTokenDocument({ x: 400, y: 500 });
      const [t] = await scene.createEmbeddedDocuments("Token", [proto.toObject()]);
      return { pc: t.uuid };`, setup);
    if ( pc?.missing ) { ctx.log("no character owned by « claude player »: step 5 not applicable"); return; }
    const forge = () => ctx.asPlayer(`
      try { const r = await game.users.activeGM.query("darsh-loot.disarm", { behavior: args.hazard, looter: args.pc, total: 40 }, { timeout: 15000 });
        return "accepted " + JSON.stringify(r); }
      catch(err) { return "refused: " + err.message; }`, { hazard: setup.hazard, pc: pc.pc });
    const refused = await forge();
    if ( refused === undefined ) { ctx.log("no player client: step 5 not applicable"); return; }
    ctx.expect(String(refused).startsWith("refused") && !/DLO\./.test(String(refused)), `box unticked: the disarm is refused (${refused})`);
    await gm(`await hazard().update({ "system.disarmable": true }); return true;`, setup);
    const known = await gm(`return game.messages.contents.map(m => m.id);`, setup);
    const accepted = await forge();
    const after = await gm(`await new Promise(r => setTimeout(r, 500)); const card = game.i18n.format("DLO.TrapZone.DisarmCard", { name: fromUuidSync(args.pc).name, trap: hazard().system.displayName });
      return { disarmed: hazard().system.disarmed, named: game.messages.contents.some(m => !args.known.includes(m.id) && m.content.includes(foundry.utils.escapeHTML(card))) };`, { ...setup, pc: pc.pc, known });
    ctx.expect(after?.named, `the disarm card names the hazard, seen by all (${JSON.stringify(after)})`);
    ctx.expect(String(accepted).startsWith("accepted") && after?.disarmed === true, `box ticked: the disarm goes through (${accepted}, ${JSON.stringify(after)})`);
  }
};
