/**
 * TRP-168: the « Simple trap » actor of this world (core/simple-trap-model.mjs) — made once, marked `flags.darsh-loot.simpleModel`, in the
 * trap actors' folder — and the new trap actor each of its drops makes.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { MODEL_VALUES, modelTrap, nextName, isDuplicate } from "../core/simple-trap-model.mjs";
import { createSimpleTrap } from "./simple-trap.mjs";
import { trapFolder } from "./trap-actor.mjs";

/** Is this actor the model: a world actor, not a duplicate of it (which is a trap like any other)? */
export const isSimpleModel = actor => (actor?.documentName === "Actor") && !actor.pack
  && (actor.getFlag(MODULE_ID, "simpleModel") === true) && !isDuplicate(actor);

/** The model of this world, or null (the GM deleted it). */
export const simpleModel = () => game.actors.find(isSimpleModel) ?? null;

export const makeSimpleModel = () => createSimpleTrap(MODEL_VALUES, loc("SimpleTrap.Model"), { trap: modelTrap(), flags: { simpleModel: true } });

/** One at a time: two quick drops would take the same number. */
let last = Promise.resolve();

/**
 * A new trap of the GM's own: what the model is now (the GM may have changed it), under the next free name.
 * @param {Actor} model
 * @returns {Promise<Actor|null>}
 */
export function newFromModel(model) {
  const made = last.then(async () => {
    const folder = await trapFolder();
    const { _id, _stats, sort, ...data } = model.toObject();
    const name = nextName(data.name, game.actors.map(a => a.name));
    for ( const item of data.items ) if ( item.name === data.name ) item.name = name;
    if ( data.prototypeToken.name === data.name ) data.prototypeToken.name = name;
    delete data.flags[MODULE_ID].simpleModel;
    return (await Actor.implementation.create({ ...data, name, folder: folder?.id ?? null,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } })) ?? null;
  });
  last = made.catch(() => null);   // the caller is told; the next drop goes on
  return made;
}
