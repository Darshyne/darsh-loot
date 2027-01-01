/**
 * The regions of a trap token (TRP-144, TRP-145): none until the GM asks for one. « Trigger » and « Effect » are each a choice of the
 * token's menu — no region (its own squares, whoever sets it off) or a zone drawn on the scene, with the core's own drawing tools.
 *
 * `setTrapPart`: back to a choice with no region; the zone made for this trap goes with it (a region something else uses stays, only
 * the link goes). `drawTrapZone`: the regions layer is opened on its rectangle tool, a bar says what is awaited; the first region this
 * GM draws becomes the trigger or the effect area (named, coloured, on the token's level) and replaces the former one; then the
 * GM is back on the layer they came from. « Cancel », Escape or another scene give up: nothing was written.
 *
 * A grouped zone moves with its token (runtime/follow.mjs) and turns with it (below). Never Foundry's own attachment: a region attached
 * to a hidden token is inactive, the trap would never go off.
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { route } from "./router.mjs";
import { NO_FOLLOW } from "./follow.mjs";
import { giveUpQuickZones } from "./trap-quick-state.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { trapsOfElement, outsideUsers } from "../adapter/trap-group.mjs";
import { TRAP_RELAY } from "../adapter/trap-behavior.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { trapLinked } from "../core/traps.mjs";
import { partField, turnBy } from "../core/trap-token.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/** What a region made for this trap says of itself: the token, and which part it is. */
const ZONE_FLAG = "trapZone";

/** The region drawn or laid out for this part, or null (the token's own technical region does not count). */
export function partRegion(h, part) {
  const region = (part === "trigger") ? h.triggerRegion : h.effectRegion;
  return (region && (region !== h.region)) ? region : null;
}

/** Is this region one the trap window may reshape or remove for this part: nothing else lives on it or names it? */
export function ownZone(region, h, part) {
  if ( partRegion(h, (part === "trigger") ? "effect" : "trigger") === region ) return false;
  if ( region.behaviors.some(b => String(b.type).startsWith(`${MODULE_ID}.`) && (b.type !== TRAP_RELAY)) ) return false;
  return !trapsOfElement(region).some(t => t.uuid !== h.uuid) && !outsideUsers(region.parent).get(region.uuid)?.length;
}

/** May this region go with the choice that made it: made for a trap, and nothing else lives on it or names it? */
export function disposable(region, h, part) {
  if ( !region.getFlag(MODULE_ID, ZONE_FLAG) && !region.getFlag(MODULE_ID, "layout") ) return false;
  return !region.behaviors.some(b => b.type !== TRAP_RELAY) && ownZone(region, h, part);
}

/** The region goes if it was made for this trap and nothing else uses it; else it stays as it is. */
export async function dropRegion(region, h, part) {
  if ( !region || !h.scene.regions.has(region.id) ) return;
  if ( disposable(region, h, part) ) await region.delete({ dloTrapAsk: false, isUndo: true });
}

/**
 * A choice with no region of its own.
 * @param {"trigger"|"effect"} part
 * @param {"cells"|"opener"|"attack"} choice  the last two for the effect only
 */
export async function setTrapPart(h, part, choice) {
  if ( !game.user.isGM || (h?.kind !== "token") ) return false;
  const former = partRegion(h, part), droppable = former && disposable(former, h, part);
  await h.update({ [partField(part)]: null, ...((part === "effect") ? { effectOn: choice } : {}) });
  if ( droppable ) await former.delete({ dloTrapAsk: false, isUndo: true });
  log.info(`trap ${h.name}: ${part} set to ${choice}${droppable ? ", its zone removed" : ""}`);
  return true;
}

/* -------------------------------------------- */
/*  Drawing                                     */
/* -------------------------------------------- */

/** The drawing awaited on this client: `{ token, part, finish }`, or null. */
let awaited = null;

/** What the GM draws next, for the scenarios and the drawings. */
export const awaitedZone = () => (awaited ? { token: awaited.token.uuid, part: awaited.part } : null);

/** Another gesture takes the mouse: the drawing awaited is given up. */
export const giveUpDrawing = () => awaited?.finish(null);

function drawBar(part, cancel) {
  const bar = document.createElement("div");
  bar.className = "dlo-loot dlo-scene-edit-bar";
  const text = document.createElement("span");
  text.textContent = loc((part === "trigger") ? "TrapToken.DrawTrigger" : "TrapToken.DrawEffect");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "dlo-zone-cancel";
  button.append(loc("TrapToken.DrawCancel"));
  button.addEventListener("click", cancel);
  bar.append(text, button);
  document.body.append(bar);
  return bar;
}

/** Escape gives up, except in the middle of a shape: there it belongs to the core, which drops the shape begun. */
function onEscape(event) {
  if ( (event.key !== "Escape") || !awaited || canvas.regions.preview.children.length ) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  awaited.finish(null);
}

/** Waits for the next region this GM draws: the region, or null when they gave up. */
function nextRegion(token, part) {
  return new Promise(resolve => {
    const bar = drawBar(part, () => awaited?.finish(null));
    window.addEventListener("keydown", onEscape, true);
    awaited = { token, part, finish: region => {
      awaited = null;
      bar.remove();
      window.removeEventListener("keydown", onEscape, true);
      resolve(region);
    } };
  });
}

/**
 * The GM draws the trigger or the effect area of this trap.
 * @returns {Promise<RegionDocument|null>}  null when they gave up
 */
export async function drawTrapZone(h, part) {
  const token = h?.token;
  if ( !game.user.isGM || !token ) return null;
  if ( token.parent !== canvas.scene ) { ui.notifications.warn(loc("TrapEditor.Element.OtherScene")); return null; }
  awaited?.finish(null);
  giveUpQuickZones();
  canvas.regions._cancelPlacement?.();   // zones shown before they are laid (TRP-204): given up, the click is the drawing's now
  const layer = canvas.regions, previous = canvas.activeLayer, template = layer.templateMode;
  layer.releaseAll();   // a selected region would receive the shape instead of a new one being made
  layer.templateMode = false;
  layer.activate({ tool: "rectangle" });
  const region = await nextRegion(token, part);
  try {
    // The last zone wins: the former one of this part goes, as with any other choice.
    if ( region ) await linkZone(token, part, region);
  } finally {
    // The core selects what was just drawn once it is on screen: back to the former layer after that, so nothing stays selected.
    await new Promise(r => setTimeout(r, 50));
    if ( canvas.ready ) {
      region?.object?.release();
      layer.templateMode = template;
      if ( previous && (previous !== layer) ) previous.activate();
    }
  }
  return region;
}

async function linkZone(token, part, region) {
  const h = trapHandle(token);
  if ( !h ) return;   // the token went meanwhile: the zone stays, the GM drew it
  const former = partRegion(h, part);
  await h.update({ [partField(part)]: region.uuid });
  if ( former !== region ) await dropRegion(former, h, part);
  log.info(`trap ${h.name}: ${part} drawn as ${region.uuid}`);
  ui.notifications.info(sentence(loc((part === "trigger") ? "TrapToken.TriggerDrawn" : "TrapToken.EffectDrawn", { name: h.name })));
}

/** On the client that draws, before the write: the region is born as this trap's. */
function onPreCreateRegion(region, data, options, userId) {
  if ( !awaited || (userId !== game.user.id) || (region.parent !== awaited.token.parent) || region.getFlag(MODULE_ID, "trapToken") ) return;
  if ( options?.isUndo || region.getFlag(MODULE_ID, ZONE_FLAG) ) return;   // laid by the module, not drawn: another trap's (TRP-203)
  const { token, part } = awaited;
  region.updateSource({
    name: loc((part === "trigger") ? "TrapToken.TriggerName" : "TrapToken.EffectName", { name: token.name }),
    color: pieceCss((part === "trigger") ? "trigger" : "area"), hidden: false, visibility: CONST.REGION_VISIBILITY.LAYER,
    attachment: { token: null }, levels: token._source.level ? [token._source.level] : [],
    flags: { [MODULE_ID]: { [ZONE_FLAG]: token.id } }
  });
}

function onCreateRegion(region, options, userId) {
  if ( awaited && !options?.isUndo && (userId === game.user.id) && (region.getFlag(MODULE_ID, ZONE_FLAG) === awaited.token.id) ) awaited.finish(region);
}

/* -------------------------------------------- */
/*  Turning                                     */
/* -------------------------------------------- */

const TURN = `${MODULE_ID}TrapTurn`;

/** `preUpdateToken`, on the client that turns it: turned on the spot only — a token that turns to face its way as it moves does not swing its zones. */
function noteTurn(token, changes, options) {
  if ( options?.dloNoFollow || !("rotation" in changes) || ("x" in changes) || ("y" in changes) ) return;
  const h = trapHandle(token);
  if ( (h?.kind !== "token") || !trapLinked(h.trap) || !h.trap.effectOn ) return;
  const angle = turnBy(token._source.rotation, changes.rotation);
  if ( angle ) options[TURN] = { ...(options[TURN] ?? {}), [token.id]: angle };
}

/** `updateToken`, active GM: its zones turn around its centre. A shared zone does not: it is not this trap's alone. */
async function followTurn(token, changes, options) {
  const angle = options?.[TURN]?.[token.id];
  if ( !angle || !isActiveGM() ) return;
  const h = trapHandle(token);
  if ( !h ) return;
  const size = token.parent.grid, src = token._source;
  const pivot = { x: src.x + (src.width * size.sizeX / 2), y: src.y + (src.height * size.sizeY / 2) };
  const regions = new Set(["trigger", "effect"].map(part => partRegion(h, part)).filter(r => r && (trapsOfElement(r).length <= 1)));
  const updates = [...regions].map(region => ({ _id: region.id, shapes: region.shapes.map(shape => {
    const copy = shape.clone();
    copy.rotate(angle, { pivot });
    return copy.toObject();
  }) }));
  if ( updates.length ) await token.parent.updateEmbeddedDocuments("Region", updates, { ...NO_FOLLOW });
}

export function registerTrapZones() {
  route("preCreateRegion", "trap token: the zone drawn for it", onPreCreateRegion);
  route("createRegion", "trap token: the zone drawn for it", onCreateRegion);
  route("canvasTearDown", "trap token: drawing given up", () => awaited?.finish(null));
  route("deleteToken", "trap token: drawing given up", token => { if ( awaited?.token === token ) awaited.finish(null); });
  route("preUpdateToken", "trap token: its zones turn", noteTurn);
  route("updateToken", "trap token: its zones turn", followTurn);
}
