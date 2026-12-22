/**
 * Lot 5d (TRP-103, TRP-108): where the GM finds the copies kept of converted trap tokens — « Back to the trap token » and « Forget the
 * old token ». On the converted trap: its right-click entries. Once that trap is deleted: the GM's menu of the square where the token
 * stood (runtime/place-menu.mjs, with a Core that opens it with no token in hand), and the buttons of a private message sent when the
 * trap is deleted, which need no Core menu and work as long as the copy exists. Every client receives that message: it holds no name, the
 * GM's own client writes them when it shows it.
 * A copy that cannot be read (damaged, or written by a later version) can only be forgotten: its entry is offered in the same places.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { readTrapBackup, trapCopies, trapCopy } from "../adapter/trap-backup.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { askBack, askForget } from "./trap-convert-back.mjs";

const entries = (scene, id, readable, name="") => [
  ...(readable ? [{ icon: "fa-solid fa-rotate-left", label: loc(name ? "TrapConvert.BackMenuOf" : "TrapConvert.BackMenu", { name }), run: () => askBack(scene, id) }] : []),
  { icon: "fa-solid fa-eraser", label: loc(name ? "TrapConvert.ForgetMenuOf" : "TrapConvert.ForgetMenu", { name }), run: () => askForget(scene, id) }
];

/** On a zone trap made from a token (runtime/trap-mask.mjs `trapGroupEntries`). */
export const copyEntries = h => (((h.kind === "zone") && trapCopy(h.scene, h.doc.id)) ? entries(h.scene, h.doc.id, !!readTrapBackup(h.scene, h.doc.id)) : []);

/**
 * On the square where a token stood whose converted trap was deleted, or switched off in Foundry's own window (such a trap has no menu),
 * on the viewed level — on any level once the token's was deleted, and on any square for a copy whose place cannot be read.
 */
export function orphanEntries(scene, point) {
  const grid = scene.grid;
  const under = c => {
    if ( !Number.isFinite(c.x) || !Number.isFinite(c.y) ) return true;
    return (!c.level || !canvas.level || (c.level === canvas.level.id) || !scene.levels.has(c.level))
      && (point.x >= c.x) && (point.x < c.x + ((c.token?.width ?? 1) * grid.sizeX))
      && (point.y >= c.y) && (point.y < c.y + ((c.token?.height ?? 1) * grid.sizeY));
  };
  return trapCopies(scene).filter(c => (!c.trap || c.trap.disabled) && under(c))
    .flatMap(c => entries(scene, c.id, c.readable, c.name || loc("TrapZone.ThisTrap")));
}

/** The copies kept of the traps a deletion plan removes (core/trap-group.mjs `deletionPlan`). */
export function copiesOf(scene, traps) {
  return traps.map(t => readTrapBackup(scene, t.uuid.split(".").at(-1))).filter(Boolean);
}

/**
 * A converted trap deleted some other way than with the whole trap's window (one switched off is no trap for that window): its GM is
 * told the same. The core calls no hook for the behaviors of a deleted region.
 */
function onDelete(scene, ids, options, userId) {
  if ( options?.dloTrapDelete || (userId !== game.user.id) || !game.user.isGM || !scene ) return;
  const copies = ids.map(id => trapCopy(scene, id)).filter(Boolean);
  if ( copies.length ) tellCopies(scene, copies).catch(err => log.warn("trap token copy:", err.message));
}

/**
 * A trap window open here on a token or a zone trap another GM has just replaced, put back or deleted: it could not be saved any more. Closed, and what was
 * not saved is said lost. Nothing goes back on the scene: its regions are the other trap's now, as that GM left them. So no snapshot to
 * put back, and no creation to undo.
 */
export function closeLostWindow(doc, options, userId) {
  const app = (userId === game.user.id) ? null : TrapEditor.open.get(doc.uuid);
  if ( !app ) return;
  if ( app.unsaved ) ui.notifications.warn(loc("TrapConvert.WindowLost", { name: foundry.utils.escapeHTML(doc.name ?? "") }));
  app.created = false;
  app.sceneSnapshots.clear();
  Promise.resolve(app.close()).catch(err => log.warn("trap window of a trap that is gone:", err.message));
}

/** What a private message about a deleted trap holds, for every client: neither a name nor that it was a trap. */
export const bareContent = () => `<p>${foundry.utils.escapeHTML(loc("TrapDelete.MessageBare"))}</p>`;

/** On the client of the GM it is for: the details (`text`, HTML; none left: the bare sentence stays) and the buttons, never stored. */
export function fillMessage(html, button, text, buttons) {
  if ( html.querySelector?.(button) ) return;   // written by an earlier version, with everything in it
  const box = html.querySelector?.(".message-content");
  if ( box ) box.innerHTML = `${text ? `<p>${text}</p>` : box.innerHTML}${buttons}`;
}

/** After their deletion: a private message with the two buttons for each copy. */
export async function tellCopies(scene, copies) {
  for ( const { id } of copies ) {
    await ChatMessage.implementation.create({
      whisper: [game.user.id], speaker: { alias: loc("TrapDelete.Speaker") }, flags: { [MODULE_ID]: { trapCopy: { scene: scene.id, id } } },
      content: bareContent()
    });
  }
}

function onRenderMessage(message, html) {
  const info = message.getFlag?.(MODULE_ID, "trapCopy");
  if ( !info || !game.user.isGM ) return;
  const scene = game.scenes.get(info.scene);
  const kept = scene && trapCopy(scene, info.id);
  const escape = foundry.utils.escapeHTML;
  fillMessage(html, "button.dlo-trap-copy", kept && `<i class="fa-solid fa-box-archive"></i> ${escape(loc("TrapConvert.CopyKept", { name: kept.name, scene: scene.name }))}`,
    `<button type="button" class="dlo-trap-copy" data-do="back"><i class="fa-solid fa-rotate-left"></i> ${escape(loc("TrapConvert.BackMenu"))}</button>`
    + `<button type="button" class="dlo-trap-copy" data-do="forget"><i class="fa-solid fa-eraser"></i> ${escape(loc("TrapConvert.ForgetMenu"))}</button>`);
  const buttons = [...(html.querySelectorAll?.("button.dlo-trap-copy") ?? [])];
  const refresh = () => {
    for ( const b of buttons ) {
      const copy = scene && (b.dataset.do === "back" ? readTrapBackup : trapCopy)(scene, info.id);
      b.disabled = !copy;
      if ( !copy ) b.dataset.tooltip = loc("TrapConvert.NoCopy");
    }
  };
  refresh();
  for ( const b of buttons ) b.addEventListener("click", async () => {
    for ( const other of buttons ) other.disabled = true;
    await (b.dataset.do === "back" ? askBack : askForget)(scene, info.id);
    refresh();
  });
}

export function registerTrapCopies() {
  route("deleteToken", "trap: the window of a token another GM replaced", closeLostWindow);
  route("deleteRegionBehavior", "trap: the window of a zone trap another GM removed", closeLostWindow);
  route("deleteRegion", "trap: the window of a zone trap another GM removed", (region, options, userId) => {
    for ( const b of region.behaviors ) closeLostWindow(b, options, userId);
  });
  route("deleteRegionBehavior", "trap: the copy kept of a converted token",
    (behavior, options, userId) => onDelete(behavior.parent?.parent, [behavior.id], options, userId));
  route("deleteRegion", "trap: the copy kept of a converted token",
    (region, options, userId) => onDelete(region.parent, region.behaviors.map(b => b.id), options, userId));
  route("renderChatMessageHTML", "trap: the copy kept of a converted token", onRenderMessage);
}
