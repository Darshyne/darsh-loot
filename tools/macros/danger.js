/**
 * GM macro (lot 3d) — makes the selected « DAS · Trap » zone a hazard (mould, gas, brambles, fire), or a trap again. A hazard is
 * visible to everyone at once, strikes the creature that enters it or starts its turn inside, at most once per turn, stops nobody,
 * never starts a combat or a pause, and can be disarmed only if you say so here. Back to a trap, it gets the settings it had before
 * (hidden or not, size, trigger); a zone that never was a hazard is left as it is.
 *
 * Until the trap window gets its « hazard view » (lot 4c), this macro (or `game.modules.get("darsh-loot").api.setHazard`) is the
 * way to set one. Select the region of the trap zone first (Regions layer), then run it. It carries its own texts (English, French).
 */
if ( !game.user.isGM ) return ui.notifications.warn("GM only.");
const fr = game.i18n.lang === "fr";
const T = fr ? {
  title: "Danger", pick: "Sélectionnez d'abord la région d'une zone « DAS · Piège » (calque des régions).",
  old: "DAS · Butin et commerce est trop ancien : il ne connaît pas encore les dangers.",
  text: "« {name} » : que doit-il être ?", hazard: "Un danger", disarmable: "Un danger désamorçable", trap: "Un piège, comme avant",
  done: "« {name} » est maintenant : {what}."
} : {
  title: "Hazard", pick: "Select the region of a « DAS · Trap » zone first (Regions layer).",
  old: "DAS · Loot & Trade is too old: it does not know hazards yet.",
  text: "« {name} »: what should it be?", hazard: "A hazard", disarmable: "A disarmable hazard", trap: "A trap, as before",
  done: "« {name} » is now: {what}."
};
const api = game.modules.get("darsh-loot")?.api;
if ( typeof api?.setHazard !== "function" ) return ui.notifications.warn(T.old);
const region = canvas.regions?.controlled?.[0]?.document;
const behavior = region?.behaviors.find(b => b.type === "darsh-loot.trap");
if ( !behavior ) return ui.notifications.warn(T.pick);
const name = behavior.system.label || region.name;
const choice = await foundry.applications.api.DialogV2.wait({
  window: { title: T.title, icon: "fa-solid fa-skull-crossbones" },
  content: `<p>${foundry.utils.escapeHTML(T.text.replace("{name}", name))}</p>`,
  buttons: [
    { action: "hazard", label: T.hazard, icon: "fa-solid fa-skull-crossbones", default: true },
    { action: "disarmable", label: T.disarmable, icon: "fa-solid fa-screwdriver-wrench" },
    { action: "trap", label: T.trap, icon: "fa-solid fa-burst" }
  ],
  rejectClose: false
});
if ( !choice ) return;
await api.setHazard(behavior, { hazard: choice !== "trap", disarmable: choice === "disarmable" });
ui.notifications.info(T.done.replace("{name}", name).replace("{what}", T[choice]));
