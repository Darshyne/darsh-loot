/**
 * The trap settings form of a trapped door, a trap token or a trap actor's prototype token (`trapFieldset`), written into
 * `flags.darsh-loot.trap`. Moved out of runtime/traps.mjs (2026-12-08), which only inserts it into the core's wall and token
 * config windows. Same sections as a zone trap's window (apps/trap-config.mjs).
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { normalizeTrap, SIZES } from "../core/traps.mjs";
import { normalizeHidden, HIDDEN_SKILLS } from "../core/hidden.mjs";
import { DISARM_CHECKS } from "../core/trap-disarm.mjs";
import { decorateSection, sectionText, FIELDSET_SECTIONS } from "./trap-config.mjs";

/**
 * A trap's settings (door, token, prototype token) as form fields, written into `flags.darsh-loot.trap`. A door names its trap actor
 * and when it fires; a token is its own actor, fires when someone enters its squares (or its trigger region), and can float above
 * them (height).
 */
export function trapFieldset(raw, kind) {
  const t = normalizeTrap(raw);
  const h = normalizeHidden({ enabled: true, ...(raw.hidden ?? {}) });
  const sh = normalizeHidden({ enabled: true, ...(raw.source?.hidden ?? {}) });
  const name = key => `flags.${MODULE_ID}.trap.${key}`;
  const TOKEN_KEYS = new Set(["Legend", "Hint", "EffectRegion", "Source", "HiddenEnabled", "SourceHidden"]);
  const L = key => loc(((kind !== "door") && TOKEN_KEYS.has(key)) ? `TrappedTrap.Token.${key}` : `TrappedTrap.Door.${key}`);
  const door = kind === "door";
  const placedToken = kind === "token";
  const esc = text => foundry.utils.escapeHTML(String(text ?? ""));
  const sizes = SIZES.map(k => `<option value="${k}" ${k === t.minSize ? "selected" : ""}>${esc(game.i18n.localize(CONFIG.DND5E?.actorSizes?.[k]?.label ?? k))}</option>`).join("");
  const row = (label, input) => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${input}</div></div>`;
  const check = (key, on) => `<input type="checkbox" name="${name(key)}" ${on ? "checked" : ""}>`;
  const number = (key, value, min, step=1) => `<input type="number" min="${min}" step="${step}" name="${name(key)}" value="${value ?? ""}" data-dtype="Number">`;
  const text = (key, value, extra="") => `<input type="text" name="${name(key)}" value="${esc(value ?? "")}" ${extra}>`;
  const select = (key, value, options) => `<select name="${name(key)}">${Object.entries(options)
    .map(([v, label]) => `<option value="${v}" ${v === value ? "selected" : ""}>${esc(label.startsWith("DND5E.") ? game.i18n.localize(label) : loc(label))}</option>`).join("")}</select>`;
  // 0.17.2 (demande de l'utilisateur) : une section par partie du piège — le piège, la zone d'effet, la source, le déclencheur,
  // l'armement — avec pictogramme et aide (apps/trap-config.mjs, comme la fenêtre d'un « DAS · Piège »).
  const detection = prefix => [
    row(loc("Hidden.Wall.Skill"), select(`${prefix}.skill`, (prefix === "hidden" ? h : sh).skill, HIDDEN_SKILLS)),
    row(loc("Hidden.Wall.Dc"), number(`${prefix}.dc`, (prefix === "hidden" ? h : sh).dc, 1)),
    row(loc("Hidden.Wall.Passive"), number(`${prefix}.passive`, (prefix === "hidden" ? h : sh).passive, 0, 5)),
    row(loc("Hidden.Wall.Radius"), number(`${prefix}.radius`, (prefix === "hidden" ? h : sh).radius, 0, 5)),
    row(loc("Hidden.Wall.Found"), check(`${prefix}.found`, (prefix === "hidden" ? h : sh).found)),
    row(loc("Hidden.Wall.Text"), text(`${prefix}.text`, (prefix === "hidden" ? h : sh).text))
  ].join("");
  const variant = door ? "Door" : "Token";
  const sections = [
    { ...FIELDSET_SECTIONS.Trap, rows: [
      door ? row(L("Actor"), text("actor", t.actor, `placeholder="Actor.…" data-dlo-drop="Actor"`)) : "",
      row(L("Activity"), text("activity", t.activity)),
      row(L("Initiative"), number("initiative", t.initiative, 1))] },
    { ...FIELDSET_SECTIONS.Area, hint: `Area${variant}`, rows: [
      (door || placedToken) ? row(L("EffectRegion"), text("effectRegion", t.effectRegion, `placeholder="Scene.….Region.…"`)) : ""] },
    { ...FIELDSET_SECTIONS.Source, rows: [
      (door || placedToken) ? row(L("Source"), text("source.uuid", t.source.uuid, `placeholder="Scene.….Region.… / Tile.…"`)) : "",
      row(L("SourceHidden"), check("source.hidden.enabled", sh.enabled)), detection("source.hidden")] },
    { ...FIELDSET_SECTIONS.Trigger, hint: `Trigger${variant}`, rows: [
      placedToken ? row(loc("TrappedTrap.Token.TriggerRegion"), text("triggerRegion", t.triggerRegion, `placeholder="Scene.….Region.…"`)) : "",
      door ? row(L("Trigger"), select("trigger", t.trigger, { open: "TrappedTrap.Trigger.Open", pick: "TrappedTrap.Trigger.Pick", both: "TrappedTrap.Trigger.Both" })) : "",
      door ? "" : row(loc("TrappedTrap.Token.Height"), number("height", Number(raw.height) || 0, 0, 1)),
      row(L("MinSize"), `<select name="${name("minSize")}">${sizes}</select>`),
      row(L("HiddenEnabled"), check("hidden.enabled", h.enabled)), detection("hidden")] },
    { ...FIELDSET_SECTIONS.Arming, rows: [
      row(L("Armed"), check("armed", t.armed)),
      row(L("Rearm"), select("rearm", t.rearm, { never: "TrapZone.Rearm.Never", gm: "TrapZone.Rearm.Gm", time: "TrapZone.Rearm.Time" })),
      row(L("Delay"), number("delay", t.delay, 0)),
      row(L("DisarmDc"), number("disarmDc", t.disarmDc, 1)),
      row(L("DisarmCheck"), select("disarmCheck", t.disarmCheck, DISARM_CHECKS)),
      row(L("Failure"), select("failure", t.failure, { nothing: "TrapZone.Failure.Nothing", trigger: "TrapZone.Failure.Trigger" })),
      row(L("Disarmed"), check("disarmed", t.disarmed))] }
  ];
  const fieldset = document.createElement("fieldset");
  fieldset.innerHTML = `
    <legend>${esc(L("Legend"))}</legend>
    <p class="hint">${esc(L("Hint"))}</p>
    ${row(L("Enabled"), check("enabled", t.enabled))}
    ${sections.map(sec => `<fieldset data-dlo-section="${sec.key}"><legend>${esc(sectionText(sec).legend)}</legend>${sec.rows.join("")}</fieldset>`).join("")}`;
  for ( const sec of sections ) decorateSection(fieldset.querySelector(`[data-dlo-section="${sec.key}"]`), sec);
  // Glisser un acteur (barre latérale, compendium) sur son champ y écrit son UUID.
  fieldset.querySelector("[data-dlo-drop]")?.addEventListener("drop", event => {
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const data = TextEditor.getDragEventData(event);
    if ( (data?.type !== "Actor") || !data.uuid ) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.value = data.uuid;
    event.currentTarget.dispatchEvent(new Event("change", { bubbles: true }));   // la liste des activités suit
  });
  return fieldset;
}
