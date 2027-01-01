/**
 * TRP-207, TRP-208: « Create a trap », step by step — one question per screen, the trap as it will be always on the right. The window holds
 * a plain draft (core/trap-creator.mjs) and writes nothing: « Create » hands it to `make` (runtime/trap-creator.mjs), and `done` tells the GM or has it placed once the window is closed. Closed before that,
 * it leaves nothing, and asks first when something was chosen.
 * It may start from a trap that exists: copied, or changed itself (« Edit the trap »: `editing`, its steps all open).
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { firstProblem, setCreatorValue, startCreator, stepFrom, stepProblem, stepsOf, withoutSource } from "../core/trap-creator.mjs";
import { fromTrap, rebase } from "../core/trap-creator-source.mjs";
import { TRAP_IMG, simpleIds, simpleLists } from "../adapter/simple-trap.mjs";
import { readTrap, trapSources } from "../adapter/trap-source.mjs";
import { followEditor } from "./trap-creator-text.mjs";
import { trapSheetOf } from "../adapter/trap-sheet.mjs";
import { effectFile } from "../core/trap-creator-effects.mjs";
import { volumeOf } from "../core/trap-fx.mjs";
import { Listening, effectStart, isSound, keepEffects, layEffects, levelSaid } from "./trap-creator-effects.mjs";
import { ART } from "./trap-creator-images.mjs";
import { creatorContext } from "./trap-creator-context.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = `modules/${MODULE_ID}/templates/trap-creator`;
/** What follows each keystroke: everything but the screen being typed in. */
const AROUND = ["steps", "side", "footer"];
/** Changing these changes what the screen itself shows. */
const REDRAWS = new Set(["from", "kind", "img", "sprung", "disarmed", "destroyed", "condition", "trigger", "triggerLength", "triggerTurn", "hits", "hitsLength", "hitsTurn", "hidden", "rearm", "trapVisual", "trapSound", "zoneVisual", "zoneSound", "loop"]);

export class TrapCreator extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {(state: object) => Promise<Actor>} options.make
   * @param {(actor: Actor, place: boolean) => void} options.done   `place`: « Create and place on the scene »
   * @param {() => string} options.noScene   why nothing can be placed now, or an empty text
   * @param {{ name?: string, folder?: string|null }} [options.given]
   * @param {Actor|null} [options.editing]   the trap to change
   */
  constructor({ make, done, noScene, given={}, editing=null, ...options }) {
    super(options);
    Object.assign(this, { make, done, noScene, editing });
    this.draft = startCreator({ img: TRAP_IMG, ...given });
    this.sources = { world: [], dmg: [] };
    if ( editing ) this.draft = fromTrap(readTrap(editing), { state: this.draft, edit: true });
    this.at = stepsOf(this.draft)[0];
    this.seen = editing ? stepsOf(this.draft).length - 1 : 0;
    this.ids = simpleIds(simpleLists());
    this.busy = this.touched = false;
    this.listening = new Listening(field => this.#showHeard(field));
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-trap-creator`,
    tag: "form",
    classes: ["dlo-loot", "dlo-trap-creator", "standard-form", "dnd5e2", "das-themed"],
    window: { icon: "fa-solid fa-burst", resizable: true },
    position: { width: 900, height: 730 },
    form: { handler: TrapCreator.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: { goStep: TrapCreator.#onGoStep, choose: TrapCreator.#onChoose, chooseFile: TrapCreator.#onChooseFile, hear: TrapCreator.#onHear, leave() { return this.close(); }, openSheet: TrapCreator.#onOpenSheet, createAndPlace() { return this.#create(true); } }
  };

  static PARTS = {
    steps: { template: `${TEMPLATES}/steps.hbs` },
    main: { template: `${TEMPLATES}/main.hbs`, scrollable: [""] },
    side: { template: `${TEMPLATES}/side.hbs`, scrollable: [""] },
    footer: { template: `${TEMPLATES}/footer.hbs` }
  };

  /** The one window, or null. */
  static instance = null;

  /** Opens the window; the one already open comes forward as it is — what was chosen in it is never lost —, and says so. */
  static show(options) {
    const open = TrapCreator.instance;
    // Below NONE, it is closing or its first drawing failed: it is no longer there. Being drawn for the first time, it is.
    if ( open && (open.state >= ApplicationV2.RENDER_STATES.NONE) ) {
      if ( open.rendered ) open.bringToFront();
      if ( options.editing && (options.editing === open.editing) ) return open;
      ui.notifications.warn(loc("TrapCreator.AlreadyOpen"));
      return open;
    }
    const app = TrapCreator.instance = new TrapCreator(options);
    app.render({ force: true }).catch(err => log.error("trap creator: the window was not drawn:", err));
    return app;
  }

  get title() {
    const name = this.draft.name.trim();
    if ( this.editing ) return loc("TrapCreator.Edit.Title", { name });
    return name ? loc("TrapCreator.TitleNamed", { name }) : loc("TrapCreator.Title");
  }

  /** Foundry's own render: the trap changed elsewhere, its sheet's or another window's. The screen being typed in is drawn again only if it changed. */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    if ( !options.renderContext || options.isFirstRender || !this.editing || this.busy ) return;
    const shown = () => { const { was, trap, ...answers } = this.draft; return JSON.stringify(answers); };
    this.#readText();
    const before = shown(), { text } = this.draft;
    this.#follow(this.editing);
    options.window = { ...options.window, title: this.title };
    const writing = (this.at === "text") && (this.draft.text === text) && !!this.element.querySelector("prose-mirror")?.contains(this.element.ownerDocument.activeElement);
    if ( writing || (shown() === before) ) options.parts = options.parts.filter(part => part !== "main");
  }

  async _prepareContext(options) {
    if ( options.isFirstRender && !this.editing ) this.sources = await trapSources();
    return { ...(await super._prepareContext(options)), ...creatorContext(this) };
  }

  /** « Next » is offered as soon as what was missing is typed, not when the field is left. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.querySelector('[name="name"], [data-field="from"]')?.focus();
    // Drawn again with its actor, closed when it is deleted.
    if ( this.editing ) this.editing.apps[this.id] = this;
    this.element.addEventListener("input", event => this.#onInput(event.target));
  }

  _preSyncPartState(partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state);
    if ( partId === "side" ) keepEffects(newElement, priorElement);
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    if ( options.parts.includes("main") ) this.editor = followEditor(this.element);
    if ( options.parts.includes("side") ) layEffects(this.element);
  }

  /** The GM's own words are taken as they are typed, and before this screen is left: a button of the editor says nothing. */
  #readText() {
    if ( this.editor ) this.#set("text", this.editor.read());
  }

  #onInput(el) {
    if ( el.closest("prose-mirror") ) return this.#readText();
    if ( !el.name ) return;
    this.#set(el.name, (el.type === "checkbox") ? el.checked : el.value);
    if ( el.type !== "range" ) return;
    el.nextElementSibling.value = levelSaid(el.name, el.value);
    const differ = el.closest("label").nextElementSibling;
    if ( differ?.matches(".dlo-differ") ) differ.remove();   // the same for both now
    if ( el.name === "volume" ) this.listening.louder(this.draft.effects.volume);
  }

  /** The trap read again, with what the GM touched here. True when the blow chosen here could not be kept: they are told. */
  #follow(actor) {
    this.#readText();
    const { state, lost, notes } = rebase(this.draft, readTrap(actor));
    this.draft = state;
    if ( lost ) ui.notifications.warn(loc("TrapCreator.Sheet.Grown"));
    if ( notes ) ui.notifications.warn(loc("TrapCreator.Text.Meanwhile"));
    return lost;
  }

  /** Not made: was it because the trap it comes from is no longer what the window showed? */
  async #changedMeanwhile() {
    if ( !this.draft.was || this.draft.sheet ) return false;
    const actor = await fromUuid(this.draft.source);
    return !!actor && this.#follow(actor);
  }

  /** The trap to copy: every screen takes its answers, all open at once. */
  async #copy(uuid) {
    this.wanted = uuid;
    const actor = uuid ? await fromUuid(uuid).catch(err => { log.warn("trap creator: the trap to copy:", err.message); return null; }) : null;
    if ( (this.wanted !== uuid) || !this.rendered || (this.draft.from !== "copy") || (this.at !== "start") ) return;
    if ( actor ) {
      this.draft = fromTrap(readTrap(actor), { state: this.draft, names: game.actors.map(a => a.name) });
      this.seen = stepsOf(this.draft).length - 1;
      this.touched = true;
    }
    else {
      if ( uuid ) ui.notifications.warn(loc("TrapCreator.Start.Gone"));
      this.draft = withoutSource(this.draft);
      this.seen = 0;
    }
    return this.render({ window: { title: this.title } });
  }

  /** « Listen » becomes « Stop » in place: the screen drawn again would start its videos over. */
  #showHeard(field) {
    for ( const button of this.element?.querySelectorAll('[data-action="hear"]') ?? [] ) button.classList.toggle("dlo-heard", button.dataset.field === field);
  }

  #set(field, value) {
    if ( field === "source" ) return this.#copy(value);
    const next = setCreatorValue(this.draft, field, value);
    if ( next === this.draft ) return;
    this.draft = next;
    this.touched = true;
    if ( field === this.listening.field ) this.listening.stop();
    if ( (field === "from") && !next.source ) this.seen = 0;
    this.render({ parts: REDRAWS.has(field) ? ["main", ...AROUND] : AROUND, window: { title: this.title } });
  }

  #go(step) {
    this.listening.stop();
    this.#readText();
    this.editor = null;
    this.at = step;
    this.seen = Math.max(this.seen, stepsOf(this.draft).indexOf(step));
    this.render().then(() => {
      const wrong = stepProblem(step, this.draft, this.ids);
      if ( wrong ) this.element.querySelector(`[name="${wrong.field}"]`)?.focus();
    });
  }

  static #onGoStep(event, target) { this.#go(target.dataset.step); }

  static #onChoose(event, target) { this.#set(target.dataset.field, target.dataset.value); }

  /** The trap's own image, one of its states' or an effect: an image or a video; a sound for an effect heard. */
  static #onChooseFile(event, target) {
    const { field="img" } = target.dataset;
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    const { img, images, effects } = this.draft, effect = effects[field];
    const current = effect ? (effectFile(effect) || effectStart(field)) : ((field === "img") ? img : images[field]) || ART;
    new FilePicker({ type: (effect && isSound(field)) ? "audio" : "imagevideo", current, callback: path => this.#set(field, path) }).render({ force: true });
  }

  static #onHear(event, { dataset: { field } }) { const { effects } = this.draft; return this.listening.toggle(field, effectFile(effects[field]), effects.volume ?? volumeOf(effects[field])); }

  static #onOpenSheet() { trapSheetOf(this.editing, this.draft.trap.activity).render({ force: true }); }

  /** « Next », « Create », « Save », or Enter in a field. */
  static async #onSubmit() {
    if ( this.busy || stepProblem(this.at, this.draft, this.ids) ) return;
    const next = stepFrom(this.at, 1, this.draft);
    if ( next ) return this.#go(next);
    return this.#create(false);
  }

  /** Made, then the window leaves the scene free. A creation refused keeps it. */
  async #create(place) {
    if ( this.busy ) return;
    const why = place && this.noScene();
    if ( why ) return void ui.notifications.warn(why);
    const missing = firstProblem(this.draft, this.ids);
    if ( missing ) return this.#go(missing);
    this.busy = true;
    await this.render({ parts: ["footer"] });
    let made = null, moved = false;
    try {
      made = await this.make(this.draft);
    } catch(err) {
      log.error("trap creator: the trap was not made:", err);
      moved = await this.#changedMeanwhile().catch(failure => { log.warn("trap creator: the trap was not read again:", failure.message); return false; });
      if ( !moved ) ui.notifications.error(loc(this.editing ? "TrapCreator.Edit.Failed" : "TrapCreator.Failed"));
    } finally { this.busy = false; }
    if ( !made && this.gone ) return this.close({ force: true });
    if ( !made ) return this.render(moved ? {} : { parts: ["footer"] });
    this.touched = false;
    await this.close();
    this.done(made, place);
  }

  /** The cross, Escape and « Cancel »: asked first when something was chosen. */
  async close(options={}) {
    // The trap was deleted: nothing left to change, whatever is being asked or saved.
    if ( this.editing && (options.renderContext === "deleteActor") ) {
      this.gone = true;
      if ( !this.busy ) { await this.question?.close(); return super.close(options); }
    }
    if ( this.busy || this.asking ) return this;
    this.#readText();
    if ( this.touched && this.rendered && !options.force ) {
      this.asking = true;
      const title = loc(this.editing ? "TrapCreator.Edit.LeaveTitle" : "TrapCreator.Leave.Title"), said = loc(this.editing ? "TrapCreator.Edit.LeaveText" : "TrapCreator.Leave.Text");
      const leave = await DialogV2.confirm({
        classes: ["dlo-loot", "dnd5e2", "das-themed"],
        window: { title, icon: "fa-solid fa-burst" },
        content: `<p><strong>${title}</strong></p><p>${said}</p>`,
        yes: { label: loc("TrapCreator.Leave.Yes"), icon: "fa-solid fa-trash" },
        no: { label: loc(this.editing ? "TrapCreator.Edit.LeaveNo" : "TrapCreator.Leave.No"), icon: "fa-solid fa-arrow-left", default: true },
        render: (event, dialog) => { this.question = dialog; },
        rejectClose: false
      }).finally(() => { this.asking = false; this.question = null; });
      if ( (leave !== true) || this.gone ) return this;
    }
    return super.close(options);
  }

  _onClose(options) {
    super._onClose(options);
    this.listening.stop();
    if ( this.editing ) delete this.editing.apps[this.id];
    if ( TrapCreator.instance === this ) TrapCreator.instance = null;
  }
}
