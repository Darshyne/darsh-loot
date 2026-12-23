/** Bench only: scene 5, steps 22 to 24: the player aims at a pile, Tab chooses the token the click takes. Everything is really launched. */
import { word } from "./words.mjs";

/** The Mage's action by its name or its identifier, aimed at `args.p`; what the banner says and what is framed after each key; then the hit points. */
const AIM = `const mage = token(args.mage); await closeAll(); mage.object.control({ releaseOthers: true }); await look(args.p);
const pile = await import("/modules/dnd5e-combat/scripts/ui/aim-stack.mjs"), outline = await import("/modules/dnd5e-combat/scripts/ui/menu-outline.mjs"), ui5 = game.modules.get("dnd5e-combat").api.ui;
const named = u => u ? (fromUuidSync(u, { strict: false })?.name ?? u) : null;
const seen = () => { const now = pile.aimPileNow(); return { line: now.line, chosen: named(now.chosen), frame: named(outline.menuOutlineNow()?.about ?? null) }; };
const tab = async shift => { for ( const type of ["keydown", "keyup"] ) document.body.dispatchEvent(new KeyboardEvent(type, { key: "Tab", code: "Tab", shiftKey: shift, bubbles: true, cancelable: true })); await wait(450); };
const life = () => Object.fromEntries(args.ids.map(id => [token(id).name, hp(id)])), before = life(), uses = [], keys = [];
const hook = Hooks.on("dnd5e.postUseActivity", a => { uses.push([a.item.name, [...game.user.targets].map(t => t.document.name)]); });
const item = mage.actor.items.find(i => (i.name === args.item) || (i.system.identifier === args.item)), act = item.system.activities.contents[0];
act.use({}, { configure: false }, {}).catch(err => console.error(err));
const open = !!(await until(() => ui5.targeting(), 6000)); await wait(300);
send("pointermove", { x: args.p.x + 3, y: args.p.y }); await wait(300); send("pointermove", args.p); await wait(400); keys.push(seen());
if ( open ) for ( const k of args.keys ) {
  if ( k === "click" ) { send("pointerdown", args.p, { button: 0, buttons: 1 }); await wait(60); send("pointerup", args.p, { button: 0 }); await wait(700); }
  else { await tab(k === "back"); keys.push(seen()); }
}
await wait(6000); Hooks.off("dnd5e.postUseActivity", hook);
const after = life(), lost = Object.fromEntries(Object.keys(before).map(n => [n, before[n] - after[n]]));
return { item: item.name, open, keys, uses, lost, still: !!ui5.targeting(), windows: windows().map(a => a.title) };`;

export async function aiming({ player, say, id, shoot }) {
  const mage = id("token", "mage"), line = (name, rank, count) => word("core:Visee.Pile", { name, rank, count });
  const go = (item, p, keys, ids) => player(AIM, { mage, item, p, keys, ids: ids.map(k => id("token", k)) });
  const lines = (r, expected) => (r.keys.length === expected.length) && expected.every((l, i) => (r.keys[i].line === l));

  let r = await go("Arc (essai)", { x: 1600, y: 1000 }, ["tab", "click"], ["rider", "mount"]); await shoot("etape-22", "player");
  say(22, r.open && lines(r, [line("Cavalière", 1, 2), line("Monture", 2, 2)]) && (r.keys[1].frame === "Monture") && (r.lost.Monture > 0) && !r.lost["Cavalière"] && !r.still, r);

  const pile = { x: 250, y: 950 }, three = ["high", "middle", "low"], names = ["Garde du haut", "Volante du milieu", "Garde du bas"];
  r = await go("Arc (essai)", pile, ["tab", "tab", "back", "tab", "click"], three); await shoot("etape-23", "player");
  say(23, r.open && lines(r, [0, 1, 2, 1, 2].map(i => line(names[i], i + 1, 3))) && (r.keys.at(-1).frame === "Garde du bas") && (r.lost["Garde du bas"] > 0) && !r.lost["Garde du haut"] && !r.lost["Volante du milieu"], r);

  r = await go("magic-missile", pile, ["click", "tab", "tab", "click", "click"], three); await shoot("etape-24", "player");
  const { "Garde du haut": high, "Volante du milieu": middle, "Garde du bas": low } = r.lost;   // a missile: 1d4 + 1
  say(24, r.open && (high >= 2) && (high <= 5) && !middle && (low >= 4) && (low <= 10) && !r.still, r);
}
