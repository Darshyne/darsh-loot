/**
 * TRP-195: a pasted or duplicated trap token is a fresh trap — armed, never found, all its Hit Points — that shares no zone with the
 * original. On the client that pastes: its settings are reset before the write, the zones they named are noted aside (`trapPasted`),
 * then each one is laid again for the copy, at the same place relative to the token. A zone that cannot be copied is said once to the
 * GM: the copy goes off on its own squares and hits as it did before the zone was drawn.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { isTrapToken, trapHandle } from "../adapter/trapped.mjs";
import { trapsOfElement } from "../adapter/trap-group.mjs";
import { TRAP_RELAY } from "../adapter/trap-behavior.mjs";
import { copiedTrap, isTrapCopy, partField } from "../core/trap-token.mjs";
import { sameLevels, shiftElevation } from "../core/tile-link.mjs";
import { CARRIER_TRAP_MARKS } from "../core/trap-carrier.mjs";
import { movedShapes, NO_FOLLOW } from "./follow.mjs";
import { mendTrap } from "./trap-destructible.mjs";

const PASTED = "trapPasted";
const OUT_OF_HISTORY = Object.freeze({ isUndo: true, dloNoFollow: true });
const isActiveGM = () => game.users.activeGM?.isSelf === true;

function onPreCreateToken(token, data, options) {
  if ( !isTrapToken(token) || !isTrapCopy(data.flags?.[MODULE_ID], options) ) return;
  const raw = token.toObject().flags[MODULE_ID].trap ?? {};
  // Its DCs are the original's: a mark of an earlier version names the original's own actor, and they would be read again.
  const checked = !!token.getFlag(MODULE_ID, "trapChecksFrom") && token.baseActor?.uuid;
  token.updateSource({ [`flags.${MODULE_ID}.trap`]: copiedTrap(raw), ...(checked ? { [`flags.${MODULE_ID}.trapChecksFrom`]: checked } : {}),
    [`flags.${MODULE_ID}.${PASTED}`]: { trigger: raw.triggerRegion ?? null, effect: raw.effectRegion ?? null, origin: raw.source?.uuid ?? null } });
}

/** The trap token this zone was copied from: the one it was drawn for, else one that names it, of the same actor first. */
function originalOf(copy, region, part) {
  const users = region.parent.tokens.filter(t => (t.id !== copy.id) && (t.getFlag(MODULE_ID, "trap")?.[partField(part)] === region.uuid));
  return users.find(t => t.id === region.getFlag(MODULE_ID, "trapZone")) ?? users.find(t => t.actorId === copy.actorId) ?? users[0] ?? null;
}

/** The data of this zone laid for the copy, or null when it cannot be: another scene, its trap gone. */
function zoneFor(copy, uuid, part) {
  const region = fromUuidSync(uuid, { strict: false });
  if ( (region?.documentName !== "Region") || (region.parent !== copy.parent) ) return null;
  const original = originalOf(copy, region, part);
  if ( !original ) return null;
  const from = original._source, to = copy._source, source = region.toObject(), layout = region.getFlag(MODULE_ID, "layout");
  return {
    name: loc((part === "trigger") ? "TrapToken.TriggerName" : "TrapToken.EffectName", { name: copy.name }), color: source.color,
    shapes: movedShapes(region, to.x - from.x, to.y - from.y), elevation: shiftElevation(source.elevation, (to.elevation ?? 0) - (from.elevation ?? 0)),
    levels: (!to.level || sameLevels([to.level], [from.level])) ? source.levels : [to.level],
    hidden: false, visibility: source.visibility, restriction: source.restriction, attachment: { token: null },
    flags: { [MODULE_ID]: { trapZone: copy.id, ...(layout?.id ? { layout: { id: layout.id, rotation: layout.rotation, length: layout.length ?? null } } : {}) } }
  };
}

/** Lays the copy's zones. Returns the links to write and whether one was left out. */
async function layZones(copy, { trigger, effect, origin }) {
  const links = {}, made = new Map();
  let left = !!origin;
  for ( const [part, uuid] of [["trigger", trigger], ["effect", effect]] ) {
    if ( !uuid ) continue;
    if ( !made.has(uuid) ) {
      const data = zoneFor(copy, uuid, part);
      try { made.set(uuid, data ? (await copy.parent.createEmbeddedDocuments("Region", [data], { ...OUT_OF_HISTORY }))[0] : null); }
      catch(err) { log.warn(`trap ${copy.name}: a zone was not copied:`, err.message); made.set(uuid, null); }
    }
    const region = made.get(uuid);
    if ( region ) links[`flags.${MODULE_ID}.trap.${partField(part)}`] = region.uuid;
    else left = true;
  }
  return { links, left, regions: [...made.values()].filter(Boolean) };
}

/** The names of the pasted traps whose zones were left out: one notification for a whole paste. */
let told = null;
function tell(name) {
  if ( told ) return told.push(name);
  told = [name];
  setTimeout(() => {
    ui.notifications.warn(loc("TrapToken.ZonesNotCopied", { names: told.map(n => foundry.utils.escapeHTML(n)).join(", ") }));
    told = null;
  }, 300);
}

async function onCreateToken(token, options, userId) {
  const pasted = token.getFlag(MODULE_ID, PASTED);
  if ( !pasted || (userId !== game.user.id) || !game.user.isGM ) return;
  try {
    const { links, left, regions } = await layZones(token, pasted);
    // The paste undone meanwhile: nothing of it stays.
    if ( !token.parent.tokens.has(token.id) ) return void await token.parent.deleteEmbeddedDocuments("Region", regions.map(r => r.id), { dloTrapDelete: true, ...OUT_OF_HISTORY });
    const drop = () => new foundry.data.operators.ForcedDeletion();
    const stale = [PASTED, "trapMaskWas", ...CARRIER_TRAP_MARKS].filter(mark => token.getFlag(MODULE_ID, mark) !== undefined);
    await token.update({ ...links, ...Object.fromEntries(stale.map(mark => [`flags.${MODULE_ID}.${mark}`, drop()])) }, { ...NO_FOLLOW });
    await mendTrap(trapHandle(token));
    if ( left ) tell(token.name);
    log.info(`trap ${token.name}: pasted as a fresh trap, ${regions.length} zone(s) copied`);
  } catch(err) { log.warn(`trap ${token.name}: pasted, its zones were not laid:`, err.message); tell(token.name); }
}

/** Active GM: a paste or a drop undone (Ctrl+Z, « Cancel ») takes the zones made for that token, unless something else uses them. */
function onDeleteToken(token, options) {
  if ( !options?.isUndo || options.dloTrapDelete || !isActiveGM() ) return;
  const ids = token.parent.regions.filter(r => (r.getFlag(MODULE_ID, "trapZone") === token.id) && !r.behaviors.some(b => b.type !== TRAP_RELAY)
    && !trapsOfElement(r).length).map(r => r.id);
  if ( ids.length ) token.parent.deleteEmbeddedDocuments("Region", ids, { dloTrapDelete: true, ...OUT_OF_HISTORY })
    .catch(err => log.warn(`trap ${token.name}: undone, its zones stay:`, err.message));
}

export function registerTrapPaste() {
  route("preCreateToken", "trap token: a pasted one is a fresh trap", onPreCreateToken);
  route("createToken", "trap token: the zones of a pasted one", onCreateToken);
  route("deleteToken", "trap token: undone with its zones", onDeleteToken);
}
