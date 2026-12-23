/** Bench only: the last steps of scene 5, tokens stacked with tokens, a door, a mount or one that the GM hides. */
import { aiming } from "./bench-plays-aim.mjs";
import { word } from "./words.mjs";

export async function stacks({ gm, player, say, id, fr, shoot }) {
  if ( !fr ) return say("15–21", true, "played in French only");
  const at = (x, y, hold=null) => ({ x: (x * 100) + 50, y: (y * 100) + 50, hold });
  /** The pile's menu on one client, then the menu each of its portraits gives: `{ portraits, menus: { name: labels } }`. */
  const open = (side, p) => side(`const r = await right({ x: args.x, y: args.y }, args.hold), menus = {}; for ( const n of r.portraits ) menus[n] = (await portrait(n)).labels; return { portraits: r.portraits, menus, held: canvas.tokens.controlled.length };`, p);
  const names = (r, expected) => (r.portraits.length === expected.length) && expected.every(n => r.portraits.includes(n) && r.menus[n].length);
  const has = (labels, key, data) => (labels ?? []).some(l => l.startsWith(word(key, data)));

  let r = await open(gm, at(2, 9)); await shoot("etape-15");
  say(15, names(r, ["Garde du bas", "Volante du milieu", "Garde du haut"]) && !r.held, r);
  r = await open(gm, at(6, 10)); await shoot("etape-16"); say(16, names(r, ["Ogre", "Rat"]), r);
  r = await open(player, at(10, 9, id("token", "looter"))); await shoot("etape-17", "player");
  say(17, names(r, ["Halfelin", "Garde mort", "Coffre du dessous"]) && has(r.menus["Coffre du dessous"], "Window.SearchContainer")
    && r.menus["Garde mort"].some(l => l.startsWith("Fouiller")) && !has(r.menus["Halfelin"], "Window.SearchCorpse"), r);
  r = await open(gm, at(13, 9)); await shoot("etape-18"); say(18, names(r, [word("core:Menu.Porte"), "Garde de la porte"]), r);

  const rider = id("token", "rider"), mount = id("token", "mount");
  r = await player("const m = await right({ x: args.x, y: args.y }, args.hold); const c = await choose(args.label); await wait(2500); const t = token(args.hold); return { labels: m.labels, c, x: t._source.x, y: t._source.y };", { ...at(16, 9, rider), label: word("core:Monture.Monter", { name: "Monture" }) });
  await shoot("etape-19", "player"); say(19, r.c && (r.x === 1550) && (r.y === 950), r);
  const pile = await gm("const r = await right({ x: args.x, y: args.y }); return r.portraits;", at(15.5, 9.5)), one = await gm("return pickRight('Monture');"), two = await gm("return pickRight('Cavalière');");
  await shoot("etape-20"); say(20, (pile.length === 2) && (one.held.join() === mount) && (two.held.join() === rider), { pile, one, two });

  const theirs = await open(player, at(19, 9, id("token", "over"))), mine = await open(gm, at(19, 9)); await shoot("etape-21", "player");
  say(21, !theirs.portraits.length && names(mine, ["Familier du dessus", "Garde caché"]), { player: theirs, gm: mine });
  await player("closeMenu(); return true;"); await gm("closeMenu(); canvas.tokens.releaseAll(); return true;");
  await aiming({ player, gm, say, id, shoot });
}
