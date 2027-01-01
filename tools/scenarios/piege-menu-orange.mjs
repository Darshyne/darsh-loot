/**
 * TRP-238: in the Core's right-click menu the trap's entries have an orange icon, the others keep theirs; as the GM sees it, the real menu open
 * on a trap's token, then as « claude player » sees « Disarm the trap » on a spotted one,
 * « Search for traps » on a chest and « Cut this sound for me ». The same from the real menu of a trapped chest and of a trapped door. The quick zones come just before « Settings », and a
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

    const others = await gm(`
      const levels = args.level ? [args.level] : [], out = {};
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "das chest", levels, shapes: [{ type: "rectangle", x: 1000, y: 700, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "DAS chest", system: { label: "DAS chest", trap: { enabled: true } } }] }]);
      await scene.createEmbeddedDocuments("Wall", [{ c: [700, 800, 800, 800], door: 1, levels, flags: { [L]: { trap: { enabled: true } } } }]); await wait(900); await view();
      for ( const [what, x, y] of [["chest", 1050, 750], ["door", 750, 800]] ) {
        canvas.tokens.releaseAll(); menu()?.remove(); await click(x, y, 2); await until(menu, 2000); await wait(200);
        const lines = ${LINES}, line = [...(menu()?.querySelectorAll("button") ?? [])].find(b => b.textContent.trim() === text("TrapToken.Quick.Entry")); line?.click(); await until(bar, 2000);
        out[what] = { color: lines.find(l => l.text === text("TrapToken.Quick.Entry"))?.color ?? null, lines: lines.map(l => l.text), bar: !!bar(), menu: !!menu(), pressed: bar()?.querySelector('[aria-pressed="true"]')?.dataset.zones }; await press("cancel");
      }
      return out;`);
    ctx.log(`chest, door: ${show(others)}`);
    for ( const what of ["chest", "door"] ) ctx.expect(others?.[what].color === ORANGE && others[what].bar && !others[what].menu && others[what].pressed === "effect", `a ${what}: the entry of its real menu, in orange, opens the bar on its effect`);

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
    // Its sound goes on, and the hero stands by the chest: what the player's own menus hold.
    await gm(`const { setTrapState, tokenTrap } = await import(S + "runtime/trap-token-state.mjs"); await trap().update({ "flags.darsh-loot.trap.sound": { mode: "pick", src: "sounds/notify.wav", loop: true } });
      await setTrapState(tokenTrap(trap()), "sprung"); await wait(900); return true;`);
    const own = await set.player(`scene.tokens.get(args.hero).object.control({ releaseOthers: true }); await wait(300); const ui5 = game.modules.get("dnd5e-combat").api.ui, out = {};
      const { openSquareMenu } = await import(S + "runtime/trap-ground-menu.mjs");
      for ( const [what, x, y] of [["sound", 450, 450], ["search", 1050, 750]] ) { await canvas.animatePan({ x, y, scale: 0.6, duration: 0 }); await wait(400); document.querySelector(".dnd5e-combat-menu")?.remove();
        const p = canvas.clientCoordinatesFromCanvas({ x, y }); openSquareMenu({ clientX: p.x, clientY: p.y }); await wait(500); out[what] = ${LINES}; }
      document.querySelector(".dnd5e-combat-menu")?.remove(); return { ...out, cut: text("TrapSound.CutMine"), find: text("Hidden.SearchTraps") };`);
    ctx.log(`player, own entries: ${show(own)}`);
    ctx.expect(own?.sound.find(l => l.text === own.cut)?.color === ORANGE, "the player: « Cut this sound for me » has it too");
    ctx.expect(own?.search.find(l => l.text === own.find)?.color === ORANGE, "the player: « Search for traps » has it too");
    ctx.expect(player && !player.lines.some(l => l.text === player.quick), "the player: no quick zones");
  }
};
