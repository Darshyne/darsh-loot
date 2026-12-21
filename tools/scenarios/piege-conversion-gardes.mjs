/**
 * Lot 5d (review of 2026-12-21), in a real Foundry: what must not go wrong when a trap token is replaced with a zone trap, or put back.
 * 1. The scene's own writes vetoed by another module (the copy, then its last mark): the token stays, nothing left over.
 * 2. Regions attached to the token, its effect area among them: the core deletes them with it. Kept, then attached again on the way back.
 * 3. An effect area hidden by the GM and « always visible » otherwise: its copy is not drawn for the players.
 * 4. Two replacements of the same token at once, and one while another GM's is under way: one trap.
 * 5. « Back » refused, with the reason and nothing written, once the token's level, then its actor, is deleted.
 * 6. In a combat: the token's initiative turn goes to its zone trap.
 * 7. A converted trap switched off in Foundry's own window: its square still offers the copy; its region deleted, the GM is told.
 *
 * Run on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this path>"`.
 */
import { TOOLS } from "./piege-conversion.mjs";

const MORE = `
  const { writeTrapBackup, removeTrapBackup } = await import("/modules/darsh-loot/scripts/adapter/trap-backup.mjs");
  const { askBack } = await import("/modules/darsh-loot/scripts/runtime/trap-convert-back.mjs");
  const { orphanEntries } = await import("/modules/darsh-loot/scripts/runtime/trap-copies.mjs");
  const tried = async run => { try { await run(); return null; } catch(err) { return err.message; } };
  const messages = key => game.messages.contents.filter(m => m.getFlag("darsh-loot", key));`;

export default {
  name: "loot — lot 5d: replacing a trap token, what must not go wrong",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code: TOOLS + MORE + code, args: args ?? { scene: null }, waitMs: 30000 });
      if ( !r?.settled ) ctx.log(`a step did not end in 30 s (${JSON.stringify(r).slice(0, 300)})`);
      return r?.result;
    };

    const setup = await gm(`
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        advanced: game.settings.get("darsh-loot", "advancedTraps"), paused: game.paused };
      await game.settings.set("darsh-loot", "advancedTraps", false);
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
      const aura = await region("DAS test aura", 1200, 200, { attachment: { token: docs.held.id } });
      await area.update({ attachment: { token: docs.held.id } });
      return { previous, scene: made.id, level, upper: upper.id, npc: npc.id, lost: lost.id, area: area.id, aura: aura.id, veiled: veiled.id,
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
      for ( const m of [...messages("trapCopy"), ...messages("forced"), ...messages("operation")] ) if ( m.timestamp > Date.now() - 300000 ) await m.delete();
      if ( p ) await game.settings.set("darsh-loot", "advancedTraps", p.advanced);
      if ( p && (game.paused !== p.paused) ) await game.togglePause(p.paused, { broadcast: true });
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const ready = setup?.scene ? await gm(`
      await scene.activate();
      const viewed = !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 12000));
      if ( canvas.level?.id !== args.level ) await scene.view({ level: args.level });
      const regions = !!(await until(() => ["plain", "held", "veil", "high", "orphan"].every(k => autoRegionOf(token(k))), 6000));
      await wait(1000);
      return { viewed, regions, attached: token("held").attachments.regions.size };`, setup) : null;
    if ( !ctx.expect(ready?.viewed && ready.regions && ready.attached === 2, `scene ready, five trap tokens, two regions attached to one (${JSON.stringify({ setup, ready })})`) ) return;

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
      const entry = c => Object.values(c ?? {})[0];
      return { copy: await refuse(c => !!entry(c)?.token), mark: await refuse(c => entry(c) && ("pending" in entry(c)) && !entry(c).token && (entry(c).pending === null)) };`, setup);
    ctx.log(`veto: ${JSON.stringify(veto)}`);
    for ( const [key, text] of [["copy", "the copy vetoed"], ["mark", "the last mark vetoed, all else done"]] ) {
      const r = veto?.[key];
      ctx.expect(r?.error && r.live.join() === "token" && r.same && r.copies === 0, `${text}: refused, the token is the one trap, nothing left over (${r?.error})`);
    }

    // 2. Attached regions.
    const held = await gm(`
      const before = state();
      const b = await convertToken(token("held"));
      await wait(2500);
      const at = id => scene.regions.get(id)?._source.attachment.token ?? null;
      const out = { live: live("held"), there: [scene.regions.has(args.area), scene.regions.has(args.aura)], attached: [at(args.area), at(args.aura)], region: b.parent.id === args.area };
      await putTokenBack(scene, b.id); await wait(1500);
      Object.assign(out, { back: live("held"), same: state() === before, differ: differ(before, state()), linked: token("held").attachments.regions.size });
      return out;`, setup);
    ctx.log(`attached: ${JSON.stringify(held)}`);
    ctx.expect(held?.live.join() === "zone" && held.there.every(Boolean) && held.region && !held.attached.some(Boolean), `the regions attached to the token stay, its effect area carries the zone trap`);
    ctx.expect(held?.back.join() === "token" && held.same && held.linked === 2, `back: attached to the token again, the scene as before (${JSON.stringify(held?.differ)})`);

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
      const d = await until(() => dialogs().find(d => d.element.textContent.includes(args.names.plain)), 6000);
      const out = { opened: !!d };
      await d?.close();
      await wait(800);
      if ( game.combats.get(combat.id) ) await combat.delete();
      return { ...out, id: b.id, region: b.parent.id };`, setup);
    ctx.expect(turn?.opened, `its turn in the initiative opens the zone trap's window (${JSON.stringify(turn)})`);

    // 7. Switched off outside the module, then its region deleted.
    const off = await gm(`
      const b = convertedTrap(scene, args.turn.id);
      await b.update({ disabled: true }); await wait(500);
      const labels = () => orphanEntries(scene, { x: 450, y: 350 }).map(e => e.label);
      const out = { menu: labels() };
      await b.parent.delete(); await wait(1200);
      const m = messages("trapCopy").filter(m => m.getFlag("darsh-loot", "trapCopy").id === args.turn.id);
      Object.assign(out, { told: m.length, orphan: labels() });
      return out;`, { ...setup, turn });
    ctx.expect(off?.menu.length === 2 && off.orphan.length === 2, `switched off in Foundry's window, its square offers « Back » and « Forget » (${off?.menu})`);
    ctx.expect(off?.told === 1, `its region deleted: the GM is told a copy is kept`);
  }
};
