/**
 * In a GM's page, after `TOOLS` (tools/lib/trap-token-scene.mjs): the quick zones as the GM's hand uses them (TRP-228 to TRP-237) — real mouse and
 * key events on the page, the bar's own buttons — and what the scene, the menu and the notices say.
 */
export const QUICK = `
  const { quickZonesState, openQuickZones } = await import(S + "runtime/trap-quick-zones.mjs");
  const { partRegion } = await import(S + "runtime/trap-zones.mjs");
  const ui5 = game.modules.get("dnd5e-combat").api.ui;
  const h = () => trapHandle(trap());
  const mine = () => scene.regions.filter(r => !r.getFlag(L, "trapToken"));
  const bar = () => document.querySelector(".dlo-quick-bar"), zoneButton = id => bar()?.querySelector('[data-zones="' + id + '"]');
  const press = async id => { zoneButton(id)?.click(); await wait(150); };
  const fire = (type, x, y, button, buttons) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const click = async (x, y, button=0) => { fire("pointermove", x, y, -1, 0); await wait(40); fire("pointerdown", x, y, button, button ? 2 : 1); await wait(40);
    fire("pointerup", x, y, button, 0); await wait(200); };
  const key = async (k, more={}) => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: (k.length === 1) ? "Key" + k.toUpperCase() : k, bubbles: true, cancelable: true, ...more })); await wait(200); };
  const menu = () => document.querySelector(".dnd5e-combat-menu");
  /** What the GM is told meanwhile. */
  const notices = async fn => { const told = [], was = {};
    for ( const k of ["warn", "info", "error"] ) { was[k] = ui.notifications[k]; ui.notifications[k] = function(t, ...rest) { told.push(String(t)); return was[k].call(this, t, ...rest); }; }
    try { await fn(); } finally { Object.assign(ui.notifications, was); } return told; };
  const box = r => { const b = r?.object?.bounds ?? r?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round).join() : null; };
  const now = () => ({ trigger: box(partRegion(h(), "trigger")), effect: box(partRegion(h(), "effect")), regions: mine().length, on: settings().effectOn ?? null });
  const confirmed = async () => { const told = await notices(async () => { await press("place"); await until(() => !bar(), 6000); await wait(600); }); return { told, ...now() }; };
  const entry = (list=entries()) => list.find(e => e.label === text("TrapToken.Quick.Entry"));
  /** From the menu's entry, as the GM opens them. */
  const openByMenu = async () => { await entry()?.run(); await until(bar, 3000); await wait(200); return !!bar(); };
  const view = async (x=700, y=600) => { await canvas.animatePan({ x, y, scale: 0.6, duration: 0 }); await wait(250); };
`;
