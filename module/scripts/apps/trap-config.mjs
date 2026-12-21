/**
 * 0.17.2 (user's request, 2026-10-27): a container's window in clear sections instead of the core's single list (the core puts every
 * field of a region behavior in one frame, client/applications/sheets/region-behavior-config.mjs `_getFields`): contents, lock,
 * cache, each with its icon and a hint. Lot 4 (TRP-71): its trap is only a « Trapped » box and a « Trap… » button that opens the
 * single trap window (apps/trap-editor.mjs); a trap zone's window *is* that window (runtime/trap-entry.mjs).
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { handoutFields, HANDOUT_SECTION } from "./handout-fields.mjs";
import { isPileRegion } from "../adapter/drop.mjs";
import { pileSectionMode } from "../core/pile-convert.mjs";

/** The sections, in order: `key` (labels `DLO.TrapSections.<key>`), icon, paths of the fields under `system.`. */
const CONTAINER_SECTIONS = [
  { key: "Contents", icon: "fa-solid fa-box-open", paths: ["label", "actor", "table", "draws", "hoard", "theme", "rolled", "owner"] },
  { key: "Lock", icon: "fa-solid fa-lock", paths: ["locked", "dc", "key", "sound"] },
  { key: "Cache", icon: "fa-solid fa-eye-slash", paths: ["hidden"] },
  { key: "Trap", icon: "fa-solid fa-burst", paths: ["trap.enabled"], hint: "TrapChest" }
];

/** Lot 4: « Trap… » opens the single trap window, given by runtime/trap-entry.mjs (a window does not know runtime/). */
let trapActions = {};
export function setTrapActions(actions) { trapActions = actions ?? {}; }

/** Lot 1a (OBJ-08): « Make it a container » and « Back to a pile », given by runtime/pile-convert.mjs (a window does not know runtime/). */
let pileActions = {};
export function setPileActions(actions) { pileActions = actions ?? {}; }

/** Lot 1a (OBJ-07): what a container window shows of a pile — no lock, no trap, unless an existing pile already has them. */
function pileState(doc) {
  return { pile: (doc.type === `${MODULE_ID}.container`) && isPileRegion(doc.parent), locked: !!doc._source.system?.locked,
    trapped: !!doc._source.system?.trap?.enabled };
}

/** Légende et aide d'une section, traduites. */
export function sectionText(section) {
  return { legend: loc(`TrapSections.${section.key}.Legend`), hint: loc(`TrapSections.${section.hint ?? section.key}.Hint`) };
}

/** Les champs de formulaire sous un chemin (un champ, ou tous ceux d'un sous-groupe, récursivement). */
function fieldsUnder(field, source, path, out) {
  if ( !field ) return out;
  if ( field.constructor.hasFormSupport ) out.push({ field, value: foundry.utils.getProperty(source, path) });
  else if ( field instanceof foundry.data.fields.SchemaField ) {
    for ( const sub of Object.values(field.fields) ) fieldsUnder(sub, source, `${path}.${sub.name}`, out);
  }
  return out;
}

/**
 * La fenêtre d'un « DAS · Piège » ou d'un « DAS · Conteneur » : celle du cœur, dont le cadre des champs propres est remplacé par une
 * section par partie. Un champ qu'aucune section ne nomme (ajouté plus tard) tombe dans un dernier cadre, pour ne jamais disparaître.
 */
export function trapConfigClass(kind) {
  const Base = foundry.applications.sheets.RegionBehaviorConfig;
  return class TrapBehaviorConfig extends Base {
    static DEFAULT_OPTIONS = { classes: ["dlo-trap-config"], position: { width: 560 } };

    _getFields() {
      const sections = (kind === "container") ? CONTAINER_SECTIONS : null;
      const fieldsets = super._getFields();
      if ( !sections ) return fieldsets;
      const doc = this.document;
      const schema = CONFIG.RegionBehavior.dataModels[doc.type].schema;
      // Les cadres du cœur avant les champs propres : identité, statut, évènements (le dernier est celui des champs propres).
      const kept = fieldsets.filter(f => f.legend !== CONFIG.RegionBehavior.typeLabels[doc.type]);
      const used = new Set();
      const out = [];
      const pile = pileState(doc);
      for ( const section of sections ) {
        const mode = pileSectionMode(section.key, pile);
        const fields = [];
        for ( const path of section.paths ) {
          used.add(path.split(".")[0] === "trap" ? path : path.split(".")[0]);
          fieldsUnder(schema.getField(path), doc._source, `system.${path}`, fields);
        }
        if ( mode !== "hide" ) out.push({ fieldset: true, legend: sectionText(section).legend, fields, dloSection: section, dloReadonly: mode === "readonly" });
      }
      // Lot 2: the ambience image, a flag and not a field of the schema (apps/handout-fields.mjs).
      out.push({ fieldset: true, legend: sectionText(HANDOUT_SECTION).legend, dloSection: HANDOUT_SECTION,
        fields: handoutFields(doc._source.flags?.[MODULE_ID]?.handout) });
      const rest = [];
      for ( const field of Object.values(schema.fields) ) {
        if ( (field.name === "events") || used.has(field.name) ) continue;
        if ( field.name === "trap" ) continue;   // lot 4: the rest of the trap is in the trap window
        fieldsUnder(field, doc._source, `system.${field.name}`, rest);
      }
      if ( rest.length ) out.push({ fieldset: true, legend: CONFIG.RegionBehavior.typeLabels[doc.type], fields: rest });
      this._dloSections = out.filter(f => f.dloSection);
      return [...kept, ...out];
    }

    /** Pictogramme, aide et marque de chaque section (le gabarit du cœur ne montre qu'une légende). */
    async _onRender(context, options) {
      await super._onRender(context, options);
      const legends = new Map((this._dloSections ?? []).map(f => [f.legend, f.dloSection]));
      for ( const fieldset of this.element.querySelectorAll("fieldset") ) {
        const legend = fieldset.querySelector(":scope > legend");
        const section = legends.get(legend?.textContent.trim());
        if ( !section || fieldset.classList.contains("dlo-trap-section") ) continue;
        decorateSection(fieldset, section);
      }
      this.#trapButton();
      this.#pileControls();
    }

    /** Lot 4 (TRP-71): « Trap… » beside the « Trapped » box; a box just ticked opens the window on a trap already on. */
    #trapButton() {
      const box = this.element.querySelector('[name="system.trap.enabled"]');
      if ( !box || this.element.querySelector(".dlo-trap-open") ) return;
      const button = this.element.ownerDocument.createElement("button");
      button.type = "button";
      button.className = "dlo-trap-open";
      button.innerHTML = `<i class="fa-solid fa-burst" inert></i> ${foundry.utils.escapeHTML(loc("TrapEditor.Open"))}`;
      button.addEventListener("click", event => { event.preventDefault(); trapActions.open?.(this.document, { enabled: box.checked }); });
      box.after(button);
    }

    /**
     * Lot 1a (OBJ-08): a pile's lock and trap, kept from an existing world, are shown read-only with « Make it a container »; a
     * converted pile offers « Back to a pile ». Disabled fields are not submitted: their values stay as they are.
     */
    #pileControls() {
      const readonly = new Set((this._dloSections ?? []).filter(f => f.dloReadonly).map(f => f.legend));
      let first = null;
      for ( const fieldset of this.element.querySelectorAll("fieldset.dlo-trap-section") ) {
        if ( !readonly.has(fieldset.querySelector(":scope > legend")?.textContent.trim()) ) continue;
        fieldset.classList.add("dlo-pile-readonly");
        for ( const input of fieldset.querySelectorAll("input, select, textarea, button") ) input.disabled = true;
        first ??= fieldset;
      }
      const wasPile = !!this.document.parent?.getFlag(MODULE_ID, "wasPile");
      const target = first ?? (wasPile ? this.element.querySelector("fieldset.dlo-trap-contents") : null);
      if ( !target || target.querySelector(".dlo-pile-convert") ) return;
      const [key, icon, run] = first ? ["Make", "fa-box", pileActions.makeContainer] : ["Back", "fa-sack", pileActions.backToPile];
      const label = first ? loc("PileConvert.Make") : loc("PileConvert.Back");
      const hint = first ? loc("PileConvert.MakeHint") : loc("PileConvert.BackHint");
      const row = this.element.ownerDocument.createElement("div");
      row.className = "form-group dlo-pile-convert";
      const esc = text => foundry.utils.escapeHTML(text);
      row.innerHTML = `<button type="button" data-dlo-pile="${key}"><i class="fa-solid ${icon}" inert></i> ${esc(label)}</button>`
        + `<p class="hint">${esc(hint)}</p>`;
      row.querySelector("button").addEventListener("click", async () => { if ( await run?.(this.document) ) this.render(); });
      target.querySelector(":scope > legend")?.after(row);
    }
  };
}

/** Une section dessinée : classe, pictogramme dans la légende, phrase d'aide sous elle. */
export function decorateSection(fieldset, section) {
  const { hint } = sectionText(section);
  fieldset.classList.add("dlo-trap-section", `dlo-trap-${section.key.toLowerCase()}`);
  const legend = fieldset.querySelector(":scope > legend");
  if ( legend && !legend.querySelector("i") ) legend.insertAdjacentHTML("afterbegin", `<i class="${section.icon}" inert></i> `);
  if ( hint ) {
    const p = fieldset.ownerDocument.createElement("p");
    p.className = "hint dlo-trap-hint";
    p.textContent = hint;
    legend ? legend.after(p) : fieldset.prepend(p);
  }
}
