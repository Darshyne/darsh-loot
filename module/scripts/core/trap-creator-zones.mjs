/**
 * TRP-208, steps « what sets it off » and « whom it hits » of the « Create a trap » window: one shape for each, of those a trap token has
 * (core/trap-layouts.mjs), turned and lengthened; what the actor carries for them (core/trap-definition.mjs); the small grid that shows
 * both. Pure. A shape is `{ id, rotation, length }`; `single` is the token's own squares and `opener` whoever sets it off: no zone;
 * `kept` is a zone of the trap copied or changed that no card draws (core/trap-creator-source.mjs).
 * The trap is drawn as a token of one square, facing east: the zones are turned on the scene when it is placed (TRP-204).
 */
import { clampLength, layoutCells, layoutsFor, rotationsFor } from "./trap-layouts.mjs";
import { storedZones } from "./trap-definition.mjs";

/** The window's two parts, and what each is for the trap. */
export const ZONE_PARTS = Object.freeze({ trigger: "trigger", hits: "effect" });

/** The ready-made trap: set off by who steps on it, hits that creature. */
export const startZones = () => ({ trigger: shapeOf("single"), hits: shapeOf("opener") });

const shapeOf = id => ({ id, rotation: 0, length: clampLength(id) });

/** The shapes offered for a part, in display order: the trap window's, but the one drawn by hand (it needs a scene). */
export const shapesFor = part => layoutsFor("trapToken", 1, ZONE_PARTS[part]).filter(l => l.rule !== "custom");

const rotationsOf = id => rotationsFor(id, [0, 1, 2, 3]);

/**
 * One gesture on a part: a shape chosen (`trigger`, `hits`), its length (`triggerLength`), a turn (`triggerTurn`). Null when the field is
 * none of these; the same zones when it changes nothing.
 */
export function setZone(zones, field, value) {
  const [, part, what] = /^(trigger|hits)(Length|Turn)?$/.exec(field) ?? [];
  if ( !part ) return null;
  if ( zones.kept?.[part] === "later" ) return zones;   // never written over by this version
  if ( !what && (value === "kept") ) return (zones.kept?.[part] && (zones[part].id !== value)) ? { ...zones, [part]: { id: value, rotation: 0, length: null } } : zones;
  const now = zones[part], layout = shapesFor(part).find(l => l.id === (what ? now.id : value));
  let next = now;
  if ( layout && !what && (value !== now.id) ) next = shapeOf(value);
  if ( layout?.length && (what === "Length") ) next = { ...now, length: clampLength(now.id, value) };
  if ( layout?.rotates && (what === "Turn") ) next = { ...now, rotation: (now.rotation + 1) % rotationsOf(now.id).length };
  return ((next === now) || (next.length === now.length && next.id === now.id && next.rotation === now.rotation)) ? zones : { ...zones, [part]: next };
}

/** What its tokens are born with, once the shapes are in it. Nothing is written for the ready-made ones. */
export function trapWithZones(trap, zones) {
  const pieces = Object.entries(ZONE_PARTS).filter(([part]) => !["single", "opener"].includes(zones[part].id))
    .map(([part, role]) => ({ role, layout: { ...zones[part] } }));
  return { ...trap, ...(pieces.length ? { zones: storedZones(pieces) } : {}), ...((zones.hits.id === "single") ? { effectOn: "cells" } : {}) };
}

/** The squares of a part around the token's own, at 0,0. */
const cellsOf = ({ id, ...options }) => (["opener", "kept"].includes(id) ? [] : layoutCells(id, { carrier: "trapToken", ...options }).hit);

/**
 * The small grid: the token in the middle, as many squares on each side as the zones shown need.
 * @param {object} zones
 * @param {{ trigger: boolean, hits: boolean }} shown  the parts whose screen was reached
 * @returns {{ side: number, token: number, lines: number[], trigger: { x: number, y: number }[], hits: { x: number, y: number }[] }}  in squares
 */
export function zonesGrid(zones, shown) {
  const cells = Object.fromEntries(Object.keys(ZONE_PARTS).map(part => [part, shown[part] ? cellsOf(zones[part]) : []]));
  const reach = Math.max(1, ...Object.values(cells).flat().flatMap(c => [Math.abs(c.i), Math.abs(c.j)]));
  const place = list => list.map(({ i, j }) => ({ x: j + reach, y: i + reach }));
  const side = (2 * reach) + 1;
  return { side, token: reach, lines: Array.from({ length: side - 1 }, (_, k) => k + 1), trigger: place(cells.trigger), hits: place(cells.hits) };
}
