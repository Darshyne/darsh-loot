/**
 * Lot 5d (TRP-102, TRP-106, TRP-107): the GM's three questions about a trap token and the zone trap that replaces it — replace it, go
 * back to it, forget it. Decides nothing: each returns yes or no, « no » by default.
 */
import { loc } from "../shared.mjs";

const escape = text => foundry.utils.escapeHTML(String(text ?? ""));

/** `title` is repeated in the content: the class `dnd5e2` hides a DialogV2's own title. */
async function ask({ title, icon, paragraphs, list=[], listTitle="", yes }) {
  const rows = list.length ? `<p><strong>${escape(listTitle)}</strong></p><ul>${list.map(r => `<li>${escape(r)}</li>`).join("")}</ul>` : "";
  const answer = await foundry.applications.api.DialogV2.confirm({
    classes: ["dlo-loot", "dnd5e2", "das-themed", "dlo-trap-convert"],
    window: { title, icon },
    content: `<p><strong>${escape(title)}</strong></p>${paragraphs.map(p => `<p>${escape(p)}</p>`).join("")}${rows}`,
    yes: { label: yes, icon },
    no: { label: loc("TrapConvert.Cancel"), icon: "fa-solid fa-xmark", default: true },
    rejectClose: false
  });
  return answer === true;
}

/**
 * @param {{ name: string, notCarried: string[], unsaved: boolean }} o  `notCarried`: core/trap-convert.mjs `convertTrapToken`;
 *   `unsaved`: its settings window is open with changes not saved, lost on a yes
 */
export const confirmConvert = ({ name, notCarried, unsaved }) => ask({
  title: loc("TrapConvert.Title"), icon: "fa-solid fa-right-left", yes: loc("TrapConvert.Yes"),
  paragraphs: [loc("TrapConvert.Text", { name }), ...(unsaved ? [loc("TrapConvert.Unsaved")] : [])],
  list: notCarried.map(key => loc(`TrapConvert.NotCarried.${key}`)), listTitle: loc("TrapConvert.NotCarriedTitle")
});

/**
 * @param {{ name: string, deleted: boolean, added: string[] }} o  `deleted`: the zone trap is gone, only the copy is left; `added`: what
 *   the GM gave it since, which stays on the scene
 */
export const confirmBack = ({ name, deleted, added }) => ask({
  title: loc("TrapConvert.BackTitle"), icon: "fa-solid fa-rotate-left", yes: loc("TrapConvert.BackYes"),
  paragraphs: [loc(deleted ? "TrapConvert.BackDeletedText" : "TrapConvert.BackText", { name })],
  list: added, listTitle: loc("TrapConvert.BackAdded")
});

/** `nothing`: why no trap will be left once the copy is gone (runtime/trap-convert-back.mjs `nothingLeft`), or null. */
export const confirmForget = ({ name, pending=false, nothing=null }) => ask({
  title: loc("TrapConvert.ForgetTitle"), icon: "fa-solid fa-eraser", yes: loc("TrapConvert.ForgetYes"),
  paragraphs: nothing ? [loc("TrapConvert.ForgetNothing", { name }), nothing] : [loc("TrapConvert.ForgetText", { name }), ...(pending ? [loc("TrapConvert.ForgetPending")] : [])]
});
