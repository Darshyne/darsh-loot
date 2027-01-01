/**
 * TRP-208, TRP-212: the screen « Its effects » of the « Create a trap » window (core/trap-creator-effects.mjs holds the rules): what each place
 * shows and plays, « Listen » at this GM's only, and the small grid with the visuals laid as the scene will lay them.
 */
import { loc, log } from "../shared.mjs";
import { around, layOn } from "../core/trap-effects.mjs";
import { animationsPlay } from "../adapter/animations.mjs";
import { PAUSE_MAX } from "../core/trap-breath.mjs";
import { VOLUME, volumeOf } from "../core/trap-fx.mjs";
import { SILENCE, chosenEffects, chosenSounds, effectFile, goesOn, levelsDiffer, loopingSounds, silentEffects } from "../core/trap-creator-effects.mjs";
import { isVideo } from "../core/trap-images.mjs";

/** Where the choice of a file starts when there is none yet: Foundry's own. */
export const effectStart = field => (isSound(field) ? "sounds/" : "icons/magic/");
export const isSound = field => field.endsWith("Sound");
const NAME = { trapVisual: "TrapCreator.Effects.Said.trapVisual", trapSound: "TrapCreator.Effects.Said.trapSound", zoneVisual: "TrapCreator.Effects.Said.zoneVisual", zoneSound: "TrapCreator.Effects.Said.zoneSound" };
const VIDEO = { trapVisual: "TrapCreator.Effects.Said.trapVideo", zoneVisual: "TrapCreator.Effects.Said.zoneVideo" };

/** The file's own name, as the GM knows it. */
function fileName(src) {
  const name = src.split("?")[0].split("/").pop();
  try { return decodeURIComponent(name); } catch { return name; }   // a lone « % » in it
}

const SILENT = { zoneVisual: "TrapCreator.Effects.Said.noZoneVisual", zoneSound: "TrapCreator.Effects.Said.noZoneSound" };

/**
 * Where DAS · Animations plays its own unless told otherwise, in the zone: « Default » or « None », and the button for the other. Null elsewhere,
 * but « None » chosen earlier can be taken back whatever is installed now.
 */
function fallbackOf(effects, field, what) {
  if ( !SILENT[field] || ((animationsPlay() !== "follows") && (effects[field].mode !== "none")) ) return null;
  const none = loc(isSound(field) ? "TrapCreator.Effects.NoSound" : "TrapCreator.Effects.NoVisual"), own = loc("TrapCreator.Effects.Default");
  return (effects[field].mode === "none") ? { now: none, other: loc("TrapCreator.Effects.Restore"), value: "", otherWhat: loc("TrapCreator.Effects.RestoreWhat", { what }) }
    : { now: own, other: loc("TrapCreator.Effects.Silence"), value: SILENCE, otherWhat: loc("TrapCreator.Effects.SilenceWhat", { what }) };
}

/** One file to choose: what it is now, and its buttons. */
function choiceOf(effects, field, hearing) {
  const src = effectFile(effects[field]), what = loc(NAME[field]);
  return { field, src, name: src ? fileName(src) : "", fallback: src ? null : fallbackOf(effects, field, what), video: isVideo(src), hearing: hearing === field,
    chooseWhat: loc(isSound(field) ? "TrapCreator.Effects.ChooseSound" : "TrapCreator.Effects.ChooseVisual", { what }), removeWhat: loc("TrapCreator.Effects.RemoveWhat", { what }), hearWhat: loc("TrapCreator.Effects.HearWhat", { what }) };
}

/** Where the zone's visual lies, by whom the trap hits. */
const zoneWhere = ({ hits, kept }) => (["opener", "single"].includes(hits.id) ? "TrapCreator.Effects.Where.creatures"
  : ((hits.id === "kept") && (kept?.hits === "attack")) ? "TrapCreator.Effects.Where.attack" : "TrapCreator.Effects.Where.zone");

/** What is not plain in these choices: where some are not played, and what « for as long as it has gone off » means for this trap. */
function effectNotes({ effects, zones, spot, trap }) {
  const loops = chosenEffects(effects).filter(field => goesOn(effects, field));
  return [...(loops.length ? loopNotes(loops, { zones, spot, trap }) : []),
    ...((effectFile(effects.trapSound) && (effects.zoneSound.mode === "auto") && (animationsPlay() === "follows")) ? [loc("TrapCreator.Effects.Note.instead")] : []),
    ...((effectFile(effects.trapVisual) && trap?.noImage) ? [loc("TrapCreator.Effects.Note.noImage")] : []),
    loc("TrapCreator.Effects.Note.object")];   // what a chest or a door takes of it: core/trap-carrier.mjs
}

function loopNotes(loops, { zones, spot, trap }) {
  const where = zoneWhere(zones), notes = [];
  if ( loops.includes("zoneVisual") && !where.endsWith("zone") ) notes.push(loc(where.endsWith("creatures") ? "TrapCreator.Effects.Note.creatures" : "TrapCreator.Effects.Note.attack"));
  if ( !trap?.eachRound && (spot.rearm === "time") && !(Number(spot.delay) > 0) ) notes.push(loc("TrapCreator.Effects.Note.atOnce"));
  if ( loops.some(isSound) ) notes.push(loc("TrapCreator.Effects.Note.sound"));
  notes.push(loc("TrapCreator.Effects.Note.canvas"));
  return notes;
}

/** A level as it is read beside its slider. */
export const levelSaid = (field, value) => loc((field === "volume") ? "TrapCreator.Effects.Percent" : Number(value) ? "TrapCreator.Effects.Seconds" : "TrapCreator.Effects.NoPause", { n: value });

/**
 * The sliders: how loud, once a sound is chosen; the silence between two plays, once one goes on. Two sounds set apart in the trap's own
 * window: both values are said, until the slider is moved and gives them the same.
 */
function levelsContext(effects) {
  const level = (field, sounds, own, max, step) => {
    const shown = effects[field] ?? own(effects[sounds[0]]), value = v => (field === "volume") ? Math.round(v * 100) : v;
    const differ = levelsDiffer(effects, field) ? loc("TrapCreator.Effects.Differ", { trap: levelSaid(field, value(own(effects.trapSound))), zone: levelSaid(field, value(own(effects.zoneSound))) }) : null;
    return { field, value: value(shown), max, step, differ, label: loc((field === "volume") ? "TrapCreator.Effects.volume" : "TrapCreator.Effects.pause"), said: differ ? "" : levelSaid(field, value(shown)) };
  };
  const chosen = chosenSounds(effects), loops = loopingSounds(effects);
  return [...(chosen.length ? [level("volume", chosen, volumeOf, 100, 5)] : []), ...(loops.length ? [level("pause", loops, s => s.pause ?? 0, PAUSE_MAX, 1)] : [])];
}

/** The screen « Its effects ». */
export function effectsContext(state, hearing) {
  const { effects } = state, idle = !chosenEffects(effects).length;   // how long nothing lasts: not to be answered
  const place = (id, label, where) => ({ id, label: loc(label), where: loc(where), visual: choiceOf(effects, `${id}Visual`, hearing), sound: choiceOf(effects, `${id}Sound`, hearing) });
  const places = [place("trap", "TrapCreator.Effects.Place.trap", "TrapCreator.Effects.Where.trap"), place("zone", "TrapCreator.Effects.Place.zone", zoneWhere(state.zones))];
  const own = (animationsPlay() === "always") ? "TrapCreator.Effects.Note.animations" : places.some(p => [p.visual, p.sound].some(c => c.fallback?.value === SILENCE)) ? "TrapCreator.Effects.Note.default" : null;
  return { places, idle, levels: levelsContext(effects), lasts: [{ value: "false", icon: "fa-solid fa-bolt", label: loc("TrapCreator.Effects.Once"), hint: loc("TrapCreator.Effects.OnceHint"), on: effects.loop === false },
      { value: "true", icon: "fa-solid fa-repeat", label: loc("TrapCreator.Effects.Loop"), hint: loc(state.trap?.eachRound ? "TrapCreator.Effects.LoopRounds" : "TrapCreator.Effects.LoopHint"), on: effects.loop === true }],
    notes: [...(idle ? [loc("TrapCreator.Effects.Note.first")] : effectNotes(state)), ...(own ? [loc(own)] : [])] };
}

const saidOf = (effects, field) => loc(isVideo(effectFile(effects[field])) ? VIDEO[field] : NAME[field]);

/** The same in a few words. */
export function effectsSaid({ effects }) {
  const chosen = chosenEffects(effects), list = names => game.i18n.getListFormatter({ type: "unit" }).format(names), silent = (animationsPlay() === "always") ? [] : silentEffects(effects).map(field => loc(SILENT[field]));   // an older version plays its own all the same
  if ( !chosen.length ) return silent.length ? list(silent) : loc("TrapCreator.Effects.None");
  const what = list(chosen.map(field => saidOf(effects, field)));
  const said = (effects.loop === null) ? what : loc(effects.loop ? "TrapCreator.Effects.SaidLoop" : "TrapCreator.Effects.SaidOnce", { what });
  return [said, ...silent].join(" · ");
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

/** The visuals drawn already, and laid at the same place, are kept when the panel is drawn again: a new one would load again, unseen meanwhile. */
export function keepEffects(fresh, prior) {
  const olds = [...prior.querySelectorAll(".dlo-creator-fx > [data-place]")];
  for ( const el of fresh.querySelectorAll(".dlo-creator-fx > [data-place]") ) {
    const i = olds.findIndex(old => !old.dataset.failed && (old.getAttribute("src") === el.getAttribute("src")) && (old.dataset.place === el.dataset.place));
    if ( i >= 0 ) el.replaceWith(...olds.splice(i, 1));
  }
}

/** One that cannot be shown: a mark in its place, rather than nothing. */
function failed(el) {
  if ( el.dataset.failed ) return;
  el.dataset.failed = "true";
  log.warn(`trap creator: cannot show ${el.getAttribute("src")}`);
  const { side, box } = JSON.parse(el.dataset.place), mark = document.createElement("i"), part = n => `${(n / side) * 100}%`;
  mark.className = "fa-solid fa-image-slash dlo-creator-lost";
  mark.dataset.tooltipText = loc("TrapCreator.Effects.ShowFailed");
  Object.assign(mark.style, { left: part(box.x), top: part(box.y), width: part(box.width), height: part(box.height) });
  el.after(mark);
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
    el.addEventListener("error", () => failed(el), { once: true });
    if ( el.error ) failed(el);
    lay();
    // One kept was stopped as it changed places. Refused: it stays on its picture.
    if ( (el.tagName === "VIDEO") && el.paused && el.readyState ) el.play().catch(err => log.info(`trap creator: ${el.getAttribute("src")} is not playing:`, err.message));
  }
}

/* -------------------------------------------- */
/*  « Listen »                                  */
/* -------------------------------------------- */

/** One sound at a time, at this GM's only. `changed` is told which field is heard, or null. */
export class Listening {
  constructor(changed) { this.changed = changed; this.field = this.sound = null; }

  /** The same field again: silence. */
  async toggle(field, src, volume=VOLUME) {
    const again = this.field === field;
    this.stop();
    if ( again || !src ) return;
    this.field = field;
    this.changed(field);
    const turn = this.turn = {}, over = () => { if ( this.turn === turn ) this.stop(); };
    try {
      const sound = await foundry.audio.AudioHelper.play({ src, volume, loop: false }, false);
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

  /** The slider moved while it is heard. */
  louder(volume) { if ( this.sound ) this.sound.volume = volume; }

  stop() {
    const { sound, field } = this;
    this.turn = this.sound = this.field = null;
    if ( sound?.playing ) sound.stop();
    if ( field ) this.changed(null);
  }
}
