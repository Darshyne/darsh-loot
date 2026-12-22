/**
 * TRP-113, the GM's way out: a chest stays closed while its trap is being played, and an activity can wait for ever on a prompt nobody
 * answers. A GM who opens such a chest is told why and may open it anyway; the chest's right-click menu has the same gesture. The
 * chest then opens for everyone. The trap itself is not stopped: what it is doing goes on. A trapped door is the same (TRP-22).
 */
import { MODULE_ID, loc, log, sentence } from "../shared.mjs";
import { askGM } from "./take.mjs";
import { tellForced } from "./force.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { trapPlaying, releaseTrap, holdsClosed } from "./trap-playing.mjs";

const RELEASE_QUERY = `${MODULE_ID}.releaseTrap`;

/** At the active GM. */
async function handleRelease({ target, reset=false }, { user }) {
  if ( !user.isGM ) throw new Error(loc("TrapCreate.GmOnly"));
  const h = trapHandle(fromUuidSync(target, { strict: false }));
  if ( !h ) throw new Error(loc("Refus.Introuvable"));
  const what = h.wall ? loc("TrappedTrap.Door.ReleaseWhat") : loc("TrappedTrap.ReleaseWhat", { name: h.name || loc("TrappedTrap.ThisContainer") });
  const held = trapPlaying(h);
  releaseTrap(h.uuid);
  if ( held && !reset ) tellForced(user, what, loc("TrappedTrap.ReleaseWhy"), { gm: true });
  log.info(`trap ${h.name || h.uuid}: ${h.wall ? "the door" : "the chest"} opens again, by ${user.name}`);
  return { ok: true };
}

/** From any GM: what holds this chest closed is forgotten. The GMs are told, unless it is part of a `reset` of the trap. */
export const requestRelease = (uuid, { reset=false }={}) => askGM(RELEASE_QUERY, handleRelease, { target: uuid, reset });

/** A GM opens a chest (or a door: `{ doc }`) whose trap is still being played: the reason, « Open anyway », or leave it closed. True: open. */
export async function gmOpensAnyway(source) {
  const door = source.doc.documentName === "Wall";
  const text = door ? loc("TrappedTrap.Door.ReleaseText") : loc("TrappedTrap.ReleaseText", { name: foundry.utils.escapeHTML(source.name ?? "") });
  const open = await foundry.applications.api.DialogV2.confirm({
    classes: ["dlo-loot", "das-themed"],
    window: { title: loc("TrappedTrap.ReleaseTitle"), icon: "fa-solid fa-burst" },
    content: `<p>${text}</p>`,
    yes: { label: loc("TrappedTrap.GateOpen"), icon: door ? "fa-solid fa-door-open" : "fa-solid fa-box-open" },
    no: { label: loc("TrappedTrap.ReleaseNo"), default: true },
    rejectClose: false
  });
  return !!open && ((await requestRelease(source.doc.uuid))?.ok === true);
}

/** The GM's right-click entry on a chest or a door whose trap is still being played (known at the active GM only). */
export function releaseEntries(h) {
  if ( !holdsClosed(h) || !trapPlaying(h) ) return [];
  return [{ icon: h.wall ? "fa-solid fa-door-open" : "fa-solid fa-box-open", label: loc(h.wall ? "TrapMenu.ReleaseDoor" : "TrapMenu.Release"), run: async () => {
    if ( (await requestRelease(h.uuid))?.ok ) ui.notifications.info(h.wall ? loc("TrappedTrap.Door.Released") : sentence(loc("TrappedTrap.Released", { name: h.name || loc("TrappedTrap.ThisContainer") })));
  } }];
}

export function registerTrapRelease() {
  CONFIG.queries[RELEASE_QUERY] = handleRelease;
}
