/**
 * Lot 4b (TRP-82), a check of the selftest's "coffre-porte" part, kept out of runtime/selftest.mjs (over 1,000 lines): a chest
 * whose trap hits « the opener and their neighbours » hits the opener and the two creatures next to them, not the one two squares away.
 */
import { MODULE_ID } from "../shared.mjs";
import { springTrap } from "./traps.mjs";
import { route } from "./router.mjs";

/** The targets of the chest under test, caught on the public hook (one route, set once: the router never removes one). */
let watched = null;
let routed = false;
function watchTargets(chest) {
  if ( !routed ) {
    route(`${MODULE_ID}.trapFired`, "selftest-opener", data => {
      if ( watched && (data?.behavior === watched.chest) ) watched.targets = (data.targets ?? []).map(t => t.id ?? t.document?.id);
    });
    routed = true;
  }
  watched = { chest, targets: null };
  return watched;
}

/**
 * @param {object} b       the selftest bench (runtime/selftest.mjs `bench`)
 * @param {Actor} actor    a DMG trap actor
 * @param {TokenDocument} looter  the opener, standing on square (1, 1) of the bench
 */
export async function openerNeighboursCheck(b, actor, looter) {
  const npc = name => b.actor({ name, type: "npc", img: "icons/svg/mystery-man.svg",
    system: { attributes: { hp: { value: 30, max: 30 } }, details: { type: { value: "humanoid" }, cr: 1 } } });
  const left = await b.token(await npc("Test neighbour left"), 0, 1);
  const below = await b.token(await npc("Test neighbour below"), 1, 2);
  const far = await b.token(await npc("Test far creature"), 3, 2);
  const region = await b.region({ name: "Test chest neighbours", shapes: [b.rect(2, 0, 1, 1)],
    behaviors: [{ type: `${MODULE_ID}.container`, name: "Test chest neighbours", system: { trap: { enabled: true, actor: actor.uuid,
      effectMode: "openerAround", hidden: { enabled: true, dc: 30, passive: 0 }, disarmDc: 10 } } }] });
  const chest = region.behaviors.contents[0];
  const seen = watchTargets(chest);
  try {
    b.expect(await springTrap(chest, looter, "open"), "« the opener and their neighbours »: the chest goes off");
    const hit = new Set(seen.targets ?? []);
    b.expect(hit.has(looter.id) && hit.has(left.id) && hit.has(below.id),
      `the opener and the two creatures next to them are hit (${[...hit].length} targets)`);
    b.expect(!hit.has(far.id), "the creature two squares away is not hit");
  } finally {
    watched = null;
  }
}
