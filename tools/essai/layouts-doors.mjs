/** Test scenes 1 to 3: doors, trapped doors and chests, searching. What stands where; the steps are in steps-doors.mjs. */
import { carried, chest, door, hidden, spot, token, wall, wallsAround, zone } from "./kit.mjs";

const DOORS_PLAN = {
  key: "portes", cols: 17, rows: 9,
  walls: [
    ...wallsAround("a", 6, 1, 9, [3, 6]), door("near", 6, 3), door("secret", 6, 6, { secret: true }),
    ...wallsAround("b", 12, 1, 9, [2, 6]), door("far", 12, 2), door("locked", 12, 6, { locked: true }),
    wall("split", [12, 4, 17, 4])
  ],
  tokens: [token("hero", 4, 3), token("tiny", 2, 5)],
  spots: [spot("1–2", "Porte proche", 4, 2), spot("3 · 6 · 9 · 11", "Porte loin", 13, 1), spot("4–5 · 7–8 · 12", "Porte verrouillée", 13, 5), spot("10", "Mur", 4, 7)]
};

const TRAPPED_PLAN = {
  key: "pieges", cols: 18, rows: 11,
  walls: [
    ...wallsAround("a", 6, 1, 11, [2, 5, 8]),
    door("unseen", 6, 2, { trap: carried(false) }), door("spotted", 6, 5, { trap: carried(true) }), door("small", 6, 8, { trap: carried(false) }),
    ...wallsAround("b", 14, 1, 11, [2, 5, 8]),
    door("again", 14, 2, { trap: carried(false, { rearm: "time" }) }), door("away", 14, 5, { trap: carried(false) }), door("pause", 14, 8, { trap: carried(false) })
  ],
  regions: [zone("slab", "Dalle à fléchettes", 9, 8), chest("chest", "Coffre ancien", 9, 4, { trap: carried(false) })],
  tokens: [token("hero", 5, 2), token("tiny", 2, 9), token("small", 2, 7)],
  spots: [spot("1–2", "Porte", 4, 1), spot("3–4", "Porte repérée", 3, 4), spot("5", "Porte du Familier", 3, 8), spot("6–7", "Dalle", 8, 7), spot("8–9", "Coffre", 8, 3),
    spot("10–11", "Porte", 12, 1), spot("12", "Porte de loin", 12, 4), spot("13–14", "Mode avancé", 12, 7)]
};

const SEARCH_PLAN = {
  key: "fouille", cols: 16, rows: 9,
  walls: [...wallsAround("a", 14, 1, 9, [6]), door("trapped", 14, 6, { trap: carried(false, { dc: 1 }) })],
  regions: [chest("cache", "Cachette du mur", 5, 3, { hidden: hidden(false, 1) }),
    chest("easy", "Coffre rouge", 9, 2, { trap: carried(false, { dc: 1 }) }), chest("hard", "Coffre bleu", 9, 4, { trap: carried(false, { dc: 40 }) }), chest("plain", "Coffre vert", 9, 6)],
  tokens: [token("hero", 3, 3)],
  spots: [spot("1–4", "Cachette", 4, 2), spot("5", "Coffre rouge", 8, 1), spot("6–7", "Coffre bleu", 8, 3), spot("8", "Coffre vert", 8, 5), spot("9", "Porte", 12, 5)]
};

export const DOOR_LAYOUTS = [DOORS_PLAN, TRAPPED_PLAN, SEARCH_PLAN];
