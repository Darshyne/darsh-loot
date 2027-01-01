/**
 * TRP-36 with TRP-29: who a trap hits when a character fails to disarm it from the next square. The character of « claude player »
 * rolls from their own page (DC 40: it always fails), a witness stands on the trap's square when said. For each answer of « Hits »:
 *  1. « whoever sets it off »: the character who failed;
 *  2. « those on its squares »: whoever stands there — nobody when the square is empty, never the character beside it;
 *  3. a drawn zone: whoever is in it, the character who failed only when they stand in it.
 * TRP-197 (owner, 2026-12-28): going off on nobody, the chat says so once, on both pages and with no roll for no one; somebody hit, it never
 * says it. Then a creature steps on the trap, its effect area elsewhere: a trap the players never spotted is « Trap » on that line. The line
 * is public whatever the GM's own chat mode (owner, 2026-12-28: « toujours publique »): private, blind or self, the player's page shows it.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-36/29/197: a failed disarm from the next square, who is hit for each answer of « Hits »; nobody: the chat says so",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "failed disarm");
    if ( !set ) return;
    const { s, gm, player } = set, show = v => JSON.stringify(v);
    s.trap = await gm(`const { token } = await drop("Actor", args.darts, 450, 450); await until(() => TrapEditor.open.size, 3000); for ( const a of [...TrapEditor.open.values()] ) { a.created = false; await a.close(); } return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    const kept = await gm(`const { value, temp } = scene.tokens.get(args.hero).actor.system.attributes.hp; const duration = game.settings.get(L, "disarmDuration");
      await game.settings.set(L, "disarmDuration", 1); await scene.tokens.get(args.hero).update({ x: 500, y: 400 }, { teleport: true }); await wait(500);
      return { hp: { value, temp }, duration };`);
    ctx.restore(() => gm(`await game.settings.set(L, "disarmDuration", args.duration); await scene?.tokens.get(args.hero)?.actor.update({ "system.attributes.hp": args.hp }); return true;`, kept)
      .catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** The lines « nobody is hit » the player's page shows among these messages, sender included, in its own language. */
    const saidToPlayer = ids => player(`return args.ids.map(id => document.querySelector('[data-message-id="' + id + '"]')?.textContent.replace(/\\s+/g, " ").trim()).filter(t => t?.includes(text("TrapByHand.Nobody")));`, { ids: ids ?? [] });
    const quiet = r => !r.said.length && !r.heard.length && r.cards === 1;
    const told = r => r.said.length === 1 && r.heard.length === 1 && r.cards === 0 && r.heard[0].includes("DAS test darts") && !/40/.test(r.heard[0]);

    const setMode = mode => gm(`await game.settings.set("core", "messageMode", args.mode); return true;`, { mode });
    const keptMode = await gm(`return game.settings.get("core", "messageMode");`);
    ctx.restore(() => setMode(keptMode));

    /** One failed disarm: `effectOn`, a drawn zone or none, the witness on the trap's square or away. */
    const fail = async ({ effectOn="opener", zone=null, witness }) => {
      s.known = await gm(`const h = () => trapHandle(trap());
        await h().update({ armed: false }); await wait(300);   // the witness is put on its square without setting it off
        for ( const r of scene.regions.filter(r => r.name === "Test zone") ) await r.delete({ dloTrapAsk: false });
        let effectRegion = null;
        if ( args.zone ) { const [x, y, width, height] = args.zone; [effectRegion] = await scene.createEmbeddedDocuments("Region", [{ name: "Test zone", shapes: [{ type: "rectangle", x, y, width, height }], levels: args.level ? [args.level] : [] }]); }
        await scene.tokens.get(args.walker).update(args.witness ? { x: 400, y: 400 } : { x: 100, y: 1300 }, { teleport: true }); await wait(600);
        await h().update({ effectOn: args.effectOn, effectRegion: effectRegion?.uuid ?? null, disarmDc: 40, failure: "trigger", armed: true, disarmed: false, triggeredAt: null, "hidden.found": true, "source.hidden.found": true });
        for ( const id of [args.hero, args.walker] ) { const a = scene.tokens.get(id).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); }
        await wait(800); globalThis.dloFired = []; globalThis.dloHook = Hooks.on("darsh-loot.trapFired", d => { globalThis.dloFired.push(d.targets.map(t => t.id)); });
        return game.messages.map(m => m.id);`, { effectOn, zone, witness });
      const result = await player(`const { requestDisarm } = await import(S + "runtime/traps.mjs"); return requestDisarm(trap(), scene.tokens.get(args.hero), { confirm: false });`);
      const out = await gm(`await wait(5000); Hooks.off("darsh-loot.trapFired", globalThis.dloHook);
        const lost = id => { const { value, max } = scene.tokens.get(id).actor.system.attributes.hp; return max - value; };
        const known = new Set(args.known), made = game.messages.filter(m => !known.has(m.id));
        const read = m => document.querySelector('[data-message-id="' + m.id + '"]')?.textContent.replace(/\\s+/g, " ").trim() ?? null;
        const names = { [args.hero]: "hero", [args.walker]: "witness" };
        return { fired: globalThis.dloFired.map(l => l.map(id => names[id] ?? id)), lost: { hero: lost(args.hero), witness: lost(args.walker) }, armed: settings().armed, ids: made.map(m => m.id), gm: made.map(read),
          said: made.map(read).filter(t => t?.includes(text("TrapByHand.Nobody"))), cards: made.filter(m => m.getFlag(L, "trapCard")).length };`);
      const seen = await player(`return args.ids.map(id => document.querySelector('[data-message-id="' + id + '"]')?.textContent.replace(/\\s+/g, " ").trim() ?? null);`, { ids: out?.ids ?? [] });
      ctx.log(`${effectOn}${zone ? ` zone ${zone}` : ""}${witness ? ", witness on the trap" : ""}: ${show({ result, fired: out?.fired, lost: out?.lost, armed: out?.armed })}`);
      ctx.log(`  GM's chat: ${show(out?.gm)}`);
      ctx.log(`  player's chat: ${show(seen)}`);
      const heard = await saidToPlayer(out?.ids);
      return { ...out, heard, hit: out?.fired?.[0]?.join() ?? null, went: result?.ok === false && result.fired === true && out?.fired?.length === 1 };
    };

    const opener = await fail({ effectOn: "opener", witness: true });
    ctx.expect(opener.went && opener.hit === "hero" && opener.lost.hero > 0 && opener.lost.witness === 0, "« whoever sets it off »: the character who failed, alone");
    ctx.expect(quiet(opener), `somebody hit: the trap's card, no « nobody is hit » on either page (${show([opener.said, opener.heard, opener.cards])})`);
    const empty = await fail({ effectOn: "cells", witness: false });
    ctx.expect(empty.went && empty.hit === "" && empty.lost.hero === 0, "« those on its squares », nobody there: it goes off on nobody, the character beside is not hit");
    ctx.expect(told(empty), `nobody hit: said once on each page, under the spotted trap's name, no card (${show([empty.said, empty.heard, empty.cards])})`);
    const cells = await fail({ effectOn: "cells", witness: true });
    ctx.expect(cells.went && cells.hit === "witness" && cells.lost.hero === 0 && cells.lost.witness > 0, "« those on its squares »: who stands there, not the character who failed");
    const away = await fail({ zone: [700, 400, 200, 100], witness: true });
    ctx.expect(away.went && away.hit === "" && away.lost.hero === 0 && away.lost.witness === 0, "a drawn zone elsewhere: nobody");
    ctx.expect(told(away), `said once on each page too (${show([away.said, away.heard, away.cards])})`);

    /** The witness steps on the trap, never spotted, whose effect area is the empty zone of `away`; `mode`: the GM's own message mode. */
    const step = async mode => {
      const out = await gm(`const kept = game.settings.get("core", "messageMode");
        await trapHandle(trap()).update({ armed: false }); await wait(300);
        await scene.tokens.get(args.walker).update({ x: 300, y: 400 }, { teleport: true }); await wait(600);
        await trapHandle(trap()).update({ armed: true, disarmed: false, triggeredAt: null, "hidden.found": false, "source.hidden.found": false }); await wait(800);
        const known = new Set(game.messages.keys());
        await game.settings.set("core", "messageMode", args.mode);
        try { await scene.tokens.get(args.walker).move({ x: 400, y: 400, action: "walk" }); await wait(4000); }
        finally { await game.settings.set("core", "messageMode", kept); }
        const made = game.messages.filter(m => !known.has(m.id)), lines = made.filter(m => m.getFlag(L, "trapNobody"));
        return { ids: made.map(m => m.id), lines: lines.length, open: lines.every(m => !m.whisper.length && !m.blind), cards: made.filter(m => m.getFlag(L, "trapCard")).length, armed: settings().armed };`, { mode });
      return { ...out, heard: await saidToPlayer(out?.ids) };
    };
    const walked = await step("public");
    ctx.expect(walked.lines === 1 && walked.cards === 0 && walked.armed === false && walked.heard.length === 1 && !walked.heard[0].includes("DAS test darts"),
      `a creature steps on it, the effect area empty: said to the player too, without the name of a trap never spotted (${show(walked)})`);
    for ( const mode of ["gm", "blind", "self"] ) {
      const r = await step(mode);
      ctx.expect(r.lines === 1 && r.open && r.cards === 0 && r.heard.length === 1 && !r.heard[0].includes("DAS test darts"), `the GM's chat mode « ${mode} »: the player reads the line all the same (${show(r)})`);
    }
    await setMode("blind");
    const blind = await fail({ effectOn: "cells", witness: false });
    await setMode(keptMode);
    ctx.expect(blind.went && told(blind), `a failed disarm, the GM's chat mode « blind »: said once on each page (${show([blind.said, blind.heard, blind.cards])})`);

    const inside = await fail({ zone: [500, 400, 200, 100], witness: true });
    ctx.expect(inside.went && inside.hit === "hero" && inside.lost.hero > 0 && inside.lost.witness === 0, "a drawn zone where the character stands: hit, for being in it");
    ctx.expect(quiet(inside), `no « nobody is hit » on either page (${show([inside.said, inside.heard, inside.cards])})`);
  }
};
