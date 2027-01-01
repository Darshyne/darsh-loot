/**
 * TRP-238: in the Core's right-click menu the trap's entries have an orange icon, the others keep theirs; as the GM sees it, the real menu open
 * on a trap's token, then as « claude player » sees « Disarm the trap » on a spotted one. The quick zones come just before « Settings », and a
 * click on the real entry opens the bar with the menu gone.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

const ORANGE = "rgb(255, 159, 28)";
/** The open menu's buttons: their text and their icon's colour. */
const LINES = `[...(document.querySelector(".dnd5e-combat-menu")?.querySelectorAll("button") ?? [])].filter(b => b.querySelector("i"))
  .map(b => ({ text: b.textContent.trim(), color: getComputedStyle(b.querySelector("i")).color }))`;

export default {
  name: "loot — TRP-238: the trap's entries in orange in the right-click menu",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "orange entries");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(QUICK + code, extra);
    s.trap = await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true }); const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    const seen = await gm(`
      await view(); canvas.tokens.releaseAll(); await click(450, 450, 2); await until(menu, 2000); await wait(200);
      const lines = ${LINES}, trapLabels = entries().filter(e => e.group === "trap").map(e => e.label);
      await wait(100); const line = [...(menu()?.querySelectorAll("button") ?? [])].find(b => b.textContent.trim() === text("TrapToken.Quick.Entry"));
      line?.click(); await until(bar, 2000); const out = { lines, trapLabels, quick: text("TrapToken.Quick.Entry"), settings: text("TrapMenu.Configure"), bar: !!bar(), menu: !!menu() };
      await press("cancel"); return out;`);
    ctx.log(`GM: ${show(seen)}`);
    const of = list => (seen?.lines ?? []).filter(l => list === seen.trapLabels.includes(l.text));
    ctx.expect(of(true).length >= 9 && of(true).every(l => l.color === ORANGE), `the trap's entries: an orange icon (${of(true).length})`);
    ctx.expect(of(false).every(l => l.color !== ORANGE), `the other entries keep their own (${of(false).length})`);
    const at = seen?.trapLabels.indexOf(seen.quick);
    ctx.expect(at > 0 && seen.trapLabels[at + 1].startsWith(seen.settings.split("{")[0]), "« Quick zones » just before the settings");
    ctx.expect(seen?.bar && !seen.menu, "a click on the real entry opens the bar, the menu gone");

    await gm(`await trapHandle(trap()).update({ "hidden.found": true, "source.hidden.found": true }); await wait(700); return true;`);
    const player = await set.player(`
      await canvas.animatePan({ x: 700, y: 600, scale: 0.6, duration: 0 }); await wait(300);
      const fire = (type, button, buttons) => { const p = canvas.clientCoordinatesFromCanvas({ x: 450, y: 450 });
        canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
      fire("pointermove", -1, 0); await wait(300); fire("pointerdown", 2, 2); await wait(60); fire("pointerup", 2, 0); await wait(600);
      const lines = ${LINES}; document.querySelector(".dnd5e-combat-menu")?.remove();
      return { lines, disarm: text("TrappedTrap.Disarm"), quick: text("TrapToken.Quick.Entry") };`);
    ctx.log(`player: ${show(player)}`);
    ctx.expect(player?.lines.find(l => l.text === player.disarm)?.color === ORANGE, "the player: « Disarm the trap » has the orange icon");
    ctx.expect(player && !player.lines.some(l => l.text === player.quick), "the player: no quick zones");
  }
};
