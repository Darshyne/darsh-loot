/**
 * TRP-181, TRP-182: what a damaged trap and a spotted trap under the mouse look like, at the GM and on the real client of « claude player ».
 * Plays on any Core: the damage is the GM's hand, not an attack (`piege-jeton-destructible` has the attack).
 *  1. two spotted traps side by side, one « destructible »: under the player's mouse, the other one loses its red frame, the destructible one keeps it;
 *  2. damaged below half: cracks on both sides, the HP left on the GM's alone, no status (dnd5e's « Bloodied » included);
 *  3. destroyed: its destroyed state alone; « Rearm »: whole again.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOOK = `
  const look = await import(S + "runtime/trap-token-look.mjs");
  const seen = t => ({ ...look.trapLookState(t.object), statuses: [...t.actor.statuses], effects: t.actor.effects.size, drawn: t.object.effects?.children.filter(c => c.isSprite || c.texture).length ?? 0 });
`;
const HOVER = `
  await canvas.animatePan({ x: 1000, y: 800, scale: 0.6, duration: 0 }); await wait(200);
  const move = (x, y) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button: -1, buttons: 0,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const under = async (x, y) => { move(x - 5, y); await wait(150); move(x, y); await wait(400);
    const s = highlight.highlightState(); return { harmless: !!s.harmless, red: s.avoid.length, cursor: document.body.dataset.darshLootCursor ?? null }; };
`;

export default {
  name: "loot — TRP-181/182: a damaged trap and a trap under the mouse, what each side sees",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "damaged trap");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(LOOK + code, extra), player = (code, extra) => set.player(LOOK + code, extra);
    Object.assign(s, await set.gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await fromUuidSync(args.darts).update({ "system.attributes.hp.max": 20, "system.attributes.hp.value": 20 });
      const out = {};
      for ( const [key, y, extra] of [["trap", 650, { destructible: true }], ["plain", 850, {}]] ) {
        const { token } = await drop("Actor", args.darts, 850, y);
        if ( token ) { await trapHandle(token).update({ ...extra, "hidden.found": true, "source.hidden.found": true }); out[key] = token.id; }
      }
      await wait(1000); return out;`));
    if ( !ctx.expect(s.trap && s.plain, "two traps dropped and spotted") ) return;

    // 1. Under the player's mouse.
    const mouse = await player(`${HOVER} return { away: await under(300, 300), plain: await under(850, 850), trap: await under(850, 650), again: await under(300, 300) };`);
    ctx.log(`mouse: ${JSON.stringify(mouse)}`);
    ctx.expect(mouse?.plain.harmless && mouse.plain.cursor, "the one nothing can attack: its frame is no longer red");
    ctx.expect(mouse && !mouse.trap.harmless && !mouse.away.harmless && !mouse.again.harmless, "the destructible one, and the mouse elsewhere: red as before");

    // 2. Damaged.
    const SEEN = "return { trap: seen(scene.tokens.get(args.trap)), plain: seen(scene.tokens.get(args.plain)) };";
    const both = async () => { const out = { gm: await gm(`await wait(900); ${SEEN}`), player: await player(`await wait(300); ${SEEN}`) }; ctx.log(JSON.stringify(out)); return out; };
    const whole = await both();
    ctx.expect(whole.gm?.trap.cracks === 0 && whole.gm.trap.hp === null && whole.player?.trap.cracks === 0, "whole: neither cracks nor Hit Points");
    const label = await gm(`await scene.tokens.get(args.trap).actor.applyDamage(13); await scene.tokens.get(args.plain).actor.applyDamage(13);
      return game.i18n.format("DLO.TrapToken.HpLeft", { value: 7, max: 20 });`);
    const hurt = await both();
    ctx.expect(hurt.gm?.trap.cracks === 2 && hurt.gm.trap.hp === label && hurt.gm.trap.icon === "spotted", `the GM: cracks, and « ${label} » on the token`);
    ctx.expect(hurt.player?.trap.cracks === 2 && hurt.player.trap.hp === null && hurt.player.trap.icon === "spotted", "the player: the same cracks, no figure");
    ctx.expect(["gm", "player"].every(k => ["trap", "plain"].every(t => hurt[k]?.[t].effects === 0 && hurt[k][t].drawn === 0)), "no status on either side, « Bloodied » included");
    ctx.expect(hurt.gm?.plain.cracks === 0 && hurt.gm.plain.hp === null, "the one not destructible: its look does not change");

    // 3. Destroyed, then rearmed.
    await gm("await scene.tokens.get(args.trap).actor.applyDamage(50); return true;");
    const gone = await both();
    ctx.expect(["gm", "player"].every(k => { const t = gone[k]?.trap; return t?.icon === "destroyed" && t.cracks === 4 && t.hp === null && t.effects === 0 && t.drawn === 0; }), "destroyed: its destroyed state alone, on both sides");
    await gm(`const { resetTrap } = await import(S + "runtime/traps.mjs"); await resetTrap(trapHandle(scene.tokens.get(args.trap))); return true;`);
    const back = await both();
    ctx.expect(back.gm?.trap.icon === "hidden" && back.gm.trap.cracks === 0 && back.gm.trap.hp === null, "« Rearm »: whole again");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
