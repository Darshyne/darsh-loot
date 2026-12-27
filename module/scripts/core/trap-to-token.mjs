/**
 * TRP-154: what a zone trap becomes when the GM converts it into a trap token of section 12. Pure: the caller reads the zone (its handle,
 * adapter/trapped.mjs) and writes what this returns.
 *
 * Nothing is lost: every setting stored on the zone is on the token under the same name, and the few that mean nothing there are listed
 * in `ZONE_ONLY`, with where they went. A field added to a zone later is carried as well, without a change here.
 */
import { knownOf } from "./trap-token-state.mjs";

/** The zone's fields a token has no use for: its name (the token's own), its actor (the token's), its way to go off (always on entry: another is refused), what only a hazard has, the area of 0.16.0 (read once, long ago). */
export const ZONE_ONLY = Object.freeze(["label", "actor", "activation", "variant", "disarmable", "hazardHits", "effectRegion"]);

/**
 * What becomes of the trap's picture.
 *  - `"token"`: the origin the module made for it, found with its trigger: it becomes the token;
 *  - `"stays"`: any other origin (the GM's own, one something else uses, one with a detection of its own): it stays the trap's origin;
 *  - `"none"`: the trap has none.
 * For the last two the token gets « no image for the players »: they see what they saw.
 * @param {{ exists: boolean, ours: boolean, shared: boolean, like: boolean }} origin
 */
export function originFate({ exists=false, ours=false, shared=false, like=false }={}) {
  if ( !exists ) return "none";
  return (ours && !shared && like) ? "token" : "stays";
}

/**
 * Why this zone trap cannot be converted, or null (keys of `TrapToToken`). None can be forced: the trap would lose what makes it go off.
 * @param {{ activation?: string, actor: boolean, chosen: boolean, copy: boolean }} o   `copy`: a copy of a former token is still kept
 */
export function refusal({ activation="enter", chosen, actor, copy }) {
  if ( copy ) return "OldCopy";
  if ( activation !== "enter" ) return "Click";
  if ( !chosen ) return "NoTrap";
  return actor ? null : "ActorGone";
}

/**
 * The flags of the token (`flags.darsh-loot`).
 * @param {object} o
 * @param {object} o.system    the zone behavior's `system`, as stored
 * @param {object} [o.flags]   the behavior's `flags.darsh-loot`
 * @param {string} o.actor     the world actor whose token it is
 * @param {{ trigger: string, area: string, origin: string|null }} o.links   the elements that exist (uuids); `trigger`: the area itself
 *   when the zone has none of its own
 * @param {"token"|"stays"|"none"} o.fate   `originFate`
 * @param {boolean} o.masked   out of play, by its own mark or by its regions
 */
export function tokenFlags({ system, flags={}, actor, links, fate, masked }) {
  const kept = structuredClone(Object.fromEntries(Object.entries(system).filter(([key]) => !ZONE_ONLY.includes(key))));
  const stays = fate === "stays";
  const trap = { ...kept, enabled: true, masked, effectOn: "cells", triggerRegion: links.trigger, effectRegion: links.area, direction: null,
    destroyed: false, noImage: fate !== "token", eachRound: false, destructible: false,
    // With no origin beside it the token itself is found with the trigger: one thing to find. A separate detection is kept as it was.
    source: { ...(kept.source ?? {}), uuid: stays ? links.origin : null, likeTrigger: stays ? (kept.source?.likeTrigger === true) : true } };
  const known = knownOf(trap.hidden);
  const own = { trap, trapShown: known, trapObject: true, trapChecksFrom: actor };   // its DCs stand as they are: never read again from the actor's text
  if ( masked ) own.trapMaskWas = !known;
  if ( flags.tried ) own.trapTried = structuredClone(flags.tried);
  if ( flags.sourceTried ) own.sourceTried = structuredClone(flags.sourceTried);
  if ( flags.handout ) own.handout = structuredClone(flags.handout);
  return own;
}

/** What tells the trap is out of play until the zone is gone, whatever it was: written at the token's creation, taken back last. */
export const waiting = own => ({ ...own, trap: { ...own.trap, masked: true }, trapMaskWas: !own.trapShown });

/**
 * The token's place, size and look, taken from the picture the module had made.
 * @param {object} tile   the tile, as stored
 * @param {{ sizeX: number, sizeY: number }} grid
 */
export function pictureToken(tile, grid) {
  const { src, fit, scaleX, scaleY, tint, alphaThreshold, anchorX=0.5, anchorY=0.5 } = tile.texture;
  return {
    x: Math.round(tile.x - (tile.width * anchorX)), y: Math.round(tile.y - (tile.height * anchorY)),
    width: tile.width / grid.sizeX, height: tile.height / grid.sizeY, elevation: tile.elevation ?? 0, rotation: tile.rotation ?? 0,
    alpha: tile.alpha ?? 1, texture: { src, fit, scaleX, scaleY, tint, alphaThreshold }, ring: { enabled: false }
  };
}
