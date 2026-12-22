/**
 * What the import dialog says of a trap the file only names (TRP-94): the file cannot tell whether that trap was made in this very world.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { installFakeFoundry } from "./fake-foundry.mjs";

installFakeFoundry();
const { missingText } = await import("../module/scripts/apps/trap-import-dialog.mjs");
const lang = l => JSON.parse(readFileSync(new URL(`../module/lang/${l}.json`, import.meta.url), "utf8")).DLO.TrapExport;

describe("a trap the file only names", () => {
  it.each(["en", "fr"])("never said to be missing here nor made in another world (%s)", l => {
    const key = missingText({ name: "Needle", module: "", made: true }).split(".").at(-1);
    expect(lang(l)[key]).toContain("{name}");
    expect(`${lang(l)[key]} ${lang(l).MissingTitle}`).not.toMatch(/another world|autre monde|this world|ce monde/i);
  });
});
