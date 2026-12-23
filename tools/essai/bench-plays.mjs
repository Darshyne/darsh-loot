/** Bench only: the protocol's steps as the scenario `scenes-essai` plays them, scene by scene. `say(step, holds, what was seen)`. */
import { FIRST_PLAYS } from "./bench-plays-doors.mjs";
import { LEVEL_PLAYS } from "./bench-plays-levels.mjs";
import { TABLE_PLAYS } from "./bench-plays-table.mjs";

export const PLAYS = { ...FIRST_PLAYS, ...TABLE_PLAYS, ...LEVEL_PLAYS };
