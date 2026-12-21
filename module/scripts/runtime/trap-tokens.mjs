/**
 * Trap tokens (0.17.0, step 11 bis), moved out of runtime/traps.mjs in lot 3a (pure move, no behaviour change): a trap token is an
 * object for the engine, gets a region of its squares (its trigger and effect area by default), shows itself when spotted, and has a
 * "DAS · Trap" section in its token window.
 */
import { MODULE_ID, loc, log, setting } from "../shared.mjs";
import { route } from "./router.mjs";
import { trapHandle, isTrapActor, isTrapToken, autoRegionOf, trapMasked } from "../adapter/trapped.mjs";
import { objectImmunities } from "../core/traps.mjs";
import { concealed } from "../core/hidden.mjs";
import { addPickButtons } from "./pick.mjs";
import { bindActivityPicker } from "../apps/trap-config.mjs";
import { trapFieldset } from "../apps/trap-fieldset.mjs";
import { engineObjectToken, engineObjectFlags } from "../adapter/engine.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/**
 * À la pose d'un token piège, sur le client qui le pose : un **objet** pour le moteur (ni créature, ni obstacle, ni cible), disposition
 * secrète (ni ami ni ennemi), et caché aux joueurs tant que le piège l'est (`trapShown` retient ce que le module a montré).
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
 * Chez le MJ actif : un token déjà posé qu'on coche « Piège » devient un objet pour le moteur, de disposition secrète ; décoché, il
 * redevient une créature à la disposition de son prototype (seulement si c'est nous qui l'avions fait objet, `trapObject`).
 */
async function syncTrapObject(token) {
  const ours = token.getFlag(MODULE_ID, "trapObject") === true;
  if ( isTrapToken(token) && !engineObjectToken(token) ) {
    await token.update({ ...engineObjectFlags(), disposition: CONST.TOKEN_DISPOSITIONS.SECRET, [`flags.${MODULE_ID}.trapObject`]: true });
  }
  if ( isTrapToken(token) ) await addObjectImmunities(token);
  else if ( !isTrapToken(token) && ours ) {
    await token.update({ ...engineObjectFlags(false), disposition: token.actor?.prototypeToken?.disposition ?? CONST.TOKEN_DISPOSITIONS.HOSTILE,
      [`flags.${MODULE_ID}.-=trapObject`]: null });
  }
}

/**
 * 2026-10-28 : un token piège reçoit les immunités d'un objet (poison, psychique, états — core/traps.mjs `objectImmunities`), sur
 * l'acteur du token (le delta d'un token non lié, l'acteur du monde s'il est lié). Réglage de monde `trapImmunities`.
 */
async function addObjectImmunities(token) {
  const actor = token.actor;
  if ( !actor || !setting("trapImmunities") ) return;
  const traits = actor.system?.traits;
  const known = Object.keys(CONFIG.DND5E?.conditionTypes ?? {});
  const update = objectImmunities([...(traits?.di?.value ?? [])], [...(traits?.ci?.value ?? [])], known.length ? known : null);
  if ( update ) await actor.update(update);
}

/** Les cases d'un token, en forme de région. */
function cellsShape(token) {
  const grid = token.parent.grid;
  return { type: "rectangle", x: token._source.x, y: token._source.y,
    width: token._source.width * grid.sizeX, height: token._source.height * grid.sizeY };
}

/**
 * Chez le MJ actif : la région posée sous un token piège (ses cases, son niveau) — son déclencheur et sa zone d'effet par défaut. Elle
 * suit le token (déplacé, agrandi, changé de niveau) et part avec lui.
 */
async function syncAutoRegion(token) {
  const region = autoRegionOf(token);
  if ( !isTrapToken(token) ) { if ( region ) await region.delete({ dloTrapDelete: true }); return; }
  const shape = cellsShape(token);
  const levels = token._source.level ? [token._source.level] : [];
  if ( !region ) {
    await token.parent.createEmbeddedDocuments("Region", [{ name: loc("TrappedTrap.Token.Region", { name: token.name }),
      color: "#e0312b", shapes: [shape], levels, flags: { [MODULE_ID]: { trapToken: token.id } } }]);
    return;
  }
  const now = region.shapes?.[0];
  const same = now && ["x", "y", "width", "height"].every(k => now[k] === shape[k]) && (region.shapes.length === 1)
    && (JSON.stringify([...(region.levels ?? [])]) === JSON.stringify(levels));
  // Lot 3b: the token already moved its trap; its own region following it must not move the trap a second time (runtime/follow.mjs).
  if ( !same ) await region.update({ shapes: [shape], levels }, { dloNoFollow: true });
}

/**
 * Chez le MJ actif : un token piège se montre aux joueurs quand ce qu'il représente est repéré — le déclencheur (le token sur ses
 * cases), ou la source (le token, quand le déclencheur est une dalle ailleurs). On n'écrit que quand cet état change, pour laisser le
 * MJ le montrer ou le cacher à la main entre-temps. Lot 3a-4: out of play, it stays invisible (runtime/trap-mask.mjs owns `hidden`).
 */
async function syncTokenShown(token) {
  const h = trapHandle(token);
  if ( !h || trapMasked(h) ) return;
  const shown = !concealed((h.source.doc === token) ? h.source.hidden : h.hidden);
  if ( token.getFlag(MODULE_ID, "trapShown") === shown ) return;
  await token.update({ hidden: !shown, [`flags.${MODULE_ID}.trapShown`]: shown });
}

/**
 * 0.17.0 (étape 11 bis) : « DAS · Piège » dans l'onglet Identité de la fenêtre d'un token piège, ou du token prototype d'un acteur piège
 * (PNJ « Trap » du DMG, ou n'importe quel PNJ pour en faire un piège). Le prototype porte le modèle, recopié à chaque pose ; le token
 * posé garde ses propres réglages et son état. Les régions et la source ne se choisissent que sur un token posé (elles sont dans sa scène).
 */
function onRenderTokenConfig(app, html) {
  if ( !game.user.isGM ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  const tab = root?.querySelector('.tab[data-tab="identity"]');
  if ( !tab || tab.querySelector(".dlo-token-trap") ) return;
  const prototype = !(app.document?.documentName === "Token");
  const actor = prototype ? (app.actor ?? app.document?.actor ?? app.token?.actor) : app.document.actor;
  if ( actor?.type !== "npc" ) return;
  const raw = (prototype ? actor.prototypeToken?.flags?.[MODULE_ID]?.trap : app.document.getFlag(MODULE_ID, "trap")) ?? {};
  const enabled = (typeof raw.enabled === "boolean") ? raw.enabled : (prototype ? isTrapActor(actor) : isTrapToken(app.document));
  const fieldset = trapFieldset({ ...raw, enabled }, prototype ? "prototype" : "token");
  fieldset.classList.add("dlo-token-trap");
  // Un PNJ qui n'est pas un piège : seule la case « Piège » se voit, le reste se déplie quand on la coche.
  const toggle = fieldset.querySelector(`[name="flags.${MODULE_ID}.trap.enabled"]`);
  const fold = () => {
    for ( const group of fieldset.querySelectorAll(".form-group, .dlo-trap-section") ) {
      if ( !group.contains(toggle) ) group.hidden = !toggle.checked;
    }
  };
  toggle?.addEventListener("change", fold);
  fold();
  tab.append(fieldset);
  if ( !prototype ) addPickButtons(fieldset, TOKEN_PICKS, app);
  bindActivityPicker(fieldset, { activity: `flags.${MODULE_ID}.trap.activity`, fixed: actor });   // 0.17.2 : ses activités, par leur nom
}

/** Les champs d'un token piège qui désignent un endroit (runtime/pick.mjs). */
const TOKEN_PICKS = {
  [`flags.${MODULE_ID}.trap.triggerRegion`]: ["Region"],
  [`flags.${MODULE_ID}.trap.effectRegion`]: ["Region"],
  [`flags.${MODULE_ID}.trap.source.uuid`]: ["Region", "Tile"]
};

/**
 * The trap token hooks. `syncScene` (relays and avoided regions of a scene) and `applyTrapChecks` (DCs read from the trap actor) stay
 * in runtime/traps.mjs and are passed in, so this file does not import it back.
 */
export function registerTrapTokens({ syncScene, applyTrapChecks }) {
  // 0.17.0 (étape 11 bis) : tokens pièges.
  route("preCreateToken", "trap token", onPreCreateToken);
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
  route("renderTokenConfig", "trap token settings", onRenderTokenConfig);
  route("renderPrototypeTokenConfig", "trap token settings", onRenderTokenConfig);
}
