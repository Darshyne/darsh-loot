/**
 * Rolling a corpse's treasure (SPEC §3.1, step 2), once, on the GM side, on the first search.
 * Rules: core/treasure.mjs. Sources: DMG 2024 (generic treasure tables and objects), PHB 2024 (equipment,
 * trinkets) — without the PHB, the dnd5e SRD 2024, which carries the same objects and the same trinket table under the same ids
 * (`dnd5e.equipment24`, `dnd5e.tables24`); an absent module only removes what it provides (the DMG: gems, art objects,
 * hoard magic items, with no equivalent in the SRD).
 */
import { MODULE_ID, log, setting } from "../shared.mjs";
import {
  hasTreasure, individualRow, shapeTreasure, POCKETS, POCKETS_FORMULA, POCKET_TYPES, pickRange, shortName, linkedItemUuid,
  HOARDS, rarityFor, themeFor
} from "../core/treasure.mjs";
import { addCoins } from "../core/loot.mjs";
import { GENERIC_TABLES } from "../core/tables.mjs";
import { matchRule } from "../core/end-loot.mjs";

const DMG = "dnd-dungeon-masters-guide";
const PHB = "dnd-players-handbook";
const SRD_EQUIPMENT = "dnd5e.equipment24";
const SRD_TABLES = "dnd5e.tables24";
const TRINKET_IMG = "icons/commodities/treasure/box-jade-tassel.webp";

/** Generic objects and name tables of the DMG, by value (ids of the `equipment` pack and of the `tables` pack). */
const GEM = {
  10: ["dmgGemstone10GP0", "dmg10GpGemstones"], 50: ["dmgGemstone50GP0", "dmg50GpGemstones"],
  100: ["dmgGemstone100GP", "dmg100GpGemstone"], 500: ["dmgGemstone500GP", "dmg500GpGemstone"],
  1000: ["dmgGemstone1000G", "dmg1000GpGemston"], 5000: ["dmgGemstone5000G", "dmg5000GpGemston"]
};
const ART = {
  25: ["dmgJewelry25GP00", "dmg25GpArtObject"], 250: ["dmgJewelry250GP0", "dmg250GpArtObjec"],
  750: ["dmgJewelry750GP0", "dmg750GpArtObjec"], 2500: ["dmgJewelry2500GP", "dmg2500GpArtObje"],
  7500: ["dmgJewelry7500GP", "dmg7500GpArtObje"]
};

/** DMG magic item tables by theme and rarity (`tables` pack, "Arcana - Common"…). */
const MAGIC_TABLES = {
  arcana: { common: "dmgArcanaCommon0", uncommon: "dmgArcanaUncommo", rare: "dmgArcanaRare000",
    veryRare: "dmgArcanaVeryRar", legendary: "dmgArcanaLegenda" },
  armaments: { common: "dmgArmamentsComm", uncommon: "dmgArmamentsUnco", rare: "dmgArmamentsRare",
    veryRare: "dmgArmamentsVery", legendary: "dmgArmamentsLege" },
  implements: { common: "dmgImplementsCom", uncommon: "dmgImplementsUnc", rare: "dmgImplementsRar",
    veryRare: "dmgImplementsVer", legendary: "dmgImplementsLeg" },
  relics: { common: "dmgRelicsCommon0", uncommon: "dmgRelicsUncommo", rare: "dmgRelicsRare000",
    veryRare: "dmgRelicsVeryRar", legendary: "dmgRelicsLegenda" }
};

const active = id => !!game.modules.get(id)?.active;
/** The PHB's equipment and tables, otherwise those of the dnd5e SRD 2024 (same ids); null if neither is there. */
const equipmentPack = () => active(PHB) ? `${PHB}.equipment` : (game.packs.get(SRD_EQUIPMENT) ? SRD_EQUIPMENT : null);
const phbTablesPack = () => active(PHB) ? `${PHB}.tables` : SRD_TABLES;
const rollTotal = async formula => (await new Roll(formula).evaluate({ allowInteractive: false })).total;
const itemUuid = (pack, id) => `Compendium.${pack}.Item.${id}`;
const tableUuid = (pack, id) => `Compendium.${pack}.RollTable.${id}`;

/**
 * One roll at a time per corpse or chest (lot 0, audit of 2026-11-26, defect 5): a second request that arrives while the first
 * is still drawing gets the same result instead of drawing again — the « rolled » flag used to be written last, after the items.
 */
const rolling = new Map();
function once(key, run) {
  if ( !rolling.has(key) ) rolling.set(key, run().finally(() => rolling.delete(key)));
  return rolling.get(key);
}

/** Has the corpse already been rolled? */
export function isRolled(actor) {
  return !!actor.getFlag(MODULE_ID, "rolled");
}

/**
 * Lot 3: the custom table rule (by CR, creature type and size) that applies to this creature, or null. Rules are a hidden world
 * setting (`lootRules`), edited in the « Loot tables » window.
 */
export function lootRuleFor(actor) {
  const details = actor?.system?.details ?? {};
  let rules = [];
  try { rules = setting("lootRules")?.rules ?? []; } catch { rules = []; }
  return matchRule(rules, { cr: details.cr, type: details.type?.value ?? "", size: actor?.system?.traits?.size ?? "" });
}

/**
 * Can there be something to roll (for the cursor before the first search)?
 * A treasure preference, pockets, or a table specific to the NPC.
 */
export function mayHaveTreasure(actor) {
  if ( isRolled(actor) ) return false;
  const details = actor.system.details ?? {};
  return hasTreasure(details.treasure?.value) || POCKET_TYPES.has(details.type?.value)
    || !!actor.getFlag(MODULE_ID, "table") || !!lootRuleFor(actor);
}

/** Data of a compendium object, ready to create (null if not found). */
async function fromPack(uuid, changes={}) {
  const item = await fromUuid(uuid).catch(() => null);
  if ( !(item instanceof Item) ) return null;
  const data = game.items.fromCompendium(item);
  return foundry.utils.mergeObject(data, changes);
}

/** A table result rolled without a chat message, as text (empty if the table is missing). */
async function drawText(uuid) {
  const table = await fromUuid(uuid).catch(() => null);
  if ( !table ) return "";
  const { results } = await table.roll();
  const result = results[0];
  return result?.description || result?.name || result?.text || "";
}

/** A DMG gem or art object, named after its table (« Hématite »), the detail in the description. */
async function valuable(kind, value, count) {
  const [itemId, tableId] = (kind === "gem" ? GEM : ART)[value];
  const out = [];
  for ( let i = 0; i < count; i++ ) {
    const text = await drawText(tableUuid(`${DMG}.tables`, tableId));
    const data = await fromPack(itemUuid(`${DMG}.equipment`, itemId), { "system.quantity": 1 });
    if ( !data ) continue;
    if ( text ) {
      data.name = shortName(text);
      // Without this flag, asGear() would return the compendium's generic object to the player (physical-item.mjs:372).
      foundry.utils.setProperty(data, "flags.dnd5e.gear.preserve", true);
      data.system.description ??= {};
      data.system.description.value = `<p>${text}</p>${data.system.description.value ?? ""}`;
    }
    out.push(data);
  }
  return out;
}

/**
 * A table result turned into an object: linked document, @UUID link in the text, or « butin » object named after the
 * text. A « rien » entry of the generic tables (`flags.darsh-loot.nothing`) gives nothing.
 */
async function itemFromResult(result) {
  if ( result.flags?.[MODULE_ID]?.nothing ) return null;
  const uuid = (result.type === "document" ? result.documentUuid : null) ?? linkedItemUuid(result.description ?? result.text);
  if ( uuid ) {
    const data = await fromPack(uuid);
    if ( data ) return data;
    // A result that designates a document not found (compendium absent from this world) gives nothing: better than
    // making a « butin » object with the name of the expected spell (seen on 2026-10-01 on the campaign's spell tables).
    if ( result.type === "document" ) {
      console.warn(`${MODULE_ID} | table: document not found, result skipped —`, uuid);
      return null;
    }
  }
  const text = result.description || result.name || result.text;
  if ( !text ) return null;
  return { name: shortName(text), type: "loot", img: result.img || TRINKET_IMG,
    system: { quantity: 1, description: { value: `<p>${text}</p>` } } };
}

/**
 * Rolls a corpse's treasure: individual treasure coins (as gems / art objects according to its theme),
 * a humanoid's pockets, the NPC's own table (`flags.darsh-loot.table`, a table UUID). To be called on the GM side.
 * @returns {Promise<{ items: object[], coins: object }>}  What was added (for journals and tests).
 */
export function rollTreasure(actor, options={}) {
  if ( isRolled(actor) ) return Promise.resolve({ items: [], coins: {}, already: true });
  return once(actor.uuid, () => rollTreasureNow(actor, options));
}

async function rollTreasureNow(actor, { pockets=true, individual=true }={}) {
  const details = actor.system.details ?? {};
  const preferences = details.treasure?.value ?? [];
  const items = [];
  let coins = {};
  // Lot 3: a custom table rule adds its draws to the DMG treasure, or replaces it (coins and pockets).
  const rule = lootRuleFor(actor);
  if ( rule?.effect === "replace" ) { individual = false; pockets = false; }

  if ( individual && hasTreasure(preferences) ) {
    const row = individualRow(details.cr);
    const roll = await new Roll(row.dice).evaluate({ allowInteractive: false });
    const shaped = shapeTreasure(roll.total * row.mult, row.denom, active(DMG) ? preferences : []);
    coins = shaped.coins;
    for ( const g of shaped.gems ) items.push(...await valuable("gem", g.value, g.count));
    for ( const a of shaped.art ) items.push(...await valuable("art", a.value, a.count));
  }

  const equipment = equipmentPack();
  if ( pockets && POCKET_TYPES.has(details.type?.value) && equipment ) {
    const roll = await new Roll(POCKETS_FORMULA).evaluate({ allowInteractive: false });
    const row = pickRange(POCKETS, roll.total);
    for ( const entry of row?.items ?? [] ) {
      const quantity = (typeof entry.quantity === "string")
        ? (await new Roll(entry.quantity).evaluate({ allowInteractive: false })).total : entry.quantity;
      const data = await fromPack(itemUuid(equipment, entry.id), { "system.quantity": quantity });
      if ( data ) items.push(data);
    }
    if ( row?.trinket ) {
      const text = await drawText(tableUuid(phbTablesPack(), "phbStartingTrink"));
      if ( text ) items.push({ name: shortName(text), type: "loot", img: TRINKET_IMG,
        system: { quantity: 1, description: { value: `<p>${text}</p>` } } });
    }
  }

  if ( rule ) items.push(...await drawItems(rule.table, rule.draws));
  const own = actor.getFlag(MODULE_ID, "table");
  if ( own ) items.push(...await drawItems(own, 1));

  // The flag (and the coins) first, the items next: nothing is drawn twice if another request arrives in between. Items that
  // cannot be created take the flag back, so the corpse is not left « rolled » and empty.
  const before = { ...actor.system.currency };
  const update = { [`flags.${MODULE_ID}.rolled`]: true };
  if ( Object.keys(coins).length ) update["system.currency"] = addCoins(before, coins);
  await actor.update(update);
  try {
    if ( items.length ) await actor.createEmbeddedDocuments("Item", items);
  } catch(err) {
    const back = { [`flags.${MODULE_ID}.rolled`]: false };
    if ( Object.keys(coins).length ) back["system.currency"] = before;
    // If the rollback fails too, the corpse keeps its coins without its items: say so instead of hiding it.
    await actor.update(back).catch(e => log.error(`treasure rollback failed on ${actor.uuid}: coins kept, items missing`, e));
    throw err;
  }
  return { items: items.map(i => i.name), coins };
}

/**
 * Creates in the world the generic container tables (core/tables.mjs), in the « Butin — tables » folder, without
 * duplicates (a table already created, recognised by its flag, is left as the GM modified it). To be called on the GM side.
 * @returns {Promise<RollTable[]>}  The tables created this time.
 */
export async function createGenericTables() {
  const equipment = equipmentPack();
  if ( !equipment ) throw new Error("dnd-players-handbook");
  let folder = game.folders.find(f => (f.type === "RollTable") && f.getFlag(MODULE_ID, "tables"));
  folder ??= await Folder.implementation.create({ name: game.i18n.localize("DLO.Tables.Folder"), type: "RollTable",
    color: "#6b5634", flags: { [MODULE_ID]: { tables: true } } });
  const nothing = game.i18n.localize("DLO.Tables.Nothing");
  const created = [];
  for ( const def of GENERIC_TABLES ) {
    if ( game.tables.find(t => t.getFlag(MODULE_ID, "generic") === def.key) ) continue;
    const results = [];
    for ( const [from, to, id] of def.results ) {
      const base = { range: [from, to], weight: to - from + 1 };
      if ( !id ) { results.push({ ...base, type: "text", description: nothing, flags: { [MODULE_ID]: { nothing: true } } }); continue; }
      const uuid = itemUuid(equipment, id);
      const item = await fromUuid(uuid).catch(() => null);
      if ( !item ) continue;
      results.push({ ...base, type: "document", documentUuid: uuid, name: item.name, img: item.img });
    }
    const [table] = await RollTable.implementation.createDocuments([{
      name: game.i18n.localize(`DLO.Tables.${def.key}`), formula: def.formula, img: def.img, replacement: true,
      displayRoll: false, folder: folder.id, results, flags: { [MODULE_ID]: { generic: def.key } }
    }]);
    created.push(table);
  }
  return created;
}

/** The objects rolled from a table (UUID), `draws` times. */
export async function drawItems(uuid, draws) {
  const table = await fromUuid(uuid).catch(() => null);
  const items = [];
  if ( !table ) return items;
  for ( let i = 0; i < draws; i++ ) {
    const { results } = await table.roll();
    for ( const result of results ) {
      const data = await itemFromResult(result);
      if ( data ) items.push(data);
    }
  }
  return items;
}

/**
 * A DMG magic item for a hoard: theme (the container's, or 1d4), rarity by tier (d100),
 * then the table « <thème> - <rareté> ». null if the table gives no object (text only).
 */
async function magicItem(band, theme) {
  const chosen = themeFor(theme, await rollTotal("1d4"));
  const rarity = rarityFor(band, await rollTotal("1d100"));
  const tableId = MAGIC_TABLES[chosen][rarity];
  const table = await fromUuid(tableUuid(`${DMG}.tables`, tableId)).catch(() => null);
  if ( !table ) return null;
  const { results } = await table.roll();
  return results[0] ? itemFromResult(results[0]) : null;
}

/**
 * Rolls a container's contents (SPEC §3.2), once, on the GM side: its table (`draws` draws), then its hoard
 * treasure (DMG 2024 "Random Treasure Hoard": coins by CR tier, shaped according to the theme, and
 * magic items by theme and rarity). The objects go into the chest's actor; the behaviour is marked `rolled`.
 * @param {RegionBehavior} behavior
 * @param {Actor} actor  The chest's Group actor.
 */
export function rollContainer(behavior, actor) {
  if ( behavior.system.rolled ) return Promise.resolve({ items: [], coins: {}, already: true });
  return once(behavior.uuid, () => rollContainerNow(behavior, actor));
}

async function rollContainerNow(behavior, actor) {
  const { table, draws, hoard, theme } = behavior.system;
  const items = [];
  let coins = {};
  if ( table && (draws > 0) ) items.push(...await drawItems(table, draws));

  if ( (hoard !== "") && HOARDS[hoard] ) {
    const band = Number(hoard);
    const row = HOARDS[band];
    const amount = (await rollTotal(row.dice)) * row.mult;
    const dmg = active(DMG);
    const shaped = shapeTreasure(amount, "gp", dmg ? [theme] : []);
    coins = shaped.coins;
    for ( const g of shaped.gems ) items.push(...await valuable("gem", g.value, g.count));
    for ( const a of shaped.art ) items.push(...await valuable("art", a.value, a.count));
    if ( dmg ) {
      const count = Math.max(0, await rollTotal(row.magic));
      for ( let i = 0; i < count; i++ ) {
        const data = await magicItem(band, theme);
        if ( data ) items.push(data);
      }
    }
  }

  // Marked first (see `rollTreasure`); a chest whose items cannot be created is not left « rolled » and empty.
  await behavior.update({ "system.rolled": true });
  try {
    if ( items.length ) await actor.createEmbeddedDocuments("Item", items);
  } catch(err) {
    // If the rollback fails too, the chest stays « rolled » and empty: say so instead of hiding it.
    await behavior.update({ "system.rolled": false })
      .catch(e => log.error(`treasure rollback failed on ${behavior.uuid}: left rolled without its items`, e));
    throw err;
  }
  if ( Object.keys(coins).length ) await actor.update({ "system.currency": addCoins(actor.system.currency, coins) });
  return { items: items.map(i => i.name), coins };
}
