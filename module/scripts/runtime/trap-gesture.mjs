/**
 * Lot 5 (TRP-42, TRP-45 to TRP-47, TRP-99): the base of every gesture that makes a trap — drop a trap actor or item, the regions tool
 * button, « Create a trap here » in the GM's cell menu, « Trap this chest / door ». At the GM's: checks first (nothing written before),
 * then `createTrap` (runtime/trap-create.mjs), then the trap's window opens with what was just made, so that « Cancel » or the cross
 * removes exactly that (`undoCreate`) and « Save » keeps it, even unchanged.
 * The trap is born out of play (TRP-42, owner's choice A of 2026-12-21): nothing fires and players see nothing while its window is open;
 * « Save » puts it in play (`putInPlay`), unless the GM ticked « out of play » in that window. A reload before « Save » leaves it out
 * of play, marked as such for the GM, reopened through the usual menu (no undo any more).
 * Feedback: a notification to the GM. No sound, no animation: a GM's gesture the players do not see (a new trap is born hidden).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { createTrap } from "./trap-create.mjs";
import { openTrapEditor, focusOpenTrapEditor } from "./trap-editor.mjs";
import { occupiedAt } from "../adapter/trap-place.mjs";
import { carrierTrapLive } from "../core/trap-carrier.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { maskTrapGroup } from "./trap-mask.mjs";

/** The last undo still running: a creation waits for it, so it never sees the elements a cancel is removing (review, 4). */
let pendingUndo = Promise.resolve();

/** What the undo deletes with: no trap-delete window, no « Restore », no follow, out of the layer's undo history (as lot 3c's rollback). */
const UNDO = () => ({ dloTrapDelete: true, dloNoFollow: true, isUndo: true });

/** A warning window (suite rule: a refusal can be forced). `buttons`: `{ action, label, icon }`; resolves to the action, or null. */
async function ask(text, buttons) {
  const escape = foundry.utils.escapeHTML;
  return foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed"],
    window: { title: loc("TrapGesture.Title"), icon: "fa-solid fa-triangle-exclamation" },
    // `dnd5e2` hides a dialog's title: the reason is said in the content.
    content: `<p><strong>${escape(loc("TrapGesture.Title"))}</strong></p><p>${escape(text)}</p>`,
    buttons: [...buttons, { action: "cancel", label: loc("TrapGesture.GiveUp"), icon: "fa-solid fa-xmark", default: true }],
    rejectClose: false
  }).then(choice => ((choice === "cancel") ? null : (choice ?? null)));
}

/** A square already holding a trap or a container (TRP-99): « Create anyway » or give up. */
async function confirmOccupied(point) {
  const occupied = occupiedAt(point);
  if ( !occupied ) return true;
  const data = { name: occupied.name || loc("TrapGesture.Unnamed") };
  const text = (occupied.reason === "trap") ? loc("TrapGesture.Occupied.trap", data) : loc("TrapGesture.Occupied.container", data);
  return (await ask(text, [{ action: "create", label: loc("TrapGesture.CreateAnyway"), icon: "fa-solid fa-burst" }])) === "create";
}

/**
 * A chest or a door whose trap is still live (TRP-99): « Open its trap » (its window, nothing written) or « Replace it anyway » (its
 * trap fields switched off first, then the new trap is written over them; a cancel puts the old trap back).
 * @returns {Promise<"replace"|null>}
 */
async function confirmLiveCarrier(carrier, present) {
  const choice = await ask(loc("TrapGesture.Live"), [
    { action: "open", label: loc("TrapGesture.OpenIts"), icon: "fa-solid fa-gear" },
    { action: "replace", label: loc("TrapGesture.Replace"), icon: "fa-solid fa-burst" }]);
  if ( choice === "open" ) openTrapEditor(trapHandle(carrier)?.doc ?? carrier);
  return (choice === "replace") && present ? "replace" : null;
}

/**
 * Removes exactly what a creation made (TRP-42): the tile and regions `createTrap` returned, or the container's / door's former trap
 * written back. Elements already gone (the trash, lot 4c) are skipped.
 */
export async function undoCreate(made) {
  if ( !made ) return;
  if ( made.before ) {
    const doc = made.carrier;
    // The object itself may be gone meanwhile (deleted with its region): nothing to put back then.
    if ( doc && fromUuidSync(doc.uuid, { strict: false }) ) await restore(doc, made.before);
  } else {
    const scene = made.origin?.parent ?? made.trigger?.parent ?? made.effect?.parent;
    const regions = [...new Set([made.trigger?.id, made.effect?.id])].filter(id => id && scene?.regions.has(id));
    const tiles = [made.origin?.id].filter(id => id && scene?.tiles.has(id));
    if ( regions.length ) await scene.deleteEmbeddedDocuments("Region", regions, UNDO());
    if ( tiles.length ) await scene.deleteEmbeddedDocuments("Tile", tiles, UNDO());
  }
  log.info("trap gesture: creation cancelled, nothing kept");
  ui.notifications.info(loc("TrapGesture.Cancelled"));
}

/**
 * GM: make a trap and open its window (TRP-42, TRP-45 to TRP-47).
 * @param {{ point?: {x: number, y: number}, level?: string|null, actor?: Actor|string|null, system?: object|null, carrier?: object,
 *   name?: string, img?: string, force?: boolean }} options  `point` on the viewed scene, or `carrier` (a container's behavior, a
 *   door); `force`: skip the « occupied » question (already answered)
 * @returns {Promise<object|null>}  what `createTrap` made, or null (refused, given up)
 */
export async function createAndOpen({ point, level, actor=null, system=null, carrier=null, name, img, force=false }={}) {
  if ( !game.user.isGM ) return null;
  await pendingUndo;
  // Tiles have no permission of their own (a GM creates them); regions do (V14 `REGION_CREATE`).
  if ( !carrier && !game.user.can("REGION_CREATE") ) {
    ui.notifications.warn(loc("TrapGesture.NoRight"));
    return null;
  }
  const scene = canvas?.scene;
  if ( !carrier && (!scene || !point || !canvas.dimensions.rect.contains(point.x, point.y)) ) {
    ui.notifications.warn(loc("TrapGesture.OutOfScene"));
    return null;
  }
  let replaced = null;
  if ( carrier ) {
    const doc = carrier.document ?? carrier;
    // A window already open on this chest or door: it is brought forward and nothing is made under it (review, 1).
    if ( focusOpenTrapEditor(doc) ) {
      ui.notifications.warn(loc("TrapGesture.AlreadyOpen"));
      return null;
    }
    const present = (doc.documentName === "RegionBehavior") ? doc._source.system?.trap : doc.getFlag?.(MODULE_ID, "trap");
    if ( carrierTrapLive(present) && !force ) {
      if ( (await confirmLiveCarrier(doc, present)) !== "replace" ) return null;
      replaced = doc;
    }
  } else if ( !force && !(await confirmOccupied(point)) ) return null;
  let made;
  let before = null;
  try {
    // « Replace it anyway »: the live trap is switched off first (createTrap refuses a live one); a cancel writes it back whole.
    if ( replaced ) before = await switchOff(replaced);
    made = await createTrap({ scene, point, level: level ?? canvas.level?.id ?? null, actor, system, carrier, name, img, outOfPlay: true });
    if ( before ) made.before = [...(made.before ?? []), ...before];
  } catch(err) {
    // The old trap, switched off for nothing, is written back (review, 2).
    if ( before ) await restore(replaced, before).catch(e => log.warn("trap gesture: old trap not written back:", e.message));
    log.warn("trap gesture: refused:", err.message);
    ui.notifications.warn(loc("TrapGesture.Refused", { reason: err.message }));
    return null;
  }
  log.info(`trap gesture: ${made.kind} trap created`, made.behavior?.uuid ?? made.carrier?.uuid);
  // A name may come from an actor or an item of anyone: escaped, the notification keeps HTML (as lot 4d).
  const shown = made.behavior?.name || made.carrier?.name || loc("TrapGesture.Unnamed");
  ui.notifications.info(loc("TrapGesture.Created", { name: foundry.utils.escapeHTML(shown) }));
  openTrapEditor(made.behavior ?? made.carrier, {
    undo: () => (pendingUndo = undoCreate(made).catch(err => log.warn("trap gesture: undo failed:", err.message))),
    putInPlay: () => putInPlay(made)
  });
  return made;
}

/** « Replace it anyway »: the live trap switched off, and the updates that write it back as it was (runtime/trap-create.mjs `before`). */
async function switchOff(doc) {
  const container = doc.documentName === "RegionBehavior";
  const path = container ? "system.trap" : `flags.${MODULE_ID}.trap`;
  const raw = foundry.utils.deepClone(foundry.utils.getProperty(doc._source, path));
  await doc.update({ [`${path}.enabled`]: false });
  return container ? [{ [path]: raw }] : [{ [`flags.${MODULE_ID}.-=trap`]: null }, { [path]: raw }];
}

/** Writes a carrier's former trap back, update by update (a door needs its flag removed first, then set again). */
async function restore(doc, updates) {
  for ( const update of updates ) await doc.update(update);
}

/**
 * « Save » of a creation's window (TRP-42): the new trap goes in play. A zone or a door through lot 3a's group mask (regions shown,
 * the origin tile given back to adapter/trap-origin.mjs); a container through its own `trap.masked` (its region stays as the GM left it).
 */
export async function putInPlay(made) {
  if ( made?.kind === "container" ) {
    const doc = made.carrier;
    if ( doc && fromUuidSync(doc.uuid, { strict: false }) && doc.system.trap?.masked ) await doc.update({ "system.trap.masked": false });
  } else {
    const h = trapHandle(made?.behavior ?? made?.carrier);
    if ( h ) await maskTrapGroup(h, false);
  }
  log.info("trap gesture: saved, in play");
}
