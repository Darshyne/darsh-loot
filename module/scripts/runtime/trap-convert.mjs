/**
 * Lot 5d (TRP-52, TRP-57, TRP-102, TRP-106): the GM replaces one trap token with a zone trap. What it becomes: core/trap-convert.mjs;
 * the copy kept: adapter/trap-backup.mjs; the way back: runtime/trap-convert-back.mjs.
 *
 * Exactly one trap works at any time that lasts: the copy is written first, marked « under way »; the zone trap is made switched off
 * (`disabled`, so adapter/trapped.mjs does not see it), and switched on only once the token is gone; the mark is removed last. A step
 * that fails, or a reload in the middle, ends on the same way back, which puts the token back and removes what was made. The token is
 * never deleted without a copy read back from the scene, and nothing that was there is changed before that but its levers and the
 * regions attached to it, detached: the core would delete them with it.
 *
 * Nothing goes in the layers' Ctrl+Z history (`isUndo`): an undo would bring the token back beside its zone trap.
 * A GM's gesture the players do not see: a notification to the GM, no sound.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { trapHandle, trapMasked, autoRegionOf } from "../adapter/trapped.mjs";
import { carriesObject } from "../adapter/trap-origin.mjs";
import { describeTrap, trapsOfElement } from "../adapter/trap-group.mjs";
import { writeTrapBackup, readTrapBackup } from "../adapter/trap-backup.mjs";
import { convertTrapToken } from "../core/trap-convert.mjs";
import { confirmConvert } from "../apps/trap-convert-dialog.mjs";
import { syncTrapParts } from "./concealed-regions.mjs";
import { tellForced } from "./force.mjs";
import { combatGate, settingsWindow, putTokenBack } from "./trap-convert-back.mjs";
import { WRITE, sure, make, remove, mark, dropCopy, retargetLevers, attachedRegions, detachRegions, asleep, rivalCopy } from "./trap-convert-writes.mjs";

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
  if ( rivalCopy(token.parent, null, token.id, copy => copy.pending) ) throw new Error(loc("TrapConvert.UnderWay"));
  const attached = attachedRegions(token), slept = attached.filter(asleep);
  const s = token._source;
  const { width, height } = token.getSize();
  const flags = s.flags?.[MODULE_ID] ?? {};
  const area = (h.effectRegion && (h.effectRegion !== auto)) ? h.effectRegion : null;
  const trigger = (h.triggerRegion && (h.triggerRegion !== auto)) ? h.triggerRegion : null;
  const shared = !!area && trapsOfElement(area).some(t => t.uuid !== h.uuid);
  const origin = (h.source.doc && (h.source.doc !== token)) ? h.source.doc : null;
  // A sleeping region will be hidden: one that a trap works through, or that carries an object, would go out of play with it. This
  // trap's own area can be copied instead.
  const used = slept.find(r => carriesObject(r) || trapsOfElement(r).some(t => (t.uuid !== h.uuid) || (r !== area) || (r === trigger)));
  if ( used ) throw new Error(loc("TrapConvert.FollowerInUse", { region: used.name }));
  const masked = trapMasked(h);
  // Out of play through a region the zone trap keeps: showing that region puts it back in play, as for the token. Else its own mark.
  const mark = masked && !(trigger ?? auto).hidden && !(area?.hidden && !shared);
  const plan = convertTrapToken({
    raw: flags.trap, flags, actor: actor.uuid, delta: s.delta ?? null, masked, mark,
    token: { name: token.name, hidden: s.hidden, center: { x: s.x + (width / 2), y: s.y + (height / 2) }, width, height, elevation: s.elevation,
      level: s.level, rotation: s.rotation, lockRotation: s.lockRotation, alpha: s.alpha, texture: s.texture, ring: s.ring },
    links: { auto: auto.uuid, trigger: trigger?.uuid ?? null, area: area?.uuid ?? null, origin: origin?.uuid ?? null },
    areaHidden: area?.hidden === true, areaShared: shared || slept.includes(area),
    activityMissing: lacksActivity(actor, h.trap.activity), attached: attached.length > 0, slept: slept.length > 0
  });
  // Its own named elements: put back with the token, made again if they went with the converted trap.
  const named = describeTrap(h).elements.map(e => fromUuidSync(e.uuid, { strict: false }))
    .filter(d => ["Region", "Tile"].includes(d?.documentName));
  return { h, auto, area, trigger, plan, named: [...new Set([...named, ...attached])].filter(d => d !== auto), attached: attached.map(r => r.id), slept: slept.map(r => r.id) };
}

/**
 * A new region of the named area's shape, when that area cannot carry the trap itself (TRP-106). Shown on the regions layer only, as
 * `createTrap`'s: the area may have been hidden with « always visible », and this one is not hidden.
 */
function areaCopy(area, id) {
  const { name, color, shapes, levels, elevation } = area.toObject();
  return { _id: id, name, color, shapes, levels, elevation, visibility: CONST.REGION_VISIBILITY.LAYER, hidden: false, flags: { [MODULE_ID]: { createdTrap: true } } };
}

/** The image, the area's copy if any, and the zone trap, switched off. Returns `{ region, behavior, tile }`. */
async function makeZone(scene, { area, plan }, ids) {
  if ( plan.tile ) await make(scene, "Tile", { _id: ids.tile, ...plan.tile });
  if ( ids.area ) await make(scene, "Region", areaCopy(area, ids.area));
  const region = scene.regions.get(ids.region);
  const tile = scene.tiles.get(ids.tile) ?? null;
  const system = foundry.utils.deepClone(plan.behavior.system);
  if ( tile ) system.source.uuid = tile.uuid;
  await sure(() => region.createEmbeddedDocuments("RegionBehavior",
    [{ _id: ids.trap, type: TRAP_ZONE, name: plan.behavior.name, disabled: true, system, flags: plan.behavior.flags }], WRITE({ keepId: true })),
  () => region.behaviors.has(ids.trap));
  return { region, behavior: region.behaviors.get(ids.trap), tile };
}

/** The zone trap takes over, the token being gone. */
async function switchOn({ behavior, tile }, { plan }) {
  // Another client, the active GM, may have synced the scene while the image was no trap's origin yet: no memo then (adapter/trap-origin.mjs).
  if ( tile ) {
    await sure(() => tile.update({ hidden: true, [`${FLAGS}.concealedTile`]: plan.tile.flags[MODULE_ID].concealedTile }, WRITE()),
      () => tile.getFlag(MODULE_ID, "concealedTile") !== undefined);
  }
  await sure(() => behavior.update({ disabled: false }, WRITE()), () => !behavior.disabled);
}

/**
 * The copy, written and read back. Refused, and nothing left behind, when it is not there, or when another GM replaces the same token:
 * the server takes the two copies one after the other, so the second GM always sees the first one's.
 */
async function writeCopy(token, id, what) {
  const scene = token.parent;
  try {
    await sure(() => writeTrapBackup(token, id, what), () => !!readTrapBackup(scene, id)?.pending);
    if ( rivalCopy(scene, id, token.id) || !scene.tokens.has(token.id) ) throw new Error(loc("TrapConvert.UnderWay"));
    return readTrapBackup(scene, id);
  } catch(err) {
    await dropCopy(scene, id).catch(e => log.warn("trap token copy not removed:", e.message));
    throw err;
  }
}

/** Writes the conversion. A failure puts the token back (`putTokenBack`); returns the zone trap's behavior. */
export async function convertToken(token) {
  const scene = token.parent;
  const read = readTrapToken(token);
  const { auto, area, plan, named, attached, slept } = read;
  const from = token.uuid;
  const ids = { trap: foundry.utils.randomID(), tile: plan.tile ? foundry.utils.randomID() : null,
    area: (plan.links.area === "copy") ? foundry.utils.randomID() : null };
  ids.region = { auto: auto.id, named: area?.id, copy: ids.area }[plan.links.area];
  const behavior = await operation({ label: loc("TrapConvert.Label", { name: token.name }), journal: false }, async op => {
    const backup = await writeCopy(token, ids.trap, { region: auto, made: ids, named, attached, slept, pending: game.user.id });
    // The one undo of the whole gesture: whatever was written after the copy, the way back finds and removes it.
    op.did(loc("TrapConvert.DidCopy"), () => putTokenBack(scene, ids.trap, backup));
    const zone = await makeZone(scene, read, ids);
    op.did(loc("TrapConvert.DidZone"), () => {});
    await retargetLevers(from, zone.behavior.uuid);
    await detachRegions(token);
    if ( !readTrapBackup(scene, ids.trap) ) throw new Error(loc("TrapConvert.NoCopy"));
    await sure(() => token.delete(WRITE()), () => !scene.tokens.has(token.id));
    op.did(loc("TrapConvert.DidToken"), () => {});
    await switchOn(zone, read);
    if ( plan.links.keepsAuto ) {
      await sure(() => auto.update({ [`${FLAGS}.-=trapToken`]: null }, WRITE()), () => auto.getFlag(MODULE_ID, "trapToken") === undefined);
    } else await remove(scene, "Region", auto.id);
    await mark(scene, ids.trap, null);
    return zone.behavior;
  });
  if ( game.users.activeGM?.isSelf ) await syncTrapParts(scene);
  return behavior;
}

/** The GM's gesture: checks, combat (refused, forceable), window, conversion. Resolves to the zone trap, or null. */
export async function askConvert(token) {
  if ( !game.user.isGM ) return null;
  try {
    const unsaved = settingsWindow(token)?.unsaved === true;
    const { plan } = readTrapToken(token);
    const gate = await combatGate(token.parent, combat => (combat.combatants?.some(c => c.tokenId === token.id) ? loc("TrapConvert.LeavesInitiative") : ""));
    if ( !gate.go || !(await confirmConvert({ name: token.name, notCarried: plan.notCarried, unsaved })) ) return null;
    await settingsWindow(token)?.cancel();   // its draft would be about a token that is gone; what it moved on the scene is back first
    const { name } = token;
    const behavior = await convertToken(token);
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
