/** Bench only: scene 8, the two floors, as played by the scenario `scenes-essai`. The number is the protocol's step. */
import { word } from "./words.mjs";

async function levels({ gm, player, say, id, fr, shoot }) {
  if ( !fr ) return say("—", true, "played in French only");
  const hero = id("token", "hero"), low = id("level", "low"), high = id("level", "high");
  const SEEN = "const t = token(args.hero); return { ...r, level: t._source.level, elevation: t._source.elevation, x: t._source.x, y: t._source.y, view: canvas.level.id, windows: windows().map(a => a.title) };";
  const stairs = (level, key, name) => player(`const m = await right(cell(5, 2), args.hero), c = await choose(args.label); await until(() => (token(args.hero)._source.level === args.level) && (canvas.level.id === args.level) && canvas.ready, 20000); await wait(1500); const r = { labels: m.labels, c }; ${SEEN}`,
    { hero, level, label: word(key, { level: name }) });
  /** The menu over the guard: its portraits, its whole text. */
  const guard = () => player("const m = await right(cell(9, 2), args.hero); closeMenu(); return { portraits: m.portraits, labels: m.labels, text: m.text };", { hero });
  const alone = (r, mine, other) => !r.portraits.length && r.labels.length > 0 && !r.text.includes(other) && r.text.includes(mine);
  const life = () => gm("return hp(args.hero);", { hero });
  const walk = (col, row) => player(`const r = await told(() => drag(center(token(args.hero)), cell(args.col, args.row)), 3500); ${SEEN}`, { hero, col, row });
  const view = level => gm("await canvas.scene.view({ level: args.level }); await until(() => (canvas.level.id === args.level) && canvas.ready); await wait(1000); return canvas.level.id;", { level });

  let r = await stairs(high, "core:Menu.Monter", "Étage"); await shoot("etape-1", "player");
  say(1, r.c && (r.level === high) && (r.view === high) && (r.elevation === 10) && !r.windows.length, r);
  r = await guard(); await shoot("etape-2", "player"); say(2, alone(r, "Garde de l'étage", "Garde du rez-de-chaussée"), r);
  r = await player(`const m = await right(cell(13, 2), args.hero), c = await choose(args.label); await until(() => windows().length, 15000); await wait(1200); const r = { labels: m.labels, portraits: m.portraits, c, text: windows().map(a => a.element.textContent.replace(/\\s+/g, " ")).join(" ") }; ${SEEN}`, { hero, label: word("Window.SearchContainer") });
  await shoot("etape-3", "player");
  const shown = `${r.windows.join(" ")} ${r.text}`;
  say(3, r.c && !r.portraits.length && shown.includes("Coffre de l'étage") && !shown.includes("Coffre du rez-de-chaussée"), r);
  await player("await closeAll(); return true;");
  const full = await life();
  r = await walk(4, 6); await shoot("etape-4", "player"); let left = await life();
  say(4, (r.x === 400) && (r.y === 600) && (r.level === high) && (left === full) && !r.said.length && !r.chat.length, { ...r, full, left });
  const seen = await view(high);
  r = await gm("return door(args.id);", { id: id("wall", "high door") }); await shoot("etape-5"); say(5, (seen === high) && (r.ds === 1), { ...r, seen });
  r = await view(low); const below = await gm("return canvas.scene.walls.get(args.id).ds;", { id: id("wall", "low door") }); await shoot("etape-6"); say(6, (r === low) && (below === 0), { view: r, below });
  r = await stairs(low, "core:Menu.Descendre", "Rez-de-chaussée"); await shoot("etape-7", "player");
  say(7, r.c && (r.level === low) && (r.view === low) && (r.elevation === 0) && !r.windows.length, r);
  r = await guard(); await shoot("etape-8", "player"); say(8, alone(r, "Garde du rez-de-chaussée", "Garde de l'étage"), r);
  r = await walk(4, 6); left = await life(); await shoot("etape-9", "player"); say(9, (left === full - 5) && (r.level === low), { ...r, full, left });
}

export const LEVEL_PLAYS = { etages: levels };
