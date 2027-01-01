/**
 * Lot 3a (TRP-09, TRP-10, TRP-50, TRP-51, TRP-83): a trap is one block — its carrier, trigger, effect area and origin. Pure rules, no
 * Foundry: the group of each trap is **computed** from the links its carrier already holds (adapter/trap-group.mjs reads them through
 * the trap handle), so nothing new is written on existing traps and nothing is migrated.
 *
 * An element: `{ uuid, documentName, name, roles, parent?, keep? }`
 * - roles: "carrier" (what holds the settings: a trap behavior, a container behavior, a door, a trap token), "trigger", "effect",
 *   "origin", "image" (the tile a trigger or effect region was made from, lot 1 link);
 * - parent: for a region behavior, the uuid of its region;
 * - keep: "container" or "door" — a trapped container (its region, behavior, tile) or a door is never deleted with its trap (TRP-10).
 * A trap: `{ uuid, kind, name, elements }` — `uuid` is its carrier's.
 */

export const ROLES = Object.freeze(["carrier", "trigger", "effect", "origin", "image"]);

/**
 * The elements of one trap, without duplicates: on a zone the carrier's region is also the effect area, a container is carrier and
 * trigger, a token alone is trigger and effect area through its own region. Entries without a uuid are dropped.
 * @param {{ role: string, uuid: string|null, documentName: string, name?: string, parent?: string, keep?: string }[]} raw
 */
export function trapElements(raw=[]) {
  const byUuid = new Map();
  for ( const e of raw ) {
    if ( !e?.uuid || !ROLES.includes(e.role) ) continue;
    const known = byUuid.get(e.uuid);
    if ( known ) {
      if ( !known.roles.includes(e.role) ) known.roles.push(e.role);
      known.keep ||= e.keep ?? null;
      continue;
    }
    byUuid.set(e.uuid, { uuid: e.uuid, documentName: e.documentName, name: e.name ?? "", roles: [e.role],
      parent: e.parent ?? null, keep: e.keep ?? null });
  }
  return [...byUuid.values()];
}

/**
 * Which traps use each element: `Map(uuid → [{ trap, roles }])`. An element listed under two traps is shared.
 * @param {{ uuid: string, elements: object[] }[]} traps
 */
export function elementIndex(traps=[]) {
  const index = new Map();
  for ( const t of traps ) {
    for ( const e of t.elements ?? [] ) {
      if ( !index.has(e.uuid) ) index.set(e.uuid, []);
      index.get(e.uuid).push({ trap: t.uuid, roles: [...e.roles] });
    }
  }
  return index;
}

/** The traps (their uuids) that one of these documents belongs to. */
export function trapsTouching(starts=[], index=new Map()) {
  const out = new Set();
  for ( const uuid of starts ) for ( const entry of index.get(uuid) ?? [] ) out.add(entry.trap);
  return out;
}

/**
 * What deleting these documents does to the traps they belong to (TRP-09): every trap touched goes as a whole, but
 * - the documents the GM deletes always go;
 * - a trapped container or door is never deleted: only its trap is turned off (`disable`), TRP-10; so is a trap token kept because
 *   another trap uses it (its origin): the token stays, its trap is turned off;
 * - an element another trap also uses, or that something else uses (a mechanism names it, its region carries another zone), stays,
 *   and the other keeps it (TRP-83);
 * - a carrier that a mechanism names still goes (it *is* the trap): the mechanism is listed in `warn`;
 * - a behavior whose region goes is not listed apart (it goes with its region).
 * `whole`: traps deleted as such (the GM's « Delete the trap » entry), with no document named: a container or a door then only loses
 * its trap.
 * @param {{ starts?: string[], whole?: string[], traps: object[], others?: Map<string, { uuid: string, name: string }[]> }} input
 *   others: per element uuid, what uses it outside the traps (a mechanism, another zone on its region, a region made from this
 *   tile). A user that is itself an element of a touched trap does not count: it is part of the same block.
 * @returns {{ traps: object[], remove: object[], disable: object[], kept: object[], warn: object[] }|null}  null: no trap touched.
 */
export function deletionPlan({ starts=[], whole=[], traps=[], others=new Map() }={}) {
  const index = elementIndex(traps);
  const byUuid = new Map(traps.map(t => [t.uuid, t]));
  const touched = new Set([...trapsTouching(starts, index), ...whole.filter(u => byUuid.has(u))]);
  if ( !touched.size ) return null;
  const nameOf = uuid => byUuid.get(uuid)?.name || "";
  const startSet = new Set(starts);
  const inBlock = new Set([...touched].flatMap(t => byUuid.get(t).elements.map(e => e.uuid)));
  // The GM deletes the container itself (its region or its tile, which go together): all of it goes, its trap with it.
  const going = new Set([...touched].filter(t => byUuid.get(t).elements.some(e => (e.keep === "container") && startSet.has(e.uuid)
    && ["Region", "Tile"].includes(e.documentName))));
  const keepOf = (e, trapUuid) => (going.has(trapUuid) ? null : e.keep);
  // A user inside the block counts as gone only if it goes itself: decide again until no kept element keeps another (the region a
  // chest keeps also keeps the tile it was made from).
  let keptIds = new Set();
  let decided;
  let warn;
  for ( ;; ) {
    ({ decided, warn } = decideElements({ touched, byUuid, index, others, startSet, inBlock, keptIds, keepOf, nameOf }));
    const next = new Set([...decided.values()].filter(d => !d.go).map(d => d.e.uuid));
    if ( next.size === keptIds.size ) break;
    keptIds = next;
  }
  const removed = new Set([...decided.values()].filter(d => d.go).map(d => d.e.uuid));
  const remove = [...decided.values()].filter(d => d.go && !(d.e.parent && removed.has(d.e.parent))).map(d => pick(d.e));
  const kept = [...decided.values()].filter(d => !d.go).map(d => ({ ...pick(d.e), reason: d.reason, by: d.by }));
  const disable = [];
  for ( const trapUuid of touched ) {
    const t = byUuid.get(trapUuid);
    if ( !["container", "door", "token"].includes(t.kind) ) continue;
    const carrier = t.elements.find(e => e.roles.includes("carrier"));
    if ( !carrier || removed.has(carrier.uuid) || (carrier.parent && removed.has(carrier.parent)) ) continue;
    disable.push({ uuid: t.uuid, kind: t.kind, name: t.name });
  }
  return { traps: [...touched].map(u => ({ uuid: u, kind: byUuid.get(u).kind, name: nameOf(u) })), remove, disable, kept, warn };
}

/** One pass of `deletionPlan`: each element of the touched traps goes or stays; `keptIds`: block elements already known to stay. */
function decideElements({ touched, byUuid, index, others, startSet, inBlock, keptIds, keepOf, nameOf }) {
  const decided = new Map();
  const warn = [];
  for ( const trapUuid of touched ) {
    for ( const e of byUuid.get(trapUuid).elements ) {
      if ( decided.has(e.uuid) ) continue;
      const users = (others.get(e.uuid) ?? []).filter(u => !inBlock.has(u.uuid) || keptIds.has(u.uuid)).map(u => u.name);
      const sharedWith = (index.get(e.uuid) ?? []).map(x => x.trap).filter(t => !touched.has(t));
      let verdict;
      if ( startSet.has(e.uuid) ) verdict = { go: true };
      else if ( keepOf(e, trapUuid) ) verdict = { go: false, reason: e.keep, by: [] };
      else if ( sharedWith.length ) verdict = { go: false, reason: "shared", by: sharedWith.map(nameOf) };
      else if ( users.length && !e.roles.includes("carrier") ) verdict = { go: false, reason: "used", by: [...users] };
      else verdict = { go: true };
      if ( verdict.go && users.length ) warn.push({ ...pick(e), by: [...users] });
      decided.set(e.uuid, { e, ...verdict });
    }
  }
  return { decided, warn };
}

const pick = e => ({ uuid: e.uuid, documentName: e.documentName, name: e.name, roles: [...e.roles], parent: e.parent ?? null });

/** The order in which deleted documents are recreated: regions, then tiles, tokens, walls, and behaviors last (their region exists). */
export const RESTORE_ORDER = Object.freeze(["Region", "Tile", "Token", "Wall", "RegionBehavior"]);

/** How long the « Restore the trap » button works (TRP-84). */
export const RESTORE_MS = 10 * 60 * 1000;

/** The four carriers, and why an element is kept: what the GM's confirmation names (apps/trap-delete-dialog.mjs). */
export const TRAP_KINDS = Object.freeze(["zone", "container", "door", "token"]);
export const KEEP_REASONS = Object.freeze(["container", "door", "shared", "used"]);

/* -------------------------------------------- */
/*  Lot 3b: the follow graph (TRP-08, TRP-12)   */
/* -------------------------------------------- */

/** Ties `a` and `b` in an undirected graph `Map(uuid → Set(uuid))`. */
export function addEdge(edges, a, b) {
  if ( !a || !b || (a === b) ) return;
  if ( !edges.has(a) ) edges.set(a, new Set());
  if ( !edges.has(b) ) edges.set(b, new Set());
  edges.get(a).add(b);
  edges.get(b).add(a);
}

/** Ties `b` to `a` one way: `b` follows `a`, never the other way. */
export function addLead(edges, a, b) {
  if ( !a || !b || (a === b) ) return;
  if ( !edges.has(a) ) edges.set(a, new Set());
  edges.get(a).add(b);
}

/**
 * TRP-216, TRP-219: the element that takes the others along — a trap token, a trapped container's region, the source placed for a trapped
 * door (the door itself never moves). Null for a trap made of zones only (TRP-221), or for a door without a source.
 * @param {{ kind?: string, elements: object[] }} trap
 * @returns {string|null}
 */
export function leaderOf({ kind, elements=[] }) {
  const role = { token: "carrier", container: "carrier", door: "origin" }[kind];
  const leader = role && elements.find(e => e.roles.includes(role) && (e.documentName !== "Wall"));
  return leader ? (leader.parent ?? leader.uuid) : null;
}

/** Whether a trap has an effect area that follows its leader: what « Group » says of a chest or a door (TRP-224). */
export function areaFollows(trap) {
  const leader = leaderOf(trap);
  return !!leader && (trap.elements ?? []).some(e => e.roles.includes("effect") && ((e.parent ?? e.uuid) !== leader));
}

/**
 * The follow graph of the traps. Lot 2 (owner, 2027-01-01): the leader of a trap (`leaderOf`) takes its zones along, a zone takes nothing.
 * A trap of zones only has no leader: its elements stay tied both ways, as before (TRP-221). The squares of a trap token (`own`, its own
 * region) are the token: tied both ways too. A behavior stands for its region (`parent`); a wall is never in it — a trapped door never
 * moves (TRP-85).
 * `onlyLinked`: a move follows locked traps only (TRP-08); a change of level follows every trap, locked or not (TRP-12) — except a
 * trap token's ungrouped zones (`free`, TRP-145), which stay where they are whatever the token does.
 * @param {{ kind?: string, linked?: boolean, free?: boolean, own?: string|null, elements: object[] }[]} traps
 * @returns {Map<string, Set<string>>}
 */
export function trapEdges(traps=[], { onlyLinked=true, edges=new Map() }={}) {
  for ( const t of traps ) {
    if ( (t.linked === false) && (onlyLinked || t.free) ) continue;
    const nodes = [...new Set((t.elements ?? []).filter(e => e.documentName !== "Wall").map(e => e.parent ?? e.uuid))];
    const leader = leaderOf(t);
    if ( leader ) for ( const node of nodes ) ((node === t.own) ? addEdge : addLead)(edges, leader, node);
    else if ( t.kind !== "door" ) for ( const node of nodes.slice(1) ) addEdge(edges, nodes[0], node);
  }
  return edges;
}

/**
 * What follows the documents moved together (`starts`, in order): every document reached through the graph, once, with the start it
 * follows (the first start that reaches it). The starts themselves are never in it — a multi-selection drag moves each element once —
 * and the walk keeps what it has seen: no loop.
 * @returns {Map<string, string>}  target uuid → start uuid
 */
export function followSet(starts=[], edges=new Map()) {
  const seen = new Set(starts);
  const reached = new Map();
  for ( const start of starts ) {
    const queue = [start];
    while ( queue.length ) {
      for ( const next of edges.get(queue.shift()) ?? [] ) {
        if ( seen.has(next) ) continue;
        seen.add(next);
        reached.set(next, start);
        queue.push(next);
      }
    }
  }
  return reached;
}

/**
 * What each document does when a batch of documents moved (lot 3b): `moves` are the batch's own changes, in order —
 * `{ uuid, dx, dy, dz, levels }` (`levels`: the new list of level ids, or null when the levels did not change). A move travels along
 * `moveEdges` (locked traps, image ↔ zone), a change of level along `levelEdges` (every trap, image ↔ zone). The batch's documents and
 * `skip` (what another write already handles) are left out, but the walk still goes through them.
 * @returns {Map<string, { dx: number, dy: number, dz: number, levels: string[]|null }>}
 */
export function groupFollow(moves=[], { moveEdges=new Map(), levelEdges=new Map(), skip=new Set() }={}) {
  const batch = new Map(moves.map(m => [m.uuid, m]));
  const out = new Map();
  const entry = uuid => {
    if ( !out.has(uuid) ) out.set(uuid, { dx: 0, dy: 0, dz: 0, levels: null });
    return out.get(uuid);
  };
  const keep = uuid => !batch.has(uuid) && !skip.has(uuid);
  const moving = moves.filter(m => m.dx || m.dy || m.dz).map(m => m.uuid);
  for ( const [uuid, start] of followSet(moving, moveEdges) ) {
    if ( !keep(uuid) ) continue;
    const { dx = 0, dy = 0, dz = 0 } = batch.get(start);
    Object.assign(entry(uuid), { dx, dy, dz });
  }
  const leveled = moves.filter(m => Array.isArray(m.levels)).map(m => m.uuid);
  for ( const [uuid, start] of followSet(leveled, levelEdges) ) {
    if ( keep(uuid) ) entry(uuid).levels = [...batch.get(start).levels];
  }
  return out;
}

/**
 * TRP-96 (owner, 2026-12-21): what a move dragged outside the moved trap, for the GM's notification. `own`: the documents the GM moved
 * (and their image ↔ zone partners) — every trap holding one of them is « the moved trap » and is never named. `targets`: what followed
 * (`groupFollow`'s keys). Named: each other trap holding a target, then each container whose region followed and that is neither an
 * element of a moved trap nor already named as a trap. A nameless one gets `fallback`.
 * TRP-222: of a trap whose leader stayed, or of a door without a source (nothing leads it), only the shared zone moved: named in `zones`, apart from those that moved whole.
 * @param {{ own: string[], targets: string[], traps: object[], containers?: { uuid: string, name: string }[], fallback?: string }} input
 * @returns {{ whole: string[], zones: string[] }}
 */
export function alsoMoved({ own=[], targets=[], traps=[], containers=[], fallback="" }={}) {
  const node = e => e.parent ?? e.uuid;
  const ownSet = new Set(own);
  const holds = (t, set) => (t.elements ?? []).some(e => set.has(node(e)) || set.has(e.uuid));
  const ownTraps = traps.filter(t => holds(t, ownSet));
  const ownElements = new Set(ownTraps.flatMap(t => t.elements.map(node)));
  const targetSet = new Set(targets);
  const others = traps.filter(t => !ownTraps.includes(t) && holds(t, targetSet));
  const namedElements = new Set(others.flatMap(t => t.elements.map(node)));
  const stayed = t => { const leader = leaderOf(t); return leader ? !targetSet.has(leader) : (t.kind === "door"); };
  const names = list => list.map(t => t.name || fallback);
  const lone = containers.filter(c => targetSet.has(c.uuid) && !ownElements.has(c.uuid) && !namedElements.has(c.uuid));
  return { whole: names([...others.filter(t => !stayed(t)), ...lone]), zones: names(others.filter(stayed)) };
}

/** A list of names cut after `max`: `{ shown, rest }` (`rest`: how many were left out). */
export function cutNames(names=[], max=3) {
  return { shown: names.slice(0, max), rest: Math.max(0, names.length - max) };
}
