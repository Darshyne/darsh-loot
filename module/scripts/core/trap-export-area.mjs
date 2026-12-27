/**
 * Lot 4d, option A (owner, 2026-12-21: « A »): the area hit (lot 4b) travels in a trap file as its layout — `{ id, rotation, length }`,
 * nothing tied to a scene. A custom area drawn by hand does not travel (listed as left out). On import the layout is applied only when
 * the target's window offers it and nothing blocks it; « Save » draws it through lot 4b's `writeArea`, as a layout chosen by hand.
 * Pure. A file is untrusted: the id must be a known layout, the rotation a quarter-turn count, the length a whole number in bounds.
 */
import { layoutsFor, layoutRule, clampLength, LAYOUT_LENGTHS, MAX_LENGTH } from "./trap-layouts.mjs";
import { setDraftValue } from "./trap-draft.mjs";

/** Every layout a file may name: those of a zone, a container and a door, on a square grid; never « custom ». */
const KNOWN = new Set(["zone", "container", "door"].flatMap(c => layoutsFor(c, 1).map(l => l.id)).filter(id => id !== "custom"));

/** Is this a layout as a file may carry it? */
export function areaFits(area) {
  if ( !area || (typeof area !== "object") || Array.isArray(area) ) return false;
  if ( !KNOWN.has(area.id) ) return false;
  if ( !Number.isInteger(area.rotation) || (area.rotation < 0) || (area.rotation > 3) ) return false;
  if ( !LAYOUT_LENGTHS[area.id] ) return (area.length === null) || (area.length === undefined);
  return Number.isInteger(area.length) && (area.length >= 1) && (area.length <= MAX_LENGTH);
}

/**
 * The area as it goes into the file.
 * @param {{ id, rotation, length }|"custom"|null} area  the window's layout, « custom » for an area drawn by hand, null for none
 * @returns {{ area: object|null, left: boolean }}  `left`: a custom area, left out
 */
export function areaEntry(area) {
  if ( area === "custom" ) return { area: null, left: true };
  if ( !areaFits({ ...area, length: area?.length ?? null }) ) return { area: null, left: false };
  return { area: { id: area.id, rotation: area.rotation, length: LAYOUT_LENGTHS[area.id] ? area.length : null }, left: false };
}

/**
 * A file's area on a target window.
 * @param {*} fileArea   the file's `area` (untrusted)
 * @param {object} draft
 * @param {{ carrier: string, layouts: {id: string}[], rotations: number[], blocked: string|null }|null} info  the window's
 *   runtime/trap-area.mjs `areaInfo`
 * @returns {{ status: "set"|"notCarried"|"refused", area?: object, draft: object }}
 */
export function importArea(fileArea, draft, info) {
  if ( !areaFits(fileArea) ) return { status: "refused", draft };
  const { id } = fileArea;
  const rule = info?.layouts.find(l => l.id === id)?.rule ?? layoutRule(id);   // a trap token: « the square alone » writes no region
  if ( !info || !info.layouts.some(l => l.id === id) || (info.blocked && (rule === "region")) ) return { status: "notCarried", draft };
  const rotation = info.rotations.includes(fileArea.rotation) ? fileArea.rotation : info.rotations[0];
  const area = { id, rotation, length: LAYOUT_LENGTHS[id] ? clampLength(id, fileArea.length) : null };
  // As a thumbnail clicked (apps/trap-editor-area.mjs `chooseLayout`): an opener layout sets the effect mode and clears the effect
  // area; a region layout on a container or a door strikes the area, not the opener.
  let next = draft;
  if ( info.carrier === "trapToken" ) {
    if ( rule !== "region" ) next = setDraftValue(setDraftValue(next, "effectOn", rule), "effectRegion", null);
  }
  else if ( rule !== "region" ) next = setDraftValue(setDraftValue(next, "effectMode", id), "effectRegion", null);
  else if ( (info.carrier === "container") || (info.carrier === "door") ) next = setDraftValue(next, "effectMode", "opener");
  return { status: "set", area, draft: next };
}
