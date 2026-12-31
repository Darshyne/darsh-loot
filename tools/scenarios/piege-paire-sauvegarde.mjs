/**
 * TRP-199: one arrival sets off two traps that each ask for a saving throw (the square lies in a second armed trap). A save takes longer
 * than a plain hit: the Hit Points lost must still be the sum, 5 for the first trap and 3 for the second.
 * A GM's creature, whose saves roll by themselves, six times. A player answering the roll windows is not played here.
 *
 * FAILS on this branch (2026-12-31, six out of six: 3 lost): the Core writes the damage after `activity.use()` has resolved, so both are
 * computed from the same Hit Points. Waits for the Core's `fix/damage-applications-serialised`. Holds on 0.29.1, where 400 ms parted the traps.
 * Each play logs when each trap went off and each write of the Hit Points (`t`, ms after the first trap).
 * Restored: the viewed scene, the pause; the test documents are deleted.
 */
const SUM = 8;
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(30); } return null; };
  const scene = game.scenes.get(args.scene);
`;
const gas = (letter, damage) => ({ name: `Gas ${letter}`, type: "feat", system: { activities: { [`dasGas${letter}000000000`]: { _id: `dasGas${letter}000000000`, type: "save",
  save: { ability: ["con"], dc: { calculation: "", formula: "40" } }, damage: { onSave: "none", parts: [{ custom: { enabled: true, formula: String(damage) }, types: ["poison"] }] } } } } });

export default {
  name: "loot — TRP-199: two traps with a saving throw set off by one arrival, the damage of both counts",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const s = {}, show = value => JSON.stringify(value);
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const made = await Scene.create({ name: "DAS Loot — two saves (test)", width: 2000, height: 800, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      const system = { attributes: { hp: { value: 500, max: 500 }, movement: { walk: 120 } } };
      const pc = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system });
      const npc = await Actor.create({ name: "DAS second walker", type: "npc", flags: TEST, system });
      const first = await Actor.create({ name: "DAS gas A", type: "npc", flags: TEST, items: [args.A] }), next = await Actor.create({ name: "DAS gas B", type: "npc", flags: TEST, items: [args.B] });
      const tokens = await made.createEmbeddedDocuments("Token", [{ name: pc.name, actorId: pc.id, actorLink: true, disposition: 1, x: 700, y: 600 }, { name: npc.name, actorId: npc.id, x: 600, y: 600 }]);
      const zone = (name, actor, x) => ({ name, flags: TEST, shapes: [{ type: "rectangle", x, y: 200, width: 1400 - x, height: 200 }],
        behaviors: [{ type: "darsh-loot.trap", name, system: { actor: actor.uuid, rearm: "gm", hidden: { enabled: true, dc: 30, passive: 0 } } }] });
      const regions = await made.createEmbeddedDocuments("Region", [zone("DAS gas A", first, 1200), zone("DAS gas B", next, 1230)]);
      return { previous, paused, scene: made.id, pc: tokens.find(t => t.actorId === pc.id).id, npc: tokens.find(t => t.actorId === npc.id).id, traps: regions.map(r => r.behaviors.contents[0].uuid) };`, { A: gas("A", 5), B: gas("B", 3) }));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      globalThis.dasPair?.off();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments(game.actors.filter(a => a.getFlag("darsh-loot", "test")).map(a => a.id));
      if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
      return true;`));
    const VIEW = `for ( const end = Date.now() + 20000; !game.scenes.has(args.scene) && (Date.now() < end); ) await wait(100);
      await game.scenes.get(args.scene).view();
      return !!(await until(() => (canvas.scene?.id === args.scene) && canvas.ready && canvas.tokens.get(args.pc), 15000));`;
    if ( !ctx.expect((await gm(VIEW)) && (await player(VIEW)), "both clients show the scene") ) return;

    /** The creature four squares before the traps, unhurt, both armed; what happens is noted on the GM's client. */
    const reset = id => gm(`
      const { resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      globalThis.dasPair?.off();
      const token = scene.tokens.get(args.id);
      await token.update({ x: 800, y: 200 }, { animate: false, teleport: true });
      await token.actor.update({ "system.attributes.hp.value": 500 });
      for ( const uuid of args.traps ) await resetTrap(fromUuidSync(uuid));
      const list = [], note = (k, v) => list.push({ k, v, at: Date.now() });
      const a = Hooks.on("darsh-loot.trapFired", d => note("fired", d.region?.name ?? null));
      const b = Hooks.on("updateActor", (actor, c) => { const hp = foundry.utils.getProperty(c, "system.attributes.hp.value"); if ( (actor === token.actor) && (hp !== undefined) ) note("hp", hp); });
      globalThis.dasPair = { list, off: () => { Hooks.off("darsh-loot.trapFired", a); Hooks.off("updateActor", b); delete globalThis.dasPair; } };
      await wait(400); return true;`, { id });
    const outcome = id => gm(`
      const actor = scene.tokens.get(args.id).actor, lost = () => 500 - actor.system.attributes.hp.value;
      await until(() => (globalThis.dasPair.list.filter(e => e.k === "hp").length >= 2), 12000); await wait(1000);
      const t0 = globalThis.dasPair.list[0]?.at ?? 0;
      return { lost: lost(), list: globalThis.dasPair.list.map(e => ({ k: e.k, v: e.v, t: e.at - t0 })) };`, { id });
    const GO = `scene.tokens.get(args.id).move([{ x: 1300, y: 200, elevation: 0, action: "walk", snapped: true, explicit: true, checkpoint: true }], { method: "dragging" }).catch(err => console.warn(err.message)); return true;`;
    const judge = (what, r) => {
      ctx.log(`${what}: ${show(r)}`);
      const fired = r.list.filter(e => e.k === "fired").map(e => e.v);
      ctx.expect((fired.length === 2) && (new Set(fired).size === 2), `${what}: both traps go off, once each (${fired.join(", ")})`);
      ctx.expect(r.lost === SUM, `${what}: the damage of both counts (${r.lost} lost, ${SUM} expected)`);
    };

    for ( let i = 1; i <= 6; i++ ) {
      await reset(s.npc); await gm(GO, { id: s.npc });
      judge(`a GM's creature, ${i}`, await outcome(s.npc));
    }
  }
};
