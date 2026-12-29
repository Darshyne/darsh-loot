/**
 * Ce qui est caché (SPEC §3.12, option « cachée ») : règles pures — qui est encore caché, ce qu'une Perception passive
 * trouve, la portée d'une fouille, ce que la découverte d'un mur change et ce que recacher remet.
 */

/** Réglages d'un objet caché, par défaut (une zone : `system.hidden` ; un mur : `flags.darsh-loot.hidden`). */
export const HIDDEN_DEFAULTS = Object.freeze({
  enabled: false, skill: "prc", dc: 15, passive: 10, radius: 15, found: false, text: "", tile: ""
});

/**
 * Lot 3e (TRP-88, darsh-loot#18): the skills that can find a hidden thing — Perception, Investigation, or Arcana for a magical trap.
 * dnd5e skill ids, with their dnd5e labels.
 */
export const HIDDEN_SKILLS = Object.freeze({ prc: "DND5E.SkillPrc", inv: "DND5E.SkillInv", arc: "DND5E.SkillArc" });

/** Les réglages complets d'un objet caché, valeurs absentes ou invalides remplacées par les défauts. */
export function normalizeHidden(raw={}) {
  const num = (v, d, min) => (Number.isFinite(Number(v)) && (Number(v) >= min)) ? Number(v) : d;
  return {
    enabled: raw.enabled === true,
    skill: Object.hasOwn(HIDDEN_SKILLS, raw.skill) ? raw.skill : "prc",
    dc: num(raw.dc, HIDDEN_DEFAULTS.dc, 1),
    passive: num(raw.passive, HIDDEN_DEFAULTS.passive, 0),
    radius: num(raw.radius, HIDDEN_DEFAULTS.radius, 0),
    found: raw.found === true,
    text: typeof raw.text === "string" ? raw.text : "",
    // L'image de la tuile qui apparaît dans la zone une fois trouvée ; vide : aucune.
    tile: typeof raw.tile === "string" ? raw.tile : ""
  };
}

/**
 * La plus grande boîte de la proportion de l'image qui tient dans `area`, centrée (« contain », sans déformer). Rend null si une
 * dimension est inconnue ou nulle.
 */
export function containFit(area, image) {
  const w = Number(image?.width), h = Number(image?.height);
  if ( !(w > 0) || !(h > 0) || !(area?.width > 0) || !(area?.height > 0) ) return null;
  const scale = Math.min(area.width / w, area.height / h);
  const width = w * scale, height = h * scale;
  return { x: area.x + ((area.width - width) / 2), y: area.y + ((area.height - height) / 2), width, height };
}

/** Encore caché aux joueurs : l'option est cochée et personne ne l'a trouvé. */
export const concealed = raw => !!raw?.enabled && !raw.found;

/**
 * Lot 1a (OBJ-30): one rule for a tile in a region both « masked from players » and « to discover ». Each state keeps a memo of
 * what the tile was before (`flags.darsh-loot.gmHidden`: id → hidden; `flags.darsh-loot.concealed.tiles`: id → hidden). The
 * first memo written holds the tile's origin; the second state reads it from there, never from the tile it already hid.
 * @param {string} id
 * @param {boolean} current          the tile's `hidden` now
 * @param {object} memos
 * @param {object} [memos.masked]    the masking memo, if the region is masked
 * @param {object} [memos.concealed] the to-discover memo's `tiles`, if the region is still to discover
 * @returns {boolean} whether the tile was hidden before either state
 */
export function tileOrigin(id, current, { masked, concealed: hiddenTiles }={}) {
  if ( masked && (id in masked) ) return masked[id] === true;
  if ( hiddenTiles && (id in hiddenTiles) ) return hiddenTiles[id] === true;
  return current === true;
}

/** A tile is hidden when it was before, or while its region is masked, or while it is still to discover. */
export const tileHidden = ({ origin=false, masked=false, concealed: toDiscover=false }={}) => !!(origin || masked || toDiscover);
/**
 * La marque « découvert, à signaler » posée à la découverte : `all` (toute la table la voit) ou `users` (les propriétaires du
 * personnage qui l'a trouvé). `visibility` : le réglage `discoveryVisibility` (« finder » ou « table »).
 */
export function spottedMark(visibility, finderUserIds=[]) {
  return (visibility === "table") ? { all: true, users: [] } : { all: false, users: [...new Set(finderUserIds)] };
}

/** Cet utilisateur voit-il la marque ? Le MJ la voit toujours ; sans marque, personne. */
export function spottedFor(mark, userId, isGM=false) {
  if ( !mark || (typeof mark !== "object") ) return false;
  return isGM || (mark.all === true) || (Array.isArray(mark.users) && mark.users.includes(userId));
}

/**
 * La Perception passive (ou l'Investigation passive) d'un personnage trouve-t-elle l'objet ? Il faut qu'il soit à la
 * distance de détection passive (0 : pas de détection passive) et que sa valeur passive atteigne le DD.
 */
export function passiveFinds(hidden, distance, passiveScore) {
  const h = normalizeHidden(hidden);
  return h.passive > 0 && (distance <= h.passive) && (Number(passiveScore) >= h.dc);
}

/** Le rayon d'une fouille active pour cet objet : celui du réglage du monde, ou moins si l'objet le demande. */
export function searchReach(hidden, worldRadius) {
  const h = normalizeHidden(hidden);
  return Math.min(worldRadius, h.radius || worldRadius);
}

/**
 * 0.14.4 : ce qu'il reste à attendre avant une nouvelle fouille hors combat, en secondes (0 : rien). `minutes` : délai du
 * réglage (0 : pas de délai). Un temps revenu en arrière (calendrier reculé) ne bloque pas.
 * 0.16.1 : le délai freine les clics, il ne compte pas une durée du récit — il se lève dès que l'une des deux horloges l'a
 * écoulé : le temps du monde (le MJ saute 10 minutes) ou le temps réel (sans module de calendrier, l'horloge du monde ne tourne
 * pas hors combat). `last` / `now` : `{ world, real }` (secondes de temps du monde, millisecondes réelles) ; un nombre seul est
 * un temps du monde (drapeau d'avant la 0.16.1).
 */
export function searchWait(last, now, minutes) {
  const delay = (Number(minutes) || 0) * 60;
  if ( !(delay > 0) || (last === undefined) || (last === null) ) return 0;
  const clocks = t => (typeof t === "object") ? { world: Number(t?.world), real: Number(t?.real) } : { world: Number(t), real: NaN };
  const a = clocks(last), b = clocks(now);
  const left = (from, to, span) => (!Number.isFinite(from) || !Number.isFinite(to) || (to < from)) ? 0 : Math.max(0, (from + span) - to);
  const world = left(a.world, b.world, delay);
  // Un drapeau sans temps réel ne se juge qu'au temps du monde ; sinon, le premier délai écoulé l'emporte.
  if ( !Number.isFinite(a.real) || !Number.isFinite(b.real) ) return world;
  return Math.min(world, left(a.real, b.real, delay * 1000) / 1000);
}

/** Le personnage a-t-il déjà raté cet objet (un essai par objet et par personnage) ? */
export const alreadyTried = (tried, actorId) => Array.isArray(tried) && tried.includes(actorId);

/** La liste des essais, ce personnage ajouté (sans doublon). */
export const withTry = (tried, actorId) => [...new Set([...(Array.isArray(tried) ? tried : []), actorId])];

/* ---- murs cachés ---- */

/** Valeurs du cœur (CONST.WALL_DOOR_TYPES, CONST.EDGE_SENSE_TYPES), recopiées pour rester pur. */
export const DOOR = Object.freeze({ NONE: 0, DOOR: 1, SECRET: 2 });
export const SENSE = Object.freeze({ NONE: 0, LIMITED: 10, NORMAL: 20 });

/**
 * Le genre d'un mur qu'on peut cacher : « secret » (porte secrète) ou « ethereal » (mur éthéré : bloque la vue, se
 * traverse — `client/documents/wall.mjs:94`), sinon null.
 */
export function wallKind({ door, sight, move }) {
  if ( door === DOOR.SECRET ) return "secret";
  if ( (sight !== SENSE.NONE) && (move === SENSE.NONE) ) return "ethereal";
  return null;
}

/**
 * Révéler un mur : ce qu'il faut écrire et ce qu'il faut retenir pour le recacher. Porte secrète → porte ordinaire (son
 * état ouvert / fermé / verrouillé ne change pas) ; mur éthéré → il cesse de bloquer la vue et la lumière.
 * @returns {{ update: object, original: object }|null}
 */
export function revealWall(wall) {
  const kind = wallKind(wall);
  if ( kind === "secret" ) return { update: { door: DOOR.DOOR }, original: { door: wall.door } };
  if ( kind === "ethereal" ) {
    return { update: { sight: SENSE.NONE, light: SENSE.NONE }, original: { sight: wall.sight, light: wall.light } };
  }
  return null;
}

/* ---- textes ---- */

/** La clé du texte générique de découverte, selon ce qui est trouvé. */
export function discoveryKey(kind) {
  return { container: "Cache", macro: "Mechanism", mechanism: "Mechanism", scene: "Passage", document: "Inscription", secret: "SecretDoor",
    ethereal: "Passage", trap: "Trap", trapSource: "TrapSource" }[kind] ?? "Something";
}

/* ---- géométrie ---- */

/** Distance d'un point au segment [a, b]. */
export function pointSegmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.max(0, Math.min(1, (((p.x - a.x) * dx) + ((p.y - a.y) * dy)) / len2)) : 0;
  return Math.hypot(a.x + (t * dx) - p.x, a.y + (t * dy) - p.y);
}

/** Le point du segment [a, b] le plus proche de p. */
export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.max(0, Math.min(1, (((p.x - a.x) * dx) + ((p.y - a.y) * dy)) / len2)) : 0;
  return { x: a.x + (t * dx), y: a.y + (t * dy) };
}

/** Un point avancé de `step` pixels de `from` vers `to` (pour viser juste devant un mur, du côté de celui qui regarde). */
export function stepToward(from, to, step) {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if ( !d ) return { ...from };
  return { x: from.x + ((to.x - from.x) * step / d), y: from.y + ((to.y - from.y) * step / d) };
}
