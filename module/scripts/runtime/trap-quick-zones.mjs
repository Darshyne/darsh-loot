/**
 * Quick zones (TRP-228 to TRP-236), GM only: from the right-click menu of a trap, a bar at the top and one click per square. Each click gives
 * the square the part chosen on the bar — trigger, effect, both —, or takes it away when the square has it. Nothing is written before
 * « Confirm » (runtime/trap-quick-write.mjs); « Cancel », Escape, another scene or level give up.
 *
 * The mouse is taken on `window`, in capture, before the Core's and this module's own (on the document): a left click is a square. A right
 * button gives nothing up and opens nothing: held, it moves the view. Everything here is on this GM's screen alone.
 */
import { loc, log, sentence } from "../shared.mjs";
import { QUICK_CHOICES, clickSquare, freeCellAt, freeCellCentre, isEmpty, keyOffset, offsetKey, shapesOf, squareGroups } from "../core/trap-quick-zones.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { isTokenTrap, ownTrapName, trapHandle } from "../adapter/trapped.mjs";
import { route } from "./router.mjs";
import { giveUpQuickZones, holdQuickZones, quickZonesOpen, releaseQuickZones } from "./trap-quick-state.mjs";
import { levelsOf, readZones, writeZones } from "./trap-quick-write.mjs";
import { openWindowOf } from "./trap-editor.mjs";
import { sceneEditOpen } from "./trap-scene-edit.mjs";
import { giveUpDrawing } from "./trap-zones.mjs";
import { giveUpPick } from "./pick.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";
import { redraw } from "./highlight.mjs";

const NAMES = Object.freeze({ trigger: "TrapEditor.Card.Trigger", effect: "TrapEditor.Card.Area" });
const BUTTONS = Object.freeze({ trigger: { label: "TrapToken.Quick.Trigger", role: "trigger" }, effect: { label: "TrapToken.Quick.Effect", role: "area" }, both: { label: "TrapToken.Quick.Both", role: "both" } });

/** A trap quick zones are offered on: a trap token of section 12, a trapped chest, a trapped door (TRP-228). */
const offered = h => isTokenTrap(h) || ["container", "door"].includes(h?.kind);

/** The GM's entry, in the trap's own (runtime/traps.mjs `gmTrapEntries`). Not waited for: the Core's menu is free at once. */
export const quickZonesEntries = h => (offered(h)
  ? [{ icon: "fa-solid fa-table-cells", label: loc("TrapToken.Quick.Entry"), title: loc("TrapToken.Quick.EntryTip"), run: () => { openQuickZones(h.doc); } }] : []);

const nameOf = h => sentence(h.name || ownTrapName(h) || loc("TrapZone.ThisTrap"));

/** Why they cannot open now, in words; null: they can. */
function refusal(h) {
  if ( h.scene !== canvas.scene ) return loc("TrapEditor.Element.OtherScene");
  const levels = levelsOf(h);
  if ( canvas.level && levels.length && !levels.includes(canvas.level.id) ) return loc("TrapToken.Quick.OtherLevel");
  if ( openWindowOf(h.doc) ) return loc("TrapToken.Quick.WindowOpen");
  if ( sceneEditOpen() ) return loc("TrapToken.Quick.EditOpen");
  return game.user.can("REGION_CREATE") ? null : loc("TrapToken.Quick.NoRight");
}

/** Why a choice of the bar is greyed, in words; null: it is not. */
function greyed(mine, choice) {
  const reason = QUICK_CHOICES[choice].map(part => mine.now.blocked[part]).find(Boolean);
  return reason ? loc(`TrapToken.Quick.Blocked.${reason}`) : null;
}

/** What is open on this client, for the scenarios: the trap, the choice, the squares of each part, what is drawn. */
export function quickZonesState() {
  const mine = quickZonesOpen()?.mine;
  return mine ? { uuid: mine.doc.uuid, choice: mine.choice, trigger: [...mine.zones.trigger.cells], effect: [...mine.zones.effect.cells],
    steps: mine.steps.length, drawn: mine.drawn.map(({ role, color, halo, label }) => ({ role, color, halo, label })) } : null;
}

/**
 * GM: opens the banner on this trap.
 * @param {foundry.abstract.Document} doc  its token, its chest's behavior, its door
 * @returns {boolean}  false: refused, the GM is told why
 */
export function openQuickZones(doc) {
  const h = trapHandle(doc);
  if ( !game.user.isGM || !canvas.ready || !offered(h) ) return false;
  const no = refusal(h);
  if ( no ) { ui.notifications.warn(no); return false; }
  const now = readZones(h), mine = { doc, name: nameOf(h), now, zones: now.zones, steps: [], drawn: [], choice: null, art: null, bar: null, busy: false, right: null };
  mine.choice = Object.keys(QUICK_CHOICES).find(choice => !greyed(mine, choice)) ?? null;
  if ( !mine.choice ) { ui.notifications.warn(greyed(mine, "effect")); return false; }
  giveUpDrawing();
  giveUpPick();
  canvas.regions._cancelPlacement?.();
  start(mine);
  return true;
}

/** Shows the bar and takes the mouse until `close`. */
function start(mine) {
  const on = { pointerdown: e => onDown(mine, e), pointerup: e => onUp(mine, e), pointermove: e => onMove(mine, e), keydown: e => onKey(mine, e) };
  const held = { uuid: mine.doc.uuid, mine, close: () => {
    for ( const [type, fn] of Object.entries(on) ) window.removeEventListener(type, fn, true);
    canvas.app?.view?.classList.remove("dlo-picking");
    mine.bar?.remove();
    if ( mine.art && !mine.art.destroyed ) mine.art.destroy({ children: true });
    mine.closed = true;
    releaseQuickZones(held);
    redraw();   // its zones are drawn with the others' again
  } };
  mine.close = held.close;
  holdQuickZones(held);
  try {
    for ( const [type, fn] of Object.entries(on) ) window.addEventListener(type, fn, true);
    canvas.app.view.classList.add("dlo-picking");
    mine.bar = document.createElement("div");
    mine.bar.className = "dlo-loot dlo-scene-edit-bar dlo-quick-bar";
    document.body.append(mine.bar);
    redraw();
    show(mine);
  } catch(err) {
    held.close();   // it could not be shown: the mouse is not kept
    throw err;
  }
}

/* -------------------------------------------- */
/*  The bar and the squares                     */
/* -------------------------------------------- */

function button(mine, id, { icon, label, tip=null, off=false, onClick }) {
  const element = document.createElement("button");
  element.type = "button";
  element.dataset.zones = id;
  if ( icon ) element.innerHTML = `<i class="fa-solid ${icon}" inert></i> `;
  element.append(label);
  element.disabled = off || mine.busy;
  element.addEventListener("click", onClick);
  if ( !tip ) return element;
  const wrap = document.createElement("span");   // a disabled button shows no tooltip
  wrap.dataset.tooltip = tip;
  wrap.append(element);
  return wrap;
}

function choiceButton(mine, choice) {
  const reason = greyed(mine, choice), { label, role } = BUTTONS[choice];
  const made = button(mine, choice, { label: loc(label), tip: reason, off: !!reason, onClick: () => { mine.choice = choice; show(mine); } });
  const element = made.querySelector("button") ?? made;
  element.dataset.role = role;
  element.setAttribute("aria-pressed", String(mine.choice === choice));
  return made;
}

/** The sentence: what a click does, whom the trap hits while no square says it, why a choice is greyed. */
function sayings(mine) {
  const said = [loc("TrapToken.Quick.Ask", { name: mine.name })];
  const hits = ["attack", "openerAround"].includes(mine.now.hits) ? mine.now.hits : "opener";
  if ( isEmpty(mine.zones.effect) ) said.push(loc(`TrapToken.Quick.Hits.${hits}`));
  return [...new Set([...said, ...Object.keys(QUICK_CHOICES).map(choice => greyed(mine, choice)).filter(Boolean)])].join(" ");
}

/** Draws the bar and the squares again. */
function show(mine) {
  const text = document.createElement("span"), held = mine.bar.contains(document.activeElement) ? document.activeElement.dataset.zones : null;
  text.setAttribute("role", "status");
  text.textContent = sayings(mine);
  mine.bar.replaceChildren(text, ...Object.keys(QUICK_CHOICES).map(choice => choiceButton(mine, choice)),
    button(mine, "place", { icon: "fa-check", label: loc("TrapToken.Zones.Place"), onClick: () => confirm(mine) }),
    button(mine, "cancel", { icon: "fa-xmark", label: loc("TrapToken.Zones.Cancel"), onClick: () => mine.close() }));
  if ( held ) mine.bar.querySelector(`[data-zones="${held}"]`)?.focus();
  drawSquares(mine);
}

/** A region never made, for the outline and the inside of these shapes. */
const regionOf = shapes => new CONFIG.Region.documentClass({ name: "quick zones", shapes }, { parent: canvas.scene });

/** The squares by what they are, each look once, named as the trap window's pieces. */
function drawSquares(mine) {
  if ( mine.art && !mine.art.destroyed ) mine.art.destroy({ children: true });
  mine.drawn = squareGroups(mine.zones).map(({ parts, cells, solid }) => {
    const trigger = parts.includes("trigger");
    return { role: trigger ? "trigger" : "area", color: TRAP_PIECE_COLORS[trigger ? "trigger" : "area"], halo: (parts.length > 1) ? TRAP_PIECE_COLORS.area : null,
      state: "edit", style: "solid", label: parts.map(p => loc(NAMES[p])).join(" · "),
      polygons: regionOf(shapesOf({ cells, solid }, mine.now.frame)).polygons.map(p => [...p.points]) };
  });
  mine.art = canvas.interface.addChild(trapPieceGraphics(mine.drawn, []));
}

/* -------------------------------------------- */
/*  The mouse and the keys                      */
/* -------------------------------------------- */

const onScene = event => event.target === canvas.app.view;
/** Another tool of Foundry or of the Core waits for this click (an area being placed): it is theirs. */
const placing = () => !!canvas.regions?._placementContext;

/** Nobody else hears it: neither Foundry's canvas, nor the menus. */
function take(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/**
 * Left: a square. Right: the view, moved from here — let through, a right press on the token the pointer was on as the bar opened would
 * show Foundry's Token HUD, a double one its sheet, and a drag from it would move nothing.
 */
function onDown(mine, event) {
  if ( !onScene(event) || placing() || ![0, 2].includes(event.button) ) return;
  take(event);
  if ( event.button === 2 ) mine.right = { x: event.clientX, y: event.clientY };
  else if ( !mine.busy ) click(mine, canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY }));
}

function onUp(mine, event) {
  if ( (event.button !== 2) || !mine.right ) return;
  mine.right = null;
  take(event);
}

/**
 * The right button held: the scene stays under the pointer. No button: nothing under the mouse reacts, no path of the token in hand, no
 * frame around a creature.
 */
function onMove(mine, event) {
  // The core plays a move again after each pan (`emulateMoveEvent`), with no button held: a real one has -1 as its `button`.
  if ( mine.right && !event.buttons && (event.button === 0) ) return take(event);
  if ( !(event.buttons & 2) ) mine.right = null;   // released outside the window
  if ( mine.right ) {
    const { x, y } = mine.right, { pivot, scale } = canvas.stage;
    mine.right = { x: event.clientX, y: event.clientY };
    canvas.pan({ x: pivot.x - ((event.clientX - x) / scale.x), y: pivot.y - ((event.clientY - y) / scale.y) });
    take(event);
  }
  else if ( onScene(event) && !event.buttons && !placing() ) event.stopImmediatePropagation();
}

const typing = target => !!target?.closest?.("input, textarea, select, [contenteditable], prose-mirror");

function onKey(mine, event) {
  const undo = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && (event.key?.toLowerCase() === "z") && !typing(event.target);
  if ( !undo && (event.key !== "Escape") ) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if ( mine.busy ) return;
  if ( !undo ) return mine.close();
  const last = mine.steps.pop();
  if ( last ) { mine.zones = last; show(mine); }
}

/** One click on the scene: one square. */
function click(mine, point) {
  if ( !canvas.dimensions.rect.contains(point.x, point.y) ) return void ui.notifications.warn(loc("TrapToken.Quick.Outside"));
  const { frame } = mine.now, { grid } = canvas.scene, free = frame.kind === "gridless";
  const k = free ? freeCellAt(point, Object.values(mine.zones), frame.size) : offsetKey(grid.getOffset(point));
  const middle = free ? freeCellCentre(k, frame.size) : grid.getCenterPoint(keyOffset(k));
  const covered = part => !!mine.zones[part].solid.length && regionOf(mine.zones[part].solid).polygonTree.testPoint(middle);
  const done = clickSquare(mine.zones, mine.choice, k, { trigger: covered("trigger"), effect: covered("effect") });
  if ( done.solid ) return void ui.notifications.warn(loc(mine.now.regions[done.solid] ? "TrapToken.Quick.NotSquares" : "TrapToken.Quick.NotAligned"));
  mine.steps.push(mine.zones);
  mine.zones = done.zones;
  show(mine);
}

/* -------------------------------------------- */
/*  « Confirm »                                 */
/* -------------------------------------------- */

async function confirm(mine) {
  if ( mine.busy || mine.closed ) return;
  const h = trapHandle(mine.doc), name = foundry.utils.escapeHTML(mine.name);
  if ( !offered(h) ) {   // switched off meanwhile: nothing was deleted, so nothing closed the bar
    mine.close();
    return void ui.notifications.warn(loc("TrapToken.Quick.Gone", { name }));
  }
  const no = refusal(h);
  if ( no ) return void ui.notifications.warn(no);
  const now = readZones(h);
  if ( now.sign !== mine.now.sign ) {
    Object.assign(mine, { now, zones: now.zones, steps: [] });
    if ( greyed(mine, mine.choice) ) mine.choice = Object.keys(QUICK_CHOICES).find(choice => !greyed(mine, choice)) ?? mine.choice;
    show(mine);
    return void ui.notifications.warn(loc("TrapToken.Quick.Changed", { name }));
  }
  mine.busy = true;
  show(mine);
  try {
    const done = await writeZones(h, now, mine.zones);
    if ( done?.refused ) return void ui.notifications.warn(loc("TrapToken.Quick.NoTrigger"));
    mine.close();
    if ( done ) ui.notifications.info([loc("TrapToken.Quick.Done", { name }), ...(done.hits ? [loc("TrapToken.Quick.HitsNow", { hits: loc(`TrapToken.Hits.${done.hits}`) })] : [])].join(" "));
  } catch(err) {
    log.warn(`trap ${mine.name}: its quick zones were not written:`, err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  } finally {
    mine.busy = false;
    if ( !mine.closed ) show(mine);
  }
}

/** The trap went while its squares were being placed: nothing to write on. */
function onGone() {
  const mine = quickZonesOpen()?.mine;
  if ( mine && !trapHandle(fromUuidSync(mine.doc.uuid, { strict: false })) ) giveUpQuickZones();
}

export function registerQuickZones() {
  route("canvasTearDown", "quick zones given up", giveUpQuickZones);
  for ( const type of ["Token", "Wall", "Region", "RegionBehavior"] ) route(`delete${type}`, "quick zones given up", onGone);
}
