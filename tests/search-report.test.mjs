import { describe, it, expect } from "vitest";
import { searchSkills, judgeSearch, untried } from "../module/scripts/core/search-report.mjs";

const thing = (skill, dc=15, tried=[]) => ({ hidden: { skill, dc }, tried });

describe("the rolls of a search (OBJ-55)", () => {
  it("Perception alone when nothing is hidden, or only things Perception finds", () => {
    expect(searchSkills([])).toEqual(["prc"]);
    expect(searchSkills([thing("prc"), thing("prc")])).toEqual(["prc"]);
  });

  it("one roll more per other skill, however many things ask for it", () => {
    expect(searchSkills([thing("inv"), thing("inv")])).toEqual(["prc", "inv"]);
    expect(searchSkills([thing("arc"), thing("prc"), thing("inv")])).toEqual(["prc", "inv", "arc"]);
  });

  it("a thing this character has already tried asks for no roll", () => {
    expect(searchSkills(untried([thing("inv", 15, ["pj"]), thing("arc", 15, ["other"])], "pj"))).toEqual(["prc", "arc"]);
  });
});

describe("the outcome, thing by thing (OBJ-57)", () => {
  const outcomes = (things, totals) => judgeSearch(things, "pj", totals).map(v => v.outcome);

  it("each thing against the total of its own skill: Perception 18 does not find a DC 15 Investigation trap", () => {
    expect(outcomes([thing("inv"), thing("prc"), thing("prc", 19)], { prc: 18, inv: 9 })).toEqual(["missed", "found", "missed"]);
  });

  it("a total equal to the DC finds it", () => {
    expect(outcomes([thing("inv")], { prc: 1, inv: 15 })).toEqual(["found"]);
  });

  it("already tried: said so, even with a total that beats the DC", () => {
    expect(outcomes([thing("prc", 15, ["pj"])], { prc: 30 })).toEqual(["tried"]);
  });

  it("a roll that could not be made finds nothing", () => {
    expect(outcomes([thing("inv", 1), thing("arc", 1)], { prc: 30, inv: null })).toEqual(["missed", "missed"]);
  });

  it("keeps the thing, its skill and its DC for the message", () => {
    const trap = thing("inv", 12);
    expect(judgeSearch([trap], "pj", { prc: 3, inv: 4 })).toEqual([{ thing: trap, skill: "inv", dc: 12, outcome: "missed" }]);
  });
});
