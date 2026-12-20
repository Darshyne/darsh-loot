/**
 * TRP-59 — a combat started by a trap ends by itself once the trap has acted, when no enemy of the characters is in it.
 * NOT PLAYED yet (written 2026-12-20, no bench was run). On a dedicated empty scene, through the module's own function
 * `endTrapCombatIfDone` (runtime/trap-combat.mjs):
 *  1. a combat carrying the trap flag with only a player character in it is ended;
 *  2. the same combat without the flag (a combat that was already running) is left alone;
 *  3. flagged, with a living hostile creature in it: left alone.
 * Test scene, actors and combats are deleted afterwards.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/piege-combat-fin.mjs"`
 */
const LOOT = "darsh-loot";

export default {
  name: "loot — trap combat ends by itself (TRP-59)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;
    const out = await gm(`
      const { endTrapCombatIfDone } = await import("/modules/${LOOT}/scripts/runtime/trap-combat.mjs");
      const scene = await Scene.create({ name: "DAS Loot — trap combat (test)", width: 1000, height: 1000, padding: 0 });
      const owner = game.users.find(u => !u.isGM);
      const pc = await Actor.create({ name: "TRP59 hero", type: "character", ownership: { default: 0, ...(owner ? { [owner.id]: 3 } : {}) } });
      const orc = await Actor.create({ name: "TRP59 orc", type: "npc" });
      const tok = async (actor, x, disposition) => (await scene.createEmbeddedDocuments("Token",
        [{ name: actor.name, actorId: actor.id, x, y: 100, disposition }]))[0];
      const tPc = await tok(pc, 100, 1);
      const tOrc = await tok(orc, 300, -1);
      const make = async (flag, withOrc) => {
        const c = await Combat.create({ scene: scene.id });
        const list = [{ tokenId: tPc.id, sceneId: scene.id, actorId: pc.id }];
        if ( withOrc ) list.push({ tokenId: tOrc.id, sceneId: scene.id, actorId: orc.id });
        await c.createEmbeddedDocuments("Combatant", list);
        if ( flag ) await c.setFlag("${LOOT}", "trapCombat", true);
        return c;
      };
      const result = {};
      const a = await make(true, false);  result.endedAlone = await endTrapCombatIfDone(a); result.aGone = !game.combats.get(a.id);
      const b = await make(false, false); result.endedUnflagged = await endTrapCombatIfDone(b); result.bStays = !!game.combats.get(b.id);
      const c = await make(true, true);   result.endedWithEnemy = await endTrapCombatIfDone(c); result.cStays = !!game.combats.get(c.id);
      for ( const x of [b, c] ) await x.delete();
      await scene.delete(); await pc.delete(); await orc.delete();
      return result;`);
    ctx.expect(out?.endedAlone === true && out.aGone, "a trap combat with only characters ends");
    ctx.expect(out?.endedUnflagged === false && out.bStays, "a combat the trap did not start is left alone");
    ctx.expect(out?.endedWithEnemy === false && out.cStays, "a trap combat with a living hostile creature is left alone");
  }
};
