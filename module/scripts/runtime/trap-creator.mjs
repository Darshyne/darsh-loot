/**
 * TRP-207: where « Create a trap » (apps/trap-creator.mjs) opens from, and what it makes. At the GM's only.
 *
 * The line « Trap » of dnd5e's own « Create Actor » dialog (owner, 2027-01-01: no separate button). dnd5e offers no entry point for it: the
 * line is added to the drawn dialog (`dnd5e.mjs` 6.1.2, class CreateDocumentDialog: a list of radios named `type`). Chosen, the dialog's
 * own submission is stopped before dnd5e reads it, and the dialog is closed as if given up: no actor of an unknown type is ever asked for,
 * and dnd5e does not remember « Trap » as its default. If a later dnd5e draws it otherwise, the line is not there, a log says so, and
 * `api.openTrapCreator()` still opens the window.
 *
 * « Edit the trap », in the right-click menu of a trap actor in the Actors tab, opens the same window on it.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { chosenTrap } from "../core/trap-creator.mjs";
import { changesOf } from "../core/trap-creator-source.mjs";
import { copyTrap, isTrapToEdit, saveTrap } from "../adapter/trap-source.mjs";
import { createSimpleTrap } from "../adapter/simple-trap.mjs";
import { TrapCreator } from "../apps/trap-creator.mjs";
import { biographyOf, folderName } from "../apps/trap-creator-context.mjs";
import { pickPoint } from "./pick.mjs";
import { placeTrapActor } from "./trap-drop.mjs";

const TYPE = "das-trap";

/** An actors' folder that is still there, or null: the trap actors' own is taken then. */
const actorFolder = id => (game.folders.get(id)?.type === "Actor") ? id : null;

/** The trap as chosen, in its folder. */
async function makeTrap(state) {
  const { name, img, folder, values } = state;
  // The folder may have gone while the window was open.
  const actor = state.was ? await copyTrap(state, actorFolder(folder), biographyOf(state))
    : await createSimpleTrap(values, name.trim(), { trap: chosenTrap(state), img, folder: actorFolder(folder), biography: biographyOf(state) });
  if ( !actor ) throw new Error("the creation was refused");
  log.info(`trap creator: ${actor.uuid} made`);
  return actor;
}

/** « Edit the trap »: saved, then the GM is told what it was — changed, its text included, or not at all. */
function editing() {
  let wrote = false;
  const text = state => fromUuidSync(state.source, { strict: false })?.system.details.biography.value;
  return {
    make: async state => {
      const before = text(state), actor = await saveTrap(state, biographyOf);
      wrote = Object.values(changesOf(state)).some(Boolean) || (text(state) !== before);
      log.info(`trap creator: ${actor.uuid} ${wrote ? "changed" : "saved as it was"}`);
      return actor;
    },
    done: actor => ui.notifications.info(loc(wrote ? "TrapCreator.Edit.Done" : "TrapCreator.Edit.Same", { name: foundry.utils.escapeHTML(actor.name) }))
  };
}

/** Where the trap is, for a GM who did not place it. */
const tellDone = actor => ui.notifications.info(loc("TrapCreator.Done", { name: foundry.utils.escapeHTML(actor.name), folder: foundry.utils.escapeHTML(actor.folder?.name ?? folderName(null)) }));

/** Why no trap can be placed from here, or an empty text. */
const noScene = () => ((!canvas?.ready || !canvas.scene) ? loc("TrapCreator.NoScene") : game.user.can("TOKEN_CREATE") ? "" : loc("TrapToken.NoRight"));

/** The window is closed: the GM is told, or clicks a square — then all goes as at a drop (a chest or a door there, the zones shown first). */
async function afterCreate(actor, place) {
  const point = (place && !noScene()) ? await pickPoint("TrapCreator.PickSquare", { stay: true, outside: "TrapCreator.PickOutside" }) : null;
  const placed = point ? await placeTrapActor(actor.uuid, point) : null;
  if ( !placed ) tellDone(actor);   // given up: it is made all the same
}
const whenMade = (actor, place) => afterCreate(actor, place).catch(err => log.error("trap creator: the trap was not placed:", err));

/**
 * Opens the window, or brings forward the one already open.
 * @param {{ name?: string, folder?: string|null, actor?: Actor|string }} [given]  what was typed in the core's dialog; or `actor`, a trap actor of this
 *   world (or its uuid) to change; not a premium trap's shared copy, nor the « Simple trap » model
 * @returns {TrapCreator|null}  null for a player, or for an actor that is not one
 */
export function openTrapCreator({ name, folder, actor }={}) {
  if ( !game.user.isGM ) return null;
  if ( actor ) {
    const trap = (typeof actor === "string") ? fromUuidSync(actor, { strict: false }) : actor;
    if ( isTrapToEdit(trap) ) return TrapCreator.show({ ...editing(), noScene, editing: trap });
    log.warn("trap creator: not a trap actor that can be changed here:", trap?.uuid ?? actor);
    return null;
  }
  return TrapCreator.show({ make: makeTrap, done: whenMade, noScene, given: { name, folder: actorFolder(folder) } });
}

/** Is this the dialog that makes an actor of any type in this world? Not a compendium's, nor one narrowed to some types. */
const makesActor = ({ documentType, types, createOptions }) => (documentType?.documentName === "Actor") && !types && !createOptions?.pack && !createOptions?.parent;

function trapLine() {
  const li = document.createElement("li");
  li.dataset.tooltip = loc("TrapCreator.EntryHint");
  li.innerHTML = `<label><i class="fa-solid fa-burst dlo-create-trap" inert></i><span>${loc("TrapCreator.Entry")}</span><input type="radio" name="type" value="${TYPE}" required></label>`;
  return li;
}

/** `renderCreateDocumentDialog`. */
export function addTrapLine(app, element) {
  if ( !game.user.isGM || !makesActor(app.options) || element.querySelector(`[name="type"][value="${TYPE}"]`) ) return;
  const list = element.querySelector('input[name="type"]')?.closest("ol");
  if ( !list ) { log.warn("trap creator: dnd5e's « Create Actor » dialog has no list of types, the line « Trap » is not added"); return; }
  // dnd5e sorts its types by name: so does this one.
  const line = trapLine(), name = loc("TrapCreator.Entry");
  const after = [...list.children].find(li => li.textContent.trim().localeCompare(name, game.i18n.lang) > 0);
  list.insertBefore(line, after ?? null);
  const chosen = () => element.querySelector('input[name="type"]:checked')?.value === TYPE;
  if ( element.dataset.dloTrapLine ) return;
  element.dataset.dloTrapLine = "1";
  // dnd5e names the actor after its type: it does not know this one.
  element.addEventListener("change", event => {
    if ( (event.target.name !== "type") || !chosen() ) return;
    event.stopPropagation();
    const field = element.querySelector('[name="name"]');
    if ( field ) field.placeholder = loc("TrapCreator.Entry");
  }, { capture: true });
  element.addEventListener("submit", event => {
    if ( !chosen() ) return;
    event.preventDefault();
    event.stopPropagation();
    const given = { name: element.querySelector('[name="name"]')?.value, folder: element.querySelector('[name="folder"]')?.value };
    app.close().then(() => openTrapCreator(given)).catch(err => log.error("trap creator:", err));
  }, { capture: true });
}

/** `getActorContextOptions`: « Edit the trap ». */
export function addEditEntry(app, options) {
  if ( app?.collection !== game.actors ) return;   // the core asks for a compendium's window too
  const actorOf = li => game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push({ label: "DLO.TrapCreator.Edit.Entry", icon: '<i class="fa-solid fa-pen-to-square"></i>',
    visible: li => { const actor = actorOf(li); return game.user.isGM && isTrapToEdit(actor) && actor.canUserModify(game.user, "update"); },
    onClick: (event, li) => openTrapCreator({ actor: actorOf(li) }) });
}

/** At `init`: the core asks for the entries of a sidebar once, before `ready`. */
export const registerTrapCreatorInit = () => route("getActorContextOptions", "sidebar: change a trap actor", addEditEntry);

export function registerTrapCreator() {
  route("renderCreateDocumentDialog", `${MODULE_ID}: the line « Trap » of « Create Actor »`, addTrapLine);
  // « Create and place » is offered, or not, for the scene now displayed, or none.
  for ( const hook of ["canvasReady", "canvasTearDown"] ) route(hook, "« Create a trap »: the scene to place it on", () => { if ( TrapCreator.instance?.rendered ) TrapCreator.instance.render({ parts: ["footer"] }); });
}
