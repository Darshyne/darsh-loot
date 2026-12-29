/**
 * Necromancy (SPEC §3.4): raise a humanoid corpse as a Skeleton or Zombie, in the caster's service.
 *
 * On the GM side:
 *  1. the dead one's treasure is rolled if it has not been, then **their belongings fall to the ground**: a container (one
 *     square region, §3.2) placed where they were receives their equipment and coins;
 *  2. the dead one's token is **replaced** by the undead: a world actor created from the Monster Manual (name
 *     translated by Babele), « Squelette (Bandit) », linked token, owned by the caster's players, same disposition as the caster.
 * The only exception to "a dead one's token stays on the scene" (SPEC §2), intended.
 *
 * Two doors: the HUD's « Relever » button (GM), and the spell itself — *Animate Dead* or *Finger of Death*'s « Relever un zombi » cast
 * on a raisable corpse: the engine announces the targeted summon (hook `summonOnTargets`, its §118), this
 * module takes it over on the casting player's side (Skeleton / Zombie profile chosen in the dnd5e window) and has it done
 * by the active GM; dnd5e then places no new creature.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { operation } from "../adapter/ledger.mjs";
import { ensureRolled } from "./treasure.mjs";
import { ensureStore } from "./containers.mjs";
import { corpseToken, tokenDistance, transfer, lootView } from "../adapter/dnd5e.mjs";
import { createPile, pileAt, MIXED_PILE_IMG } from "../adapter/drop.mjs";
import { pileSpot } from "../core/drop.mjs";
import { UNDEAD, SPELL_RANGE_FT, RAISING_SPELLS, canAnimate, undeadKindOf, feetToSceneUnits } from "../core/necromancy.mjs";
import { SUMMON_ON_TARGETS_HOOK, engineIdentifier } from "../adapter/engine.mjs";

const ANIMATE_QUERY = `${MODULE_ID}.animate`;
/** The Monster Manual 2024 (premium), otherwise the creatures of the dnd5e SRD 2024: same ids (`mmSkeleton000000`, `mmZombie00000000`). */
const MM_ACTORS = "dnd-monster-manual.actors";
const SRD_ACTORS = "dnd5e.actors24";
const FOLDER_FLAG = "undead";

/** Corpses being raised right now, at the GM (lot 0, audit of 2026-11-26, defect 6): a second request on the same one is refused. */
const raising = new Set();

/** Can this corpse be raised (by this spell, dnd5e identifier, if given)? */
export function raisable(tokenDoc, spell=null) {
  const actor = tokenDoc?.actor;
  if ( !actor || !corpseToken(tokenDoc) ) return false;
  return canAnimate({ type: actor.system.details?.type?.value, size: actor.system.traits?.size }, spell);
}

/**
 * Raise a corpse.
 * @param {TokenDocument} corpse
 * @param {{ kind: "skeleton"|"zombie", caster?: TokenDocument|null, spell?: string|null }} options
 *   `spell`: the raising spell (dnd5e identifier, RAISING_SPELLS) — its range and size rules; without: Animate Dead.
 */
export function requestAnimate(corpse, { kind, caster=null, spell=null }) {
  return askGM(ANIMATE_QUERY, handleAnimate, { corpse: corpse.uuid, caster: caster?.uuid ?? null, kind, spell });
}

async function handleAnimate({ corpse: corpseUuid, caster: casterUuid, kind, spell=null }, { user }) {
  const corpse = fromUuidSync(corpseUuid, { strict: false });
  const caster = casterUuid ? fromUuidSync(casterUuid, { strict: false }) : null;
  const rules = spell ? RAISING_SPELLS[spell] : null;
  if ( !corpse || !UNDEAD[kind] || (spell && !rules) ) throw new Error(loc("Refus.Introuvable"));
  if ( !raisable(corpse, spell) || (rules && !rules.kinds.includes(kind)) ) throw new Error(loc("Necro.NotRaisable"));
  if ( !user.isGM ) {
    if ( !caster?.actor?.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
    // A named spell must be on the caster's sheet: a player does not pick Finger of Death's range without knowing it.
    if ( spell && !caster.actor.items.some(i => engineIdentifier(i) === spell) ) throw new Error(loc("Refus.PasAToi"));
    const rangeFt = rules ? rules.rangeFt : SPELL_RANGE_FT;
    if ( caster.parent !== corpse.parent ) throw new Error(loc("Refus.Loin"));
    if ( (rangeFt !== null) && (tokenDistance(caster, corpse) > feetToSceneUnits(rangeFt, corpse.parent.grid.units)) ) throw new Error(loc("Refus.Loin"));
  }
  const pack = [MM_ACTORS, SRD_ACTORS].map(id => game.packs.get(id)).find(pk => pk?.index?.has(UNDEAD[kind]));
  if ( !pack ) throw new Error(loc("Necro.NeedMM"));

  // Two requests on the same corpse (two casters, a double click): the second used to create a second undead without a token.
  if ( raising.has(corpseUuid) ) throw new Error(loc("Necro.Busy"));
  raising.add(corpseUuid);
  try { return await raise({ corpse, caster, kind, pack }); }
  finally { raising.delete(corpseUuid); }
}

/**
 * The raising itself, as one operation (lot 0, defect 3): the undead and its token exist **before** the corpse leaves, so a
 * write that fails takes them back and the corpse is still there — before, the corpse was deleted first and a failure left
 * neither corpse nor undead. Belongings already dropped stay in their pile at the feet of the corpse (the trace says so).
 */
async function raise({ corpse, caster, kind, pack }) {
  const place = { x: corpse._source.x, y: corpse._source.y, elevation: corpse._source.elevation, level: corpse._source.level };
  const disposition = caster?.disposition ?? CONST.TOKEN_DISPOSITIONS.FRIENDLY;
  const scene = corpse.parent;
  const corpseName = corpse.name;
  const { undead, token, remains } = await operation({ label: loc("Op.Raise", { corpse: corpseName }),
    plan: [loc("Op.RaisePlan", { corpse: corpseName, scene: scene.name ?? "" })] }, async op => {
    const undead = await createUndead(pack, kind, corpse, caster);
    op.did(loc("Op.Step.Created", { what: undead.name }), () => undead.delete());
    const tokenData = (await undead.getTokenDocument({ ...place, actorLink: true, disposition })).toObject();
    const [token] = await scene.createEmbeddedDocuments("Token", [tokenData]);
    op.did(loc("Op.Step.Placed", { what: undead.name }), () => token.delete());
    const remains = await dropBelongings(corpse);
    if ( remains ) op.did(loc("Op.Step.Belongings", { who: corpseName }), async () => { throw new Error(loc("Op.BelongingsStay")); });
    await corpse.delete();
    return { undead, token, remains };
  });

  ChatMessage.implementation.create({
    content: `<p>${loc("Necro.Chat", { caster: caster?.name ?? loc("Necro.Someone"), corpse: corpseName, undead: undead.name })}</p>`,
    speaker: caster ? ChatMessage.implementation.getSpeaker({ token: caster }) : undefined,
    flags: { [MODULE_ID]: { animate: true } }
  });
  log.info(`${corpseName} raised:`, undead.name, remains ? `(belongings: ${remains.name})` : "");
  return { undead: undead.uuid, token: token.uuid, remains: remains?.uuid ?? null };
}

/**
 * The dead one's belongings on the ground: a pile (§3.8) in the top-left quarter of their square — the one already there, otherwise a new one, visible
 * right away (no throw effect) — filled with their equipment and coins.
 */
async function dropBelongings(corpse) {
  await ensureRolled(corpse);
  const view = lootView(corpse.actor);
  if ( view.empty ) return null;
  const scene = corpse.parent;
  const s = corpse._source;
  const size = scene.grid.size;
  const center = pileSpot(scene.grid.getTopLeftPoint({ x: s.x + (size / 2), y: s.y + (size / 2) }), size);
  let region = pileAt(scene, center, s.level);
  if ( !region ) {
    const created = await createPile(scene, center, { level: s.level, elevation: s.elevation ?? 0,
      img: MIXED_PILE_IMG, name: loc("Necro.Remains", { name: corpse.name }), lastDrop: null });
    await created.tile.update({ alpha: 1 });
    region = created.region;
  }
  const store = await ensureStore(region.behaviors.contents[0]);
  await transfer(corpse.actor, store, { itemIds: view.entries.map(e => e.id), coins: true });
  return region;
}

/** The « Morts-vivants animés » folder, created if needed. */
async function undeadFolder() {
  const found = game.folders.find(f => (f.type === "Actor") && f.getFlag(MODULE_ID, FOLDER_FLAG));
  return found ?? Folder.implementation.create({ name: loc("Necro.Folder"), type: "Actor", color: "#3f4a3a",
    flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
}

/** The undead's actor: copy from the Monster Manual (or the SRD 2024), with the dead one's name, owned by the caster's players. */
async function createUndead(pack, kind, corpse, caster) {
  const folder = await undeadFolder();
  const owners = caster?.actor
    ? game.users.filter(u => !u.isGM && caster.actor.testUserPermission(u, "OWNER")).map(u => u.id) : [];
  const ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE,
    ...Object.fromEntries(owners.map(id => [id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) };
  const source = await pack.getDocument(UNDEAD[kind]);
  // Not `importFromCompendium`: it erases ownership (`clearOwnership`), keeps the compendium's folder and switches
  // the sidebar (client/documents/abstract/world-collection.mjs:80).
  const data = game.actors.fromCompendium(source);
  const name = loc("Necro.Name", { undead: source.name, name: corpse.name });
  data.name = name;
  data.folder = folder.id;
  data.ownership = ownership;
  foundry.utils.setProperty(data, "prototypeToken.name", name);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.raised`, { kind, from: corpse.name, by: caster?.actor?.uuid ?? null });
  return Actor.implementation.create(data);
}

/* ---- token HUD (GM) ---- */

async function chooseAndAnimate(corpse) {
  const caster = canvas.tokens.controlled.map(t => t.document).find(t => t !== corpse) ?? null;
  const kind = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("Necro.DialogTitle", { name: corpse.name }), icon: "fa-solid fa-skull" },
    content: `<p>${caster ? loc("Necro.DialogCaster", { name: foundry.utils.escapeHTML(caster.name) }) : loc("Necro.DialogNoCaster")}</p>`,
    buttons: [
      { action: "skeleton", label: loc("Necro.Skeleton"), icon: "fa-solid fa-skull" },
      { action: "zombie", label: loc("Necro.Zombie"), icon: "fa-solid fa-person-rays" }
    ],
    rejectClose: false
  });
  if ( kind ) await requestAnimate(corpse, { kind, caster });
}

function onRenderTokenHUD(hud, html) {
  const tokenDoc = hud.document;
  if ( !game.user.isGM || !raisable(tokenDoc) ) return;
  const column = html.querySelector(".col.left");
  if ( !column || column.querySelector(".dlo-necro") ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon dlo-necro";
  button.dataset.tooltip = loc("Necro.Hud");
  button.innerHTML = `<i class="fa-solid fa-skull"></i>`;
  button.addEventListener("click", () => chooseAndAnimate(tokenDoc));
  column.append(button);
}

export function registerNecromancyInit() {
  CONFIG.queries[ANIMATE_QUERY] = handleAnimate;
}

/* ---- the spell (engine, §118) ---- */

/**
 * The engine asks who takes over a summon cast on targets, on the casting player's side: a raising spell, targeting at
 * least one raisable corpse — those corpses are raised (the other targets give nothing); dnd5e places nothing. A profile
 * that does not say which undead: we hand back (false), dnd5e places its summon.
 */
function onSummonOnTargets(takers, { activity, caster, targets }) {
  // The identifier the engine recognises, not a bare `system.identifier`: a translated, imported or scroll-read spell counts too.
  const spell = engineIdentifier(activity?.item);
  if ( !RAISING_SPELLS[spell] ) return;
  const corpses = (targets ?? []).filter(t => raisable(t, spell));
  if ( !corpses.length ) return;
  takers.push(async ({ profile }) => {
    const kind = undeadKindOf(spell, profile);
    if ( !kind ) { log.warn(`${activity.item.name}: no undead for profile`, profile?.name); return false; }
    // A refusal by the GM (range, no GM) is already reported by askGM; the spell is handled here whatever happens: no
    // new creature placed by dnd5e in place of the corpse.
    for ( const corpse of corpses ) await requestAnimate(corpse, { kind, caster, spell });
    return true;
  });
}

export function registerNecromancy() {
  route("renderTokenHUD", "Raise button", onRenderTokenHUD);
  route(SUMMON_ON_TARGETS_HOOK, "raise the targeted corpse", onSummonOnTargets);
}
