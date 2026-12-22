/**
 * Lot 4c (TRP-42, TRP-68, TRP-69, TRP-72, TRP-98): what the single trap window does to the **whole trap**, through lot 3's own
 * functions — the same gestures as the GM's right-click menu, written at once (like « Reset »), never through the window's draft:
 * - Lock / Unlock (lot 3b, runtime/trap-menu.mjs `setTrapLinked`); a door has none (TRP-69);
 * - « Disabled (out of play) » / « Put back in play » (lot 3a-4, runtime/trap-mask.mjs `maskTrapGroup`), in place of the core's
 *   « Disabled » field (TRP-72); a container keeps its own entry (its whole object goes out of play, OBJ-30);
 * - the trash of the title bar (lot 3a, runtime/trap-delete.mjs `askAndDelete`, its confirmation lists what shares an element);
 * - trap ↔ hazard and « Disarmable » (lot 3d, runtime/hazards.mjs `setHazard`, which keeps the trap's settings and gives them back);
 * - on a trap token, « Replace this token with a zone trap… » (lot 5d, runtime/trap-convert.mjs `askConvert`, TRP-109);
 * - the banner's image, when the origin is a tile: a click changes that tile's image (TRP-93), written at once so the GM sees it
 *   on the scene; the former image goes back to the window, whose « Cancel » puts it back (runtime/trap-scene-edit.mjs).
 * GM gestures: a notification to the GM, no sound (lot 4 study §H).
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { trapHandle, trapMasked } from "../adapter/trapped.mjs";
import { carrierOf } from "../adapter/trap-carrier.mjs";
import { setTrapLinked } from "./trap-menu.mjs";
import { maskTrapGroup } from "./trap-mask.mjs";
import { askAndDelete } from "./trap-delete.mjs";
import { setHazard } from "./hazards.mjs";
import { askConvert } from "./trap-convert.mjs";

/** The trap's handle now (adapter/trapped.mjs), or null (a prototype, a container or door whose trap is off, a deleted document). */
const handleOf = carrier => (carrier.kind === "prototype") ? null : trapHandle(carrier.doc);

/** A refused write: told to the GM, never silent. */
function refused(what, err) {
  log.warn(`trap window: ${what} failed:`, err.message);
  ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
  return false;
}

/** Lock (true) or unlock (false) the trap's elements (TRP-08); the GM is told what it changes. */
async function lock(carrier, linked) {
  const h = handleOf(carrier);
  if ( !h || (carrier.kind === "door") ) return false;
  return setTrapLinked(h, linked);   // false when refused: the GM was told why, the window shows the lock unchanged
}

/** « Disabled (out of play) » (true) or « Put back in play » (false), the whole trap (TRP-95). */
async function outOfPlay(carrier, masked) {
  const h = handleOf(carrier);
  if ( !h ) return false;
  const name = h.name || loc("TrapZone.ThisTrap");
  if ( carrier.kind === "container" ) return containerBackInPlay(carrier.doc, h, masked, name);
  try {
    const others = await maskTrapGroup(h, masked);
    ui.notifications.info(sentence(loc(masked ? "ContainerMenu.HiddenDone" : "ContainerMenu.ShownDone", { name })));
    if ( others.length ) ui.notifications.warn(loc("TrapMask.AlsoOut", { names: others.join(", ") }));
    return true;
  } catch(err) { return refused("out of play", err); }
}

/**
 * A container's trap left out of play by a creation (lot 5, TRP-42: `system.trap.masked`): the window's box puts it back in play, that
 * field only — the container itself (its region, OBJ-30) is not touched. Out of play from here only when no trap is chosen (TRP-111):
 * otherwise its own menu does that.
 */
async function containerBackInPlay(doc, h, masked, name) {
  if ( (h.trap?.masked === true) === masked ) return false;
  try {
    await doc.update({ "system.trap.masked": masked });
    if ( !masked && doc.getFlag(MODULE_ID, "noTrapOut") ) await doc.unsetFlag(MODULE_ID, "noTrapOut");
    ui.notifications.info(sentence(loc(masked ? "ContainerMenu.HiddenDone" : "ContainerMenu.ShownDone", { name })));
    return true;
  } catch(err) { return refused("out of play", err); }
}

/**
 * TRP-111: saved with no trap chosen, a new trap (`born`) is kept out of play and marked so (`noTrapOut`); once a trap is chosen and
 * saved, the mark puts it back in play. One already in play stays in play: the GM narrates it. A trap the GM took out of play has no mark and stays out; putting one back in play clears the mark
 * (runtime/trap-mask.mjs too).
 */
async function holdNoTrap(carrier, { born=false }={}) {
  const h = handleOf(carrier);
  if ( !h ) return;
  if ( !born ) return;
  if ( !trapMasked(h) ) await outOfPlay(carrier, true);
  await carrier.doc.setFlag(MODULE_ID, "noTrapOut", true);
}

async function releaseWithTrap(carrier) {
  if ( carrier.doc.getFlag?.(MODULE_ID, "noTrapOut") !== true ) return;
  await carrier.doc.unsetFlag(MODULE_ID, "noTrapOut");
  if ( trapMasked(handleOf(carrier)) ) await outOfPlay(carrier, false);
}

/** The trash (TRP-68): lot 3a's confirmation, then the whole trap. True when it was deleted. */
async function trash(carrier) {
  const h = handleOf(carrier);
  if ( !h ) return false;
  try { return await askAndDelete(h.scene, { whole: [h.uuid] }); }
  catch(err) { return refused("delete", err); }
}

/**
 * Trap ↔ hazard, and « Disarmable » (TRP-98), on a trap zone. Returns the carrier's fresh draft (what the switch wrote, for the
 * window), or null when nothing was written.
 */
async function setVariant(carrier, { hazard }) {
  if ( carrier.kind !== "zone" ) return null;
  if ( hazard === (carrier.doc.system.variant === "hazard") ) return null;   // already so: nothing written, no memory emptied
  const name = carrier.doc.system.label || carrier.doc.name || loc("TrapZone.ThisTrap");
  try {
    if ( !(await setHazard(carrier.doc, { hazard, disarmable: false })) ) return null;
  } catch(err) { refused("trap / hazard", err); return null; }
  ui.notifications.info(sentence(loc(hazard ? "TrapEditor.Kind.HazardDone" : "TrapEditor.Kind.TrapDone", { name })));
  return carrierOf(carrier.doc)?.draft ?? null;
}

/** « Disarmable » on a hazard (TRP-98): that field only — not the switch, which would empty the hazard's « once per turn » memory. */
async function setDisarmable(carrier, disarmable) {
  const doc = carrier.doc;
  if ( (carrier.kind !== "zone") || (doc.system.variant !== "hazard") || (doc.system.disarmable === disarmable) ) return false;
  if ( !game.user.isGM || !doc.canUserModify(game.user, "update") ) {
    ui.notifications.warn(loc("TrapEditor.NoRight"));
    return false;
  }
  try { await doc.update({ "system.disarmable": disarmable }); }
  catch(err) { return refused("disarmable", err); }
  const name = doc.system.label || doc.name || loc("TrapZone.ThisTrap");
  ui.notifications.info(sentence(loc(disarmable ? "TrapEditor.Kind.DisarmableOn" : "TrapEditor.Kind.DisarmableOff", { name })));
  return true;
}

/**
 * TRP-93: a new image for the origin tile. Returns the former image when written, else null.
 * @param {string} uuid  the origin tile
 * @param {string} src   the image chosen in the file picker
 */
async function setOriginImage(uuid, src) {
  const tile = fromUuidSync(uuid, { strict: false });
  if ( (tile?.documentName !== "Tile") || !src || (tile.texture.src === src) ) return null;
  if ( !game.user.isGM || !tile.canUserModify(game.user, "update") ) {
    ui.notifications.warn(loc("TrapEditor.NoRight"));
    return null;
  }
  const before = tile.texture.src;
  try { await tile.update({ "texture.src": src }); }
  catch(err) { refused("origin image", err); return null; }
  log.info(`trap window: origin tile ${tile.uuid} image → ${src}`);
  ui.notifications.info(loc("TrapEditor.Image.Done"));
  return before;
}

/** The window's whole-trap gestures, for `TrapEditor` (`actions`). */
export function groupActions(carrier) {
  return {
    lock: linked => lock(carrier, linked),
    outOfPlay: masked => outOfPlay(carrier, masked),
    holdNoTrap: options => holdNoTrap(carrier, options),
    releaseWithTrap: () => releaseWithTrap(carrier),
    trash: () => trash(carrier),
    setVariant: choice => setVariant(carrier, choice),
    setDisarmable: value => setDisarmable(carrier, value),
    setOriginImage,
    convert: () => askConvert(carrier.doc)
  };
}
