/**
 * Lot 4 (TRP-40): the carrier of a trap as the single trap window sees it — which of the five it is, the document it writes to, its
 * scene, and its settings read into a draft (core/trap-draft.mjs). Also what the window lists: the DMG 2024 traps (by their pack
 * index, never their text), the activities of a trap actor, the party level that picks a DMG trap's band (TRP-62).
 */
import { MODULE_ID, log } from "../shared.mjs";
import { toDraft, prototypeSystem } from "../core/trap-draft.mjs";
import { isTrapCreatureType, targetsLevel, pickTier, tierRange } from "../core/traps.mjs";
import { TRAP_ZONE } from "./trap-behavior.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { isDoorWall, isTrapActor } from "./trapped.mjs";
import { trapLevelOf } from "./dnd5e.mjs";
import { isDmgTrapActor } from "../core/dmg-traps.mjs";

/** The premium module whose actors are the DMG 2024 traps (read by identifier only). */
const DMG = "dnd-dungeon-masters-guide";

const flagOf = (source, key) => source?.flags?.[MODULE_ID]?.[key] ?? null;

/** A trap actor by its own nature (a DMG « Trap » NPC), whatever its prototype says. */
const trapByNature = actor => (actor?.type === "npc") && isTrapCreatureType(actor.system?.details?.type);

/**
 * The carrier of a trap, or null if this document cannot carry one.
 * @param {foundry.abstract.Document} doc  a « DAS · Trap » or « DAS · Container » behavior, a door wall, a token, or an actor (its
 *   prototype token)
 * @returns {{ kind: string, doc, target, scene, actor: Actor|null, draft: object }|null}  `target`: the document written (the actor
 *   for a prototype)
 */
export function carrierOf(doc) {
  if ( !doc ) return null;
  const name = doc.documentName;
  if ( (name === "RegionBehavior") && (doc.type === TRAP_ZONE) ) {
    return carrier("zone", doc, doc.region?.parent, toDraft("zone", doc._source.system, { handout: flagOf(doc._source, "handout") }));
  }
  if ( (name === "RegionBehavior") && (doc.type === CONTAINER_TYPE) ) {
    return carrier("container", doc, doc.region?.parent, toDraft("container", doc._source.system?.trap));
  }
  if ( isDoorWall(doc) ) {
    return carrier("door", doc, doc.parent, toDraft("door", doc.getFlag(MODULE_ID, "trap"), { handout: doc.getFlag(MODULE_ID, "handout") }));
  }
  if ( (name === "Token") && (doc.actor?.type === "npc") ) {
    return carrier("token", doc, doc.parent, toDraft("token", doc.getFlag(MODULE_ID, "trap"), { handout: doc.getFlag(MODULE_ID, "handout"),
      enabled: isTrapActor(doc.actor) }), doc.actor);
  }
  if ( (name === "Actor") && (doc.type === "npc") ) {
    return carrier("prototype", doc, null, toDraft("prototype", doc.prototypeToken?.flags?.[MODULE_ID]?.trap, { enabled: trapByNature(doc) }), doc);
  }
  return null;
}

function carrier(kind, doc, scene, draft, actor=null) {
  return { kind, doc, target: doc, scene: scene ?? null, actor, draft };
}

/** The DMG 2024 traps of the installed premium module: `{ uuid, name }`, sorted by name; empty without the module. */
export async function dmgTraps() {
  const out = [];
  for ( const pack of game.packs ) {
    if ( (pack.metadata.packageName !== DMG) || (pack.documentName !== "Actor") ) continue;
    const index = await pack.getIndex({ fields: ["system.details.type"] });
    for ( const entry of index ) if ( isTrapCreatureType(entry.system?.details?.type) ) out.push({ uuid: entry.uuid, name: entry.name });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * Lot 5 (TRP-45): what a drop must know of an actor without waiting (Foundry's `dropCanvasData` is synchronous). The actor packs
 * of the DMG and of the world are indexed once with these fields at `ready`, at the GM's; another compendium's actor stays unknown
 * (dropped, it gives a token as before — accepted limit).
 */
const DROP_INDEX_FIELDS = ["system.details.type", `prototypeToken.flags.${MODULE_ID}.trap`];

export async function warmTrapActorIndex() {
  for ( const pack of game.packs ) {
    if ( pack.documentName !== "Actor" ) continue;
    if ( (pack.metadata.packageName !== DMG) && (pack.metadata.packageType !== "world") ) continue;
    await pack.getIndex({ fields: DROP_INDEX_FIELDS });
  }
}

/**
 * An actor's drop facts, read synchronously: is it a trap actor, and its prototype token's trap settings as a new trap's `system`.
 * @param {string} uuid
 * @returns {{ trap: boolean, system: object|null }|null}  null when unknown (not loaded, not indexed)
 */
export function actorDropFacts(uuid) {
  const doc = fromUuidSync(uuid, { strict: false });
  if ( !doc ) return isDmgTrapActor(uuid) ? { trap: true, system: null } : null;
  const pack = uuid.startsWith("Compendium.") ? game.packs.get(uuid.split(".").slice(1, 3).join(".")) : null;
  if ( pack && (pack.metadata.packageName !== DMG) && (pack.metadata.packageType !== "world") ) return null;
  // An index entry without the creature type (a drop before the index is warmed): indexed again for the next drop; meanwhile a DMG
  // trap actor is known by its id, another stays unknown (a token, as before).
  if ( pack && !foundry.utils.hasProperty(doc, "system.details.type") ) {
    pack.getIndex({ fields: DROP_INDEX_FIELDS }).catch(err => log.warn("trap drop: actor index:", err.message));
    return isDmgTrapActor(uuid) ? { trap: true, system: null } : null;
  }
  return { trap: isTrapActor(doc), system: prototypeSystem(doc.prototypeToken?.flags?.[MODULE_ID]?.trap) };
}

/** Is this actor (UUID) one of the DMG's? */
export const isDmgActor = uuid => (typeof uuid === "string") && uuid.startsWith(`Compendium.${DMG}.`);

/**
 * The activities of a trap actor, by name: `{ id, label, name }` (the item's name in front when the actor has several items).
 * @param {Actor|null} actor
 */
export function activitiesOf(actor) {
  const items = (actor?.items?.contents ?? []).filter(i => i.system.activities?.size);
  return items.flatMap(item => item.system.activities.contents.map(a => ({ id: a.id, name: a.name || item.name,
    label: (items.length > 1) ? `${item.name} — ${a.name || item.name}` : (a.name || item.name) })));
}

/**
 * TRP-175: is there anything to choose among what this actor launches? One activity: nothing. Several with level bands: the « Power »,
 * which adapts to the party. Several without: which one, the sheet's first by default.
 * @param {{ id: string, name: string }[]} activities   `activitiesOf`
 * @param {string} chosen   the draft's activity: one the actor no longer has stays shown, to be replaced
 * @returns {"tiers"|"list"|null}
 */
export function strikeChoice(activities, chosen="") {
  const gone = !!chosen && !activities.some(a => a.id === chosen);
  if ( (activities.length < 2) && !gone ) return null;
  return activities.some(a => tierRange(a.name)) ? "tiers" : "list";
}

/**
 * The band an automatic « Power » takes today (TRP-62): the highest player character on the scene, its level, and the band of the
 * activity that level picks. Null when the actor has no banded activity or the scene no player character.
 * @returns {{ level: number, min: number, max: number }|null}
 */
export function autoBand(actor, scene) {
  const activities = activitiesOf(actor);
  const pcs = (scene?.tokens ?? []).filter(t => t.actor?.hasPlayerOwner && (t.actor.type === "character")).map(t => trapLevelOf(t.actor));
  const level = targetsLevel(pcs);
  const id = pickTier(activities, level);
  const range = tierRange(activities.find(a => a.id === id)?.name);
  return range ? { level, ...range } : null;
}
