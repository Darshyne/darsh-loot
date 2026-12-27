/** Bench only: scenes 4 to 7 as played by the scenario `scenes-essai`. The number is the protocol's step. */
import { ALARM } from "./bench-console.mjs";
import { corpseClick } from "./bench-plays-click.mjs";
import { stacks } from "./bench-plays-stack.mjs";
import { part, word } from "./words.mjs";

const heard = (r, words) => [...(r?.said ?? []), ...(r?.chat ?? [])].some(s => s.includes(words));

async function trapWindow({ gm, say, id, fr, shoot, reload }) {
  if ( !fr ) return say("—", true, "played in French only");
  const menu = (col, row) => gm("const r = await right(cell(args.col, args.row)); closeMenu(); return r.labels;", { col, row });
  const act = (col, row, label, then="", ms=1500) => gm(`return told(async () => { const m = await right(cell(args.col, args.row)); if ( !(await choose(args.label)) ) return m.labels; ${then} }, args.ms);`, { col, row, label, ms });
  const EDITOR = "const w = await until(() => windows().find(a => a.element.querySelector('.dlo-trap-editor') || /^Piège/.test(a.title)));";
  const button = text => `[...w.element.querySelectorAll("button, a")].find(b => b.textContent.trim() === "${text}")`;
  let r = await act(2, 2, word("PlaceMenu.TrapChest"), `${EDITOR} return w ? [w.title, w.element.textContent.includes(${JSON.stringify(word("TrapEditor.Which.Legend"))})] : null;`); say(1, r.result?.[1] === true, r.result); await shoot("etape-1");
  const save = "w.element.querySelector('button[data-action=save], button[type=submit]') ?? " + button(word("TrapEditor.Save"));
  r = await gm(`return told(async () => { ${EDITOR} w.element.querySelector('input[name="dlo-which"][value="own"]').click(); await wait(700); w.element.querySelector('[data-action="newSimple"]').click(); await wait(700);
    const fill = async (key, value) => { const e = w.element.querySelector('[data-simple="' + key + '"]'); e.value = value; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); await wait(400); };
    await fill("name", "Aiguille"); await fill("kind", "save"); await fill("ability", "dex"); await fill("dc", "12"); await fill("formula", "1d4 + 1"); await fill("type", "poison"); await fill("condition", "poisoned"); });`); await shoot("etape-2");
  r = await gm(`return told(async () => { ${EDITOR} (${save}).click(); }, 2500);`); say(2, heard(r, word("TrapEditor.Saved")), r);
  r = await menu(2, 2); say(3, !r.includes(word("PlaceMenu.TrapChest")) && r.some(l => l.startsWith(word("TrapMenu.Configure"))), r);
  r = await act(2, 2, word("TrapMenu.Configure"), `${EDITOR} return { values: [...w.element.querySelectorAll("[data-simple]")].map(e => e.value), edit: await (async () => { const had = new Set(windows()); w.element.querySelector('[data-action="editStrike"]').click(); const sheet = await until(() => windows().find(a => !had.has(a)), 4000), title = sheet?.title; await sheet?.close(); return title ?? null; })() };`); await shoot("etape-4"); say(4, ["Aiguille", "12", "1d4 + 1", "poisoned"].every(v => r.result?.values?.includes(v)) && !!r.result.edit && !r.said.some(s => ALARM.test(s)), { ...r.result, said: r.said });
  r = await gm(`const save = foundry.utils.saveDataToFile; let file = null; const click = HTMLAnchorElement.prototype.click, make = URL.createObjectURL; HTMLAnchorElement.prototype.click = function() {}; HTMLAnchorElement.prototype.dispatchEvent = function() { return true; }; URL.createObjectURL = b => { file = b; return make.call(URL, b); };
    const out = await told(async () => { ${EDITOR} ${button(word("TrapExport.Export"))}.click(); await wait(1200); }); HTMLAnchorElement.prototype.click = click; delete HTMLAnchorElement.prototype.dispatchEvent; URL.createObjectURL = make; void save;
    const text = await file?.text(); const back = await told(async () => { ${EDITOR} ${button(word("TrapExport.Import"))}.click(); await wait(800); const d = dialog(), input = d.element.querySelector("input[type=file]"), data = new DataTransfer(); data.items.add(new File([text ?? ""], "piege.json", { type: "application/json" })); input.files = data.files; input.dispatchEvent(new Event("change", { bubbles: true })); await wait(1000);
      const t = d.element.textContent.replace(/\\s+/g, " "), buttons = [...d.element.querySelectorAll("button")].map(b => b.textContent.trim()); await d.close(); return { title: d.title, t, buttons }; });
    return { said: out.said, chat: [], file: text?.length ?? 0, back: back.result };`); say(5, heard(r, part("TrapExport.Done")) && r.back?.title === word("TrapExport.ImportTitle"), r);
  await gm(`${EDITOR} ${button(word("TrapEditor.Cancel"))}?.click(); await wait(800); await closeAll(); return true;`);
  r = await gm(`const w0 = canvas.scene.walls.get(args.id); const m = await right(center(w0)); const c = await choose(${JSON.stringify(word("PlaceMenu.TrapDoor"))}); ${EDITOR} const title = w?.title; ${button(word("TrapEditor.Cancel"))}?.click(); await wait(1200); await closeAll(); return { labels: m.labels, c, title, trap: canvas.scene.walls.get(args.id).getFlag("darsh-loot", "trap")?.enabled ?? false };`, { id: id("wall", "door") }); say(6, r.c && !!r.title && !r.trap, r);
  r = await menu(9.75, 1.75); say(7, r.length > 0 && !r.some(l => /pi[ée]g/i.test(l)), r);
  r = await act(2, 6, word("TrapConvert.Menu"), "await press('yes');", 3000); say(8, heard(r, word("TrapConvert.Done", { name: "Piège à fléchettes" })), r);
  r = await act(2, 6, word("TrapConvert.BackMenu"), "await press('yes');", 3000); say(9, heard(r, word("TrapConvert.BackDone", { name: "Piège à fléchettes" })), r);
  r = await act(10, 6, word("TrapDelete.Menu"), "await press('yes');", 2500); say(10, heard(r, word("TrapDelete.Done", { count: 1 })), r);
  r = await gm("return told(async () => { const b = [...document.querySelectorAll('button.dlo-trap-restore')].filter(b => !b.disabled).at(-1); b?.click(); return !!b; }, 3000);"); say(11, r.result && heard(r, word("TrapDelete.Restored")), r);
  await act(10, 6, word("TrapDelete.Menu"), "await press('yes');", 2500); const back = await reload();
  r = await gm("await until(() => canvas.ready && document.querySelector('.message'), 20000); await wait(1500); const m = [...document.querySelectorAll('.message')].filter(e => e.textContent.includes(args.gone) || e.querySelector('button.dlo-trap-restore')).at(-1); return { text: m?.textContent.replace(/\\s+/g, ' ').trim(), buttons: m?.querySelectorAll('button.dlo-trap-restore').length };", { gone: word("TrapDelete.Expired") });
  say(12, back && !r.buttons && (r.text ?? "").includes(word("TrapDelete.Expired")), r);
  r = await act(13, 6, word("TrapMenu.Fire"), "const w = await until(() => windows().find(a => a.element.classList.contains('dlo-trap-window'))); w?.element.querySelector('button[data-action=fire]')?.click();", 2500); say(13, heard(r, word("TrapReady.Title", { name: "Piège sans effet" })), r);
  await gm("await Actor.implementation.deleteDocuments(game.actors.filter(a => (a.name === 'Aiguille') && (Date.now() - a._stats.createdTime < 600000)).map(a => a.id)); return true;");   // step 2's own actor: the owner's to delete, says the protocol
}

async function menus({ gm, player, set, say, id, put, fr, shoot }) {
  const hero = id("token", "hero"), at = (col, row, hold=null) => player("const r = await right(cell(args.col, args.row), args.hold); return r;", { col, row, hold });
  let r = await gm("return right(cell(2, 2));"); await shoot("etape-1"); say(1, (r.portraits.length === 2) && ["Garde", "Volante"].every(n => r.portraits.includes(n)), r);
  const other = await gm("return { ...(await portrait('Garde')), held: canvas.tokens.controlled.length };"); say(2, other.labels.length > 0 && !other.held, other);
  say(3, !fr || ((other.lines > 1) && (other.labels.at(-2) ?? "").startsWith(word("core:Menu.Hud")) && (other.labels.at(-1) ?? "").startsWith(word("core:Debogueur.Menu"))), { lines: other.lines, end: other.labels.slice(-3) });
  await set("dnd5e-combat", "actorMenuGesture", "hud"); r = await gm("await right(cell(2, 2), null, 1); const on = !!canvas.hud.token?.rendered; await canvas.hud.token?.close(); return on;"); await set("dnd5e-combat", "actorMenuGesture", "right"); say(4, r, { hud: r });
  await set("dnd5e-combat", "tokenHudMenu", false); r = await gm("return right(cell(2, 2));"); await set("dnd5e-combat", "tokenHudMenu", true); say(5, !r.labels.some(l => l.startsWith(fr ? word("core:Menu.Hud") : "Token HUD")), r.labels.slice(-3));
  r = await at(6, 2, hero); const chest = r.portraits.length === 2 ? await player("return portrait(args.name);", { name: "Coffre du menu" }) : null; await shoot("etape-6", "player"); say(6, chest?.labels.some(l => /^(Fouiller|Search)/.test(l)), { portraits: r.portraits, chest: chest?.labels });
  const seven = {};
  for ( const [name, col] of [["trap", 9], ["lever", 12], ["pile", 15]] ) { await put("hero", col, 2); r = name === "pile" ? await at(col - 0.25, 1.75, hero) : await at(col, 2, hero); seven[name] = [r.portraits, r.text.includes("secret")]; }
  say(7, Object.values(seven).every(([p, leak]) => (p.length === 2) && !leak) && (!fr || seven.trap[0].includes("Piège")), seven);
  await put("hero", 14, 7);
  r = await at(9, 6, id("token", "small")); const gmSide = await gm("return right(cell(9, 6));"); say(8, !r.portraits.length && !/coffre|chest/i.test(r.text) && gmSide.portraits.length === 2, { player: r, gm: gmSide.portraits });
  r = await at(12, 6, hero); say(9, !r.portraits.length && !/coffre|chest/i.test(r.text), r.labels);
  r = await at(6, 6, hero); await shoot("etape-10", "player"); say(10, !r.text.includes("Espionne") && (!fr || r.portraits.includes(word("core:Menu.Creature"))), r);
  const empty = await gm("return right(cell(14, 5));"), on = await gm(`closeMenu(); return told(async () => { const b = document.querySelector('[data-tool="das-create"]'); b?.click(); return !!b; }, 1500);`);
  say(11, !empty.labels.some(l => /^Créer|^Create/.test(l)) && on.result && (!fr || heard(on, word("core:CreerScene.Actif"))), { empty: empty.labels, on });
  r = await gm("const r = await right(cell(14, 5)); closeMenu(); await game.settings.set('dnd5e-combat', 'createOnCanvas', false); return r.labels;"); say(12, !fr || [word("PlaceMenu.CreateTrap"), word("PlaceMenu.CreateChest")].every(l => r.some(x => x.startsWith(l))), r);
  await gm("return right(cell(2, 2));"); r = await gm("return pickRight('Garde');"); await shoot("etape-13");
  say(13, (r.held.join() === id("token", "guard")) && (r.portraits[0] === "Garde") && (!fr || (r.tip ?? "").includes(word("core:Menu.PortraitSelectionner"))), r);
  await at(6, 6, hero); const unnamed = fr ? word("core:Menu.Creature") : "Creature", other2 = await player("return pickRight(args.name);", { name: unnamed }), own = await player("return pickRight('Familier');"); await shoot("etape-14", "player");
  say(14, (other2.held.join() === hero) && (other2.tip === unnamed) && (own.held.join() === id("token", "tiny")), { theirs: other2, own });
  await stacks({ gm, player, say, id, fr, shoot });
}

async function lootWalk({ gm, player, say, id, put, fr, shoot }) {
  const hero = id("token", "hero"), was = await player("const w = game.settings.get('darsh-loot', 'clickToLoot'); await game.settings.set('darsh-loot', 'clickToLoot', 'walk'); return w;");
  const SEEN = "const t = token(args.hero); const out = { x: t._source.x, y: t._source.y, held: t.object.controlled, windows: windows().map(a => a.title) }; await closeAll(); return out;";
  let r = await player(`canvas.tokens.releaseAll(); await left(cell(2, 2)); await wait(1500); ${SEEN}`, { hero }); say(1, r.held && !r.windows.length, r);
  r = await player(`await drag(cell(2, 2), cell(4, 2)); ${SEEN}`, { hero }); say(2, (r.x === 400) && !r.windows.length, r);
  r = await player(`token(args.hero).object.control(); await left(cell(2, 2)); await until(() => windows().length, 6000); ${SEEN}`, { hero }); say(3, fr ? r.windows.includes(word("Window.Title", { name: "Garde mort" })) : r.windows.length === 1, r);
  r = await player(`const p = center(token(args.hero)); await drag(p, cell(6, 2)); ${SEEN}`, { hero }); say(4, (r.x === 600) && (r.y === 200), r);
  await put("hero", 8, 2); r = await player("return right(cell(9, 2), args.hero);", { hero }); await shoot("etape-5", "player"); say(5, !r.text.includes("secret") && (!fr || r.labels.some(l => l.startsWith(word("TrappedTrap.Disarm")))), r);
  r = await player("return told(async () => { const c = await choose(args.label); const d = await until(dialog, 4000); const b = [...(d?.element.querySelectorAll('button') ?? [])].find(b => b.textContent.includes(args.go) || /Attempt|Try/.test(b.textContent)); b?.click(); return [c, !!b]; }, 9000);", { label: fr ? word("TrappedTrap.Disarm") : "Disarm", go: word("TrapZone.ConfirmYes") });
  say(6, !r.chat.some(c => c.includes("secret")) && (!fr || heard(r, word("TrapZone.DisarmCard", { name: "Aventurière", trap: "@TrapZone.ThisTrap" }))), r);
  const life = () => gm("return hp(args.id);", { id: id("token", "small") }), full = await life();
  r = await player("await token(args.id).update({ x: 700 }, { animate: false, teleport: true }); return told(() => token(args.id).update({ x: 900 }), 4000);", { id: id("token", "small") }); say(7, (full - (await life()) === 5) && (!fr || heard(r, word("Hazard.HitCard", { name: "Halfelin", hazard: "Flammes" }))), { lost: full - (await life()), ...r });
  await put("small", 2, 6); await put("hero", 11, 6);
  r = await player("return told(async () => { const m = await right(cell(12, 6), args.hero); return [m.labels, await choose(args.label)]; }, 3000);", { hero, label: fr ? word("Mechanism.Use", { name: "Vieux levier" }) : "Use" }); const ds = await gm("return canvas.scene.walls.get(args.id).ds;", { id: id("wall", "gate") }); say(8, ds === 1, { ds, ...r });
  await corpseClick({ player, say, id, put, fr, shoot });
  await player("await game.settings.set('darsh-loot', 'clickToLoot', args.was); return true;", { was });
}

async function fight({ gm, player, set, say, id, fr, shoot, pause }) {
  const FIGHT = "const c = game.combats.find(c => c.scene?.id === canvas.scene.id); ";
  const start = await gm(`${FIGHT} await c.activate(); await c.startCombat(); await wait(2500); return { on: c.combatant?.token.name, size: c.combatants.size };`);
  const hero = id("token", "hero");
  const path = await player(`token(args.hero).object.control({ releaseOthers: true }); const from = cell(1, 2), to = cell(6, 2); await look(from); send("pointerdown", from, { button: 0, buttons: 1 }); await wait(120); for ( let i = 1; i <= 10; i++ ) { send("pointermove", { x: from.x + (i * 50), y: from.y }, { buttons: 1 }); await wait(60); } send("pointermove", to, { buttons: 1 }); await wait(900); const plan = token(args.hero).object._plannedMovement[game.user.id]; return { cost: plan?.foundPath?.at(-1)?.cost ?? null, n: plan?.foundPath?.length, labels: [...document.querySelectorAll(".token-ruler-labels .waypoint-label, #measurement .waypoint-label")].map(e => e.textContent.replace(/\\s+/g, " ").trim()) };`, { hero }); await shoot("etape-1", "player");
  say(1, (start.on === "Aventurière") && path.labels.some(l => /^25\b/.test(l)), { start, path });
  await player("send('pointerup', cell(6, 2), { button: 0 }); await wait(4000); return true;"); let r = await gm("const t = token(args.hero); return { x: t._source.x, y: t._source.y };", { hero }); say(2, r.x === 600, r);
  const end = async (step, name, falls) => {
    for ( let i = 0; (i < 3) && ((await gm(`${FIGHT} return c.combatant?.token.name;`)) !== name); i++ ) { await gm(`${FIGHT} await c.nextTurn(); await wait(1200); return true;`); }
    const at = await gm(`${FIGHT} return c.combatant?.token.name;`), got = await gm(`${FIGHT} const t = c.combatant.token; const r = await told(() => c.nextTurn(), 2500); return { prone: t.actor.statuses.has("prone"), ...r };`);
    const line = got.chat.some(l => l.includes("À terre") || /Prone/.test(l));
    say(step, (at === name) && (got.prone === falls) && (line === falls) && (!falls || !fr || heard(got, word("core:EspacePartage.ATerre", { name }))), { at, ...got });
  };
  await end(3, "Garde A", true); await shoot("etape-3");
  for ( const [step, name] of [[4, "Rat"], [5, "Ogre"], [6, "Garde D"], [7, "Volante"], [8, "Garde F"], [9, "Garde G"]] ) await end(step, name, false);
  await set("dnd5e-combat", "sharedSpaceProne", false); await end(10, "Garde H", false); await set("dnd5e-combat", "sharedSpaceProne", true);
  r = await gm("const a = token(args.id).actor; return { turn: game.combat?.combatant?.token.name, items: a.items.map(i => [i.type, i.name, i.system.quantity ?? null]), slots: a.system.spells.spell2 };", { id: id("token", "mage") });
  say("11 (the Mage has the scroll and the spell)", r.items.some(i => i[0] === "consumable") && r.items.some(i => i[0] === "spell") && (r.slots?.max > 0), r); await pause(100);
}

export const TABLE_PLAYS = { fenetre: trapWindow, menu: menus, butin: lootWalk, combat: fight };
