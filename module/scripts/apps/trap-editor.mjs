/**
 * Lot 4 (TRP-40 to TRP-75): the single trap window, in dnd5e's look, for the five carriers (zone, container, door, token, prototype
 * token). A simple view and an advanced view, two tabs of one form. The window never works on the document: it edits a draft
 * (core/trap-draft.mjs) and « Save » hands it to `actions.saveDraft`, which writes only what changed. It writes nothing itself and does
 * not know `runtime/`: its gestures are passed in (`actions.saveDraft(initial, draft, options)`,
 * `actions.editOnScene(elements, app, keep)`, `actions.reset()`, lot 4d's `exportFile` and `resolveImport`).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { setDraftValue, setSpotDc, setSourceLike, numberProblem } from "../core/trap-draft.mjs";
import { isDmgActor } from "../adapter/trap-carrier.mjs";
import { editorContext, defaultName } from "./trap-editor-context.mjs";
import { initArea, areaChanged, chooseLayout, rotateLayout, setLayoutLength, setAim, orientShot, exportedArea, importedArea, zonesMissing } from "./trap-editor-area.mjs";
import { GROUP_ACTIONS, addTrashButton, applyNow, checkNoTrap, newTrap, takeState } from "./trap-editor-group.mjs";
import { FX_ACTIONS } from "./trap-editor-fx.mjs";
import { SCENE_ACTIONS } from "./trap-editor-scene.mjs";
import { ZONES_ACTIONS } from "./trap-editor-zones.mjs";
import { word } from "./trap-editor-words.mjs";
import { STRIKE_ACTIONS, chooseActor, followActor, onDropActor } from "./trap-editor-strike.mjs";
import { SIMPLE_ACTIONS, checkSimple, onSimpleChange, simpleUnsaved } from "./trap-editor-simple.mjs";
import { askScope } from "./trap-editor-scope.mjs";
import { importTrapDialog, missingText } from "./trap-import-dialog.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = `modules/${MODULE_ID}/templates/trap-editor`;

/** Changing these redraws the banner (its pills). */
const HEADER_PATHS = new Set(["armed", "disarmed", "hidden.enabled", "hidden.found"]);
/** Changing these redraws both views (the actor's activities, the band, the one DC). */
const BOTH_PATHS = new Set(["actor", "dmgActor", "spotDc", "hidden.dc", "source.hidden.dc", "source.likeTrigger", "disarmDc"]);

export class TrapEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {object} options.carrier   adapter/trap-carrier.mjs `carrierOf`
   * @param {object} options.actions   the gestures of runtime/trap-editor.mjs `openTrapEditor`
   */
  constructor({ carrier, actions, ...options }) {
    super({ id: `${MODULE_ID}-trap-editor-${carrier.doc.uuid.replaceAll(".", "-")}`,
      ...((carrier.draft.variant === "hazard") ? { window: { icon: "fa-solid fa-biohazard" } } : {}), ...options });   // TRP-138
    this.carrier = carrier;
    this.actions = actions;
    this.initial = carrier.draft;
    this.draft = structuredClone(carrier.draft);
    this.which = (!this.draft.actor || isDmgActor(this.draft.actor)) ? "dmg" : "own";
    /** What each element edited on the scene was before (UUID → `toObject()`): « Cancel » writes it back (TRP-42). */
    this.sceneSnapshots = new Map();
    /** TRP-156: the parts of a trap token whose zone was drawn from this window, not saved yet. */
    this.drawnParts = new Set();
    initArea(this);   // lot 4b: the « Area hit » block
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["dlo-loot", "dlo-trap-editor", "standard-form", "dnd5e2", "das-themed"],
    window: { icon: "fa-solid fa-burst", resizable: true },
    position: { width: 640, height: "auto" },
    form: { handler: TrapEditor.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      ...STRIKE_ACTIONS,
      ...SIMPLE_ACTIONS,
      goCard: TrapEditor.#onGoCard,
      reset: TrapEditor.#onReset,
      cancel: TrapEditor.#onCancel,
      areaLayout: TrapEditor.#onAreaLayout,
      areaRotate: TrapEditor.#onAreaRotate,
      areaOrient() { return orientShot(this); },   // TRP-165
      ...GROUP_ACTIONS,   // lot 4c: lock, trash
      ...FX_ACTIONS,
      ...SCENE_ACTIONS,   // TRP-133: edit the regions, edit the image
      ...ZONES_ACTIONS,   // TRP-206: the zones kept on the actor
      exportTrap: TrapEditor.#onExport,
      importTrap: TrapEditor.#onImport
    }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/header.hbs` },
    simple: { template: `${TEMPLATES}/simple.hbs`, templates: [`${TEMPLATES}/simple-trap.hbs`, `${TEMPLATES}/area.hbs`, `${TEMPLATES}/zones.hbs`, `${TEMPLATES}/fx.hbs`, `${TEMPLATES}/state.hbs`], scrollable: [""] },
    advanced: { template: `${TEMPLATES}/advanced.hbs`, templates: [`${TEMPLATES}/element.hbs`, `${TEMPLATES}/detect.hbs`, `${TEMPLATES}/goes-off.hbs`, `${TEMPLATES}/tools.hbs`], scrollable: [""] },
    footer: { template: `${TEMPLATES}/footer.hbs` }
  };

  static TABS = {
    view: {
      tabs: [
        { id: "simple", icon: "fa-solid fa-feather", label: "DLO.TrapEditor.View.simple" },
        { id: "advanced", icon: "fa-solid fa-sliders", label: "DLO.TrapEditor.View.advanced" }
      ],
      initial: "simple"
    }
  };

  /** One window per carrier (UUID → window). */
  static open = new Map();

  /**
   * Opens the window on a carrier, or brings forward the one already open.
   * @param {object} carrier
   * @param {object} actions
   * @param {{ enabled?: boolean, created?: boolean }} [options]  `enabled`: the « Trapped » box was just ticked in the core's window
   *   (TRP-71); `created` (lot 5, TRP-42): the trap was just made — closing without « Save » removes it (`actions.undoCreate`)
   */
  static show(carrier, actions, { enabled=false, created=false }={}) {
    const existing = TrapEditor.open.get(carrier.doc.uuid);
    if ( existing ) { existing.render({ force: true }); existing.bringToFront(); return existing; }
    const app = new TrapEditor({ carrier, actions });
    if ( enabled ) app.draft.enabled = true;
    app.created = created;
    TrapEditor.open.set(carrier.doc.uuid, app);
    app.render({ force: true });
    return app;
  }

  get title() {
    const name = this.draft.label || defaultName(this.carrier);
    return name ? word(this.draft, "title", { name }) : word(this.draft, "titleBare");
  }

  async _prepareContext(options) {
    return { ...(await super._prepareContext(options)), ...(await editorContext(this)) };
  }

  /** Each field change updates the draft; the other view and the banner are redrawn from it. */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    if ( event.target.dataset?.simple ) return onSimpleChange(this, event.target);   // TRP-117: beside the draft
    const now = event.target.closest?.("[data-apply]");
    if ( now ) return applyNow(this, now);   // lot 4c: written at once, not in the draft
    if ( event.target.dataset?.area === "length" ) return setLayoutLength(this, event.target.value, event.target.dataset.part);
    if ( event.target.dataset?.area === "aim" ) return setAim(this, event.target.value);   // TRP-165
    const el = event.target.closest?.("[data-draft]");
    if ( !el ) return;
    const path = el.dataset.draft;
    const value = (el.type === "checkbox") ? el.checked : el.value;
    if ( !this.#checkNumber(el, (path === "spotDc") ? "hidden.dc" : path, value) ) return;
    if ( path === "spotDc" ) this.draft = setSpotDc(this.draft, value);
    else if ( path === "source.likeTrigger" ) this.draft = setSourceLike(this.draft, value, this.initial);   // TRP-136
    else if ( (path === "dmgActor") || (path === "actor") ) chooseActor(this, value);
    else this.draft = setDraftValue(this.draft, path, value);
    this.#applyToggles();
    this.#redraw(path, el);
  }

  /** A number out of the schema's bounds: the field is marked and says why, the draft keeps the old value (no silent fix). */
  #checkNumber(el, path, value) {
    const bounds = numberProblem(path, value);
    const text = !bounds ? "" : (bounds.max === undefined) ? loc("TrapEditor.Invalid.Min", { min: bounds.min })
      : loc("TrapEditor.Invalid.Range", { min: bounds.min, max: bounds.max });
    el.classList.toggle("dlo-invalid", !!bounds);
    el.setCustomValidity?.(text);
    if ( bounds ) el.reportValidity?.();
    return !bounds;
  }

  /** Redraws what shows this field elsewhere: never the part being typed in (it already shows the value). */
  #redraw(path, el) {
    const here = el.closest("[data-application-part]")?.dataset.applicationPart;
    const views = Object.keys(this.constructor.PARTS).filter(p => !["header", "footer"].includes(p));
    const parts = new Set(views.filter(p => (p !== here) || BOTH_PATHS.has(path)));
    if ( HEADER_PATHS.has(path) ) parts.add("header");
    if ( parts.size ) this.render({ parts: [...parts] });
  }

  /** Lot 4c (TRP-68): the trash in the title bar. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    addTrashButton(this, frame);
    return frame;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.#applyToggles();
    for ( const zone of this.element.querySelectorAll("[data-dlo-drop]") ) {
      zone.addEventListener("dragover", event => event.preventDefault());
      zone.addEventListener("drop", event => onDropActor(this, event));
    }
  }

  /** What shows or folds without a redraw: the rearm delay, the « To discover » blocks (TRP-73), the origin's detection (TRP-136). */
  #applyToggles() {
    const root = this.element;
    if ( !root ) return;
    for ( const el of root.querySelectorAll("[data-show-rearm]") ) el.hidden = this.draft.rearm !== el.dataset.showRearm;
    for ( const el of root.querySelectorAll("[data-show-pick]") ) el.hidden = foundry.utils.getProperty(this.draft, el.dataset.showPick) !== "pick";
    for ( const el of root.querySelectorAll("[data-fold]") ) el.hidden = !foundry.utils.getProperty(this.draft, el.dataset.fold);
    for ( const el of root.querySelectorAll("[data-unfold]") ) el.hidden = !!foundry.utils.getProperty(this.draft, el.dataset.unfold);
  }

  /** Closing without « Save » (« Cancel », the cross, even in the middle of an edit on the scene) puts back what was edited on the scene. */
  _onClose(options) {
    super._onClose(options);
    TrapEditor.open.delete(this.carrier.doc.uuid);
    followActor(this, null);
    this.actions.stopSceneEdit?.(this);
    this.actions.clearPreview?.();
    const undone = this.drawnParts.size ? this.actions.undoDraw?.([...this.drawnParts], this.initial) : null;
    const reverted = this.sceneSnapshots.size ? this.actions.revert?.(new Map(this.sceneSnapshots)) : null;
    // Lot 5 (TRP-42): a creation closed without « Save » leaves nothing, once its zones are taken back and what was edited is put back.
    this.closing = Promise.all([undone, reverted]).then(() => (this.created ? this.actions.undoCreate?.() : null));
  }

  /** Does the window hold something « Save » has not written yet (a field, the area, an element edited on the scene)? */
  get unsaved() {
    return (JSON.stringify(this.draft) !== JSON.stringify(this.initial)) || !!areaChanged(this) || !!areaChanged(this, "trigger") || (this.sceneSnapshots.size > 0) || (zonesMissing(this).length > 0) || simpleUnsaved(this)
      || !!this.element?.querySelector(".dlo-invalid");
  }

  /** Lot 5d: closes as « Cancel » does, and resolves once what was drawn or edited on the scene is back in place. */
  async cancel() {
    await this.close();
    await this.closing;
  }

  /** The chain Trigger → Origin → Effect area: each link brings its card into view. */
  static #onGoCard(event, target) {
    this.element.querySelector(`fieldset[data-card="${target.dataset.card}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /**
   * « Rearm the trap » (TRP-67, TRP-169): written at once, like the menu's.
   */
  static async #onReset() {
    takeState(this, await this.actions.reset());
  }

  /** Lot 4b: a layout of the « Area hit » block, « Rotate » (apps/trap-editor-area.mjs). */
  static #onAreaLayout(event, target) { chooseLayout(this, target.dataset.layout, target.dataset.part); }
  static #onAreaRotate(event, target) { rotateLayout(this, target.dataset.part); }

  /** « Export » (lot 4d, TRP-43): the trap as the window shows it now, saved or not. */
  static async #onExport() {
    await this.actions.exportFile?.(this.draft, this.draft.label || defaultName(this.carrier), exportedArea(this));
  }

  /** « Import » (lot 4d): a file fills the draft; its trap actor is relinked when it is here, else the GM chooses one (TRP-94). */
  static async #onImport() {
    const plan = await importTrapDialog(this.draft, file => this.actions.resolveImport(file), this.areaInfo ?? null);
    if ( !plan ) return;
    this.draft = plan.draft;
    this.imported = plan.checks;
    if ( plan.area ) importedArea(this, plan.area);
    this.which = (this.draft.actor && !isDmgActor(this.draft.actor)) ? "own" : "dmg";
    for ( const m of plan.missing ) ui.notifications.warn(missingText(m, { html: true }));
    this.render();
  }

  /** « Cancel »: the draft is thrown away; nothing was written. */
  static #onCancel() {
    this.close();
  }

  /**
   * « Save »: only what changed since the window opened (core/trap-draft.mjs `draftChanges`) and the area (lot 4b); after an import, the
   * DCs the file brought win over the actor's text (runtime/trap-export.mjs `saveDraft`).
   */
  static async #onSubmit() {
    if ( this.element.querySelector(".dlo-invalid") ) {
      ui.notifications.warn(loc("TrapEditor.Invalid.Save"));
      return;
    }
    const [missing] = zonesMissing(this);   // TRP-189
    if ( missing ) {
      ui.notifications.warn(loc("TrapToken.Zone.Missing", { part: loc((missing === "trigger") ? "TrapToken.When.Legend" : "TrapToken.Hits.Legend") }));
      this.changeTab("simple", "view");
      this.element.querySelector(`[data-action="zoneByHand"][data-part="${missing}"]`)?.scrollIntoView({ block: "center" });
      return;
    }
    if ( this.saving ) return;   // a second click while a question is open or while the first one writes
    const simple = checkSimple(this, this.draft.label || defaultName(this.carrier));   // TRP-117
    this.saving = true;
    let check = null, scope = null, saved = false;
    try {
      check = (simple !== false) && await checkNoTrap(this);   // TRP-111
      scope = check && await askScope(this, simple);   // TRP-174
      if ( !scope ) return;
      saved = await this.actions.saveDraft(this.initial, this.draft,
        { area: areaChanged(this), trigger: areaChanged(this, "trigger"), imported: this.imported ?? [], simple, scope });
    }
    catch(err) { log.warn("trap editor: save failed:", err.message); }
    finally { this.saving = false; }
    // « Save » keeps a trap just created, even unchanged (lot 5, TRP-42): it must not be removed on closing, and it goes in play —
    // unless the GM ticked « out of play » in this window. A failed « Save » leaves it out of play, its window open.
    if ( saved ) {
      try {
        if ( check === "hold" ) await this.actions.holdNoTrap?.({ born: newTrap(this) && !this.createdMasked });
        else if ( !this.created ) await this.actions.releaseWithTrap?.();
        else if ( !this.createdMasked ) await this.actions.putInPlay?.();
      }
      catch(err) { log.warn("trap editor: in or out of play failed:", err.message); saved = false; }
    }
    if ( saved ) { this.imported = []; this.sceneSnapshots.clear(); this.drawnParts.clear(); this.created = false; return this.close(); }
    ui.notifications.warn(word(this.draft, "saveFailed"));
  }
}
