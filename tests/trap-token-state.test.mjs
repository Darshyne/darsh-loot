/** TRP-147, TRP-161: the one state of a trap token — read, written, and kept in step with the token's « hidden ». */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { TRAP_STATES, trapStateOf, stateChanges, stateConsequences, afterUntick, knownOf, gmMarks } from "../module/scripts/core/trap-token-state.mjs";
import { normalizeTrap, armedAt, firedUpdate } from "../module/scripts/core/traps.mjs";

/** The settings once these paths are written. */
const written = (raw, changes) => {
  const out = structuredClone(raw);
  for ( const [path, value] of Object.entries(changes) ) {
    const keys = path.split("."), last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), out)[last] = value;
  }
  return out;
};
const stateOf = (raw, now=100, masked=false) => {
  const trap = normalizeTrap(raw);
  return trapStateOf({ masked, known: knownOf(raw.hidden), armed: armedAt(trap, now), trap });
};

describe("the six states", () => {
  it("each has its icon file", () => {
    for ( const s of TRAP_STATES ) expect(existsSync(new URL(`../module/assets/icons/traps/${s.icon}.png`, import.meta.url)), s.icon).toBe(true);
    expect(TRAP_STATES.filter(s => s.gm).map(s => s.id)).toEqual(["hidden", "out"]);
  });

  for ( const rearm of ["never", "gm", "time"] ) for ( const from of ["hidden", "spotted", "sprung", "disarmed", "destroyed"] ) {
    it(`written, then read back, from « ${from} » (rearm: ${rearm})`, () => {
      const start = written({ rearm }, stateChanges(from, { rearm }, 100));
      expect(stateOf(start)).toBe(from);
      for ( const to of ["hidden", "spotted", "sprung", "disarmed", "destroyed"] ) expect(stateOf(written(start, stateChanges(to, { rearm }, 100))), to).toBe(to);
      expect(stateOf(start, 100, true)).toBe("out");
    });
  }

  it("gone off is told from disarmed, and a delay that is over arms it again", () => {
    for ( const rearm of ["never", "gm"] ) expect(stateOf(written({ rearm, hidden: { found: true } }, firedUpdate({ rearm }, 100)))).toBe("sprung");
    const timed = written({ rearm: "time", delay: 1, hidden: { found: true } }, firedUpdate({ rearm: "time" }, 100));
    expect([stateOf(timed, 101), stateOf(timed, 160)]).toEqual(["sprung", "spotted"]);
  });

  it("a destroyed trap neither goes off nor is disarmed", () => {
    const t = normalizeTrap({ destroyed: true });
    expect([t.disarmed, armedAt(t, 0)]).toEqual([true, false]);
  });

  it("unticked: in play again, as seen as it was", () => {
    expect([afterUntick("hidden", false), afterUntick("spotted", true)]).toEqual(["spotted", "hidden"]);
    expect([afterUntick("disarmed", true), afterUntick("disarmed", false), afterUntick("out", false)]).toEqual(["spotted", "hidden", "hidden"]);
  });
});

describe("hidden and spotted are one", () => {
  it("the eye opened finds the trap, closed conceals it", () => {
    expect(stateConsequences({}, {}, false)).toEqual({ trap: { "hidden.found": true, "source.hidden.found": true }, shown: true });
    expect(stateConsequences({ hidden: { enabled: false } }, {}, true))
      .toEqual({ trap: { "hidden.found": false, "source.hidden.found": false, "hidden.enabled": true }, shown: false });
  });
  it("found or concealed, the token follows; the trap's own write wins over an eye beside it", () => {
    expect(stateConsequences({}, { hidden: { found: true } })).toEqual({ trap: {}, shown: true });
    expect(stateConsequences({ hidden: { found: true } }, { hidden: { found: false } }, false)).toEqual({ trap: {}, shown: false });
  });
  it("nothing to say when they already agree, or when neither changes", () => {
    expect(stateConsequences({ hidden: { found: true } }, {}, false)).toEqual({ trap: {}, shown: null });
    expect(stateConsequences({}, { disarmDc: 12 })).toEqual({ trap: {}, shown: null });
  });
  it("disarmed forgets when it went off, but not as it goes off", () => {
    expect(stateConsequences({ triggeredAt: 5 }, { disarmed: true }).trap).toEqual({ triggeredAt: null });
    expect(stateConsequences({}, { disarmed: true, armed: false, triggeredAt: 9 }).trap).toEqual({});
  });
  it("armed again in the window, it is no longer destroyed", () => {
    expect(stateConsequences({ destroyed: true, disarmed: true }, { armed: true }).trap).toEqual({ destroyed: false, disarmed: false });
  });
});

describe("what the GM's token tells besides its state (TRP-170)", () => {
  const h = (hidden, trap={}) => ({ hidden, trap });
  const found = { enabled: true, found: true }, unseen = { enabled: true, found: false };
  it("disarmed before the players saw it, not one disarmed in view, nor a hidden trap still armed", () => {
    expect(gmMarks("disarmed", h(unseen))).toEqual(["hidden"]);
    expect(gmMarks("disarmed", h(found))).toEqual([]);
    expect(gmMarks("hidden", h(unseen))).toEqual([]);
    expect(gmMarks("out", h(unseen))).toEqual([]);
  });
  it("« no image for the players », whatever its state", () => {
    expect(gmMarks("spotted", h(found, { noImage: true }))).toEqual(["noImage"]);
    expect(gmMarks("disarmed", h(unseen, { noImage: true }))).toEqual(["hidden", "noImage"]);
  });
});
