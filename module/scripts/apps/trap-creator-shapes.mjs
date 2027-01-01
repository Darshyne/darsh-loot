/** TRP-208: what the two screens of drawn shapes and the small grid of the « Create a trap » window show (core/trap-creator-zones.mjs holds the rules). */
import { loc } from "../shared.mjs";
import { layoutThumb } from "../core/trap-layouts.mjs";
import { shapesFor, zonesGrid } from "../core/trap-creator-zones.mjs";
import { CREATOR_STEPS } from "../core/trap-creator.mjs";
import { LAYOUT_LABELS, LENGTH_UNITS } from "./trap-editor-area.mjs";

/** A trap's own words for the two answers that draw no zone. */
const OWN = { single: "TrapCreator.Shape.single", opener: "TrapCreator.Shape.opener" };

/** The drawing of a card, in pixels: a very long shape is drawn without lines between its squares. */
const THUMB = { width: 66, height: 60, lined: 14 };

/** A shape's name, with its length. */
export const shapeName = ({ id, length }) => loc(OWN[id] ?? LAYOUT_LABELS[id], { n: length ?? "" });

function cardOf(layout, now) {
  const on = layout.id === now.id, shape = on ? now : { id: layout.id, rotation: 0, length: layout.length?.default };
  const thumb = (layout.id === "opener") ? null : layoutThumb(layout.id, { carrier: "trapToken", ...shape });
  const most = thumb ? Math.max(thumb.cols, thumb.cells.length / thumb.cols) : 0, fine = most > THUMB.lined;
  const size = fine ? (THUMB.height / most).toFixed(2) : Math.min(12, Math.floor((thumb ? THUMB.height : 0) / (most || 1)) - 1);
  return { id: layout.id, on, label: shapeName(shape), thumb, size, fine };
}

/** The screen of one part, or null on another screen. */
export function shapesContext(zones, part) {
  if ( !zones[part] ) return null;
  const now = zones[part], layouts = shapesFor(part), { rotates, length } = layouts.find(l => l.id === now.id);
  const lengths = length && Object.fromEntries(Array.from({ length: length.max - length.min + 1 }, (_, k) => [length.min + k, String(length.min + k)]));
  return { part, cards: layouts.map(l => cardOf(l, now)), rotates, lengths, length: now.length, unit: length ? loc(LENGTH_UNITS[now.id]) : "",
    turned: loc((now.id === "tile") ? "TrapCreator.Shape.TurnsAround" : "TrapCreator.Shape.Turns"),
    still: (rotates || length) ? "" : loc((now.id === "opener") ? "TrapCreator.Shape.openerHint" : "TrapCreator.Shape.Still") };
}

/** The small grid, each zone from the screen that asks for it on. */
export function gridContext(zones, seen) {
  const shown = { trigger: seen >= CREATOR_STEPS.indexOf("trigger"), hits: seen >= CREATOR_STEPS.indexOf("hits") };
  const grid = zonesGrid(zones, shown);
  return { ...grid, keys: { trigger: !!grid.trigger.length, hits: !!grid.hits.length } };
}
