/**
 * What the owner runs once, as a macro in their own world: checks where it is, asks, then builds or removes. It refuses the production world
 * and The Forge, a player, and a GM who is not the active one. Texts in French: a private tool, not shipped with the module.
 */
import { CORE, LOOT } from "./kit.mjs";
import { STEPS, buildEssai, removeEssai, settingsToTell } from "./build.mjs";

const PRODUCTION = "dandd";

/** Why this macro must not run here, or null. */
export function refusal() {
  if ( game.world.id === PRODUCTION ) return "Ce monde est votre campagne : la macro refuse d'y toucher.";
  // The Forge's own module may be installed on a local world too: its class being there says nothing, `usingTheForge` does.
  const forge = (globalThis.ForgeVTT?.usingTheForge === true) || /(^|\.)forge-vtt\.com$/i.test(window.location.hostname);
  if ( forge ) return "Vous êtes sur The Forge : cette macro ne marche que dans un monde sur votre ordinateur.";
  if ( !game.user.isGM || !game.users.activeGM?.isSelf ) return "Connectez-vous en MJ, seul MJ connecté, puis recommencez.";
  for ( const id of [CORE, LOOT] ) if ( !game.modules.get(id)?.active ) return `Le module « ${id} » n'est pas actif dans ce monde.`;
  return null;
}

async function ask() {
  const esc = foundry.utils.escapeHTML, players = game.users.filter(u => !u.isGM);
  const options = players.map(u => `<option value="${u.id}"${u.name === "claude player" ? " selected" : ""}>${esc(u.name)}</option>`).join("");
  return foundry.applications.api.DialogV2.wait({
    window: { title: "DAS · Scènes d'essai" }, rejectClose: false,
    content: `<p>Monde ouvert : <strong>${esc(game.world.title)}</strong>.</p><p>« Créer » ajoute ${STEPS.length} scènes d'essai et leurs personnages, dans des dossiers « DAS · Essai ». Si elles existent déjà, elles sont refaites à neuf.</p>
      <p>« Supprimer » enlève seulement ce que cette macro a créé.</p><div class="form-group"><label>Le joueur qui fait l'essai</label><select name="player">${options}</select></div>`,
    buttons: [
      { action: "build", label: "Créer", icon: "fa-solid fa-hammer", default: true, callback: (event, button) => ({ build: true, playerId: button.form.elements.player?.value || null }) },
      { action: "remove", label: "Supprimer", icon: "fa-solid fa-trash", callback: () => ({ remove: true }) },
      { action: "cancel", label: "Annuler", icon: "fa-solid fa-xmark", callback: () => null }
    ]
  });
}

export async function runEssai() {
  const why = refusal();
  if ( why ) return void ui.notifications.error(why, { permanent: true });
  const choice = await ask();
  if ( !choice || (typeof choice !== "object") ) return;
  const busy = ui.notifications.info("Scènes d'essai : un instant, ne touchez à rien…", { permanent: true });
  try {
    if ( choice.remove ) {
      const gone = await removeEssai();
      ui.notifications.info(`Scènes d'essai supprimées : ${gone.scenes} scènes, ${gone.actors} fiches.`);
      return;
    }
    const made = await buildEssai(choice);
    const other = settingsToTell(), notes = [];
    if ( !choice.playerId ) notes.push("Ce monde n'a pas de compte joueur : créez-en un, puis relancez la macro.");
    if ( !made.spells ) notes.push("Les sorts du Mage sont introuvables : l'étape 24 de la scène 5 et les étapes 11 à 14 de la scène 7 ne sont pas jouables.");
    if ( other.length ) notes.push(`Ces réglages ne sont pas à leur valeur de départ : ${other.join(" ; ")}.`);
    ui.notifications.info(`${made.scenes.length} scènes d'essai sont prêtes, dans le dossier « DAS · Essai ».`);
    for ( const note of notes ) ui.notifications.warn(note, { permanent: true });
  }
  catch(err) {
    console.error("DAS essai", err);
    ui.notifications.error(`Les scènes d'essai ne sont pas complètes : ${err.message}. Relancez la macro, « Supprimer » puis « Créer ».`, { permanent: true });
  }
  finally { busy?.remove?.(); }
}
