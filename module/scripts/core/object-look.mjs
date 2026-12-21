/**
 * Lot 1b (OBJ-19 to OBJ-25): how an object on the ground looks to one viewer — its shape (rounded card, the image's own outline,
 * or the plain image), the colour of its outline and its pictogram. Pure: the caller says what the object is, what this client
 * knows of its trap, and the switches; runtime/object-look.mjs draws the answer.
 *
 * Secrecy (OBJ-21): a player's answer depends only on what the table has spotted (`trap.state`), and never carries the GM's
 * « to discover » pictogram; an unspotted trap gives a player exactly the look of the same object without a trap.
 */

/** What an object is: a ground pile, a container (chest, map image of a chest), a trap's own image, any other zone's image. */
export const OBJECT_KINDS = Object.freeze({ pile: "pile", container: "container", trap: "trap", zone: "zone" });

/** The colour keys the GM may change (OBJ-24), and their original values (OBJ-19). */
export const DEFAULT_COLORS = Object.freeze({ pile: "#9be37a", container: "#e0b23c", trap: "#e0312b", disarmed: "#f08c2b" });
export const COLOR_KEYS = Object.freeze(Object.keys(DEFAULT_COLORS));

/** Pictograms (OBJ-21, OBJ-22, TRP-53): Font Awesome solid glyphs, drawn on a small dark badge. */
export const PICTOS = Object.freeze({
  concealed: "\uf070",   // eye-slash: a trap still to discover (GM only)
  spotted: "\uf071",     // triangle-exclamation: a spotted trap
  disarmed: "\uf05e",    // ban: disarmed, or spent and never rearming
  hazard: "\uf780"       // biohazard: a hazard (always spotted)
});

/** Shapes: the rounded card, the image's own outline, or the image untouched. */
export const SHAPES = Object.freeze({ card: "card", follow: "follow", plain: "plain" });

/** Owner, 2026-12-21 (lot 1b, point 2): pictograms still show when the world's outlines are off. */
export const PICTOS_WHEN_OFF = true;

const HEX = /^#[0-9a-f]{6}$/i;

/** The world's colours: each valid `#rrggbb` the GM chose, the original colour otherwise. */
export function normalizeColors(raw) {
  const out = { ...DEFAULT_COLORS };
  for ( const key of COLOR_KEYS ) {
    const v = raw?.[key];
    if ( (typeof v === "string") && HEX.test(v) ) out[key] = v.toLowerCase();
  }
  return out;
}

/**
 * The state of a trap as this client may know it (OBJ-21). A player is shown « disarmed » (orange) only for a trap the table
 * knows — spotted, or gone off in play, which marks it found (TRP-27); a trap disarmed by the GM that nobody ever found tells a
 * player nothing. The GM always sees the true state.
 * @param {object} t
 * @param {boolean} t.spotted   found, or never hidden — whatever its disarmed state (adapter/object-look.mjs)
 * @param {boolean} t.disarmed  disarmed, or spent and never rearming (core/traps.mjs writes `disarmed` then)
 * @param {boolean} [isGM]
 * @returns {"known"|"disarmed"|"concealed"}
 */
export function trapState({ spotted=false, disarmed=false }={}, isGM=false) {
  if ( disarmed ) return (spotted || isGM) ? "disarmed" : "concealed";
  return spotted ? "known" : "concealed";
}

/**
 * The traps of an object as this client sees them: a player's list loses the traps out of play (masked) first.
 * @param {{ spotted: boolean, disarmed: boolean, hazard?: boolean, masked?: boolean, image?: boolean }[]} raw
 *   `image`: the trap's own image is this tile (its origin, or the image of its zone)
 * @param {boolean} isGM
 */
export function viewTraps(raw, isGM=false) {
  return (raw ?? []).filter(t => t && (isGM || !t.masked))
    .map(t => ({ state: trapState(t, isGM), hazard: !!t.hazard, masked: !!t.masked, image: !!t.image }));
}

/**
 * What a tile is whatever the viewer (OBJ-19): a pile, a container, another zone's image, or nothing yet. A trap's own behaviors
 * (its zone, its relay) give no kind here: whether the tile is a trap's image is decided per viewer (`objectKind`), so the image
 * of a trap out of play is nothing of ours for a player.
 * @param {{ pile?: boolean, behaviors?: ("container"|"trap"|"zone")[] }} o  the module's behaviors of the regions linked to the tile
 */
export function baseKind({ pile=false, behaviors=[] }={}) {
  if ( pile ) return OBJECT_KINDS.pile;
  if ( behaviors.includes("container") ) return OBJECT_KINDS.container;
  if ( behaviors.includes("zone") ) return OBJECT_KINDS.zone;
  return null;
}

/**
 * What the object is for this client (OBJ-19): a pile or a container stays one; otherwise a trap's own image when one of the
 * traps it sees has it for image, otherwise another zone's image, otherwise nothing of ours.
 * @param {string|null} base  OBJECT_KINDS.pile, .container, .zone, or null
 * @param {{ image: boolean }[]} traps  viewTraps' answer
 */
export function objectKind(base, traps) {
  if ( (base === OBJECT_KINDS.pile) || (base === OBJECT_KINDS.container) ) return base;
  if ( (traps ?? []).some(t => t.image) ) return OBJECT_KINDS.trap;
  return base ?? null;
}

/**
 * One object may carry several traps (a chest's own trap, a trap whose origin is its image…): the one state this client shows.
 * A spotted trap wins; then, for the GM only, one still to discover; then a disarmed one. A player's list loses its masked traps
 * first, so what a player is shown never depends on a trap out of play.
 * @param {{ state: string, hazard?: boolean, masked?: boolean }[]} traps
 * @param {boolean} isGM
 * @returns {{ state: string, hazard: boolean, masked: boolean }|null}
 */
export function mergeTraps(traps, isGM=false) {
  const list = (traps ?? []).filter(t => t && (isGM || !t.masked));
  const pick = state => list.find(t => (t.state === state) && !t.masked) ?? list.find(t => t.state === state);
  const order = isGM ? ["known", "concealed", "disarmed"] : ["known", "disarmed", "concealed"];
  for ( const state of order ) {
    const t = pick(state);
    if ( t ) return { state, hazard: !!t.hazard, masked: !!t.masked };
  }
  return null;
}

/**
 * The look of one object for this client.
 * @param {object} o
 * @param {string} o.kind                 OBJECT_KINDS
 * @param {boolean} [o.placed]            placed by the module (pile, dropped chest): a card by default; else a map image (follow)
 * @param {{ state: string, hazard?: boolean, masked?: boolean }|null} [o.trap]  its trap, if any
 * @param {boolean} [o.isGM]
 * @param {boolean} [o.outlines]          the world setting (OBJ-25)
 * @param {boolean} [o.legacyPlain]       the world had the pile card off before lot 1b: plain icons while outlines are off
 * @param {boolean} [o.outlineOff]        the GM switched this object's outline off (OBJ-23)
 * @param {string|null} [o.shape]         the GM's shape for this object (OBJ-20), null: the default
 * @param {object} [o.colors]             the world's colours (normalizeColors)
 * @returns {{ shape: string, stroke: string|null, picto: string|null }}
 */
export function objectLook({ kind, placed=false, trap=null, isGM=false, outlines=true, legacyPlain=false, outlineOff=false,
  shape=null, colors=DEFAULT_COLORS }={}) {
  const palette = normalizeColors(colors);
  // A masked trap (out of play) does not exist for players; an unspotted one tells them nothing.
  const t = (trap && (isGM || !trap.masked)) ? trap : null;
  const base = (kind === OBJECT_KINDS.zone) ? null : kind;
  let colorKey = base, picto = null;
  if ( t?.state === "known" ) {
    colorKey = "trap";
    picto = t.hazard ? "hazard" : "spotted";
  } else if ( t?.state === "disarmed" ) {
    colorKey = "disarmed";
    picto = "disarmed";
  } else if ( t?.state === "concealed" ) {
    if ( isGM ) picto = "concealed";
    else if ( kind === OBJECT_KINDS.trap ) colorKey = null;
  }

  // The coloured line: world on and object on; an object switched off still shows a spotted trap in red (TRAPS.md, Questions).
  let stroke = null;
  if ( outlines && colorKey ) {
    if ( !outlineOff ) stroke = palette[colorKey];
    else if ( t?.state === "known" ) stroke = palette.trap;
  }
  if ( !outlines && !PICTOS_WHEN_OFF ) picto = null;

  // The shape: a card for what the module places, the image's outline for a map image, unless the GM chose otherwise.
  const wanted = Object.values(SHAPES).includes(shape) && (shape !== SHAPES.plain) ? shape : (placed ? SHAPES.card : SHAPES.follow);
  let finalShape = outlines ? wanted : (placed ? SHAPES.card : SHAPES.plain);
  if ( !outlines && legacyPlain ) finalShape = SHAPES.plain;
  // Following the image with nothing to draw on it is the image itself.
  if ( (finalShape === SHAPES.follow) && !stroke && !picto ) finalShape = SHAPES.plain;
  return { shape: finalShape, stroke, picto };
}

/** Pile frame values of the setting lot 1b replaces (OBJ-25). */
export const LEGACY_PILE_FRAME = Object.freeze({ off: "off", rounded: "rounded", gold: "gold" });

/**
 * OBJ-25: the world's outlines from what is stored. `outlines` wins once stored; before that, the old pile card setting says it
 * (gold → on; rounded or off → off); a world that never touched either gets the default, on. Nothing is ever written for it: the
 * answer is the setting's default (runtime/settings.mjs).
 * @param {{ outlines?: boolean, pileFrame?: string }} stored  only the values really stored in the world (undefined otherwise)
 * @returns {{ outlines: boolean, legacyPlain: boolean }}
 */
export function outlinesFromStored({ outlines, pileFrame }={}) {
  const known = Object.values(LEGACY_PILE_FRAME).includes(pileFrame) ? pileFrame : undefined;
  const legacyPlain = known === LEGACY_PILE_FRAME.off;
  if ( typeof outlines === "boolean" ) return { outlines, legacyPlain };
  if ( known === undefined ) return { outlines: true, legacyPlain: false };
  return { outlines: known === LEGACY_PILE_FRAME.gold, legacyPlain };
}
