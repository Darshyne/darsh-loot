/** Bench only: scenes 1 to 3 as played by the scenario `scenes-essai`. The number is the protocol's step. */
import { part, word } from "./words.mjs";

const TOO_FAR = word("core:Porte.TropLoin");
const CLOSED = word("TrappedTrap.Door.StaysClosed");
const heard = (r, words) => [...(r?.said ?? []), ...(r?.chat ?? [])].some(s => s.includes(words));

async function doors({ gm, player, set, say, id, put, fr, shoot }) {
  const click = key => player("return door(args.id);", { id: id("wall", key) });
  const menu = key => player("const p = center(canvas.scene.walls.get(args.id)); const r = await right(p, args.hold); closeMenu(); return r;", { id: id("wall", key), hold: id("token", "hero") });
  const refused = r => (r.ds !== 1) && !r.sounds.length && (!fr || heard(r, TOO_FAR));
  let r = await click("near"); say(1, (r.ds === 1) && r.sounds.length > 0, r);
  r = await click("near"); say(2, (r.ds === 0) && r.sounds.length > 0, r);
  r = await click("far"); say(3, refused(r), r); await shoot("etape-3", "player");
  r = await click("locked"); say(4, refused(r) && (r.ds === 2), r);
  r = await menu("locked"); say(5, r.labels.some(l => /^(Ouvrir|Open)/.test(l)) && !r.labels.some(l => /Crocheter|Forcer|Pick|Force/.test(l)), r.labels);
  await put("tiny", 11, 2); r = await click("far"); say(6, r.ds === 1, r);
  await put("hero", 11, 6); r = await click("locked"); say(7, (r.ds === 2) && r.sounds.includes("test") && !r.said.length, r);
  r = await menu("locked"); say(8, !fr || (r.labels.some(l => l.startsWith(word("core:Menu.Crocheter"))) && r.labels.some(l => l.startsWith(word("core:Menu.Forcer")))), r.labels);
  r = await player("return told(async () => { await right(center(canvas.scene.walls.get(args.id)), args.hold); return choose(args.label); }, 2500);", { id: id("wall", "locked"), hold: id("token", "hero"), label: fr ? word("core:Menu.Ouvrir") : "Open" }); say("8 (« Ouvrir »)", r.result && (!fr || heard(r, word("core:Porte.Verrouillee"))), r);
  r = await gm("canvas.tokens.releaseAll(); return door(args.id);", { id: id("wall", "far") }); say(9, (r.ds === 0) && !r.said.length, r);
  const seen = await player("return !!canvas.walls.get(args.id).doorControl?.visible;", { id: id("wall", "secret") }), gmSees = await gm("return !!canvas.walls.get(args.id).doorControl?.visible;", { id: id("wall", "secret") });
  say(10, !seen && gmSees, { player: seen, gm: gmSees });
  await put("hero", 4, 3); await put("tiny", 2, 5);
  await set("dnd5e-combat", "doorReach", false); r = await click("far"); say(11, r.ds === 1, r); await set("dnd5e-combat", "doorReach", true);
}

async function trapped({ gm, player, set, say, id, put, fr, pause, shoot }) {
  const life = key => gm("return hp(args.id);", { id: id("token", key) });
  const click = key => player("return door(args.id, 2500);", { id: id("wall", key) });
  const lost = async (key, act) => { const was = await life(key), r = await act(); await pause(800); return { lost: was - (await life(key)), ...r }; };
  let r = await lost("hero", () => click("unseen")); say(1, (r.ds === 0) && (r.lost === 5) && (!fr || heard(r, CLOSED)), r); await shoot("etape-1", "player");
  r = await lost("hero", () => click("unseen")); say(2, (r.ds === 1) && !r.lost, r);
  await put("hero", 5, 5); r = await click("spotted");
  let w = await player("const d = dialog(); return { title: d?.title, buttons: [...(d?.element.querySelectorAll('button[data-action]') ?? [])].map(b => b.textContent.trim()) };");
  say(3, !fr || ((w.title === word("TrappedTrap.GateTitle")) && [word("TrappedTrap.GateDisarm"), word("TrappedTrap.GateOpen")].every(b => w.buttons.includes(b))), w); await shoot("etape-3", "player");
  await put("hero", 2, 2);
  r = await lost("hero", () => player("const w = args.id, r = await told(() => press('open'), 2500); return { ds: canvas.scene.walls.get(w).ds, ...r };", { id: id("wall", "spotted") }));
  say(4, r.result && (r.ds === 0) && !r.lost && (!fr || heard(r, TOO_FAR)), r);
  await put("tiny", 5, 8); await put("small", 2, 5); r = await lost("tiny", () => click("small")); say(5, (r.ds === 0) && (r.lost === 5), r);
  const walk = key => player("await token(args.id).update({ x: 700, y: 800 }, { animate: false, teleport: true }); return told(() => token(args.id).update({ x: 900 }), 3500);", { id: id("token", key) });
  await gm("await canvas.scene.walls.get(args.id).update({ ds: 1 }); return true;", { id: id("wall", "small") });
  r = await lost("tiny", () => walk("tiny")); say(6, !r.lost, r);
  await put("tiny", 2, 9); r = await lost("small", () => walk("small")); say(7, r.lost === 5, r);
  await put("small", 2, 7); await put("hero", 8, 4);
  const search = () => player("return told(async () => { await right(cell(9, 4), args.hold); return choose(args.label); }, 3000);", { hold: id("token", "hero"), label: fr ? word("Window.SearchContainer") : "Search" });
  r = await lost("hero", search); say(8, r.result && (r.lost === 5) && (!fr || heard(r, word("TrappedTrap.StaysClosed", { name: "Coffre ancien" }))), r);
  r = await lost("hero", search); w = await player("const a = windows().map(a => [a.title, /Lanterne/.test(a.element.innerHTML), a.element.textContent.replace(/\\s+/g, ' ').slice(0, 400)]); await wait(300); return a;"); await shoot("etape-9", "player"); await player("await closeAll(); return true;"); say(9, !r.lost && w.some(a => a[1] && (!fr || a[0].includes("Coffre ancien"))), { ...r, windows: w });
  await put("hero", 13, 2); r = await lost("hero", () => click("again")); say(10, (r.ds === 0) && (r.lost === 5), r);
  const anyway = () => player("return told(async () => { const w = canvas.walls.get(args.id), c = w.doorControl; c._onMouseDown({ button: 0, type: 'pointerdown', target: c, currentTarget: c, stopPropagation() {}, preventDefault() {} }); const title = (await until(dialog, 2500))?.title; await press('open'); await wait(2000); return { title, ds: w.document.ds }; });", { id: id("wall", "again") });
  r = await lost("hero", anyway); const shut = await click("again"), more = await lost("hero", anyway);
  say(11, (r.result.ds === 1) && !r.lost && (shut.ds === 0) && (more.result.ds === 0) && (more.lost === 5), { opens: r, shut: shut.ds, again: more });
  await put("hero", 2, 2); await set("dnd5e-combat", "doorReach", false);
  const mark = await gm("return game.messages.size;"); r = await click("away"); await set("dnd5e-combat", "doorReach", true);
  const gmTold = await gm("return [...document.querySelectorAll('#notifications .notification')].map(n => n.textContent.trim()).concat(game.messages.contents.slice(args.mark).map(m => m.content));", { mark });
  say(12, (r.ds === 0) && (!fr || gmTold.some(t => t.includes(part("TrappedTrap.Door.SetOffFromAfar")))), { ...r, gmTold });
  // A trap that goes off in a running combat: it strikes at once, the turn order untouched. Set off by hand by the GM: the GM's window.
  await put("hero", 13, 8);
  const order = "game.combats.find(c => c.started && (c.scene?.id === canvas.scene.id))?.turns.map(t => t.name) ?? []";
  const turns = await gm(`const c = await Combat.implementation.create({ scene: canvas.scene.id, active: true });
    await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.id, sceneId: canvas.scene.id, initiative: 10 }]); await c.startCombat(); return ${order};`, { id: id("token", "hero") });
  r = await lost("hero", () => click("pause"));
  const state = await gm(`const open = () => windows().some(a => (game.i18n.lang === "fr") ? a.title === args.title : /Trap/.test(a.title));
    await wait(1500); const own = open(); await right(center(canvas.scene.walls.get(args.id))); await choose(args.fire); closeMenu(); await until(open, 8000);
    return { own, trap: open(), after: ${order} };`, { title: word("TrapWindow.Title", { name: "Fléchette" }), id: id("wall", "pause"), fire: fr ? word("TrapMenu.Fire") : "Set off the trap" });
  say(13, (r.ds === 0) && (r.lost === 5) && !state.own && (turns.length === 1) && (String(state.after) === String(turns)), { ...r, ...state, turns }); await shoot("etape-13");
  r = await gm(`const d0 = new Set(windows().map(a => a.id)); const r = await door(args.id, 1200); const d = windows().filter(a => !d0.has(a.id)).at(-1);
    const seen = { title: d?.title, buttons: [...(d?.element.querySelectorAll("button[data-action]") ?? [])].map(b => b.textContent.trim()) };
    [...(d?.element.querySelectorAll("button") ?? [])].find(b => /quand même|anyway/i.test(b.textContent))?.click(); await wait(1500); return { before: r.ds, ...seen, ds: canvas.scene.walls.get(args.id).ds };`, { id: id("wall", "pause") });
  say(14, state.trap && (r.before === 0) && (r.ds === 1) && (!fr || (r.title === word("TrappedTrap.ReleaseTitle"))), r);
  await gm("for ( const c of game.combats.filter(c => c.scene?.id === canvas.scene.id) ) await c.delete(); await closeAll(); return true;");
}

async function searching({ gm, player, set, say, id, put, fr, pause, shoot }) {
  const hold = id("token", "hero"), label = fr ? word("Hidden.Search") : "Search the surroundings", traps = fr ? word("Hidden.SearchTraps") : "Search for traps";
  const around = extra => player(`return told(async () => { const m = await right(center(token(args.hold)), args.hold); if ( !(await choose(args.label)) ) return m.labels; ${extra} }, args.ms ?? 1500);`, { hold, label });
  let r = await around("await wait(3000); await token(args.hold).update({ y: 400 }, { animate: false }); await wait(9000);"); say(1, !r.rolls && (!fr || heard(r, word("Hidden.Interrupted", { name: "Aventurière" }))), r);
  await put("hero", 3, 3);
  r = await player(`const at = Date.now(); let rolled = 0; const h = Hooks.on("createChatMessage", m => { if ( m.rolls.length ) rolled = Date.now() - at; });
    const out = await told(async () => { await right(center(token(args.hold)), args.hold); await choose(args.label); await wait(5000); }, 500); globalThis.dasEssaiSearch = { h, at, out: out.said }; return { half: rolled };`, { hold, label });
  await shoot("etape-2-barre", "player");
  const end = await player("const r = await told(() => until(() => game.messages.contents.at(-1)?.rolls.length || [...document.querySelectorAll('#notifications .notification')].some(n => /cachette|hiding/i.test(n.textContent)), 12000), 4000); const b = globalThis.dasEssaiSearch; Hooks.off('createChatMessage', b.h); return { ...r, notices: [...document.querySelectorAll('#notifications .notification')].map(n => n.textContent.trim()) };");
  say(2, !r.half && (end.rolls === 1), { half: r.half, ...end });
  const found = await gm("return !!canvas.scene.regions.get(args.id).behaviors.contents[0].system.hidden.found;", { id: id("region", "cache") }); say(3, found && (!fr || (heard(end, word("Hidden.Found.Cache")) && ![...end.said, ...end.notices, ...end.chat].some(s => s.includes(part("core:Chercher.Rien"))))), { found, chat: end.chat, said: end.said, notices: end.notices });
  r = await around("await until(dialog, 5000); const d = dialog(), t = d?.element.textContent.replace(/\\s+/g, ' ').trim(); await d?.close(); return t;"); say(4, !r.rolls && (!fr || (r.result ?? "").includes(word("Hidden.Cooldown", { name: "Aventurière", minutes: 1 }))), r);
  await player("await closeAll(); return true;"); await set("darsh-loot", "searchCooldown", 0);
  const aimed = async (col, row, at) => { await put("hero", ...at); return player("return told(async () => { const m = await right(cell(args.col, args.row), args.hold); if ( !(await choose(args.traps)) ) return m.labels; await wait(11500); }, 3000);", { col, row, hold, traps }); };
  r = await aimed(9, 2, [8, 2]); say(5, (r.rolls === 1) && (!fr || heard(r, word("Hidden.Found.Trap"))), r);
  for ( const [step, row, name] of [[6, 4, "bleu"], [7, 4, "bleu"], [8, 6, "vert"]] ) { r = await aimed(9, row, [8, row]); say(step, (r.rolls === 1) && (!fr || heard(r, word("Hidden.NothingOn", { name: `Coffre ${name}` }))), r); }
  await put("hero", 13, 6);
  r = await player("return told(async () => { const m = await right(center(canvas.scene.walls.get(args.id)), args.hold); if ( !(await choose(args.traps)) ) return m.labels; await wait(11500); }, 3000);", { id: id("wall", "trapped"), hold, traps });
  say(9, !fr || (heard(r, word("Hidden.Found.Trap")) && heard(r, word("Hidden.SearchingTraps", { name: "Aventurière", object: "@TrappedTrap.ThisDoor" }))), r);
  await set("darsh-loot", "searchCooldown", 1); await pause(200);
}

export const FIRST_PLAYS = { portes: doors, pieges: trapped, fouille: searching };
