/**
 * Pile on the ground (SPEC §3.8): a half-square **tile** with the object's icon (what everyone sees) and a
 * « Conteneur » **region** with the same footprint (§3.2: search, cursor, Group chest). Both are recognised by
 * `flags.darsh-loot.pile`. Rules: core/drop.mjs.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { stackTarget, canLeaveOwner, addCoins, clampCoins, COINS } from "../core/loot.mjs";
import { PILE_FRACTION, pileSpot, pileLevelFix, choosePile } from "../core/drop.mjs";
import { levelBase } from "./sight.mjs";
import { inTurn, operation } from "./ledger.mjs";
import { sameItem } from "../core/same-weapon.mjs";
import { snapshotWithContents, clearAttunement, weaponLine } from "./dnd5e.mjs";

/** Icon of a pile of several different objects. */
export const MIXED_PILE_IMG = "icons/containers/bags/sack-cloth-stitched-brown.webp";

/** Lot 1: the icon of a pile that holds coins only. */
export const COIN_PILE_IMG = "icons/commodities/currency/coins-plain-stack-gold.webp";

/** The icon of a pile, from what its store holds: the item when it is alone, coins when there is nothing else, a sack otherwise. */
export function pileImage(store) {
  const coins = Object.values(store?.system.currency ?? {}).some(v => v > 0);
  if ( !store?.items.size ) return coins ? COIN_PILE_IMG : MIXED_PILE_IMG;
  return ((store.items.size === 1) && !coins) ? store.items.contents[0].img : MIXED_PILE_IMG;
}

/** The region of a pile. */
export const isPileRegion = region => !!region?.getFlag(MODULE_ID, "pile");

/**
 * The pile (region) under this point of the scene, on this level, if there is one. OBJ-48: a disabled (out of play) pile is not
 * there for a drop, except the GM's own (`gmOwnDrop`); a visible pile comes first (core/drop.mjs `choosePile`).
 */
export function pileAt(scene, point, level, { gmOwnDrop=false }={}) {
  const piles = scene.regions.filter(r => isPileRegion(r) && (!level || r.includedInLevel(level)) && r.polygonTree.testPoint(point));
  const id = choosePile(piles.map(r => ({ id: r.id, masked: !!r.hidden })), { gmOwnDrop });
  return id ? scene.regions.get(id) : null;
}

/** The tile of a pile. */
export function pileTile(region) {
  const id = region.getFlag(MODULE_ID, "pile")?.tile;
  return id ? region.parent.tiles.get(id) : null;
}

/** The centre of a pile: that of its region (the tile is anchored there by its centre). */
export function pileCenter(region) {
  const b = region.bounds;
  return { x: b.x + (b.width / 2), y: b.y + (b.height / 2) };
}

/**
 * On the GM side, on load: piles placed by an earlier version (offset tile before 0.7.1, pile centred on
 * its square in 0.7.1–0.7.2) are put back in place, the **top-left quarter** of the square they are in (0.7.3): region and
 * tile. And a pile left transparent (missed reveal) is revealed. Since 2026-11-25, on a V14 upper floor: the region takes its
 * tile's levels and a tile under the floor of its level is raised onto it (`pileLevelFix`).
 */
export async function realignPiles() {
  for ( const scene of game.scenes ) {
    const size = scene.grid.size;
    const half = (size * PILE_FRACTION) / 2;
    const tiles = [];
    const regions = [];
    const unseen = [];
    const levelSync = [];
    const floors = [];
    for ( const region of scene.regions ) {
      if ( !isPileRegion(region) ) continue;
      // Lot 3: an encounter chest takes a whole square where it was put: not moved to the quarter of a pile.
      const chest = !!region.getFlag(MODULE_ID, "pile")?.encounter;
      const spot = pileSpot(scene.grid.getTopLeftPoint(pileCenter(region)), size);
      const x = Math.round(spot.x);
      const y = Math.round(spot.y);
      const shape = region.shapes[0];
      if ( !chest && shape && ((shape.x !== x - half) || (shape.y !== y - half)) ) {
        regions.push({ _id: region.id, shapes: [{ ...shape.toObject?.() ?? shape, x: x - half, y: y - half }] });
      }
      const tile = pileTile(region);
      if ( !chest && tile && ((tile.x !== x) || (tile.y !== y) || (tile.texture.anchorX !== 0.5) || (tile.texture.anchorY !== 0.5)) ) {
        tiles.push({ _id: tile.id, x, y, "texture.anchorX": 0.5, "texture.anchorY": 0.5 });
      }
      // A pile is born transparent and is only revealed at the end of the flight, by the GM: if the GM reloaded or disconnected
      // in the meantime, the pile stayed invisible to everyone.
      if ( tile?.alpha === 0 ) unseen.push({ _id: tile.id, alpha: 1 });
      // V14 levels: the region follows its tile's floor, and a tile left under the floor of its level is raised onto it.
      if ( tile ) {
        const tileSource = tile._source ?? tile;
        const tileLevels = [...(tileSource.levels ?? [])];
        const fix = pileLevelFix({ tileLevels, regionLevels: [...((region._source ?? region).levels ?? [])],
          elevation: tileSource.elevation ?? 0, base: levelBase(scene, tileLevels[0]) });
        if ( fix.levels ) levelSync.push({ _id: region.id, levels: fix.levels });
        if ( Number.isFinite(fix.elevation) ) floors.push({ _id: tile.id, elevation: fix.elevation });
      }
    }
    // `dloNoFollow` both ways (lot 1a review): the tile is placed below by its own absolute write; a zone move that the tile
    // followed (runtime/follow.mjs) would race with it.
    if ( regions.length ) await scene.updateEmbeddedDocuments("Region", regions, { dloNoFollow: true });
    if ( levelSync.length ) await scene.updateEmbeddedDocuments("Region", levelSync, { dloNoFollow: true });
    // `dloNoFollow`: the regions were just placed above — the zone must not follow these tile moves a second time (tile-zone.mjs).
    if ( tiles.length ) await scene.updateEmbeddedDocuments("Tile", tiles, { dloNoFollow: true });
    if ( unseen.length ) await scene.updateEmbeddedDocuments("Tile", unseen);
    if ( floors.length ) await scene.updateEmbeddedDocuments("Tile", floors, { dloNoFollow: true });
  }
}

/**
 * Creates a pile centred on `center`: the tile (born transparent: the throw effect reveals it on landing) then the
 * region and its container (already rolled, nothing to roll).
 * @returns {Promise<{ region: RegionDocument, behavior: RegionBehavior, tile: TileDocument }>}
 */
export async function createPile(scene, center, { level=null, elevation=0, img, name, lastDrop, cells=PILE_FRACTION, shown=false, encounter=null }) {
  // Lot 3: `cells` (the encounter chest takes a whole square), `shown` (no throw reveals it: drawn at once), `encounter` (the id of
  // the encounter record whose chest it is: it keeps its chest icon, `clearIfEmpty`).
  const size = scene.grid.size * cells;
  const x = Math.round(center.x - (size / 2));   // corner of the region (its shapes are given by the corner)
  const y = Math.round(center.y - (size / 2));
  const levels = level ? [level] : [];
  // V14: a tile's `x`/`y` are its anchor point, the centre of the image by default (`texture.anchorX/Y` 0.5 —
  // client/documents/tile.mjs:47, canvas/placeables/tile.mjs:275), not its corner: the tile is placed on the centre.
  const [tile] = await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: img, anchorX: 0.5, anchorY: 0.5 }, x: Math.round(center.x), y: Math.round(center.y),
    width: size, height: size, elevation, levels, alpha: shown ? 1 : 0, sort: 1000,
    flags: { [MODULE_ID]: lastDrop ? { pileTile: true, lastDrop } : { pileTile: true } }
  }]);
  const [region] = await scene.createEmbeddedDocuments("Region", [{
    name, color: "#b58a45", levels, visibility: CONST.REGION_VISIBILITY.LAYER,
    shapes: [{ type: "rectangle", x, y, width: size, height: size }],
    flags: { [MODULE_ID]: { pile: encounter ? { tile: tile.id, encounter } : { tile: tile.id } } },
    behaviors: [{ name, type: CONTAINER_TYPE, system: { label: name, rolled: true, sound: "" } }]
  }]);
  return { region, behavior: region.behaviors.contents[0], tile };
}

/**
 * 0.15.5: a « conteneur » object from the world or a compendium placed on the map by the GM becomes a **placed container** (not a
 * pile): a one-square tile with its image, centred on the square, and a « Conteneur » region with the same footprint linked to it
 * (`flags.darsh-loot.tile`), with its name. It stays empty once searched. Its chest receives the bag's **contents** (objects and
 * money), not the bag. To be called on the GM side.
 * @returns {Promise<RegionDocument>}
 */
export async function createPlacedContainer(scene, center, item, { level=null, elevation=0 }={}) {
  const size = scene.grid.size;
  const levels = level ? [level] : [];
  const [tile] = await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: item.img, anchorX: 0.5, anchorY: 0.5 }, x: Math.round(center.x), y: Math.round(center.y),
    width: size, height: size, elevation, levels, sort: 1000, flags: { [MODULE_ID]: { objectTile: true } }
  }]);
  const [region] = await scene.createEmbeddedDocuments("Region", [{
    name: item.name, color: "#b58a45", levels, visibility: CONST.REGION_VISIBILITY.LAYER,
    shapes: [{ type: "rectangle", x: Math.round(center.x - (size / 2)), y: Math.round(center.y - (size / 2)), width: size, height: size }],
    flags: { [MODULE_ID]: { tile: tile.id } },
    // 2026-10-28: a placed chest has the container's default door sound (wood); only piles are silent.
    behaviors: [{ name: item.name, type: CONTAINER_TYPE, system: { label: item.name, rolled: true } }]
  }]);
  return region;
}

/**
 * 2026-10-28: a **Group** actor token converted into a container by the GM (context menu) — a tile with the token's image,
 * with its footprint, and a « Conteneur » region with the same footprint linked to it, with the actor's name. The contents are copied afterwards
 * (`fillFromActor`). The token itself is removed by the caller. To be called on a GM's side.
 * @returns {Promise<RegionDocument>}
 */
export async function createContainerFromToken(token) {
  const scene = token.parent;
  const s = token._source;
  const size = scene.grid.size;
  const width = s.width * size, height = s.height * size;
  const levels = s.level ? [s.level] : [];
  const name = token.name || token.actor?.name || "?";
  // Same look as the token: the tile and the token are drawn by the same `mesh.resize(width, height, { fit, scaleX, scaleY })`
  // and the same anchor (canvas/placeables/tile.mjs `_refreshSize`, token.mjs `_refreshMeshSizeAndScale`) — the whole
  // texture (scale, mirror, fit, tint, anchor) and the opacity are copied, placed at the token's centre. With the dynamic ring, the image is
  // that of the ring's subject; the ring itself does not exist for a tile.
  const { src, fit, scaleX, scaleY, anchorX, anchorY, offsetX, offsetY, tint, alphaThreshold } = s.texture;
  const subject = s.ring?.enabled ? s.ring.subject?.texture : null;
  const [tile] = await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: subject || src, fit, scaleX, scaleY, anchorX, anchorY, offsetX, offsetY, tint, alphaThreshold },
    x: Math.round(s.x + (width / 2)), y: Math.round(s.y + (height / 2)), alpha: s.alpha ?? 1,
    width, height, rotation: s.rotation ?? 0, elevation: s.elevation ?? 0, levels, hidden: !!s.hidden, sort: 1000,
    flags: { [MODULE_ID]: { objectTile: true } }
  }]);
  const [region] = await scene.createEmbeddedDocuments("Region", [{
    name, color: "#b58a45", levels, visibility: CONST.REGION_VISIBILITY.LAYER,
    shapes: [{ type: "rectangle", x: s.x, y: s.y, width, height }],
    flags: { [MODULE_ID]: { tile: tile.id } },
    behaviors: [{ name, type: CONTAINER_TYPE, system: { label: name, rolled: true } }]
  }]);
  return region;
}

/** An actor's contents (objects, bag nesting kept, and money), copied into `store`. */
export async function fillFromActor(store, actor) {
  const items = actor.items.map(i => i.toObject());
  if ( items.length ) await CONFIG.Item.documentClass.createDocuments(items, { keepId: true, parent: store });
  const update = {};
  for ( const [k, v] of Object.entries(actor.system.currency ?? {}) ) {
    if ( Number(v) > 0 ) update[`system.currency.${k}`] = (Number(store.system.currency?.[k]) || 0) + Number(v);
  }
  if ( Object.keys(update).length ) await store.update(update);
}

/** A bag's contents (objects, sub-bags included, and money), ready to create in `store`: the bag itself is not in it. */
export async function fillWithContents(store, bag) {
  const Item5e = CONFIG.Item.documentClass;
  const [first, ...inside] = await Item5e.createWithContents([bag]);
  // What was at the bag's first level is at the chest's first level.
  for ( const d of inside ) if ( d.system?.container === first._id ) d.system.container = null;
  if ( inside.length ) await Item5e.createDocuments(inside, { keepId: true, parent: store });
  const coins = bag.system.currency ?? {};
  const update = {};
  for ( const [k, v] of Object.entries(coins) ) {
    if ( Number(v) > 0 ) update[`system.currency.${k}`] = (Number(store.system.currency?.[k]) || 0) + Number(v);
  }
  if ( Object.keys(update).length ) await store.update(update);
}

/**
 * After taking from a pile, on the GM side: an emptied pile disappears (tile and region — the chest goes with the region);
 * otherwise its icon follows what is left (the object if it is alone, a bag otherwise).
 */
export async function clearIfEmpty(region) {
  if ( !isPileRegion(region) ) return;
  const behavior = region.behaviors.contents[0];
  const store = behavior?.system.actor ? fromUuidSync(behavior.system.actor, { strict: false }) : null;
  const coins = Object.values(store?.system.currency ?? {}).some(v => v > 0);
  const tile = pileTile(region);
  if ( store && (store.items.size || coins) ) {
    // Lot 3: the encounter chest keeps its chest icon.
    if ( region.getFlag(MODULE_ID, "pile")?.encounter ) return;
    const img = pileImage(store);
    if ( tile && (tile.texture.src !== img) ) await tile.update({ "texture.src": img });
    return;
  }
  // The tile goes with the region (area ↔ tile link, runtime/tile-zone.mjs); deleting both here would be a duplicate.
  // `dloTrapAsk: false`: an emptied pile that kept an old trap goes without the GM's whole-trap confirmation (runtime/trap-delete.mjs).
  await region.delete({ dloTrapAsk: false });
}

/**
 * Moves `quantity` copies of an object from one actor to another (a bag's contents follow), unequipping it; an identical
 * consumable, loot object or weapon (core/same-weapon.mjs) already there receives the quantity. To be called on the GM side.
 * Options (merchants, §3.7): `anyType` — also stack identical weapons, tools… (a merchant's stall); `launder` — the
 * stolen mark is removed (a resold object); `shop` — `flags.darsh-loot.shop` flags set on the created object (nothing: those
 * of the source are removed); `copy` — the source keeps its quantity (infinite stock); `exact` — the item changes hands exactly as it
 * is, even from an NPC, and only joins a stack of the very same item (a deal with a shop; what an NPC gives, trades, lays down or
 * puts away; issue #34).
 * What an NPC receives (a gift, a trade, a thrown weapon stuck in it), it gives back as it received it, searched once dead included.
 * @returns {Promise<{ name: string, quantity: number }>}
 */
export function moveItem(from, to, itemId, quantity, options={}) {
  return inTurn([from, to], () => moveItemNow(from, to, itemId, quantity, options));
}

/**
 * The move itself, for a gesture that already holds its turn on both actors (`inTurn`, adapter/ledger.mjs: a trade, a deal).
 * What the giver holds and the taker's stack are read here, once the turn has come.
 * Lot 0 (audit of 2026-11-26, defects 3–4): each write registers its undo with `op` (the caller's operation: a trade, a deal);
 * without `op` the move is its own operation — a source that cannot be reduced takes back what the taker received.
 */
export function moveItemNow(from, to, itemId, quantity, options={}) {
  if ( options.op ) return moveItemSteps(from, to, itemId, quantity, options);
  // Checked here too, so that a missing item stays a plain refusal, outside any operation.
  if ( !from.items.get(itemId) ) return Promise.reject(new Error(loc("Refus.Introuvable")));
  return operation({ label: loc("Op.Move", { from: from.name, to: to.name }), journal: false },
    op => moveItemSteps(from, to, itemId, quantity, { ...options, op }));
}

/**
 * Can this item of `from` be handed over at all? An NPC only gives its gear (core/loot.mjs `canLeaveOwner`). To ask **before**
 * the first write of a gesture that charges for it (lot 0, defect 1).
 */
export function canHandOver(from, itemId) {
  const held = from.items.get(itemId);
  return !!held && canLeaveOwner({ fromNpc: from.type === "npc", properties: held.system.properties });
}

/**
 * Does this item of an NPC keep its form when it falls to the ground, is put away or stays stuck in someone (issue #34)? Yes when the GM
 * made or changed it. No when it is the creature's own weapon, as in the compendium the creature comes from: its gear version leaves (the
 * Vampire Familiar's « Umbral Dagger » becomes a Dagger, 0.15.1) — nor when that compendium cannot be read.
 */
export async function keepsItsForm(from, item) {
  if ( from.type !== "npc" ) return false;
  const uuid = from._stats?.compendiumSource;
  if ( !uuid ) return true;
  const creature = await fromUuid(uuid);
  if ( !creature ) return false;
  const own = creature.items.get(item.id);
  return !own || !sameItem(own.toObject(), item.toObject());
}

async function moveItemSteps(from, to, itemId, quantity, { anyType=false, launder=false, shop=null, copy=false, exact=false, op }) {
  const Item5e = CONFIG.Item.documentClass;
  const held = from.items.get(itemId);
  // Gone while waiting (the same item dropped or given twice in a row): a refusal, nothing moves.
  if ( !held ) throw new Error(loc("Refus.Introuvable"));
  // 0.15.1: from an NPC only gear leaves, as its « gear » version (`asGear`, data/item/templates/physical-item.mjs:367: the
  // Player's Handbook Dagger rather than the Vampire Familiar's « Umbral Dagger »), like a search (adapter/dnd5e.mjs `transfer`).
  // A creature's attack does not become an item: nothing moves. `exact`: a merchant sells what is on the stall, and `asGear` would
  // turn a customised weapon or armor back into the compendium's.
  const fromNpc = from.type === "npc";
  if ( !canLeaveOwner({ fromNpc, properties: held.system.properties }) ) return { name: held.name, quantity: 0, kept: true };
  const item = (fromNpc && !exact) ? ((await held.system.asGear?.()) ?? held) : held;
  const available = held.system.quantity ?? 1;
  // An infinite stock (`copy`) is not capped by what is left on the sheet. Always a whole number: a fractional quantity (macro,
  // `api.drop`) would leave half an arrow on each side.
  const moved = copy ? Math.max(1, Math.floor(Number(quantity) || 1))
    : Math.max(1, Math.min(Math.floor(Number(quantity) || available), available));
  // Unit price in cp (to stack, on a stall, items without a compendium source).
  const priceOf = i => (Number(i.system.price?.value) || 0) * ({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 }[i.system.price?.denomination] ?? 100);
  // An item whose container does not exist on the sheet (orphan reference, common on an imported merchant's stall) is at the
  // top level.
  const owned = to.items.map(i => ({ id: i.id, type: i.type, name: i.name,
    source: i._stats?.compendiumSource ?? null, container: to.items.has(i.system.container) ? i.system.container : null, price: priceOf(i) }));
  const stolen = !launder && !!item.getFlag(MODULE_ID, "stolen");
  // `exact`: compared as the item arrives, its stolen mark washed off by a resale.
  const arriving = exact ? item.toObject() : null;
  if ( launder && arriving?.flags?.[MODULE_ID] ) delete arriving.flags[MODULE_ID].stolen;
  const stacks = exact ? owned.filter(i => sameItem(to.items.get(i.id).toObject(), arriving)) : owned;
  let stackOn = ((item.type !== "container") && !stolen)
    ? stackTarget(stacks, { type: item.type, name: item.name, source: item._stats?.compendiumSource ?? null, price: priceOf(item) }, { anyType }) : null;
  const what = moved > 1 ? `${item.name} (${moved})` : item.name;
  let data = null;
  if ( !stackOn ) {
    data = await Item5e.createWithContents([item]);
    // The « gear » version of an NPC item keeps the id of the NPC's item (`keepId`): no clash at the taker's.
    foundry.utils.setProperty(data[0], "system.quantity", moved);
    if ( foundry.utils.hasProperty(data[0], "system.equipped") ) foundry.utils.setProperty(data[0], "system.equipped", false);
    // Stall flags (hidden, reference quantity, rolled…) do not follow the item; the taker's are set. Nor does attunement
    // (lot 0, defect 14).
    for ( const d of data ) {
      if ( d.flags?.[MODULE_ID] ) delete d.flags[MODULE_ID].shop;
      if ( launder && d.flags?.[MODULE_ID] ) delete d.flags[MODULE_ID].stolen;
      clearAttunement(d);
    }
    if ( shop ) foundry.utils.setProperty(data[0], `flags.${MODULE_ID}.shop`, shop);
    // Read by dnd5e's `asGear`: without it, the corpse would give the compendium's weapon.
    if ( to.type === "npc" ) for ( const d of data ) foundry.utils.setProperty(d, "flags.dnd5e.gear.preserve", true);
    // A weapon joins the identical line of the taker; a stall keeps its own looser rule (`anyType`, above).
    if ( (item.type === "weapon") && !anyType ) stackOn = weaponLine(to, data[0]);
  }
  if ( stackOn ) {
    const target = to.items.get(stackOn);
    await target.update({ "system.quantity": (target.system.quantity ?? 0) + moved });
    op.did(loc("Op.Step.Received", { who: to.name, what }), async () => {
      const stack = to.items.get(stackOn);
      if ( stack ) await stack.update({ "system.quantity": Math.max(0, (stack.system.quantity ?? 0) - moved) });
    });
  } else {
    await Item5e.createDocuments(data, { keepId: true, parent: to });
    const top = data[0]._id;
    op.did(loc("Op.Step.Received", { who: to.name, what }), async () => {
      if ( to.items.has(top) ) await to.deleteEmbeddedDocuments("Item", [top], { deleteContents: true });
    });
  }
  if ( copy ) return { name: item.name, quantity: moved };
  if ( moved >= available ) {
    const snapshot = snapshotWithContents(from, held.id);
    await held.delete({ deleteContents: true });
    op.did(loc("Op.Step.Removed", { who: from.name, what }),
      () => Item5e.createDocuments(snapshot.filter(d => !from.items.has(d._id)), { keepId: true, parent: from }));
  } else {
    await held.update({ "system.quantity": available - moved });
    op.did(loc("Op.Step.Removed", { who: from.name, what }), async () => {
      const left = from.items.get(held.id);
      if ( left ) await left.update({ "system.quantity": (left.system.quantity ?? 0) + moved });
    });
  }
  return { name: item.name, quantity: moved };
}

/* -------------------------------------------- */
/*  Coins (lot 1, 2026-11-27)                   */
/* -------------------------------------------- */

/**
 * Moves coins from one actor to another (dropped on the ground, given), for a gesture that already holds its turn on both
 * (`inTurn`). What the giver holds is read here: never more than what is there. Each write registers its undo with `op` (the
 * caller's operation); without `op` the move is its own operation.
 * @param {Actor} from
 * @param {Actor} to
 * @param {Record<string, number>} asked
 * @returns {Promise<Record<string, number>>}  What moved (empty: nothing to move — a refusal is the caller's business).
 */
export function moveCoinsNow(from, to, asked, { op=null }={}) {
  if ( op ) return moveCoinsSteps(from, to, asked, op);
  if ( !clampCoins(asked, from.system.currency).any ) return Promise.resolve({});
  return operation({ label: loc("Op.Move", { from: from.name, to: to.name }), journal: false }, own => moveCoinsSteps(from, to, asked, own));
}

async function moveCoinsSteps(from, to, asked, op) {
  const { coins, any } = clampCoins(asked, from.system.currency);
  if ( !any ) return {};
  const minus = Object.fromEntries(COINS.map(k => [k, -(coins[k] ?? 0)]));
  await to.update({ "system.currency": addCoins(to.system.currency, coins) });
  op.did(loc("Op.Step.CoinsIn", { who: to.name }), () => to.update({ "system.currency": addCoins(to.system.currency, minus) }));
  await from.update({ "system.currency": addCoins(from.system.currency, minus) });
  op.did(loc("Op.Step.CoinsOut", { who: from.name }), () => from.update({ "system.currency": addCoins(from.system.currency, coins) }));
  return coins;
}
