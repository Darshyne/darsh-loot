/**
 * « Tuile → zone » tool (SPEC §3.12): a button of the tile HUD (GM) creates a region in the shape of the tile's
 * image, carrying a "DAS · …" area (Container, Macro on click, To a scene, Open a document). Taken from
 * `coc7-dialogues` (scripts/tile-to-region.js). The region hugs the tile: the tile « dans la région » of a hidden
 * area and the highlight edging fall on the clickable zone.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { CONTAINER_TYPE } from "../adapter/container-behavior.mjs";
import { MACRO_ZONE, SCENE_ZONE, DOCUMENT_ZONE, MECHANISM_ZONE } from "../adapter/zone-behaviors.mjs";
import { tileShape } from "../adapter/tile-outline.mjs";
import { prettyName } from "../core/outline.mjs";
import { createdTrapRegion } from "../adapter/trap-origin.mjs";
import { fitsTile } from "../core/tile-link.mjs";
import { tileBounds } from "../core/shape-follow.mjs";
import { linkedTileId, noteTileChange, followTile, noteRegionChange, followRegion, noteTokenChange, followGroup } from "./follow.mjs";
import { promptTileZone } from "../apps/tile-zone-dialog.mjs";

/** The areas the tool can create, in the order of the list. */
const TYPES = [
  { kind: "container", id: CONTAINER_TYPE },
  { kind: "macro", id: MACRO_ZONE },
  { kind: "scene", id: SCENE_ZONE },
  { kind: "document", id: DOCUMENT_ZONE },
  // Step 13: a lever, a button — the tile is its own, its starting image is that of the « relevé » position.
  { kind: "mechanism", id: MECHANISM_ZONE }
];

/**
 * Creates a tile's area. `kind`: container | macro | scene | document; `system`: fields of the behaviour.
 * @param {TileDocument} tile
 * @returns {Promise<RegionDocument|null>}
 */
export async function tileToZone(tile, { kind="container", name="", system={}, openSheet=true }={}) {
  if ( !game.user.isGM ) return null;
  if ( !tile?.object || (tile.parent !== canvas.scene) ) {
    ui.notifications.warn(loc("TileZone.NotOnCanvas"));
    return null;
  }
  const type = TYPES.find(t => t.kind === kind);
  if ( !type ) throw new Error(`unknown zone type: ${kind}`);
  if ( kind === "mechanism" ) system = { tile: tile.uuid, imageOff: tile.texture?.src || null, ...system };
  const { points, traced } = tileShape(tile);
  name ||= prettyName(tile.texture?.src) || loc("TileZone.DefaultName");
  const typeName = game.i18n.localize(`TYPES.RegionBehavior.${type.id}`);
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{
    name,
    color: "#d6ba80",
    // Visible to the GM on the region layer only: players only see the tile.
    visibility: CONST.REGION_VISIBILITY.LAYER,
    shapes: [{ type: "polygon", points }],
    // Behaviour created with its region: a container's chest is born through the `createRegion` hook (runtime/containers.mjs).
    behaviors: [{ name: typeName, type: type.id, system: { label: name, ...system } }],
    // 0.15.5: the area and its tile go together — deleting one deletes the other.
    flags: { [MODULE_ID]: { tile: tile.id } }
  }]);
  ui.notifications.info(loc(traced ? "TileZone.Traced" : "TileZone.Rectangle", { name, type: typeName }));
  if ( openSheet ) region.behaviors.contents[0]?.sheet.render({ force: true });
  return region;
}

async function promptAndCreate(tile) {
  const choice = await promptTileZone({ types: TYPES, name: prettyName(tile.texture?.src) });
  if ( !choice ) return null;
  try { return await tileToZone(tile, choice); }
  catch(err) {
    log.warn("tile → zone:", err.message);
    ui.notifications.warn(loc("Notice.Refused", { reason: err.message }));
    return null;
  }
}

/** Button of the tile HUD (GM). In V14, `html` is an HTMLElement. */
function onRenderTileHUD(hud, html) {
  if ( !game.user.isGM ) return;
  const column = html.querySelector(".col.right");
  if ( !column || column.querySelector(".dlo-hud") ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon dlo-hud";
  button.dataset.tooltip = loc("TileZone.HudTooltip");
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = `<i class="fa-solid fa-draw-polygon" inert></i>`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    promptAndCreate(hud.document);
  });
  column.append(button);
}

/* -------------------------------------------- */
/*  Linked area and tile (0.15.5)               */
/* -------------------------------------------- */

const isActiveGM = () => game.users.activeGM?.isSelf === true;


/** A region that carries a DAS area (container, macro, scene, document, trap, hidden object…). */
const hasDasZone = region => region.behaviors.some(b => b.type?.startsWith(`${MODULE_ID}.`));

/**
 * On the GM side: a deleted region takes its tile with it. A container's chest follows its own rule (runtime/containers.mjs).
 * Lot 3a: a whole-trap deletion (`dloTrapDelete`, runtime/trap-delete.mjs) already says which tiles go; the cascade carries the option.
 */
async function onDeleteRegion(region, options) {
  if ( !isActiveGM() || options?.dloTrapDelete ) return;
  const id = linkedTileId(region);
  if ( id && region.parent?.tiles.has(id) ) await region.parent.deleteEmbeddedDocuments("Tile", [id], { dloTrapDelete: true });
}

/** On the GM side: a deleted tile takes the area linked to it. */
async function onDeleteTile(tile, options) {
  if ( !isActiveGM() || options?.dloTrapDelete ) return;
  const ids = tile.parent?.regions.filter(r => linkedTileId(r) === tile.id).map(r => r.id) ?? [];
  if ( ids.length ) await tile.parent.deleteEmbeddedDocuments("Region", ids, { dloTrapDelete: true });
}

/*
 * 2026-11-27, then lot 1a step 4 (OBJ-13, OBJ-46): the image and its zone follow each other both ways — moved, raised, sent
 * to another level, and the zone turns or scales with its image. The planner lives in runtime/follow.mjs.
 */

/**
 * On the GM side, on load: areas made from a tile before 0.15.5 had no link. A DAS region without a link receives
 * that of the only tile whose image it hugs (core/tile-link.mjs `fitsTile`); ambiguous or none: it stays without a link.
 */
async function linkOldZones() {
  for ( const scene of game.scenes ) {
    const linked = new Set(scene.regions.map(linkedTileId).filter(Boolean));
    const updates = [];
    for ( const region of scene.regions ) {
      // A region the creation tool made has no image of its own (TRP-124): a tile standing on it is a decoration.
      if ( linkedTileId(region) || !hasDasZone(region) || createdTrapRegion(region) ) continue;
      const bounds = region.bounds;
      const fits = scene.tiles.filter(t => !linked.has(t.id) && fitsTile(bounds, tileBounds(t._source)));
      if ( fits.length !== 1 ) continue;
      linked.add(fits[0].id);
      updates.push({ _id: region.id, [`flags.${MODULE_ID}.tile`]: fits[0].id });
    }
    if ( updates.length ) await scene.updateEmbeddedDocuments("Region", updates);
  }
}

export function registerTileZone() {
  route("renderTileHUD", "tile → zone button", onRenderTileHUD);
  route("deleteRegion", "zone and its tile", (region, options) => onDeleteRegion(region, options));
  route("deleteTile", "zone and its tile", (tile, options) => onDeleteTile(tile, options));
  route("preUpdateTile", "zone follows its tile", noteTileChange);
  route("updateTile", "zone follows its tile", followTile);
  route("preUpdateRegion", "tile follows its zone", noteRegionChange);
  route("updateRegion", "tile follows its zone", followRegion);
  route("preUpdateToken", "trap follows its token", noteTokenChange);   // a grouped trap's token takes its zones along (TRP-216)
  route("updateToken", "trap follows its token", (token, changes, options, userId) => followGroup(token, options, userId));
  if ( isActiveGM() ) linkOldZones().catch(err => log.warn("linking zones to their tiles:", err.message));
}
