/**
 * Lot 5d (TRP-52, TRP-57, TRP-106 to TRP-108): replacing a trap token with a zone trap, and the way back, played on a fake scene whose
 * every write can fail (tests/fake-trap-scene.mjs). Every write broken, once and twice, in every way: trap-conversion-fail-*.test.mjs.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { documents, chat } from "./fake-foundry.mjs";
import { server, arm, watchLive, put, square, world, state, working, lever, settle, attempt, WORLDS, DAS } from "./fake-trap-scene.mjs";

const { convertToken, readTrapToken, askConvert } = await import("../module/scripts/runtime/trap-convert.mjs");
const { TrapEditor } = await import("../module/scripts/apps/trap-editor.mjs");
const { putTokenBack, repairConversions, combatGate, addedElements, askBack, askForget, cannotRestore } = await import("../module/scripts/runtime/trap-convert-back.mjs");
const { copiesOf, orphanEntries, closeLostWindow } = await import("../module/scripts/runtime/trap-copies.mjs");
const { trapBackups, removeTrapBackup, writeTrapBackup, trapReplacing } = await import("../module/scripts/adapter/trap-backup.mjs");
const { allTraps, trapMasked } = await import("../module/scripts/adapter/trapped.mjs");
const { syncTrapParts } = await import("../module/scripts/runtime/concealed-regions.mjs");
const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");

describe.each(WORLDS)("a trap token %s", (_, options) => {
  let scene, before;
  beforeEach(async () => { scene = await world(options); before = state(scene); });

  it("becomes one zone trap, the token gone, its lever following, its play state kept; the other token untouched", async () => {
    const other = JSON.stringify(scene.tokens.get("other").toObject());
    const behavior = await convertToken(scene.tokens.get("tok"));
    const [h, ...more] = working(scene);
    expect(more).toEqual([]);
    expect(h.uuid).toBe(behavior.uuid);
    expect(h.trap.disarmDc).toBe(19);
    expect(trapMasked(h)).toBe(!!options.masked);
    expect(scene.tokens.has("tok")).toBe(false);
    expect(lever(scene)).toBe(behavior.uuid);
    expect(scene.regions.some(r => r.getFlag(DAS, "trapToken") === "tok")).toBe(false);
    expect(h.triggerRegion.id).toBe(options.named ? "slab" : "auto-tok");
    // Asleep with its token, its area would be hidden, and the trap out of play with it: a copy carries it.
    if ( options.attached && !options.seen ) expect([h.region.getFlag(DAS, "createdTrap"), h.region._source.shapes]).toEqual([true, square(500, 500)]);
    else expect(h.region.id).toBe(options.named ? "hall" : "auto-tok");
    expect(server.shown, "nothing shown, nothing gone live").toEqual([]);
    expect(h.source.doc.documentName).toBe("Tile");
    if ( !options.named ) expect([h.source.doc.hidden, h.source.doc.x, h.source.doc.y]).toEqual([true, 350, 350]);
    expect(trapBackups(scene)[0].pending).toBeNull();
    expect(JSON.stringify(scene.tokens.get("other").toObject())).toBe(other);
  });

  it("goes back exactly as it was, even after changes on the zone trap", async () => {
    const behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ "system.disarmDc": 5 });
    if ( options.named ) await scene.regions.get("slab").update({ shapes: square(999, 999) });
    else await scene.regions.get("auto-tok").update({ shapes: square(999, 999) });
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(state(scene)).toEqual(before);
    expect(trapBackups(scene)).toEqual([]);
    expect(server.shown, "nothing shown, nothing gone live").toEqual([]);
  });

  it("goes back even when the converted trap was deleted, with its regions and image", async () => {
    const behavior = await convertToken(scene.tokens.get("tok"));
    const [h] = working(scene);
    expect(copiesOf(scene, [{ uuid: behavior.uuid }]).map(c => c.name)).toEqual(["tok"]);
    for ( const r of new Set([h.region, h.triggerRegion]) ) await r.delete();
    await h.source.doc.delete();
    expect(trapBackups(scene)[0].trap).toBeNull();
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(state(scene)).toEqual(before);
  });
});

describe("the active GM is another one, whose client brings the scene in step after every write", () => {
  it("a named image still to discover is never shown, converting nor going back; found, it shows", async () => {
    const scene = await world({ named: true });
    await scene.tokens.get("tok").update({ [`flags.${DAS}.trap.source.hidden`]: { enabled: true, found: false } });
    await syncTrapParts(scene);
    const statue = scene.tiles.get("statue");
    expect(statue.hidden).toBe(true);
    game.users.activeGM = { isSelf: false };
    const shown = [];
    let gap = 0;
    server.watch = async what => {
      if ( !working(scene).length ) gap++;
      await syncTrapParts(scene);
      clearTrapGroups();
      if ( !statue.hidden ) shown.push(what);
    };
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(gap, "a moment with no trap was seen").toBeGreaterThan(0);
    await putTokenBack(scene, behavior.id);
    expect(shown).toEqual([]);
    const again = await convertToken(scene.tokens.get("tok"));
    expect(shown).toEqual([]);
    await again.update({ "system.source.hidden.found": true });
    expect(statue.hidden).toBe(false);
    server.watch = null;
  });
});

describe("a write silently vetoed by another module", () => {
  /** Which write of the gesture just played it is. */
  const indexOf = match => {
    const at = server.log.findIndex(l => match.test(l)) + 1;
    expect(at, String(match)).toBeGreaterThan(0);
    return at;
  };
  it.each([[/delete Token/], [/update RegionBehavior disabled/], [/create RegionBehavior/], [/create Tile/]])("converting, %s: the token stays the trap", async match => {
    let scene = await world();
    await convertToken(scene.tokens.get("tok"));
    const at = indexOf(match);
    scene = await world();
    const before = state(scene);
    arm(at, "veto");
    await expect(convertToken(scene.tokens.get("tok"))).rejects.toThrow();
    expect(working(scene).map(h => h.uuid)).toEqual([`${scene.uuid}.Token.tok`]);
    expect(state(scene)).toEqual(before);
  });
  it.each([[/create Token/], [/update RegionBehavior disabled/]])("going back, %s: the zone trap stays the trap", async match => {
    let scene = await world();
    let behavior = await convertToken(scene.tokens.get("tok"));
    arm();
    await putTokenBack(scene, behavior.id);
    const at = indexOf(match);
    scene = await world();
    behavior = await convertToken(scene.tokens.get("tok"));
    arm(at, "veto");
    await expect(putTokenBack(scene, behavior.id)).rejects.toThrow();
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    expect(trapBackups(scene)[0].pending).toBeNull();
  });
});

describe("regions attached to the token, which the core deletes with it", () => {
  const attachments = scene => scene.regions.map(r => [r.id, r._source.attachment.token]).filter(([, t]) => t);
  it.each([["its named area and another region", { named: true }, "hall"], ["a region that is not the trap's", {}, null]])("%s: kept where they are, attached again on the way back", async (_, options, area) => {
    const scene = await world(options);
    put(scene, "Region", { _id: "aura", name: "aura", shapes: square(300, 300), attachment: { token: "tok" }, behaviors: [] });
    if ( area ) await scene.regions.get(area).update({ "attachment.token": "tok" });
    const before = state(scene);
    expect(readTrapToken(scene.tokens.get("tok")).plan.notCarried).toContain("attached");
    const behavior = await convertToken(scene.tokens.get("tok"));
    await settle();
    expect(scene.regions.has("aura")).toBe(true);
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    expect(attachments(scene)).toEqual([]);
    await scene.regions.get("aura").delete();
    await putTokenBack(scene, behavior.id);
    expect(state(scene)).toEqual(before);
    // And a deletion that fails leaves them attached.
    arm();
    await convertToken(scene.tokens.get("tok"));
    const n = server.log.findIndex(l => l === "delete Token") + 1;
    await putTokenBack(scene, trapBackups(scene)[0].id);
    arm(n, "veto");
    await convertToken(scene.tokens.get("tok")).catch(() => {});
    await settle();
    expect(state(scene)).toEqual(before);
  });
});

describe("a region asleep with the hidden token it follows (Foundry 14.371)", () => {
  const V = () => CONST.REGION_VISIBILITY;
  const follower = (scene, more={}) => put(scene, "Region", { _id: "aura", name: "aura", shapes: square(300, 500), attachment: { token: "tok" }, visibility: V().ALWAYS,
    behaviors: [{ _id: "dark", type: "adjustDarknessLevel", name: "dark", system: {} }], ...more });
  const look = scene => { const r = scene.regions.get("aura"); return [r.active, r.hidden, r._source.attachment.token]; };
  it("stays asleep once detached, and follows the token again as it was; said by the window", async () => {
    const scene = await world();
    follower(scene);
    const before = state(scene);
    watchLive(scene);
    expect(readTrapToken(scene.tokens.get("tok")).plan.notCarried).toEqual(expect.arrayContaining(["attached", "attachedHidden"]));
    const { id } = await convertToken(scene.tokens.get("tok"));
    expect(look(scene)).toEqual([false, true, null]);
    await putTokenBack(scene, id);
    expect([look(scene), state(scene)]).toEqual([[false, false, "tok"], before]);
    // Deleted since: made again attached, never awake.
    const again = await convertToken(scene.tokens.get("tok"));
    await scene.regions.get("aura").delete();
    await putTokenBack(scene, again.id);
    expect([look(scene), state(scene), server.shown]).toEqual([[false, false, "tok"], before, []]);
  });
  it("one the GM had hidden stays hidden; one awake with a token players see stays awake", async () => {
    let scene = await world();
    follower(scene, { hidden: true });
    const { id } = await convertToken(scene.tokens.get("tok"));
    await putTokenBack(scene, id);
    expect(look(scene)).toEqual([false, true, "tok"]);
    scene = await world({ seen: true });
    follower(scene);
    expect(readTrapToken(scene.tokens.get("tok")).plan.notCarried).not.toContain("attachedHidden");
    await convertToken(scene.tokens.get("tok"));
    expect(look(scene)).toEqual([true, false, null]);
  });
  it.each([
    ["its own trigger", { named: true }, scene => scene.regions.get("slab").update({ "attachment.token": "tok" })],
    ["another trap's area", {}, scene => { follower(scene); return scene.tokens.get("other").update({ [`flags.${DAS}.trap.effectRegion`]: `${scene.uuid}.Region.aura` }); }],
    ["a lever", {}, scene => scene.regions.get("lever").update({ "attachment.token": "tok" })]
  ])("%s: refused with the region's name, nothing written", async (_, options, arrange) => {
    const scene = await world(options);
    await arrange(scene);
    arm();
    await expect(convertToken(scene.tokens.get("tok"))).rejects.toThrow("FollowerInUse");
    expect([server.n, scene.tokens.has("tok")]).toEqual([0, true]);
  });
});

describe("« Forget » on a replacement cut short", () => {
  const forget = async (scene, id, during=() => {}) => {
    const texts = [];
    foundry.applications = { api: { DialogV2: { confirm: async ({ content }) => { texts.push(content); await during(); return true; } } } };
    return { done: await askForget(scene, id), texts };
  };
  /** The replacement stopped for good once `last` is written, as by a GM who drops out; another GM is there. */
  const cutAfter = async last => {
    let scene = await world();
    await convertToken(scene.tokens.get("tok"));
    const n = server.log.findIndex(l => l === last) + 1;
    expect(n).toBeGreaterThan(0);
    scene = await world();
    arm(n, "lost");
    await attempt(scene, () => convertToken(scene.tokens.get("tok")));
    arm();
    const [{ id }] = trapBackups(scene);
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.pending`]: "gone" });
    return { scene, id };
  };
  it.each([["delete Token", "zone"], ["create RegionBehavior", "token"]])("after « %s »: one trap works (%s), then the copy goes", async (last, kind) => {
    const { scene, id } = await cutAfter(last);
    const { done, texts } = await forget(scene, id);
    expect([done, texts.length, texts[0].includes("ForgetPending")]).toEqual([true, 1, true]);
    expect([working(scene).map(h => h.kind), trapBackups(scene), server.shown]).toEqual([[kind], [], []]);
    expect(await repairConversions()).toBe(0);
    expect(scene.regions.some(r => (r.getFlag(DAS, "trapToken") === "tok") !== (kind === "token") && r.id === "auto-tok")).toBe(false);
  });
  it("and that end refused too: the copy stays", async () => {
    const { scene, id } = await cutAfter("delete Token");
    arm(1, "veto");
    expect((await forget(scene, id)).done).toBe(false);
    expect(trapBackups(scene)[0].pending).toBe("gone");
  });
  it("while the other GM is still writing it, or starts to during the question: refused", async () => {
    const { scene, id } = await cutAfter("delete Token");
    game.users.push({ id: "gone", isGM: true, active: true });
    expect(await forget(scene, id)).toEqual({ done: false, texts: [] });
    expect(await askBack(scene, id)).toBe(false);
    game.users.length = 0;
    const late = await forget(scene, id, () => { game.users.push({ id: "gone", isGM: true, active: true }); });
    expect([late.done, late.texts.length, trapBackups(scene).length]).toEqual([false, 1, 1]);
    game.users.length = 0;
  });
  it("a copy that cannot be read, its zone trap switched off: refused, the GM is to choose", async () => {
    const { scene, id } = await cutAfter("delete Token");
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.version`]: 9 });
    expect((await forget(scene, id)).done).toBe(false);
    await scene.regions.get("auto-tok").behaviors.get(id).update({ disabled: false });
    expect((await forget(scene, id)).done).toBe(true);
  });
});

describe("a rollback that leaves something", () => {
  it("says so, instead of « all put back »", async () => {
    let scene = await world();
    await convertToken(scene.tokens.get("tok"));
    const n = server.log.indexOf("delete Token") + 1;
    scene = await world();
    const all = await (arm(n, "veto"), convertToken(scene.tokens.get("tok")).catch(err => err));
    expect(all.message).toContain("FailedUndone");
    scene = await world();
    arm(n, "veto", 1);
    const part = await convertToken(scene.tokens.get("tok")).catch(err => err);
    expect([part.message, part.undone]).toEqual([expect.stringContaining("FailedPartly"), false]);
    expect(working(scene).map(h => h.kind)).toEqual(["token"]);
  });
});

describe("two GMs replacing the same token", () => {
  it("at the same moment: one trap, no copy left under way", async () => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    await Promise.allSettled([convertToken(token), convertToken(token)]);
    await settle();
    expect(working(scene)).toHaveLength(1);
    expect(trapBackups(scene).filter(b => b.pending)).toEqual([]);
  });
  it("the second copy comes after the first: withdrawn, the first goes on", async () => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    let second = null;
    server.watch = async what => { if ( /^scene .*trapBackups/.test(what) && !second ) second = convertToken(token).then(() => null, err => err); };
    const behavior = await convertToken(token);
    server.watch = null;
    expect((await second)?.message).toContain("UnderWay");
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    expect(trapBackups(scene).map(b => [b.id, b.pending])).toEqual([[behavior.id, null]]);
  });
  it("cut short after another's zone trap took over: the token does not come back beside it", async () => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    const first = await convertToken(token);
    await writeTrapBackup(token, "second", { region: null, made: { region: "auto-tok" }, pending: "gm1" });
    expect(await putTokenBack(scene, "second")).toBe(true);
    expect(working(scene).map(h => h.uuid)).toEqual([first.uuid]);
    expect([scene.tokens.has("tok"), lever(scene), trapBackups(scene).map(b => b.id)]).toEqual([false, first.uuid, [first.id]]);
  });
});

describe("a way back that would bring nothing sane", () => {
  const told = [];
  const refused = async (scene, id) => {
    let asked = 0;
    told.length = 0;
    const warn = ui.notifications.warn;
    ui.notifications.warn = m => told.push(m);
    foundry.applications = { api: { DialogV2: { confirm: async () => { asked++; return true; } } } };
    game.combats = [];
    arm();
    const done = await askBack(scene, id);
    ui.notifications.warn = warn;
    return [done, asked, server.n];
  };
  it.each([["its actor deleted", () => documents.delete("Actor.npc"), "BackNoActor"], ["its level deleted", scene => scene.levels.delete("l1"), "BackNoLevel"]])("%s: refused with the reason, nothing asked nor written", async (_, spoil, reason) => {
    const scene = await world();
    await scene.tokens.get("tok").update({ level: "l1" });
    const behavior = await convertToken(scene.tokens.get("tok"));
    spoil(scene);
    const converted = state(scene);
    expect(await refused(scene, behavior.id)).toEqual([false, 0, 0]);
    expect(told).toHaveLength(1);
    expect(cannotRestore(scene, trapBackups(scene)[0])).toContain(reason);
    expect(state(scene)).toEqual(converted);
    expect(trapBackups(scene)).toHaveLength(1);
  });
  it("a named element that keeps one of its levels comes back on it; with none left, refused", async () => {
    const scene = await world({ named: true });
    await scene.regions.get("slab").update({ levels: ["l1", "l2"] });
    const behavior = await convertToken(scene.tokens.get("tok"));
    const backup = trapBackups(scene)[0];
    scene.levels.delete("l2");
    expect(cannotRestore(scene, backup)).toBeNull();
    await putTokenBack(scene, behavior.id);
    expect(scene.regions.get("slab")._source.levels).toEqual(["l1"]);
    scene.levels.clear();
    expect(cannotRestore(scene, backup)).toContain("BackNoLevel");
  });
  it("cut short, and its actor deleted since: the zone trap works, and says so", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ disabled: true });
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: game.user.id });
    documents.delete("Actor.npc");
    expect(await repairConversions()).toBe(1);
    expect(chat.at(-1).content).toContain("RepairedZone");
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    expect(await repairConversions()).toBe(0);
  });
});

describe("a swap that stays stuck", () => {
  it("freezes its own elements, not the scene's other traps", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    const tile = scene.tiles.contents[0];
    await behavior.update({ disabled: true });
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: "gone" });
    const vase = put(scene, "Tile", { _id: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.source`]: { uuid: vase.uuid, hidden: { enabled: true, found: false } } });
    await syncTrapParts(scene);
    expect([tile.hidden, vase.hidden]).toEqual([true, true]);
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.source.hidden.found`]: true });
    await syncTrapParts(scene);
    expect([tile.hidden, vase.hidden]).toEqual([true, false]);
  });
});

describe("an area hidden by the GM and always visible otherwise", () => {
  it("its copy is on the regions layer only: players do not see it", async () => {
    const scene = await world({ named: true });
    await scene.regions.get("hall").update({ hidden: true, visibility: CONST.REGION_VISIBILITY.ALWAYS });
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(behavior.region.id).not.toBe("hall");
    expect([behavior.region.hidden, behavior.region._source.visibility]).toEqual([false, CONST.REGION_VISIBILITY.LAYER]);
  });
});

describe("a token out of play by its own mark, whose trigger another trap uses", () => {
  it("the other trap stays in play, converting and going back; « put back in play » takes the mark off", async () => {
    const scene = await world({ named: true, masked: "mark" });
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.triggerRegion`]: `${scene.uuid}.Region.slab` });
    await syncTrapParts(scene);
    const before = state(scene);
    const other = () => { clearTrapGroups(); return trapMasked(allTraps(scene).find(h => h.uuid === `${scene.uuid}.Token.other`)); };
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect([trapMasked(working(scene)[0]), other(), scene.regions.get("slab").hidden]).toEqual([true, false, false]);
    await putTokenBack(scene, behavior.id);
    expect([state(scene), other()]).toEqual([before, false]);
    const again = await convertToken(scene.tokens.get("tok"));
    await maskTrapGroup(working(scene)[0], false);
    expect([again._source.system.masked, trapMasked(working(scene)[0])]).toEqual([false, false]);
  });
});

describe("the copies and what still names the token", () => {
  const labels = (scene, x=350) => orphanEntries(scene, { x, y: 350 }).map(e => e.label);
  it("an initiative turn to come finds the zone trap", async () => {
    const scene = await world();
    const { uuid } = scene.tokens.get("tok");
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(trapReplacing(uuid)).toBe(behavior);
    expect([trapReplacing(`${scene.uuid}.Token.other`), trapReplacing("Actor.npc"), trapReplacing(null)]).toEqual([null, null, null]);
  });
  it("switched off, or on a deleted level: its square offers it; one that cannot be read, « Forget » alone", async () => {
    const scene = await world();
    globalThis.canvas = { ...globalThis.canvas, level: { id: "l2" } };
    await scene.tokens.get("tok").update({ level: "l1" });
    const behavior = await convertToken(scene.tokens.get("tok"));
    scene.levels.delete("l1");
    expect(labels(scene)).toEqual([]);
    await behavior.update({ disabled: true });
    expect(labels(scene).map(l => l.split(" ")[0])).toEqual(["DLO.TrapConvert.BackMenuOf", "DLO.TrapConvert.ForgetMenuOf"]);
    expect(labels(scene, 950)).toEqual([]);
    scene.levels.set("l1", {});
    expect(labels(scene)).toEqual([]);
    scene.levels.delete("l1");
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.version`]: 9 });
    expect(labels(scene).map(l => l.split(" ")[0])).toEqual(["DLO.TrapConvert.ForgetMenuOf"]);
    foundry.applications = { api: { DialogV2: { confirm: async () => true } } };
    expect(await askForget(scene, behavior.id)).toBe(true);
    expect(labels(scene)).toEqual([]);
  });
});

describe("the zone trap given another trigger and another image since", () => {
  it("they are named, stay on the scene, and nothing of the trap is left on them", async () => {
    const scene = await world();
    const before = state(scene);
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(addedElements(scene, behavior.id)).toEqual([]);
    const plate = put(scene, "Region", { _id: "plate", name: "plate", shapes: square(1200, 1200),
      behaviors: [{ _id: "way", type: "teleportToken", name: "way", system: {} }] });
    const carving = put(scene, "Tile", { _id: "carving", x: 1250, y: 1250, texture: { src: "carving.webp" } });
    const vase = put(scene, "Tile", { _id: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
    await behavior.update({ "system.triggerRegion": plate.uuid, "system.source.uuid": vase.uuid });
    await syncTrapParts(scene);
    expect([carving.hidden, vase.hidden, plate.behaviors.get("way")._source.disabled]).toEqual([true, true, true]);   // the trap is not found
    watchLive(scene);
    expect(addedElements(scene, behavior.id).map(n => n.toLowerCase())).toEqual(["plate", "vase"]);
    expect(await putTokenBack(scene, behavior.id)).toBe(true);
    expect(working(scene).map(h => h.uuid)).toEqual([`${scene.uuid}.Token.tok`]);
    expect([scene.regions.has("plate"), scene.tiles.has("vase"), plate.behaviors.size]).toEqual([true, true, 1]);
    await syncTrapParts(scene);
    expect([carving.hidden, vase.hidden, plate.behaviors.get("way")._source.disabled], "still hidden, still off").toEqual([true, true, true]);
    expect([server.shown, plate.getFlag(DAS, "concealed"), vase.getFlag(DAS, "concealedTile")]).toEqual([[], undefined, undefined]);
    await plate.delete();
    await vase.delete();
    await carving.delete();
    expect(state(scene)).toEqual(before);
  });
  it("found by the players: they stay as they are; one another hidden trap uses goes on following it", async () => {
    const scene = await world();
    const vase = put(scene, "Tile", { _id: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
    let behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ "system.source": { uuid: vase.uuid, hidden: { enabled: true, found: true } } });
    await syncTrapParts(scene);
    await putTokenBack(scene, behavior.id);
    expect(vase.hidden).toBe(false);
    behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ "system.source": { uuid: vase.uuid, hidden: { enabled: true, found: false } } });
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.source`]: { uuid: vase.uuid, hidden: { enabled: true, found: false } } });
    await syncTrapParts(scene);
    await putTokenBack(scene, behavior.id);
    expect([vase.hidden, vase.getFlag(DAS, "concealedTile")]).toEqual([true, false]);
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.source.hidden.found`]: true });
    await syncTrapParts(scene);
    expect(vase.hidden).toBe(false);
  });
  it("switched off in Foundry's own window: named all the same", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    const vase = put(scene, "Tile", { _id: "vase", name: "vase", x: 1300, y: 1300, texture: { src: "vase.webp" } });
    await behavior.update({ disabled: true, "system.source.uuid": vase.uuid });
    expect(addedElements(scene, behavior.id)).toEqual(["vase"]);
  });
});

describe("replacing a token whose settings window is open", () => {
  const open = (token, app) => TrapEditor.open.set(token.uuid, app);
  const asked = answer => {
    const texts = [];
    foundry.applications = { api: { DialogV2: { confirm: async ({ content }) => { texts.push(content); return answer; } } } };
    game.combats = [];
    return texts;
  };
  it.each([[true, true], [false, true], [true, false]])("unsaved changes %s, answer %s", async (unsaved, answer) => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    const seen = [];
    open(token, { unsaved, cancel: async () => { seen.push(scene.tokens.has("tok")); TrapEditor.open.delete(token.uuid); } });
    const texts = asked(answer);
    const behavior = await askConvert(token);
    expect(texts).toHaveLength(1);
    expect(texts[0].includes("TrapConvert.Unsaved")).toBe(unsaved);
    expect(seen, "closed on a yes only, while the token is still there").toEqual(answer ? [true] : []);
    expect(working(scene).map(h => h.uuid)).toEqual([answer ? behavior.uuid : `${scene.uuid}.Token.tok`]);
    if ( !answer ) expect(server.n).toBe(0);
    TrapEditor.open.clear();
  });
  it.each([[true], [false]])("typed while the question is open: asked again before they are lost (%s)", async second => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    const app = { unsaved: false, cancel: async () => TrapEditor.open.delete(token.uuid) };
    open(token, app);
    const texts = [];
    foundry.applications = { api: { DialogV2: { confirm: async ({ content }) => { texts.push(content.includes("TrapConvert.Unsaved")); app.unsaved = true; return (texts.length === 1) || second; } } } };
    game.combats = [];
    const behavior = await askConvert(token);
    expect([texts, !!behavior, scene.tokens.has("tok")]).toEqual([[false, true], second, !second]);
    TrapEditor.open.clear();
  });
  it.each([[true, 1], [false, 0]])("open at another GM's, unsaved changes %s: closed there, the loss said", async (unsaved, warned) => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    let closed = 0;
    open(token, { unsaved, created: true, cancel: async function() { closed += this.created ? 100 : 1; } });
    const said = [], warn = ui.notifications.warn;
    ui.notifications.warn = m => said.push(m);
    for ( const user of [game.user.id, "gm2"] ) closeLostWindow(token, {}, user);
    ui.notifications.warn = warn;
    expect([closed, said.length]).toEqual([1, warned]);
    TrapEditor.open.clear();
  });
  it("a trap just created, not saved: refused, its window brought forward, nothing asked nor written", async () => {
    const scene = await world();
    const token = scene.tokens.get("tok");
    let front = 0;
    open(token, { created: true, bringToFront: () => front++, cancel: () => { throw new Error("closed"); } });
    const texts = asked(true);
    expect(await askConvert(token)).toBeNull();
    expect([front, texts.length, server.n]).toEqual([1, 0, 0]);
    TrapEditor.open.clear();
  });
});

describe("a trap token whose conversion is refused or left alone", () => {
  it("no world actor: refused, nothing written", async () => {
    const scene = await world();
    documents.delete("Actor.npc");
    await expect(convertToken(scene.tokens.get("tok"))).rejects.toThrow("NoActor");
    expect(server.n).toBe(0);
  });
  it("reading it writes nothing", async () => {
    const scene = await world({ named: true });
    readTrapToken(scene.tokens.get("tok"));
    expect(server.n).toBe(0);
  });
  it("an area another trap uses is copied, not taken; the way back removes the copy alone", async () => {
    const scene = await world({ named: true });
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.effectRegion`]: `${scene.uuid}.Region.hall` });
    const before = state(scene);
    const behavior = await convertToken(scene.tokens.get("tok"));
    expect(behavior.region.id).not.toBe("hall");
    expect(behavior.region._source.shapes).toEqual(square(500, 500));
    await scene.regions.get("hall").update({ shapes: square(1, 1) });   // moved since, for the other trap: left there
    await putTokenBack(scene, behavior.id);
    expect(scene.regions.get("hall")._source.shapes).toEqual(square(1, 1));
    await scene.regions.get("hall").update({ shapes: square(500, 500) });
    expect(state(scene)).toEqual(before);
  });
  it("the copy forgotten: the zone trap stays, no way back", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await removeTrapBackup(scene, behavior.id);
    expect(working(scene).map(h => h.uuid)).toEqual([behavior.uuid]);
    await expect(putTokenBack(scene, behavior.id)).rejects.toThrow("NoCopy");
  });
  it("another connected GM's conversion under way is not touched at a load", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: "gm2" });
    game.users.length = 0;
    game.users.push({ id: "gm2", isGM: true, active: true });
    expect(await repairConversions()).toBe(0);
    game.users[0].active = false;
    expect(await repairConversions()).toBe(1);
    game.users.length = 0;
  });
  it("in a combat on this scene: asked; another scene's combat does not count", async () => {
    const scene = await world();
    let answer = false;
    foundry.applications = { api: { DialogV2: { confirm: async () => answer } } };
    game.combats = [{ started: true, scene: { id: "elsewhere" } }, { started: false, scene }];
    expect(await combatGate(scene)).toEqual({ go: true, reason: null });
    game.combats = [{ started: true, scene }];
    expect((await combatGate(scene)).go).toBe(false);
    answer = true;
    expect(await combatGate(scene)).toMatchObject({ go: true, reason: expect.stringContaining("InCombat") });
  });
});
