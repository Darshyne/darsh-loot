/**
 * Lot 4 (TRP-41, TRP-63, TRP-65): the three cards of the advanced view, in the order of events — Trigger, then Origin, then Effect
 * area —, each element described in words (core/trap-elements.mjs), its id folded, to copy (TRP-135: a trap keeps the elements it was
 * made with; they are edited on the scene from the row above, apps/trap-editor-scene.mjs). Also the trap's state (TRP-67).
 */
import { loc } from "../shared.mjs";
import { sourceTile } from "../adapter/trap-origin.mjs";
import { docName } from "../adapter/trap-group.mjs";
import { describeElement } from "../core/trap-elements.mjs";
import { strikesWithArea } from "../core/trap-attack-area.mjs";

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

/** TRP-129: the image of a source region, named beside it; empty when the origin is a tile, or has none. */
function imageName(uuid) {
  const origin = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  const tile = (origin?.documentName === "Region") ? sourceTile(origin) : null;
  return tile ? loc("TrapEditor.Element.Named", { name: docName(tile) }) : "";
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
  const card = (uuid, fallback) => ({ uuid: (onScene && uuid) || "", where: uuid ? described(uuid) : fallback });
  const ownRegion = () => (doc.region ? described(doc.region.uuid) : itself("fa-solid fa-draw-polygon", "TrapEditor.Element.ThisZone"));
  const containerName = doc.system?.label || doc.region?.name || "";

  let trigger;
  if ( kind === "zone" ) trigger = card((d.variant === "hazard") ? null : d.triggerRegion, ownRegion());   // lot 3d: a hazard has one area only
  else if ( kind === "container" ) trigger = card(null, itself("fa-solid fa-box-open", "TrapEditor.Element.TheContainer", { name: containerName }));
  else if ( kind === "door" ) trigger = card(null, itself("fa-solid fa-door-closed", "TrapEditor.Element.TheDoor"));
  else trigger = card(d.triggerRegion, itself("fa-solid fa-user", "TrapEditor.Element.TokenCells"));

  const noOrigin = ((kind === "token") && d.triggerRegion) ? itself("fa-solid fa-user", "TrapEditor.Element.TheToken")
    : itself("fa-solid fa-rotate-left", "TrapEditor.Element.NoOrigin");
  const origin = { ...card(d.source.uuid, noOrigin), image: onScene ? imageName(d.source.uuid) : "" };

  let area;
  if ( kind === "zone" ) area = card(null, ownRegion());
  else if ( strikesWithArea(d) ) area = card(null, itself("fa-solid fa-bolt", "TrapAttack.Card"));   // TRP-157
  else area = card(d.effectRegion, itself("fa-solid fa-user", ["container", "door"].includes(kind) ? "TrapEditor.Element.Opener"
    : (d.effectOn === "opener") ? "TrapToken.Choice.opener" : "TrapEditor.Element.TokenCells"));

  return { trigger, origin, area, state: stateContext(d) };
}

/** The trap's state (TRP-67): the last time it went off, in minutes of world time, read only. */
function stateContext(d) {
  if ( !Number.isFinite(d.triggeredAt) ) return { last: loc("TrapEditor.State.Never") };
  const minutes = Math.max(0, Math.round((game.time.worldTime - d.triggeredAt) / 60));
  return { last: loc("TrapEditor.State.Ago", { minutes }) };
}
