import { describe, expect, it } from "vitest";
import { ACTORS, idOf } from "../tools/essai/kit.mjs";
import { LAYOUTS, STEPS } from "../tools/essai/build.mjs";
import { bundle } from "../tools/essai/bundle.mjs";
import { protocol } from "../tools/essai/protocol.mjs";
import { refusal } from "../tools/essai/entry.mjs";
import { readFileSync } from "node:fs";
import { CORE_WORDS, fill, inSource, part, word } from "../tools/essai/words.mjs";

/** « 3 · 6–8 » → [3, 6, 7, 8] */
const numbers = steps => steps.split("·").flatMap(part => { const [a, b = a] = part.trim().split("–").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });

describe("test scenes for the owner's eye check", () => {
  it("every scene has its steps, and every step its numbered spot", () => {
    expect(LAYOUTS.map(l => l.key)).toEqual(STEPS.map(s => s.key));
    for ( const [i, layout] of LAYOUTS.entries() ) {
      const said = new Set(layout.spots.flatMap(s => numbers(s.steps)));
      expect([...said].sort((a, b) => a - b), layout.key).toEqual(STEPS[i].steps.map((_, n) => n + 1));
    }
  });

  it("everything stands inside its scene, on a known actor, under a key of its own", () => {
    for ( const l of LAYOUTS ) {
      for ( const t of [...l.tokens, ...(l.regions ?? []), ...l.spots] ) expect((t.col >= 0) && (t.row >= 0) && (t.col < l.cols) && (t.row < l.rows), `${l.key} ${t.key ?? t.text}`).toBe(true);
      for ( const t of l.tokens ) expect(ACTORS).toHaveProperty(t.actor);
      for ( const list of [l.tokens, l.regions ?? [], l.walls ?? []] ) expect(new Set(list.map(d => d.key)).size, l.key).toBe(list.length);
      for ( const key of Object.keys(l.initiative ?? {}) ) expect(l.tokens.some(t => t.key === key), key).toBe(true);
    }
  });

  it("a scene with floors: every token, wall and spot on one of them, the stairs on all", () => {
    for ( const l of LAYOUTS.filter(l => l.levels) ) {
      const keys = l.levels.map(f => f.key);
      for ( const t of [...l.tokens, ...l.walls, ...l.spots] ) expect(keys, `${l.key} ${t.key ?? t.text}`).toContain(t.level);
      for ( const r of l.regions ) expect(r.behaviors[0].type === "changeLevel", r.key).toBe(r.level === undefined);
    }
  });

  it("ids: Foundry's shape, always the same, all different", () => {
    const names = LAYOUTS.flatMap(l => [`scene ${l.key}`, ...l.tokens.map(t => `token ${l.key} ${t.key}`)]);
    for ( const n of names ) expect(idOf(n)).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(new Set(names.map(idOf)).size).toBe(names.length);
    expect(idOf("x")).toBe(idOf("x"));
  });

  it("the macro is one text that compiles alone, with nothing left to import", () => {
    const AsyncFunction = (async () => {}).constructor, text = bundle();
    expect(() => new AsyncFunction(text)).not.toThrow();
    expect(text).not.toMatch(/^(import|export) /m);
  });

  it("the texts: French as the owner asked", () => {
    const all = JSON.stringify([STEPS, protocol()]);
    for ( const word of [/(?<!\p{L})(on|tu|ton|ta|tes)(?!\p{L})/iu, /plateau/i, /piège-image/i] ) expect(all).not.toMatch(word);
  });

  it("the sentences of both modules are read by their key, never copied: a reworded one follows by itself", () => {
    const own = [], walk = o => { for ( const v of Object.values(o) ) typeof v === "string" ? own.push(v.replace(/<[^>]+>/g, "")) : walk(v); };
    walk(JSON.parse(readFileSync("module/lang/fr.json", "utf8")).DLO);
    walk(CORE_WORDS ?? {});
    const shapes = own.filter(v => v.replace(/\{\w+\}/g, "").length > 14).map(v => new RegExp(`^${v.split(/\{\w+\}/).map(p => p.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&")).join(".+")}$`));
    const copied = [];
    for ( const file of ["steps-doors", "steps-table", "steps-levels", "protocol-texts", "bench-plays-doors", "bench-plays-table", "bench-plays-after", "bench-plays-levels", "bench-plays-aim", "bench-plays-click"] ) {
      const text = readFileSync(`tools/essai/${file}.mjs`, "utf8").replace(/title: "[^"]+"/g, "");   // a scene's own title
      for ( const [, a, b] of text.matchAll(/« ([^«»{}]+) »|"([^"\n]+)"/g) ) if ( shapes.some(s => s.test(a ?? b)) ) copied.push(`${file}: ${a ?? b}`);
    }
    expect(copied).toEqual([]);
    expect(protocol() + bundle()).not.toMatch(/\{\{(core:)?[A-Z]\w*[.|]/);
  }, 60000);   // every sentence of both modules against every text: about 1.5 s on a quiet PC, more than 5 under load

  it("a sentence by its key: blanks filled, a missing key or blank is an error", () => {
    expect(fill("« {{Hidden.SearchingTraps|name=Léa|object=@TrappedTrap.ThisDoor}} »")).toBe(`« ${word("Hidden.SearchingTraps", { name: "Léa", object: word("TrappedTrap.ThisDoor") })} »`);
    expect(word("Hidden.Interrupted", { name: "Léa" })).toContain(part("Hidden.Interrupted"));
    expect(() => word("Hidden.Interrupted")).toThrow(/name/);
    expect(() => word("No.Such")).toThrow(/No\.Such/);
    expect(inSource('a "b" `c` ${d}')).toBe('a \\"b\\" \\`c\\` \\${d}');
  });

  it("the macro refuses the production world, The Forge, a player and a second GM", () => {
    const keep = { game: globalThis.game, window: globalThis.window, ForgeVTT: globalThis.ForgeVTT };
    const world = (id, more={}) => ({ world: { id }, user: { isGM: true }, users: { activeGM: { isSelf: true } }, modules: new Map([["dnd5e-combat", { active: true }], ["darsh-loot", { active: true }]]), ...more });
    const at = (game, hostname="localhost", ForgeVTT) => { Object.assign(globalThis, { game, window: { location: { hostname } }, ForgeVTT }); return refusal(); };
    try {
      expect(at(world("dnd-6"))).toBeNull();
      expect(at(world("dnd-6"), "localhost", { usingTheForge: false })).toBeNull();   // The Forge's module, on a local world
      expect(at(world("dandd"))).toMatch(/campagne/);
      expect(at(world("dnd-6"), "table.eu.forge-vtt.com")).toMatch(/Forge/);
      expect(at(world("dnd-6"), "localhost", { usingTheForge: true })).toMatch(/Forge/);
      expect(at(world("dnd-6", { user: { isGM: false } }))).toMatch(/MJ/);
      expect(at(world("dnd-6", { users: { activeGM: { isSelf: false } } }))).toMatch(/MJ/);
      expect(at(world("dnd-6", { modules: new Map() }))).toMatch(/actif/);
    } finally { Object.assign(globalThis, keep); }
  });
});
