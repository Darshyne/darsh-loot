/**
 * Lot 4 (TRP-71): where the single trap window opens from. The five places that used to hold their own trap settings now hold only
 * a « Trapped » box and a « Trap… » button: the core's window of a door (wall) and of an actor's prototype token (what every token of
 * that kind is born with), the container's window (apps/trap-config.mjs, through `setTrapActions`); the « DAS · Trap » behavior's own
 * window *is* the trap window (a sheet that opens it instead of drawing itself). The core's window only ever sends the box: never the
 * trap's other settings. TRP-167: a placed token's window has no trap box any more, and « DAS · Trap » is not offered among the
 * behaviors to add to a region.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { route } from "./router.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { isTrapActor } from "../adapter/trapped.mjs";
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

/** A prototype token's window, Identity tab, an NPC only (TRP-71): the settings every trap token of this actor is born with. */
function onRenderPrototypeConfig(app, html) {
  if ( !game.user.isGM ) return;
  const root = (html instanceof HTMLElement) ? html : app.element;
  const tab = root?.querySelector('.tab[data-tab="identity"]');
  if ( !tab || tab.querySelector(".dlo-token-trap") ) return;
  const actor = app.actor ?? app.document?.actor ?? app.token?.actor;
  if ( actor?.type !== "npc" ) return;
  tab.append(trapBox(root, { className: "dlo-token-trap", legend: loc("TrapEditor.Box.TokenLegend"), label: loc("TrapEditor.Box.Token"),
    enabled: isTrapActor(actor), open: on => openTrapEditor(actor, { enabled: on }) }));
}

/**
 * TRP-167: the core's « create a region behavior » dialog does not offer « DAS · Trap »: a trap is dropped on the scene, or made from a
 * chest or a door. The type stays registered — zone traps already placed keep playing (TRP-154).
 */
export function hideTrapType(app, html) {
  const root = (html instanceof HTMLElement) ? html : app.element;
  root?.querySelector(`select[name="type"] option[value="${TRAP_ZONE}"]`)?.remove();
}

/** At `init`: the « DAS · Trap » behavior's window, and the container window's « Trap… » button. */
export function registerTrapEntryInit() {
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RegionBehavior, MODULE_ID, trapZoneSheet(),
    { types: [TRAP_ZONE], makeDefault: true, label: "DLO.TrapSections.SheetTrap" });
  setTrapActions({ open: (doc, options) => openTrapEditor(doc, options) });
}

export function registerTrapEntry() {
  route("renderWallConfig", "trapped door settings", onRenderWallConfig);
  route("renderPrototypeTokenConfig", "trap settings of an actor's tokens", onRenderPrototypeConfig);
  route("renderDialogV2", "no trap among the region behaviors to add", hideTrapType);
}
