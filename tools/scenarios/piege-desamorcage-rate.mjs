/**
 * TRP-36 with TRP-29: who a trap hits when a character fails to disarm it from the next square. The character of « claude player »
 * rolls from their own page (DC 40: it always fails), a witness stands on the trap's square when said. For each answer of « Hits »:
 *  1. « whoever sets it off »: the character who failed;
 *  2. « those on its squares »: whoever stands there — nobody when the square is empty, never the character beside it;
 *  3. a drawn zone: whoever is in it, the character who failed only when they stand in it.
 * Written for the owner's question of 2026-12-27: it holds what the trap does today, and logs what each page's chat says.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-36/29: a failed disarm from the next square, who is hit for each answer of « Hits »",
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
        return { fired: globalThis.dloFired.map(l => l.map(id => names[id] ?? id)), lost: { hero: lost(args.hero), witness: lost(args.walker) }, armed: settings().armed, ids: made.map(m => m.id), gm: made.map(read) };`);
      const seen = await player(`return args.ids.map(id => document.querySelector('[data-message-id="' + id + '"]')?.textContent.replace(/\\s+/g, " ").trim() ?? null);`, { ids: out?.ids ?? [] });
      ctx.log(`${effectOn}${zone ? ` zone ${zone}` : ""}${witness ? ", witness on the trap" : ""}: ${show({ result, fired: out?.fired, lost: out?.lost, armed: out?.armed })}`);
      ctx.log(`  GM's chat: ${show(out?.gm)}`);
      ctx.log(`  player's chat: ${show(seen)}`);
      return { ...out, hit: out?.fired?.[0]?.join() ?? null, went: result?.ok === false && result.fired === true && out?.fired?.length === 1 };
    };

    const opener = await fail({ effectOn: "opener", witness: true });
    ctx.expect(opener.went && opener.hit === "hero" && opener.lost.hero > 0 && opener.lost.witness === 0, "« whoever sets it off »: the character who failed, alone");
    const empty = await fail({ effectOn: "cells", witness: false });
    ctx.expect(empty.went && empty.hit === "" && empty.lost.hero === 0, "« those on its squares », nobody there: it goes off on nobody, the character beside is not hit");
    const cells = await fail({ effectOn: "cells", witness: true });
    ctx.expect(cells.went && cells.hit === "witness" && cells.lost.hero === 0 && cells.lost.witness > 0, "« those on its squares »: who stands there, not the character who failed");
    const away = await fail({ zone: [700, 400, 200, 100], witness: true });
    ctx.expect(away.went && away.hit === "" && away.lost.hero === 0 && away.lost.witness === 0, "a drawn zone elsewhere: nobody");
    const inside = await fail({ zone: [500, 400, 200, 100], witness: true });
    ctx.expect(inside.went && inside.hit === "hero" && inside.lost.hero > 0 && inside.lost.witness === 0, "a drawn zone where the character stands: hit, for being in it");
  }
};
