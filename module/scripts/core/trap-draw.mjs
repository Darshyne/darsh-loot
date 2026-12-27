/**
 * Lot 3c (TRP-21, TRP-86): what the permanent trap outline draws, by state, pure. runtime/highlight.mjs reads the traps of the scene
 * into the plain records below, and draws what this returns.
 *
 * - a spotted trigger or origin: red, solid (outline and light veil); with `concealedToo` (the GM holding the highlight key), what is
 *   still hidden, in mauve;
 * - the **effect area**: red as soon as the trigger **or** the origin is spotted, while the trap is armed (today it waited for the
 *   origin, and was orange). For whoever draws in red, it looks like the trigger: squares to avoid, one outline around them all (TRP-170);
 * - nothing for a disarmed trap; nothing for a trap out of play, except for the GM with the key;
 * - one place is drawn once: a solid outline wins over an effect line (a one-square trap, a trigger inside its area);
 * - `shape` says along what a region is drawn: `"own"`, its own polygons — the effect area, the origin, and a trigger creatures walk on, so that
 *   a player sees every square not to step on; `"image"`, the outline of its own image when it has one — a trigger that
 *   is an object (a trapped chest, a lever); never the image of another piece of the trap standing inside it. Before, any region holding an image was drawn as that image: a 2 × 2
 *   trigger and its effect area both shrank to the origin's image standing inside them (owner, 2026-12-26).
 * Whether the client sees the place (level, sight) is the caller's `visible` test.
 */

/** Red (a spotted trap) and mauve (still hidden: the GM only). */
export const TRAP_DRAW_COLORS = Object.freeze({ trap: 0xe0312b, concealed: 0x9d8cd6 });

/**
 * @typedef {object} TrapDrawState
 * @property {object|null} trigger        Its trigger region (null for a door: drawn apart).
 * @property {boolean} [walkedOn]         The trigger is a zone creatures walk on (not a trapped chest, nor something clicked).
 * @property {object|null} source         Its origin (a region, a tile, a token), when it has one of its own.
 * @property {object|null} effect         Its effect area.
 * @property {boolean} triggerKnown       The trigger is spotted.
 * @property {boolean} sourceKnown        The origin is spotted (false without an origin of its own).
 * @property {boolean} triggerConcealed   The trigger is still to discover.
 * @property {boolean} sourceConcealed    The origin is still to discover.
 * @property {boolean} armed              Armed now (core/traps.mjs `armedAt`).
 * @property {boolean} disarmed
 * @property {boolean} masked             Out of play (lot 1a, OBJ-30).
 */

/**
 * @param {TrapDrawState[]} traps
 * @param {{ concealedToo?: boolean, visible?: (place: object) => boolean }} [options]
 * @returns {{ place: object, color: number, style: "solid"|"effect", shape: "own"|"image" }[]}
 */
export function trapsToDraw(traps, { concealedToo=false, visible=() => true }={}) {
  const out = [];
  const add = (place, color, style, shape) => {
    if ( place && !out.some(o => o.place === place) && visible(place) ) out.push({ place, color, style, shape });
  };
  const shown = traps.filter(t => !t.disarmed && (!t.masked || concealedToo));
  for ( const t of shown ) {
    const own = t.walkedOn ? "own" : "image";
    if ( t.triggerKnown ) add(t.trigger, TRAP_DRAW_COLORS.trap, "solid", own);
    else if ( concealedToo && t.triggerConcealed ) add(t.trigger, TRAP_DRAW_COLORS.concealed, "solid", own);
    // The origin along its region too (owner, 2026-12-26: the player sees the region's square, as the GM does, not the image's
    // outline). An older origin that is a tile or a token has no region: it keeps its own outline (runtime/highlight.mjs).
    if ( t.sourceKnown ) add(t.source, TRAP_DRAW_COLORS.trap, "solid", "own");
    else if ( concealedToo && t.sourceConcealed ) add(t.source, TRAP_DRAW_COLORS.concealed, "solid", "own");
  }
  for ( const t of shown ) {
    if ( (t.triggerKnown || t.sourceKnown) && t.armed ) add(t.effect, TRAP_DRAW_COLORS.trap, "effect", "own");
  }
  return out;
}

/* ---- TRP-121, TRP-122: the GM's view, one colour per piece ---- */

/**
 * The colour of each piece on the GM's canvas: the trap window's (styles/darsh-loot.css `--dlo-section-trigger|source|area`) —
 * trigger red, origin purple, effect area orange (owner, 2026-12-26; fuchsia the same day, too close to the red). They are also the colours the module gives the regions it makes.
 */
export const TRAP_PIECE_COLORS = Object.freeze({ trigger: 0xe0312b, origin: 0x8e6fc8, area: 0xff9f1c });

/** A piece colour as the `#rrggbb` a Region document takes. */
export const pieceCss = role => `#${TRAP_PIECE_COLORS[role].toString(16).padStart(6, "0")}`;

/** TRP-128: how far inside its squares the origin's line goes when the trigger stands on the same ones (px). */
export const ORIGIN_INSET = 6;

/** Whether two places cover the same squares: the same corners, whatever their order (polygons: flat point lists). */
export function sameSquares(a, b) {
  const corners = polygons => polygons.flatMap(p => p.flatMap((v, i) => ((i % 2) ? [] : [`${Math.round(v)},${Math.round(p[i + 1])}`]))).sort().join(" ");
  return !!a?.length && (corners(a) === corners(b ?? []));
}

/** The same outline drawn `px` inside its box, around its centre; one too small for it is left as it is. */
export function insetPolygons(polygons, px=ORIGIN_INSET) {
  const span = axis => {
    const values = polygons.flatMap(p => p.filter((_, i) => (i % 2) === axis));
    const min = Math.min(...values), size = Math.max(...values) - min;
    return { middle: min + (size / 2), scale: (size - (2 * px)) / size };
  };
  const spans = [span(0), span(1)];
  if ( !spans.every(s => s.scale > 0) ) return polygons;
  return polygons.map(p => p.map((v, i) => { const s = spans[i % 2]; return s.middle + ((v - s.middle) * s.scale); }));
}

/**
 * TRP-128: a trap's origin region on the same squares as a trigger is drawn a little inside, so that both lines are seen side by side.
 * An origin that is a tile or a token keeps its own outline.
 */
export function insetOrigins(pieces, px=ORIGIN_INSET) {
  const triggers = pieces.filter(p => p.role === "trigger").map(p => p.polygons);
  return pieces.map(p => (((p.role === "origin") && (p.place?.documentName === "Region") && triggers.some(t => sameSquares(p.polygons, t)))
    ? { ...p, polygons: insetPolygons(p.polygons, px) } : p));
}

/**
 * TRP-170: names written on the scene never cover one another. Each box keeps its place unless it covers one placed before it: it then
 * goes past that one, up (or down, a name under its piece).
 * @param {{ x: number, y: number, width: number, height: number, down?: boolean }[]} boxes
 * @returns {{ x: number, y: number }[]}
 */
export function spreadLabels(boxes, gap=2) {
  const placed = [];
  for ( const box of boxes ) {
    const { x, width, height } = box;
    let y = box.y, hit;
    while ( (hit = placed.find(p => (x < p.x + p.width) && (p.x < x + width) && (y < p.y + p.height) && (p.y < y + height))) ) {
      y = box.down ? (hit.y + hit.height + gap) : (hit.y - height - gap);
    }
    placed.push({ x, y, width, height });
  }
  return placed.map(({ x, y }) => ({ x, y }));
}

/**
 * The colours the module gave an effect area before (orange at creation, dark red from the « Effect area » block, the two fuchsias
 * of TRP-122, too close to the trigger's red): a region still wearing one is repainted at the next « Save » of its trap; any other
 * colour is the GM's own and stays.
 */
export const FORMER_AREA_COLORS = Object.freeze(["#f08c2b", "#c62828", "#f02fb0", "#ff5ee0"]);

/**
 * The state the GM's line tells. The GM sees every piece of every trap, with no key held and in combat too (TRP-122, owner,
 * 2026-12-26): what the players see is a full line, what they do not is dashed, out of play is dashed and pale, disarmed is thin.
 * @param {{ known?: boolean, disarmed?: boolean, masked?: boolean }} piece
 * @returns {"spotted"|"hidden"|"masked"|"disarmed"}
 */
export function pieceState({ known=false, disarmed=false, masked=false }={}) {
  if ( disarmed ) return "disarmed";
  if ( masked ) return "masked";
  return known ? "spotted" : "hidden";
}

/**
 * What the GM's client draws of the traps (TRP-121, TRP-122): every piece of every trap, each in the colour of its role, the state
 * told by the line instead of the colour. The effect area is a thinner line, full while the players see it (trigger or origin
 * spotted, trap armed), dashed otherwise. Of a disarmed trap, its trigger alone (owner, 2026-12-26), never its origin nor its
 * area. A place is drawn once: a live piece wins over a disarmed trigger, and a place with two roles (a one-square trap, one
 * trap's area that is another's trigger) carries the second role as a `halo`. A hazard is one zone: its area.
 * TRP-123: the trap whose window is open (`edited`) shows its three pieces filled (state « edit »), whatever its state and
 * whichever layer the GM works on — the core only fills a region on its own layer.
 * @param {(TrapDrawState & { hazard?: boolean, edited?: boolean })[]} traps
 * @param {{ visible?: (place: object) => boolean }} [options]
 * @returns {{ place: object, role: "trigger"|"origin"|"area", state: "edit"|"spotted"|"hidden"|"masked"|"disarmed", style: "solid"|"effect",
 *   color: number, halo: number|null }[]}
 */
export function trapPiecesToDraw(traps, { visible=() => true }={}) {
  const out = [];
  const add = (place, role, state, style, also=null) => {
    if ( !place || !visible(place) ) return;
    const seen = out.find(o => o.place === place);
    if ( !seen ) out.push({ place, role, state, style, color: TRAP_PIECE_COLORS[role], halo: also ? TRAP_PIECE_COLORS[also] : null });
    else if ( (seen.role !== role) && (seen.halo === null) && (state !== "disarmed") ) seen.halo = TRAP_PIECE_COLORS[role];
  };
  for ( const t of traps.filter(t => t.edited) ) {
    if ( t.hazard ) add(t.trigger, "area", "edit", "solid");
    else add(t.trigger, "trigger", "edit", "solid", (t.effect && (t.effect === t.trigger)) ? "area" : null);
    add(t.source, "origin", "edit", "solid");
    add(t.effect, "area", "edit", "solid");
  }
  const live = traps.filter(t => !t.disarmed);
  for ( const t of live ) {
    const state = pieceState({ known: t.triggerKnown, masked: t.masked });
    if ( t.hazard ) add(t.trigger, "area", state, "solid");
    else add(t.trigger, "trigger", state, "solid", (t.effect && (t.effect === t.trigger)) ? "area" : null);
    add(t.source, "origin", pieceState({ known: t.sourceKnown, masked: t.masked }), "solid");
  }
  for ( const t of live ) {
    add(t.effect, "area", pieceState({ known: (t.triggerKnown || t.sourceKnown) && t.armed, masked: t.masked }), "effect");
  }
  for ( const t of traps ) {
    if ( t.disarmed ) add(t.trigger, "trigger", "disarmed", "solid");
  }
  return out;
}
