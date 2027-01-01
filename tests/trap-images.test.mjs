/** TRP-210, TRP-211: which image a trap token shows in each state, and what its settings keep of them. */
import { describe, expect, it } from "vitest";
import { IMAGE_STATES, firstStill, isVideo, normalizeImages, rearmsAtOnce, trapImageOf } from "../module/scripts/core/trap-images.mjs";
import { TRAP_STATES, trapStateOf } from "../module/scripts/core/trap-token-state.mjs";
import { normalizeTrap, armedAt, firedUpdate } from "../module/scripts/core/traps.mjs";

const images = { sprung: "fire.webp", disarmed: "off.webp", destroyed: "broken.webm" };
const all = (trap, active) => Object.fromEntries(TRAP_STATES.map(s => [s.id, trapImageOf(s.id, trap, active)]));

describe("the image of each state", () => {
  it("one each for gone off, disarmed, destroyed; waiting or out of play, the token's own", () => {
    expect(all({ images })).toEqual({ hidden: null, spotted: null, sprung: "fire.webp", disarmed: "off.webp", destroyed: "broken.webm", out: null });
  });
  it("none of its own: the token's, in every state", () => {
    for ( const trap of [{}, null, { images: {} }, normalizeTrap({})] ) expect(Object.values(all(trap, true)).every(v => v === null)).toBe(true);
    expect(trapImageOf("disarmed", { images: { sprung: "fire.webp" } })).toBeNull();
  });
  it("struck and still armed: « gone off » while it is in view, never in another state", () => {
    expect(all({ images }, true)).toEqual({ hidden: null, spotted: "fire.webp", sprung: "fire.webp", disarmed: "off.webp", destroyed: "broken.webm", out: null });
  });
  it("gone off by itself: its image, until its delay is over", () => {
    const trap = normalizeTrap({ rearm: "time", delay: 1, images, ...firedUpdate({ rearm: "time" }, 100) });
    const at = now => trapImageOf(trapStateOf({ known: true, armed: armedAt(trap, now), trap }), trap);
    expect([at(101), at(160)]).toEqual(["fire.webp", null]);
  });
});

it("a video, by its name, as Foundry tells it", () => {
  expect(["a.webm", "b.MP4", "c.webm?v=2", "a.webp", "webm", "", undefined].map(isVideo)).toEqual([true, true, true, false, false, false, false]);
});

it("a picture on the page: the first that is no video", () => {
  expect(firstStill("a.webm", undefined, false, "b.webp", "c.webp")).toBe("b.webp");
  expect(firstStill("a.webm", "")).toBeNull();
});

describe("the settings", () => {
  it("read back: paths only, the unknown dropped, absent on every trap made before", () => {
    expect(normalizeImages({ sprung: " a.webp ", disarmed: 3, destroyed: null, other: "x" })).toEqual({ sprung: "a.webp", disarmed: "", destroyed: "" });
    expect(Object.keys(normalizeTrap({}).images)).toEqual([...IMAGE_STATES]);
    expect([normalizeTrap({}).struck, normalizeTrap({ struck: "abc" }).struck]).toEqual([null, "abc"]);
  });
  it("rearming at once is a delay of nothing, not a short one", () => {
    expect([{ rearm: "time", delay: 0 }, { rearm: "time", delay: 1 }, { rearm: "gm", delay: 0 }, null].map(rearmsAtOnce)).toEqual([true, false, false, false]);
  });
});
