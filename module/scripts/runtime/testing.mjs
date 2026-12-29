/**
 * Test functions exposed under `api.mcp`: the MCP connector calls them on the GM side (`call-module-api`, the connector's « Outils
 * de test » lock — never in the production world). Nothing here is used for play.
 */
import { MODULE_ID } from "../shared.mjs";
import { merchantSource } from "../adapter/sources.mjs";
import { merchantOf, isMerchant, stockView, waresView, quote, restock, memorizeStock, convertItemPiles, convertAllItemPiles, formatPrice } from "../adapter/shop.mjs";
import { openSource } from "./open.mjs";
import { configureMerchant } from "./shop.mjs";
import { ShopWindow } from "../apps/shop-window.mjs";
import { MerchantConfig } from "../apps/merchant-config.mjs";
import { tileToZone } from "./tile-zone.mjs";
import { runZone } from "./zones.mjs";
import { tileShape } from "../adapter/tile-outline.mjs";
import { requestSearch, passiveCheck } from "./hidden.mjs";
import { highlightState } from "./highlight.mjs";
import { LOOT_STATUS } from "./loot-mark.mjs";
import { tileLooked, lookOf, worldOutlines } from "./object-look.mjs";
import { fireTrap, requestDisarm, applyTrapChecks, springTrap } from "./traps.mjs";
import { trapHandle, concealedTraps } from "../adapter/trapped.mjs";
import { setHazard } from "./hazards.mjs";
import { TRAP_ZONE } from "../adapter/trap-behavior.mjs";
import { engineAvoids, TOKEN_MENU_HOOK } from "../adapter/engine.mjs";
import { concealedThings, passiveScore } from "../adapter/hidden.mjs";
import { requestGroundDrop } from "./drop.mjs";
import { selftest } from "./selftest.mjs";
import { npcSteal, visitVictim } from "./theft.mjs";
import { victimView, pocketView } from "../adapter/theft.mjs";

function tokenOf(tokenId) {
  if ( !game.user.isGM ) throw new Error("GM only");
  const token = canvas.scene?.tokens.get(tokenId);
  if ( !token ) throw new Error(`token ${tokenId} is not on the viewed scene`);
  return token;
}

/** What is loaded: version, registered queries, settings. */
function status() {
  return {
    version: game.modules.get(MODULE_ID)?.version,
    queries: Object.keys(CONFIG.queries).filter(k => k.startsWith(`${MODULE_ID}.`)).sort(),
    container: !!CONFIG.RegionBehavior.dataModels[`${MODULE_ID}.container`],
    zones: ["macro", "scene", "document"].filter(t => !!CONFIG.RegionBehavior.dataModels[`${MODULE_ID}.${t}`]),
    world: game.world.id,
    scene: canvas.scene?.name ?? null,
    activeGM: game.users.activeGM?.name ?? null
  };
}

/** A merchant's state: their configuration, stall (seen by the GM), till; with `looterId`, what a character sees of it. */
function shopState({ tokenId, looterId=null }) {
  const token = tokenOf(tokenId);
  const looter = looterId ? tokenOf(looterId) : null;
  const tell = e => ({ id: e.id, name: e.name, quantity: e.quantity, unit: e.unit, price: formatPrice(e.unit),
    hidden: e.hidden, notForSale: e.notForSale, base: e.base, rolled: e.rolled, bought: e.bought, verdict: e.verdict ?? null });
  return {
    merchant: isMerchant(token.actor) ? merchantOf(token.actor) : null,
    purse: token.actor.system.currency,
    stock: stockView(token.actor, looter?.actor ?? null, { gm: !looter }).map(tell),
    wares: looter ? waresView(looter.actor, token.actor, token).map(tell) : []
  };
}

/** The quote of a cart, as the GM would compute it. */
function shopQuote({ tokenId, looterId, buy=[], sell=[] }) {
  const token = tokenOf(tokenId);
  const q = quote(token.actor, token, tokenOf(looterId).actor, { buy, sell });
  return { buyTotal: q.buyTotal, sellTotal: q.sellTotal, net: q.net, ok: q.ok, reason: q.reason ?? null, changed: q.changed,
    buy: q.buy.map(l => ({ id: l.id, quantity: l.quantity, price: l.price })), sell: q.sell.map(l => ({ id: l.id, quantity: l.quantity, price: l.price })) };
}

const shopRestock = ({ tokenId }) => restock(tokenOf(tokenId).actor);
const shopMemorize = ({ tokenId }) => memorizeStock(tokenOf(tokenId).actor);
const shopConvert = async ({ tokenId }) => !!(await convertItemPiles(tokenOf(tokenId).actor));

/** Takes over all the world's Item Piles merchants; report per merchant, and their token on the viewed scene. */
async function shopConvertAll({ force=false }={}) {
  const report = await convertAllItemPiles({ force });
  return report.map(r => ({ ...r, till: formatPrice(r.till), token: canvas.scene?.tokens.find(t => t.actorId === r.id)?.id ?? null }));
}

/** The world's merchants (ours), with their token on the viewed scene if they are there. */
function shopList() {
  return game.actors.filter(a => isMerchant(a)).map(a => ({ id: a.id, name: a.name, goods: stockView(a).length,
    token: canvas.scene?.tokens.find(t => t.actorId === a.id)?.id ?? null, itemPiles: !!a.flags?.["item-piles"]?.data?.enabled }));
}

/** Opens on the GM side the shop (stall alone, or in the name of `looterId`) or the merchant's settings. */
async function shopOpen({ tokenId, looterId=null, config=false }) {
  const token = tokenOf(tokenId);
  if ( config ) await configureMerchant(token.actor);
  else await openSource(merchantSource(token), looterId ? tokenOf(looterId) : null);
  return { shops: ShopWindow.open.size, configs: MerchantConfig.open.size };
}

/** Closes the shop and settings windows open on the GM side. */
async function shopClose() {
  const apps = [...ShopWindow.open.values(), ...MerchantConfig.open.values()];
  for ( const app of apps ) await app.close();
  return { closed: apps.length };
}

/* ---- zones « DAS · … » (SPEC §3.12) ---- */

function regionOf(regionId) {
  if ( !game.user.isGM ) throw new Error("GM only");
  const region = canvas.scene?.regions.get(regionId);
  if ( !region ) throw new Error(`region ${regionId} is not on the viewed scene`);
  return region;
}

/** The shape a tile's area would have: traced outline or rectangle, number of points, bounding box. */
function zoneShape({ tileId }) {
  const tile = canvas.scene?.tiles.get(tileId);
  if ( !tile ) throw new Error(`tile ${tileId} is not on the viewed scene`);
  const { points, traced } = tileShape(tile);
  const xs = points.filter((_, i) => !(i % 2)), ys = points.filter((_, i) => i % 2);
  return { traced, points: points.length / 2, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    tile: { x: tile.x, y: tile.y, width: tile.width, height: tile.height, anchor: [tile.texture.anchorX, tile.texture.anchorY] } };
}

/** Creates a tile's area like the HUD button, marked as a test (`flags.darsh-loot.test`). */
async function zoneFromTile({ tileId, kind="container", name="", system={} }) {
  const tile = canvas.scene?.tiles.get(tileId);
  if ( !tile ) throw new Error(`tile ${tileId} is not on the viewed scene`);
  const region = await tileToZone(tile, { kind, name, system, openSheet: false });
  await region.setFlag(MODULE_ID, "test", true);
  return zoneState({ regionId: region.id });
}

/** A region and its behaviours, as recorded. */
function zoneState({ regionId }) {
  const region = regionOf(regionId);
  return {
    id: region.id, name: region.name, visibility: region.visibility, hidden: region.hidden,
    points: (region.shapes[0]?.points?.length ?? 0) / 2,
    behaviors: region.behaviors.map(b => ({ id: b.id, type: b.type, name: b.name, disabled: b.disabled,
      displayName: b.system.displayName ?? null, system: b.system.toObject() }))
  };
}

/** Use an area as by a click from the GM (for a token, or nobody); returns the viewed scene and the windows open afterwards. */
async function zoneUse({ regionId, tokenId=null }) {
  const region = regionOf(regionId);
  const behavior = region.behaviors.contents[0];
  await runZone(behavior, tokenId ? tokenOf(tokenId) : null);
  await new Promise(resolve => setTimeout(resolve, 300));
  return { viewed: canvas.scene?.name ?? null,
    windows: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.title) };
}

/** What is hidden on the viewed scene, and, for a token, whether it reaches it (distance) and its passive value. */
function hiddenState({ tokenId=null }={}) {
  const token = tokenId ? tokenOf(tokenId) : null;
  return [...concealedThings(canvas.scene), ...concealedTraps(canvas.scene)].map(t => ({ kind: t.kind, key: t.key, hidden: t.hidden, tried: t.tried,
    distance: token ? t.distance(token) : null, passive: token ? passiveScore(token.actor, t.hidden.skill) : null }));
}

/** « Fouiller les environs » for this token, like the button (the GM plays the player). */
const hiddenSearch = ({ tokenId }) => requestSearch(tokenOf(tokenId));

/** Replay this token's passive Perception, as if it had just moved. */
const hiddenPassive = async ({ tokenId }) => { await passiveCheck(tokenOf(tokenId), { x: true }); return hiddenState({ tokenId }); };

/** Checks or unchecks « trouvée » on the first DAS area of a region (hide again: `found: false`). */
async function hiddenSet({ regionId, found }) {
  const behavior = regionOf(regionId).behaviors.find(b => b.type.startsWith(`${MODULE_ID}.`));
  await behavior.update({ "system.hidden.found": !!found });
  await new Promise(resolve => setTimeout(resolve, 500));
  const region = regionOf(regionId);
  return { found: behavior.system.hidden.found, concealed: region.getFlag(MODULE_ID, "concealed") ?? null,
    tiles: region.parent.tiles.filter(t => region.polygonTree.testPoint({ x: t.x, y: t.y })).map(t => ({ id: t.id, hidden: t.hidden })),
    tried: behavior.getFlag(MODULE_ID, "tried") ?? null };
}

/** A region's trap: its settings, and the avoidance set for the engine. */
function trapState({ regionId }) {
  const region = regionOf(regionId);
  const trap = region.behaviors.find(b => b.type === TRAP_ZONE);
  return { system: trap?.system.toObject() ?? null, avoid: engineAvoids(region) };
}

/** Set a region's trap (`changes`: fields of `system`, e.g. { armed: true }). */
const trapSet = async ({ regionId, changes }) => {
  await regionOf(regionId).behaviors.find(b => b.type === TRAP_ZONE).update({ system: changes });
  await new Promise(resolve => setTimeout(resolve, 400));
  return trapState({ regionId });
};

/** Reread the DCs of a region's trap from its actor (erases the « déjà lu » mark). */
const trapRecheck = async ({ regionId }) => {
  const trap = regionOf(regionId).behaviors.find(b => b.type === TRAP_ZONE);
  await trap.unsetFlag(MODULE_ID, "checksFrom");
  await applyTrapChecks(trap);
  return trapState({ regionId });
};

/** Set off a region's trap (GM). */
const trapFire = async ({ regionId }) => { await fireTrap(regionOf(regionId).behaviors.find(b => b.type === TRAP_ZONE)); return trapState({ regionId }); };

/** Disarm a region's trap in a token's name (the GM plays the player, real roll). */
const trapDisarm = async ({ regionId, tokenId }) => requestDisarm(regionOf(regionId).behaviors.find(b => b.type === TRAP_ZONE), tokenOf(tokenId));

/**
 * The GM puts a world or compendium object on the ground, on the viewed scene (the « glisser sur la carte » gesture), without flight. The pile
 * is marked `test` (removed by `removeTestZones`). Returns what its chest contains, with each object's container.
 */
async function groundDrop({ itemUuid, x, y }) {
  if ( !game.user.isGM ) throw new Error("GM only");
  const { region: uuid } = await requestGroundDrop(itemUuid, { x, y });
  const region = fromUuidSync(uuid);
  await region.setFlag(MODULE_ID, "test", true);
  const store = fromUuidSync(region.behaviors.contents[0].system.actor);
  const tile = region.parent.tiles.get(region.getFlag(MODULE_ID, "pile")?.tile ?? region.getFlag(MODULE_ID, "tile"));
  return { region: region.id, name: region.name, tile: tile ? { id: tile.id, img: tile.texture.src } : null,
    currency: store.system.currency, items: store.items.map(i => ({ name: i.name, type: i.type,
      container: store.items.get(i.system.container)?.name ?? null })) };
}

/**
 * Removes the test regions on all scenes (their tile goes with them, area ↔ tile link) and the chests created for them:
 * play no longer deletes a chest with its region (0.15.6), cleaning up after a test does, for those chests only.
 */
async function removeTestZones() {
  let regions = 0;
  const stores = [];
  for ( const scene of game.scenes ) {
    const test = scene.regions.filter(r => r.getFlag(MODULE_ID, "test") === true);
    for ( const b of test.flatMap(r => r.behaviors.contents) ) {
      const actor = b.system?.actor ? fromUuidSync(b.system.actor, { strict: false }) : null;
      if ( actor?.getFlag(MODULE_ID, "containerOf") === b.uuid ) stores.push(actor.id);
    }
    if ( test.length ) { await scene.deleteEmbeddedDocuments("Region", test.map(r => r.id), { dloTrapDelete: true }); regions += test.length; }
  }
  if ( stores.length ) await Actor.implementation.deleteDocuments(stores);
  return { regions, stores: stores.length };
}

/**
 * Removes what a test created: the world actors and tables marked `flags.darsh-loot.test` and their tokens, on all
 * scenes. Nothing else is touched.
 */
async function removeTestActors() {
  const actors = game.actors.filter(a => a.getFlag(MODULE_ID, "test") === true);
  let tokens = 0;
  for ( const scene of game.scenes ) {
    const ids = scene.tokens.filter(t => actors.some(a => a.id === t.actorId)).map(t => t.id);
    if ( ids.length ) { await scene.deleteEmbeddedDocuments("Token", ids, { dloTrapDelete: true }); tokens += ids.length; }
  }
  const names = actors.map(a => a.name);
  if ( actors.length ) await Actor.implementation.deleteDocuments(actors.map(a => a.id));
  // The test tables, marked likewise.
  const tables = game.tables.filter(t => t.getFlag(MODULE_ID, "test") === true);
  const tableNames = tables.map(t => t.name);
  if ( tables.length ) await RollTable.implementation.deleteDocuments(tables.map(t => t.id));
  return { actors: names, tokens, tables: tableNames };
}

/* ---- trapped chests and doors (0.16.0) ---- */

/** A trapped document of the viewed scene: a wall (`wallId`) or the first container of a region (`regionId`). */
function trappedDoc({ wallId=null, regionId=null }) {
  if ( wallId ) {
    const wall = canvas.scene?.walls.get(wallId);
    if ( !wall ) throw new Error(`wall ${wallId} is not on the viewed scene`);
    return wall;
  }
  return regionOf(regionId).behaviors.find(b => b.type === `${MODULE_ID}.container`);
}

/** The trap of a chest or a door, as the handle reads it (null: not trapped), and the door's state. */
function trappedState(ref) {
  const doc = trappedDoc(ref);
  const h = trapHandle(doc);
  return { trap: h?.trap ?? null, hidden: h?.hidden ?? null, kind: h?.kind ?? null, ds: doc.ds ?? null,
    tried: doc.getFlag(MODULE_ID, "trapTried") ?? null, checksFrom: doc.getFlag(MODULE_ID, "trapChecksFrom") ?? null };
}

/** Set the trap of a chest (`system.trap`) or a door (`flags.darsh-loot.trap`): `changes` like `{ enabled: true, actor }`. */
async function trappedSet({ changes, ...ref }) {
  const doc = trappedDoc(ref);
  if ( doc.documentName === "Wall" ) await doc.update({ [`flags.${MODULE_ID}.trap`]: changes });
  else await doc.update({ system: { trap: changes } });
  await new Promise(resolve => setTimeout(resolve, 400));
  return trappedState(ref);
}

/** This token opens the chest or the door (`moment` open), or fails its lock (`pick`): the trap goes off if it must (on the GM side). */
async function trappedSpring({ tokenId, moment="open", ...ref }) {
  const fired = await springTrap(trappedDoc(ref), tokenOf(tokenId), moment);
  return { fired, ...trappedState(ref) };
}

/** Disarm the trap of a chest or a door in a token's name (real roll, without confirmation). */
const trappedDisarm = ({ tokenId, ...ref }) => requestDisarm(trappedDoc(ref), tokenOf(tokenId), { confirm: false });

/** Open (or close) a door like the core's click, as GM: `ds` 1 = open, 0 = closed, 2 = locked. */
async function doorSet({ wallId, ds }) {
  const wall = trappedDoc({ wallId });
  await wall.update({ ds });
  await new Promise(resolve => setTimeout(resolve, 800));
  return trappedState({ wallId });
}


/* ---- 0.21.0 (issue #5): pickpocketing ---- */

/** The entries darsh-loot adds to `targetId`'s menu for token `tokenId` (without the engine: the hook alone), seen by this client. */
function theftMenu({ tokenId, targetId }) {
  const entries = [];
  Hooks.callAll(TOKEN_MENU_HOOK, entries, { token: tokenOf(tokenId), target: tokenOf(targetId), aggressive: false });
  return entries.map(e => e.label);
}

/** A token's pockets: a character's with the DCs (theft by an NPC), an NPC's as the thief sees them. */
function theftState({ victimId, thiefId }) {
  const victim = tokenOf(victimId);
  const thief = tokenOf(thiefId);
  const view = (victim.actor.type === "character") ? victimView(victim.actor, thief.actor.id) : pocketView(victim.actor, thief.actor.id);
  const tell = e => ({ id: e.id, name: e.name ?? "coins", possible: e.possible, tried: e.tried, equipped: !!e.equipped, dc: e.dc ?? null,
    difficulty: e.difficulty ?? null });
  return { entries: view.entries.map(tell), purse: view.purse ? tell(view.purse) : null, perception: view.perception ?? null,
    currency: victim.actor.system.currency };
}

/** An NPC theft from a character, with a forced total (`total`) or a real hidden roll. */
/** Open the GM's « Voler à … » window (the NPC approaches if too far); returns its title and its entries. */
async function theftOpen({ thiefId, victimId }) {
  const app = await visitVictim(tokenOf(victimId), tokenOf(thiefId));
  await new Promise(resolve => setTimeout(resolve, 300));
  const el = app?.element;
  return { id: app?.id ?? null, title: app?.title ?? null,
    slots: [...(el?.querySelectorAll(".dlo-slot") ?? [])].map(s => `${s.dataset.itemId} ${s.dataset.tooltip}`),
    random: !!el?.querySelector('button[data-item-id="random"]:not([disabled])') };
}

const theftNpc = ({ thiefId, victimId, itemId="random", total=null, allowCombat=false }) =>
  npcSteal({ thief: tokenOf(thiefId), victim: tokenOf(victimId), itemId, total, allowCombat });

/** 2026-11-27: the two loot cues — tokens of the scene wearing the « Loot » status, and which pile tiles show a framed icon. */
function visualsState() {
  const piles = (canvas.scene?.tiles ?? []).filter(t => t.getFlag(MODULE_ID, "pileTile"));
  const marked = (canvas.scene?.tokens ?? []).filter(t => t.actor?.statuses.has(LOOT_STATUS)).map(t => t.uuid);
  return { marked, piles: piles.map(t => ({ id: t.id, framed: tileLooked(t) })) };
}

/** Lot 1b: each object tile of the scene, its look for this client, and whether it shows a texture of its own. */
function objectLooks() {
  const tiles = (canvas.scene?.tiles ?? []).map(t => ({ id: t.id, look: lookOf(t), looked: tileLooked(t) })).filter(t => t.look);
  return { world: worldOutlines(), tiles };
}

/** TRP-138: the inner trap ↔ hazard conversion, for the bench only (a zone converted by an older version, its kept settings). */
const hazardSet = async ({ uuid, hazard=true, disarmable=false }) => {
  const behavior = await setHazard(fromUuidSync(uuid, { strict: false }), { hazard, disarmable });
  return behavior ? { variant: behavior.system.variant, disarmable: behavior.system.disarmable } : null;
};

export const testApi = Object.freeze({ visualsState, objectLooks, theftMenu, theftState, theftNpc, theftOpen, trappedState, trappedSet, trappedSpring, trappedDisarm, doorSet, status, shopState, shopQuote, shopRestock, shopMemorize, shopConvert, shopOpen, shopClose, shopConvertAll, shopList, removeTestActors,
  zoneShape, zoneFromTile, zoneState, zoneUse, removeTestZones, hiddenState, hiddenSearch, hiddenPassive, hiddenSet, highlightState,
  trapState, trapFire, trapDisarm, trapSet, trapRecheck, hazardSet, groundDrop, selftest });
