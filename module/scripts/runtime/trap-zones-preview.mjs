/**
 * TRP-204: the zones of a trap actor shown before they are laid. On this GM's screen only: the token's square with its image, the trigger
 * and the effect area in their two colours, and a bar at the top, « Turn » (a quarter turn of the zones around the token, not of its
 * image), « Place », « Cancel ». Nothing is written here; a right click, Escape or another scene give up as « Cancel » does.
 *
 * The square is a placement of the core (`RegionLayer#placeRegion`, `create: false`) that does not follow the mouse: the core then gives
 * it up on a right click, on another scene and when another placement opens, and DAS · Core leaves the mouse alone meanwhile.
 */
import { loc, log } from "../shared.mjs";
import { haveDirection, partsOf, pieceShapes, turnPieces } from "../core/trap-definition.mjs";
import { TRAP_PIECE_COLORS } from "../core/trap-draw.mjs";
import { firstStill } from "../core/trap-images.mjs";
import { footprintFrom, gridOf } from "./trap-area.mjs";
import { giveUpQuickZones } from "./trap-quick-state.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";

const NAMES = Object.freeze({ trigger: "TrapEditor.Card.Trigger", effect: "TrapEditor.Card.Area" });

/** What is shown on this client: `{ token, turns, pieces, drawn, from }` (`from`: the GM's layer and tool before), or null (read by the scenarios). */
let shown = null;
export const zonesPreviewState = () => shown;

/** Where pieces land around this token, made or not. */
function frameOf(token) {
  const scene = token.parent, { x, y } = token._source;
  return { x, y, grid: gridOf(scene, footprintFrom(token, scene.grid)) };
}

/** The pieces this token's scene can have. */
export const possibleZones = (token, pieces) => pieces.filter(piece => pieceShapes(piece, frameOf(token))?.length);

/** One zone as the trap being edited shows its own: full line, flat fill, its name above. */
function drawn(token, piece) {
  const region = new CONFIG.Region.documentClass({ name: token.name, shapes: pieceShapes(piece, frameOf(token)) }, { parent: token.parent });
  const parts = partsOf(piece), trigger = parts.includes("trigger");
  return { role: trigger ? "trigger" : "area", color: TRAP_PIECE_COLORS[trigger ? "trigger" : "area"], halo: (parts.length > 1) ? TRAP_PIECE_COLORS.area : null,
    state: "edit", style: "solid", label: parts.map(p => loc(NAMES[p])).join(" · "), polygons: region.polygons.map(p => [...p.points]) };
}

function button(icon, key, onClick) {
  const element = document.createElement("button");
  element.type = "button";
  element.innerHTML = `<i class="fa-solid ${icon}" inert></i> `;
  element.append(loc(key));
  element.addEventListener("click", onClick);
  return element;
}

/** The bar. A greyed « Turn » says why on its wrapper (a disabled button shows no tooltip) and in the sentence itself. */
function showBar(token, { again, turnable, turn, done }) {
  const bar = document.createElement("div"), text = document.createElement("span"), wrap = document.createElement("span");
  bar.className = "dlo-loot dlo-scene-edit-bar dlo-zones-bar";
  text.setAttribute("role", "status");
  text.textContent = [loc(again ? "TrapToken.Zones.AskAgain" : "TrapToken.Zones.Ask", { name: token.name }), ...(turnable ? [] : [loc("TrapToken.Zones.NoDirection")])].join(" ");
  const rotate = button("fa-rotate-right", "TrapToken.Zones.Turn", turn);
  rotate.dataset.zones = "turn";
  rotate.disabled = !turnable;
  wrap.dataset.tooltip = loc(turnable ? "TrapToken.Zones.TurnTip" : "TrapToken.Zones.NoDirection");
  wrap.append(rotate);
  const yes = button("fa-check", "TrapToken.Zones.Place", () => done(true));
  yes.dataset.zones = "place";
  const no = button("fa-xmark", "TrapToken.Zones.Cancel", () => done(false));
  no.dataset.zones = "cancel";
  bar.append(text, wrap, yes, no);
  document.body.append(bar);
  return bar;
}

/** The trap's image on its square, for a token not placed yet; its sheet's when the token's is a video. */
async function drawImage(layer, token) {
  const src = firstStill(token._source.texture?.src, token.actor?.img), size = token.parent.grid.size;
  const texture = src ? await foundry.canvas.loadTexture(src) : null;
  if ( !texture || layer.destroyed ) return;
  const image = layer.addChildAt(new PIXI.Sprite(texture), 0), { x, y, width, height } = token._source;
  Object.assign(image, { x, y, width: width * size, height: height * size, alpha: 0.85 });
}

/**
 * The core took its selection tool, on the regions when the GM was on neither these nor the tokens: they have their layer and tool again (walls,
 * a zone they were about to draw). Not when something else was chosen meanwhile (runtime/trap-zones.mjs `drawTrapZone`, the GM's own click).
 */
function giveBack({ layer, tool }, held) {
  if ( !canvas.ready || !layer || (canvas.activeLayer !== held) || (ui.controls.tool?.name !== "select") ) return;
  if ( layer !== held ) layer.activate();   // another layer kept its tool; the walls' ones cannot be chosen by name (core 14.371: it reads the click)
  else if ( tool && (tool !== "select") ) layer.activate({ tool });
}

/**
 * GM: shows these zones around a token, and waits.
 * @param {TokenDocument} token   placed, or about to be (its place is set)
 * @param {object[]} pieces       core/trap-definition.mjs
 * @param {{ again?: boolean }} [options]  `again`: they replace those of a trap already placed
 * @returns {Promise<object[]|null>}  the pieces as they were turned; null: given up. With none this scene can have, nothing is asked.
 */
export async function confirmZones(token, pieces, { again=false }={}) {
  const possible = possibleZones(token, pieces), { x, y, width, height } = token._source, size = { width, height };
  if ( !possible.length ) return pieces;
  giveUpQuickZones();
  const square = token.parent.grid.size, level = token._source.level;
  const from = shown?.from ?? { layer: canvas.activeLayer, tool: ui.controls.tool?.name };
  const mine = { token, turns: 0, pieces: possible, drawn: [], from }, art = new PIXI.Container();
  let accepted = false, open = false, zones = null, bar = null, held = null;
  const draw = () => {
    zones?.destroy({ children: true });
    mine.pieces = turnPieces(possible, mine.turns, size);
    mine.drawn = mine.pieces.map(piece => drawn(token, piece));
    zones = art.addChild(trapPieceGraphics(mine.drawn, []));
  };
  // The core's own drawing of its placement (an orange edge, a handle) would pass for an effect area: the square is drawn here instead.
  const hold = ({ preview }) => { preview.renderable = false; return false; };
  const done = yes => { accepted = yes; canvas.regions._cancelPlacement?.(); };
  // Before the core, whose Escape closes the open windows first.
  const onKey = event => {
    if ( (event.key !== "Escape") || (shown !== mine) ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    done(false);
  };
  try {
    const placing = canvas.regions.placeRegion({ name: token.name, color: "#ffffff", displayMeasurements: false,
      shapes: [{ type: "rectangle", x, y, width: width * square, height: height * square }], ...(level ? { levels: [level] } : {}) },
    { create: false, onMove: hold, onRotate: () => false, preConfirm: () => false });   // gives up a placement already open
    open = true;
    held = canvas.activeLayer;
    shown = mine;
    art.eventMode = "none";
    canvas.interface.addChild(art);
    art.addChild(new PIXI.Graphics()).lineStyle(3, 0xffffff, 0.95).drawRect(x, y, width * square, height * square);
    draw();
    if ( !again ) drawImage(art, token).catch(err => log.warn(`trap ${token.name}: its image is not shown:`, err.message));
    bar = showBar(token, { again, turnable: haveDirection(possible, size), turn: () => { mine.turns++; draw(); }, done });
    window.addEventListener("keydown", onKey, true);
    await placing;
    open = false;
    return accepted ? turnPieces(pieces, mine.turns, size) : null;
  } finally {
    if ( open ) canvas.regions._cancelPlacement?.();   // it could not be shown: the mouse is not kept
    window.removeEventListener("keydown", onKey, true);
    bar?.remove();
    if ( shown === mine ) shown = null;
    if ( !art.destroyed ) art.destroy({ children: true });
    if ( !shown && held ) giveBack(from, held);
  }
}
