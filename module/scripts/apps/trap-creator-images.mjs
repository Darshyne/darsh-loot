/**
 * TRP-210: the images of the « Create a trap » window — those offered for the trap itself, and the screen « Its images »: one card per
 * state, each with what the scene will show, a video playing.
 */
import { loc } from "../shared.mjs";
import { IMAGE_STATES, isVideo } from "../core/trap-images.mjs";
import { TRAP_IMG } from "../adapter/simple-trap.mjs";

/** Foundry's own traps: where the choice of a file starts when there is none yet. */
export const ART = "icons/environment/traps/";
/** Foundry's own images, by name: nothing is copied. */
const IMAGES = { [TRAP_IMG]: "TrapCreator.Image.plain", [`${ART}trap-jaw-steel.webp`]: "TrapCreator.Image.jaw", [`${ART}metal-spikes.webp`]: "TrapCreator.Image.spikes",
  [`${ART}spiked-wall.webp`]: "TrapCreator.Image.wall", [`${ART}pressure-plate.webp`]: "TrapCreator.Image.plate",
  [`${ART}saw-mechanical-steel.webp`]: "TrapCreator.Image.saw", [`${ART}net.webp`]: "TrapCreator.Image.net" };
const LABEL = { img: "TrapCreator.Images.default", sprung: "TrapToken.State.sprung", disarmed: "TrapToken.State.disarmed", destroyed: "TrapToken.State.destroyed" };
const WHEN = { img: "TrapCreator.Images.When.default", sprung: "TrapCreator.Images.When.sprung", disarmed: "TrapCreator.Images.When.disarmed", destroyed: "TrapCreator.Images.When.destroyed" };
const NONE = { sprung: "TrapCreator.Images.None.greyed", disarmed: "TrapCreator.Images.None.greyed", destroyed: "TrapCreator.Images.None.cracked" };

/** The images offered, the GM's own one added when it is not among them. */
export function imagesOf(current) {
  const list = Object.entries(IMAGES).map(([src, key]) => ({ src, label: loc(key), on: src === current }));
  return list.some(i => i.on) ? list : [...list, { src: current, video: isVideo(current), label: loc("TrapCreator.Look.Own"), on: true }];
}

/** One card: the image of this state, or the default one as the scene greys it. */
function pictureOf(state, field) {
  const own = (field === "img") ? state.img : state.images[field], src = own || state.img, label = loc(LABEL[field]);
  return { field, src, label, video: isVideo(src), worn: own ? "" : field, when: loc(WHEN[field]), none: own ? "" : loc(NONE[field]), remove: !!own && (field !== "img"),
    chooseWhat: loc("TrapCreator.Images.ChooseWhat", { what: label }), removeWhat: loc("TrapCreator.Images.RemoveWhat", { what: label }) };
}

/** The screen « Its images ». */
export const picturesContext = state => ({ cards: ["img", ...IMAGE_STATES].map(field => pictureOf(state, field)), still: isVideo(state.img) });

/** The same in a few words: the states that have an image of their own. */
export function imagesSaid({ images }) {
  const own = IMAGE_STATES.filter(id => images[id]).map(id => loc(LABEL[id]));
  return own.length ? loc("TrapCreator.Images.Own", { states: own.join(", ") }) : loc("TrapCreator.Images.DefaultOnly");
}

/** The trap on the small grid, in percents of it: a video is laid over the drawing, which shows images only. */
export const videoOnGrid = (img, { side, token }) => (isVideo(img) ? { at: ((token + 0.14) / side) * 100, size: (0.72 / side) * 100 } : null);
