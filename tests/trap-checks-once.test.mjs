/** The DCs of a trap are read from its actor's text once: a token's own actor changes id with each paste, its kind does not (review, B4). */
import { expect, it } from "vitest";
import { fakeScene, put, DAS } from "./fake-trap-scene.mjs";
import { documents } from "./fake-foundry.mjs";
const { applyTrapChecks } = await import("../module/scripts/runtime/traps.mjs");

it("the mark names the kind, so that a paste keeps the GM's own values", async () => {
  const scene = fakeScene(), base = { uuid: "Actor.npc" };
  const place = (id, flags) => {
    const token = put(scene, "Token", { _id: id, name: id, x: 0, y: 0, width: 1, height: 1, flags: { [DAS]: { trap: { enabled: true, effectOn: "opener" }, ...flags } } });
    const actor = { uuid: `${token.uuid}.Actor.npc`, name: "Needle", isToken: true, items: { contents: [] } };
    documents.set(actor.uuid, actor);
    documents.set(`Actor.${id}`, actor);   // what the fake token gives as its actor
    Object.assign(token._source, { actorId: id, baseActor: base });
    return token;
  };
  const first = place("a", {});
  const { update } = first, options = [];
  first.update = (changes, o) => { options.push(o); return update(changes); };
  await applyTrapChecks(first);
  expect(first.getFlag(DAS, "trapChecksFrom")).toBe("Actor.npc");
  expect(options).toEqual([{ isUndo: true }]);   // out of Ctrl+Z: one undo takes back the drop, not this note
});
