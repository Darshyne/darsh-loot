/**
 * TRP-154: the GM converts one zone trap into a trap token of section 12. What it becomes: core/trap-to-token.mjs; the copy kept:
 * adapter/zone-backup.mjs; the way back and the repair of a change cut short: runtime/trap-to-token-back.mjs.
 *
 * Exactly one of the two works at any time, and what is still to be found never shows: the copy is written first; the token is made out
 * of play (it conceals the trigger all the same, adapter/trapped.mjs `hiddenByTraps`); the zone trap goes, with the origin that became
 * the token; the token gets its real state last. A failure goes back to the zone trap; a reload in the middle ends on the token when it
 * is there, else on the zone trap.
 *
 * The regions are not touched: they are the token's zones from then on. Nothing goes in the layers' Ctrl+Z history. A GM's gesture the
 * players do not see: a notification to the GM, no sound.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { operation } from "../adapter/ledger.mjs";
import { trapHandle, trapMasked, ownTrapName, createdSource } from "../adapter/trapped.mjs";
import { sourceTile, createdOrigin } from "../adapter/trap-origin.mjs";
import { otherUser } from "../adapter/trap-alone.mjs";
import { trapCopy } from "../adapter/trap-backup.mjs";
import { writeZoneBackup, readZoneBackup } from "../adapter/zone-backup.mjs";
import { groundOf } from "../adapter/trap-reach.mjs";
import { engineObjectFlags } from "../adapter/engine.mjs";
import { isHazard } from "../core/hazards.mjs";
import { originFate, refusal, tokenFlags, waiting, pictureToken } from "../core/trap-to-token.mjs";
import { confirmToToken } from "../apps/trap-convert-dialog.mjs";
import { placeableActor } from "./trap-ready.mjs";
import { settingsWindow } from "./trap-convert-back.mjs";
import { make } from "./trap-convert-writes.mjs";
import { finishToken, restoreZone } from "./trap-to-token-back.mjs";

/** The zone trap as it is now, and what becomes of its picture. Throws with a reason the GM can read. */
export function readZoneTrap(behavior) {
  const h = trapHandle(behavior);
  if ( (h?.kind !== "zone") || isHazard(h.trap) ) throw new Error(loc("TrapToToken.NotAZone"));
  const { scene } = h, uuid = h.trap.actor;
  const reason = refusal({ activation: behavior.system.activation, chosen: !!uuid, actor: !!uuid && !!fromUuidSync(uuid, { strict: false }),
    copy: !!trapCopy(scene, behavior.id) });
  if ( reason ) throw new Error(loc(`TrapToToken.${reason}`));
  const origin = h.source.doc, tile = sourceTile(origin), source = createdSource(origin) ? origin : null;
  const pieces = [source, tile].filter(Boolean);
  const fate = originFate({ exists: !!origin, ours: !!tile && (!!source || createdOrigin(tile)), like: h.source.like,
    shared: pieces.some(d => [h.region, h.triggerRegion].includes(d) || otherUser(d, h.uuid, pieces)) });
  return { h, fate, origin, masked: trapMasked(h), name: ownTrapName(h) || h.region.name,
    gone: (fate === "token") ? { source, tile } : { source: null, tile: null } };
}

/** The square a token without a picture of its own stands on: the middle of the trigger, or its first square when it has a hole there. */
function middleOf(region, grid) {
  const b = region.bounds, inside = p => region.polygonTree.testPoint(p);
  const corner = p => grid.getTopLeftPoint(p);
  const centre = { x: b.x + (b.width / 2), y: b.y + (b.height / 2) };
  if ( grid.isGridless ) return { x: centre.x - (grid.sizeX / 2), y: centre.y - (grid.sizeY / 2) };
  // Half a square back: the middle of an even area is on a line between squares.
  const at = corner({ x: centre.x - 1, y: centre.y - 1 }), mid = c => ({ x: c.x + (grid.sizeX / 2), y: c.y + (grid.sizeY / 2) });
  if ( inside(mid(at)) ) return at;
  for ( let y = b.y; y < b.y + b.height; y += grid.sizeY ) {
    for ( let x = b.x; x < b.x + b.width; x += grid.sizeX ) {
      const c = corner({ x: x + 1, y: y + 1 });
      if ( inside(mid(c)) ) return c;
    }
  }
  return at;
}

/** The token's data: the actor's own token, with the trap's settings and, when it had one, its picture. */
async function tokenData({ h, fate, gone, masked, name, origin }, actor, id) {
  const { scene } = h, grid = scene.grid;
  const levels = [...((gone.tile ?? h.triggerRegion)._source.levels ?? [])];
  const level = levels.find(l => scene.levels.has(l)) ?? ((canvas.scene === scene) ? canvas.level?.id : null) ?? scene.levels.contents[0]?.id ?? null;
  const token = await actor.getTokenDocument({ actorLink: false }, { parent: scene });
  const place = gone.tile ? pictureToken(gone.tile.toObject(), grid)
    : { ...middleOf(h.triggerRegion, grid), elevation: groundOf(h.triggerRegion, { _source: { level } }) };
  const own = tokenFlags({ system: h.doc.toObject().system, flags: h.doc.flags[MODULE_ID], actor: actor.uuid, fate, masked,
    links: { trigger: h.triggerRegion.uuid, area: h.effectRegion.uuid, origin: origin?.uuid ?? null } });
  const data = foundry.utils.mergeObject(token.toObject(), foundry.utils.expandObject({ _id: id, name, level, ...place, ...engineObjectFlags(), hidden: true, locked: true,
    disposition: CONST.TOKEN_DISPOSITIONS.SECRET, displayName: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER, displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
    sort: Math.min(0, ...scene.tokens.map(t => t.sort ?? 0)) - 1 }));
  data.flags[MODULE_ID] = waiting(own);   // whole: nothing of the kind's own trap settings is left under it
  return data;
}

/** Converts; a failure puts the zone trap back. Returns the token. */
export async function convertZone(behavior) {
  const read = readZoneTrap(behavior);
  const { scene } = read.h, id = foundry.utils.randomID();
  const actor = await placeableActor(read.h.trap.actor);
  if ( !actor ) throw new Error(loc("TrapToToken.ActorGone"));
  const data = await tokenData(read, actor, id);
  return operation({ label: loc("TrapToToken.Label", { name: read.name }), journal: false, secret: true }, async op => {
    op.did(loc("TrapToToken.DidCopy"), () => restoreZone(scene, id));
    const backup = await writeZoneBackup(scene, id, read);
    if ( !backup ) throw new Error(loc("TrapConvert.Vetoed"));
    await make(scene, "Token", data);
    await finishToken(scene, readZoneBackup(scene, id));
    return scene.tokens.get(id);
  });
}

/** The GM's gesture: the reasons not to, the question, the conversion. Resolves to the token, or null. */
export async function askToToken(behavior) {
  if ( !game.user.isGM ) return null;
  try {
    const unsaved = () => settingsWindow(behavior)?.unsaved === true;
    const told = unsaved();
    const { name, fate } = readZoneTrap(behavior);
    if ( !(await confirmToToken({ name, fate, unsaved: told })) ) return null;
    // The window can still be filled in while the question is open.
    if ( unsaved() && !told && !(await confirmToToken({ name, fate, unsaved: true })) ) return null;
    await settingsWindow(behavior)?.cancel();
    const token = await convertZone(behavior);
    log.info(`zone trap ${name}: converted into the trap token ${token.uuid}`);
    ui.notifications.info(loc("TrapToToken.Done", { name: foundry.utils.escapeHTML(name) }));
    return token;
  } catch(err) {
    log.warn("zone trap conversion:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return null;
  }
}

/** The GM's right-click entry on a zone trap (runtime/trap-mask.mjs `trapGroupEntries`). */
export const toTokenEntries = h => (((h.kind === "zone") && !isHazard(h.trap))
  ? [{ icon: "fa-solid fa-circle-user", label: loc("TrapToToken.Menu"), run: () => askToToken(h.doc) }] : []);
