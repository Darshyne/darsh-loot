/**
 * TRP-207, TRP-208: « Create a trap », step by step — one question per screen, the trap as it will be always on the right. The window holds
 * a plain draft (core/trap-creator.mjs) and writes nothing: « Create » hands it to `make` (runtime/trap-creator.mjs), and `done` tells the GM or has it placed once the window is closed. Closed before that,
 * it leaves nothing, and asks first when something was chosen.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { CREATOR_STEPS, firstProblem, setCreatorValue, startCreator, stepFrom, stepProblem } from "../core/trap-creator.mjs";
import { TRAP_IMG, simpleIds, simpleLists } from "../adapter/simple-trap.mjs";
import { creatorContext } from "./trap-creator-context.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = `modules/${MODULE_ID}/templates/trap-creator`;
/** What follows each keystroke: everything but the screen being typed in. */
const AROUND = ["steps", "side", "footer"];
/** Changing these changes what the screen itself shows. */
const REDRAWS = new Set(["kind", "img", "condition", "trigger", "triggerLength", "triggerTurn", "hits", "hitsLength", "hitsTurn", "hidden", "rearm"]);

export class TrapCreator extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {(state: object) => Promise<Actor>} options.make
   * @param {(actor: Actor, place: boolean) => void} options.done   `place`: « Create and place on the scene »
   * @param {() => string} options.noScene   why nothing can be placed now, or an empty text
   * @param {{ name?: string, folder?: string|null }} [options.given]
   */
  constructor({ make, done, noScene, given={}, ...options }) {
    super(options);
    Object.assign(this, { make, done, noScene });
    this.draft = startCreator({ img: TRAP_IMG, ...given });
    this.at = CREATOR_STEPS[0];
    this.seen = 0;
    this.ids = simpleIds(simpleLists());
    this.busy = this.touched = false;
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-trap-creator`,
    tag: "form",
    classes: ["dlo-loot", "dlo-trap-creator", "standard-form", "dnd5e2", "das-themed"],
    window: { icon: "fa-solid fa-burst", resizable: true },
    position: { width: 900, height: 640 },
    form: { handler: TrapCreator.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: { goStep: TrapCreator.#onGoStep, choose: TrapCreator.#onChoose, chooseFile: TrapCreator.#onChooseFile, leave() { return this.close(); }, createAndPlace() { return this.#create(true); } }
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
      ui.notifications.warn(loc("TrapCreator.AlreadyOpen"));
      return open;
    }
    const app = TrapCreator.instance = new TrapCreator(options);
    app.render({ force: true }).catch(err => log.error("trap creator: the window was not drawn:", err));
    return app;
  }

  get title() {
    const name = this.draft.name.trim();
    return name ? loc("TrapCreator.TitleNamed", { name }) : loc("TrapCreator.Title");
  }

  async _prepareContext(options) {
    return { ...(await super._prepareContext(options)), ...creatorContext(this) };
  }

  /** « Next » is offered as soon as what was missing is typed, not when the field is left. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.querySelector('[name="name"]')?.focus();
    this.element.addEventListener("input", event => this.#onInput(event.target));
  }

  #onInput(el) {
    if ( !el.name ) return;
    this.#set(el.name, (el.type === "checkbox") ? el.checked : el.value);
  }

  #set(field, value) {
    const next = setCreatorValue(this.draft, field, value);
    if ( next === this.draft ) return;
    this.draft = next;
    this.touched = true;
    this.render({ parts: REDRAWS.has(field) ? ["main", ...AROUND] : AROUND, window: { title: this.title } });
  }

  #go(step) {
    this.at = step;
    this.seen = Math.max(this.seen, CREATOR_STEPS.indexOf(step));
    this.render();
  }

  static #onGoStep(event, target) { this.#go(target.dataset.step); }

  static #onChoose(event, target) { this.#set(target.dataset.field, target.dataset.value); }

  static #onChooseFile() {
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    new FilePicker({ type: "image", current: this.draft.img, callback: path => this.#set("img", path) }).render({ force: true });
  }

  /** « Next », « Create », or Enter in a field. */
  static async #onSubmit() {
    if ( this.busy || stepProblem(this.at, this.draft, this.ids) ) return;
    const next = stepFrom(this.at, 1);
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
    let made = null;
    try {
      made = await this.make(this.draft);
    } catch(err) {
      log.error("trap creator: the trap was not made:", err);
      ui.notifications.error(loc("TrapCreator.Failed"));
    } finally { this.busy = false; }
    if ( !made ) return this.render({ parts: ["footer"] });
    this.touched = false;
    await this.close();
    this.done(made, place);
  }

  /** The cross, Escape and « Cancel »: asked first when something was chosen. */
  async close(options={}) {
    if ( this.busy || this.asking ) return this;
    if ( this.touched && this.rendered && !options.force ) {
      this.asking = true;
      const leave = await DialogV2.confirm({
        classes: ["dlo-loot", "dnd5e2", "das-themed"],
        window: { title: loc("TrapCreator.Leave.Title"), icon: "fa-solid fa-burst" },
        content: `<p><strong>${loc("TrapCreator.Leave.Title")}</strong></p><p>${loc("TrapCreator.Leave.Text")}</p>`,
        yes: { label: loc("TrapCreator.Leave.Yes"), icon: "fa-solid fa-trash" },
        no: { label: loc("TrapCreator.Leave.No"), icon: "fa-solid fa-arrow-left", default: true },
        rejectClose: false
      }).finally(() => { this.asking = false; });
      if ( leave !== true ) return this;
    }
    return super.close(options);
  }

  _onClose(options) {
    super._onClose(options);
    if ( TrapCreator.instance === this ) TrapCreator.instance = null;
  }
}
