/**
 * Lot 5d (TRP-52, TRP-57, TRP-102, TRP-106): the GM replaces one trap token with a zone trap. What it becomes: core/trap-convert.mjs;
 * the copy kept: adapter/trap-backup.mjs; the way back: runtime/trap-convert-back.mjs.
 *
 * Exactly one trap works at any time that lasts: the copy is written first, marked « under way »; the zone trap is made switched off
 * (`disabled`, so adapter/trapped.mjs does not see it), and switched on only once the token is gone; the mark is removed last. A step
 * that fails, or a reload in the middle, ends on the same way back, which puts the token back and removes what was made. The token is
 * never deleted without a copy read back from the scene, and nothing that was there is changed before that but its levers.
 *
 * Refused, not forceable, before any write: a region attached to the token, an element another trap or an object uses
 * (adapter/trap-alone.mjs).
 *
 * Nothing goes in the layers' Ctrl+Z history (`isUndo`): an undo would bring the token back beside its zone trap.
 * A GM's gesture the players do not see: a notification to the GM, no sound.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { trapHandle, trapMasked, autoRegionOf } from "../adapter/trapped.mjs";
import { notAlone } from "../adapter/trap-alone.mjs";
import { describeTrap } from "../adapter/trap-group.mjs";
import { writeTrapBackup, readTrapBackup } from "../adapter/trap-backup.mjs";
import { convertTrapToken } from "../core/trap-convert.mjs";
import { confirmConvert } from "../apps/trap-convert-dialog.mjs";
import { syncTrapParts } from "./concealed-regions.mjs";
import { tellForced } from "./force.mjs";
import { combatGate, settingsWindow, putTokenBack } from "./trap-convert-back.mjs";
import { WRITE, sure, make, dropCopy, finishZone, running, retargetLevers, rivalCopy } from "./trap-convert-writes.mjs";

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
  // Its own named elements: put back with the token, made again if they went with the converted trap.
  const named = describeTrap(h).elements.map(e => fromUuidSync(e.uuid, { strict: false }))
    .filter(d => ["Region", "Tile"].includes(d?.documentName) && (d !== auto));
  const refused = notAlone([auto, ...named], h.uuid, { token });
  if ( refused ) throw new Error(refused);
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
    areaHidden: area?.hidden === true, activityMissing: lacksActivity(actor, h.trap.activity)
  });
  return { h, auto, area, plan, named };
}

/**
 * A new region of the named area's shape, when that area cannot carry the trap itself (TRP-106). Shown on the regions layer only, as
 * `createTrap`'s: the area may have been hidden with « always visible », and this one is not hidden.
 */
function areaCopy(area, id) {
  const { name, color, shapes, levels, elevation } = area.toObject();
  return { _id: id, name, color, shapes, levels, elevation, visibility: CONST.REGION_VISIBILITY.LAYER, hidden: false, flags: { [MODULE_ID]: { createdTrap: true } } };
}

/** The image, the area's copy if any, and the zone trap, switched off; returns its behavior. */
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
  return region.behaviors.get(ids.trap);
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
  const { auto, area, plan, named } = read;
  const from = token.uuid;
  const ids = { trap: foundry.utils.randomID(), tile: plan.tile ? foundry.utils.randomID() : null,
    area: (plan.links.area === "copy") ? foundry.utils.randomID() : null };
  ids.region = { auto: auto.id, named: area?.id, copy: ids.area }[plan.links.area];
  running.add(ids.trap);
  const behavior = await operation({ label: loc("TrapConvert.Label", { name: token.name }), journal: false, secret: true }, async op => {
    const backup = await writeCopy(token, ids.trap, { region: auto, made: ids, named, pending: game.user.id });
    // The one undo of the whole gesture: whatever was written after the copy, the way back finds and removes it.
    op.did(loc("TrapConvert.DidCopy"), async () => {
      if ( !(await putTokenBack(scene, ids.trap, backup)) ) throw new Error(loc("TrapConvert.LeftOver"));
    });
    const behavior = await makeZone(scene, read, ids);
    op.did(loc("TrapConvert.DidZone"), () => {});
    await retargetLevers(from, behavior.uuid);
    if ( !readTrapBackup(scene, ids.trap) ) throw new Error(loc("TrapConvert.NoCopy"));
    const late = notAlone([], from, { token });   // attached to it by someone since the first look: it would be deleted with it
    if ( late ) throw new Error(late);
    await sure(() => token.delete(WRITE()), () => !scene.tokens.has(token.id));
    op.did(loc("TrapConvert.DidToken"), () => {});
    await finishZone(scene, backup);
    return behavior;
  }).finally(() => running.delete(ids.trap));
  if ( game.users.activeGM?.isSelf ) await syncTrapParts(scene);
  return behavior;
}

/** The GM's gesture: checks, combat (refused, forceable), window, conversion. Resolves to the zone trap, or null. */
export async function askConvert(token) {
  if ( !game.user.isGM ) return null;
  try {
    const unsaved = () => settingsWindow(token)?.unsaved === true;
    const told = unsaved();
    const { plan } = readTrapToken(token);
    const gate = await combatGate(token.parent, combat => (combat.combatants?.some(c => c.tokenId === token.id) ? loc("TrapConvert.LeavesInitiative") : ""));
    const ask = said => confirmConvert({ name: token.name, notCarried: plan.notCarried, unsaved: said });
    if ( !gate.go || !(await ask(told)) ) return null;
    // The window can still be filled in while the question is open: what was typed meanwhile is lost only once it was said.
    if ( unsaved() && !told && !(await ask(true)) ) return null;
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
