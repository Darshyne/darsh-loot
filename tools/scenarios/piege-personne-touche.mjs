/**
 * TRP-197 (owner, 2026-12-28: « toujours publique »): a trap that goes off on nobody says so to the whole table, whatever the GM's own chat
 * mode. A real player client; the effect area of every trap is a drawn zone where nobody stands. For the chat modes private, blind and self:
 *  1. the GM's own « Set off » on a trap token;  2. a chest the player opens;  3. a door the player clicks;  4. a lever the player pulls.
 * Each time: one line, not whispered, not blind, on both pages, and nothing on it that a player must not read — neither the trap's label, nor
 * its actor's name, nor its attack's, nor a DC.
 * The failed disarm and the step on the trap: `piege-desamorcage-rate`.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

/** What no player may read on the line: the trap's label, its actor, its activity, its DC (trap-token-scene.mjs: 19). */
const SECRETS = /DAS secret label|DAS test darts|Dart|D[CD] ?19/;

export default {
  name: "loot — TRP-197: a trap that goes off on nobody says so to everyone, whatever the GM's chat mode (by hand, chest, door, lever)",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "nobody is hit");
    if ( !set ) return;
    const { s, gm, player } = set, show = v => JSON.stringify(v);
    const setMode = mode => gm(`await game.settings.set("core", "messageMode", args.mode); return true;`, { mode });
    const keptMode = await gm(`return game.settings.get("core", "messageMode");`);
    ctx.restore(() => setMode(keptMode));

    s.trap = await gm(`const { token } = await drop("Actor", args.darts, 1050, 450); await until(() => TrapEditor.open.size, 3000); for ( const a of [...TrapEditor.open.values()] ) { a.created = false; await a.close(); } return token?.id ?? null;`);
    Object.assign(s, await gm(`
      await scene.tokens.get(args.hero).update({ x: 500, y: 400 }, { teleport: true });
      const square = (name, x, y, behaviors=[]) => ({ name, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }], behaviors });
      const [zone] = await scene.createEmbeddedDocuments("Region", [square("Empty zone", 1600, 1100)]);
      const trapData = { enabled: true, armed: true, actor: args.darts, activity: "", label: "DAS secret label", trigger: "open", rearm: "gm", effectRegion: zone.uuid, hidden: { enabled: true, passive: 30, found: false } };
      const [chest] = await scene.createEmbeddedDocuments("Region", [square("Test chest", 500, 500, [{ type: "darsh-loot.container", name: "Test chest", system: { label: "Test chest", trap: trapData } }])]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [600, 400, 600, 500], door: 1, flags: { [L]: { trap: trapData } } }]);
      await trap().update({ ["flags." + L + ".trap.effectRegion"]: zone.uuid });
      const [lever] = await scene.createEmbeddedDocuments("Region", [square("DAS lever", 400, 400, [{ type: "darsh-loot.mechanism", name: "DAS lever",
        system: { label: "DAS lever", mode: "always", actions: [{ type: "trap", mode: "fire", target: trap().uuid }] } }])]);
      if ( game.paused ) await game.togglePause(false, { broadcast: true });   // a paused game refuses a player's click on a door
      await wait(1000);
      return { zone: zone.id, chest: chest.behaviors.contents[0].uuid, door: door.uuid, lever: lever.id };`));
    if ( !ctx.expect(s.trap && s.chest && s.door && s.lever, `a trap token, a trapped chest, a trapped door and a lever (${show([s.trap, s.chest, s.door, s.lever])})`) ) return;

    const carrier = { hand: "trap()", lever: "trap()", chest: "fromUuidSync(args.chest)", door: "fromUuidSync(args.door)" };
    const WATCH = `const watch = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100);`;
    const act = {
      hand: () => gm(`const { gmFire } = await import(S + "runtime/traps.mjs"); await gmFire(trapHandle(trap())); await wait(1500); return true;`),
      chest: () => player(WATCH + `
        const { openSource } = await import(S + "runtime/open.mjs"), { resolveSource } = await import(S + "adapter/sources.mjs"), { LootWindow } = await import(S + "apps/loot-window.mjs");
        await Promise.race([openSource(resolveSource({ kind: "container", uuid: args.chest }), scene.tokens.get(args.hero)), wait(8000)]); await wait(1500); clearInterval(watch);
        for ( const a of [...LootWindow.open.values()] ) await a.close();
        return true;`),
      door: async () => ctx.log(`door: the player is told ${show(await player(WATCH + `const said = [], warn = ui.notifications.warn; ui.notifications.warn = function(m, ...rest) { said.push(m); return warn.call(this, m, ...rest); };
        try { fromUuidSync(args.door).object.doorControl._onMouseDown({ button: 0, stopPropagation() {} }); await wait(2500); } finally { clearInterval(watch); ui.notifications.warn = warn; }
        return said;`))}`),
      lever: () => player(WATCH + `const { actuate } = await import(S + "runtime/mechanisms.mjs"); await actuate(scene.regions.get(args.lever), scene.tokens.get(args.hero)); await wait(2500); clearInterval(watch); return true;`)
    };

    for ( const mode of ["gm", "blind", "self"] ) for ( const how of ["hand", "chest", "door", "lever"] ) {
      const known = await gm(`const { resetTrap } = await import(S + "runtime/traps.mjs"), t = ${carrier[how]};
        if ( t.documentName === "Wall" ) await t.update({ ds: 0 });
        await resetTrap(t); await wait(600);
        await game.settings.set("core", "messageMode", args.mode);
        return [...game.messages.keys()];`, { mode });
      await act[how]();
      const out = await gm(`await game.settings.set("core", "messageMode", args.keptMode);
        const known = new Set(args.known), made = game.messages.filter(m => !known.has(m.id)), lines = made.filter(m => m.getFlag(L, "trapNobody"));
        const read = m => document.querySelector('[data-message-id="' + m.id + '"]')?.textContent.replace(/\\s+/g, " ").trim() ?? null;
        return { ids: lines.map(m => m.id), open: lines.every(m => !m.whisper.length && !m.blind), cards: made.filter(m => m.getFlag(L, "trapCard")).length, seen: lines.map(read), said: text("TrapByHand.Nobody"), armed: trapHandle(${carrier[how]}).trap.armed };`, { known, keptMode });
      const heard = await player(`return { said: text("TrapByHand.Nobody"), lines: args.ids.map(id => document.querySelector('[data-message-id="' + id + '"]')?.textContent.replace(/\\s+/g, " ").trim() ?? null) };`, { ids: out?.ids ?? [] });
      const once = (lines, said) => lines?.length === 1 && !!lines[0]?.includes(said);
      ctx.log(`${how}, chat mode « ${mode} »: GM ${show(out?.seen)}; player ${show(heard?.lines)}`);
      ctx.expect(out?.armed === false && out.open && out.cards === 0 && once(out.seen, out.said), `${how}, « ${mode} »: it goes off, one public line, no card, on the GM's page (${show(out)})`);
      ctx.expect(once(heard?.lines, heard?.said) && !SECRETS.test(heard.lines[0]), `${how}, « ${mode} »: the player's page shows it, with nothing secret (${show(heard?.lines)})`);
    }
  }
};
