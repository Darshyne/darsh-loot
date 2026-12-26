/**
 * Lot 4 (TRP-41, TRP-63, TRP-65): the three cards of the advanced view, in the order of events — Trigger, then Origin, then Effect
 * area —, each element described in words (core/trap-elements.mjs) beside « Pick on the scene » / « None », its id folded. Also the
 * trap's state (TRP-67). Read from the window's draft only: what « Pick on the scene » chose shows before anything is saved.
 */
import { loc } from "../shared.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { docName } from "../adapter/trap-group.mjs";
import { describeElement, ELEMENT_TYPES } from "../core/trap-elements.mjs";

const ICONS = { Region: "fa-solid fa-draw-polygon", Tile: "fa-solid fa-image", Token: "fa-solid fa-user", Wall: "fa-solid fa-door-closed" };
const KIND_LABEL = { Region: "TrapEditor.Element.Region", Tile: "TrapEditor.Element.Tile", Token: "TrapEditor.Element.Token" };

/** A scene document in words: `{ icon, lead, name, details }`, or a « missing » line for an id that leads nowhere. */
function described(uuid) {
  const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  if ( !doc ) return { icon: "fa-solid fa-triangle-exclamation", lead: loc("TrapEditor.Element.Missing"), name: "", details: "" };
  const scene = doc.parent;
  const box = (doc.documentName === "Region") ? doc.bounds
    : (doc.documentName === "Token") ? { width: doc.width * (scene?.grid.size ?? 0), height: doc.height * (scene?.grid.size ?? 0) }
    : { width: doc.width, height: doc.height };
  const levelIds = (doc.documentName === "Token") ? [doc.level] : [...(doc.levels ?? [])];
  const d = describeElement({ type: doc.documentName, name: doc.name ?? "", width: box?.width, height: box?.height,
    gridSize: scene?.grid?.size ?? 0, levels: levelIds.map(id => scene?.levels?.get?.(id)?.name).filter(Boolean) });
  const size = d.cells ? ((d.cells.w === 1) && (d.cells.h === 1) ? loc("TrapEditor.Element.OneCell") : loc("TrapEditor.Element.Cells", d.cells)) : "";
  return { icon: ICONS[d.type] ?? "fa-solid fa-location-dot", lead: loc(KIND_LABEL[d.type] ?? "TrapEditor.Element.Region"),
    name: d.name ? loc("TrapEditor.Element.Named", { name: d.name }) : "", details: [size, d.level].filter(Boolean).join(" · ") };
}

/** « Edit on the scene » (TRP-41): a region or a tile of this scene only. */
function editable(uuid) {
  const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  return (["Region", "Tile"].includes(doc?.documentName) && doc.object) ? uuid : "";
}

/** TRP-129: the image of a source region, named beside it, with « Move the image »; null when the origin is a tile, or has none. */
function imageLine(uuid) {
  const origin = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  const tile = (origin?.documentName === "Region") ? sourceTile(origin) : null;
  return tile ? { uuid: editable(tile.uuid), name: loc("TrapEditor.Element.Named", { name: docName(tile) }) } : null;
}

/** A line saying the element is the carrier itself, or nothing set. */
const itself = (icon, key, data) => ({ icon, lead: "", name: loc(key, data), details: "" });

/**
 * The three cards.
 * @param {object} app  the window (its `carrier`, `draft`)
 */
export function cardsContext(app) {
  const { kind, doc } = app.carrier;
  const d = app.draft;
  const onScene = kind !== "prototype";
  const card = (path, uuid, fallback, { pick=false, clear=false, types=[], edit=null }={}) => ({
    path, uuid: uuid ?? "", where: uuid ? described(uuid) : fallback,
    pick: onScene && pick, clear: onScene && clear && !!uuid, types: types.join(","), showId: onScene && !!path,
    edit: onScene ? editable(uuid ?? edit) : ""
  });
  const ownRegion = () => (doc.region ? described(doc.region.uuid) : itself("fa-solid fa-draw-polygon", "TrapEditor.Element.ThisZone"));
  const containerName = doc.system?.label || doc.region?.name || "";

  let trigger;
  const own = (kind === "zone") ? doc.region?.uuid : null;
  if ( (kind === "zone") && (d.variant === "hazard") ) trigger = card(null, null, ownRegion(), { edit: own });   // lot 3d: one area only
  else if ( kind === "zone" ) trigger = card("triggerRegion", d.triggerRegion, ownRegion(), { pick: true, clear: true, types: ELEMENT_TYPES.trigger, edit: own });
  else if ( kind === "container" ) trigger = card(null, null, itself("fa-solid fa-box-open", "TrapEditor.Element.TheContainer", { name: containerName }));
  else if ( kind === "door" ) trigger = card(null, null, itself("fa-solid fa-door-closed", "TrapEditor.Element.TheDoor"));
  else trigger = card(onScene ? "triggerRegion" : null, d.triggerRegion, itself("fa-solid fa-user", "TrapEditor.Element.TokenCells"),
    { pick: true, clear: true, types: ELEMENT_TYPES.trigger });

  const noOrigin = ((kind === "token") && d.triggerRegion) ? itself("fa-solid fa-user", "TrapEditor.Element.TheToken")
    : itself("fa-solid fa-rotate-left", "TrapEditor.Element.NoOrigin");
  const origin = card(onScene ? "source.uuid" : null, d.source.uuid, noOrigin, { pick: true, clear: true, types: ELEMENT_TYPES.origin });
  if ( onScene ) origin.image = imageLine(d.source.uuid);

  let area;
  if ( kind === "zone" ) area = card(null, null, ownRegion(), { edit: own });
  else if ( ["container", "door"].includes(kind) ) area = card("effectRegion", d.effectRegion, itself("fa-solid fa-user", "TrapEditor.Element.Opener"),
    { pick: true, clear: true, types: ELEMENT_TYPES.area });
  else area = card(onScene ? "effectRegion" : null, d.effectRegion, itself("fa-solid fa-user", "TrapEditor.Element.TokenCells"),
    { pick: true, clear: true, types: ELEMENT_TYPES.area });

  return { trigger, origin, area, state: stateContext(d) };
}

/** The trap's state (TRP-67): the last time it went off, in minutes of world time, read only. */
function stateContext(d) {
  if ( !Number.isFinite(d.triggeredAt) ) return { last: loc("TrapEditor.State.Never") };
  const minutes = Math.max(0, Math.round((game.time.worldTime - d.triggeredAt) / 60));
  return { last: loc("TrapEditor.State.Ago", { minutes }) };
}
