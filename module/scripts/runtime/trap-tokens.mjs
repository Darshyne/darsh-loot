/**
 * Trap tokens (0.17.0, step 11 bis), moved out of runtime/traps.mjs in lot 3a (pure move, no behaviour change): a trap token is an
 * object for the engine, gets a region of its squares (its trigger and effect area by default) and shows itself when spotted. Its
 * settings are in the trap window (lot 4, runtime/trap-entry.mjs).
 */
import { MODULE_ID, loc, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, isTrapToken, autoRegionOf, trapMasked } from "../adapter/trapped.mjs";
import { objectImmunities } from "../core/traps.mjs";
import { concealed } from "../core/hidden.mjs";
import { pieceCss } from "../core/trap-draw.mjs";
import { effectOnOf } from "../core/trap-token.mjs";
import { engineObjectToken, engineObjectFlags, engineAttackable, engineAttackableFlags } from "../adapter/engine.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/**
 * When a trap token is placed, on the placing client: an **object** for the engine (neither creature, nor obstacle, nor target), secret
 * disposition (neither friend nor foe), and hidden from players as long as the trap is (`trapShown` remembers what the module showed).
 */
function onPreCreateToken(token, data, options) {
  // « Restore the trap » (runtime/trap-delete.mjs) recreates the token as it was, spotted or not.
  if ( !isTrapToken(token) || options?.dloTrapDelete ) return;
  const raw = token.getFlag(MODULE_ID, "trap") ?? {};
  const shown = raw.hidden?.enabled === false;
  token.updateSource({ ...engineObjectFlags(), disposition: CONST.TOKEN_DISPOSITIONS.SECRET, hidden: !shown,
    [`flags.${MODULE_ID}.trap.enabled`]: true, [`flags.${MODULE_ID}.trapShown`]: shown, [`flags.${MODULE_ID}.trapObject`]: true });
}

/**
 * On the active GM's side: an already placed token that gets « Piège » checked becomes an object for the engine, with secret disposition; unchecked, it
 * becomes a creature again with its prototype's disposition (only if it was we who had made it an object, `trapObject`).
 */
async function syncTrapObject(token) {
  const ours = token.getFlag(MODULE_ID, "trapObject") === true;
  if ( isTrapToken(token) && !engineObjectToken(token) ) {
    await token.update({ ...engineObjectFlags(), disposition: CONST.TOKEN_DISPOSITIONS.SECRET, [`flags.${MODULE_ID}.trapObject`]: true });
  }
  if ( isTrapToken(token) ) await addObjectImmunities(token);
  else if ( !isTrapToken(token) && ours ) {
    await token.update({ ...engineObjectFlags(false), ...(engineAttackable(token) ? engineAttackableFlags(false) : {}), disposition: token.actor?.prototypeToken?.disposition ?? CONST.TOKEN_DISPOSITIONS.HOSTILE,
      [`flags.${MODULE_ID}.-=trapObject`]: null });
  }
}

/**
 * 2026-10-28: a trap token receives the immunities of an object (poison, psychic, conditions — core/traps.mjs `objectImmunities`), on
 * the token's actor (the delta of an unlinked token, the world actor if linked). World setting `trapImmunities`.
 */
async function addObjectImmunities(token) {
  const actor = token.actor;
  if ( !actor || !setting("trapImmunities") ) return;
  const traits = actor.system?.traits;
  const known = Object.keys(CONFIG.DND5E?.conditionTypes ?? {});
  const update = objectImmunities([...(traits?.di?.value ?? [])], [...(traits?.ci?.value ?? [])], known.length ? known : null);
  if ( update ) await actor.update(update);
}

/** A token's squares, as a region shape. */
function cellsShape(token) {
  const grid = token.parent.grid;
  return { type: "rectangle", x: token._source.x, y: token._source.y,
    width: token._source.width * grid.sizeX, height: token._source.height * grid.sizeY };
}

/**
 * TRP-143, TRP-144: under a token placed since section 12, its own region is only how the module hears a creature step in (Foundry's
 * own event, which stops the walk; the Core's path avoids a region too). The GM never asked for it: locked and drawn « on the regions
 * layer once unlocked », Foundry never shows nor selects it, and the sidebar's list leaves it out (`onRenderRegionTab`).
 */
const TECHNICAL = () => ({ locked: true, visibility: CONST.REGION_VISIBILITY.LAYER_UNLOCKED });
const isTechnical = token => effectOnOf(token.getFlag(MODULE_ID, "trap")) !== null;

/**
 * On the active GM's side: the region placed under a trap token (its squares, its level) — its default trigger and effect area. It
 * follows the token (moved, enlarged, level changed) and goes with it.
 */
async function syncAutoRegion(token) {
  const region = autoRegionOf(token);
  if ( !isTrapToken(token) ) { if ( region ) await region.delete({ dloTrapDelete: true }); return; }
  const shape = cellsShape(token);
  const levels = token._source.level ? [token._source.level] : [];
  if ( !region ) {
    await token.parent.createEmbeddedDocuments("Region", [{ name: loc("TrappedTrap.Token.Region", { name: token.name }),
      color: pieceCss("trigger"), shapes: [shape], levels, flags: { [MODULE_ID]: { trapToken: token.id } }, ...(isTechnical(token) ? TECHNICAL() : {}) }]);
    return;
  }
  const now = region.shapes?.[0];
  const same = now && ["x", "y", "width", "height"].every(k => now[k] === shape[k]) && (region.shapes.length === 1)
    && (JSON.stringify([...(region.levels ?? [])]) === JSON.stringify(levels));
  // Lot 3b: the token already moved its trap; its own region following it must not move the trap a second time (runtime/follow.mjs).
  if ( !same ) await region.update({ shapes: [shape], levels }, { dloNoFollow: true });
}

/**
 * On the active GM's side: a trap token shows itself to players when what it represents is spotted — the trigger (the token on its
 * squares), or the source (the token, when the trigger is a plate elsewhere). Only written when this state changes, to let the
 * GM show or hide it by hand in the meantime. Lot 3a-4: out of play, it stays invisible (runtime/trap-mask.mjs owns `hidden`).
 */
async function syncTokenShown(token) {
  const h = trapHandle(token);
  if ( !h || trapMasked(h) ) return;
  const shown = !concealed((h.source.doc === token) ? h.source.hidden : h.hidden);
  if ( token.getFlag(MODULE_ID, "trapShown") === shown ) return;
  await token.update({ hidden: !shown, [`flags.${MODULE_ID}.trapShown`]: shown });
}

/** The sidebar's list of regions: without the ones that only serve a trap token. Foundry hands the element itself. */
function onRenderRegionTab(app, element) {
  for ( const li of element.querySelectorAll?.(".placeable-entry.region[data-entry-id]") ?? [] ) {
    const token = canvas.scene?.tokens.get(canvas.scene.regions.get(li.dataset.entryId)?.getFlag(MODULE_ID, "trapToken"));
    if ( token && isTechnical(token) ) li.remove();
  }
}

/**
 * The trap token hooks. `syncScene` (relays and avoided regions of a scene) and `applyTrapChecks` (DCs read from the trap actor) stay
 * in runtime/traps.mjs and are passed in, so this file does not import it back.
 */
export function registerTrapTokens({ syncScene, applyTrapChecks }) {
  // 0.17.0 (step 11 bis): trap tokens.
  route("preCreateToken", "trap token", onPreCreateToken);
  route("renderRegionTab", "trap token: its technical region", onRenderRegionTab);
  route("createToken", "trap token", token => {
    if ( !isActiveGM() || !isTrapToken(token) ) return;
    syncAutoRegion(token).then(() => syncScene(token.parent)).catch(err => log.warn("trap token:", err.message));
    applyTrapChecks(token).catch(err => log.warn("trap DCs:", err.message));
    addObjectImmunities(token).catch(err => log.warn("trap immunities:", err.message));
  });
  route("updateToken", "trap token", (token, changes, options) => {
    // Lot 3a: a whole-trap deletion or its restore turns a kept token's trap off or on; the plan already holds its region.
    if ( !isActiveGM() || options?.dloTrapDelete ) return;
    const moved = ["x", "y", "width", "height", "level"].some(k => k in changes);
    const trapChanged = foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.trap`);
    if ( !moved && !trapChanged ) return;
    if ( !isTrapToken(token) && !autoRegionOf(token) ) return;
    syncAutoRegion(token).then(() => { syncScene(token.parent); return syncTrapObject(token); }).then(() => syncTokenShown(token))
      .catch(err => log.warn("trap token:", err.message));
    if ( trapChanged ) applyTrapChecks(token).catch(err => log.warn("trap DCs:", err.message));
  });
  route("deleteToken", "trap token", (token, options) => {
    if ( !isActiveGM() ) return;
    // Lot 3a: a whole-trap deletion (runtime/trap-delete.mjs) already holds the token's region.
    const region = options?.dloTrapDelete ? null : autoRegionOf(token);
    if ( region ) region.delete({ dloTrapDelete: true }).then(() => syncScene(token.parent)).catch(err => log.warn("trap token:", err.message));
  });
}
