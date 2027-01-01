/**
 * DAS · Animations, a neighbour that may not be there: it plays its own image and sound of a trap on the `darsh-loot.trapFired` hook.
 * From the version that says so (`api.trapChoices`), what the GM chose for that trap replaces them, and « None » silences them (TRP-213).
 */
const ID = "darsh-animations";

/** null: it plays nothing; "follows": its own, unless the GM chose otherwise; "always": its own, whatever was chosen (an older version). */
export function animationsPlay() {
  const module = game.modules.get(ID);
  return !module?.active ? null : (module.api?.trapChoices === true) ? "follows" : "always";
}
