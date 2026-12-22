/**
 * Lot 4d (TRP-42): the trap window's « Import » — a small dialog in dnd5e's look: a file field, then what the file will set in the window,
 * what this place does not have, what is refused (a value that does not fit the field: the file is untrusted), and what is missing
 * (a linked trap not installed here, or a trap the file only names: a hand-made one, of this world or another, the file cannot tell). Nothing is written: « Import » hands the plan
 * back, the trap window fills its draft, « Save » writes.
 */
import { loc, log } from "../shared.mjs";
import { parseTrapFile, importPlan, leftOutOf } from "../core/trap-export.mjs";
import { MAX_FILE } from "../core/trap-export-link.mjs";

/** A text shown in the summary, cut for reading (the window shows it whole). */
const cutText = s => ((s.length > 200) ? `${s.slice(0, 200)}…` : s);

const KINDS = ["zone", "container", "door", "token", "prototype"];
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const field = key => loc(`TrapExport.Field.${key.replace(".", "_")}`);

/** What a file left out (a path that cannot travel, an activity without a link), in words, or "" when nothing was. Plain text. */
export function leftOutText(left) {
  const { paths, fields } = leftOutOf(left);
  const names = [...(paths ? [loc("TrapExport.LeftPath")] : []), ...fields.map(field)];
  return names.length ? loc("TrapExport.LeftOut", { list: names.join(", ") }) : "";
}

/**
 * The trap actor a file names but could not be put in the window, in words. The name and module come from the file: `html` escapes them for
 * a notification (Foundry escapes only its own `format` values, not a message already built); the dialog escapes the whole text itself.
 */
export function missingText(m, { html=false }={}) {
  const v = s => (html ? esc(s) : String(s));
  return m.made ? loc("TrapExport.NameOnly", { name: v(m.name || "—") })
    : loc("TrapExport.Missing", { name: v(m.name || "—"), module: v(m.module || "—") });
}

/** The summary of a plan, as HTML. */
function summary(plan, file) {
  const list = (title, items, cls) => items.length
    ? `<p class="dlo-import-title">${esc(title)}</p><ul class="dlo-import-list ${cls}">${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
  const notes = [];
  if ( plan.kindDiffers && KINDS.includes(file.kind) ) notes.push(loc("TrapExport.KindDiffers", { kind: loc(`TrapExport.Kind.${file.kind}`) }));
  if ( plan.variantDiffers ) notes.push(loc("TrapExport.VariantDiffers"));
  const left = leftOutText(file.left);
  if ( left ) notes.push(left);
  const missing = plan.missing.map(missingText);
  return `<p><strong>${esc(file.name || "—")}</strong></p>`
    + notes.map(n => `<p class="hint">${esc(n)}</p>`).join("")
    + list(loc("TrapExport.Set"), plan.set.map(field), "dlo-import-set")
    + list(loc("TrapExport.NotCarried"), plan.notCarried.map(field), "dlo-import-not")
    + list(loc("TrapExport.Refused"), plan.refused.map(field), "dlo-import-missing")
    + list(loc("TrapExport.MissingTitle"), missing, "dlo-import-missing")
    + list(loc("TrapExport.TextsTitle"), plan.texts.map(t => `${field(t.field)} : ${cutText(t.text)}`), "dlo-import-texts");
}

/**
 * Asks for a trap file and shows what it will do.
 * @param {object} draft                       the trap window's draft
 * @param {(file: object) => Promise<{ actor: string|null }>} resolve  looks up the file's actor in this world
 * @param {object|null} [areaInfo]  the trap window's area block (runtime/trap-area.mjs `areaInfo`), null without one
 * @returns {Promise<object|null>}  core/trap-export.mjs `importPlan` (with `file`), or null if dismissed
 */
export async function importTrapDialog(draft, resolve, areaInfo=null) {
  let current = null;
  const content = `<div class="form-group stacked"><label>${esc(loc("TrapExport.File"))}</label>`
    + `<input type="file" name="file" accept=".json,application/json"></div><div class="dlo-import-summary"></div>`;
  const onFile = async (input, dialog) => {
    const out = dialog.element.querySelector(".dlo-import-summary");
    const button = dialog.element.querySelector('button[data-action="import"]');
    current = null;
    button.disabled = true;
    const chosen = input.files?.[0];
    if ( !chosen ) { out.innerHTML = ""; return; }
    const text = (chosen.size > MAX_FILE) ? null : await foundry.utils.readTextFromFile(chosen);
    const { file, error, detail } = parseTrapFile(text);
    if ( error ) {
      log.info(`trap import: ${chosen.name} refused (${error}${detail ? `: ${detail}` : ""})`);
      out.innerHTML = `<p class="notification error">${esc(loc(`TrapExport.Error.${error}`))}</p>`;
      return;
    }
    const plan = importPlan(file, draft, { ...(await resolve(file)), area: areaInfo });
    current = { ...plan, file };
    out.innerHTML = summary(plan, file);
    button.disabled = false;
  };
  const result = await foundry.applications.api.DialogV2.wait({
    // No `dnd5e2` class here: it hides a DialogV2's title (suite rule); the trap window around it carries the theme.
    classes: ["dlo-loot", "das-themed", "dlo-trap-import"],
    window: { title: loc("TrapExport.ImportTitle"), icon: "fa-solid fa-file-import" },
    position: { width: 440 },
    content,
    buttons: [
      { action: "import", label: loc("TrapExport.Import"), icon: "fa-solid fa-file-import", disabled: true, callback: () => current },
      { action: "cancel", label: loc("TrapEditor.Cancel"), icon: "fa-solid fa-xmark", type: "button", callback: () => null }
    ],
    render: (event, dialog) => {
      const input = dialog.element.querySelector('input[name="file"]');
      input?.addEventListener("change", () => onFile(input, dialog).catch(err => {
        log.warn("trap import: file not read:", err?.message ?? err);
        dialog.element.querySelector(".dlo-import-summary").innerHTML = `<p class="notification error">${esc(loc("TrapExport.Error.read"))}</p>`;
      }));
    },
    rejectClose: false
  });
  return (result && (typeof result === "object")) ? result : null;
}
