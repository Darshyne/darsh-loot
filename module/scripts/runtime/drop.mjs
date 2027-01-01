/**
 * Putting an object on the ground (SPEC §3.8): drag an object from one's character sheet and release it on the map.
 * The player chooses the quantity; the GM brings the point back within throwing range, moves it away from the token (a pile under
 * oneself cannot be clicked), adds it to the pile already there or creates one (tile + container, adapter/drop.mjs), stores the object in it, then
 * reveals the tile at the end of the throw effect (runtime/drop-fx.mjs). The GM can also drop a world object or
 * a compendium one: a copy, exactly where they put it.
 */
import { MODULE_ID, loc, setting, sceneSetting, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { askGM } from "./take.mjs";
import { ensureStore } from "./containers.mjs";
import { PHYSICAL_TYPES, canLeaveOwner, clampCoins, coinsOf, COINS_DRAG } from "../core/loot.mjs";
import { FLIGHT_MS, clampDrop, outsideRect, soundKind, pileSpot } from "../core/drop.mjs";
import { createPile, pileAt, pileTile, pileCenter, moveItem, keepsItsForm, realignPiles, createPlacedContainer, fillWithContents, MIXED_PILE_IMG,
  moveCoinsNow, pileImage, clearIfEmpty as clearPile, COIN_PILE_IMG } from "../adapter/drop.mjs";
import { inTurn } from "../adapter/ledger.mjs";
import { coinsLabel } from "../adapter/party.mjs";
import { askCoins } from "../apps/coins-dialog.mjs";
import { receiverAt, giveItemTo, giveCoinsTo } from "./give.mjs";
import { depositTargetAt, depositItem, depositCoins } from "./deposit.mjs";
import { DROP_ITEMS_HOOK } from "../adapter/engine.mjs";
import { levelBase } from "../adapter/sight.mjs";
import { askQuantity as askStack } from "../apps/quantity-dialog.mjs";
import { isTrapDrop } from "./trap-drop.mjs";

export { clearIfEmpty } from "../adapter/drop.mjs";

const DROP_QUERY = `${MODULE_ID}.drop`;
const DROP_COINS_QUERY = `${MODULE_ID}.dropCoins`;

/**
 * Is the gesture active? Setting `dropMode`: "on" (default) or "off". The old value "auto" (left to Item
 * Piles while it was active, up to 0.11) counts as "on".
 */
export function dropEnabled() {
  return setting("dropMode") !== "off";
}

/** The token of the character putting the object down, on the viewed scene: the controlled token if it is theirs, otherwise the first. */
function dropperToken(actor) {
  const controlled = canvas.tokens.controlled.map(t => t.document).find(t => t.actor === actor);
  return controlled ?? canvas.scene?.tokens.find(t => t.actor === actor) ?? null;
}

/** How many to put down? The whole stack by default; null if one gives up. */
function askQuantity(item) {
  return askStack({ title: loc("Drop.QuantityTitle", { name: item.name }), label: loc("Drop.Quantity"),
    max: item.system.quantity ?? 1, ok: loc("Drop.Confirm"), icon: "fa-solid fa-hand-holding" });
}

async function onDropCanvasData(board, data) {
  // Lot 5a: a trap dropped by the GM becomes a trap (runtime/trap-drop.mjs), never also a pile — whichever listener runs first.
  if ( isTrapDrop(data) ) return;
  // Lot 1: coins dragged from a character sheet (the drag is added by `onRenderSheet`) — how many, then the request.
  if ( data.type === COINS_DRAG ) {
    const actor = fromUuidSync(data.actor, { strict: false });
    // Dropped on another character: given, not left on the ground.
    const giver = actor ? dropperToken(actor) : null;
    const receiver = giver ? receiverAt(giver, data) : null;
    if ( receiver ) return giveCoinsTo(giver, receiver, data.key);
    // Dropped on a container that takes players' deposits (2026-12-06): it goes in, not on the floor.
    const chest = giver ? depositTargetAt(data) : null;
    if ( chest ) return depositCoins(chest, giver, data.key);
    return dropEnabled() ? chooseAndDropCoins(actor, data, data.key) : undefined;
  }
  if ( (data.type !== "Item") || !data.uuid ) return;
  const item = await fromUuid(data.uuid).catch(() => null);
  if ( !item || !PHYSICAL_TYPES.has(item.type) ) return;
  // The pile gesture switched off: only a gift (an owned item dropped on a character) is still looked at.
  if ( !dropEnabled() ) {
    const giver = ((item.parent instanceof Actor) && item.parent.isOwner) ? dropperToken(item.parent) : null;
    const receiver = giver ? receiverAt(giver, data) : null;
    if ( receiver ) return giveItemTo(giver, receiver, item);
    const chest = giver ? depositTargetAt(data) : null;
    return chest ? depositItem(chest, giver, item) : undefined;
  }
  const payload = { item: item.uuid, x: data.x, y: data.y, scene: canvas.scene.id, level: canvas.level?.id ?? null };
  if ( item.parent instanceof Actor ) {
    if ( !item.parent.isOwner ) return;
    const dropper = dropperToken(item.parent);
    if ( !dropper ) return ui.notifications.warn(loc("Drop.NotOnScene"));
    // Lot 1: dropped on the token of someone who may receive it — a gift, not a pile.
    const receiver = receiverAt(dropper, data);
    if ( receiver ) return giveItemTo(dropper, receiver, item);
    // Dropped on a container that takes players' deposits (2026-12-06): it goes in, not into a new pile on top of it.
    const chest = depositTargetAt(data);
    if ( chest ) return depositItem(chest, dropper, item);
    const quantity = await askQuantity(item);
    if ( !quantity ) return;
    Object.assign(payload, { dropper: dropper.uuid, quantity });
  } else if ( !game.user.isGM ) return;
  return askGM(DROP_QUERY, handleDrop, payload);
}

/** On the GM side. */
async function handleDrop(payload, { user }) {
  const item = await fromUuid(payload.item);
  if ( !item || !PHYSICAL_TYPES.has(item.type) ) throw new Error(loc("Refus.Introuvable"));
  const owner = item.parent instanceof Actor ? item.parent : null;
  let dropper = null;
  let scene = game.scenes.get(payload.scene);
  let point = { x: payload.x, y: payload.y };
  let level = payload.level;
  // A GM drop lands on the floor of the level it was dropped on (V14 levels), not at 0, which is under an upper floor.
  let elevation = levelBase(scene, level) ?? 0;
  let from = point;

  if ( owner ) {
    if ( !owner.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
    dropper = fromUuidSync(payload.dropper, { strict: false });
    if ( !dropper || (dropper.actor !== owner) ) throw new Error(loc("Drop.NotOnScene"));
    scene = dropper.parent;
    const size = scene.grid.size;
    const s = dropper._source;
    const rect = { x: s.x, y: s.y, w: s.width * size, h: s.height * size };
    const center = { x: rect.x + (rect.w / 2), y: rect.y + (rect.h / 2) };
    // Reach: from the token's centre, half its size plus the search reach (5 ft: the neighbouring square).
    const maxDist = (Math.max(rect.w, rect.h) / 2) + ((sceneSetting("reach", scene) / scene.grid.distance) * size);
    // Outside one's own token (1 px beyond the edge is enough: the centring below takes the neighbouring square).
    point = outsideRect(rect, clampDrop(center, point, maxDist), 1);
    level = s.level ?? level;
    elevation = s.elevation ?? 0;
    from = center;
  } else if ( !user.isGM ) throw new Error(loc("Refus.PasAToi"));

  // 0.15.5: a bag from the world or a compendium becomes a placed container, at the square's centre, that carries its contents.
  if ( !owner && (item.type === "container") ) {
    const center = scene.grid.getCenterPoint(point);
    const region = await createPlacedContainer(scene, center, item, { level, elevation });
    await fillWithContents(await ensureStore(region.behaviors.contents[0]), item);
    return { region: region.uuid, quantity: 1 };
  }
  const quantity = owner ? payload.quantity : (item.system.quantity ?? 1);
  // OBJ-48: only the GM's own drop (no owner) may join a disabled (out of play) pile.
  const region = await putOnGround({ scene, point, level, elevation, from, item, owner, quantity, gmOwnDrop: !owner });
  if ( !region ) throw new Error(loc("Drop.NotGear", { item: item.name }));
  return { region: region.uuid, quantity };
}

/** The piles being created, by square (scene, level, centre): the promise of `createPile`. */
const pendingPiles = new Map();

/**
 * `alreadySpent` (0.15.1): the unit has already been removed from the bearer's sheet (thrown weapon, counted down by dnd5e).
 * On the GM side: puts an object on the ground, **at the centre of the square** where `point` falls — in that square's pile if there
 * is one (a single pile per square, §3.8), otherwise in a new one — with the throw effect from `from`. Used by the drop
 * gesture, by thrown weapons (§3.10); `owner`: the actor that loses the object (otherwise a copy of `item`).
 * `gmOwnDrop` (OBJ-48): the GM's own drop of a world or compendium item, the only one that may join a disabled pile.
 * An NPC's item made or changed by the GM falls as it is, a creature's own weapon as its gear version (`keepsItsForm`, issue #34).
 * @returns {Promise<RegionDocument>}  The pile's region.
 */
export async function putOnGround({ scene, point, level=null, elevation=0, from, item, owner=null, quantity=1, flight=true, alreadySpent=false,
  gmOwnDrop=false }) {
  // 0.15.1: an NPC's attack (natural weapon, « Dague ombrale » without equipment) does not fall on the ground: no pile.
  if ( owner && !canLeaveOwner({ fromNpc: owner.type === "npc", properties: item.system.properties }) ) return null;
  // In the top-left quarter of the square where the point falls (visible under a creature, a single pile per square).
  const center = pileSpot(scene.grid.getTopLeftPoint(point), scene.grid.size);
  // `flight: false` (thrown weapon, §3.10): no flight — the throw is already animated by the engine; the sound only.
  const lastDrop = { id: foundry.utils.randomID(), from: from ?? center, to: center, img: item.img,
    sound: soundKind({ type: item.type, subtype: item.system.type?.value }), ...(flight ? {} : { noFlight: true }) };
  // OBJ-48: a disabled (out of play) pile is not there for this drop unless it is the GM's own: a new visible pile is made.
  let region = pileAt(scene, center, level, { gmOwnDrop });
  let tile;
  let created = false;
  if ( region ) {
    tile = pileTile(region);
    lastDrop.to = pileCenter(region);
  } else {
    // A single pile per square, even if two objects fall into it together (two players, a creature's dropped weapons): the pile
    // is only on the scene once the server answers, so the second object waits for the one the first is creating.
    const key = `${scene.id}|${level ?? ""}|${center.x}|${center.y}`;
    created = !pendingPiles.has(key);
    if ( created ) {
      pendingPiles.set(key, createPile(scene, center, { level, elevation, img: item.img, name: loc("Drop.PileName"), lastDrop })
        .finally(() => pendingPiles.delete(key)));
    }
    ({ region, tile } = await pendingPiles.get(key));
  }
  const store = await ensureStore(region.behaviors.contents[0]);
  // `alreadySpent`: the unit has already left the sheet (a throw: dnd5e counts it down itself) — it is created without removing another one.
  if ( owner ) await moveItem(owner, store, item.id, quantity, { copy: alreadySpent, exact: await keepsItsForm(owner, item) });
  else {
    // A bag (thrown, dropped) goes with its contents: separate objects, which refer to it by `system.container`.
    const Item5e = CONFIG.Item.documentClass;
    await Item5e.createDocuments(await Item5e.createWithContents([item]), { keepId: true, parent: store });
  }

  // The pile's icon: that of the object if it is alone, a bag otherwise.
  const img = (store.items.size === 1) ? store.items.contents[0].img : MIXED_PILE_IMG;
  const update = {};
  if ( tile.texture.src !== img ) update["texture.src"] = img;
  if ( !created ) update[`flags.${MODULE_ID}.lastDrop`] = lastDrop;
  if ( Object.keys(update).length ) await tile.update(update);
  // Revealed on landing: during the flight, everyone sees the object fly, not the pile already placed. Clients start their
  // flight a little after creation (the time to load the image: ~250 ms seen in game) — hence the margin.
  // The pile may have been picked up during the flight (the tile went with it): a server refusal, not an unhandled rejection.
  if ( created && flight ) {
    setTimeout(() => tile.update({ alpha: 1 }).catch(err => log.warn("pile not revealed:", err.message)), FLIGHT_MS + 350);
  }
  else if ( created ) await tile.update({ alpha: 1 });
  return region;
}

/** Without dragging (tests, macros): put `quantity` copies of a character's object towards a point of the scene. */
export function requestDrop(item, point, quantity) {
  const dropper = dropperToken(item.parent);
  if ( !dropper ) return ui.notifications.warn(loc("Drop.NotOnScene"));
  return askGM(DROP_QUERY, handleDrop, { item: item.uuid, x: point.x, y: point.y, scene: canvas.scene.id,
    level: canvas.level?.id ?? null, dropper: dropper.uuid, quantity: quantity ?? item.system.quantity ?? 1 });
}

/** Tests (`api.mcp.groundDrop`), on the GM side: the GM's gesture of dropping a world or compendium object on the viewed scene. */
export function requestGroundDrop(itemUuid, point) {
  return handleDrop({ item: itemUuid, x: point.x, y: point.y, scene: canvas.scene.id, level: canvas.level?.id ?? null }, { user: game.user });
}

/**
 * The engine makes a creature drop its weapons and shield (Command « Lâche », its SPEC §40.3): on the active GM's
 * side, we offer to put them in a pile in its square — unless the gesture is turned off (`dropMode`). An object that could not
 * be placed stays on the sheet, unequipped: nothing is lost.
 */
function onEngineDrop(takers, { token, items }) {
  if ( !dropEnabled() || !game.users.activeGM?.isSelf || !token?.actor || !items?.length ) return;
  takers.push(async () => {
    const scene = token.parent;
    const size = scene.grid.size;
    const s = token._source;
    const center = { x: s.x + ((s.width * size) / 2), y: s.y + ((s.height * size) / 2) };
    for ( const item of items ) {
      try {
        const region = await putOnGround({ scene, point: center, level: s.level ?? null, elevation: s.elevation ?? 0, from: center,
          item, owner: token.actor, quantity: item.system.quantity ?? 1 });
        // 0.15.2: a creature attack does not fall (no object to place) — dropped anyway: unequipped, like the engine's fallback.
        if ( !region && token.actor.items.has(item.id) ) await item.update({ "system.equipped": false });
      } catch ( err ) {
        log.warn(`dropped item not placed (${item.name}):`, err.message);
        if ( token.actor.items.has(item.id) ) await item.update({ "system.equipped": false });
      }
    }
    return true;
  });
}

/* -------------------------------------------- */
/*  Coins on the ground (lot 1, 2026-11-27)     */
/* -------------------------------------------- */

/**
 * Coins dragged from the character's sheet onto the map: asks how many of each coin, then asks the GM (no menu entry: the user
 * removed it, 2026-11-27). `key`: the coin that was dragged, filled in with all of it.
 * @param {Actor} actor
 * @param {{ x: number, y: number }} point
 */
export async function chooseAndDropCoins(actor, point, key=null) {
  if ( !actor?.isOwner || !dropEnabled() ) return null;
  const have = Object.fromEntries(coinsOf(actor.system.currency).map(c => [c.key, c.value]));
  if ( !Object.keys(have).length ) return ui.notifications.info(loc("Drop.NoCoins"));
  if ( !dropperToken(actor) ) return ui.notifications.warn(loc("Drop.NotOnScene"));
  const coins = await askCoins({ title: loc("Drop.CoinsTitle"), have, ok: loc("Drop.Confirm"), preset: (key && have[key]) ? { [key]: have[key] } : {} });
  if ( !coins ) return null;
  return requestDropCoins(actor, point, coins);
}

/** Without a window (tests, macros, `api.dropCoins`): drop these coins of the character at a point of the viewed scene. */
export function requestDropCoins(actor, point, coins) {
  const dropper = dropperToken(actor);
  if ( !dropper ) return ui.notifications.warn(loc("Drop.NotOnScene"));
  return askGM(DROP_COINS_QUERY, handleDropCoins, { dropper: dropper.uuid, x: point.x, y: point.y, coins });
}

/**
 * Where a character's drop lands: the point brought back within reach of its token (half its size plus the search reach) and
 * pushed out of its own square. The same rule as an item (`handleDrop`).
 */
function dropSpot(dropper, point) {
  const scene = dropper.parent;
  const size = scene.grid.size;
  const s = dropper._source;
  const rect = { x: s.x, y: s.y, w: s.width * size, h: s.height * size };
  const center = { x: rect.x + (rect.w / 2), y: rect.y + (rect.h / 2) };
  const maxDist = (Math.max(rect.w, rect.h) / 2) + ((sceneSetting("reach", scene) / scene.grid.distance) * size);
  return { scene, center, point: outsideRect(rect, clampDrop(center, point, maxDist), 1), level: s.level ?? null, elevation: s.elevation ?? 0 };
}

/** At the GM: the coins leave the purse and become, or join, the pile of the square. */
async function handleDropCoins(payload, { user }) {
  if ( !dropEnabled() ) throw new Error(loc("Drop.Off"));
  const dropper = fromUuidSync(payload.dropper, { strict: false });
  const owner = dropper?.actor;
  if ( !owner || (dropper.documentName !== "Token") ) throw new Error(loc("Drop.NotOnScene"));
  if ( !owner.testUserPermission(user, "OWNER") ) throw new Error(loc("Refus.PasAToi"));
  // Checked before anything is created: a purse that does not hold a single one of the coins asked.
  if ( !clampCoins(payload.coins, owner.system.currency).any ) throw new Error(loc("Drop.NoCoins"));
  const { scene, center, point, level, elevation } = dropSpot(dropper, { x: Number(payload.x), y: Number(payload.y) });
  const spot = pileSpot(scene.grid.getTopLeftPoint(point), scene.grid.size);
  const lastDrop = { id: foundry.utils.randomID(), from: center, to: spot, img: COIN_PILE_IMG, sound: soundKind({ type: "coins" }) };
  const { region, tile, created } = await pileFor({ scene, center: spot, level, elevation, img: COIN_PILE_IMG, lastDrop });
  const store = await ensureStore(region.behaviors.contents[0]);
  let moved;
  try {
    moved = await inTurn([owner, store], () => moveCoinsNow(owner, store, payload.coins));
    if ( !Object.keys(moved).length ) throw new Error(loc("Drop.NoCoins"));
  } catch(err) {
    // Nothing reached the pile: one created for this gesture does not stay empty on the map.
    await clearPile(region).catch(e => log.warn("empty pile not removed:", e.message));
    throw err;
  }
  const update = {};
  const img = pileImage(store);
  if ( tile.texture.src !== img ) update["texture.src"] = img;
  if ( !created ) update[`flags.${MODULE_ID}.lastDrop`] = lastDrop;
  if ( Object.keys(update).length ) await tile.update(update);
  if ( created ) setTimeout(() => tile.update({ alpha: 1 }).catch(err => log.warn("pile not revealed:", err.message)), FLIGHT_MS + 350);
  dropCard(dropper, moved);
  return { region: region.uuid, coins: moved };
}

/** The pile of a square: the one that is there, or a new one (one per square — the second gesture waits for the first). */
async function pileFor({ scene, center, level, elevation, img, lastDrop }) {
  const region = pileAt(scene, center, level);
  if ( region ) {
    lastDrop.to = pileCenter(region);
    return { region, tile: pileTile(region), created: false };
  }
  const key = `${scene.id}|${level ?? ""}|${center.x}|${center.y}`;
  const created = !pendingPiles.has(key);
  if ( created ) {
    pendingPiles.set(key, createPile(scene, center, { level, elevation, img, name: loc("Drop.PileName"), lastDrop })
      .finally(() => pendingPiles.delete(key)));
  }
  return { ...(await pendingPiles.get(key)), created };
}

/** Seen by all: who dropped how much (the flight and the sound of coins are played by every client, runtime/drop-fx.mjs). */
function dropCard(dropper, coins) {
  const text = loc("Drop.CoinsCard", { who: dropper.name, coins: coinsLabel(coins) });
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ token: dropper, actor: dropper.actor }),
    content: `<p><i class="fa-solid fa-coins"></i> ${foundry.utils.escapeHTML(text)}</p>`,
    flags: { [MODULE_ID]: { dropCoins: true, feedback: { token: dropper.uuid, text: `−${coinsLabel(coins)}`, kind: "prompt", also: [] } } }
  });
}

/**
 * The coins of a character sheet can be dragged to the map (dnd5e's sheets have no such drag): each coin icon of the
 * inventory's purse becomes draggable for the owner. Added when the sheet is drawn, nothing of dnd5e is changed; if its
 * markup changes one day, the drag is simply not there and the menu entry remains.
 */
function onRenderSheet(app, element) {
  const actor = app.document ?? app.actor;
  if ( !(actor instanceof Actor) || !actor.isOwner || !dropEnabled() ) return;
  const root = element?.querySelectorAll ? element : app.element;
  for ( const icon of root?.querySelectorAll?.("section.currency label i.currency") ?? [] ) {
    const key = [...icon.classList].find(c => c in (CONFIG.DND5E?.currencies ?? {}));
    if ( !key || icon.dataset.dloCoins ) continue;
    icon.dataset.dloCoins = key;
    icon.draggable = true;
    icon.style.cursor = "grab";
    icon.addEventListener("dragstart", event => {
      event.stopPropagation();
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: COINS_DRAG, actor: actor.uuid, key }));
    });
  }
}

export function registerDropInit() {
  CONFIG.queries[DROP_QUERY] = handleDrop;
  CONFIG.queries[DROP_COINS_QUERY] = handleDropCoins;
}

export function registerDrop() {
  route("dropCanvasData", "drop an item on the ground", (board, data) => { onDropCanvasData(board, data); });
  route(DROP_ITEMS_HOOK, "items dropped by the engine", onEngineDrop);
  route("renderActorSheetV2", "coins of a sheet can be dragged to the map", onRenderSheet);
  // Piles placed before 0.7.1: tile re-centred on its square (once, by the active GM).
  if ( game.users.activeGM?.isSelf ) realignPiles().catch(err => log.warn("pile realignment:", err.message));
}
