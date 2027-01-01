/** TRP-209: the explanatory text of a trap actor — a summary the module writes, then the GM's own words, never touched. */
import { describe, expect, it } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { readText, summaryList, tidyWords } from "../module/scripts/core/trap-creator-text.mjs";
import { setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { changesOf, fromTrap } from "../module/scripts/core/trap-creator-source.mjs";
import { MODEL_VALUES } from "../module/scripts/core/simple-trap-model.mjs";

installFakeFoundry();
foundry.utils.escapeHTML = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
game.i18n.format = (key, data) => `${data.label} : ${data.value}`;
const { biographyText } = await import("../module/scripts/apps/trap-creator-text.mjs");
const OURS = summaryList(["<strong>Touche</strong> : 3 cases"]), LINES = [{ label: "Name", value: "Pit", step: "look" }, { label: "Hits", value: "a <b> & c", step: "hits" }];

describe("the two parts of a biography", () => {
  it("the GM's words are all that is not the summary, wherever it stands", () => {
    expect(readText(`${OURS}<p>Mine</p>`)).toEqual({ summary: true, words: "<p>Mine</p>" });
    expect(readText(`<h2>Before</h2>${OURS}<p>After</p>`).words).toBe("<h2>Before</h2><p>After</p>");
    expect(readText("<ul><li>A list of mine</li></ul>")).toEqual({ summary: false, words: "<ul><li>A list of mine</li></ul>" });
    expect([readText(null), readText("")]).toEqual([{ summary: false, words: "" }, { summary: false, words: "" }]);
  });
  it("the summary edited on the sheet: cut in two, with a list in it, or with more classes, it goes whole", () => {
    expect(readText(`${OURS}<p>Mine</p>${OURS}`).words).toBe("<p>Mine</p>");
    expect(readText('<ul class="x dlo-trap-summary"><li><p>a</p><ul><li>b</li></ul></li></ul><ul><li>Mine</li></ul>').words).toBe("<ul><li>Mine</li></ul>");
    expect(readText('<ul class="dlo-trap-summary"><li>never closed').words).toBe("");
  });
  it("an emptied editor is no text; an image is one", () => {
    expect(["<p></p>", "<p><br></p>\n<p>&nbsp;</p>", "", null, '<p><img src="a.webp"></p>'].map(tidyWords)).toEqual(["", "", "", "", '<p><img src="a.webp"></p>']);
  });
});

describe("the text written", () => {
  it("the summary first, without the name and escaped, then the GM's words as they are; read again, they are the same", () => {
    const html = biographyText({ text: "<p>Mine</p>" }, LINES);
    expect(html).toBe('<ul class="dlo-trap-summary"><li><strong>Hits</strong> : a &lt;b> &amp; c</li></ul><p>Mine</p>');
    expect(readText(html)).toEqual({ summary: true, words: "<p>Mine</p>" });
  });
  it("a compendium's trap: nothing is written, nor typed over it", () => {
    expect(biographyText({ text: null }, LINES)).toBe(null);
    const state = { ...startCreator(), text: null };
    expect(setCreatorValue(state, "text", "<p>x</p>")).toBe(state);
  });
  it("a copy has the words of the trap it comes from; changed, they alone are", () => {
    const source = { uuid: "Actor.a", name: "Pit", img: "", values: { ...MODEL_VALUES }, sheet: [], trap: {}, hasArea: false, text: "<p>Mine</p>" };
    const copy = fromTrap(source, { state: startCreator() }), next = setCreatorValue(copy, "text", "<p></p>");
    expect([copy.text, next.text, setCreatorValue(copy, "from", "new").text]).toEqual(["<p>Mine</p>", "", ""]);
    expect(Object.entries(changesOf(next)).filter(([, v]) => v).map(([k]) => k)).toEqual(["text"]);
  });
});
