/**
 * TRP-113, the GM's way out: a chest stays closed while its trap is being played, and an activity can wait for ever on a prompt nobody
 * answers. A GM who opens such a chest is told why and may open it anyway; the chest's right-click menu has the same gesture. The
 * chest then opens for everyone. The trap itself is not stopped: what it is doing goes on.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { askGM } from "./take.mjs";
import { tellForced } from "./force.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { trapPlaying, releaseTrap } from "./trap-playing.mjs";

const RELEASE_QUERY = `${MODULE_ID}.releaseTrap`;

/** At the active GM. */
async function handleRelease({ target, reset=false }, { user }) {
  if ( !user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const h = trapHandle(fromUuidSync(target, { strict: false }));
  if ( !h ) throw new Error(loc("Refus.Introuvable"));
  const name = h.name || loc("TrappedTrap.ThisContainer");
  const held = trapPlaying(h);
  releaseTrap(h.uuid);
  if ( held && !reset ) tellForced(user, loc("TrappedTrap.ReleaseWhat", { name }), loc("TrappedTrap.ReleaseWhy"), { gm: true });
  log.info(`trap ${h.name || h.uuid}: the chest opens again, by ${user.name}`);
  return { ok: true };
}

/** From any GM: what holds this chest closed is forgotten. The GMs are told, unless it is part of a `reset` of the trap. */
export const requestRelease = (uuid, { reset=false }={}) => askGM(RELEASE_QUERY, handleRelease, { target: uuid, reset });

/** A GM opens a chest whose trap is still being played: the reason, « Open anyway », or leave it closed. True: open. */
export async function gmOpensAnyway(source) {
  const name = foundry.utils.escapeHTML(source.name ?? "");
  const open = await foundry.applications.api.DialogV2.confirm({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("TrappedTrap.ReleaseTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${loc("TrappedTrap.ReleaseText", { name })}</p>`,
    yes: { label: loc("TrappedTrap.GateOpen"), icon: "fa-solid fa-box-open" },
    no: { label: loc("TrappedTrap.ReleaseNo"), default: true },
    rejectClose: false
  });
  return !!open && ((await requestRelease(source.doc.uuid))?.ok === true);
}

/** The GM's right-click entry on a chest whose trap is still being played (known at the active GM only). */
export function releaseEntries(h) {
  if ( (h.kind !== "container") || !trapPlaying(h) ) return [];
  return [{ icon: "fa-solid fa-box-open", label: loc("TrapMenu.Release"), run: async () => {
    if ( (await requestRelease(h.uuid))?.ok ) ui.notifications.info(loc("TrappedTrap.Released", { name: h.name || loc("TrappedTrap.ThisContainer") }));
  } }];
}

export function registerTrapRelease() {
  CONFIG.queries[RELEASE_QUERY] = handleRelease;
}
