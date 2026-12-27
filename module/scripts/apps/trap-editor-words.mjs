/**
 * TRP-138 (owner, 2026-12-26): a trap and a hazard are two different things, so the window of a hazard speaks of a hazard. Each text
 * that names one or the other, with its two lang keys (written out, for the translation tests); every other text is common to both.
 */
import { loc } from "../shared.mjs";

const WORDS = Object.freeze({
  title: ["TrapEditor.Title", "HazardEditor.Title"],
  titleBare: ["TrapEditor.TitleBare", "HazardEditor.TitleBare"],
  name: ["TrapEditor.Name", "HazardEditor.Name"],
  trash: ["TrapEditor.Trash", "HazardEditor.Trash"],
  saveFailed: ["TrapEditor.SaveFailed", "HazardEditor.SaveFailed"],
  regionsTip: ["TrapEditor.SceneEdit.RegionsTip", "HazardEditor.RegionsTip"],
  strikeLegend: ["TrapEditor.Strike.Legend", "HazardEditor.StrikeLegend"],
  strikeActor: ["TrapEditor.Strike.Actor", "HazardEditor.StrikeActor"],
  strikeActorHint: ["TrapEditor.Strike.ActorHint", "HazardEditor.StrikeActorHint"],
  powerHint: ["TrapEditor.Power.Hint", "HazardEditor.PowerHint"],
  arming: ["TrapEditor.Arming.Legend", "HazardEditor.Arming"],
  failure: ["TrapEditor.Failure.trigger", "HazardEditor.Failure"],
  disarmCheckHint: ["TrapZone.FIELDS.disarmCheck.hint", "HazardEditor.DisarmCheckHint"],
  disarmHintArcana: ["TrapEditor.Difficulty.DisarmHintArcana", "HazardEditor.DisarmHintArcana"],
  reset: ["TrapEditor.State.Reset", "HazardEditor.Reset"],
  resetHint: ["TrapEditor.State.ResetHint", "HazardEditor.ResetHint"],
  outOfPlayHint: ["TrapEditor.OutOfPlay.Hint", "HazardEditor.OutOfPlayHint"],
  soundHint: ["TrapEditor.Fx.SoundHint", "HazardEditor.SoundHint"],
  animationsActive: ["TrapEditor.Fx.AnimationsActive", "HazardEditor.AnimationsActive"],
  areaHint: ["TrapArea.Hint", "HazardEditor.AreaHint"],
  conditionOnly: ["SimpleTrap.DamageHintSave", "HazardEditor.ConditionOnly"],
  noneTitle: ["TrapEditor.NoTrap.Title", "HazardEditor.None.Title"],
  noneText: ["TrapEditor.NoTrap.Text", "HazardEditor.None.Text"],
  noneInPlay: ["TrapEditor.NoTrap.TextInPlay", "HazardEditor.None.TextInPlay"],
  noneBack: ["TrapEditor.NoTrap.Back", "HazardEditor.None.Back"],
  noneHint: ["TrapEditor.NoTrap.Hint", "HazardEditor.None.Hint"],
  noneHintOut: ["TrapEditor.NoTrap.HintOut", "HazardEditor.None.HintOut"]
});

/** One of these texts, for the trap or the hazard this draft describes. */
export const word = (draft, id, data) => loc(WORDS[id][(draft?.variant === "hazard") ? 1 : 0], data);

/** All of them, for the templates (`words.<id>`); the title is read by the window itself. */
export const wordsContext = draft => Object.fromEntries(Object.keys(WORDS).filter(id => id !== "title").map(id => [id, word(draft, id)]));
