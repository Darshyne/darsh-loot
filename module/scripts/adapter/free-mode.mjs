/**
 * Free mode (lot 6, OBJ-40 to OBJ-43), read from documents: the scene's choice (`flags.darsh-loot.freeMode`), the world setting
 * `freeModeDefault`, the scene's grid, the player's tokens on the scene. The GM client calls these with the requesting user: a player's
 * client never says « free mode » nor which character receives (security, lot 6 step 3).
 */
import { MODULE_ID, setting } from "../shared.mjs";
import { freeModeChoice, isFreeMode, freeKind } from "../core/free-mode.mjs";
import { sceneOfSource } from "./party.mjs";

/** The scene flag holding the scene's choice. */
export const FREE_MODE_FLAG = "freeMode";

/** The choice that applies to this scene: its own, else the world setting's. */
export function sceneFreeChoice(scene) {
  return freeModeChoice(scene?.getFlag?.(MODULE_ID, FREE_MODE_FLAG), setting("freeModeDefault"));
}

/**
 * Does this user have a token on the scene? Their assigned character's, or any token they own (a second character, a companion):
 * such a player keeps playing with tokens as before on a gridded scene (lot 6, compatibility).
 */
export function userHasToken(scene, user) {
  const character = user?.character ?? null;
  return !!scene?.tokens?.some(t => (character && (t.actorId === character.id))
    || (t.actor && t.actor.testUserPermission(user, "OWNER")));
}

/** Is this scene in free mode for this user? A GM is never in free mode (the GM already opens from afar). */
export function freeModeFor(scene, user) {
  if ( !scene || !user || user.isGM ) return false;
  return isFreeMode({ choice: sceneFreeChoice(scene), gridless: !!scene.grid?.isGridless,
    hasToken: userHasToken(scene, user) });
}

/** Free mode for this source and this user: a pile, a container or a merchant on a scene in free mode (OBJ-40). */
export function freeSource(source, user) {
  return !!source && freeKind(source.kind) && freeModeFor(sceneOfSource(source), user);
}

/** On this client: free mode for this source and the player at the keyboard (cursor, click, window). Never for a GM. */
export const freeHere = source => !game.user.isGM && freeSource(source, game.user);

/**
 * Who receives in free mode: the user's assigned character — its linked token on the scene when there is one (the trap goes off on
 * it, TRP-58; feedback floats over it), else the character itself. null: no character assigned (OBJ-43).
 * @returns {TokenDocument|Actor|null}
 */
export function freeLooter(scene, user) {
  const character = user?.character ?? null;
  if ( !character ) return null;
  return scene?.tokens?.find(t => (t.actorId === character.id) && t.actorLink) ?? character;
}

/** The character behind a looter: the actor itself, or a token's actor. */
export const looterActor = looter => ((looter instanceof Actor) ? looter : (looter?.actor ?? null));

/** What `ChatMessage.getSpeaker` takes for a looter: its token, or the character alone (free mode, no token). */
export const speakerOf = looter => ((looter instanceof Actor) ? { actor: looter } : { token: looter, actor: looter?.actor });
