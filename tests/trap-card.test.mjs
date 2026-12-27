/** TRP-171: which messages are a trap's card, and its own names taken out of a text. The page itself: scenario `piege-carte-tchat`. */
import { describe, it, expect } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
installFakeFoundry();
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

it("its own names give way to the public one, the longest first", () => {
  expect(withoutNames("Pit of Spikes strikes; Pit", ["Pit", "Pit of Spikes"], "Trap")).toBe("Trap strikes; Trap");
});
