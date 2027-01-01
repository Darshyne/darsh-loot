/**
 * Loot and trade (darsh-loot) — entry point. See SPEC.md.
 */
import { MODULE_ID, log } from "./shared.mjs";
import { registerSettings } from "./runtime/settings.mjs";
import { registerSettingsWindow } from "./runtime/settings-window.mjs";
import { registerObjectSize } from "./runtime/object-size.mjs";
import { registerObjectLook } from "./runtime/object-look.mjs";
import { registerObjectSwitches } from "./runtime/object-switches.mjs";
import { registerDiscoveryPing } from "./runtime/discovery-ping.mjs";
import { registerLootMarkInit, registerLootMark } from "./runtime/loot-mark.mjs";
import { registerTake, requestTake } from "./runtime/take.mjs";
import { registerOperations, reportInterrupted } from "./runtime/operations.mjs";
import { registerTreasure, ensureRolled } from "./runtime/treasure.mjs";
import { registerContainersInit, registerContainers, ensureContainer, requestUnlock } from "./runtime/containers.mjs";
import { registerCorpses, openLoot } from "./runtime/corpses.mjs";
import { registerWindows, openSource, visitSource } from "./runtime/open.mjs";
import { registerShareInit, requestShareCoins } from "./runtime/share.mjs";
import { registerGiveInit, requestGive } from "./runtime/give.mjs";
import { registerDepositInit, requestDeposit, acceptsDeposit } from "./runtime/deposit.mjs";
import { registerRewardsInit, registerRewards, rewardsApi } from "./runtime/rewards.mjs";
import { registerEndLootInit, endLootApi } from "./runtime/end-loot.mjs";
import { registerPointer } from "./runtime/pointer.mjs";
import { registerPlaceMenu } from "./runtime/place-menu.mjs";
import { registerPointTargets } from "./runtime/point-targets.mjs";
import { registerZonesInit, runZone } from "./runtime/zones.mjs";
import { registerMechanismsInit, actuate, resetMechanism } from "./runtime/mechanisms.mjs";
import { registerTileZone, tileToZone } from "./runtime/tile-zone.mjs";
import { registerMasked } from "./runtime/masked.mjs";
import { registerPileConvert } from "./runtime/pile-convert.mjs";
import { registerHiddenInit, registerHidden, requestSearch } from "./runtime/hidden.mjs";
import { registerSearchMerged } from "./runtime/search-merged.mjs";
import { registerHighlight } from "./runtime/highlight.mjs";
import { registerTrapsInit, registerTraps, gmFire, resolveTrap } from "./runtime/traps.mjs";
import { registerHazards } from "./runtime/hazards.mjs";
import { registerTrapRounds } from "./runtime/trap-rounds.mjs";
import { registerTrapEntryInit, registerTrapEntry } from "./runtime/trap-entry.mjs";
import { createTrap } from "./runtime/trap-create.mjs";
import { registerTrapGroups } from "./runtime/trap-groups.mjs";
import { registerTrapDeleteInit, registerTrapDelete } from "./runtime/trap-delete.mjs";
import { registerTrapCopiesInit, registerTrapCopies } from "./runtime/trap-copies.mjs";
import { repairConversions } from "./runtime/trap-convert-back.mjs";
import { repairZoneConversions } from "./runtime/trap-to-token-back.mjs";
import { registerAimedSearch } from "./runtime/aimed-search.mjs";
import { registerTrapDoors } from "./runtime/trap-door.mjs";
import { registerTrapLid } from "./runtime/trap-lid.mjs";
import { registerTrapRelease } from "./runtime/trap-release.mjs";
import { registerTrapReady } from "./runtime/trap-ready.mjs";
import { registerTrapAttackArea } from "./runtime/trap-attack-area.mjs";
import { registerTrapAim } from "./runtime/trap-aim.mjs";
import { registerTrapCardInit } from "./runtime/trap-card.mjs";
import { registerTrapShot } from "./runtime/trap-shot.mjs";
import { registerTrapEffects } from "./runtime/trap-effects.mjs";
import { registerTrapLoops } from "./runtime/trap-loops.mjs";
import { registerTrapSoundCut } from "./runtime/trap-sound-cut.mjs";
import { registerTrapMask } from "./runtime/trap-mask.mjs";
import { registerTrapZones } from "./runtime/trap-zones.mjs";
import { registerTrapTokenMenu } from "./runtime/trap-token-menu.mjs";
import { registerTrapTokenState } from "./runtime/trap-token-state.mjs";
import { registerDestructibleTraps } from "./runtime/trap-destructible.mjs";
import { registerTrapPaste } from "./runtime/trap-paste.mjs";
import { registerActorZones } from "./runtime/trap-actor-zones.mjs";
import { registerQuickZones } from "./runtime/trap-quick-zones.mjs";
import { registerQuickWrite } from "./runtime/trap-quick-write.mjs";
import { registerTrapTokenLook } from "./runtime/trap-token-look.mjs";
import { registerFeedback } from "./runtime/feedback.mjs";
import { registerHandoutInit, registerHandout, showHandout } from "./runtime/handout.mjs";
import { registerFreeModeInit, registerFreeMode } from "./runtime/free-mode.mjs";
import { registerPick } from "./runtime/pick.mjs";
import { registerTheft, registerTheftMenu, requestSteal, npcSteal, visitVictim } from "./runtime/theft.mjs";
import { registerStolenMark } from "./runtime/stolen-mark.mjs";
import { registerNecromancyInit, registerNecromancy, requestAnimate, raisable } from "./runtime/necromancy.mjs";
import { registerDropInit, registerDrop, requestDrop, requestDropCoins, dropEnabled } from "./runtime/drop.mjs";
import { registerTrapDrop } from "./runtime/trap-drop.mjs";
import { registerTrapMark } from "./runtime/trap-mark.mjs";
import { registerSimpleModelInit, ensureSimpleModel } from "./runtime/simple-trap-drop.mjs";
import { registerTrapCreatorInit, registerTrapCreator, openTrapCreator } from "./runtime/trap-creator.mjs";
import { registerTrapToolInit } from "./runtime/trap-tool.mjs";
import { registerDropFx } from "./runtime/drop-fx.mjs";
import { registerThrow } from "./runtime/throw.mjs";
import { registerTradeInit, registerTrade, startTrade } from "./runtime/trade.mjs";
import { registerShopInit, registerShop, configureMerchant, requestDeal, requestRestock, showShop, toggleClosed } from "./runtime/shop.mjs";
import { merchantOf, isMerchant, quote, stockView, convertItemPiles, convertAllItemPiles, memorizeStock, salesLog } from "./adapter/shop.mjs";
import { listRoutes } from "./runtime/router.mjs";
import { lazyTestApi } from "./runtime/test-loader.mjs";
import { lootView, corpseToken } from "./adapter/dnd5e.mjs";
import { corpseSource, containerSource, pocketSource, merchantSource } from "./adapter/sources.mjs";
import { createGenericTables } from "./adapter/treasure.mjs";
import { cursorKinds } from "./core/cursor-kinds.mjs";

const doc = token => token?.document ?? token;
/** The actor of a token, a token document or an actor. */
const actorOf = thing => { const d = doc(thing); return (d instanceof Actor) ? d : (d?.actor ?? null); };

// 2026-10-28: the size of placed objects is registered as soon as the script loads, before other modules' `init`, so as to go
// first in `refreshTile` / `refreshToken`: a neighbour that reads the image's scale at that moment (the perspective of
// DAS · Shadows & Ambience) then multiplies the reduced size instead of overwriting it.
registerObjectSize();
registerObjectLook();
registerObjectSwitches();
registerDiscoveryPing();

Hooks.once("init", () => {
  registerSettings();
  registerSettingsWindow();
  registerOperations();
  registerTake();
  registerShareInit();
  registerGiveInit();
  registerDepositInit();
  registerRewardsInit();
  registerEndLootInit();
  registerTreasure();
  registerContainersInit();
  registerZonesInit();
  registerMechanismsInit();
  registerHiddenInit();
  registerTrapsInit();
  registerTrapDeleteInit();   // their private messages: the chat is drawn before "ready"
  registerTrapCardInit();   // TRP-171: the players' chat card, for the same reason
  registerTrapCopiesInit();
  registerHazards(resolveTrap);   // lot 3d
  registerTrapEntryInit();   // lot 4: the single trap window, from the behavior sheet and the container window
  registerHandoutInit();
  registerFreeModeInit();   // lot 6: a trapped container opened in free mode
  registerTheft();
  registerNecromancyInit();
  registerDropInit();
  registerTrapMark();   // lot 5a, TRP-168: « Mark as trap (DAS) » in the items and actors sidebars (their hooks run before ready)
  registerTrapCreatorInit();   // TRP-207: « Edit the trap » in the actors sidebar
  registerSimpleModelInit();   // TRP-168: the « Simple trap » actor, made once per world
  registerTrapToolInit();   // TRP-137: « Create a hazard » among the regions tools
  registerTradeInit();
  registerShopInit((source, looter) => openSource(source, looter));
});

// After dnd5e has built its status list (`i18nInit`).
Hooks.once("setup", () => registerLootMarkInit());

Hooks.once("ready", () => {
  // Active GM: gestures cut short by a reload (a trade, a deal, a corpse being raised) are told to the GMs.
  if ( game.users.activeGM?.isSelf ) reportInterrupted().catch(err => log.warn("operation journal:", err.message));
  registerWindows();
  registerCorpses();
  registerContainers();
  registerPointer();
  registerPlaceMenu();   // lot 5b: the GM's square and door menus (create a trap or a chest, reopen with no token in hand)
  registerPointTargets();   // OBJ-54: the portraits of what lies under a token
  registerTileZone();
  registerMasked();
  registerPileConvert();
  registerHidden();
  registerSearchMerged();
  registerTrapGroups();
  registerTrapDelete();
  registerTrapCopies();   // lot 5d: the message naming the copy kept of a converted trap token
  registerTrapReady();
  registerTrapAttackArea();   // TRP-157: a trap token whose attack has an area of its own
  registerTrapAim();   // TRP-163: set off by hand, the GM aims it
  registerTrapShot();   // TRP-165: the fixed direction of its shot, always shown to the GM
  registerTrapRelease();
  registerTrapLid();
  registerTrapDoors();
  registerAimedSearch();
  registerTrapEffects();
  registerTrapLoops();
  registerTrapSoundCut();
  registerTrapMask();
  registerTrapZones();
  registerTrapTokenMenu();
  registerTrapTokenState();
  registerDestructibleTraps();
  registerTrapPaste();   // TRP-195
  registerTrapCreator();   // TRP-207: the line « Trap » of « Create Actor »
  registerActorZones();   // TRP-206
  registerQuickZones();   // TRP-228
  registerQuickWrite();   // TRP-233
  registerTrapTokenLook();
  registerTraps();
  registerTrapRounds();   // TRP-159
  registerTrapEntry();   // lot 4: « Trapped » + « Trap… » in the door and token windows (before the ambience image section)
  registerHandout();
  registerFreeMode();   // lot 6: the scene's free mode field
  registerFeedback();
  registerPick();
  registerHighlight();
  registerLootMark();
  registerStolenMark();
  registerNecromancy();
  registerDrop();
  registerTrapDrop();   // lot 5a: a trap actor or item dropped places a trap token
  ensureSimpleModel().catch(err => log.warn("simple trap: its model was not made:", err.message));
  registerDropFx();
  registerThrow();
  registerTrade();
  registerTheftMenu(visitSource);
  registerShop({ open: openSource, visit: visitSource });
  registerRewards();
  // Lot 5d, once every hook listens: a trap token half replaced when the page was reloaded is put back.
  repairConversions().catch(err => log.warn("trap token conversions:", err.message))
    .then(() => repairZoneConversions()).catch(err => log.warn("zone trap conversions:", err.message));
  game.modules.get(MODULE_ID).api = {
    /**
     * GM: « Create a trap », step by step (TRP-208) — `{ name, folder }`: what it starts with, both optional. Returns the window, null for a player.
     */
    openTrapCreator: (given={}) => openTrapCreator(given),
    /** The map cursors and the CSS variable that replaces each: `[{ kind, variable, image, hotspot: [x, y], fallback }]`. */
    cursorKinds,
    /* ---- marchands (SPEC §3.7) ---- */
    /**
     * Opens a merchant's shop (their token, or the actor for a shop without a token) for a character (token or
     * actor); without a character: the stall alone (GM).
     */
    shop: (token, looter=null) => openSource(merchantSource(doc(token)), doc(looter)),
    /** GM: show the shop to connected players (it opens for each for their character). */
    showShop: token => showShop(merchantSource(doc(token))),
    /** GM: the merchant settings of an NPC (actor or token). */
    configureMerchant: actorOrToken => configureMerchant(doc(actorOrToken)?.actor ?? actorOrToken),
    /** GM: makes an NPC a merchant (or modifies them) without a window — `{ enabled, buy, sell, attitude, tables… }`. */
    setMerchant: async (actorOrToken, flag={}) => {
      const actor = doc(actorOrToken)?.actor ?? actorOrToken;
      const first = !actor.getFlag(MODULE_ID, "merchant")?.purse;
      await actor.update({ [`flags.${MODULE_ID}.merchant`]: { enabled: true, ...flag } });
      if ( first ) await memorizeStock(actor);
      return merchantOf(actor);
    },
    isMerchant: actorOrToken => isMerchant(doc(actorOrToken)?.actor ?? actorOrToken),
    merchant: actorOrToken => merchantOf(doc(actorOrToken)?.actor ?? actorOrToken),
    /** The stall as a character sees it, and the quote of a cart `{ buy: [{ id, quantity }], sell: […] }`. */
    stock: (token, looter=null) => stockView(actorOf(token), actorOf(looter), { gm: game.user.isGM }),
    quote: (token, looter, cart) => quote(actorOf(token), doc(token), actorOf(looter), cart),
    /** Conclude a trade without a window (tests): the GM redoes the quote and executes. */
    deal: (token, looter, cart) => requestDeal(merchantSource(doc(token)), doc(looter), cart),
    /**
     * GM: restock — `mode` "full" (default: drawn and bought items leave, fixed stock and till back to their reference, tables drawn),
     * "add" (tables drawn on top) or "tables" (only the drawn items renewed). Locked items are left alone. Also: note the present stock
     * as the reference.
     */
    restock: (token, mode="full") => requestRestock(merchantSource(doc(token)), mode),
    /** GM: open or close a shop (returns whether it is now closed). */
    toggleShop: actorOrToken => toggleClosed(doc(actorOrToken)?.actor ?? actorOrToken),
    /** The merchant's sales and theft log (oldest first). */
    salesLog: actorOrToken => salesLog(doc(actorOrToken)?.actor ?? actorOrToken),
    memorizeStock: actorOrToken => memorizeStock(doc(actorOrToken)?.actor ?? actorOrToken),
    /** GM: take over an Item Piles merchant (its flags stay in place). */
    convertItemPiles: actorOrToken => convertItemPiles(doc(actorOrToken)?.actor ?? actorOrToken),
    /** GM: take over all the world's Item Piles merchants; returns a report per merchant. `{ force: true }`: redo. */
    convertAllItemPiles: options => (game.user.isGM ? convertAllItemPiles(options) : null),
    /** Put on the ground without dragging: one object of the character, a point of the scene, a quantity (the whole stack otherwise). */
    drop: (item, point, quantity) => requestDrop(item, point, quantity),
    /**
     * Give an item and / or coins of a character to another one, token to token: `{ item: id, quantity, coins: { gp: 5 } }`.
     * At the table: drag the item onto the other token. Resolves to what moved, null when refused.
     */
    give: (giver, receiver, what={}) => requestGive(doc(giver), doc(receiver), what),
    /** Drop coins of a character (actor or token) on the ground at a point of the viewed scene: `{ gp: 5, sp: 2 }`. */
    dropCoins: (actorOrToken, point, coins) => requestDropCoins(actorOf(actorOrToken), point, coins),
    /** Open a trade between one's character and another PC (actors, or tokens). Also: « Échanger » on right-click. */
    trade: (from, to) => startTrade(from?.actor ?? from, to?.actor ?? to),
    /** Is the « glisser un objet sur la carte » gesture active (`dropMode` setting)? */
    dropEnabled: () => dropEnabled(),
    /**
     * Raise a humanoid corpse (Small or Medium): kind "skeleton" or "zombie", caster = the caster's token
     * (owner of the undead; a player must possess it and be within 10 ft). `spell` ("animate-dead", "finger-of-death"):
     * that spell's rules (range, size). Casting the spell on the corpse does the same thing (engine, SPEC §3.4).
     */
    animate: (corpse, { kind, caster=null, spell=null }={}) => requestAnimate(doc(corpse), { kind, caster: doc(caster), spell }),
    raisable: (token, spell=null) => raisable(doc(token), spell),
    /** Opens a living NPC's pockets (pickpocketing). */
    openPockets: (token, thief) => openSource(pocketSource(doc(token)), doc(thief)),
    /** Attempt a theft without a window (tests): an object id, or "coins" for the purse. */
    steal: (token, thief, itemId) => requestSteal(pocketSource(doc(token)), doc(thief), itemId),
    /**
     * GM (0.21.0, issue #5): an NPC (token) tries to steal from a character (token) — hidden Sleight of Hand roll against their passive Perception.
     * `itemId`: id of an object of the character, "coins" (a handful from the purse) or "random" (default). `options`: `{ allowCombat, total }`
     * (a neighbouring module playing a thieving NPC in combat, a roll already made). Returns `{ ok, itemId, dc, total, what }`; `ok: null` = refused.
     */
    npcSteal: (thief, victim, itemId="random", options={}) => npcSteal({ thief: doc(thief), victim: doc(victim), itemId, ...options }),
    /** GM: open a character's pockets for a thieving NPC (the NPC goes there first if too far). */
    openVictimPockets: (victim, thief) => (game.user.isGM ? visitVictim(doc(victim), doc(thief)) : null),
    /** Stolen object? Returns the flag { from, fromUuid, place, time } or null. */
    stolen: item => item?.getFlag(MODULE_ID, "stolen") ?? null,
    /** Put an NPC on guard (Perception roll instead of passive), or take it off. */
    setAlert: (actorOrToken, alert=true) => {
      const actor = actorOrToken?.actor ?? actorOrToken;
      return alert ? actor.setFlag(MODULE_ID, "alert", true) : actor.unsetFlag(MODULE_ID, "alert");
    },
    /** Opens the search window of a dead token (TokenDocument or Token). */
    open: (token, looter) => openLoot(doc(token), doc(looter)),
    /** GM: set off a trap (« DAS · Piège » behaviour) now, as if someone were entering it. */
    // Like the GM's "Set off" entry, it also works on a trap masked from players (TRAPS.md, lot 1a review).
    fireTrap: behavior => (game.user.isGM ? gmFire(behavior) : null),
    /**
     * GM (lot 3c, TRP-07): create a trap with its three elements on a grid space — `{ point | cell, scene, level, actor, area, name, img }`
     * (`area`: `cell` / `one` / `two`, the world setting `trapArea` by default), or trap a container / door (`{ carrier, actor }`).
     * `hazard: true` (TRP-137): a hazard instead — one region (`area` around the space), visible to everyone, striking the creature that enters
     * or starts its turn inside, once per turn; `system: { disarmable: true }` for one that can be disarmed.
     * Resolves to `{ kind, behavior, trigger, effect, origin }`; null from a player's client, or when refused (the GM gets a warning
     * with the reason: an object already trapped, a scene of several levels with no level given…).
     */
    createTrap: options => (game.user.isGM ? createTrap(options).catch(err => {
      log.warn("create a trap:", err.message);
      ui.notifications.warn(err.message);
      return null;
    }) : null),
    /**
     * GM (lot 2): show the ambience image of an object — the behavior of a container or a trap zone, a door's wall, a token:
     * `{ mode: "screen"|"chat", users: [ids]|null, self }`. Resolves to how many players saw it; 0 from a player's client.
     */
    showHandout: (thing, options) => showHandout(doc(thing), options),
    /** « Fouiller les environs » for this character (token): hidden roll, the player only learns what they find (SPEC §3.12). */
    search: token => requestSearch(doc(token)),
    /** Use a "DAS · …" area (macro, scene, document) as by a click, for a character (token) or nobody. */
    useZone: (behavior, looter=null) => runZone(behavior, doc(looter)),
    /**
     * Operate a region (step 13) as by a click, for a character (token): its « DAS · Mécanisme » set for the click and the
     * traps it is the click trigger of (a booby-trapped lever). A spotted trap asks first.
     */
    actuate: (region, looter=null) => actuate(region?.region ?? region, doc(looter)),
    /** GM: put a mechanism back to its first position, without doing its actions. */
    resetMechanism: behavior => (game.user.isGM ? resetMechanism(behavior) : null),
    /** GM: create an area in the shape of a tile — `{ kind: "container"|"macro"|"scene"|"document", name, system }`. */
    tileToZone: (tile, options) => tileToZone(doc(tile), { openSheet: false, ...options }),
    /**
     * Players' deposit (2026-12-06): put an item and / or coins of a character (token) into a container (its region behavior):
     * `{ item: id, quantity, coins: { gp: 5 } }`. At the table: drag the item onto the open search window, or onto the container
     * on the map. Resolves to what went in, null when refused. Needs the world setting `playerDeposit` (and, in « marked » mode,
     * the container's « Players' deposit » box) for a player.
     */
    deposit: (behavior, depositor, what={}) => requestDeposit(containerSource(behavior), doc(depositor), what),
    /** Does this container (region behavior) take deposits from this client's user? */
    acceptsDeposit: behavior => acceptsDeposit(containerSource(behavior)),
    /** Opens a container (the « Conteneur » region behaviour). */
    openContainer: (behavior, looter) => openSource(containerSource(behavior), doc(looter)),
    /** What a dead token or a chest (actor) carries, as the window shows it. */
    view: tokenOrActor => lootView(doc(tokenOrActor)?.actor ?? tokenOrActor),
    isCorpse: token => corpseToken(doc(token)),
    /**
     * Share the coins of a corpse (token) or a container (behavior) between the party's characters, for a character (token;
     * a GM may give none). Resolves to `{ each, left, bonus, names }`, or null when refused.
     */
    shareCoins: (thing, looter=null) => {
      const d = doc(thing);
      return requestShareCoins((d?.documentName === "Token") ? corpseSource(d) : containerSource(d), doc(looter));
    },
    /** Take without a window (tests): { itemIds, coins }. */
    take: (corpse, looter, what) => requestTake(corpseSource(doc(corpse)), doc(looter), what),
    takeFromContainer: (behavior, looter, what) => requestTake(containerSource(behavior), doc(looter), what),
    /** Unlock: "key", "pick" (the player's thieves' tools check), "gm". */
    unlock: (behavior, looter, method) => requestUnlock(containerSource(behavior), doc(looter), method),
    /** Roll a corpse's treasure, or prepare a container, now (otherwise on first opening). */
    roll: token => ensureRolled(doc(token)),
    prepareContainer: behavior => ensureContainer(behavior),
    /** GM: create the generic container tables in the world (chest, barrel, crate…), without duplicates. */
    createTables: () => createGenericTables(),
    /**
     * Give an NPC their own loot table, rolled on top of their treasure (UUID of a RollTable; null to remove it).
     * Results: linked object, @UUID object link in the text (DMG magic item tables), otherwise « butin » object.
     */
    setTable: (actorOrToken, uuid) => {
      const actor = actorOrToken?.actor ?? actorOrToken;
      return uuid ? actor.setFlag(MODULE_ID, "table", uuid) : actor.unsetFlag(MODULE_ID, "table");
    },
    /**
     * Lot 2 — XP rewards: `open(id?)` (GM: the « Rewards » window), `records()`, `record(id)`, `preview(id)`, `award(id, { force })`,
     * `recordCombat(combat)`, `update(id, changes)`, `create()`, `remove(id)`, `count(token)`, `enabled()`.
     */
    rewards: rewardsApi,
    /**
     * Lot 3 — end-of-combat loot: `distribute(recordId, { mode, keepSpecial })` (GM), `heldBy(token)`, `enabled()`. The loot part
     * of a record is `record.loot` (see `rewards.records()`).
     */
    endLoot: endLootApi,
    routes: listRoutes,
    /** Test functions for the MCP connector (`call-module-api`, test world only): stand-ins that load runtime/testing.mjs on the first call (runtime/test-loader.mjs). */
    mcp: lazyTestApi
  };
});
