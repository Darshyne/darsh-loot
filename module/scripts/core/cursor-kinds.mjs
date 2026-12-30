/**
 * The map cursors of this module (hover of a corpse, a chest, a trap, a merchant…), each replaceable by a CSS variable on the page's root,
 * like the Core's own (`api.ui.cursorKinds`, same shape). This list is the one source of truth: the stylesheets' rules are checked against
 * it by `tests/cursor-kinds.test.mjs`.
 *
 * A variable holds an image and its hotspot, without keyword: `--darsh-loot-cursor-loot: url("/modules/x/bag.png") 18 20`. The rule always
 * ends with the kind's keyword, so an image that cannot be loaded falls back to it. `state`: the value of `data-darsh-loot-cursor`.
 */
const kind = (name, state, fallback, file=state) => Object.freeze({
  kind: name, state, variable: `--darsh-loot-cursor-${state}`, image: `modules/darsh-loot/assets/cursors/${file}.svg`, hotspot: Object.freeze([4, 4]), fallback
});

export const CURSOR_KINDS = Object.freeze([
  kind("loot", "loot", "pointer"),
  kind("lootFar", "far", "not-allowed", "loot-far"),
  kind("lootGo", "go", "pointer"),
  kind("disarm", "disarm", "pointer"),
  kind("disarmFar", "disarm-far", "not-allowed"),
  kind("locked", "locked", "pointer"),
  kind("use", "use", "pointer"),
  kind("steal", "steal", "grab"),
  kind("shop", "shop", "pointer")
]);

/** A copy of the list, for `api.cursorKinds()`. */
export function cursorKinds() {
  return CURSOR_KINDS.map(({ state, hotspot, ...k }) => ({ ...k, hotspot: [...hotspot] }));
}
