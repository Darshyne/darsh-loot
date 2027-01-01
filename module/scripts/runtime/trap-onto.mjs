/**
 * TRP-150: a trap the GM drops on a chest or a door. The object carries its trap itself, with no trap token: « Trap this chest / door » is
 * offered, beside « Place on the scene » (a pit in the doorway) and giving up. An object that already carries a trap has room for one
 * only (TRP-110): « Open its trap » takes the place of the first choice.
 * The zones a trap actor carries are not laid for an object (its areas start from whoever opens it): the question says so (TRP-205).
 * At the GM's, before anything is written. No sound, no animation: the players do not see it.
 */
import { loc } from "../shared.mjs";
import { carrierUnder, trapsUnder } from "../adapter/trap-place.mjs";
import { carriesTrap } from "../core/trap-carrier.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { ask } from "./trap-gesture.mjs";
import { openTrapEditor } from "./trap-editor.mjs";

const TEXTS = {
  container: { free: "TrapOnto.container", trapped: "TrapOnto.containerTrapped", trap: "PlaceMenu.TrapChest" },
  door: { free: "TrapOnto.door", trapped: "TrapOnto.doorTrapped", trap: "PlaceMenu.TrapDoor" }
};

/**
 * Where a trap dropped at this point goes.
 * @param {{x: number, y: number}} point
 * @param {() => Promise<boolean>} [carriesZones]  has the trap dropped zones of its own? Asked only where there is an object.
 * @returns {Promise<{ carrier: foundry.abstract.Document|null, answered: boolean }|null>}  `carrier`: the chest's behavior or the door to
 *   trap, null for the scene; `answered`: the GM just said « on the scene », nothing more to ask about this square. Null: nothing to place.
 */
export async function askTrapPlace(point, carriesZones=async () => false) {
  const found = carrierUnder(point);
  if ( !found ) return { carrier: null, answered: false };
  const { doc, kind, name, trap } = found;
  const texts = TEXTS[kind], trapped = carriesTrap(trap);
  const first = trapped ? { action: "open", label: loc("TrapGesture.OpenIts"), icon: "fa-solid fa-gear" }
    : { action: "trap", label: loc(texts.trap), icon: "fa-solid fa-burst" };
  const text = [loc(trapped ? texts.trapped : texts.free, { name: name || loc("TrapGesture.Unnamed") }),
    ...((!trapped && (await carriesZones())) ? [loc("TrapOnto.NoZones")] : [])];
  const choice = await ask(text,
    [first, { action: "scene", label: loc("TrapOnto.OnScene"), icon: "fa-solid fa-location-dot" }]);
  if ( choice === "open" ) openTrapEditor(trapHandle(doc)?.doc ?? doc);
  if ( choice === "trap" ) return { carrier: doc, answered: false };
  // Another trap on the same square is still asked about (runtime/trap-token-create.mjs).
  return (choice === "scene") ? { carrier: null, answered: !trapsUnder(point).length } : null;
}
