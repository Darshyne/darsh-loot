/**
 * TRP-208, TRP-212: the screen « Its effects » of the « Create a trap » window (core/trap-creator-effects.mjs holds the rules): what each place
 * shows and plays, « Listen » at this GM's only, and the small grid with the visuals laid as the scene will lay them.
 */
import { loc, log } from "../shared.mjs";
import { around, layOn } from "../core/trap-effects.mjs";
import { chosenEffects, effectFile, goesOn } from "../core/trap-creator-effects.mjs";
import { isVideo } from "../core/trap-images.mjs";

/** Where the choice of a file starts when there is none yet: Foundry's own. */
export const effectStart = field => (isSound(field) ? "sounds/" : "icons/magic/");
export const isSound = field => field.endsWith("Sound");
const ANIMATIONS = "darsh-animations", VOLUME = 0.8;
const NAME = { trapVisual: "TrapCreator.Effects.Said.trapVisual", trapSound: "TrapCreator.Effects.Said.trapSound", zoneVisual: "TrapCreator.Effects.Said.zoneVisual", zoneSound: "TrapCreator.Effects.Said.zoneSound" };
const VIDEO = { trapVisual: "TrapCreator.Effects.Said.trapVideo", zoneVisual: "TrapCreator.Effects.Said.zoneVideo" };

/** The file's own name, as the GM knows it. */
function fileName(src) {
  const name = src.split("?")[0].split("/").pop();
  try { return decodeURIComponent(name); } catch { return name; }   // a lone « % » in it
}

/** One file to choose: what it is now, and its buttons. */
function choiceOf(effects, field, hearing) {
  const src = effectFile(effects[field]), what = loc(NAME[field]);
  return { field, src, name: src ? fileName(src) : "", video: isVideo(src), hearing: hearing === field,
    chooseWhat: loc(isSound(field) ? "TrapCreator.Effects.ChooseSound" : "TrapCreator.Effects.ChooseVisual", { what }), removeWhat: loc("TrapCreator.Effects.RemoveWhat", { what }), hearWhat: loc("TrapCreator.Effects.HearWhat", { what }) };
}

/** Where the zone's visual lies, by whom the trap hits. */
const zoneWhere = ({ hits, kept }) => (["opener", "single"].includes(hits.id) ? "TrapCreator.Effects.Where.creatures"
  : ((hits.id === "kept") && (kept?.hits === "attack")) ? "TrapCreator.Effects.Where.attack" : "TrapCreator.Effects.Where.zone");

/** What is not plain in these choices: where some are not played, and what « for as long as it has gone off » means for this trap. */
function effectNotes({ effects, zones, spot, trap }) {
  const loops = chosenEffects(effects).filter(field => goesOn(effects, field));
  return [...(loops.length ? loopNotes(loops, { zones, spot, trap }) : []),
    ...((effectFile(effects.trapVisual) && trap?.noImage) ? [loc("TrapCreator.Effects.Note.noImage")] : []),
    loc("TrapCreator.Effects.Note.object")];   // a chest or a door takes the trap's checks, not its effects (core/trap-carrier.mjs)
}

function loopNotes(loops, { zones, spot, trap }) {
  const where = zoneWhere(zones), notes = [];
  if ( loops.includes("zoneVisual") && !where.endsWith("zone") ) notes.push(loc(where.endsWith("creatures") ? "TrapCreator.Effects.Note.creatures" : "TrapCreator.Effects.Note.attack"));
  if ( !trap?.eachRound && (spot.rearm === "time") && !(Number(spot.delay) > 0) ) notes.push(loc("TrapCreator.Effects.Note.atOnce"));
  if ( loops.some(isSound) ) notes.push(loc("TrapCreator.Effects.Note.sound"));
  notes.push(loc("TrapCreator.Effects.Note.canvas"));
  return notes;
}

/** The screen « Its effects ». */
export function effectsContext(state, hearing) {
  const { effects } = state, idle = !chosenEffects(effects).length;   // how long nothing lasts: not to be answered
  const place = (id, label, where) => ({ id, label: loc(label), where: loc(where), visual: choiceOf(effects, `${id}Visual`, hearing), sound: choiceOf(effects, `${id}Sound`, hearing) });
  return { places: [place("trap", "TrapCreator.Effects.Place.trap", "TrapCreator.Effects.Where.trap"), place("zone", "TrapCreator.Effects.Place.zone", zoneWhere(state.zones))],
    idle, lasts: [{ value: "false", icon: "fa-solid fa-bolt", label: loc("TrapCreator.Effects.Once"), hint: loc("TrapCreator.Effects.OnceHint"), on: effects.loop === false },
      { value: "true", icon: "fa-solid fa-repeat", label: loc("TrapCreator.Effects.Loop"), hint: loc(state.trap?.eachRound ? "TrapCreator.Effects.LoopRounds" : "TrapCreator.Effects.LoopHint"), on: effects.loop === true }],
    notes: [...(idle ? [loc("TrapCreator.Effects.Note.first")] : effectNotes(state)), ...(game.modules.get(ANIMATIONS)?.active ? [loc("TrapCreator.Effects.Note.animations")] : [])] };
}

const saidOf = (effects, field) => loc(isVideo(effectFile(effects[field])) ? VIDEO[field] : NAME[field]);

/** The same in a few words. */
export function effectsSaid({ effects }) {
  const chosen = chosenEffects(effects);
  if ( !chosen.length ) return loc("TrapCreator.Effects.None");
  const what = game.i18n.getListFormatter({ type: "unit" }).format(chosen.map(field => saidOf(effects, field)));
  return (effects.loop === null) ? what : loc(effects.loop ? "TrapCreator.Effects.SaidLoop" : "TrapCreator.Effects.SaidOnce", { what });
}

/* -------------------------------------------- */
/*  On the small grid                           */
/* -------------------------------------------- */

/** The squares of a zone as one outline, in percents of the grid: each is drawn from the corner and back to it. */
const outline = (cells, side) => cells.map(({ x, y }) => ["0 0", ...[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([i, j]) => `${((x + i) / side) * 100}% ${((y + j) / side) * 100}%`), "0 0"].join(",")).join(",");

/** The visuals on the small grid: on the trap, and in its zone, cut to it. */
export function effectsOnGrid({ effects }, { side, token, hits }) {
  const own = { x: token, y: token, width: 1, height: 1 }, trap = effectFile(effects.trapVisual), zone = effectFile(effects.zoneVisual), out = [];
  if ( zone && hits.length ) {
    const xs = hits.map(c => c.x), ys = hits.map(c => c.y), x = Math.min(...xs), y = Math.min(...ys);
    const box = { x, y, width: Math.max(...xs) + 1 - x, height: Math.max(...ys) + 1 - y };
    out.push({ src: zone, video: isVideo(zone), clip: outline(hits, side), place: JSON.stringify({ box, cut: true, from: own, side }) });
  }
  if ( trap ) out.push({ src: trap, video: isVideo(trap), place: JSON.stringify({ box: around(own), side }) });
  return out;
}

/** Lays each once its size is known, as the scene does (core/trap-effects.mjs `layOn`). */
export function layEffects(root) {
  for ( const el of root.querySelectorAll(".dlo-creator-fx > [data-place]") ) {
    const lay = () => {
      const width = el.videoWidth || el.naturalWidth, height = el.videoHeight || el.naturalHeight;
      if ( !width || !height ) return;
      const { side, ...place } = JSON.parse(el.dataset.place), at = layOn(place, { width, height }), part = n => `${(n / side) * 100}%`;
      Object.assign(el.style, { left: part(at.x - (at.width / 2)), top: part(at.y - (at.height / 2)), width: part(at.width), height: part(at.height), transform: `rotate(${at.rotation}rad)`, visibility: "visible" });
    };
    el.addEventListener((el.tagName === "VIDEO") ? "loadedmetadata" : "load", lay);
    lay();
  }
}

/* -------------------------------------------- */
/*  « Listen »                                  */
/* -------------------------------------------- */

/** One sound at a time, at this GM's only. `changed` is told which field is heard, or null. */
export class Listening {
  constructor(changed) { this.changed = changed; this.field = this.sound = null; }

  /** The same field again: silence. */
  async toggle(field, src) {
    const again = this.field === field;
    this.stop();
    if ( again || !src ) return;
    this.field = field;
    this.changed(field);
    const turn = this.turn = {}, over = () => { if ( this.turn === turn ) this.stop(); };
    try {
      const sound = await foundry.audio.AudioHelper.play({ src, volume: VOLUME, loop: false }, false);
      if ( this.turn !== turn ) return void sound?.stop();
      if ( !sound || sound.failed ) throw new Error("the file cannot be played");
      this.sound = sound;
      for ( const event of ["end", "stop"] ) sound.addEventListener(event, over, { once: true });
    } catch(err) {
      log.warn(`trap creator: cannot play ${src}:`, err?.message ?? err);
      if ( this.turn === turn ) ui.notifications.warn(loc("TrapCreator.Effects.HearFailed"));
      over();
    }
  }

  stop() {
    const { sound, field } = this;
    this.turn = this.sound = this.field = null;
    if ( sound?.playing ) sound.stop();
    if ( field ) this.changed(null);
  }
}
