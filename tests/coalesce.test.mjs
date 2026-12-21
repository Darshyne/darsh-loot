/** One run at a time per scene, and no change lost while one is running (runtime/coalesce.mjs). */
import { describe, it, expect } from "vitest";
import { perScene } from "../module/scripts/runtime/coalesce.mjs";

const tick = ms => new Promise(resolve => setTimeout(resolve, ms));

describe("a sync asked for by several changes", () => {
  it("changes in a row: one run; one that comes while it reads or writes: another run after it", async () => {
    let value = 0, at = 0, most = 0;
    const read = [];
    const sync = perScene(async () => { most = Math.max(most, ++at); read.push(value); await tick(15); at--; }, 5);
    const scene = { id: "s" };
    value = 1; sync(scene);
    value = 2;
    const done = sync(scene);
    await tick(12);
    expect(read).toEqual([2]);
    value = 3; sync(scene);   // the run has read 2 already
    await done;
    expect([read, most]).toEqual([[2, 3], 1]);
    await sync(scene);
    expect(read).toEqual([2, 3, 3]);
  });
  it("a run that fails does not block the next one; two scenes do not wait for each other", async () => {
    const seen = [];
    const sync = perScene(async scene => { seen.push(scene.id); if ( seen.length === 1 ) throw new Error("no"); }, 1);
    await expect(sync({ id: "a" })).rejects.toThrow("no");
    await Promise.all([sync({ id: "a" }), sync({ id: "b" })]);
    expect(seen.sort()).toEqual(["a", "a", "b"]);
  });
});
