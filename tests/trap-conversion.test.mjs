/**
 * Lot 5d (TRP-52, TRP-57, TRP-106 to TRP-108): replacing a trap token with a zone trap, and the way back, played on a fake scene whose
 * every write can fail (tests/fake-trap-scene.mjs). Every write broken, once and twice, in every way: trap-conversion-fail-*.test.mjs.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { documents, chat } from "./fake-foundry.mjs";
import { server, arm, watchLive, since, put, square, world, state, working, lever, settle, attempt, WORLDS, DAS } from "./fake-trap-scene.mjs";

const { convertToken, readTrapToken, askConvert } = await import("../module/scripts/runtime/trap-convert.mjs");
const { TrapEditor } = await import("../module/scripts/apps/trap-editor.mjs");
const { putTokenBack, repairConversions, combatGate, addedElements, askBack, askForget, cannotRestore } = await import("../module/scripts/runtime/trap-convert-back.mjs");
const { copiesOf, orphanEntries, closeLostWindow, registerTrapCopies } = await import("../module/scripts/runtime/trap-copies.mjs");
const { dropPutBack, deleteTrapPlan, restoreTrap } = await import("../module/scripts/runtime/trap-delete.mjs");
const { trapBackups, removeTrapBackup, writeTrapBackup, trapReplacing } = await import("../module/scripts/adapter/trap-backup.mjs");
const { allTraps, trapMasked } = await import("../module/scripts/adapter/trapped.mjs");
const { syncTrapParts } = await import("../module/scripts/runtime/concealed-regions.mjs");
const { maskTrapGroup } = await import("../module/scripts/runtime/trap-mask.mjs");
const { clearTrapGroups } = await import("../module/scripts/adapter/trap-group.mjs");
const { registerHidden } = await import("../module/scripts/runtime/hidden.mjs");
/** What the connected GMs are told on their screens while `run` goes on; never in the chat, which every client receives. */
async function notedDuring(run) {
  const notes = [], before = chat.length, gm = { id: "noted", isGM: true, active: true, query: async (_name, { text }) => { notes.push(text); } };
  game.users.push(gm);
  try { await run(); } finally { game.users.splice(game.users.indexOf(gm), 1); }
  expect(chat.length).toBe(before);
  return notes;
}
registerHidden();   // what the active GM's client does when a hook tells it (`server.told`)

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
    expect([trapMasked(h), h.trap.masked === true], "out of play by its own mark, whatever its regions show").toEqual([!!options.masked, !!options.masked]);
    expect(scene.tokens.has("tok")).toBe(false);
    expect(lever(scene)).toBe(behavior.uuid);
    expect(scene.regions.some(r => r.getFlag(DAS, "trapToken") === "tok")).toBe(false);
    expect(h.triggerRegion.id).toBe(options.named ? "slab" : "auto-tok");
    expect(h.region.id).toBe(options.named ? "hall" : "auto-tok");
    expect(server.shown, "nothing shown, nothing gone live").toEqual([]);
    expect(h.source.doc.documentName).toBe("Tile");
    if ( !options.named ) expect([h.source.doc.hidden, h.source.doc.x, h.source.doc.y]).toEqual([!options.seen, 350, 350]);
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
      await syncTrapParts(scene);   // at the worst moment: after every write, asked for or not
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
  // The one that converts writes; the active one is told by the hooks alone, and syncs when a hook makes it.
  const elsewhere = () => {
    game.users.activeGM = { isSelf: false };
    server.told = (...args) => {
      game.users.activeGM = { isSelf: true };
      Hooks.callAll(...args);
      game.users.activeGM = { isSelf: false };
    };
  };
  it("a trap players have found: its image shows once the replacement is over, with nothing else written", async () => {
    const scene = await world({ seen: true });
    elsewhere();
    await convertToken(scene.tokens.get("tok"));
    await settle();
    const [tile] = scene.tiles.contents;
    expect([tile.hidden, tile.getFlag(DAS, "concealedTile")]).toEqual([false, undefined]);
  });
  it("and once « Forget » has ended one cut short", async () => {
    const scene = await world({ seen: true });
    const { id } = await convertToken(scene.tokens.get("tok"));
    const [tile] = scene.tiles.contents;
    await scene.regions.get("auto-tok").behaviors.get(id).update({ disabled: true });
    await tile.update({ hidden: true, [`flags.${DAS}.concealedTile`]: false });
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.pending`]: "gone" });
    elsewhere();
    foundry.applications = { api: { DialogV2: { confirm: async () => true } } };
    expect(await askForget(scene, id)).toBe(true);
    await settle();
    expect(tile.hidden).toBe(false);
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

describe("a trap that is not alone on its elements: refused before any write, named, not forceable", () => {
  const T = (scene, id) => scene.tokens.get(id), R = (scene, id) => `${scene.uuid}.Region.${id}`;
  const trap = (more={}) => ({ type: "darsh-loot.trap", name: "Pit", system: { hidden: {}, ...more } });
  const reason = async scene => {
    const said = [], warn = ui.notifications.warn;
    game.i18n.format = (key, data) => `${key} [${Object.values(data ?? {})}]`;
    ui.notifications.warn = m => said.push(m);
    let asked = 0;
    foundry.applications = { api: { DialogV2: { confirm: async () => { asked++; return true; } } } };
    game.combats = [];
    const before = state(scene);
    arm();
    expect(await askConvert(T(scene, "tok"))).toBeNull();
    ui.notifications.warn = warn;
    game.i18n.format = key => key;
    expect([server.n, asked, state(scene)]).toEqual([0, 0, before]);
    return said[0];
  };
  const aura = (scene, more={}) => put(scene, "Region", { _id: "aura", name: "aura", shapes: square(300, 500), attachment: { token: "tok" }, behaviors: [], ...more });
  it.each([
    ["a region of the GM's", {}, scene => aura(scene), "aura"],
    ["a hidden one", {}, scene => aura(scene, { hidden: true }), "aura"],
    ["one awake, on a token players see", { seen: true }, scene => aura(scene), "aura"],
    ["its own area", { named: true }, scene => scene.regions.get("hall").update({ "attachment.token": "tok" }), "hall"],
    ["its own squares", {}, scene => scene.regions.get("auto-tok").update({ "attachment.token": "tok" }), "auto tok"],
    ["its trigger, to another token", { named: true }, scene => scene.regions.get("slab").update({ "attachment.token": "other" }), "slab"]
  ])("attached to a token: %s", async (_, options, arrange, name) => {
    const scene = await world(options);
    await arrange(scene);
    const text = await reason(scene);
    expect([text.includes("TrapConvert.Attached"), text.includes(`[${name}]`)]).toEqual([true, true]);
  });
  it.each([
    ["trigger, by another trap token", "slab", scene => T(scene, "other").update({ [`flags.${DAS}.trap.triggerRegion`]: R(scene, "slab") }), "other"],
    ["trigger, by one out of play", "slab", scene => T(scene, "other").update({ [`flags.${DAS}.trap`]: { masked: true, triggerRegion: R(scene, "slab") } }), "other"],
    ["area, by one disarmed", "hall", scene => T(scene, "other").update({ [`flags.${DAS}.trap`]: { disarmed: true, effectRegion: R(scene, "hall") } }), "other"],
    ["origin, by another trap token", "statue", scene => T(scene, "other").update({ [`flags.${DAS}.trap.source.uuid`]: `${scene.uuid}.Tile.statue` }), "other"],
    ["area, by a zone trap on it", "hall", scene => scene.regions.get("hall").createEmbeddedDocuments("RegionBehavior", [trap()]), "Pit"],
    ["trigger, by a zone trap switched off in Foundry's window", "slab", scene => scene.regions.get("lever").createEmbeddedDocuments("RegionBehavior", [{ ...trap({ triggerRegion: R(scene, "slab") }), disabled: true }]), "Pit"],
    ["trigger, by a container on it", "slab", scene => scene.regions.get("slab").createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.container", name: "Chest", system: {} }]), "Chest"],
    ["area, by the trap of a container elsewhere", "hall", scene => scene.regions.get("lever").createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.container", name: "Chest", system: { trap: { enabled: true, effectRegion: R(scene, "hall") } } }]), "Chest"],
    ["area, by a pile", "hall", scene => scene.regions.get("hall").setFlag(DAS, "pile", { tile: "x" }), "hall"],
    ["origin, by a lever whose image it is", "statue", scene => scene.regions.get("lever").behaviors.get("mech").update({ "system.tile": `${scene.uuid}.Tile.statue` }), "Lever"],
    ["area, by the squares of another trap token", "auto-other", scene => T(scene, "tok").update({ [`flags.${DAS}.trap.effectRegion`]: R(scene, "auto-other") }), "other"],
    ["own squares, by another trap", "auto-tok", scene => T(scene, "other").update({ [`flags.${DAS}.trap.effectRegion`]: R(scene, "auto-tok") }), "other"]
  ])("shared: its %s", async (_, id, arrange, user) => {
    const scene = await world({ named: true });
    await arrange(scene);
    const text = await reason(scene);
    expect([text.includes("TrapConvert.Shared"), text.includes(`,${user}]`)], text).toEqual([true, true]);
  });
  it("a container whose trap is off, a lever that opens its trigger, its own relays: not in the way", async () => {
    const scene = await world({ named: true });
    await scene.regions.get("lever").createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.container", name: "Chest", system: { trap: { enabled: false, effectRegion: R(scene, "hall") } } }]);
    await scene.regions.get("lever").behaviors.get("mech").update({ "system.actions": [{ type: "region", target: R(scene, "slab") }] });
    await scene.regions.get("slab").createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trapTrigger", name: "relay", system: { trap: T(scene, "tok").uuid } }]);
    expect(await convertToken(T(scene, "tok"))).toBeTruthy();
  });
  it("a region attached to the token while it is being replaced: undone, the region still there", async () => {
    const scene = await world();
    server.watch = async what => { if ( (what === "create RegionBehavior") && !scene.regions.has("aura") ) aura(scene); };
    await expect(convertToken(T(scene, "tok"))).rejects.toThrow();
    server.watch = null;
    await settle();
    expect([working(scene).map(h => h.kind), scene.regions.has("aura"), trapBackups(scene)]).toEqual([["token"], true, []]);
  });
});

describe("a way back whose elements something else uses since", () => {
  const back = async (scene, id) => {
    let asked = 0;
    foundry.applications = { api: { DialogV2: { confirm: async () => { asked++; return true; } } } };
    game.combats = [];
    arm();
    const before = state(scene);
    expect(await askBack(scene, id)).toBe(false);
    expect([asked, server.n, state(scene)]).toEqual([0, 0, before]);
    return cannotRestore(scene, trapBackups(scene)[0]);
  };
  it.each([
    ["its trigger, by another trap", { named: true }, () => "slab"], ["its area, by another trap", { named: true }, () => "hall"],
    ["its own squares, by another trap", {}, () => "auto-tok"]
  ])("%s: refused, « Forget » still works", async (_, options, which) => {
    const scene = await world(options);
    const { id } = await convertToken(scene.tokens.get("tok"));
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.effectRegion`]: `${scene.uuid}.Region.${which()}` });
    expect(await back(scene, id)).toContain("BackShared");
    expect(await askForget(scene, id)).toBe(true);
    expect([working(scene).map(h => h.kind), trapBackups(scene)]).toEqual([["zone"], []]);
  });
  it("the image made for it, by another trap: it would be deleted, refused too", async () => {
    const scene = await world();
    const { id } = await convertToken(scene.tokens.get("tok"));
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.source.uuid`]: scene.tiles.contents[0].uuid });
    expect(await back(scene, id)).toContain("BackShared");
  });
  it("its area attached to a token: refused", async () => {
    const scene = await world({ named: true });
    const { id } = await convertToken(scene.tokens.get("tok"));
    await scene.regions.get("hall").update({ "attachment.token": "other" });
    expect(await back(scene, id)).toContain("TrapConvert.Attached");
  });
  it("cut short, then its squares used by another trap: the zone trap works, those squares stay", async () => {
    const scene = await world({ named: true });
    const behavior = await convertToken(scene.tokens.get("tok"));
    arm(3, "lost");   // its mark, off, its squares made again
    await attempt(scene, () => putTokenBack(scene, behavior.id));
    arm();
    expect([scene.regions.has("auto-tok"), scene.tokens.has("tok")]).toEqual([true, false]);
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.effectRegion`]: `${scene.uuid}.Region.auto-tok` });
    const notes = await notedDuring(async () => { expect(await repairConversions()).toBe(1); });
    expect(notes).toEqual([expect.stringContaining("RepairedZone")]);
    expect([working(scene).map(h => h.uuid), scene.regions.has("auto-tok"), scene.regions.get("auto-tok").getFlag(DAS, "trapToken")]).toEqual([[behavior.uuid], true, undefined]);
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
  it("neither the token nor the zone trap is there: the token is put back; refused while the GM can free it; lost for good, the GM is warned, then told", async () => {
    for ( const spoilt of [null, "freed by the GM", "for good"] ) {
      const scene = await world({ named: true });
      const before = state(scene);
      const { id } = await convertToken(scene.tokens.get("tok"));
      await since(scene, id, { deleted: true });
      arm(2, "lost");
      await attempt(scene, () => putTokenBack(scene, id));
      arm();
      expect([working(scene), !!trapBackups(scene)[0].pending]).toEqual([[], true]);
      if ( spoilt === "for good" ) documents.delete("Actor.npc");
      if ( spoilt === "freed by the GM" ) put(scene, "Region", { _id: "hall", name: "hall", shapes: square(500, 500), attachment: { token: "other" }, behaviors: [] });
      let done, texts;
      const notes = await notedDuring(async () => { ({ done, texts } = await forget(scene, id)); });
      expect([done, texts[0].includes("ForgetNothing")]).toEqual([spoilt !== "freed by the GM", spoilt === "for good"]);
      expect(trapBackups(scene)).toHaveLength(done ? 0 : 1);
      if ( !spoilt ) expect(state(scene)).toEqual(before);
      expect(notes.map(text => text.includes("ForgottenLost"))).toEqual((spoilt === "for good") ? [true] : []);
    }
  });
  it("after a way back cut short: what the zone trap hides on elements given to it since still shows once found", async () => {
    const scene = await world({ given: true });
    const behavior = await convertToken(scene.tokens.get("tok"));
    await since(scene, behavior.id, { given: true });
    const vase = scene.tiles.get("vase"), way = scene.regions.get("plate").behaviors.get("way");
    arm(3, "lost");
    await attempt(scene, () => putTokenBack(scene, behavior.id));
    arm();
    expect((await forget(scene, behavior.id)).done).toBe(true);
    await syncTrapParts(scene);
    expect([working(scene).map(h => h.kind), vase.hidden, way._source.disabled, server.shown]).toEqual([["zone"], true, true, []]);
    await behavior.update({ "system.source.hidden.found": true, "system.hidden": { enabled: true, found: true } });
    await syncTrapParts(scene);
    expect([vase.hidden, !!way._source.disabled]).toEqual([false, false]);
  });
  it("a copy that cannot be read, its zone trap switched off: refused, the GM is to choose", async () => {
    const { scene, id } = await cutAfter("delete Token");
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.version`]: 9 });
    expect((await forget(scene, id)).done).toBe(false);
    await scene.regions.get("auto-tok").behaviors.get(id).update({ disabled: false });
    expect((await forget(scene, id)).done).toBe(true);
  });
  it("lost for good when asked, no longer so at the yes: the token is put back", async () => {
    const scene = await world();
    const { id } = await convertToken(scene.tokens.get("tok"));
    await since(scene, id, { deleted: true });
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.pending`]: "gone" });
    const actor = documents.get("Actor.npc");
    documents.delete("Actor.npc");
    expect((await forget(scene, id, () => documents.set("Actor.npc", actor))).done).toBe(true);
    expect(working(scene).map(h => h.kind)).toEqual(["token"]);
  });
  it("one that cannot be read, no zone trap left: the GM is warned that no trap is left, then it goes", async () => {
    const { scene, id } = await cutAfter("create Tile");
    await scene.update({ [`flags.${DAS}.trapBackups.${id}.version`]: 9 });
    let done, texts;
    const notes = await notedDuring(async () => { ({ done, texts } = await forget(scene, id)); });
    expect([done, texts[0].includes("ForgetNothing"), !!scene.flags[DAS].trapBackups[id], notes.length]).toEqual([true, true, false, 1]);
    expect(working(scene).map(h => h.kind), "its token was still there").toEqual(["token"]);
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

describe("« Restore the trap » on a converted trap deleted since", () => {
  const snapshotOf = trap => ({ converted: [{ token: "tok", ids: [trap.id, null, null] }],
    docs: [{ data: { _id: trap.id } }, { data: { _id: "zone", behaviors: [{ _id: trap.id }, { _id: "gate" }] } }] });
  const left = snapshot => [snapshot.docs.map(d => d.data._id), snapshot.docs.at(-1).data.behaviors.map(b => b._id)];
  it("restored when nothing took its place; not once its token is back, nor once that token was replaced again", async () => {
    const scene = await world({ named: true });
    const first = await convertToken(scene.tokens.get("tok"));
    await first.delete();
    const play = () => { const s = snapshotOf(first); dropPutBack(scene, s); return left(s); };
    expect(play()).toEqual([[first.id, "zone"], [first.id, "gate"]]);
    await putTokenBack(scene, first.id);
    expect(play()).toEqual([["zone"], ["gate"]]);
    await convertToken(scene.tokens.get("tok"));
    expect(play()).toEqual([["zone"], ["gate"]]);
  });
  it("its region, kept by the deletion, deleted since: not announced as restored, both messages stay; the region back, it works", async () => {
    const scene = await world({ named: true });
    const was = { messages: game.messages, scenes: game.scenes, notes: ui.notifications, remove: ChatMessage.implementation.deleteDocuments };
    const gone = [], told = [];
    try {
      const trap = await convertToken(scene.tokens.get("tok")), region = trap.parent, trapId = trap.id;
      game.scenes = { get: id => ((id === scene.id) ? scene : undefined) };
      ui.notifications = { ...was.notes, info: text => { told.push(text); }, warn: text => { told.push(text); } };
      ChatMessage.implementation.deleteDocuments = async ids => { gone.push(...ids); };
      chat.length = 0;
      const id = await deleteTrapPlan(scene, { traps: [{ uuid: trap.uuid, name: "tok" }], remove: [{ uuid: trap.uuid }], disable: [] });
      game.messages = chat.map((m, i) => ({ id: `m${i}`, getFlag: (_scope, key) => m.flags[DAS][key] }));
      expect(game.messages).toHaveLength(2);
      const data = region.toObject();
      await region.delete();
      told.length = 0;
      expect([await restoreTrap(id), gone]).toEqual([false, []]);
      expect(told).toEqual([expect.stringContaining("TrapDelete.RestoreFailed")]);
      put(scene, "Region", data);
      expect(await restoreTrap(id)).toBe(true);
      expect(scene.regions.get(region.id).behaviors.has(trapId)).toBe(true);
      expect(gone).toEqual(["m0", "m1"]);
    } finally {
      Object.assign(game, { messages: was.messages, scenes: was.scenes });
      ui.notifications = was.notes;
      ChatMessage.implementation.deleteDocuments = was.remove;
    }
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
  it.each([[false, "Unchanged"], [true, "ZoneTookOver"]])("the refusal says what was done (cut short: %s)", async (cut, end) => {
    const scene = await world();
    const { id } = await convertToken(scene.tokens.get("tok"));
    if ( cut ) await scene.update({ [`flags.${DAS}.trapBackups.${id}.pending`]: "gone" });
    documents.delete("Actor.npc");
    const format = game.i18n.format;
    game.i18n.format = (key, data) => `${key} [${Object.values(data ?? {})}]`;
    await refused(scene, id);
    game.i18n.format = format;
    expect([told.length, told[0].includes("BackNoActor"), told[0].includes(end)]).toEqual([1, true, true]);
  });
  it("several cut short: one notice, which names each of them", async () => {
    const scene = await world();
    for ( const id of ["tok", "other"] ) {
      const behavior = await convertToken(scene.tokens.get(id));
      await behavior.update({ disabled: true });
      await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: game.user.id });
    }
    const notes = await notedDuring(async () => { expect(await repairConversions()).toBe(2); });
    expect(notes).toEqual([expect.stringMatching(/RepairedMany.*Ended\.Repaired.*Ended\.Repaired/)]);
  });
  it("cut short, and its actor deleted since: the zone trap works, and says so", async () => {
    const scene = await world();
    const behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ disabled: true });
    await scene.update({ [`flags.${DAS}.trapBackups.${behavior.id}.pending`]: game.user.id });
    documents.delete("Actor.npc");
    const notes = await notedDuring(async () => { expect(await repairConversions()).toBe(1); });
    expect(notes).toEqual([expect.stringContaining("RepairedZone")]);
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

describe("a trap token out of play", () => {
  it.each([["by its mark, its regions hidden", true], ["by its mark alone", "mark"]])("%s: nothing but putting that very trap back in play does", async (_, masked) => {
    const scene = await world({ named: true, masked });
    const behavior = await convertToken(scene.tokens.get("tok"));
    const mine = () => { clearTrapGroups(); return trapMasked(allTraps(scene).find(h => h.uuid === behavior.uuid)); };
    // Another trap comes to share its trigger, goes out of play and back: the regions show again, this trap stays out.
    await scene.tokens.get("other").update({ [`flags.${DAS}.trap.triggerRegion`]: `${scene.uuid}.Region.slab` });
    const other = () => { clearTrapGroups(); return allTraps(scene).find(h => h.uuid === `${scene.uuid}.Token.other`); };
    await maskTrapGroup(other(), true);
    await maskTrapGroup(other(), false);
    await scene.regions.get("hall").update({ hidden: false });
    expect([scene.regions.get("slab").hidden, scene.regions.get("hall").hidden, trapMasked(other()), mine()]).toEqual([false, false, false, true]);
    await maskTrapGroup(working(scene)[0], false);
    expect(mine()).toBe(false);
  });
});

describe("a zone trap put in play and found, whose token was neither, its origin in its area", () => {
  it("goes back as it was; put in play, its image stays hidden, and shows once found", async () => {
    const scene = await world({ named: true, masked: true, inside: true });
    const before = state(scene);
    const { id } = await convertToken(scene.tokens.get("tok"));
    await since(scene, id, { played: true });
    const statue = scene.tiles.get("statue");
    expect([statue.hidden, scene.regions.get("hall").hidden]).toEqual([false, false]);
    await putTokenBack(scene, id);
    await settle();
    expect(state(scene)).toEqual(before);
    await maskTrapGroup(working(scene)[0], false);
    expect(statue.hidden).toBe(true);
    await scene.tokens.get("tok").update({ [`flags.${DAS}.trap`]: { hidden: { enabled: true, found: true }, source: { hidden: { enabled: true, found: true } } } });
    await syncTrapParts(scene);
    expect(statue.hidden).toBe(false);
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
    // An origin found on its own (TRP-136): a converted trap whose token was trigger and origin has one detection for both.
    await behavior.update({ "system.source": { uuid: vase.uuid, likeTrigger: false, hidden: { enabled: true, found: true } } });
    await syncTrapParts(scene);
    await putTokenBack(scene, behavior.id);
    expect(vase.hidden).toBe(false);
    behavior = await convertToken(scene.tokens.get("tok"));
    await behavior.update({ "system.source": { uuid: vase.uuid, likeTrigger: false, hidden: { enabled: true, found: false } } });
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
    // What it moved on the scene stays: these regions are the zone trap's now, as that GM took them.
    open(token, { unsaved, created: true, sceneSnapshots: new Map([["r", {}]]), cancel: () => { throw new Error("reverted"); },
      close: async function() { closed += (this.created || this.sceneSnapshots.size) ? 100 : 1; } });
    const said = [], warn = ui.notifications.warn;
    ui.notifications.warn = m => said.push(m);
    for ( const user of [game.user.id, "gm2"] ) closeLostWindow(token, {}, user);
    ui.notifications.warn = warn;
    expect([closed, said.length]).toEqual([1, warned]);
    TrapEditor.open.clear();
  });
  it("open at another GM's on the zone trap: closed the same way when that trap, or its region, goes", async () => {
    registerTrapCopies();
    for ( const gone of ["behavior", "region"] ) {
      const scene = await world({ named: true });
      const trap = await convertToken(scene.tokens.get("tok"));
      let closed = 0;
      open(trap, { sceneSnapshots: new Map([["r", {}]]), cancel: () => { throw new Error("reverted"); }, close: async function() { closed += this.sceneSnapshots.size ? 100 : 1; } });
      Hooks.callAll(...((gone === "behavior") ? ["deleteRegionBehavior", trap] : ["deleteRegion", trap.parent]), {}, "gm2");
      expect(closed).toBe(1);
      TrapEditor.open.clear();
    }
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
