/**
 * TRP-168: « Simple trap », the trap of a GM without premium content.
 * - An actor of that name is made in « DAS · Traps » at the first load by a GM, once per world: never written again, nor made again if the
 *   GM deletes it.
 * - Dropped on the scene, it makes a NEW trap actor of the GM's own and places its token, and its window opens: the one drop that opens
 *   one. « Save » keeps the trap; « Cancel » or the cross leaves nothing, neither token nor actor — as for a trapped chest (TRP-42). On a
 *   chest or a door, the object carries the new trap (TRP-150).
 * At the GM's only. No sound, no animation: the players do not see it.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { isSimpleModel, simpleModel, makeSimpleModel, newFromModel } from "../adapter/simple-trap-model.mjs";
import { placeTrapToken } from "./trap-token-create.mjs";
import { createAndOpen } from "./trap-gesture.mjs";
import { openTrapEditor } from "./trap-editor.mjs";
import { dropBorn } from "./trap-simple.mjs";

const MADE = "simpleTrapMade";

/** At `init`: the hidden world setting that remembers the model was made. */
export function registerSimpleModelInit() {
  game.settings.register(MODULE_ID, MADE, { scope: "world", config: false, type: Boolean, default: false });
}

/** At `ready`, once per world, by the active GM. Resolves to the actor made, or null. */
export async function ensureSimpleModel() {
  if ( !game.users.activeGM?.isSelf || game.settings.get(MODULE_ID, MADE) ) return null;
  const actor = simpleModel() ? null : await makeSimpleModel();
  await game.settings.set(MODULE_ID, MADE, true);
  if ( actor ) log.info(`simple trap: its model made (${actor.uuid})`);
  return actor;
}

/** The model this drop is about, or null. */
export const modelDropped = uuid => {
  const actor = fromUuidSync(uuid, { strict: false });
  return isSimpleModel(actor) ? actor : null;
};

/**
 * GM: the model dropped here.
 * @param {Actor} model
 * @param {{ point: object, snap?: boolean, force?: boolean, carrier?: foundry.abstract.Document|null }} place
 * @returns {Promise<foundry.abstract.Document|object|null>}  the token placed, what trapped the object, or null (refused, given up)
 */
export async function dropSimpleTrap(model, { point, snap=true, force=false, carrier=null }) {
  const born = [];   // the actor of this drop: taken back with it
  const make = async () => {
    const actor = await newFromModel(model);
    if ( actor ) born.push(actor.uuid);
    return actor;
  };
  const forget = () => dropBorn(born).catch(err => log.warn("simple trap: its actor stays:", err.message));
  if ( carrier ) {
    const made = await createAndOpen({ carrier, actor: await make(), undone: forget });
    if ( !made ) await forget();
    return made;
  }
  const token = await placeTrapToken({ make, model, point, snap, force, quiet: true });
  if ( !token ) { await forget(); return null; }
  ui.notifications.info(loc("TrapGesture.Created", { name: foundry.utils.escapeHTML(token.name) }));
  openTrapEditor(token, { undo: async () => {
    if ( token.parent?.tokens.has(token.id) ) await token.delete({ isUndo: true });
    await forget();
    ui.notifications.info(loc("TrapGesture.Cancelled"));
  } });
  return token;
}
