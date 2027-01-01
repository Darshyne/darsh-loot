/** TRP-207, TRP-208: the first screen of the « Create a trap » window (a new trap, or a copy), and its words when a trap is being changed. */
import { loc } from "../shared.mjs";
import { lockedTrapActor } from "../adapter/trap-sheet.mjs";

const CARDS = [["new", "fa-solid fa-file-circle-plus", "TrapCreator.Start.New", "TrapCreator.Start.NewHint"], ["copy", "fa-solid fa-copy", "TrapCreator.Start.Copy", "TrapCreator.Start.CopyHint"]];
/** What a part says of a zone no card draws. */
const KEPT = { drawn: "TrapCreator.Shape.KeptDrawn", attack: "TrapCreator.Shape.KeptAttack" };

export const keptName = (zones, part) => loc(KEPT[zones.kept[part]]);

export function startContext(state, sources) {
  const list = (label, items) => ({ label: loc(label), items: items.map(i => ({ ...i, on: i.uuid === state.source })) });
  return { copies: state.from === "copy", none: !sources.world.length && !sources.dmg.length,
    cards: CARDS.map(([value, icon, label, hint]) => ({ value, icon, label: loc(label), hint: loc(hint), on: value === state.from })),
    groups: [list("TrapCreator.Start.Mine", sources.world), list("TrapCreator.Start.Dmg", sources.dmg)].filter(g => g.items.length) };
}

/** What the list of steps says of it. */
export const startSaid = (state, sources) => ((state.from === "copy") ? [...sources.world, ...sources.dmg].find(s => s.uuid === state.source)?.name ?? "" : loc("TrapCreator.Start.New"));

/** The blow of a trap whose sheet the form does not hold: read, and the way to its sheet once it is the GM's own. */
export function sheetContext(state, actor) {
  if ( !state.sheet ) return null;
  const locked = actor ? lockedTrapActor(actor) : null;
  return { lines: state.sheet, open: !!actor && !locked, hint: loc(!actor ? "TrapCreator.Sheet.Later" : locked ? "TrapEditor.EditStrike.Copy" : "TrapCreator.Sheet.Now") };
}

/** What a change does not reach, said before it is saved. */
export const placedSaid = n => (n ? loc((n > 1) ? "TrapCreator.Edit.PlacedMany" : "TrapCreator.Edit.PlacedOne", { n }) : loc("TrapCreator.Edit.PlacedNone"));
