/**
 * TRP-232, TRP-233: the right button while squares are being placed, and Ctrl+Z once the trap is gone. At the GM, with real mouse events:
 *  1. the pointer on a token as the bar opens (the trap's, as when its menu was just used; then a creature's): a right click, then a double
 *     one, opens neither Foundry's Token HUD nor a sheet nor a menu, and gives nothing up;
 *  2. a right drag moves the view, from an empty square and from a token, which stays where it is; a left click afterwards is still a square;
 *  3. the bar closed, the right click is Foundry's and the Core's again: the same menu or Token HUD as before the bar, and Foundry's own right drag;
 *  4. confirmed, then the whole trap deleted: a first Ctrl+Z on the tokens gives the token back, a second says why its former zones do not come.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

/** In the page, after `QUICK`: a press at a point of the scene with its modifier keys, and a right drag of (b.x, b.y) screen pixels. */
const HAND = `
  const pointer = (type, clientX, clientY, button, buttons, more={}) => canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true,
    composed: true, clientX, clientY, button, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window, ...more }));
  const send = (type, a, button, buttons, more) => { const p = canvas.clientCoordinatesFromCanvas(a); pointer(type, p.x, p.y, button, buttons, more); };
  const at = (x, y) => canvas.tokens.placeables.find(t => t.bounds.contains(x, y));
  const drag = async (a, b) => { const from = canvas.stage.pivot.clone(), token = at(args.x, args.y), place = () => [token.document._source.x, token.document._source.y].join(), was = place();
    const o = canvas.clientCoordinatesFromCanvas(a), ev = (type, dx, dy, button, buttons) => pointer(type, o.x + dx, o.y + dy, button, buttons);
    ev("pointerdown", 0, 0, 2, 2); await wait(60);
    for ( let i = 1; i <= 8; i++ ) { ev("pointermove", b.x * i / 8, b.y * i / 8, -1, 2); await wait(40); }
    ev("pointerup", b.x, b.y, 2, 0); await wait(300);
    return { dx: Math.round(canvas.stage.pivot.x - from.x), dy: Math.round(canvas.stage.pivot.y - from.y), still: was === place(), bar: !!bar(), menu: !!menu() }; };
  /** A right click on the spot with no bar, and what it opens; all closed again after. */
  const opens = async (x, y, more={}) => { canvas.tokens.releaseAll(); canvas.hud.token.close?.(); menu()?.remove(); await wait(200);
    send("pointermove", { x: x - 4, y }, -1, 0, more); await wait(120); send("pointermove", { x, y }, -1, 0, more); await wait(200);
    send("pointerdown", { x, y }, 2, 2, more); await wait(40); send("pointerup", { x, y }, 2, 0, more);
    await until(() => canvas.hud.token.rendered || menu(), 2000); await wait(150);
    const r = { hud: !!canvas.hud.token.rendered, menu: !!menu() }; canvas.hud.token.close?.(); menu()?.remove(); canvas.tokens.releaseAll();
    send("pointermove", { x: 650, y: 950 }, -1, 0); await wait(200); return r; };   // off the token: the next move onto it is a hover again
`;
/** A drag of 120 by 60 screen pixels at a scale of 0.6 moves the view by 200 by 100. */
const moved = (d, x, y) => !!d && (d.dx >= x) && (d.dy >= y) && d.still && !d.menu;

export default {
  name: "loot — TRP-232/233: quick zones and the right button; Ctrl+Z after the trap is deleted",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "quick zones, right button");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(QUICK + HAND + code, extra);
    s.trap = await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true }); const { token } = await drop("Actor", args.darts, 450, 450);
      await scene.tokens.get(args.walker).update({ x: 800, y: 700 }, { teleport: true }); await token?.update({ locked: false }); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    for ( const [what, x, y] of [["the trap's token", 450, 450], ["a creature", 850, 750]] ) {
      const spot = { x, y }, both = `await view(); const { x, y } = args; return [await opens(x, y), await opens(x, y, { shiftKey: true })];`;
      const was = await gm(`canvas.tokens.activate({ tool: "select" }); ${both}`, spot);
      const r = await gm(`
        canvas.tokens.activate({ tool: "select" }); await view(); canvas.tokens.releaseAll(); const { x, y } = args, out = {}, token = at(x, y);
        fire("pointermove", x - 4, y, -1, 0); await wait(120); fire("pointermove", x, y, -1, 0); await wait(300); out.hover = token.hover;
        const windows = () => [...foundry.applications.instances.values()].filter(a => a.rendered && ["Actor", "Token"].includes(a.document?.documentName)).length, was = windows();
        openQuickZones(trap()); await wait(200);
        const right = async () => { fire("pointerdown", x, y, 2, 2); await wait(40); fire("pointerup", x, y, 2, 0); };
        await right(); await wait(900); out.one = { hud: !!canvas.hud.token.rendered, menu: !!menu(), bar: !!bar() };
        await right(); await wait(60); await right(); await wait(900); out.two = { hud: !!canvas.hud.token.rendered, menu: !!menu(), bar: !!bar(), windows: windows() - was, hand: canvas.tokens.controlled.length };
        canvas.hud.token.close?.();
        out.onToken = await drag({ x, y }, { x: -120, y: -60 }); await view(); out.onGround = await drag({ x: 650, y: 950 }, { x: -120, y: -60 }); await view();
        const before = quickZonesState()?.trigger.length; await click(650, 950); out.added = (quickZonesState()?.trigger.length ?? 0) - before; await press("cancel"); return out;`, spot);
      const is = await gm(both, spot), foundry = await gm("await view(); const r = await drag({ x: 650, y: 950 }, { x: -120, y: -60 }); await view(); return r;", spot);
      ctx.log(`${what}: ${show(r)}`);
      ctx.expect(r?.hover, `${what}: the pointer was on it`);
      ctx.expect(r && !r.one.hud && !r.one.menu && r.one.bar, `${what}: a right click opens no HUD, no menu, and closes nothing (${show(r?.one)})`);
      ctx.expect(r && !r.two.hud && !r.two.menu && !r.two.windows && !r.two.hand && r.two.bar, `${what}: a double one neither (${show(r?.two)})`);
      ctx.expect([r?.onToken, r?.onGround].every(d => moved(d, 180, 90) && d.bar), `${what}: a right drag moves the view (${show([r?.onToken, r?.onGround])})`);
      ctx.expect(r?.added === 1, `${what}: the left click is still a square`);
      ctx.expect(was && show(is) === show(was) && is[1].hud, `${what}: the bar closed, a right click opens what it did before, with Shift Foundry's Token HUD (${show([was, is])})`);
      ctx.expect(moved(foundry, 150, 75) && !foundry.bar, `${what}: the bar closed, Foundry's own right drag moves the view (${show(foundry)})`);
    }

    const after = await gm(`await view(); canvas.tokens.releaseAll(); await click(450, 450, 2); await until(menu, 2000); const open = !!menu(); menu()?.remove(); return open;`);
    ctx.expect(after, "the bar closed: a right click opens the trap's menu again");

    const undo = await gm(`
      await view(); const out = { before: now() }; await openByMenu(); await click(550, 450); out.saved = await confirmed();
      const errors = []; const seen = e => errors.push(String(e.reason?.message ?? e.message)); window.addEventListener("unhandledrejection", seen);
      try {
        // « Yes » in the confirmation.
        const del = await import(S + "runtime/trap-delete.mjs"); await del.deleteTrapPlan(scene, del.planTrapDeletion(scene, { whole: [trap().uuid] })); await wait(900); out.gone = { token: !trap(), regions: mine().length };
        const step = async () => { let failed = null; try { await canvas.tokens.undoHistory(); } catch(err) { failed = err.message; } await wait(1200); return { token: !!trap(), failed, ...(trap() ? now() : {}) }; };
        out.first = await step(); out.told = await notices(async () => { out.second = await step(); }); out.want = text("TrapToken.Quick.UndoLate").split("{name}")[1];
      } finally { window.removeEventListener("unhandledrejection", seen); }
      return { ...out, errors };`);
    ctx.log(`undo after the deletion: ${show(undo)}`);
    ctx.expect(undo?.gone.token && !undo.gone.regions && undo.first.token && !undo.first.failed, "the trap deleted, then Ctrl+Z: it is back");
    ctx.expect(undo?.told.length === 1 && undo.told[0].endsWith(undo.want), `its zones went with it: a second Ctrl+Z says it cannot give the former ones back (${show(undo?.told)})`);
    ctx.expect(!undo?.second.failed && !undo?.errors.length, `a second Ctrl+Z raises nothing (${show(undo?.second)}, ${show(undo?.errors)})`);
  }
};
