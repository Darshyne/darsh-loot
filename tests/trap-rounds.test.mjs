/** TRP-159: which traps have a line in the tracker, what it says, what is written to keep it in step, and whom the trap strikes. */
import { describe, it, expect } from "vitest";
import { actsEachRound, hasLine, lineOf, linePlan, someoneElse, NEUTRAL_IMAGE } from "../module/scripts/core/trap-rounds.mjs";
import { normalizeTrap } from "../module/scripts/core/traps.mjs";
import { toDraft, fromDraft, fieldsFor, setDraftValue } from "../module/scripts/core/trap-draft.mjs";
import { bornTrap } from "../module/scripts/core/trap-token.mjs";

const trap = (raw={}) => ({ kind: "token", trap: normalizeTrap({ enabled: true, effectOn: "cells", eachRound: true, ...raw }) });

describe("which traps have a line", () => {
  it("a ticked trap token of section 12, and nothing else", () => {
    expect(actsEachRound(trap())).toBe(true);
    expect(actsEachRound(trap({ eachRound: false }))).toBe(false);
    expect(actsEachRound(trap({ effectOn: null }))).toBe(false);   // a trap token of 0.17
    for ( const kind of ["zone", "container", "door"] ) expect(actsEachRound({ ...trap(), kind })).toBe(false);
    expect(actsEachRound(null)).toBe(false);
  });
  it("only while it is armed and in play", () => {
    expect(hasLine(trap(), { armed: true })).toBe(true);
    expect(hasLine(trap(), { armed: false })).toBe(false);
    expect(hasLine(trap(), { armed: true, masked: true })).toBe(false);
    expect(hasLine(trap({ eachRound: false }), { armed: true })).toBe(false);
  });
});

describe("what the line says", () => {
  const base = { uuid: "Scene.s.Token.t", name: "Blades", img: "blades.webp", initiative: 12, known: true, noImage: false };
  it("spotted: its name and its picture; hidden: for the GM alone", () => {
    expect(lineOf(base)).toEqual({ trap: "Scene.s.Token.t", name: "Blades", img: "blades.webp", initiative: 12, hidden: false });
    expect(lineOf({ ...base, known: false }).hidden).toBe(true);
  });
  it("no image for the players, or none at all: a neutral one", () => {
    expect(lineOf({ ...base, noImage: true }).img).toBe(NEUTRAL_IMAGE);
    expect(lineOf({ ...base, img: null }).img).toBe(NEUTRAL_IMAGE);
  });
});

describe("keeping the lines in step", () => {
  const want = { trap: "T1", name: "Blades", img: "a.webp", initiative: 20, hidden: true };
  const line = { id: "c1", ...want };
  it("missing: added; right already: nothing written", () => {
    expect(linePlan([want], [])).toEqual({ add: [want], update: [], remove: [] });
    expect(linePlan([want], [line])).toEqual({ add: [], update: [], remove: [] });
  });
  it("spotted: the same line shows, never a second one", () => {
    expect(linePlan([{ ...want, hidden: false }], [line])).toEqual({ add: [], update: [{ id: "c1", changes: { hidden: false } }], remove: [] });
  });
  it("no longer active: removed; a double too", () => {
    expect(linePlan([], [line]).remove).toEqual(["c1"]);
    expect(linePlan([want], [line, { ...line, id: "c2" }]).remove).toEqual(["c2"]);
  });
  it("the GM moved the line in the tracker: kept, until the trap's own initiative changes", () => {
    const moved = { ...line, initiative: 3 };
    expect(linePlan([want], [moved]).update).toEqual([]);
    expect(linePlan([want], [moved], new Set(["T1"])).update).toEqual([{ id: "c1", changes: { initiative: 20 } }]);
  });
});

describe("the turn passes only when someone is left to play", () => {
  const event = { event: true, defeated: false }, alive = { event: false, defeated: false }, dead = { event: false, defeated: true };
  it("alone, or with the defeated skipped: no", () => {
    expect(someoneElse([event, event], false)).toBe(false);
    expect(someoneElse([event, dead], true)).toBe(false);
  });
  it("a creature, or defeated ones that are not skipped: yes", () => {
    expect(someoneElse([event, alive], true)).toBe(true);
    expect(someoneElse([event, dead], false)).toBe(true);
  });
});

describe("the setting", () => {
  it("is a trap token's and its kind's; off by default; kept by the drop", () => {
    for ( const kind of ["token", "prototype"] ) expect(fieldsFor(kind)).toContain("eachRound");
    for ( const kind of ["zone", "container", "door"] ) expect(fieldsFor(kind)).not.toContain("eachRound");
    expect(toDraft("token", {}).eachRound).toBe(false);
    expect(bornTrap({ eachRound: true, initiative: 12 })).toMatchObject({ eachRound: true, initiative: 12 });
  });
  it("is written and read again", () => {
    const draft = setDraftValue(toDraft("token", { effectOn: "cells" }), "eachRound", true);
    expect(draft.eachRound).toBe(true);
    expect(Object.entries(fromDraft("token", draft)).find(([k]) => k.endsWith(".eachRound"))?.[1]).toBe(true);
  });
});
