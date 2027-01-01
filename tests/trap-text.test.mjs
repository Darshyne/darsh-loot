/** TRP-209: the explanatory text of a trap actor — a summary the module writes, then the GM's own words, never touched. */
import { describe, expect, it, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { readText, sameText, summaryLines, summaryList, tidyWords } from "../module/scripts/core/trap-creator-text.mjs";
import { setCreatorValue, startCreator } from "../module/scripts/core/trap-creator.mjs";
import { changesOf, fromTrap, rebase } from "../module/scripts/core/trap-creator-source.mjs";
import { MODEL_VALUES } from "../module/scripts/core/simple-trap-model.mjs";

installFakeFoundry();
foundry.utils.escapeHTML = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
game.i18n.format = (key, data) => `${data.label} : ${data.value}`;
const { biographyText, followEditor } = await import("../module/scripts/apps/trap-creator-text.mjs");
const LINE = "<strong>Touche</strong> : 3 cases", LAST = "<strong>Ensuite</strong> : DD 12", OURS = summaryList([LINE]), MADE = summaryLines(OURS), LINES = [{ label: "Name", value: "Pit", step: "look" }, { label: "Hits", value: "a <b> & c", step: "hits" }];

describe("the two parts of a biography", () => {
  it("the GM's words are all that is not the summary, wherever it stands", () => {
    expect(readText(`${OURS}<p>Mine</p>`, MADE)).toEqual({ summary: true, words: "<p>Mine</p>" });
    expect(readText(`<h2>Before</h2>${OURS}<p>After</p>`, MADE).words).toBe("<h2>Before</h2><p>After</p>");
    expect(readText("<ul><li>A list of mine</li></ul>")).toEqual({ summary: false, words: "<ul><li>A list of mine</li></ul>" });
    expect([readText(null), readText("")]).toEqual([{ summary: false, words: "" }, { summary: false, words: "" }]);
  });
  it("our lines go, however the sheet's editor writes them, the list cut in two or never closed", () => {
    expect(readText(`${OURS}<p>Mine</p>${OURS}`, MADE).words).toBe("<p>Mine</p>");
    expect(readText(`<ul class="x dlo-trap-summary">\n<li><p><strong>Touche</strong>&nbsp;: 3 cases</p></li></ul><ul><li>Mine</li></ul>`, MADE).words).toBe("<ul><li>Mine</li></ul>");
    expect(readText(`<ul class="dlo-trap-summary"><li>${LINE}`, MADE)).toEqual({ summary: true, words: "" });
  });
  it("whatever the GM typed inside the list stays, as notes", () => {
    const ours = summaryLines(summaryList([LINE, LAST])), list = (...lines) => `<ul class="dlo-trap-summary">${lines.map(l => `<li>${l}</li>`).join("")}</ul>`;
    const words = (html, rest="") => readText(list(...html) + rest, ours).words;
    expect(words([LINE, LAST, "<p>Mine</p>"], "<p>After</p>")).toBe("<p>Mine</p><p>After</p>");           // Enter at the end of the last line
    expect(words([LINE, `<p>${LAST}</p><p>Mine</p>`])).toBe("<p>Mine</p>");                                // the first paragraph after it, merged into it
    expect(words([LINE, `<p>${LAST} see <em>room 3</em></p>`])).toBe("<p>see <em>room 3</em></p>");        // typed after the last word
    expect(words([`<p>${LINE}</p><p>${LAST}</p><ul><li>Mine</li></ul>`])).toBe("<ul><li>Mine</li></ul>");  // two lines merged, a list under them
    expect(words([LINE.replace("3", "5"), LAST])).toBe(`<p>${LINE.replace("3", "5")}</p>`);                // a line reworded: the GM's
    expect(words([LINE, `${LAST}0`])).toBe(`<p>${LAST}0</p>`);                                            // « DC 12 » made « DC 120 »
    expect(words([LINE, `${LAST}<img src="map.webp">`])).toBe('<p><img src="map.webp"></p>');
    expect(readText(`<ul class="dlo-trap-summary"><li>${LINE}<p>Mine</p><p>And this</p>`, ours).words).toBe("<p>Mine</p><p>And this</p>");
    expect(readText(list(LINE)).words).toBe(`<p>${LINE}</p>`);   // lines nobody knows: kept
  });
  it("a text says the same whatever the editor made of it; not with another line, nor a note in the list", () => {
    const now = `${OURS}<p>Mine</p>`;
    expect(sameText(`<p>Mine</p><ul class="dlo-trap-summary"><li><p>${LINE}</p></li></ul>`, now, MADE)).toBe(true);
    expect([summaryList([LINE, LAST]) + "<p>Mine</p>", OURS, `<ul class="dlo-trap-summary"><li>${LINE}</li><li>x</li></ul><p>Mine</p>`, "<p>Mine</p>"].map(t => sameText(t, now, MADE))).toEqual([false, false, false, false]);
  });
  it("an emptied editor is no text; an image is one", () => {
    expect(["<p></p>", "<p><br></p>\n<p>&nbsp;</p>", "", null, '<p><img src="a.webp"></p>'].map(tidyWords)).toEqual(["", "", "", "", '<p><img src="a.webp"></p>']);
  });
});

describe("the text written", () => {
  it("the summary first, without the name and escaped, then the GM's words as they are; read again, they are the same", () => {
    const html = biographyText({ text: "<p>Mine</p>" }, LINES);
    expect(html).toBe('<ul class="dlo-trap-summary"><li><strong>Hits</strong> : a &lt;b> &amp; c</li></ul><p>Mine</p>');
    expect(readText(html, summaryLines(html))).toEqual({ summary: true, words: "<p>Mine</p>" });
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
  it("typed then taken back: the text as it was, never what stood in between", () => {
    let opened; const editor = { value: "<p>Mine</p>", addEventListener: (name, fn) => { opened = fn; } }, { read } = followEditor({ querySelector: () => editor });
    editor.value = "<p>Mine</p>\n"; opened();
    const seen = ["<p>Mine</p>\n", "<p>Minea</p>", "<p>Mine</p>\n"].map(v => { editor.value = v; return read(); });
    expect(seen).toEqual(["<p>Mine</p>", "<p>Minea</p>", "<p>Mine</p>"]);
    const state = startCreator();
    expect([setCreatorValue(state, "text", "<p></p>") === state, setCreatorValue(setCreatorValue(state, "text", "<p>a</p>"), "text", "<p></p>").text]).toEqual([true, ""]);
  });
  it("notes changed on the sheet and here: those typed here stay, and it is said", () => {
    const source = { uuid: "Actor.a", name: "Pit", img: "", values: { ...MODEL_VALUES }, sheet: [], trap: {}, hasArea: false, text: "<p>Mine</p>" };
    const open = fromTrap(source, { state: startCreator(), edit: true }), typed = setCreatorValue(open, "text", "<p>Here</p>"), there = { ...source, text: "<p>There</p>" };
    const told = [rebase(open, there), rebase(typed, source), rebase(typed, there)];
    expect(told.map(t => [t.state.text, t.notes])).toEqual([["<p>There</p>", false], ["<p>Here</p>", false], ["<p>Here</p>", true]]);
    expect(rebase(told[2].state, there).notes).toBe(false);   // once
  });
});

describe("the lines of the summary", () => {
  it("one for each screen that says something of the trap, in order, never its name; a changed setting changes its line alone", async () => {
    vi.doMock("../module/scripts/adapter/simple-trap.mjs", async original => ({ ...(await original()), simpleLists: () => ({ abilities: { dex: "Dexterity" }, types: { piercing: "Piercing" }, conditions: {} }) }));
    game.i18n.format = (key, data) => `${key.replace("DLO.TrapCreator.", "")} ${Object.values(data).join(" ")}`;
    CONFIG.DND5E = { skills: { prc: { label: "Perception" } } };
    const { biographyOf } = await import("../module/scripts/apps/trap-creator-context.mjs"), state = { ...startCreator({ name: "Secret pit" }), text: "<p>Mine</p>" };
    const before = summaryLines(biographyOf(state)), after = summaryLines(biographyOf({ ...state, spot: { ...state.spot, spotDc: "27" } }));
    expect(before.length).toBe(6);
    expect(biographyOf(state).endsWith("</ul><p>Mine</p>") && !biographyOf(state).includes("Secret")).toBe(true);
    expect(before.map((l, k) => l !== after[k]).filter(Boolean).length).toBe(1);
    expect(after.some(l => l.includes("27"))).toBe(true);
  });
});
