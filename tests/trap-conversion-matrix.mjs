/**
 * Lot 5d: the replacement of a trap token and its way back, broken at every write, then broken again at every write that follows, each in
 * every way (tests/fake-trap-scene.mjs `server`). Played by the trap-conversion-fail-*.test.mjs files, one direction and a half of the
 * worlds each, so that they run side by side. What must hold after each, and then after a load:
 * - never two traps; one failure that was answered: exactly one at once; after a load: exactly one, always, and nothing left under way;
 * - the scene is what it was before the replacement, or what the replacement makes of it, nothing in between;
 * - nothing players did not see is ever shown, nothing that was not live goes live, not for one write.
 */
import { describe, it, expect } from "vitest";
import { server, arm, world, state, working, reload, settle, WORLDS } from "./fake-trap-scene.mjs";

const { convertToken } = await import("../module/scripts/runtime/trap-convert.mjs");
const { putTokenBack, repairConversions } = await import("../module/scripts/runtime/trap-convert-back.mjs");
const { trapBackups } = await import("../module/scripts/adapter/trap-backup.mjs");

console.warn = () => {};   // thousands of failures asked for: only what `expect` says matters

const ANSWERED = ["fail", "veto", "ghost"];
const SILENT = ["cut", "lost"];

/** One gesture from a fresh world, broken as asked, and checked. Resolves to false when the gesture ended before the last break. */
async function play(direction, options, expected, [n, mode, again=0, then="fail"]) {
  const scene = await world(options);
  let run = () => convertToken(scene.tokens.get("tok"));
  if ( direction === "back" ) {
    const { id } = await run();
    run = () => putTokenBack(scene, id);
  }
  arm(n, mode, again, then);
  const silent = SILENT.includes(mode) || (again && SILENT.includes(then));
  const played = run().catch(() => {});
  await (silent ? settle() : played);
  const reached = server.n >= n + again;
  const at = () => `${direction}, ${mode} at ${n} (${server.log[n - 1]})${again ? `, then ${then} ${again} later (${server.log[n + again - 1]})` : ""}`;
  const broken = at();
  const now = working(scene).length;
  if ( now > 1 ) expect.fail(`two traps — ${broken}`);
  if ( !again && !silent && (now !== 1) ) expect.fail(`no trap — ${broken}`);
  reload(scene);
  arm();
  await repairConversions();
  const after = working(scene).map(h => h.kind);
  if ( after.length !== 1 ) expect.fail(`${after.length} trap(s) after a load — ${broken}`);
  const copies = trapBackups(scene);
  const token = scene.tokens.has("tok");
  if ( copies.some(c => c.pending) || (copies.length !== (token ? 0 : 1)) ) expect.fail(`copies ${JSON.stringify(copies.map(c => c.pending))} — ${broken}`);
  if ( server.shown.length ) expect.fail(`shown or live: ${server.shown.join(" ; ")} — ${broken}`);
  const end = state(scene);
  if ( JSON.stringify(neutral(end)) !== JSON.stringify(token ? expected.before : expected.converted) ) {
    expect(neutral(end), `the scene — ${broken}`).toEqual(token ? expected.before : expected.converted);
  }
  return reached;
}

/** The ids made at random left out, to compare one conversion with another. */
const neutral = value => {
  const known = new Map();
  return JSON.parse(JSON.stringify(value).replace(/\bid[-_]?\d+\b|\b[A-Za-z0-9]{16}\b/g, id => (known.has(id) ? known : known.set(id, `#${known.size}`)).get(id)));
};

/** The number of writes of the gesture left alone, and what the scene is before and after it. */
async function reference(direction, options) {
  const scene = await world(options);
  const before = neutral(state(scene));
  const { id } = await convertToken(scene.tokens.get("tok"));
  let total = server.n;
  const converted = neutral(state(scene));
  if ( direction === "back" ) { arm(); await putTokenBack(scene, id); total = server.n; }
  expect(server.shown, "left alone, nothing is shown nor goes live").toEqual([]);
  expect(total).toBeGreaterThan(5);
  return { total, before, converted };
}

export function matrix(direction, part) {
  describe.each(WORLDS.filter((_, i) => (i % 2) === part))(`${direction}: a trap token %s`, (_, options) => {
    it("broken once, at any write, in any way", async () => {
      const ref = await reference(direction, options);
      for ( let n = 1; n <= ref.total; n++ ) for ( const mode of [...ANSWERED, ...SILENT] ) await play(direction, options, ref, [n, mode]);
    });
    it("broken again while undoing, at any write, in any way", async () => {
      const ref = await reference(direction, options);
      for ( let n = 1; n <= ref.total; n++ ) for ( const mode of ANSWERED ) for ( const then of [...ANSWERED, ...SILENT] ) {
        for ( let again = 1; await play(direction, options, ref, [n, mode, again, then]); again++ );
      }
    }, 60000);
  });
}
