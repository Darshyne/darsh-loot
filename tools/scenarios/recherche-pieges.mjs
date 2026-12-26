/**
 * TRP-14, OBJ-26, OBJ-27, OBJ-30, OBJ-51: finding traps, played by the real player client, for each kind of trap: a zone as
 * created (its origin found with its trigger, TRP-136), a zone whose origin is found on its own, a chest, a door, a trap token. On a temporary scene, two characters of « claude player » (one whose Perception
 * always beats DC 20, one whose never does):
 *  1. active search, 10 ft away: the weak one misses (the try is noted, a second search finds nothing more), the sharp one finds it;
 *  2. passive Perception: not from afar, not by the weak one, found by the sharp one on arrival, said once, to the player and the GMs;
 *  3. in combat, on the character's turn: found by the search, which costs the action; found by passive Perception;
 *  4. out of play: neither the search nor passive Perception finds it, no try is noted;
 *  5. the roll comes after the whole duration (bar full → roll → result), even when damage is taken; moving away, even to come straight
 *     back, stops the bar and there is no roll at all: no try noted, no delay before the next search.
 *  6. the Core's own Search action (« Chercher »): with « One Search » off it finds no trap of any kind, while Loot's search
 *     finds it on the same spot; with it on (the default), the Core's Search finds them.
 * Everything is found by id. Restored: the settings, the viewed scene; the test scene, combat, actors and store are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { trapHandle, handleKnown, trapMasked } = await import(S + "adapter/trapped.mjs");
  const scene = game.scenes.get(args.scene);
  const h = () => trapHandle(fromUuidSync(args.doc));
  const state = () => ({ trigger: h().hidden.found, source: h().source.doc ? h().source.hidden.found : null, like: h().source.like,
    tried: ["tried", "trapTried", "sourceTried"].flatMap(k => h().doc.getFlag("darsh-loot", k) ?? []) });`;

const DC = 20;
const KINDS = { zone: 800, chest: 2200, door: 3600, token: 5000, apart: 6400 };   // the x of each trap's square, 70 ft apart
const Y = 800, PARK = 1700;

export default {
  name: "loot — searching for traps and passive Perception, every kind of trap, played by a player",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });

    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      if ( !user ) return { missing: true };
      const KEYS = ["searchDuration", "searchCooldown", "searchMerge", "searchRadius", "advancedTraps"];
      const settings = Object.fromEntries(KEYS.map(k => [k, game.settings.get("darsh-loot", k)]));
      const set = (k, v) => game.settings.set("darsh-loot", k, v);
      await set("searchDuration", 0); await set("searchCooldown", 0); await set("searchMerge", false); await set("searchRadius", 15);
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — searching for traps (test)", width: 7400, height: 2000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const hero = (name, bonus) => Actor.create({ name, type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { hp: { value: 20, max: 20 } }, skills: { prc: { bonuses: { check: bonus, passive: bonus } } } } });
      const sharp = await hero("DAS sharp eye", "+30"), weak = await hero("DAS weak eye", "-30");
      const [t1, t2] = await scene.createEmbeddedDocuments("Token", [sharp, weak].map((a, i) => ({ name: a.name, actorId: a.id, actorLink: true, x: 100 + (i * 200), y: args.PARK })));
      const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [args.KINDS.door, args.Y, args.KINDS.door, args.Y + 100], door: 1 }]);
      const [chest] = await scene.createEmbeddedDocuments("Region", [{ name: "Test chest", shapes: [{ type: "rectangle", x: args.KINDS.chest, y: args.Y, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Chest" }] }]);
      const api = game.modules.get("darsh-loot").api;
      const zone = await api.createTrap({ scene, point: { x: args.KINDS.zone + 50, y: args.Y + 50 }, area: "one" });
      const apart = await api.createTrap({ scene, point: { x: args.KINDS.apart + 50, y: args.Y + 50 }, area: "one", system: { source: { likeTrigger: false } } });
      const box = chest.behaviors.find(b => b.type === "darsh-loot.container");
      await api.createTrap({ carrier: box }); await api.createTrap({ carrier: wall });
      const trapActor = await Actor.create({ name: "DAS test trap", type: "npc", flags: TEST, prototypeToken: { flags: { "darsh-loot": { trap: { enabled: true } } } } });
      const [trapToken] = await scene.createEmbeddedDocuments("Token", [{ ...(await trapActor.getTokenDocument({ x: args.KINDS.token, y: args.Y })).toObject(), actorId: trapActor.id }]);
      await new Promise(r => setTimeout(r, 1500));
      return { settings, previous, scene: scene.id, user: user.id, sharp: t1.id, weak: t2.id, actors: [sharp.id, weak.id, trapActor.id],
        docs: { zone: zone?.behavior?.uuid ?? null, chest: box.uuid, door: wall.uuid, token: trapToken.uuid, apart: apart?.behavior?.uuid ?? null } };`, { KINDS, Y, PARK }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.scene && Object.values(s.docs).every(Boolean), `the test scene and its five traps are ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("darsh-loot", k, v);
      for ( const c of game.combats.filter(c => c.combatants.some(x => x.sceneId === args.scene)) ) await c.delete();
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, ...args.actors.filter(id => game.actors.has(id))]);
      return true;`));
    const there = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, name: game.user.name, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;

    /** GM: the trap hidden again, clean (nobody tried), both characters back at their place, away from every trap. */
    const reset = doc => gm(`
      const HID = { enabled: true, found: false, skill: "prc", dc: ${DC}, passive: 10, radius: 0 };
      const fields = prefix => Object.fromEntries(Object.entries(HID).map(([k, v]) => [prefix + k, v]));
      await h().update({ ...fields("hidden."), ...fields("source.hidden."), armed: true, disarmed: false });
      if ( h().kind === "container" ) await h().update({ masked: false });
      else if ( trapMasked(h()) ) await (await import(S + "runtime/trap-mask.mjs")).maskTrapGroup(h(), false);
      for ( const k of ["tried", "trapTried", "sourceTried"] ) if ( h().doc.getFlag("darsh-loot", k) ) await h().doc.unsetFlag("darsh-loot", k);
      await scene.updateEmbeddedDocuments("Token", [{ _id: args.sharp, x: 100, y: ${PARK} }, { _id: args.weak, x: 300, y: ${PARK} }], { animate: false });
      await wait(300);
      return state();`, { doc });
    const place = (id, x, y=Y) => gm(`await scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false }); await wait(300); return true;`, { id, x, y });
    /** The player searches with this character. */
    const search = (doc, id) => player(`
      const r = await game.modules.get("darsh-loot").api.search(scene.tokens.get(args.id)).catch(err => ({ error: err.message }));
      await wait(500);
      return { result: r ?? null, ...state(), known: handleKnown(h()) };`, { doc, id });
    /** The player moves this character; what was written in chat since. */
    const walk = async (doc, id, x, y=Y, byGm=false) => {
      const known = await gm(`return game.messages.contents.map(m => m.id);`, { doc });
      // In combat the Core judges a player's raw move against the turn's budget: the GM places the token there, what is checked is the finding.
      await (byGm ? gm : player)(`await scene.tokens.get(args.id).update({ x: args.x, y: args.y }); await wait(1800); return true;`, { doc, id, x, y });
      return gm(`
        const fresh = game.messages.contents.filter(m => !args.known.includes(m.id));
        const readers = game.users.filter(u => u.isGM || (u.id === args.user)).map(u => u.id).sort().join();
        const whispers = fresh.filter(m => m.whisper.length && !m.rolls.length);
        const t = scene.tokens.get(args.id);
        return { ...state(), at: [t._source.x, t._source.y], whispers: whispers.length, right: whispers.every(m => [...m.whisper].sort().join() === readers),
          cards: fresh.filter(m => !m.whisper.length && m.getFlag("darsh-loot", "feedback")).length };`, { doc, id, known });
    };
    const both = r => !!r && (r.trigger === true) && (r.source !== false);
    const none = r => !!r && (r.trigger === false) && (r.source !== true);

    for ( const [kind, x] of Object.entries(KINDS) ) {
      const doc = s.docs[kind];
      const start = await reset(doc);
      ctx.expect(none(start) && !start.tried.length, `${kind}: hidden, not searched yet (${JSON.stringify(start)})`);
      const parts = (start?.source === null || start?.like) ? 1 : 2;   // TRP-136: one thing to find, both known with it
      if ( ["zone", "apart"].includes(kind) ) ctx.expect(start?.like === (kind === "zone"), `${kind}: its origin is found ${kind === "zone" ? "with the trigger" : "on its own"}`);

      // 1. Active search, 10 ft away.
      await place(s.weak, x - 300); await reset(doc); await place(s.weak, x - 300, Y + 0);
      const miss = await search(doc, s.weak);
      ctx.expect(none(miss) && !miss.known && miss.result?.found === 0 && miss.tried.length === parts, `${kind}, search below the DC: not found, the try is noted (${JSON.stringify(miss)})`);
      await gm(`await game.actors.get(args.actors[1]).update({ "system.skills.prc.bonuses.check": "+30" }); return true;`, { doc });
      const again = await search(doc, s.weak);
      await gm(`await game.actors.get(args.actors[1]).update({ "system.skills.prc.bonuses.check": "-30" }); return true;`, { doc });
      ctx.expect(none(again) && again.tried.length === parts, `${kind}: one try per character, a better second roll finds nothing (${JSON.stringify(again)})`);
      await gm(`await h().update({ "hidden.passive": 0, "source.hidden.passive": 0 }); return true;`, { doc });
      await place(s.sharp, x - 300, Y);
      const hit = await search(doc, s.sharp);
      ctx.expect(both(hit) && hit.known && hit.result?.found === parts, `${kind}, search beating the DC: found, known on the player's client (${JSON.stringify(hit)})`);

      // 2. Passive Perception.
      await reset(doc);
      const far = await walk(doc, s.sharp, x - 500);
      ctx.expect(none(far) && !far.whispers, `${kind}, passive 40+ from 20 ft: not found (passive distance 10 ft) (${JSON.stringify(far)})`);
      const dull = await walk(doc, s.weak, x - 200);
      ctx.expect(none(dull) && !dull.whispers && !dull.tried.length, `${kind}, passive below the DC, 5 ft away: not found, no try noted (${JSON.stringify(dull)})`);
      await place(s.weak, 300, PARK);
      const near = await walk(doc, s.sharp, x - 200);
      ctx.expect(both(near) && near.whispers === parts && near.right && near.cards === 1, `${kind}, passive reaching the DC on arrival: found, said to the player and the GMs, one card for the table (${JSON.stringify(near)})`);
      await walk(doc, s.sharp, x - 500);
      const back = await walk(doc, s.sharp, x - 200);
      ctx.expect(!back?.whispers && !back?.cards, `${kind}: coming back says nothing more (${JSON.stringify(back)})`);

      // 3. In combat, on the character's turn.
      await reset(doc);
      await place(s.sharp, x - 400, Y);
      const fight = await gm(`
        const combat = await Combat.implementation.create({ scene: scene.id });
        await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.sharp, sceneId: scene.id, initiative: 20 }]);
        await combat.activate(); await combat.startCombat(); await wait(500);
        return { started: game.combat?.id === combat.id && combat.started, mine: combat.combatant?.tokenId === args.sharp };`, { doc });
      const passiveFight = await walk(doc, s.sharp, x - 200, Y, true);
      ctx.expect(fight?.started && fight.mine && both(passiveFight) && passiveFight.whispers === parts, `${kind}, in combat: found by passive Perception (${JSON.stringify([fight, passiveFight])})`);
      await gm(`await h().update({ "hidden.found": false, "source.hidden.found": false, "hidden.passive": 0, "source.hidden.passive": 0 }); await wait(300); return true;`, { doc });
      const fought = await search(doc, s.sharp);
      const spent = await gm(`return game.modules.get("dnd5e-combat").api.budget.issues(scene.tokens.get(args.sharp).actor, "action");`, { doc });
      ctx.expect(both(fought) && spent?.length > 0, `${kind}, in combat: found by the search, which costs the action (${JSON.stringify([fought, spent])})`);
      await gm(`for ( const c of game.combats.filter(c => c.combatants.some(x => x.sceneId === args.scene)) ) await c.delete(); return true;`, { doc });

      // 4. Out of play.
      await reset(doc);
      await gm(`
        if ( h().kind === "container" ) await h().update({ masked: true });
        else await (await import(S + "runtime/trap-mask.mjs")).maskTrapGroup(h(), true);
        await wait(500); return true;`, { doc });
      const maskedWalk = await walk(doc, s.sharp, x - 200);
      const maskedSearch = await search(doc, s.sharp);
      ctx.expect(none(maskedWalk) && !maskedWalk.whispers, `${kind}, out of play: not found by passive Perception (${JSON.stringify(maskedWalk)})`);
      ctx.expect(none(maskedSearch) && maskedSearch.result?.found === 0 && !maskedSearch.tried.length, `${kind}, out of play: not found by a search, no try noted (${JSON.stringify(maskedSearch)})`);
      await reset(doc);
    }

    // 5. The roll, once the duration is over.
    const doc = s.docs.chest;
    await gm(`await game.settings.set("darsh-loot", "searchDuration", 4); await game.settings.set("darsh-loot", "searchCooldown", 10);
      await h().update({ "hidden.passive": 0 });
      const log = globalThis.dloSearchLog = { events: [], hooks: [] };
      const note = (what, data={}) => log.events.push({ what, at: Date.now(), ...data });
      const query = CONFIG.queries["dnd5e-combat.timer"];
      log.query = query;
      CONFIG.queries["dnd5e-combat.timer"] = (payload, ...rest) => { note(payload.action === "stop" ? "bar stopped" : "bar", { full: payload.startedAt + payload.seconds * 1000 }); return query(payload, ...rest); };
      log.hooks.push(["createChatMessage", Hooks.on("createChatMessage", m => note((m.rolls.length || m.getFlag("darsh-loot", "searchRoll")) ? "roll" : (m.getFlag("darsh-loot", "feedback") ? "result" : "message")))]);
      return true;`, { doc });
    ctx.restore(() => gm(`const log = globalThis.dloSearchLog; if ( !log ) return true;
      CONFIG.queries["dnd5e-combat.timer"] = log.query; for ( const [name, id] of log.hooks ) Hooks.off(name, id); delete globalThis.dloSearchLog; return true;`));
    const events = clear => gm(`const e = [...globalThis.dloSearchLog.events]; if ( args.clear ) globalThis.dloSearchLog.events.length = 0;
      return { events: e, last: scene.tokens.get(args.sharp).actor.getFlag("darsh-loot", "lastSearch") ?? null, ...state() };`, { doc, clear });
    await gm(`await scene.tokens.get(args.sharp).actor.unsetFlag("darsh-loot", "lastSearch"); return true;`, { doc });
    const origin = KINDS.chest - 300;
    await place(s.sharp, origin); await events(true);

    const cut = await player(`
      const t = scene.tokens.get(args.sharp);
      const running = game.modules.get("darsh-loot").api.search(t);
      await wait(1500);
      await t.update({ x: args.origin - 100 }, { animate: false }); await wait(400); await t.update({ x: args.origin }, { animate: false });
      const r = await running; await wait(4000);
      return { result: r ?? null };`, { doc, origin });
    const stopped = await events(true);
    const names = stopped?.events.map(e => e.what) ?? [];
    ctx.expect(cut?.result === null && names.includes("bar stopped") && !names.includes("roll") && !names.includes("result") && none(stopped) && !stopped.tried.length && !stopped.last,
      `moved away and straight back during the search: bar stopped, no roll, no try, no delay (${JSON.stringify([cut, stopped])})`);

    const full = await player(`
      const t = scene.tokens.get(args.sharp);
      const running = game.modules.get("darsh-loot").api.search(t);
      await wait(1500);
      await t.actor.update({ "system.attributes.hp.value": 12 });
      return { result: (await running) ?? null };`, { doc });
    const order = await events(true);
    const at = what => order?.events.find(e => e.what === what);
    ctx.expect(!!at("bar") && !!at("roll") && !!at("result") && (at("roll").at >= at("bar").full) && (at("result").at >= at("roll").at),
      `bar full → roll → result (${JSON.stringify(order?.events.map(e => [e.what, e.at - (order.events[0]?.at ?? 0), e.full ? e.full - order.events[0].at : null]))})`);
    ctx.expect(full?.result?.found === 1 && both(order), `damage taken during the search does not stop it: found (${JSON.stringify(full)})`);

    // 6. The Core's Search action, as the player uses it from its bar.
    await gm(`await game.settings.set("darsh-loot", "searchDuration", 0); await game.settings.set("darsh-loot", "searchCooldown", 0); return true;`, { doc });
    const coreSearch = uuid => player(`
      const item = scene.tokens.get(args.sharp).actor.items.find(i => i.flags?.["dnd5e-combat"]?.basicAction === "search");
      if ( !item ) return { missing: true };
      await item.use({}, { configure: false });
      await wait(3500);
      return { ...state(), known: handleKnown(h()) };`, { doc: uuid });
    for ( const [kind, x] of Object.entries(KINDS) ) {
      const uuid = s.docs[kind], out = {};
      for ( const merged of [false, true] ) {
        await reset(uuid);
        await gm(`await game.settings.set("darsh-loot", "searchMerge", args.merged); await h().update({ "hidden.passive": 0, "source.hidden.passive": 0 }); return true;`, { doc: uuid, merged });
        await place(s.sharp, x - 300, Y);
        out[merged ? "on" : "off"] = await coreSearch(uuid);
        if ( !merged ) out.loot = await search(uuid, s.sharp);
      }
      ctx.expect(none(out.off) && !out.off.known && both(out.loot), `${kind}, « One Search » off: the Core's Search finds nothing, Loot's search finds it (${JSON.stringify([out.off, out.loot])})`);
      ctx.expect(both(out.on) && out.on.known, `${kind}, « One Search » on: the Core's Search finds it (${JSON.stringify(out.on)})`);
    }
  }
};
