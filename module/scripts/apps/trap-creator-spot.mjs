/** TRP-208: what the screen « spot it, disarm it » of the « Create a trap » window shows, and its lines of the recap (core/trap-creator-spot.mjs holds the rules). */
import { loc } from "../shared.mjs";
import { REARM_CHOICES } from "../core/trap-creator-spot.mjs";

const REARM = { never: "TrapCreator.Spot.never", gm: "TrapCreator.Spot.gm", time: "TrapCreator.Spot.time" };
const REARM_HINT = { never: "TrapCreator.Spot.neverHint", gm: "TrapCreator.Spot.gmHint", time: "TrapCreator.Spot.timeHint" };
const ICON = { never: "fa-solid fa-ban", gm: "fa-solid fa-hand", time: "fa-solid fa-hourglass-half" };
/** What each wrong field says under the screen. */
export const SPOT_PROBLEMS = { spotDc: "TrapCreator.Spot.BadSpotDc", disarmDc: "TrapCreator.Spot.BadDisarmDc", delay: "TrapCreator.Spot.BadDelay" };

const skillName = id => CONFIG.DND5E.skills[id]?.label ?? "";

export const spotContext = spot => ({ ...spot, toolsName: (spot.tools === "arc") ? skillName("arc") : loc("TrapCreator.Spot.Tools"), timed: spot.rearm === "time",
  looks: [{ value: "true", icon: "fa-solid fa-eye-slash", label: loc("TrapCreator.Spot.Hidden"), hint: loc("TrapCreator.Spot.HiddenHint"), on: spot.hidden },
    { value: "false", icon: "fa-solid fa-eye", label: loc("TrapCreator.Check.Visible"), hint: loc("TrapCreator.Spot.VisibleHint"), on: !spot.hidden }],
  skills: Object.fromEntries(spot.skills.map(id => [id, skillName(id)])),
  rearms: REARM_CHOICES.map(id => ({ id, icon: ICON[id], label: loc(REARM[id]), hint: loc(REARM_HINT[id]), on: id === spot.rearm })) });

/** What the list of steps says of it. */
export const spotSaid = spot => loc(spot.hidden ? "TrapCreator.Spot.Hidden" : "TrapCreator.Check.Visible");

/** Its lines of the recap: `[label, value]`. */
export const spotRecap = ({ hidden, skill, spotDc, disarmDc, rearm, delay, tools }) => [
  [loc("TrapCreator.Check.Spot"), hidden ? loc("TrapCreator.Check.SkillDc", { skill: skillName(skill), dc: spotDc }) : loc("TrapCreator.Check.Visible")],
  [loc("TrapCreator.Check.Disarm"), disarmDc.trim() ? (tools === "arc") ? loc("TrapCreator.Check.SkillDc", { skill: skillName("arc"), dc: disarmDc }) : loc("TrapCreator.Check.ToolsDc", { dc: disarmDc }) : loc("TrapCreator.Check.DisarmSure")],
  [loc("TrapCreator.Check.After"), (rearm === "time") ? loc("TrapCreator.Check.AfterTime", { n: delay }) : loc(REARM[rearm])]
];
