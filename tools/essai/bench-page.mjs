/** Bench only: what the scenario `scenes-essai` runs in the GM's and the player's pages, put before each script. Real clicks on the canvas. */
export const PAGE = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (test, ms=8000) => { for ( const end = Date.now() + ms; Date.now() < end; await wait(100) ) { const r = await test(); if ( r ) return r; } return null; };
const onScene = id => until(() => (canvas.scene?.id === id) && canvas.ready, 25000).then(async r => { await wait(1200); return !!r; });
const token = id => canvas.scene.tokens.get(id);
const hp = id => token(id).actor.system.attributes.hp.value;
const windows = () => [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.isConnected && a.hasFrame);
const dialog = () => windows().findLast(a => a instanceof foundry.applications.api.DialogV2);
const press = async action => { const b = (await until(dialog, 4000))?.element.querySelector('button[data-action="' + action + '"]'); b?.click(); await wait(300); return !!b; };
const closeAll = async () => { for ( const a of windows() ) await a.close({ animate: false }); closeMenu(); };
const closeMenu = () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.querySelector(".dnd5e-combat-menu")?.remove(); };
const center = d => d.c ? { x: (d.c[0] + d.c[2]) / 2, y: (d.c[1] + d.c[3]) / 2 } : { x: d._source.x + (d._source.width * 50), y: d._source.y + (d._source.height * 50) };
/** What this client is told while \`run\` goes: notices, chat lines it can see, door sounds. */
const told = async (run, ms=1500) => {
  const said = [], sounds = [], known = new Set(game.messages.keys()), n = ui.notifications, notify = n.notify;
  const plays = (canvas.walls?.placeables ?? []).filter(w => w.isDoor).map(w => { const play = w._playDoorSound; w._playDoorSound = function(k) { sounds.push(k); return play.call(this, k); }; return w; });
  n.notify = function(m, ...rest) { said.push(String(m?.message ?? m)); return notify.call(this, m, ...rest); };
  let result;
  try { result = await run(); await wait(ms); } finally { delete n.notify; if ( n.notify !== notify ) n.notify = notify; for ( const w of plays ) delete w._playDoorSound; }
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\\s+/g, " ").trim(); };
  return { result: result instanceof foundry.abstract.Document ? result.id : result, said: said.map(plain), sounds, chat: game.messages.filter(m => !known.has(m.id) && m.visible).map(m => plain(m.content) || m.flavor || m.type), rolls: game.messages.filter(m => !known.has(m.id) && m.rolls.length).length };
};
const send = (type, p, more={}) => { const c = canvas.clientCoordinatesFromCanvas(p);
  canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...more })); };
const look = async p => { await canvas.animatePan({ x: p.x, y: p.y, scale: 0.8, duration: 0 }); await wait(500); send("pointermove", { x: p.x + 400, y: p.y + 250 }); await wait(150); send("pointermove", p); await wait(300); };
/** A click where the door's icon is, by the icon's own handler. */
const door = async (id, ms) => { const w = canvas.walls.get(id), r = await told(async () => { w.doorControl._onMouseDown({ button: 0, type: "pointerdown", target: w.doorControl, currentTarget: w.doorControl, stopPropagation() {}, preventDefault() {} }); }, ms);
  return { ds: canvas.scene.walls.get(id).ds, icon: w.doorControl?.visible, ...r }; };
const left = async p => { await look(p); send("pointerdown", p, { button: 0, buttons: 1 }); await wait(80); send("pointerup", p, { button: 0 }); await wait(400); };
const drag = async (from, to) => { await look(from); send("pointerdown", from, { button: 0, buttons: 1 }); await wait(120);
  for ( let i = 1; i <= 10; i++ ) { send("pointermove", { x: from.x + ((to.x - from.x) * i / 10), y: from.y + ((to.y - from.y) * i / 10) }, { buttons: 1 }); await wait(40); }
  await wait(150); send("pointerup", to, { button: 0 }); await wait(2500); };
const read = () => { const m = document.querySelector(".dnd5e-combat-menu"); return { portraits: [...(m?.querySelectorAll(".dnd5e-combat-menu-portraits button") ?? [])].map(b => b.getAttribute("aria-label")),
  labels: [...(m?.querySelectorAll(":scope > button") ?? [])].map(b => b.textContent.trim()), text: m?.textContent.replace(/\\s+/g, " ") ?? "", lines: m?.querySelectorAll("hr, [class*=separator]").length ?? 0 }; };
const right = async (p, hold=null, button=2) => { closeMenu(); await canvas.hud.token?.close?.(); canvas.tokens.activate(); canvas.tokens.releaseAll(); if ( hold ) token(hold).object.control({ releaseOthers: true });
  await look(p); send("pointerdown", p, { button, buttons: button === 1 ? 4 : 2 }); await wait(60); send("pointerup", p, { button }); await wait(600); return read(); };
const portrait = async name => { [...document.querySelectorAll(".dnd5e-combat-menu-portraits button")].find(b => b.getAttribute("aria-label") === name)?.click(); await wait(400); return read(); };
/** A right-click on a portrait: its tooltip, what is selected afterwards, and the menu. */
const pickRight = async name => { const b = [...document.querySelectorAll(".dnd5e-combat-menu-portraits button")].find(b => b.getAttribute("aria-label") === name), tip = b?.dataset.tooltipHtml ?? b?.dataset.tooltipText ?? null;
  b?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 })); await wait(600); return { tip, held: canvas.tokens.controlled.map(t => t.id), ...read() }; };
const choose = async label => { const b = [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim().startsWith(label)); b?.click(); await wait(300); return !!b; };
const cell = (col, row) => ({ x: (col * 100) + 50, y: (row * 100) + 50 });
`;
