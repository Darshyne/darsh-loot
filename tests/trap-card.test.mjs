/** TRP-171: which messages are a trap's card, and its own names taken out of a text. The page itself: scenario `piege-carte-tchat`. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
installFakeFoundry();
const { publicOwnName } = await import("../module/scripts/runtime/trap-by-hand.mjs");
const { markTrapCard, trapCardOf, withoutNames } = await import("../module/scripts/adapter/trap-card.mjs");

const message = (flag, origin=null) => ({ getFlag: (scope, key) => ((scope === "darsh-loot") && (key === "trapCard") ? flag : undefined), getOriginatingMessage: () => origin });

describe("the mark", () => {
  it("is added to what the usage message already carries", () => {
    const out = markTrapCard({ data: { flags: { other: { a: 1 } } } }, { actor: { name: "Pit" }, item: { name: "Fall" } }, null);
    expect(out.data.flags).toEqual({ other: { a: 1 }, "darsh-loot": { trapCard: { name: null, own: ["Pit", "Fall"] } } });
  });
  it("is found on the card and on a roll made from it, on nothing else", () => {
    const card = { name: null, own: ["Pit"] };
    expect(trapCardOf(message(card))).toBe(card);
    expect(trapCardOf(message(undefined, message(card)))).toBe(card);
    expect(trapCardOf(message(undefined, message(undefined)))).toBeNull();
    expect(trapCardOf({ getFlag: () => undefined })).toBeNull();
  });
});

it("a spotted trap's name, shown, is left whole even when it holds its actor's or its item's (TRP-177)", () => {
  expect(withoutNames("Old pit", ["pit", "Fall"], "Old pit")).toBe("Old pit");
  expect(withoutNames("Simple trap 2: Fall (a.b)", ["Simple trap 2", "Fall", "a.b"], "Simple trap")).toBe("Simple trap: Simple trap (Simple trap)");
});

describe("the name on the players' card (TRP-177)", () => {
  const handle = (over={}) => ({ kind: "token", name: "Pit", trap: { actor: null }, doc: {}, hidden: { enabled: true, found: false }, source: { doc: null, hidden: {} }, ...over });
  const FOUND = { enabled: true, found: true };
  it("spotted, by the trigger or the origin, disarmed or not: its real name", () => {
    expect(publicOwnName(handle({ hidden: FOUND }))).toBe("Pit");
    expect(publicOwnName(handle({ hidden: FOUND, trap: { disarmed: true } }))).toBe("Pit");
    expect(publicOwnName(handle({ source: { doc: {}, hidden: FOUND } }))).toBe("Pit");
    expect(publicOwnName(handle({ hidden: { enabled: false } }))).toBe("Pit");
  });
  it("never revealed, or out of play: « Trap »", () => {
    expect(publicOwnName(handle())).toBeNull();
    expect(publicOwnName(handle({ hidden: FOUND, trap: { masked: true } }))).toBeNull();
  });
  it("a chest: its own name while its trap is unknown, then the trap's label", () => {
    const chest = hidden => handle({ kind: "container", name: "Old chest", hidden, doc: { system: { trap: { label: "Needle" } } } });
    expect([publicOwnName(chest({ enabled: true, found: false })), publicOwnName(chest(FOUND))]).toEqual(["Old chest", "Needle"]);
  });
});

it("its own names give way to the public one, the longest first", () => {
  expect(withoutNames("Pit of Spikes strikes; Pit", ["Pit", "Pit of Spikes"], "Trap")).toBe("Trap strikes; Trap");
});

it("a short name is not cut out of other words, in a text with spaces or without", () => {
  expect(withoutNames("Fire damage, a pit in the pitch; épit", ["pit", "a"], "Trap")).toBe("Fire damage, Trap Trap in the pitch; épit");
  expect(withoutNames("落石陷阱造成伤害", ["陷阱"], "Trap")).toBe("落石Trap造成伤害");
  expect(withoutNames("落石Pit造成伤害", ["Pit"], "Trap")).toBe("落石Trap造成伤害");
});
