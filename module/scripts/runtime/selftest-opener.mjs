/**
 * Lot 4b (TRP-82), a check of the selftest's "coffre-porte" part, kept out of runtime/selftest.mjs (over 1,000 lines): a chest
 * whose trap hits « the opener and their neighbours » hits the opener and the two creatures next to them, not the one two squares away.
 * Set off from afar (as a lever does, `fireTrap` with a puller far away; owner 2026-12-21, « Autour du coffre »): the creature next to
 * the chest is hit, not the puller; a chest with nobody around goes off on nobody.
 */
import { MODULE_ID } from "../shared.mjs";
import { springTrap, fireTrap } from "./traps.mjs";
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
  await fromAfarCheck(b, actor, looter, npc);
}

/** A chest « the opener and their neighbours » set off by someone far away: around the chest. */
async function fromAfarCheck(b, actor, looter, npc) {
  const chestAt = async (i, j, name) => (await b.region({ name, shapes: [b.rect(i, j, 1, 1)], behaviors: [{ type: `${MODULE_ID}.container`,
    name, system: { trap: { enabled: true, actor: actor.uuid, effectMode: "openerAround", hidden: { enabled: true, dc: 30, passive: 0 },
      disarmDc: 10 } } }] })).behaviors.contents[0];
  const guard = await b.token(await npc("Test guard by the chest"), 9, 4);
  const near = await chestAt(8, 4, "Test chest from afar");
  let seen = watchTargets(near);
  try {
    b.expect(await fireTrap(near, looter), "« Autour du coffre »: the chest goes off from afar (a lever's call)");
    const hit = seen.targets ?? [];
    b.expect(hit.includes(guard.id) && !hit.includes(looter.id),
      `from afar: the creature by the chest is hit, not the one who set it off (${hit.length} targets)`);
    const alone = await chestAt(8, 8, "Test chest alone");
    seen = watchTargets(alone);
    b.expect(await fireTrap(alone, looter) && (seen.targets?.length === 0), "from afar, nobody around the chest: it goes off on nobody");
  } finally {
    watched = null;
  }
}
