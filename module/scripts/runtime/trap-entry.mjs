/**
 * Lot 4 (TRP-71): where the single trap window opens from. The five places that used to hold their own trap settings now hold only
 * a « Trapped » box and a « Trap… » button: the core's window of a door (wall) and of a token or prototype token, the container's
 * window (apps/trap-config.mjs, through `setTrapActions`); the « DAS · Trap » behavior's own window *is* the trap window (a sheet that
 * opens it instead of drawing itself). The core's window only ever sends the box: never the trap's other settings.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { isTrapActor, isTrapToken } from "../adapter/trapped.mjs";
import { setTrapActions } from "../apps/trap-config.mjs";
import { openTrapEditor } from "./trap-editor.mjs";

const BOX = `flags.${MODULE_ID}.trap.enabled`;

/**
 * The « DAS · Trap » behavior's window: never drawn, the trap window opens instead (study of lot 4, §D: a sheet class rather than a
 * window that opens then closes, which would flicker).
 */
function trapZoneSheet() {
  return class TrapZoneSheet extends foundry.applications.sheets.RegionBehaviorConfig {
    async render() {
      openTrapEditor(this.document);
      return this;
    }
  };
}

/**
 * The box and the button, as a fieldset of the core's window. `className` keeps the name the ambience image section anchors on
 * (runtime/handout.mjs).
 * @param {HTMLElement} root   where to add it
 * @param {object} o
 * @param {string} o.className  `dlo-wall-trap` or `dlo-token-trap`
 * @param {string} o.legend     translated
 * @param {string} o.label      the box's label, translated
 * @param {boolean} o.enabled
 * @param {Function} o.open     `enabled → void`
 */
function trapBox(root, { className, legend, label, enabled, open }) {
  const doc = root.ownerDocument;
  const fieldset = doc.createElement("fieldset");
  fieldset.className = `${className} dlo-trap-box`;
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  fieldset.innerHTML = `<legend><i class="fa-solid fa-burst" inert></i> ${esc(legend)}</legend>
    <div class="form-group">
      <label>${esc(label)}</label>
      <div class="form-fields">
        <input type="checkbox" name="${BOX}" ${enabled ? "checked" : ""}>
        <button type="button" class="dlo-trap-open"><i class="fa-solid fa-burst" inert></i> ${esc(loc("TrapEditor.Open"))}</button>
      </div>
      <p class="hint">${esc(loc("TrapEditor.Box.Hint"))}</p>
    </div>`;
  const box = fieldset.querySelector("input");
  fieldset.querySelector("button").addEventListener("click", event => { event.preventDefault(); open(box.checked); });
  return fieldset;
}

/** A door's window (TRP-71): « Trapped » and « Trap… », before the core's footer. */
function onRenderWallConfig(app, html) {
  if ( !game.user.isGM || !app.document ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  if ( !root || root.querySelector(".dlo-wall-trap") ) return;
  const wall = app.document;
  const fieldset = trapBox(root, { className: "dlo-wall-trap", legend: loc("TrapEditor.Box.DoorLegend"), label: loc("TrapEditor.Box.Door"),
    enabled: wall.getFlag(MODULE_ID, "trap")?.enabled === true, open: enabled => openTrapEditor(wall, { enabled }) });
  const footer = root.querySelector(".form-footer");
  if ( footer ) footer.before(fieldset);
  else root.append(fieldset);
  app.setPosition?.({ height: "auto" });
}

/** A placed token's or a prototype token's window, Identity tab, an NPC only (TRP-71). */
function onRenderTokenConfig(app, html) {
  if ( !game.user.isGM ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  const tab = root?.querySelector('.tab[data-tab="identity"]');
  if ( !tab || tab.querySelector(".dlo-token-trap") ) return;
  const prototype = app.document?.documentName !== "Token";
  const actor = prototype ? (app.actor ?? app.document?.actor ?? app.token?.actor) : app.document.actor;
  if ( actor?.type !== "npc" ) return;
  const raw = (prototype ? actor.prototypeToken?.flags?.[MODULE_ID]?.trap : app.document.getFlag(MODULE_ID, "trap")) ?? {};
  const enabled = (typeof raw.enabled === "boolean") ? raw.enabled : (prototype ? isTrapActor(actor) : isTrapToken(app.document));
  const target = prototype ? actor : app.document;
  tab.append(trapBox(root, { className: "dlo-token-trap", legend: loc("TrapEditor.Box.TokenLegend"), label: loc("TrapEditor.Box.Token"),
    enabled, open: on => openTrapEditor(target, { enabled: on }) }));
}

/** At `init`: the « DAS · Trap » behavior's window, and the container window's « Trap… » button. */
export function registerTrapEntryInit() {
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RegionBehavior, MODULE_ID, trapZoneSheet(),
    { types: [TRAP_ZONE], makeDefault: true, label: "DLO.TrapSections.SheetTrap" });
  setTrapActions({ open: (doc, options) => openTrapEditor(doc, options) });
}

export function registerTrapEntry() {
  route("renderWallConfig", "trapped door settings", onRenderWallConfig);
  route("renderTokenConfig", "trap token settings", onRenderTokenConfig);
  route("renderPrototypeTokenConfig", "trap token settings", onRenderTokenConfig);
}
