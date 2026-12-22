/**
 * Retours d'action (règles DAS du 2026-10-27) : chaque geste donne un retour **visuel** et **sonore**, et rien de ce qui suit un jet
 * n'apparaît avant la fin des dés 3D (adapter/dice.mjs).
 *  - `channel` : un geste qui prend du temps (désamorcer…) — la minuterie du moteur au-dessus du token, vue de tous (repli : barre de
 *    progression chez le joueur), un ping autour du token et un bruit d'outils entendus de tous ; un déplacement l'interrompt.
 *  - `feedbackCard` : l'issue, chez le MJ actif — une carte de chat publique marquée `flags.darsh-loot.feedback`, un son diffusé à tous.
 *    À la création de la carte, **chaque** client dessine le texte flottant au-dessus du token (moteur, `dnd5e-combat.notice`) : le hook
 *    du moteur est local, la carte le fait voir partout.
 */

import { MODULE_ID, loc, log } from "../shared.mjs";
import { engineNotice, engineTimer } from "../adapter/engine.mjs";
import { route } from "./router.mjs";

/** Sons du cœur de Foundry (public/sounds/doors/metal), présents sur toute installation. */
export const SOUNDS = Object.freeze({
  tools: "sounds/doors/metal/test.ogg",
  success: "sounds/doors/metal/unlock.ogg",
  failure: "sounds/doors/metal/lock.ogg",
  // 2026-10-28 : quelque chose de caché est trouvé (porte secrète, piège, cachette), en fouillant ou en passant.
  discover: "sounds/notify.wav",
  // 2026-10-28 : fouiller (un cadavre, les environs) — le bruissement ; prendre un objet — les pièces.
  rummage: `modules/${MODULE_ID}/assets/sounds/drop-soft.mp3`,
  coins: `modules/${MODULE_ID}/assets/sounds/drop-coins.mp3`,
  // 2026-11-05 (étape 13, règle DAS : toute action a un retour sonore) : se servir d'une zone, actionner un levier, un mécanisme
  // qui allume ou éteint, ouvrir un document.
  use: "sounds/doors/industrial/unlock.ogg",
  lever: "sounds/doors/industrial/lock.ogg",
  click: "sounds/lock.wav",
  page: `modules/${MODULE_ID}/assets/sounds/drop-soft.mp3`,
  nothing: "sounds/doors/metal/test.ogg",
  // Lot 2 (2026-11-27): XP given — a horn of Foundry's combat sounds.
  xp: "sounds/combat/epic-next-horn.ogg"
});

/** Une carte plus vieille que ça (chargement du journal) ne refait pas son texte flottant. */
const FRESH_MS = 10000;

/** Joue un son chez tout le monde (`AudioHelper.play`, `socketOptions` true = diffusé). */
export function playForAll(src, volume=0.8) {
  if ( !src ) return;
  foundry.audio.AudioHelper.play({ src, volume, loop: false }, true).catch?.(() => {});
}

/** Un ping « pulse » autour du token, vu de tous (`canvas.ping` le diffuse, client/canvas/board.mjs). */
function pingAt(token) {
  const placeable = token?.object;
  if ( !placeable || !canvas.ready ) return;
  canvas.ping(placeable.center, { style: CONFIG.Canvas.pings.types.PULSE, pull: false, size: 2 * canvas.grid.size, duration: 1200, rings: 1 })
    .catch(() => {});
}

/**
 * Un geste de `seconds` secondes réelles pour ce token (TokenDocument) : minuterie au-dessus du token intitulée `timerLabel` (repli : barre
 * de progression intitulée `label` chez ce joueur), ping
 * et bruit d'outils toutes les 2,5 s chez tous. Rend false si le token a bougé (interrompu), true sinon (ou s'il n'y a rien à attendre).
 */
export async function channel(token, { seconds=0, label="", timerLabel=label, sound=SOUNDS.tools }={}) {
  if ( !token || !(seconds > 0) ) return true;
  const start = { x: token._source.x, y: token._source.y, elevation: token._source.elevation };
  const moved = () => !token.parent || (token._source.x !== start.x) || (token._source.y !== start.y) || (token._source.elevation !== start.elevation);
  // 2026-10-28 : la minuterie au-dessus du token, vue de toute la table ; la barre de notification seulement sans elle.
  const timer = engineTimer(token, { seconds, label: timerLabel });
  const bar = timer ? null : ui.notifications.info(label, { progress: true });
  const began = Date.now();
  let last = 0;
  try {
    while ( (Date.now() - began) < (seconds * 1000) ) {
      if ( (Date.now() - last) >= 2500 ) { last = Date.now(); pingAt(token); playForAll(sound, 0.6); }
      await new Promise(resolve => setTimeout(resolve, 100));
      if ( moved() ) { timer?.stop(); return false; }
      const left = Math.max(0, Math.ceil(seconds - ((Date.now() - began) / 1000)));
      bar?.update({ pct: Math.min(1, (Date.now() - began) / (seconds * 1000)), message: `${label} (${left} s)` });
    }
    return true;
  } finally {
    bar?.update({ pct: 1 });
    bar?.remove?.();
  }
}

/**
 * Chez le MJ actif : la carte publique d'une issue, son texte flottant chez tous (à sa création) et son son.
 * @param {TokenDocument} token
 * @param {string} text            Texte de la carte et du texte flottant (déjà traduit, sans HTML).
 * @param {{kind?: string, icon?: string, sound?: string|null, float?: string}} [options]  `kind` : gain / refused…
 *   `flags` (lot 1): more `flags.darsh-loot.*` for the card (what each client animates: the coins of a share).
 */
export async function feedbackCard(token, text, { kind="gain", icon="fa-solid fa-screwdriver-wrench", sound=null, float=text, ping=false,
  also=[], flags={} }={}) {
  if ( !token || !text ) return null;
  if ( sound ) playForAll(sound);
  // 0.21.0 (issue #5) : `ping` — un ping vu de tous autour de chaque token nommé ; `also` — d'autres textes flottants
  // (`{ token, text, kind }`), dessinés chez tous avec celui de la carte (la victime d'un vol raté).
  const others = also.filter(o => o?.token && o.text);
  if ( ping ) for ( const t of [token, ...others.map(o => o.token)] ) pingAt(t);
  // Lot 6: a character with no token (free mode) gets the card and the sound, nothing floats over it.
  const main = (token instanceof Actor) ? null : token;
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker(main ? { token, actor: token.actor } : { actor: token }),
    content: `<p><i class="${icon}"></i> ${foundry.utils.escapeHTML(text)}</p>`,
    flags: { [MODULE_ID]: { ...flags, feedback: { token: main?.uuid ?? null, text: float, kind,
      also: others.map(o => ({ token: o.token.uuid ?? o.token, text: o.text, kind: o.kind ?? kind })) } } }
  });
}

function onCreateMessage(message) {
  const f = message.getFlag?.(MODULE_ID, "feedback");
  if ( !f || !canvas?.ready || ((Date.now() - (message.timestamp ?? 0)) > FRESH_MS) ) return;
  if ( f.token ) engineNotice(f.token, f.text, f.kind);
  for ( const o of f.also ?? [] ) engineNotice(o.token, o.text, o.kind);
}

const NOTE_QUERY = `${MODULE_ID}.gmNote`;

/**
 * Tell the connected GMs something the players must not learn, in a notification: a whispered chat message is received by every client,
 * only not shown. `permanent`: it stays until closed. `group`: added to the notice of that name if it is still on screen (Foundry
 * shows five notices at most: permanent ones would hold back all the others). `key`: what this line is about; the same thing told again
 * replaces its line, two different things with the same words are counted (« ×2 »).
 */
export function tellGMs(text, { permanent=false, group=null, key=text }={}) {
  for ( const user of game.users.filter(u => u.active && u.isGM) ) {
    if ( user.isSelf ) noteHere({ text, permanent, group, key }, { user });
    else user.query(NOTE_QUERY, { text, permanent, group, key }, { timeout: 5000 }).catch(err => log.warn("a GM was not told:", err.message));
  }
}

/** The grouped notices of this client: name → the notification and its lines, by key. */
const groups = new Map();

function groupText(lines) {
  const counts = new Map();
  for ( const line of lines.values() ) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, n]) => ((n > 1) ? `${line} (×${n})` : line)).join("<br>");
}

function noteHere({ text, permanent, group, key }, { user }) {
  if ( !user.isGM || !game.user.isGM ) return true;
  const line = foundry.utils.escapeHTML(String(text)), open = group ? groups.get(group) : null;
  if ( open?.note && ui.notifications.has(open.note) ) {
    if ( open.lines.get(key) === line ) return true;
    open.lines.set(key, line);
    ui.notifications.update(open.note, { message: groupText(open.lines) });
    return true;
  }
  const note = ui.notifications.info(line, { permanent: permanent === true });
  if ( group ) groups.set(group, { note, lines: new Map([[key, line]]) });
  return true;
}

export function registerFeedback() {
  CONFIG.queries[NOTE_QUERY] = noteHere;
  route("createChatMessage", "action feedback: floating text", onCreateMessage);
}

/**
 * TRP-113, at the opener's: the chest stays closed, its trap went off (or is still being played). The trap itself is seen and heard by all.
 * @param {string} name
 * @param {{ fired?: boolean }} answer
 */
export function tellStaysClosed(name, { fired=false }={}) {
  ui.notifications.warn(loc(fired ? "TrappedTrap.StaysClosed" : "TrappedTrap.StillPlaying", { name: foundry.utils.escapeHTML(name ?? "") }));
}

/** Why a trapped door stays closed (TRP-22): `noGM` would be said of any door, and gives no trap away. */
const DOOR_REASONS = { fired: "StaysClosed", playing: "StillPlaying", noGM: "NoGM" };

export function tellDoorStaysClosed(answer={}) {
  const reason = Object.keys(DOOR_REASONS).find(key => answer[key]);
  ui.notifications.warn(loc(`TrappedTrap.Door.${DOOR_REASONS[reason] ?? "Stuck"}`));
}
