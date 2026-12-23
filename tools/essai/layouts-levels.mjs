/** Test scene 8: one house with two floors, one right above the other. `level` on a wall, token, region or spot: the floor it is on. The steps are in steps-levels.mjs. */
import { chest, door, region, spot, token, wallsAround, zone } from "./kit.mjs";

const at = (level, ...things) => things.map(t => ({ ...t, level }));
const LEVELS_PLAN = {
  key: "etages", cols: 17, rows: 9,
  levels: [{ key: "low", name: "Rez-de-chaussée", bottom: 0, top: 10, color: "#4a5a55" }, { key: "high", name: "Étage", bottom: 10, top: 20, color: "#6b5344" }],
  walls: [...at("low", ...wallsAround("low", 10, 5, 9, [6]), door("low door", 10, 6)), ...at("high", ...wallsAround("high", 10, 5, 9, [6]), door("high door", 10, 6))],
  regions: [
    region("stairs", "Escalier", 5, 2, [{ type: "changeLevel", name: "Escalier", system: { movementActions: [] } }], { img: "icons/svg/ladder.svg" }),   // no floor of its own: on both
    ...at("low", chest("low chest", "Coffre du rez-de-chaussée", 13, 2), zone("low trap", "Piège du rez-de-chaussée", 4, 6)), ...at("high", chest("high chest", "Coffre de l'étage", 13, 2))
  ],
  tokens: [...at("low", token("hero", 2, 2), token("guard", 9, 2, { key: "low guard", name: "Garde du rez-de-chaussée" })), ...at("high", token("guard", 9, 2, { key: "high guard", name: "Garde de l'étage" }))],
  marks: at("high", { col: 4, row: 6 }),   // the square above the trap: nothing is there, only its frame
  spots: [...at("low", spot("1", "Escalier", 4, 1), spot("6", "Porte", 11, 5), spot("8", "Garde", 8, 1), spot("9", "Case", 3, 5)),
    ...at("high", spot("7", "Escalier", 4, 1), spot("2", "Garde", 8, 1), spot("3", "Coffre", 12, 1), spot("4", "Case", 3, 5), spot("5", "Porte", 11, 5))]
};

export const LEVEL_LAYOUTS = [LEVELS_PLAN];
