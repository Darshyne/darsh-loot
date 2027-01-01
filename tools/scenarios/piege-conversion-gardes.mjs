/**
 * Lot 5d (review of 2026-12-21), in a real Foundry: what must not go wrong with a zone trap that replaced a trap token in 0.28.0, and its way back.
 * The module no longer makes such a trap (TRP-154): tools/old-conversion-page.mjs does.
 * 1. The scene's own writes vetoed by another module (the copy, then its last mark): the token stays, nothing left over.
 * 2. A region attached to the token: refused by its name, nothing written; once the GM has detached it (it wakes, as the text says), done.
 * 3. An effect area hidden by the GM and « always visible » otherwise: its copy is not drawn for the players.
 * 4. Two replacements of the same token at once, and one while another GM's is under way: one trap.
 * 5. « Back » refused, with the reason and nothing written, once the token's level, then its actor, is deleted.
 * 6. In a combat: the token's initiative turn goes to its zone trap.
 * 7. A converted trap switched off in Foundry's own window: its square still offers the copy; its region deleted, the GM is told.
 * 8. A trigger another trap uses: refused, named. Alone on it, a token out of play gives a zone trap out of play by its own mark, which
 *    another trap put back in play through the same trigger leaves there; and « Back » is refused while that other trap uses it.
 * 9. A trigger and an image given to the zone trap since: after « Back », what it hid stays hidden, what it switched off stays off.
 * 10. « Forget » on a replacement cut short by a GM who left: its zone trap is switched on first; on a way back cut short from a trap already
 *    deleted, the token is put back first.
 *
 * Run on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this path>"`.
 */
import { OLD_CONVERSION } from "../old-conversion-page.mjs";

const TOOLS = `${OLD_CONVERSION}
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const { trapHandle, allTraps, trapMasked, autoRegionOf } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
  const { trapBackups, convertedTrap, markTrapBackup } = await import("/modules/darsh-loot/scripts/adapter/trap-backup.mjs");
  const { gmTrapEntries } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
  const { putTokenBack, repairConversions } = await import("/modules/darsh-loot/scripts/runtime/trap-convert-back.mjs");
  const L = key => game.i18n.localize("DLO." + key);
  const scene = game.scenes.get(args.scene);
  const token = key => scene.tokens.get(args[key]);
  // Not the « New modules detected » a third-party module of the bench opens at each load: it would be answered in place of ours.
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.api.DialogV2 && a.rendered && !/New modules detected/.test(a.title));
  /** The newest window: its text, then a click. */
  const answer = async action => {
    const d = await until(() => dialogs().at(-1), 6000);
    if ( !d ) return null;
    const text = d.element.querySelector(".dialog-content, .window-content")?.textContent ?? "";
    d.element.querySelector('button[data-action="' + action + '"]')?.click();
    await until(() => !d.rendered, 4000);
    return text;
  };
  const entry = (entries, key, data) => entries.find(e => e.label === (data ? game.i18n.format("DLO." + key, data) : L(key)));
  const canon = v => JSON.stringify(v, (k, x) => ((x && (typeof x === "object") && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  /** Every region, tile and token of the scene but the walkers, without the core's own statistics. */
  const state = () => canon(["regions", "tiles", "tokens"].map(k => scene[k].contents.filter(d => !d.name?.startsWith("DAS test walker")).map(d => {
    const o = d.toObject(); delete o._stats; delete o._movementHistory; delete o._regions; delete o.delta?._stats;
    // The relays (« DAS · Trap trigger ») are the module's own, made again under a new id, so in another order, whenever the trap changes.
    for ( const b of o.behaviors ?? [] ) { delete b._stats; if ( b.type === "darsh-loot.trapTrigger" ) delete b._id; }
    o.behaviors?.sort((a, b) => canon(a).localeCompare(canon(b)));
    return o; }).sort((a, b) => a._id.localeCompare(b._id))));
  /** The first place two such states differ, for the log. */
  const differ = (a, b) => { if ( a === b ) return null; let i = 0; while ( a[i] === b[i] ) i++; return [a.slice(Math.max(0, i - 120), i + 80), b.slice(Math.max(0, i - 120), i + 80)]; };
  const live = key => allTraps(scene).filter(h => (h.uuid === args.uuids[key]) || (h.doc.name === args.names[key] && h.kind === "zone")).map(h => h.kind);
  const lever = () => scene.regions.get(args.lever).behaviors.contents[0]._source.system.actions[0].target;`;

const MORE = `
  const { writeTrapBackup, removeTrapBackup } = await import("/modules/darsh-loot/scripts/adapter/trap-backup.mjs");
  const { askBack, askForget } = await import("/modules/darsh-loot/scripts/runtime/trap-convert-back.mjs");
  const { maskTrapGroup } = await import("/modules/darsh-loot/scripts/runtime/trap-mask.mjs");
  const { orphanEntries } = await import("/modules/darsh-loot/scripts/runtime/trap-copies.mjs");
  const tried = async run => { try { await run(); return null; } catch(err) { return err.message; } };
  const messages = key => game.messages.contents.filter(m => m.getFlag("darsh-loot", key));`;

export default {
  name: "loot — lot 5d: a trap token replaced in 0.28.0, what must not go wrong",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code: TOOLS + MORE + code, args: args ?? { scene: null }, waitMs: 30000 });
      if ( !r?.settled ) ctx.log(`a step did not end in 30 s (${JSON.stringify(r).slice(0, 300)})`);
      return r?.result;
    };

    const setup = await gm(`
      // A window already on screen (« New modules detected », after a load) would be taken for one of the trap's.
      for ( const d of dialogs() ) await d.close();
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        paused: game.paused };
      const TEST = { "darsh-loot": { test: true } };
      const made = await Scene.create({ name: "DAS Loot — trap conversion guards (test)", width: 2400, height: 1600, padding: 0, grid: { size: 100, distance: 5 }, flags: TEST });
      const level = made.levels.contents[0].id;
      const [upper] = await made.createEmbeddedDocuments("Level", [{ name: "DAS test upper", elevation: { bottom: 20, top: 40 } }]);
      const npc = await Actor.create({ name: "DAS test darts", type: "npc", flags: TEST });
      const lost = await Actor.create({ name: "DAS test lost", type: "npc", flags: TEST });
      const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      const V = CONST.REGION_VISIBILITY;
      const region = async (name, x, y, more={}) => (await made.createEmbeddedDocuments("Region", [{ name, shapes: square(x, y), levels: [level], ...more }]))[0];
      const place = async (name, x, y, trap={}, more={}) => (await made.createEmbeddedDocuments("Token", [{ name, actorId: npc.id, actorLink: false, level, x, y,
        flags: { "darsh-loot": { trap: { enabled: true, disarmDc: 23, rearm: "never", ...trap } } }, ...more }]))[0];
      const area = await region("DAS test area", 1500, 300);
      const veiled = await region("DAS test veiled", 1500, 700, { hidden: true, visibility: V.ALWAYS });
      const docs = { plain: await place("DAS trap plain", 400, 300), held: await place("DAS trap held", 1200, 300, { effectRegion: area.uuid }),
        veil: await place("DAS trap veil", 1200, 700, { effectRegion: veiled.uuid }), high: await place("DAS trap high", 400, 700, {}, { level: upper.id }),
        orphan: await place("DAS trap orphan", 400, 1100, {}, { actorId: lost.id }) };
      const slab = await region("DAS test shared slab", 1500, 1100);
      docs.marked = await place("DAS trap marked", 800, 300, { triggerRegion: slab.uuid, masked: true });
      docs.mate = await place("DAS trap mate", 800, 700, { triggerRegion: slab.uuid });
      docs.given = await place("DAS trap given", 800, 1100);
      docs.cut = await place("DAS trap cut", 1200, 1100);
      const effect = [{ type: "suppressWeather", name: "DAS test effect" }];
      const aura = await region("DAS test aura", 1200, 200, { attachment: { token: docs.held.id }, visibility: V.ALWAYS, behaviors: effect });
      await area.update({ attachment: { token: docs.held.id }, visibility: V.ALWAYS });
      const plate = await region("DAS test plate", 1800, 1100, { behaviors: effect });
      const tile = async (src, x, y) => (await made.createEmbeddedDocuments("Tile", [{ texture: { src }, x, y, width: 100, height: 100, levels: [level] }]))[0];
      const carving = await tile("icons/svg/statue.svg", 1850, 1150), vase = await tile("icons/svg/barrel.svg", 2050, 1150);
      return { previous, scene: made.id, level, upper: upper.id, npc: npc.id, lost: lost.id, area: area.id, aura: aura.id, veiled: veiled.id, slab: slab.id, plate: plate.id, carving: carving.id, vase: vase.id,
        ...Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.id])), uuids: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.uuid])),
        names: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.name])) };`);
    ctx.restore(() => gm(`
      for ( const d of dialogs() ) await d.close();
      const p = args.previous;
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      if ( p?.active ) await game.scenes.get(p.active)?.activate();
      if ( p?.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
      await scene?.delete();
      for ( const a of game.actors.filter(a => a.getFlag("darsh-loot", "test")) ) await a.delete();
      for ( const m of [...messages("keptCopy"), ...messages("forced"), ...messages("operation")] ) if ( m.timestamp > Date.now() - 300000 ) await m.delete();
      if ( p && (game.paused !== p.paused) ) await game.togglePause(p.paused, { broadcast: true });
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const ready = setup?.scene ? await gm(`
      await scene.activate();
      const viewed = !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 12000));
      if ( canvas.level?.id !== args.level ) await scene.view({ level: args.level });
      const regions = !!(await until(() => ["plain", "held", "veil", "high", "orphan", "marked", "mate", "given", "cut"].every(k => autoRegionOf(token(k)))
        && (scene.regions.get(args.slab).behaviors.filter(b => b.type === "darsh-loot.trapTrigger").length === 2), 10000));   // both traps of the shared slab
      await wait(1000);
      return { viewed, regions, attached: token("held").attachments.regions.size };`, setup) : null;
    if ( !ctx.expect(ready?.viewed && ready.regions && ready.attached === 2, `scene ready, nine trap tokens, two regions attached to one (${JSON.stringify({ setup, ready })})`) ) return;

    // 1. The scene's own writes.
    const veto = await gm(`
      const refuse = async when => {
        const before = state();
        const id = Hooks.on("preUpdateScene", (s, c) => (when(c.flags?.["darsh-loot"]?.trapBackups) ? false : undefined));
        const error = await tried(() => convertToken(token("plain")));
        Hooks.off("preUpdateScene", id);
        await wait(1000);
        return { error, live: live("plain"), same: state() === before, differ: differ(before, state()), copies: trapBackups(scene).length };
      };
      const part = c => Object.values(c ?? {})[0];
      return { copy: await refuse(c => !!part(c)?.token), mark: await refuse(c => part(c) && ("pending" in part(c)) && !part(c).token && (part(c).pending === null)) };`, setup);
    ctx.log(`veto: ${JSON.stringify(veto)}`);
    for ( const [key, text] of [["copy", "the copy vetoed"], ["mark", "the last mark vetoed, all else done"]] ) {
      const r = veto?.[key];
      ctx.expect(r?.error && r.live.join() === "token" && r.same && r.copies === 0, `${text}: refused, the token is the one trap, nothing left over (${r?.error})`);
    }

    // 2. Attached regions.
    const held = await gm(`
      const before = state(), regions = [args.area, args.aura].map(id => scene.regions.get(id));
      const out = { linked: token("held").attachments.regions.size, error: await tried(() => convertToken(token("held"))) };
      await wait(500);
      Object.assign(out, { live: live("held"), same: state() === before, copies: trapBackups(scene).length, asleep: regions.map(r => r.active) });
      for ( const r of regions ) await r.update({ attachment: { token: null } });
      out.awake = regions.map(r => r.active);
      const alone = state();
      const b = await convertToken(token("held")); await wait(800);
      Object.assign(out, { then: live("held"), region: b.parent.id === args.area });
      await putTokenBack(scene, b.id); await wait(1000);
      return { ...out, back: state() === alone, differ: differ(alone, state()) };`, setup);
    ctx.log(`attached: ${JSON.stringify(held)}`);
    ctx.expect(held?.linked === 2 && /DAS test (area|aura)/.test(held.error ?? "") && held?.live?.join() === "token" && held.same && !held.copies, `regions attached to the token: refused with the name, nothing written (${held?.error})`);
    ctx.expect(held && !held?.asleep?.some(Boolean) && held?.awake?.every(Boolean), `detached by the GM from the hidden token, they wake, as the text says (${JSON.stringify([held?.asleep, held?.awake])})`);
    ctx.expect(held?.then?.join() === "zone" && held.region && held.back, `then replaced, and put back as before (${JSON.stringify(held?.differ)})`);

    // 3. The veiled area.
    const veil = await gm(`
      const b = await convertToken(token("veil")); await wait(800);
      return { id: b.id, region: b.parent.id, live: live("veil"), other: b.parent.id !== args.veiled, hidden: b.parent.hidden, original: scene.regions.get(args.veiled).hidden };`, setup);
    ctx.expect(veil?.live.join() === "zone" && veil.other && !veil.hidden && veil.original, `the area hidden by the GM is copied, not used (${JSON.stringify(veil)})`);
    if ( typeof ctx.asPlayer === "function" ) {
      const p = await ctx.asPlayer(`
        for ( let i = 0; i < 100 && !(canvas.ready && canvas.scene?.id === args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
        const see = id => canvas.scene?.regions.get(id)?.object?.isVisible;
        return { gm: game.user.isGM, there: canvas.scene?.id === args.scene, copy: see(args.region), original: see(args.veiled) };`, { scene: setup.scene, region: veil?.region, veiled: setup.veiled });
      ctx.expect(p && !p.gm && p.there && p.copy === false && p.original === false, `a player is not shown the copy (${JSON.stringify(p)})`);
    } else ctx.log("no player client: player side not checked");

    // 4. Two at once.
    const two = await gm(`
      await putTokenBack(scene, args.veil.id); await wait(500);
      const before = state();
      const other = await writeTrapBackup(token("plain"), foundry.utils.randomID(), { pending: "anotherGMsUserId" });
      const out = { refused: await tried(() => convertToken(token("plain"))), same: state() === before, kept: trapBackups(scene).length };
      await removeTrapBackup(scene, other.id);
      const t = token("plain");
      const both = await Promise.allSettled([convertToken(t), convertToken(t)]);
      await wait(1500);
      Object.assign(out, { settled: both.map(r => r.status), live: live("plain"), pending: trapBackups(scene).filter(b => b.pending).length, copies: trapBackups(scene).length });
      for ( const b of trapBackups(scene) ) await putTokenBack(scene, b.id);
      await wait(1000);
      return { ...out, back: live("plain"), end: state() === before, differ: differ(before, state()) };`, { ...setup, veil });
    ctx.log(`two: ${JSON.stringify(two)}`);
    ctx.expect(two?.refused && two.same && two.kept === 1, `another GM's replacement under way: refused, nothing written (${two?.refused})`);
    ctx.expect(two?.live.length === 1 && two.pending === 0 && two.copies < 2, `two at the same moment: one trap (${JSON.stringify([two?.settled, two?.live])})`);
    ctx.expect(two?.back.join() === "token" && two.end, `and the scene can be put back as before (${JSON.stringify(two?.differ)})`);

    // 5. « Back » with nowhere, or nobody, to go back to.
    const nowhere = await gm(`
      const out = {};
      const back = async (key, spoil) => {
        const b = await convertToken(token(key)); await wait(500);
        await spoil(); await wait(800);
        const before = state();
        const said = [], warn = ui.notifications.warn;
        ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
        const done = await askBack(scene, b.id);
        ui.notifications.warn = warn;
        out[key] = { done, said, asked: dialogs().length, same: state() === before, copies: trapBackups(scene).filter(c => c.id === b.id).length, zone: !!convertedTrap(scene, b.id) };
      };
      await back("orphan", () => game.actors.get(args.lost).delete());
      await back("high", () => scene.levels.get(args.upper).delete());
      return out;`, setup);
    ctx.log(`nowhere: ${JSON.stringify(nowhere)}`);
    for ( const [key, text] of [["orphan", "its actor deleted"], ["high", "its level deleted"]] ) {
      const r = nowhere?.[key];
      ctx.expect(r && !r.done && r.said.length === 1 && !r.asked && r.same && r.copies === 1, `« Back », ${text}: refused with the reason, nothing asked nor changed (${r?.said[0]})`);
    }

    // 6. The turn of a token replaced since.
    const turn = await gm(`
      const api = game.modules.get("dnd5e-combat").api.combat;
      const combat = await Combat.create({ scene: scene.id });
      await api.addEvent({ combat, name: "DAS test turn", initiative: 15, key: "das-test", data: { trap: args.uuids.plain, triggerer: null, surprised: [] } });
      const b = await convertToken(token("plain")); await wait(500);
      await combat.startCombat();
      // Nothing to launch on this trap: played, it tells the GM so (TRP-111), which is what shows that its turn found the zone trap.
      const told = await until(() => [...document.querySelectorAll("#notifications .notification")].some(n => n.textContent.includes(args.names.plain)), 6000);
      const out = { played: !!told, window: dialogs().some(d => d.element.textContent.includes(args.names.plain)) };
      await wait(800);
      if ( game.combats.get(combat.id) ) await combat.delete();
      return { ...out, id: b.id, region: b.parent.id };`, setup);
    ctx.expect(turn?.played && !turn.window, `its turn in the initiative plays the zone trap at once, no window (${JSON.stringify(turn)})`);

    // 7. Switched off outside the module, then its region deleted.
    const off = await gm(`
      const b = convertedTrap(scene, args.turn.id);
      await b.update({ disabled: true }); await wait(500);
      const labels = () => orphanEntries(scene, { x: 450, y: 350 }).map(e => e.label);
      const out = { menu: labels() };
      await b.parent.delete(); await wait(1200);
      const m = messages("keptCopy").filter(m => m.getFlag("darsh-loot", "keptCopy").id === args.turn.id);
      Object.assign(out, { told: m.length, orphan: labels() });
      return out;`, { ...setup, turn });
    ctx.expect(off?.menu.length === 2 && off.orphan.length === 2, `switched off in Foundry's window, its square offers « Back » and « Forget » (${off?.menu})`);
    ctx.expect(off?.told === 1, `its region deleted: the GM is told a copy is kept`);

    // 8. A shared trigger; out of play by its own mark.
    const marked = await gm(`
      const slab = scene.regions.get(args.slab), mate = token("mate"), before = state();
      const share = uuid => mate.update({ "flags.darsh-loot.trap.triggerRegion": uuid });
      const out = { error: await tried(() => convertToken(token("marked"))) };
      Object.assign(out, { live: live("marked"), same: state() === before });
      await share(null); await wait(1000);
      // Once out of play and back, the other trap keeps a « masked: false » of its own: part of what is there before.
      for ( const out of [true, false] ) { await maskTrapGroup(trapHandle(mate), out); await wait(800); }
      const alone = state();
      const b = await convertToken(token("marked")); await wait(1000);
      const mine = () => trapMasked(trapHandle(b));
      out.masked = [mine(), b.system.masked, slab.hidden];
      await share(slab.uuid); await wait(1000);
      await maskTrapGroup(trapHandle(mate), true); await wait(800);
      await maskTrapGroup(trapHandle(mate), false); await wait(800);
      out.still = [mine(), slab.hidden, trapMasked(trapHandle(mate))];
      const given = state(), said = [], warn = ui.notifications.warn;
      ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
      out.back = await askBack(scene, b.id);
      ui.notifications.warn = warn;
      Object.assign(out, { said, asked: dialogs().length, untouched: state() === given });
      await share(null); await wait(1000);
      await putTokenBack(scene, b.id); await wait(1200);
      return { ...out, kinds: live("marked"), end: state() === alone, differ: differ(alone, state()) };`, setup);
    ctx.log(`shared: ${JSON.stringify(marked)}`);
    ctx.expect(marked?.error?.includes("DAS trap mate") && marked?.live?.join() === "token" && marked.same, `a trigger another trap uses: refused with the names, nothing written (${marked?.error})`);
    ctx.expect(marked?.masked?.join() === "true,true,false" && marked?.still?.join() === "true,false,false", `out of play by its own mark, and still so once the trap that shares its trigger is back in play (${JSON.stringify([marked?.masked, marked?.still])})`);
    ctx.expect(marked?.back === false && marked?.said?.length === 1 && marked?.said?.[0]?.includes("DAS trap mate") && !marked.asked && marked.untouched, `« Back » while another trap uses the trigger: refused with the reason, nothing asked nor changed (${marked?.said})`);
    ctx.expect(marked?.kinds?.join() === "token" && marked.end, `the trigger free again: put back as before (${JSON.stringify(marked?.differ)})`);

    // 9. Elements given to the zone trap since.
    const given = await gm(`
      const look = () => ({ carving: scene.tiles.get(args.carving).hidden, vase: scene.tiles.get(args.vase).hidden, off: scene.regions.get(args.plate).behaviors.find(b => b.type === "suppressWeather").disabled });
      const b = await convertToken(token("given")); await wait(800);
      const at = (type, id) => scene.uuid + "." + type + "." + id;
      await b.update({ "system.triggerRegion": at("Region", args.plate), "system.source.uuid": at("Tile", args.vase) });
      const hid = !!(await until(() => Object.values(look()).every(Boolean), 5000));
      const shown = [];
      const id = Hooks.on("updateTile", t => { if ( !t.hidden ) shown.push(t.id); });
      await putTokenBack(scene, b.id); await wait(2500);
      Hooks.off("updateTile", id);
      return { hid, shown, look: look(), live: live("given") };`, setup);
    ctx.expect(given?.hid && !given.shown.length && Object.values(given.look).every(Boolean) && given.live.join() === "token", `given to the zone trap since: still hidden, still off after « Back » (${JSON.stringify(given)})`);

    // 10. « Forget » on a replacement cut short.
    const cut = await gm(`
      const b = await convertToken(token("cut")); await wait(500);
      await b.update({ disabled: true });
      await markTrapBackup(scene, b.id, "aGmWhoLeft000000");
      const out = { before: live("cut") };
      const done = askForget(scene, b.id);
      const text = await answer("yes");
      return { ...out, done: await done, text, after: live("cut"), copies: trapBackups(scene).filter(c => c.id === b.id).length };`, setup);
    ctx.expect(cut?.done && !cut.before.length && cut?.after?.join() === "zone" && !cut.copies, `« Forget » on a replacement cut short: its zone trap works, then the copy goes (${JSON.stringify(cut)})`);
    const neither = await gm(`
      const before = state();
      const b = await convertToken(token("given")); await wait(500);
      await b.parent.delete({ dloTrapDelete: true }); await wait(500);
      await markTrapBackup(scene, b.id, "aGmWhoLeft000000");
      const out = { before: live("given") };
      const done = askForget(scene, b.id);
      await answer("yes");
      out.done = await done; await wait(1000);
      return { ...out, after: live("given"), copies: trapBackups(scene).filter(c => c.id === b.id).length, same: state() === before, differ: differ(before, state()) };`, setup);
    ctx.expect(neither?.done && !neither?.before?.length && neither?.after?.join() === "token" && !neither.copies && neither.same, `« Forget » when neither the token nor the zone trap is there: the token is put back first (${JSON.stringify(neither)})`);
  }
};
