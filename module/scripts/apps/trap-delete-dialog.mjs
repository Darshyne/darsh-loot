/**
 * Lot 3a (TRP-09): the GM's confirmation before a whole trap is deleted — which traps go, what is deleted, which containers and doors
 * stay with their trap turned off, what stays because something else uses it, and which mechanisms lose the trap they fired. Decides
 * nothing: it only returns yes or no.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { effectOnOf } from "../core/trap-token.mjs";

const escape = text => foundry.utils.escapeHTML(String(text ?? ""));

/** « Region “Slab” », « Door », « Tile “statue” ». */
function label(e) {
  const type = loc(`TrapDelete.Type.${e.documentName}`);
  return e.name && (e.documentName !== "Wall") ? `${type} « ${escape(e.name)} »` : type;
}

const by = list => (list?.length ? ` — ${escape(loc("TrapDelete.UsedBy", { names: list.join(", ") }))}` : "");

function section(title, rows) {
  if ( !rows.length ) return "";
  return `<p><strong>${escape(title)}</strong></p><ul>${rows.map(r => `<li>${r}</li>`).join("")}</ul>`;
}

/** TRP-144: the region that only hears the steps on a trap token is not a region the GM made: it goes with the token, unsaid. */
function technical(e) {
  const region = (e.documentName === "Region") ? fromUuidSync(e.uuid, { strict: false }) : null;
  const token = region?.parent?.tokens.get(region.getFlag(MODULE_ID, "trapToken"));
  return !!token && (effectOnOf(token.getFlag(MODULE_ID, "trap")) !== null);
}

/** The text of the window, from core/trap-group.mjs `deletionPlan`. `copies` (lot 5d): the trap tokens whose copy stays, by name. */
export function trapDeleteContent(plan, copies=[]) {
  const trapName = t => escape(t.name || loc(`TrapDelete.Kind.${t.kind}`));
  return [
    section(loc("TrapDelete.Traps"), plan.traps.map(trapName)),
    section(loc("TrapDelete.Removed"), plan.remove.filter(e => !technical(e)).map(label)),
    section(loc("TrapDelete.TurnedOff"), plan.disable.map(d => `${escape(d.name || loc(`TrapDelete.Kind.${d.kind}`))}`)),
    section(loc("TrapDelete.Kept"), plan.kept.map(k => `${label(k)} — ${escape(loc(`TrapDelete.Reason.${k.reason}`))}${by(k.by)}`)),
    section(loc("TrapDelete.Warn"), plan.warn.map(w => `${label(w)}${by(w.by)}`)),
    ...copies.map(name => `<p>${escape(loc("TrapConvert.DeleteKeepsCopy", { name }))}</p>`),
    `<p class="hint">${escape(loc("TrapDelete.Restore"))}</p>`
  ].join("");
}

/** @returns {Promise<boolean>} */
export async function confirmTrapDelete(plan, copies=[]) {
  const answer = await foundry.applications.api.DialogV2.confirm({
    classes: ["dlo-loot", "das-themed", "dlo-trap-delete"],
    window: { title: loc("TrapDelete.Title"), icon: "fa-solid fa-trash" },
    content: trapDeleteContent(plan, copies),
    yes: { label: loc("TrapDelete.Yes"), icon: "fa-solid fa-trash" },
    no: { label: loc("TrapDelete.No"), default: true },
    rejectClose: false
  });
  return answer === true;
}
