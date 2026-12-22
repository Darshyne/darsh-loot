/**
 * Lot 5d: the replacement of a trap token and its way back, broken at every write, then broken again at every write that follows, each in
 * every way (tests/fake-trap-scene.mjs `server`). Played by the trap-conversion-fail-*.test.mjs files, one direction and a half of the
 * worlds each, so that they run side by side. What must hold after each, and then after a load, or after « Forget »:
 * - never two traps; one failure that was answered: exactly one at once; after a load, itself cut short or not: exactly one, always, and
 *   nothing left under way; « Forget » ends on one trap, or refuses and keeps the copy;
 * - the scene is what it was before the replacement, or what the replacement makes of it, nothing in between;
 * - nothing players did not see is ever shown, nothing that was not live goes live, not for one write.
 * A way back also starts from a zone trap given other elements since, and from one already deleted: there, no trap at all is what it was,
 * as long as its copy is there and under way for nobody.
 */
import { describe, it, expect } from "vitest";
import { server, arm, world, since, state, working, reload, settle, WORLDS } from "./fake-trap-scene.mjs";

const { syncTrapParts } = await import("../module/scripts/runtime/concealed-regions.mjs");
const { convertToken } = await import("../module/scripts/runtime/trap-convert.mjs");
const { putTokenBack, repairConversions, askForget } = await import("../module/scripts/runtime/trap-convert-back.mjs");
const { trapBackups } = await import("../module/scripts/adapter/trap-backup.mjs");

console.warn = () => {};   // thousands of failures asked for: only what `expect` says matters

const ANSWERED = ["fail", "veto", "ghost"];
const SILENT = ["cut", "lost"];
const BACK_WORLDS = [...WORLDS, ["whose zone trap was given other elements since", { given: true }], ["whose zone trap was deleted since", { deleted: true }],
  ["out of play, its origin in its area, whose zone trap was put in play and found", { named: true, masked: true, inside: true, played: true }],
  ["elsewhere, whose zone trap was deleted since", { named: true, deleted: true }]];

/** A fresh world and its gesture, not begun. */
async function ready(direction, options) {
  const scene = await world(options);
  if ( direction === "convert" ) return { scene, run: () => convertToken(scene.tokens.get("tok")) };
  const { id } = await convertToken(scene.tokens.get("tok"));
  await since(scene, id, options);
  return { scene, run: () => putTokenBack(scene, id) };
}

/** Ends on one trap, nothing under way, nothing shown, and on one of the two scenes expected. `forgotten`: no copy is left. */
async function check(scene, expected, options, broken, forgotten=false) {
  arm();
  await syncTrapParts(scene);   // the memos a broken last sync left out: the next change on the scene writes them
  const traps = working(scene).map(h => h.kind);
  const copies = trapBackups(scene);
  const token = scene.tokens.has("tok");
  const untouched = options.deleted && !token && (copies.length === 1);
  if ( traps.length !== (untouched ? 0 : 1) ) expect.fail(`${traps.length} trap(s) in the end — ${broken}`);
  if ( copies.some(c => c.pending) || (copies.length !== ((token || forgotten) ? 0 : 1)) ) expect.fail(`copies ${JSON.stringify(copies.map(c => c.pending))} — ${broken}`);
  if ( server.shown.length ) expect.fail(`shown or live: ${server.shown.join(" ; ")} — ${broken}`);
  // Put in play since, then sent back in part: « Forget » ends on that zone trap with its regions as the way back left them, out of play.
  if ( options.played && forgotten && !token ) return;
  // The last sync broken once all was over: what a region conceals is written in several writes, not done again (older than this lot).
  if ( options.played && server.late ) return;
  const end = neutral(state(scene)), wanted = token ? expected.before : expected.converted;
  if ( JSON.stringify(end) !== JSON.stringify(wanted) ) expect(end, `the scene — ${broken}`).toEqual(wanted);
}

/** One gesture from a fresh world, broken as asked, and checked. Resolves to false when the gesture ended before the last break. */
async function play(direction, options, expected, [n, mode, again=0, then="fail"]) {
  const { scene, run } = await ready(direction, options);
  arm(n, mode, again, then);
  const silent = SILENT.includes(mode) || (again && SILENT.includes(then));
  const played = run().catch(() => {});
  await (silent ? settle() : played);
  const reached = server.n >= n + again;
  const broken = `${direction}, ${mode} at ${n} (${server.log[n - 1]})${again ? `, then ${then} ${again} later (${server.log[n + again - 1]})` : ""}`;
  const now = working(scene).length;
  if ( now > 1 ) expect.fail(`two traps — ${broken}`);
  if ( !again && !silent && !options.deleted && (now !== 1) ) expect.fail(`no trap — ${broken}`);
  reload(scene);
  arm();
  await repairConversions();
  await check(scene, expected, options, broken);
  return reached;
}

/** A gesture that never ends once its n-th write is reached, by a GM whose page is then loaded again. */
async function cut(direction, options, n, mode) {
  const { scene, run } = await ready(direction, options);
  arm(n, mode);
  run().catch(() => {});
  await settle();
  const what = `${direction}, ${mode} at ${n} (${server.log[n - 1]})`;
  reload(scene);
  arm();
  return { scene, what };
}

/** « Forget » where the gesture was cut short: one trap works, or it is refused and the copy is still there. */
async function forget(direction, options, expected, [n, mode]) {
  const { scene, what } = await cut(direction, options, n, mode);
  const copy = trapBackups(scene)[0];
  if ( !copy?.pending ) return;   // cut before anything began, or once all was over
  foundry.applications = { api: { DialogV2: { confirm: async () => true } } };
  expect(await askForget(scene, copy.id), `« Forget » — ${what}`).toBe(true);
  expect(trapBackups(scene), what).toEqual([]);
  await check(scene, expected, options, `« Forget » after ${what}`, true);
}

/** The repair of a load broken in its turn, then another load. Resolves to false when the repair ended before its m-th write. */
async function repair(direction, options, expected, [n, mode, m, then]) {
  const { scene, what } = await cut(direction, options, n, mode);
  arm(m, then);
  const repaired = repairConversions();
  await (SILENT.includes(then) ? settle() : repaired);
  const reached = server.n >= m;
  const broken = `${what}, then the repair, ${then} at ${m} (${server.log[m - 1]})`;
  if ( working(scene).length > 1 ) expect.fail(`two traps — ${broken}`);
  reload(scene);
  arm();
  await repairConversions();
  await check(scene, expected, options, broken);
  return reached;
}

/** The ids made at random left out, to compare one conversion with another. */
const neutral = value => {
  const known = new Map();
  return JSON.parse(JSON.stringify(value).replace(/\bid[-_]?\d+\b|\b[A-Za-z0-9]{16}\b/g, id => (known.has(id) ? known : known.set(id, `#${known.size}`)).get(id)));
};

/** The number of writes of the gesture left alone, and the two scenes it goes between. */
async function reference(direction, options) {
  const { scene, run } = await ready(direction, options);
  const first = neutral(state(scene));
  arm();
  await run();
  expect(server.shown, "left alone, nothing is shown nor goes live").toEqual([]);
  expect(server.n).toBeGreaterThan(direction === "back" && options.deleted ? 3 : 5);
  const last = neutral(state(scene));
  return { total: server.n, ...((direction === "back") ? { before: last, converted: first } : { before: first, converted: last }) };
}

export function matrix(direction, part) {
  const worlds = (direction === "back") ? BACK_WORLDS : WORLDS;
  describe.each(worlds.filter((_, i) => (i % 2) === part))(`${direction}: a trap token %s`, (_, options) => {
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
    it("cut short at any write, then « Forget »", async () => {
      const ref = await reference(direction, options);
      for ( let n = 1; n <= ref.total; n++ ) for ( const mode of SILENT ) await forget(direction, options, ref, [n, mode]);
    });
    it("cut short at any write, then the repair broken at any write, in any way", async () => {
      const ref = await reference(direction, options);
      for ( let n = 1; n <= ref.total; n++ ) for ( const mode of SILENT ) for ( const then of [...ANSWERED, ...SILENT] ) {
        for ( let m = 1; await repair(direction, options, ref, [n, mode, m, then]); m++ );
      }
    }, 60000);
  });
}
