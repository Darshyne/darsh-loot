/**
 * The GM's questions about a trap that changes form — a zone trap converted into a token, back, its copy forgotten (TRP-154); and, for the
 * tokens replaced by a zone trap in 0.28.0, back to the token and its copy forgotten (lot 5d, TRP-103, TRP-107). Decides nothing: each
 * returns yes or no, « no » by default.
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
 * TRP-154: a zone trap converted into a trap token.
 * @param {{ name: string, fate: "token"|"stays"|"none", unsaved: boolean }} o   `fate`: what becomes of its picture (core/trap-to-token.mjs);
 *   `unsaved`: its settings window is open with changes not saved, lost on a yes
 */
export const confirmToToken = ({ name, fate, unsaved }) => ask({
  title: loc("TrapToToken.Title"), icon: "fa-solid fa-circle-user", yes: loc("TrapToToken.Yes"),
  paragraphs: [loc("TrapToToken.Text", { name }), loc(`TrapToToken.Picture.${fate}`), loc("TrapToToken.Copy"), ...(unsaved ? [loc("TrapConvert.Unsaved")] : [])]
});

export const confirmToZone = ({ name }) => ask({
  title: loc("TrapToToken.BackTitle"), icon: "fa-solid fa-rotate-left", yes: loc("TrapToToken.BackYes"), paragraphs: [loc("TrapToToken.BackText", { name })]
});

export const confirmForgetZone = ({ name }) => ask({
  title: loc("TrapToToken.ForgetTitle"), icon: "fa-solid fa-eraser", yes: loc("TrapToToken.ForgetYes"), paragraphs: [loc("TrapToToken.ForgetText", { name })]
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
