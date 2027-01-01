/**
 * Translation guard for built keys, the one thing tests/das-i18n.test.mjs (the suite's shared copy) does not check: that copy
 * only asks that a built key's fixed start (`DLO.Tables.${…}`) begins at least one key of en.json. Here every built key
 * prefix the code uses must be one this test can enumerate (DYNAMIC below), and every value of that list must exist in en.json
 * and fr.json. Everything else (same keys, {variables}, no key prefixing another, literal keys, LOCALIZATION_PREFIXES, compendium
 * labels, declared languages) is guarded by das-i18n.test.mjs since 2026-12-08.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ATTITUDES, STOLEN_POLICIES, RESTOCK_MODES } from "../module/scripts/core/shop.mjs";
import { GENERIC_TABLES } from "../module/scripts/core/tables.mjs";
import { discoveryKey } from "../module/scripts/core/hidden.mjs";
import { judgeSearch, ADDED_KINDS } from "../module/scripts/core/search-report.mjs";
import { difficultyOf } from "../module/scripts/core/theft.mjs";
import { TABS } from "../module/scripts/core/settings-tabs.mjs";
import { ACTIVATIONS, MECHANISM_MODES, ACTION_TYPES, ACTION_MODES } from "../module/scripts/core/mechanisms.mjs";
import { DIFFICULTIES, XP_SPLIT } from "../module/scripts/core/xp.mjs";
import { LOOT_MODES, RULE_EFFECTS } from "../module/scripts/core/end-loot.mjs";
import { COLOR_KEYS } from "../module/scripts/core/object-look.mjs";
import { RESTORE_ORDER, TRAP_KINDS, KEEP_REASONS } from "../module/scripts/core/trap-group.mjs";
import { SUMMARY_FIELDS } from "../module/scripts/core/trap-export.mjs";
import { CARRIERS } from "../module/scripts/core/trap-draft.mjs";
import { EFFECT_CHOICES } from "../module/scripts/core/trap-token.mjs";
import { TRAP_STATES } from "../module/scripts/core/trap-token-state.mjs";

const ROOT = join(import.meta.dirname, "..");
const lang = l => JSON.parse(readFileSync(join(ROOT, "module", "lang", `${l}.json`), "utf8"));
const manifest = JSON.parse(readFileSync(join(ROOT, "module", "module.json"), "utf8"));

/** A language file's leaves as dotted keys (a key that already holds a dot, e.g. TYPES, stays as it is). */
function flatten(obj, prefix="", out={}) {
  for ( const [k, v] of Object.entries(obj) ) {
    const key = prefix ? `${prefix}.${k}` : k;
    if ( v && (typeof v === "object") ) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const EN = flatten(lang("en"));
const FR = flatten(lang("fr"));

function files(dir, re) {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p, re) : re.test(p) ? [p] : [];
  });
}
const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const SOURCES = [
  ...files(join(ROOT, "module", "scripts"), /\.mjs$/),
  ...files(join(ROOT, "tools", "macros"), /\.js$/)
].map(p => ({ path: relative(ROOT, p).split(sep).join("/"), code: strip(readFileSync(p, "utf8")) }));

/** The built key prefixes (`loc(\`X.${…}\`)`) this test can enumerate, with their values. */
const DYNAMIC = {
  // Lot 4d: the trap import dialog (apps/trap-import-dialog.mjs).
  "DLO.TrapToken.Hits": [...EFFECT_CHOICES, "zone"],   // what a trap hits without its area (runtime/trap-actor-zones.mjs)
  // TRP-229, TRP-234: the quick zones' bar (runtime/trap-quick-zones.mjs).
  "DLO.TrapToken.Quick.Hits": ["opener", "openerAround", "attack"],
  "DLO.TrapToken.Quick.Blocked": ["container", "door", "shared", "level"],
  "DLO.TrapToken.State": TRAP_STATES.map(s => s.id),
  "DLO.TrapExport.Field": SUMMARY_FIELDS.map(k => k.replace(".", "_")),
  "DLO.TrapExport.Kind": [...CARRIERS],
  "DLO.TrapExport.Error": ["size", "json", "format", "version", "read"],
  // How a trap change cut short ended (runtime/trap-convert-back.mjs `repairConversions`): alone, or in the one notice of several.
  "DLO.TrapConvert": ["Repaired", "RepairedPartly", "RepairedZone", "NotRepaired"],
  "DLO.TrapConvert.Ended": ["Repaired", "RepairedPartly", "RepairedZone", "NotRepaired"],
  "DLO.Tables": GENERIC_TABLES.map(t => t.key),
  "DLO.Merchant.Attitude": Object.keys(ATTITUDES),
  "DLO.Merchant.StolenPolicy": [...STOLEN_POLICIES],
  "DLO.Shop.RestockMode": [...RESTOCK_MODES],
  "DLO.Steal.Difficulty": [...new Set([0, 1, 5, 10, 50, 1000, 100000].map(value => difficultyOf({ value, weight: 0 })))
    .add(difficultyOf({ value: 0, weight: 0, alert: true }))],
  // OBJ-57: the message a search leaves the GMs (runtime/search-rolls.mjs), one line per hidden thing.
  "DLO.Hidden.Report.Outcome": [...new Set(judgeSearch([["prc", []], ["inv", []], ["prc", ["a"]]].map(([skill, tried]) => ({ hidden: { skill, dc: 10 }, tried })), "a", { prc: 10, inv: 9 })
    .map(v => v.outcome))],
  "DLO.Hidden.Report.Added": ADDED_KINDS,
  "DLO.Hidden.Report.Kind": ["TrapDoor", ...new Set(["container", "macro", "mechanism", "scene", "document", "secret", "ethereal", "trap", "trapSource", "?"].map(discoveryKey))],
  "DLO.Hidden.Found": [...new Set(["container", "macro", "mechanism", "scene", "document", "secret", "ethereal", "trap", "?"].map(discoveryKey))],
  // Step 13: a « DAS · Mechanism »'s choices (adapter/zone-behaviors.mjs) and its action rows (apps/mechanism-config.mjs).
  "DLO.MechanismZone": [...ACTIVATIONS.map(k => `Activation.${k}`), ...MECHANISM_MODES.map(k => `Mode.${k}`)],
  "DLO.MechanismZone.Actions.Type": [...ACTION_TYPES],
  "DLO.MechanismZone.Actions.Mode": [...new Set(Object.values(ACTION_MODES).flat())],
  // The Core's action budget refusals (its `api.budget.issues`, Core SPEC §102).
  "DLO.Hidden.Budget": ["notYourTurn", "noAction", "noBonus", "noReaction"],
  // 0.17.2: a container's settings sections (apps/trap-config.mjs `sectionText`); lot 4: its trap is a box and « Trap… » (TrapChest).
  "DLO.TrapSections": [...["Trap", "Contents", "Lock", "Cache"].flatMap(k => [`${k}.Legend`, `${k}.Hint`]), "TrapChest.Hint"],
  // 2026-10-30: the settings window (runtime/settings-window.mjs): one label per tab, three texts per tool.
  "DLO.SettingsWindow.Tab": TABS.map(t => t.id),
  "DLO.SettingsWindow.Tool": TABS.flatMap(t => t.tools ?? []).flatMap(t => ["Name", "Hint", "Button"].map(k => `${t.id}.${k}`)),
  // Lot 2 (2026-11-27): the « Rewards » window — a record's status, the challenge difficulties, the division modes.
  "DLO.Rewards.Status": ["pending", "open", "awarded", "dismissed"],
  "DLO.Rewards.Challenge": [...DIFFICULTIES],
  "DLO.Rewards.SplitMode": [...XP_SPLIT],
  "DLO.Rewards.Off": ["das", "dnd5e"],
  // TRP-154: why a zone trap is not converted (core/trap-to-token.mjs `refusal`), and what becomes of the picture of a zone trap converted into a token (core/trap-to-token.mjs `originFate`).
  "DLO.TrapToToken": ["OldCopy", "Click", "NoTrap", "ActorGone"],
  "DLO.TrapToToken.Picture": ["token", "stays", "none"],
  // Lot 3a: the whole-trap deletion window (apps/trap-delete-dialog.mjs).
  "DLO.TrapDelete.Type": [...RESTORE_ORDER],
  "DLO.TrapDelete.Kind": [...TRAP_KINDS],
  "DLO.TrapDelete.Reason": [...KEEP_REASONS],
  // Lot 3 (2026-11-27): the loot part of the window and the « Loot tables » window.
  "DLO.EndLoot.Status": ["pending", "done", "dismissed", "none"],
  "DLO.EndLoot.Mode": [...LOOT_MODES],
  "DLO.EndLoot.ModeHint": [...LOOT_MODES],
  "DLO.EndLoot.Done": [...LOOT_MODES],
  "DLO.EndLoot.Distribute": [...LOOT_MODES],
  "DLO.EndLoot.Rules.Effect": [...RULE_EFFECTS],
  // Lot 1b: the object colours window (apps/object-colors.mjs), one label per colour key.
  "DLO.ObjectColors.Kind": [...COLOR_KEYS],
  // TRP-22: why a trapped door stays closed (runtime/feedback.mjs `DOOR_REASONS`, plus its fallback).
  "DLO.TrappedTrap.Door": ["StaysClosed", "StillPlaying", "NoGM", "Stuck"],
  "TYPES.RegionBehavior": Object.keys(manifest.documentTypes?.RegionBehavior ?? {}).map(t => `${manifest.id}.${t}`)
};
// Local helper prefixes (`const L = key => … \`DLO.TileZone.${key}\``): their L("X") calls are literal keys, checked by das-i18n.
const HELPERS = new Set(["DLO.TileZone", "DLO.Hidden.Wall"]);

/** The built key prefixes the code uses: `DLO.X.${…}` and loc(`X.${…}`), minus a file's local helper (`const L = key => …`). */
function templates() {
  const found = new Set();
  for ( const { path, code } of SOURCES ) {
    for ( const m of code.matchAll(/`((?:DLO|TYPES)\.[\w.]+)\.\$\{/g) ) found.add(m[1]);
    for ( const m of code.matchAll(/\bloc\(\s*`([\w.]+)\.\$\{/g) ) found.add(`DLO.${m[1]}`);
    const helper = code.match(/const L = key => [^\n]*`(?:DLO\.)?([\w.]+)\.\$\{key\}`/);
    if ( helper ) {
      const prefix = helper[1].startsWith("DLO.") ? helper[1] : `DLO.${helper[1]}`;
      found.delete(prefix);
      expect(HELPERS.has(prefix), `${path}: unknown local helper L (${prefix})`).toBe(true);
    }
  }
  return found;
}

describe("built translation keys", () => {
  it("every built key comes from a known list, and every value of the list exists in en and fr", () => {
    const used = templates();
    expect(used.size, "no built key found: does the scan still work?").toBeGreaterThan(10);
    expect([...used].filter(t => !(t in DYNAMIC)), "built key this test cannot enumerate").toEqual([]);
    for ( const [prefix, values] of Object.entries(DYNAMIC) ) {
      expect(values.length, prefix).toBeGreaterThan(0);
      for ( const v of values ) {
        for ( const [l, flat] of Object.entries({ en: EN, fr: FR }) ) expect(`${prefix}.${v}` in flat, `${prefix}.${v} missing from ${l}.json`).toBe(true);
      }
    }
  });
});
