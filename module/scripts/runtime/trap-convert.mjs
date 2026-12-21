/**
 * Lot 5d (TRP-52, TRP-57, TRP-102, TRP-106): the GM replaces one trap token with a zone trap. What it becomes: core/trap-convert.mjs;
 * the copy kept: adapter/trap-backup.mjs; the way back: runtime/trap-convert-back.mjs.
 *
 * Exactly one trap works at any time that lasts: the copy is written first, marked « under way »; the zone trap is made switched off
 * (`disabled`, so adapter/trapped.mjs does not see it), and switched on only once the token is gone; the mark is removed last. A step
 * that fails, or a reload in the middle, ends on the same way back, which puts the token back and removes what was made.
 *
 * Nothing goes in the layers' Ctrl+Z history (`isUndo`): an undo would bring the token back beside its zone trap.
 * A GM's gesture the players do not see: a notification to the GM, no sound.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { trapHandle, trapMasked, autoRegionOf } from "../adapter/trapped.mjs";
import { describeTrap, trapsOfElement } from "../adapter/trap-group.mjs";
import { writeTrapBackup, markTrapBackup } from "../adapter/trap-backup.mjs";
import { convertTrapToken } from "../core/trap-convert.mjs";
import { confirmConvert } from "../apps/trap-convert-dialog.mjs";
import { focusOpenTrapEditor } from "./trap-editor.mjs";
import { syncTrapParts } from "./hidden.mjs";
import { tellForced } from "./force.mjs";
import { WRITE, check, combatGate, putTokenBack, retargetLevers } from "./trap-convert-back.mjs";

const FLAGS = `flags.${MODULE_ID}`;

/** The chosen activity is not on the world actor (it was added to the token's own copy only). */
const lacksActivity = (actor, id) => !!id && !actor.items.some(i => i.system.activities?.get?.(id));

/** Everything the conversion needs, read from the token as it is now. Throws with a reason the GM can read. */
export function readTrapToken(token) {
  const h = trapHandle(token);
  if ( h?.kind !== "token" ) throw new Error(loc("TrapConvert.NotATrap"));
  const auto = autoRegionOf(token);
  if ( !auto ) throw new Error(loc("TrapConvert.NoRegion"));
  const actor = game.actors.get(token.actorId);
  if ( !actor ) throw new Error(loc("TrapConvert.NoActor"));
  const s = token._source;
  const { width, height } = token.getSize();
  const flags = s.flags?.[MODULE_ID] ?? {};
  const area = (h.effectRegion && (h.effectRegion !== auto)) ? h.effectRegion : null;
  const trigger = (h.triggerRegion && (h.triggerRegion !== auto)) ? h.triggerRegion : null;
  const origin = (h.source.doc && (h.source.doc !== token)) ? h.source.doc : null;
  const plan = convertTrapToken({
    raw: flags.trap, flags, actor: actor.uuid, delta: s.delta ?? null, masked: trapMasked(h),
    token: { name: token.name, hidden: s.hidden, center: { x: s.x + (width / 2), y: s.y + (height / 2) }, width, height, elevation: s.elevation,
      level: s.level, rotation: s.rotation, lockRotation: s.lockRotation, alpha: s.alpha, texture: s.texture, ring: s.ring },
    links: { auto: auto.uuid, trigger: trigger?.uuid ?? null, area: area?.uuid ?? null, origin: origin?.uuid ?? null },
    areaHidden: area?.hidden === true, areaShared: !!area && trapsOfElement(area).some(t => t.uuid !== h.uuid),
    activityMissing: lacksActivity(actor, h.trap.activity)
  });
  // Its own named elements: put back with the token, made again if they went with the converted trap.
  const named = describeTrap(h).elements.map(e => fromUuidSync(e.uuid, { strict: false }))
    .filter(d => ["Region", "Tile"].includes(d?.documentName) && (d !== auto));
  return { h, auto, area, trigger, plan, named: [...new Set(named)] };
}

/** A new region of the named area's shape, when that area cannot carry the trap itself (TRP-106). */
function areaCopy(area, id, masked) {
  const { name, color, shapes, levels, elevation, visibility } = area.toObject();
  return { _id: id, name, color, shapes, levels, elevation, visibility, hidden: masked, flags: { [MODULE_ID]: { createdTrap: true } } };
}

/** The image, the area's copy if any, and the zone trap, switched off. Returns `{ region, behavior, tile }`. */
async function makeZone(scene, { area, plan }, ids) {
  let tile = null;
  if ( plan.tile ) [tile] = await scene.createEmbeddedDocuments("Tile", [{ _id: ids.tile, ...plan.tile }], WRITE({ keepId: true }));
  if ( ids.area ) await scene.createEmbeddedDocuments("Region", [areaCopy(area, ids.area, plan.masked)], WRITE({ keepId: true }));
  const region = scene.regions.get(ids.region);
  const system = foundry.utils.deepClone(plan.behavior.system);
  if ( tile ) system.source.uuid = tile.uuid;
  const [behavior] = await region.createEmbeddedDocuments("RegionBehavior",
    [{ _id: ids.trap, type: TRAP_ZONE, name: plan.behavior.name, disabled: true, system, flags: plan.behavior.flags }], WRITE({ keepId: true }));
  check(behavior && (tile || !plan.tile));
  return { region, behavior, tile };
}

/**
 * A token out of play by its own mark alone: the regions of its zone trap, which has no such mark, are hidden. Written while the token
 * is still the trap: the sync this starts must find one, or it would show players a named image that is still to discover.
 */
async function hideRegions(scene, { region }, { trigger, auto, plan }) {
  if ( !plan.masked ) return;
  const shown = [...new Set([region, trigger ?? auto])].filter(r => !r.hidden);
  for ( const r of shown ) await r.update({ hidden: true }, WRITE({ dloTrapMask: true }));
  if ( shown.length && game.users.activeGM?.isSelf ) await syncTrapParts(scene);
}

/** The zone trap takes over, the token being gone. No sync of the scene may run until it is switched on (see `hideRegions`). */
async function switchOn({ behavior, tile }, { plan }) {
  // A sync of the scene may have run while the image was no trap's origin yet: it keeps no memo then (adapter/trap-origin.mjs).
  if ( tile && (tile.getFlag(MODULE_ID, "concealedTile") === undefined) ) {
    await tile.update({ hidden: true, [`${FLAGS}.concealedTile`]: plan.tile.flags[MODULE_ID].concealedTile }, WRITE());
  }
  await behavior.update({ disabled: false }, WRITE());
  check(!behavior.disabled);
}

/** Writes the conversion. A failure puts the token back (`putTokenBack`); returns the zone trap's behavior. */
export async function convertToken(token) {
  const scene = token.parent;
  const read = readTrapToken(token);
  const { auto, area, plan, named } = read;
  const from = token.uuid;
  const ids = { trap: foundry.utils.randomID(), tile: plan.tile ? foundry.utils.randomID() : null,
    area: (plan.links.area === "copy") ? foundry.utils.randomID() : null };
  ids.region = { auto: auto.id, named: area?.id, copy: ids.area }[plan.links.area];
  return operation({ label: loc("TrapConvert.Label", { name: token.name }), journal: false }, async op => {
    // The one undo of the whole gesture: whatever was written after the copy, the way back finds and removes it.
    await writeTrapBackup(token, ids.trap, { region: auto, made: ids, named, pending: game.user.id });
    op.did(loc("TrapConvert.DidCopy"), () => putTokenBack(scene, ids.trap));
    const zone = await makeZone(scene, read, ids);
    op.did(loc("TrapConvert.DidZone"), () => {});
    await retargetLevers(from, zone.behavior.uuid);
    await hideRegions(scene, zone, read);
    await token.delete(WRITE());
    check(!scene.tokens.has(token.id));
    op.did(loc("TrapConvert.DidToken"), () => {});
    await switchOn(zone, read);
    if ( plan.links.keepsAuto ) await auto.update({ [`${FLAGS}.-=trapToken`]: null }, WRITE());
    else await auto.delete(WRITE());
    await markTrapBackup(scene, ids.trap, null);
    return zone.behavior;
  });
}

/** The GM's gesture: checks, combat (refused, forceable), window, conversion. Resolves to the zone trap, or null. */
export async function askConvert(token) {
  if ( !game.user.isGM ) return null;
  try {
    if ( focusOpenTrapEditor(token) ) throw new Error(loc("TrapConvert.WindowOpen"));
    const { plan } = readTrapToken(token);
    const gate = await combatGate(token.parent);
    if ( !gate.go || !(await confirmConvert({ name: token.name, notCarried: plan.notCarried })) ) return null;
    const { name, parent: scene } = token;
    const behavior = await convertToken(token);
    if ( game.users.activeGM?.isSelf ) await syncTrapParts(scene);
    tellForced(game.user, loc("TrapConvert.Label", { name }), gate.reason, { gm: true });
    log.info(`trap token ${name}: replaced by the zone trap ${behavior.uuid}`);
    ui.notifications.info(loc("TrapConvert.Done", { name: foundry.utils.escapeHTML(name) }));
    return behavior;
  } catch(err) {
    log.warn("trap token conversion:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return null;
  }
}

/** The GM's right-click entry on a trap token (runtime/trap-mask.mjs `trapGroupEntries`). */
export const convertEntries = h => ((h.kind === "token")
  ? [{ icon: "fa-solid fa-right-left", label: loc("TrapConvert.Menu"), run: () => askConvert(h.token) }] : []);
