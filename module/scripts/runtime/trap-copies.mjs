/**
 * Lot 5d (TRP-103, TRP-108): where the GM finds the copies kept of converted trap tokens — « Back to the trap token » and « Forget the
 * old token ». On the converted trap: its right-click entries. Once that trap is deleted: the GM's menu of the square where the token
 * stood (runtime/place-menu.mjs, with a Core that opens it with no token in hand), and the buttons of a private message sent when the
 * trap is deleted, which need no Core menu and work as long as the copy exists.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { readTrapBackup, trapBackups } from "../adapter/trap-backup.mjs";
import { askBack, askForget } from "./trap-convert-back.mjs";

const entries = (scene, id, name="") => [
  { icon: "fa-solid fa-rotate-left", label: loc(name ? "TrapConvert.BackMenuOf" : "TrapConvert.BackMenu", { name }), run: () => askBack(scene, id) },
  { icon: "fa-solid fa-eraser", label: loc(name ? "TrapConvert.ForgetMenuOf" : "TrapConvert.ForgetMenu", { name }), run: () => askForget(scene, id) }
];

/** On a zone trap made from a token (runtime/trap-mask.mjs `trapGroupEntries`). */
export const copyEntries = h => (((h.kind === "zone") && readTrapBackup(h.scene, h.doc.id)) ? entries(h.scene, h.doc.id) : []);

/** On the square where a token stood whose converted trap was deleted, on the viewed level. */
export function orphanEntries(scene, point) {
  const grid = scene.grid;
  const under = b => (!b.level || !canvas.level || (b.level === canvas.level.id))
    && (point.x >= b.x) && (point.x < b.x + ((b.token.width ?? 1) * grid.sizeX))
    && (point.y >= b.y) && (point.y < b.y + ((b.token.height ?? 1) * grid.sizeY));
  return trapBackups(scene).filter(b => !b.trap && under(b)).flatMap(b => entries(scene, b.id, b.name || loc("TrapZone.ThisTrap")));
}

/** The copies kept of the traps a deletion plan removes (core/trap-group.mjs `deletionPlan`). */
export function copiesOf(scene, traps) {
  return traps.map(t => readTrapBackup(scene, t.uuid.split(".").at(-1))).filter(Boolean);
}

/** After their deletion: a private message with the two buttons for each copy. */
export async function tellCopies(scene, copies) {
  const escape = foundry.utils.escapeHTML;
  for ( const { id, name } of copies ) {
    await ChatMessage.implementation.create({
      whisper: [game.user.id], speaker: { alias: loc("TrapDelete.Speaker") }, flags: { [MODULE_ID]: { trapCopy: { scene: scene.id, id } } },
      content: `<p><i class="fa-solid fa-box-archive"></i> ${escape(loc("TrapConvert.CopyKept", { name, scene: scene.name }))}</p>`
        + `<button type="button" class="dlo-trap-copy" data-do="back"><i class="fa-solid fa-rotate-left"></i> ${escape(loc("TrapConvert.BackMenu"))}</button>`
        + `<button type="button" class="dlo-trap-copy" data-do="forget"><i class="fa-solid fa-eraser"></i> ${escape(loc("TrapConvert.ForgetMenu"))}</button>`
    });
  }
}

function onRenderMessage(message, html) {
  const info = message.getFlag?.(MODULE_ID, "trapCopy");
  if ( !info || !game.user.isGM ) return;
  const buttons = [...(html.querySelectorAll?.("button.dlo-trap-copy") ?? [])];
  const scene = game.scenes.get(info.scene);
  const refresh = () => {
    const gone = !scene || !readTrapBackup(scene, info.id);
    for ( const b of buttons ) { b.disabled = gone; if ( gone ) b.dataset.tooltip = loc("TrapConvert.NoCopy"); }
  };
  refresh();
  for ( const b of buttons ) b.addEventListener("click", async () => {
    for ( const other of buttons ) other.disabled = true;
    await (b.dataset.do === "back" ? askBack : askForget)(scene, info.id);
    refresh();
  });
}

export function registerTrapCopies() {
  route("renderChatMessageHTML", "trap: the copy kept of a converted token", onRenderMessage);
}
