/**
 * Lot 1b (OBJ-24): the window where the GM chooses the outline colour of each kind of object on the ground, for the whole world,
 * with a button back to the original colours. Each change is saved at once (world setting `objectColors`). The pictograms do not
 * change with the colours (OBJ-22): the window shows them as a reminder.
 */
import { MODULE_ID, loc, setting } from "../shared.mjs";
import { COLOR_KEYS, DEFAULT_COLORS, normalizeColors } from "../core/object-look.mjs";

const { ApplicationV2 } = foundry.applications.api;

/** The pictogram shown beside each colour (FA solid classes of the glyphs in core/object-look.mjs PICTOS). */
const ROW_ICON = Object.freeze({ pile: null, container: null, trap: "fa-triangle-exclamation", disarmed: "fa-ban" });

export class ObjectColorsWindow extends ApplicationV2 {
  constructor(options={}) {
    super({ id: `${MODULE_ID}-object-colors`, ...options });
  }

  static DEFAULT_OPTIONS = {
    classes: ["dlo-loot", "dnd5e2", "titlebar", "das-themed", "dlo-object-colors"],
    window: { icon: "fa-solid fa-palette" },
    position: { width: 420, height: "auto" },
    actions: { resetColors: ObjectColorsWindow.#onReset }
  };

  static instance = null;

  /** Opens the window (GM), or brings it forward. */
  static show() {
    if ( !game.user.isGM ) return null;
    const app = ObjectColorsWindow.instance ?? new ObjectColorsWindow();
    ObjectColorsWindow.instance = app;
    const shown = app.rendered;
    app.render({ force: true });
    if ( shown ) app.bringToFront();
    return app;
  }

  get title() {
    return loc("ObjectColors.Title");
  }

  static async save(colors) {
    const clean = normalizeColors(colors);
    // Only what differs from the original colours is stored: a later change of an original colour reaches every world.
    const stored = Object.fromEntries(COLOR_KEYS.filter(k => clean[k] !== DEFAULT_COLORS[k]).map(k => [k, clean[k]]));
    await game.settings.set(MODULE_ID, "objectColors", stored);
    ObjectColorsWindow.instance?.render();
  }

  async _renderHTML() {
    const root = document.createElement("form");
    root.className = "dlo-body dlo-object-colors-body standard-form";
    root.addEventListener("submit", event => event.preventDefault());
    const colors = normalizeColors(setting("objectColors"));
    const rows = COLOR_KEYS.map(key => {
      const icon = ROW_ICON[key] ? `<i class="fa-solid ${ROW_ICON[key]}" data-tooltip="${loc("ObjectColors.PictoStays")}"></i>` : "";
      return `
      <div class="form-group">
        <label for="${this.id}-${key}">${loc(`ObjectColors.Kind.${key}`)}</label>
        <div class="form-fields">
          <input type="color" id="${this.id}-${key}" name="${key}" value="${colors[key]}">
          <span class="dlo-object-colors-icon">${icon}</span>
        </div>
      </div>`;
    }).join("");
    root.innerHTML = `
      <p class="hint">${loc("ObjectColors.Hint")}</p>
      ${rows}
      <footer class="form-footer">
        <button type="button" data-action="resetColors"><i class="fa-solid fa-rotate-left"></i> ${loc("ObjectColors.Reset")}</button>
      </footer>`;
    root.addEventListener("change", event => {
      const input = event.target;
      if ( !(input instanceof HTMLInputElement) || !COLOR_KEYS.includes(input.name) ) return;
      ObjectColorsWindow.save({ ...normalizeColors(setting("objectColors")), [input.name]: input.value });
    });
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  static async #onReset() {
    await ObjectColorsWindow.save(DEFAULT_COLORS);
  }

  _onClose(options) {
    super._onClose(options);
    if ( ObjectColorsWindow.instance === this ) ObjectColorsWindow.instance = null;
  }
}
