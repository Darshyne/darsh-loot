/**
 * Creates the eight test scenes in the open world, and removes them. Runs in Foundry, on the active GM's client: as a macro (entry.mjs), or on
 * the bench. « Remove » deletes what carries the mark (`flags.darsh-loot.essai`), the fights on those scenes and the stores Loot made for their
 * chests; nothing else. Building removes first, and gives the same ids again: no duplicate.
 */
import { ACTORS, CORE, LANTERN, LOOT, MARK, PREFIX, ROPE, SQUARE, idOf } from "./kit.mjs";
import { DOOR_LAYOUTS } from "./layouts-doors.mjs";
import { LEVEL_LAYOUTS } from "./layouts-levels.mjs";
import { TABLE_LAYOUTS } from "./layouts-table.mjs";
import { DOOR_STEPS } from "./steps-doors.mjs";
import { LEVEL_STEPS } from "./steps-levels.mjs";
import { TABLE_STEPS } from "./steps-table.mjs";

export const LAYOUTS = [...DOOR_LAYOUTS, ...TABLE_LAYOUTS, ...LEVEL_LAYOUTS];
export const STEPS = [...DOOR_STEPS, ...TABLE_STEPS, ...LEVEL_STEPS];
const FOLDER = "DAS · Essai";
const FOLDER_TYPES = ["Scene", "Actor", "Item", "JournalEntry"];

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, ms=10000) {
  for ( const end = Date.now() + ms; Date.now() < end; await pause(100) ) { const got = await test(); if ( got ) return got; }
  return null;
}
const marked = collection => collection.filter(doc => doc.getFlag(LOOT, "essai") === true);
const essaiFolder = type => idOf(`folder ${type}`);

/* ---- removing ---- */

/** Shows another scene first: Foundry must not delete the one on screen. */
async function leave(scenes) {
  if ( !scenes.some(s => s.id === canvas.scene?.id) ) return;
  const other = game.scenes.find(s => s.active && !scenes.includes(s)) ?? game.scenes.find(s => !scenes.includes(s));
  if ( !other ) return;
  await other.view();
  await waitFor(() => (canvas.scene?.id === other.id) && canvas.ready, 20000);
}

export async function removeEssai() {
  const scenes = marked(game.scenes), gone = new Set(scenes.map(s => s.id));
  await leave(scenes);
  const stores = game.actors.filter(a => gone.has((a.getFlag(LOOT, "containerOf") ?? "").split(".")[1]));
  const fights = game.combats.filter(c => gone.has(c.scene?.id));
  const removed = { scenes: scenes.length, fights: fights.length, stores: stores.length };
  await Combat.implementation.deleteDocuments(fights.map(d => d.id));
  await Scene.implementation.deleteDocuments([...gone]);
  // A chest that goes takes its store along: only those still there.
  await pause(500);
  const actors = [...marked(game.actors), ...stores].filter(a => game.actors.has(a.id));
  removed.actors = actors.length;
  await Actor.implementation.deleteDocuments(actors.map(d => d.id));
  for ( const [Doc, collection, key] of [[Item, game.items, "items"], [JournalEntry, game.journal, "journals"]] ) {
    const list = marked(collection);
    removed[key] = list.length;
    await Doc.implementation.deleteDocuments(list.map(d => d.id));
  }
  // Last, and only the folders: whatever someone put in one of them goes up a level, it is not deleted.
  const folders = marked(game.folders);
  removed.folders = folders.length;
  await Folder.implementation.deleteDocuments(folders.map(f => f.id));
  return removed;
}

/* ---- creating ---- */

/** Who plays a step, as the reader sees it. */
export const whoText = who => (who === "J") ? "Joueur" : "MJ";

function journalHtml(sheet) {
  const esc = foundry.utils.escapeHTML, line = s => `<li><p><strong>${whoText(s.who)}.</strong> `
    + `${s.set ? `<em>Réglage — ${esc(s.set)}</em> ` : ""}${esc(s.do)}</p><p>→ ${esc(s.see)}</p></li>`;
  return `<p>${esc(sheet.checks)}</p><p>${esc(sheet.need)}</p>${sheet.before ? `<p><strong>Avant de commencer.</strong> ${esc(sheet.before)}</p>` : ""}<ol>${sheet.steps.map(line).join("")}</ol>`;
}

/* The floors (V14 levels) of a scene that has them. A thing without `level` is on every floor; a token must be on one. */
const levelId = key => idOf(`level ${key}`);
const floorOf = (layout, thing) => layout.levels?.find(l => l.key === thing.level) ?? null;
/** What a wall, a tile or a drawing of that floor carries. */
const onFloor = (floor, wall=false) => floor ? { levels: [levelId(floor.key)], ...(wall ? {} : { elevation: floor.bottom }) } : {};
const levelsData = layout => layout.levels ? { initialLevel: levelId(layout.levels[0].key), levels: layout.levels.map((l, i) => ({ _id: levelId(l.key), name: l.name, sort: i * 1000, elevation: { bottom: l.bottom, top: l.top }, background: { color: l.color } })) } : {};

const text = (string, x, y, width, more={}) => ({ x, y, shape: { type: "r", width, height: 34 }, fillType: 1, fillColor: "#1d2b2f", fillAlpha: 0.85, strokeWidth: 2, strokeColor: "#e8d9b0",
  strokeAlpha: 1, text: string, fontSize: 20, textColor: "#ffffff", textAlpha: 1, interface: true, locked: true, ...more });
const spotDrawing = (s, floor) => text(`${s.steps}  ${s.text}`, (s.col * SQUARE) + 4, (s.row * SQUARE) + 60, 40 + (11 * (s.steps.length + s.text.length)), onFloor(floor));

/** The walls and the places of the scene drawn on its floor: without a map picture, nothing else shows them. A secret door is drawn as wall. */
const painted = (x, y, width, height, more) => ({ x, y, shape: { type: "r", width, height }, strokeWidth: 0, locked: true, sort: -10, ...more });
const secret = r => (r.behaviors ?? []).some(b => b.system.hidden?.enabled && !b.system.hidden.found);   // the frame of a secret place: the GM's only
function floorDrawings(layout) {
  const walls = (layout.walls ?? []).filter(w => w.door !== 1).map(({ c: [x1, y1, x2, y2], ...w }) => painted(x1 - 5, y1 - 5, x2 - x1 + 10, y2 - y1 + 10, { fillType: 1, fillColor: "#22272b", fillAlpha: 1, ...onFloor(floorOf(layout, w)) }));
  const places = [...(layout.regions ?? []), ...(layout.marks ?? [])].map(r => painted(r.col * SQUARE, r.row * SQUARE, SQUARE, SQUARE, { fillType: 1, fillColor: "#d9c58b", fillAlpha: 0.25, strokeWidth: 3, strokeColor: "#d9c58b", strokeAlpha: 0.8, hidden: (r.hide === true) || secret(r), ...onFloor(floorOf(layout, r)) }));
  return [...walls, ...places];
}

function tokenData(t, layout) {
  const { key, actor, col, row, hide, dead, flags, level, ...own } = t, floor = floorOf(layout, t);
  const spec = ACTORS[actor], proto = foundry.utils.deepClone(spec.prototypeToken);
  const inset = (proto.width < 1) ? SQUARE / 4 : 0;
  return { ...proto, ...(floor ? { level: levelId(floor.key), elevation: floor.bottom } : {}), ...own, _id: idOf(`token ${layout.key} ${key}`), actorId: idOf(`actor ${actor}`), x: (col * SQUARE) + inset, y: (row * SQUARE) + inset, hidden: hide === true,
    flags: { ...foundry.utils.deepClone(MARK), ...(flags ?? {}) } };
}

function sceneData(layout, sheet, index, players) {
  const id = idOf(`scene ${layout.key}`);
  return { _id: id, name: `${PREFIX}${sheet.title}`, folder: essaiFolder("Scene"), sort: (index + 1) * 1000, navigation: true, navOrder: index, width: layout.cols * SQUARE, height: layout.rows * SQUARE,
    padding: 0, backgroundColor: "#4a5a55", grid: { size: SQUARE, distance: 5, units: "ft" }, tokenVision: false, fog: { exploration: false },
    environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: players ? 2 : 0 }, flags: MARK, ...levelsData(layout),
    walls: (layout.walls ?? []).map(({ key, level, ...w }) => ({ ...w, ...onFloor(floorOf(layout, { level }), true), _id: idOf(`wall ${key}`) })),
    drawings: [...floorDrawings(layout), text(`${PREFIX}${sheet.title}`, 110, 12, 640, { fontSize: 28, shape: { type: "r", width: 640, height: 44 } }), ...layout.spots.map(s => spotDrawing(s, floorOf(layout, s)))],
    notes: [{ entryId: idOf(`journal ${layout.key}`), x: 50, y: 40, iconSize: 48, texture: { src: "icons/svg/book.svg" }, text: "Étapes (MJ)", fontSize: 20 }] };
}

async function makeFolders() {
  await Folder.implementation.createDocuments(FOLDER_TYPES.map(type => ({ _id: essaiFolder(type), name: FOLDER, type, sorting: "m", color: "#8c6d1f", flags: MARK })), { keepId: true });
}

/** The Mage's spells, from dnd5e's own free rules pack: Flaming Sphere (and its scroll) and Magic Missile. Without the pack, their steps are not playable. */
async function giveSpells() {
  const pack = game.packs.get("dnd5e.spells24"), index = pack ? await pack.getIndex({ fields: ["system.identifier"] }) : [], mage = game.actors.get(idOf("actor mage"));
  const [sphere, missile] = await Promise.all(["flaming-sphere", "magic-missile"].map(id => { const entry = index.find(e => e.system?.identifier === id); return entry ? pack.getDocument(entry._id) : null; }));
  if ( !sphere || !missile || !mage ) return false;
  const scroll = await Item.implementation.createScrollFromSpell(sphere, {}, { dialog: false });
  const known = [sphere, missile].map(s => { const data = s.toObject(); data.system.prepared = 1; return data; });
  await mage.createEmbeddedDocuments("Item", [scroll.toObject?.() ?? scroll, ...known]);
  await mage.update({ "system.spells.spell1.value": mage.system.spells.spell1?.max || 4, "system.spells.spell2.value": mage.system.spells.spell2?.max || 3 });
  return true;
}

async function makeActors(playerId) {
  await Actor.implementation.createDocuments(Object.entries(ACTORS).map(([key, { player, ...data }]) => ({ ...foundry.utils.deepClone(data), _id: idOf(`actor ${key}`), folder: essaiFolder("Actor"),
    ownership: { default: 0, ...((player && playerId) ? { [playerId]: 3 } : {}) } })), { keepId: true });
  await Item.implementation.create({ ...ROPE, _id: idOf("item rope"), folder: essaiFolder("Item") }, { keepId: true });
}

/** The regions once the scene exists: Loot makes a chest's store when it hears its region being created. */
async function makeRegions(scene, layout) {
  if ( !layout.regions?.length ) return;
  const at = r => ({ x: r.col * SQUARE, y: r.row * SQUARE, width: SQUARE, height: SQUARE });
  const band = floor => floor ? { levels: [levelId(floor.key)], elevation: { bottom: floor.bottom, top: floor.top } } : layout.levels ? { levels: layout.levels.map(l => levelId(l.key)) } : {};
  const pictured = layout.regions.filter(r => r.img), middle = r => ({ ...at(r), x: (r.col + 0.5) * SQUARE, y: (r.row + 0.5) * SQUARE });   // V14: a tile's x, y is its middle
  await scene.createEmbeddedDocuments("Tile", pictured.map(r => ({ _id: idOf(`tile ${r.key}`), ...middle(r), texture: { src: r.img }, hidden: r.hide, ...onFloor(floorOf(layout, r)) })), { keepId: true });
  await scene.createEmbeddedDocuments("Region", layout.regions.map(r => ({ _id: idOf(`region ${r.key}`), name: r.name, hidden: r.hide, shapes: [{ type: "rectangle", ...at(r) }], ...band(floorOf(layout, r)),
    flags: { [LOOT]: { essai: true, ...(r.img ? { tile: idOf(`tile ${r.key}`) } : {}) } }, behaviors: r.behaviors })), { keepId: true });
  for ( const r of layout.regions ) {
    const behavior = scene.regions.get(idOf(`region ${r.key}`)).behaviors.contents[0];
    if ( behavior.type === `${LOOT}.container` ) {
      const store = await waitFor(() => behavior.system.actor && fromUuidSync(behavior.system.actor, { strict: false }));
      if ( store ) await store.createEmbeddedDocuments("Item", [LANTERN]);
    }
    if ( behavior.system.variant === "hazard" ) await game.modules.get(LOOT).api.mcp.hazardSet({ uuid: behavior.uuid });
  }
}

async function makeCorpses(scene, layout) {
  for ( const t of layout.tokens.filter(t => t.dead) ) {
    const actor = scene.tokens.get(idOf(`token ${layout.key} ${t.key}`)).actor;
    await actor.update({ "system.attributes.hp.value": 0 });
    if ( !(await waitFor(() => actor.statuses.has("dead"), 4000)) ) await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  }
}

/** Loot drops on the scene on screen only. */
async function makePiles(scene, layout) {
  if ( !layout.piles?.length ) return;
  await scene.view();
  if ( !(await waitFor(() => (canvas.scene?.id === scene.id) && canvas.ready, 20000)) ) throw new Error(`« ${scene.name} » ne s'affiche pas`);
  for ( const [col, row] of layout.piles ) await game.modules.get(LOOT).api.mcp.groundDrop({ itemUuid: `Item.${idOf("item rope")}`, x: (col + 0.5) * SQUARE, y: (row + 0.5) * SQUARE });
  await pause(2000);   // the drop's animation ends on its own scene: another one viewed too soon breaks it (Loot's drop-fx)
}

async function makeFight(scene, layout) {
  if ( !layout.initiative ) return;
  const combat = await Combat.implementation.create({ scene: scene.id, flags: MARK });
  await combat.createEmbeddedDocuments("Combatant", Object.entries(layout.initiative).map(([key, initiative]) => {
    const token = scene.tokens.get(idOf(`token ${layout.key} ${key}`));
    return { tokenId: token.id, sceneId: scene.id, actorId: token.actorId, initiative };
  }));
}

const journalData = (sheet, i) => ({ _id: idOf(`journal ${sheet.key}`), name: `${PREFIX}${i + 1}. ${sheet.title}`, folder: essaiFolder("JournalEntry"),
  sort: (i + 1) * 1000, ownership: { default: 0 }, flags: MARK, pages: [{ name: sheet.title, type: "text", text: { format: 1, content: journalHtml(sheet) } }] });

async function makeScene(layout, i) {
  const sheet = STEPS.find(s => s.key === layout.key);
  const scene = await Scene.implementation.create(sceneData(layout, sheet, i, sheet.steps.some(s => s.who === "J")), { keepId: true, keepEmbeddedIds: true });
  await scene.createEmbeddedDocuments("Token", layout.tokens.map(t => tokenData(t, layout)), { keepId: true });
  await makeRegions(scene, layout);
  await makeCorpses(scene, layout);
  await makePiles(scene, layout);
  await makeFight(scene, layout);
  return { key: layout.key, id: scene.id, name: scene.name };
}

/** One scene more, where the others are already: they are left as they stand. Not from the macro's window: tools only. */
export async function addScene(key) {
  const i = LAYOUTS.findIndex(l => l.key === key);
  if ( (i < 0) || game.scenes.has(idOf(`scene ${key}`)) ) throw new Error(`« ${key} » is unknown, or already there`);
  if ( !LAYOUTS[i].tokens.every(t => game.actors.has(idOf(`actor ${t.actor}`))) ) throw new Error("the test actors are not there: build everything");
  if ( !game.journal.has(idOf(`journal ${key}`)) ) await JournalEntry.implementation.createDocuments([journalData(STEPS[i], i)], { keepId: true });
  return makeScene(LAYOUTS[i], i);
}

/** @param {{playerId?: string|null}} options   Who owns the player's characters. */
export async function buildEssai({ playerId=null }={}) {
  const removed = await removeEssai(), home = canvas.scene?.id ?? null;
  await makeFolders();
  await makeActors(playerId);
  const spells = await giveSpells();
  await JournalEntry.implementation.createDocuments(STEPS.map(journalData), { keepId: true });
  const scenes = [];
  for ( const [i, layout] of LAYOUTS.entries() ) scenes.push(await makeScene(layout, i));
  if ( home && (canvas.scene?.id !== home) ) await game.scenes.get(home)?.view();
  return { removed, scenes, spells };
}

/** The settings the protocol starts from and this world has otherwise: told, never changed. */
export function settingsToTell() {
  const expected = [[CORE, "doorReach", true, "Portes : seulement de près"], [CORE, "sharedSpaceProne", true, "À terre dans l'espace d'une autre créature"], [CORE, "menuPortraits", true, "Portraits des éléments superposés"],
    [CORE, "actorMenuGesture", "right", "Ouverture du menu DAS (attendu : « Clic droit »)"], [CORE, "createOnCanvasButton", true, "Bouton « Créer sur la scène » dans la barre du MJ"], [LOOT, "searchMerge", true, "Une seule fouille"]];
  return expected.filter(([module, key, value]) => game.settings.settings.has(`${module}.${key}`) && (game.settings.get(module, key) !== value)).map(e => e[3]);
}
