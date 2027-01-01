/**
 * Lot 5 (TRP-42, TRP-45, TRP-99): the base of every gesture that makes a trap or a hazard — drop a trap actor or item, « Trap this
 * chest / door », the hazard's regions tool button. At the GM's: checks first (nothing written before),
 * then `createTrap` (runtime/trap-create.mjs), then the trap's window opens with what was just made, so that « Cancel » or the cross
 * removes exactly that (`undoCreate`) and « Save » keeps it, even unchanged.
 * The trap is born out of play (TRP-42, owner's choice A of 2026-12-21): nothing fires and players see nothing while its window is open;
 * « Save » puts it in play (`putInPlay`), unless the GM ticked « out of play » in that window. A reload before « Save » leaves it out
 * of play, marked as such for the GM, reopened through the usual menu (no undo any more).
 * TRP-137: `hazard: true` makes a hazard by the same road (« Create a hazard », its own tool), with its own words.
 * Feedback: a notification to the GM. No sound, no animation: a GM's gesture the players do not see (a new trap is born hidden).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { createTrap } from "./trap-create.mjs";
import { openTrapEditor, focusOpenTrapEditor } from "./trap-editor.mjs";
import { occupiedAt } from "../adapter/trap-place.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { newTrapRefusal } from "../core/trap-carrier.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { maskTrapGroup } from "./trap-mask.mjs";

/** The last undo still running: a creation waits for it, so it never sees the elements a cancel is removing (review, 4). */
let pendingUndo = Promise.resolve();

/** What the undo deletes with: no trap-delete window, no « Restore », no follow, out of the layer's undo history (as lot 3c's rollback). */
const UNDO = () => ({ dloTrapDelete: true, dloNoFollow: true, isUndo: true });

/** The words of a gesture that makes a hazard, where they differ. */
const TRAP_TEXTS = { title: "TrapGesture.Title", created: "TrapGesture.Created", refused: "TrapGesture.Refused", noRight: "TrapGesture.NoRight",
  outOfScene: "TrapGesture.OutOfScene", onTrap: "TrapGesture.Occupied.trap", onContainer: "TrapGesture.Occupied.container" };
const HAZARD_TEXTS = { title: "TrapGesture.TitleHazard", created: "TrapGesture.CreatedHazard", refused: "TrapGesture.RefusedHazard",
  noRight: "TrapGesture.NoRightHazard", outOfScene: "TrapGesture.OutOfSceneHazard", onTrap: "TrapGesture.OccupiedHazard.trap",
  onContainer: "TrapGesture.OccupiedHazard.container" };

/** A warning window: the reason (a text, or one per line), and what can be done instead. `buttons`: `{ action, label, icon }`; resolves to the action, or null. */
export async function ask(text, buttons, texts=TRAP_TEXTS) {
  const escape = foundry.utils.escapeHTML;
  return foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dnd5e2", "das-themed"],
    window: { title: loc(texts.title), icon: "fa-solid fa-triangle-exclamation" },
    // `dnd5e2` hides a dialog's title: the reason is said in the content.
    content: `<p><strong>${escape(loc(texts.title))}</strong></p>${[text].flat().map(line => `<p>${escape(line)}</p>`).join("")}`,
    buttons: [...buttons, { action: "cancel", label: loc("TrapGesture.GiveUp"), icon: "fa-solid fa-xmark", default: true }],
    rejectClose: false
  }).then(choice => ((choice === "cancel") ? null : (choice ?? null)));
}

/** A square already holding a trap or a container (TRP-99): « Create anyway » or give up. */
export async function confirmOccupied(point, texts=TRAP_TEXTS) {
  const occupied = occupiedAt(point);
  if ( !occupied ) return true;
  const data = { name: occupied.name || loc("TrapGesture.Unnamed") };
  const text = loc((occupied.reason === "trap") ? texts.onTrap : texts.onContainer, data);
  return (await ask(text, [{ action: "create", label: loc("TrapGesture.CreateAnyway"), icon: "fa-solid fa-burst" }], texts)) === "create";
}

/**
 * A chest or a door that already carries a trap (TRP-110): the reason, and « Open its trap » (its window, nothing written). Not
 * forceable: the object has room for one trap, a second one would overwrite the first.
 */
async function refuseTrapped(carrier) {
  const choice = await ask(loc("TrapGesture.Trapped"), [{ action: "open", label: loc("TrapGesture.OpenIts"), icon: "fa-solid fa-gear" }]);
  if ( choice === "open" ) openTrapEditor(trapHandle(carrier)?.doc ?? carrier);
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
    const regions = [...new Set([made.trigger?.id, made.effect?.id, made.origin?.id])].filter(id => id && scene?.regions.has(id));
    const tiles = [made.image?.id].filter(id => id && scene?.tiles.has(id));
    if ( regions.length ) await scene.deleteEmbeddedDocuments("Region", regions, UNDO());
    if ( tiles.length ) await scene.deleteEmbeddedDocuments("Tile", tiles, UNDO());
  }
  log.info("trap gesture: creation cancelled, nothing kept");
  ui.notifications.info(loc("TrapGesture.Cancelled"));
}

/**
 * GM: make a trap and open its window (TRP-42, TRP-45 to TRP-47).
 * @param {{ point?: {x: number, y: number}, level?: string|null, actor?: Actor|string|null, system?: object|null, carrier?: object,
 *   name?: string, img?: string, force?: boolean, hazard?: boolean, undone?: Function }} options  `point` on the viewed scene, or `carrier` (a container's behavior, a
 *   door); `force`: skip the « occupied » question of a square (already answered);
 *   it never forces a second trap on a carrier; `hazard` (TRP-137): make a hazard; `undone`: called once a
 *   cancelled creation is removed (TRP-168: the actor made for it goes too)
 * @returns {Promise<object|null>}  what `createTrap` made, or null (refused, given up)
 */
export async function createAndOpen({ point, level, actor=null, system=null, carrier=null, name, img, force=false, hazard=false, undone=null }={}) {
  if ( !game.user.isGM ) return null;
  const texts = hazard ? HAZARD_TEXTS : TRAP_TEXTS;
  await pendingUndo;
  // Tiles have no permission of their own (a GM creates them); regions do (V14 `REGION_CREATE`).
  if ( !carrier && !game.user.can("REGION_CREATE") ) {
    ui.notifications.warn(loc(texts.noRight));
    return null;
  }
  const scene = canvas?.scene;
  if ( !carrier && (!scene || !point || !canvas.dimensions.rect.contains(point.x, point.y)) ) {
    ui.notifications.warn(loc(texts.outOfScene));
    return null;
  }
  if ( carrier ) {
    const doc = carrier.document ?? carrier;
    // A window already open on this chest or door: it is brought forward and nothing is made under it (review, 1).
    if ( focusOpenTrapEditor(doc) ) {
      ui.notifications.warn(loc("TrapGesture.AlreadyOpen"));
      return null;
    }
    const present = (doc.documentName === "RegionBehavior") ? doc._source.system?.trap : doc.getFlag?.(MODULE_ID, "trap");
    const refusal = newTrapRefusal({ trap: present, pile: isPileRegion(doc.region) });
    if ( refusal ) {
      if ( refusal === "pile" ) await ask(loc("TrapCreate.Pile"), []);   // OBJ-50: the reason, nothing to force
      else await refuseTrapped(doc);
      return null;
    }
  } else if ( !force && !(await confirmOccupied(point, texts)) ) return null;
  let made;
  try {
    made = await createTrap({ scene, point, level: level ?? canvas.level?.id ?? null, actor, system, carrier, name, img, outOfPlay: true, hazard });
  } catch(err) {
    log.warn("trap gesture: refused:", err.message);
    ui.notifications.warn(loc(texts.refused, { reason: err.message }));
    return null;
  }
  log.info(`trap gesture: ${made.kind} ${hazard ? "hazard" : "trap"} created`, made.behavior?.uuid ?? made.carrier?.uuid);
  // A name may come from an actor or an item of anyone: escaped, the notification keeps HTML (as lot 4d).
  const shown = made.behavior?.name || made.carrier?.name || loc("TrapGesture.Unnamed");
  ui.notifications.info(loc(texts.created, { name: foundry.utils.escapeHTML(shown) }));
  openTrapEditor(made.behavior ?? made.carrier, {
    undo: () => (pendingUndo = undoCreate(made).then(() => undone?.()).catch(err => log.warn("trap gesture: undo failed:", err.message))),
    putInPlay: () => putInPlay(made)
  });
  return made;
}

/** Writes a carrier's former trap back, update by update (a door needs its flag removed first, then set again). */
async function restore(doc, updates) {
  for ( const update of updates ) await doc.update(update);
}

/**
 * « Save » of a creation's window (TRP-42): the new trap goes in play. A zone or a door through lot 3a's group mask (regions shown,
 * the origin's image given back to adapter/trap-origin.mjs); a container through its own `trap.masked` (its region stays as the GM left it).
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
