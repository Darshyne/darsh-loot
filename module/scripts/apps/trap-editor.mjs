/**
 * Lot 4 (TRP-40 to TRP-75): the single trap window, in dnd5e's look, for the five carriers (zone, container, door, token, prototype
 * token). A simple view and an advanced view, two tabs of one form. The window never works on the document: it edits a draft
 * (core/trap-draft.mjs) and « Save » hands it to `actions.saveDraft`, which writes only what changed. It writes nothing itself and does
 * not know `runtime/`: its gestures are passed in (`actions.saveDraft(initial, draft, options)`, `actions.pick(types, app)`,
 * `actions.reset()`, lot 4d's `exportFile` and `resolveImport`).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { setDraftValue, setSpotDc, numberProblem } from "../core/trap-draft.mjs";
import { isDmgActor } from "../adapter/trap-carrier.mjs";
import { editorContext, defaultName } from "./trap-editor-context.mjs";
import { initArea, areaChanged, chooseLayout, rotateLayout, setLayoutLength, exportedArea, importedArea } from "./trap-editor-area.mjs";
import { GROUP_ACTIONS, addTrashButton, applyNow, checkNoTrap, newTrap } from "./trap-editor-group.mjs";
import { FX_ACTIONS } from "./trap-editor-fx.mjs";
import { importTrapDialog, missingText } from "./trap-import-dialog.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = `modules/${MODULE_ID}/templates/trap-editor`;

/** What « Reset » writes at once (runtime/traps.mjs `resetTrap`). */
const STATE_PATHS = ["armed", "disarmed", "triggeredAt", "hidden.found", "source.hidden.found"];

/** Changing these redraws the banner (its pills). */
const HEADER_PATHS = new Set(["armed", "disarmed", "hidden.enabled", "hidden.found", "source.uuid"]);
/** Changing these redraws both views (the actor's activities, the band, the one DC). */
const BOTH_PATHS = new Set(["actor", "dmgActor", "spotDc", "hidden.dc", "source.hidden.dc", "source.uuid", "triggerRegion"]);

export class TrapEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {object} options.carrier   adapter/trap-carrier.mjs `carrierOf`
   * @param {object} options.actions   `save(changes) → boolean`, `pick(types, app) → uuid|null`, `reset() → void`
   */
  constructor({ carrier, actions, ...options }) {
    super({ id: `${MODULE_ID}-trap-editor-${carrier.doc.uuid.replaceAll(".", "-")}`, ...options });
    this.carrier = carrier;
    this.actions = actions;
    this.initial = carrier.draft;
    this.draft = structuredClone(carrier.draft);
    this.which = (!this.draft.actor || isDmgActor(this.draft.actor)) ? "dmg" : "own";
    /** What each element edited on the scene was before (UUID → `toObject()`): « Cancel » writes it back (TRP-42). */
    this.sceneSnapshots = new Map();
    initArea(this);   // lot 4b: the « Area hit » block
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["dlo-loot", "dlo-trap-editor", "standard-form", "dnd5e2", "das-themed"],
    window: { icon: "fa-solid fa-burst", resizable: true },
    position: { width: 640, height: "auto" },
    form: { handler: TrapEditor.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      which: TrapEditor.#onWhich,
      removeActor: TrapEditor.#onRemoveActor,
      pick: TrapEditor.#onPick,
      clearElement: TrapEditor.#onClearElement,
      goCard: TrapEditor.#onGoCard,
      editOnScene: TrapEditor.#onEditOnScene,
      reset: TrapEditor.#onReset,
      cancel: TrapEditor.#onCancel,
      areaLayout: TrapEditor.#onAreaLayout,
      areaRotate: TrapEditor.#onAreaRotate,
      ...GROUP_ACTIONS,   // lot 4c: lock, trash
      ...FX_ACTIONS,
      exportTrap: TrapEditor.#onExport,
      importTrap: TrapEditor.#onImport
    }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/header.hbs` },
    simple: { template: `${TEMPLATES}/simple.hbs`, templates: [`${TEMPLATES}/area.hbs`, `${TEMPLATES}/fx.hbs`], scrollable: [""] },
    advanced: { template: `${TEMPLATES}/advanced.hbs`, templates: [`${TEMPLATES}/element.hbs`, `${TEMPLATES}/detect.hbs`, `${TEMPLATES}/kind.hbs`], scrollable: [""] },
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
    return name ? loc("TrapEditor.Title", { name }) : loc("TrapEditor.TitleBare");
  }

  async _prepareContext(options) {
    return { ...(await super._prepareContext(options)), ...(await editorContext(this)) };
  }

  /** Each field change updates the draft; the other view and the banner are redrawn from it. */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    const now = event.target.closest?.("[data-apply]");
    if ( now ) return applyNow(this, now);   // lot 4c: written at once, not in the draft
    if ( event.target.dataset?.area === "length" ) return setLayoutLength(this, event.target.value);
    const el = event.target.closest?.("[data-draft]");
    if ( !el ) return;
    const path = el.dataset.draft;
    const value = (el.type === "checkbox") ? el.checked : el.value;
    if ( !this.#checkNumber(el, (path === "spotDc") ? "hidden.dc" : path, value) ) return;
    if ( path === "spotDc" ) this.draft = setSpotDc(this.draft, value);
    else if ( path === "dmgActor" ) this.draft = setDraftValue(setDraftValue(this.draft, "actor", value), "activity", "");
    else if ( path === "actor" ) this.draft = setDraftValue(setDraftValue(this.draft, "actor", value), "activity", "");
    else this.draft = setDraftValue(this.draft, path, value);
    if ( (path === "actor") || (path === "dmgActor") ) this.#forgetImport();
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
    if ( options.isFirstRender ) this.actions.preview?.(this.draft, this.area);
    this.#applyToggles();
    for ( const zone of this.element.querySelectorAll("[data-dlo-drop]") ) {
      zone.addEventListener("dragover", event => event.preventDefault());
      zone.addEventListener("drop", this.#onDropActor.bind(this));
    }
  }

  /** What shows or folds without a redraw: the rearm delay, the « To discover » blocks (TRP-73). */
  #applyToggles() {
    const root = this.element;
    if ( !root ) return;
    for ( const el of root.querySelectorAll("[data-show-rearm]") ) el.hidden = this.draft.rearm !== el.dataset.showRearm;
    for ( const el of root.querySelectorAll("[data-show-pick]") ) el.hidden = foundry.utils.getProperty(this.draft, el.dataset.showPick) !== "pick";
    for ( const el of root.querySelectorAll("[data-fold]") ) el.hidden = !foundry.utils.getProperty(this.draft, el.dataset.fold);
  }

  /** An actor dropped on the window (sidebar, compendium) becomes the trap actor (TRP-40, « My own trap »). */
  #onDropActor(event) {
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const data = TextEditor.getDragEventData(event);
    if ( (data?.type !== "Actor") || !data.uuid || this.carrier.actor ) return;
    event.preventDefault();
    event.stopPropagation();
    this.draft = setDraftValue(setDraftValue(this.draft, "actor", data.uuid), "activity", "");
    this.#forgetImport();
    this.which = isDmgActor(data.uuid) ? "dmg" : "own";
    this.render();
  }

  /** Closing without « Save » (« Cancel », the cross, even during « Edit on the scene ») puts back what was edited on the scene. */
  _onClose(options) {
    super._onClose(options);
    TrapEditor.open.delete(this.carrier.doc.uuid);
    this.actions.stopSceneEdit?.(this);
    this.actions.clearPreview?.();
    const reverted = this.sceneSnapshots.size ? this.actions.revert?.(new Map(this.sceneSnapshots)) : null;
    // Lot 5 (TRP-42): a creation closed without « Save » leaves nothing, once what was edited on the scene is put back.
    if ( this.created ) Promise.resolve(reverted).then(() => this.actions.undoCreate?.());
  }

  /** Does the window hold something « Save » has not written yet (a field, the area, an element edited on the scene)? */
  get unsaved() {
    return (JSON.stringify(this.draft) !== JSON.stringify(this.initial)) || !!areaChanged(this) || (this.sceneSnapshots.size > 0)
      || !!this.element?.querySelector(".dlo-invalid");
  }

  /** Lot 5d: closes as « Cancel » does, and resolves once what was edited on the scene is back in place. */
  async cancel() {
    const snapshots = new Map(this.sceneSnapshots);
    this.sceneSnapshots.clear();
    await this.close();
    if ( snapshots.size ) await this.actions.revert?.(snapshots);
  }

  /** « Which trap? »: a DMG trap or the GM's own (nothing is written until « Save »). */
  static #onWhich(event, target) {
    this.which = target.value;
    this.render();
  }

  static #onRemoveActor() {
    this.#forgetImport();
    this.draft = setDraftValue(setDraftValue(this.draft, "actor", null), "activity", "");
    this.render();
  }

  /** « Pick on the scene »: the window steps aside, the GM clicks a region or a tile; the draft takes it (TRP-63). */
  static async #onPick(event, target) {
    const { path, types } = target.dataset;
    const uuid = await this.actions.pick(types.split(","), this);
    if ( !uuid ) return;
    this.draft = setDraftValue(this.draft, path, uuid);
    this.render();
  }

  /** « Edit on the scene » (TRP-41): the core's gestures, then « Done »; what the trap's elements were is kept for « Cancel ». */
  static async #onEditOnScene(event, target) {
    const keep = before => { for ( const [key, data] of before ) if ( !this.sceneSnapshots.has(key) ) this.sceneSnapshots.set(key, data); };
    const done = await this.actions.editOnScene?.(target.dataset.uuid, this, keep);
    if ( done ) this.render();
  }

  /** « None »: the element goes back to its default (the zone itself, the opener, no origin). */
  static #onClearElement(event, target) {
    this.draft = setDraftValue(this.draft, target.dataset.path, null);
    this.render();
  }

  /** The chain Trigger → Origin → Effect area: each link brings its card into view. */
  static #onGoCard(event, target) {
    this.element.querySelector(`fieldset[data-card="${target.dataset.card}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /**
   * « Reset » (TRP-67): written at once, like the menu's « Reset the trap ». The state fields of the draft follow what was written,
   * so « Save » does not write the old state back; the rest of the draft is kept.
   */
  static async #onReset() {
    const fresh = await this.actions.reset();
    if ( !fresh ) return;
    for ( const path of STATE_PATHS ) {
      const value = foundry.utils.getProperty(fresh, path);
      if ( value === undefined ) continue;
      foundry.utils.setProperty(this.initial, path, value);
      foundry.utils.setProperty(this.draft, path, value);
    }
    this.render();
  }

  /** Lot 4b: a layout of the « Area hit » block, « Rotate » (apps/trap-editor-area.mjs). */
  static #onAreaLayout(event, target) { chooseLayout(this, target.dataset.layout); }
  static #onAreaRotate() { rotateLayout(this); }

  /** Another actor chosen after an import: the file's DCs no longer win over the new actor's. */
  #forgetImport() {
    this.imported = [];
  }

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
    const check = await checkNoTrap(this);   // TRP-111
    if ( !check ) return;
    let saved = false;
    try {
      saved = await this.actions.saveDraft(this.initial, this.draft,
        { area: areaChanged(this), imported: this.imported ?? [] });
    }
    catch(err) { log.warn("trap editor: save failed:", err.message); }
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
    if ( saved ) { this.#forgetImport(); this.sceneSnapshots.clear(); this.created = false; return this.close(); }
    ui.notifications.warn(loc("TrapEditor.SaveFailed"));
  }
}
