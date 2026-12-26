/**
 * Lot 4 (TRP-40): opening the single trap window and doing what it asks — its gestures, passed to it as `actions` (a window does not
 * know `runtime/`). A GM's window: a GM opens it and writes himself, on the carrier only, in one operation (adapter/ledger.mjs). What
 * the active GM already does follows these writes on its own: relays of a trigger elsewhere (`syncRelays`), DCs read from a new
 * trap actor (`applyTrapChecks`, never over a field set by hand — TRP-16).
 */
import { loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { carrierOf } from "../adapter/trap-carrier.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { pickOnMap } from "./pick.mjs";
import { resetTrap } from "./traps.mjs";
import { editOnScene, revertScene, stopSceneEdit } from "./trap-scene-edit.mjs";
import { areaInfo, drawAreaPreview, clearAreaPreview, writeArea, repaintFormerArea } from "./trap-area.mjs";
import { groupActions } from "./trap-editor-group.mjs";
import { redraw as redrawHighlight } from "./highlight.mjs";
import { exportTrapFile, resolveImport, saveDraft } from "./trap-export.mjs";
import { convertSource } from "./trap-source-region.mjs";
import { dropBorn, saveSimple } from "./trap-simple.mjs";

/**
 * Writes the window's changes on the carrier. Refused (false) without the right to; a failed write is undone and told to the GM.
 * @param {object} carrier
 * @param {object} changes  `{ path: value }`, paths relative to the written document (core/trap-draft.mjs `draftChanges`)
 * @param {{ draft?: object, area?: object|null }} [extra]  lot 4b: a layout chosen in the « Area hit » block, written in the same
 *   operation (runtime/trap-area.mjs), and the window's draft it starts from
 */
export async function saveTrap(carrier, changes, { draft, area }={}) {
  const target = carrier.target;
  if ( !game.user.isGM || !target?.canUserModify(game.user, "update") ) {
    log.warn("trap editor: no right to update", target?.uuid);
    ui.notifications.warn(loc("TrapEditor.NoRight"));
    return false;
  }
  let all = changes;
  await operation({ label: loc("TrapEditor.SaveLabel"), journal: false, secret: true }, async op => {
    const written = area ? await writeArea(carrier, draft, area, op) : null;
    const converted = await convertSource(carrier, draft, op);   // TRP-130: the origin tile of an older trap gets its region
    all = { ...changes, ...(written?.changes ?? {}), ...converted.changes };
    if ( !Object.keys(all).length ) return;
    // A region written in this « Save » is out of Ctrl+Z (runtime/trap-area.mjs): the trap's own update goes out with it, or Ctrl+Z
    // on a door or a token would undo the link alone and leave a region owned by nobody (lot 4b, second review, A).
    const options = (written?.wrote || converted.wrote) ? { isUndo: true } : {};
    const before = Object.fromEntries(Object.keys(all).map(k => [k, foundry.utils.getProperty(target._source, k) ?? null]));
    await target.update(all, options);
    op.did(loc("TrapEditor.SaveLabel"), () => target.update(before, options));
  });
  await repaintFormerArea(carrier.doc);   // TRP-122: an old effect area takes the window's colour
  log.info(`trap editor: ${carrier.kind} ${target.uuid} saved (${[...Object.keys(all), ...(area ? [`area ${area.id}`] : [])].join(", ")})`);
  ui.notifications.info(loc("TrapEditor.Saved"));
  return true;
}

/**
 * « Pick on the scene » (TRP-63): a region or a tile of the carrier's own scene, which must be the one shown.
 * @returns {Promise<string|null>} the UUID picked
 */
async function pickElement(carrier, types, app) {
  if ( canvas.scene !== carrier.scene ) {
    ui.notifications.warn(loc("TrapEditor.Element.OtherScene"));
    return null;
  }
  return pickOnMap(types, app);
}

/**
 * Opens the trap window on this document, at a GM's (nothing at a player's).
 * @param {foundry.abstract.Document} doc  a « DAS · Trap » or « DAS · Container » behavior, a door, a token, an actor (prototype)
 * @param {{ enabled?: boolean, undo?: Function, putInPlay?: Function }} [options] `enabled`: the « Trapped » box was just ticked, not
 *   yet saved (TRP-71); `undo` (lot 5, TRP-42): the trap was just created — closing without « Save » calls it, and it removes what
 *   was made; `putInPlay`: « Save » calls it, the new trap was born out of play
 * @returns {TrapEditor|null}
 */
export function openTrapEditor(doc, { enabled=false, undo=null, putInPlay=null }={}) {
  if ( !game.user.isGM ) return null;
  const carrier = carrierOf(doc);
  if ( !carrier ) { log.warn("trap editor: not a trap carrier", doc?.uuid); return null; }
  const born = [];   // TRP-117: the actors made by this window
  const actions = {
    ...groupActions(carrier),   // lot 4c: lock, out of play, trash, trap / hazard
    saveDraft: (initial, draft, options) => saveSimple(options.simple, draft,
      final => saveDraft(carrier, initial, final, options, (changes, extra) => saveTrap(carrier, changes, extra)), born),
    areaInfo: () => areaInfo(carrier),
    preview: (draft, area) => drawAreaPreview(carrier, draft, area),
    // TRP-123: the window is gone — its trap goes back to the lines of the game view.
    clearPreview: () => { clearAreaPreview(); redrawHighlight(); },
    pick: (types, app) => pickElement(carrier, types, app),
    editOnScene: (uuid, app, keep) => editOnScene(carrier.doc, uuid, app, keep),
    stopSceneEdit: app => stopSceneEdit(app),
    revert: snapshots => revertScene(snapshots).catch(err => log.warn("trap editor: revert failed:", err.message)),
    exportFile: (draft, name, area) => exportTrapFile(carrier, draft, name, area),
    resolveImport,
    reset: async () => { await resetTrap(carrier.doc); return carrierOf(carrier.doc)?.draft ?? null; },
    undoCreate: undo ? () => Promise.resolve(undo()).then(() => dropBorn(born)).catch(err => log.warn("trap editor: cancelling the creation failed:", err.message)) : null,
    putInPlay
  };
  const app = TrapEditor.show(carrier, actions, { enabled, created: !!undo });
  redrawHighlight();   // TRP-123: the trap being edited shows its pieces filled
  return app;
}

/** The trap window open on this document's carrier, or null. */
export function openWindowOf(doc) {
  const carrier = carrierOf(doc);
  return (carrier && TrapEditor.open.get(carrier.doc.uuid)) || null;
}

/**
 * Lot 5 (TRP-42): is a trap window already open on this document's carrier? Brought forward then (a creation on it would be
 * written under that window, which would neither undo it nor know of it).
 * @returns {boolean}
 */
export function focusOpenTrapEditor(doc) {
  const app = openWindowOf(doc);
  if ( !app ) return false;
  app.bringToFront();
  return true;
}
