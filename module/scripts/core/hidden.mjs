/**
 * Ce qui est caché (SPEC §3.12, option « cachée ») : règles pures — qui est encore caché, ce qu'une Perception passive
 * trouve, la portée d'une fouille, ce que la découverte d'un mur change et ce que recacher remet.
 */

/** Réglages d'un objet caché, par défaut (une zone : `system.hidden` ; un mur : `flags.darsh-loot.hidden`). */
export const HIDDEN_DEFAULTS = Object.freeze({
  enabled: false, skill: "prc", dc: 15, passive: 10, radius: 15, found: false, text: ""
});

/** Les réglages complets d'un objet caché, valeurs absentes ou invalides remplacées par les défauts. */
export function normalizeHidden(raw={}) {
  const num = (v, d, min) => (Number.isFinite(Number(v)) && (Number(v) >= min)) ? Number(v) : d;
  return {
    enabled: raw.enabled === true,
    skill: (raw.skill === "inv") ? "inv" : "prc",
    dc: num(raw.dc, HIDDEN_DEFAULTS.dc, 1),
    passive: num(raw.passive, HIDDEN_DEFAULTS.passive, 0),
    radius: num(raw.radius, HIDDEN_DEFAULTS.radius, 0),
    found: raw.found === true,
    text: typeof raw.text === "string" ? raw.text : ""
  };
}

/** Encore caché aux joueurs : l'option est cochée et personne ne l'a trouvé. */
export const concealed = raw => !!raw?.enabled && !raw.found;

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

/* ---- fouille active : compétence choisie, fouille minutieuse (issue Core#327) ---- */

/** Les compétences qu'un joueur peut choisir pour « Fouiller les environs ». */
export const SEARCH_SKILLS = Object.freeze(["prc", "inv"]);

/** La durée d'une fouille minutieuse par défaut (règle optionnelle), en minutes de temps du monde. */
export const THOROUGH_MINUTES = 10;

/** La durée d'une fouille minutieuse en minutes entières (réglage `searchThoroughMinutes` ; invalide : la valeur par défaut). */
export function thoroughMinutes(minutes) {
  const m = Math.round(Number(minutes));
  return (Number.isFinite(m) && (m >= 1)) ? m : THOROUGH_MINUTES;
}

/** La compétence choisie si elle est valide, sinon null (une fouille sans choix : l'API, une ancienne macro). */
export const chosenSkill = skill => (SEARCH_SKILLS.includes(skill) ? skill : null);

/**
 * Les jets d'une fouille active : la seule compétence choisie ; sans choix, Perception plus chaque compétence des objets à portée
 * (comportement d'avant le choix). Une fouille minutieuse ne lance rien.
 */
export function searchSkills({ skill=null, thorough=false }={}, hiddens=[]) {
  if ( thorough ) return [];
  const chosen = chosenSkill(skill);
  if ( chosen ) return [chosen];
  return [...new Set(["prc", ...hiddens.map(h => normalizeHidden(h).skill)])];
}

/**
 * L'issue d'une fouille active pour un objet caché : `found`, `missed` (l'essai compte), ou `other` (la compétence choisie ne
 * cherche pas ce qu'il faut pour cet objet : rien n'est compté, un autre jet pourra le trouver). La fouille minutieuse trouve tout,
 * quel que soit le DD.
 * @param {object} hidden
 * @param {{ totals?: Record<string, number>, skill?: string|null, thorough?: boolean }} search
 */
export function searchOutcome(hidden, { totals={}, skill=null, thorough=false }={}) {
  if ( thorough ) return "found";
  const h = normalizeHidden(hidden);
  const chosen = chosenSkill(skill);
  if ( chosen && (h.skill !== chosen) ) return "other";
  return (Number(totals[h.skill]) >= h.dc) ? "found" : "missed";
}

/**
 * Peut-on fouiller les environs maintenant ? Hors combat toujours ; en combat seulement si le MJ le permet (réglage `searchInCombat`).
 * @param {{ inCombat: boolean, inCombatAllowed: boolean }} state
 */
export const searchAllowedNow = ({ inCombat, inCombatAllowed }) => !inCombat || (inCombatAllowed === true);

/**
 * La « Chercher » du moteur lance-t-elle aussi « Fouiller les environs » ? Si le MJ a fusionné les deux, et hors combat (en combat
 * seulement si le MJ le permet).
 * @param {{ basicAction: string|null, inCombat: boolean, merge: boolean, inCombatAllowed?: boolean }} use
 */
export const mergesCoreSearch = ({ basicAction, inCombat, merge, inCombatAllowed=false }) => (basicAction === "search") && (merge === true)
  && searchAllowedNow({ inCombat, inCombatAllowed });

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
