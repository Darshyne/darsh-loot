/**
 * The owner's test scenes (tools/essai/): the very macro they paste, run as they run it, then the protocol played on it by the GM's client and a
 * real PLAYER client, in the order of the protocol's steps.
 *  1. the macro: its window, « Créer »; eight scenes, each opens on both clients, every wall, token, chest, trap and spot where the layouts say;
 *  2. the steps: named here « <scene> <step> »; what they expect is what the protocol says (steps-*.mjs);
 *  3. run again: the same ids, no duplicate; « remove »: nothing of it left, and nothing else gone.
 * French sentences are compared only when the clients are in French (`LANGUE=fr`). Pictures go to the bench's `preuves/scenes-essai/`.
 * Restored: the settings, the viewed and the active scene, the pause; the scenes are removed.
 *
 *   LANGUE=fr npm run banc:passe -- --banc auto --sans-rejeu --module darsh-loot "<worktree>" "<this file's full path>"
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { LAYOUTS, STEPS } from "../essai/build.mjs";
import { bundle } from "../essai/bundle.mjs";
import { idOf } from "../essai/kit.mjs";
import { ALARM, OURS, listen, report } from "../essai/bench-console.mjs";
import { PAGE } from "../essai/bench-page.mjs";
import { AFTER } from "../essai/bench-plays-after.mjs";
import { PLAYS } from "../essai/bench-plays.mjs";

const tell = r => JSON.stringify(r);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Pictures and consoles of both clients, through the bench's own debugging ports. Outside the bench: none. */
async function witness(log) {
  const driver = process.env.BANC_JOUEUR;
  if ( !driver ) return { shoot: async () => {}, ear: null };
  const { BANC } = await import(pathToFileURL(join(dirname(driver), "..", "config.mjs")).href);
  const puppeteer = createRequire(driver)("puppeteer-core"), folder = join(dirname(driver), "..", "preuves", "scenes-essai");
  mkdirSync(folder, { recursive: true });
  const ear = await listen(puppeteer, { GM: BANC.debugPort, player: BANC.debugPortJoueur });
  const shoot = async (name, who="gm") => {
    let browser = null;
    try {
      browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${who === "gm" ? BANC.debugPort : BANC.debugPortJoueur}`, defaultViewport: null });
      const page = (await browser.pages()).find(p => /\/game/.test(p.url()));
      const file = join(folder, `${name}.png`);
      await page.screenshot({ path: file });
      log(`picture: ${file}`);
    } catch(err) { log(`no picture ${name}: ${err.message}`); }
    finally { await browser?.disconnect(); }
  };
  return { shoot, ear, folder };
}

const COUNT = `const list = c => c.filter(d => d.getFlag("darsh-loot", "essai") === true).map(d => d.id).sort();
  return { scenes: list(game.scenes), actors: list(game.actors), items: list(game.items), journals: list(game.journal), folders: list(game.folders), fights: game.combats.size,
    all: { scenes: game.scenes.size, actors: game.actors.size, items: game.items.size, journals: game.journal.size, folders: game.folders.size } };`;

const SETTINGS = [["darsh-loot", "searchCooldown", 1], ["darsh-loot", "searchMerge", true], ["darsh-loot", "searchDuration", 10], ["dnd5e-combat", "doorReach", true], ["dnd5e-combat", "sharedSpaceProne", true]];

export default {
  name: "loot — the owner's test scenes: the macro builds them, the protocol's steps hold for a real player, built twice, removed",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}) => (await ctx.call("run-script", { code: PAGE + code, args, waitMs: 30000 }))?.result;
    const player = (code, args={}) => ctx.asPlayer(PAGE + code, args);
    const start = await gm(`const u = game.users.find(u => u.name === "claude player");
      return { player: u?.id ?? null, lang: game.i18n.lang, view: canvas.scene?.id, active: game.scenes.active?.id ?? null, paused: game.paused,
        settings: args.list.map(([m, k]) => [m, k, game.settings.get(m, k)]) };`, { list: SETTINGS });
    if ( !start?.player ) { ctx.log("no user « claude player »: not applicable"); return; }
    const { shoot, ear, folder } = await witness(ctx.log), heard = (step, quiet) => ear?.mark(step, quiet);
    ctx.restore(() => ear?.close());
    const before = await gm(COUNT), LIST = "return ['scenes', 'actors', 'items', 'journal', 'folders'].flatMap(k => game[k].map(d => [d.id, k + ' « ' + d.name + ' », ' + (d.folder?.name ?? 'no folder') + ', ' + (d._stats?.compendiumSource ?? '')]));", known = new Set((await gm(LIST)).map(([id]) => id));
    const set = (module, key, value) => gm("await game.settings.set(args.module, args.key, args.value); return true;", { module, key, value });

    // The witness for the consoles: a plain scene on both clients, no step played.
    const plain = await gm("const s = await Scene.implementation.create({ name: 'DAS · plain witness', width: 1000, height: 1000, padding: 0, tokenVision: false }); await s.activate(); await onScene(s.id); await wait(3000); return s.id;");
    await player("return onScene(args.id);", { id: plain });
    heard("plain scene, no step", true);
    // the active scene put back first: without one, Foundry makes the next scene created active, and « activate » then opens nothing
    await gm("if ( args.active ) await game.scenes.get(args.active)?.activate(); if ( args.back ) { await game.scenes.get(args.back)?.view(); await onScene(args.back); } await game.scenes.get(args.id)?.delete(); await wait(1500); return true;", { id: plain, back: start.view, active: start.active });
    heard("back from the plain scene", true);

    // The macro's text, kept in the page: its functions, and `runEssai`, what the owner's click does.
    const text = bundle("globalThis.dasEssai = { buildEssai, removeEssai, runEssai, refusal, settingsToTell }; return refusal();");
    const paste = async () => (await ctx.call("run-script", { code: text, args: {}, waitMs: 30000 }))?.result, loaded = await paste();   // alone: as pasted
    ctx.expect((loaded ?? null) === null, `the macro accepts this world (${tell(loaded)})`);
    /** F5 on the GM's page, then the macro's functions put back. */
    const reload = async () => {
      const booted = (await ctx.engine("status")).bootedAt;
      await ctx.engine("reload").catch(() => {});
      for ( const end = Date.now() + 120000; Date.now() < end; await pause(2000) ) {
        const now = await ctx.engine("status").catch(() => null);
        if ( now?.ready && (now.bootedAt !== booted) ) { await pause(3000); await paste(); return true; }
      }
      return false;
    };
    /** Longer than a script may last: started, then waited for. */
    const long = async code => {
      await gm(`globalThis.dasEssaiDone = null; (async () => { ${code} })().then(r => { globalThis.dasEssaiDone = { ok: r ?? true }; }, err => { globalThis.dasEssaiDone = { error: err.stack }; }); return true;`);
      for ( let i = 0; i < 90; i++ ) { const done = await gm("return globalThis.dasEssaiDone;"); if ( done ) return done; await pause(1000); }
      return { error: "too long" };
    };
    ctx.restore(async () => {
      for ( const [m, k, v] of start.settings ) await set(m, k, v);
      const gone = await long("return globalThis.dasEssai.removeEssai();");
      if ( gone.error ) ctx.log(gone.error);
      await gm(`if ( args.active ) await game.scenes.get(args.active)?.activate(); if ( args.view ) await game.scenes.get(args.view)?.view(); if ( game.paused !== args.paused ) await game.togglePause(args.paused, { broadcast: true });
        delete globalThis.dasEssai; delete globalThis.dasEssaiDone; return true;`, start);
    });
    for ( const [m, k, v] of SETTINGS ) await set(m, k, v);
    if ( start.paused ) await gm("await game.togglePause(false, { broadcast: true }); return true;");

    // 1. As the owner does it: the macro, its window, « Créer ».
    const asked = await gm(`globalThis.dasEssaiDone = null; globalThis.dasEssai.runEssai().then(() => { globalThis.dasEssaiDone = { ok: true }; });
      const d = await until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.querySelector('button[data-action="build"]')));   // not another module's window
      const seen = { text: d?.element.textContent.replace(/\\s+/g, " ").trim(), player: d?.element.querySelector("select")?.value }; d?.element.querySelector('button[data-action="build"]')?.click(); return seen;`);
    const began = Date.now();
    for ( let i = 0; (i < 120) && !(await gm("return globalThis.dasEssaiDone;")); i++ ) await pause(1000);
    const built = await gm(COUNT);
    ctx.log(`built in ${Math.round((Date.now() - began) / 1000)} s; window: ${asked?.text}`);
    if ( !ctx.expect((asked?.player === start.player) && (built.scenes.length === LAYOUTS.length), `« Créer »: ${built.scenes.length} scenes, for the player chosen in the window`) ) {
      ctx.log(tell(await gm("return [...document.querySelectorAll('#notifications .notification')].map(n => n.textContent);"))); return;
    }
    const notes = await gm("return [...document.querySelectorAll('#notifications .notification')].map(n => n.textContent.trim());");
    ctx.log(`said: ${tell(notes)}`);
    const errs = (await ctx.call("get-client-errors", {}).catch(() => null))?.entries ?? [];
    ctx.log(`client errors: ${tell(errs.filter(e => e.level !== "log").map(e => e.text)).slice(0, 2500)}`);

    heard("macro, « Créer »");

    const only = process.env.ESSAI_SCENES?.split(",");
    /** Every red and yellow line of both consoles; one red line of ours fails the run. */
    let printed = false;
    const listened = () => {
      if ( !ear || printed ) return;
      printed = true;
      heard("end");
      const rows = report(ear.entries), ours = rows.filter(r => (r.level === "error") && OURS.includes(r.source)), file = join(folder, `console${only ? `-${only.join("-")}` : ""}.json`);
      writeFileSync(file, JSON.stringify(rows, null, 2));
      for ( const r of rows ) ctx.log(`console ${r.who} ${r.level} [${r.source}] ${r.step}${r.plain ? " (also on a plain scene)" : ""} ×${r.times}: ${r.text.split("\n")[0].slice(0, 220)}${r.through.length ? ` <- ${r.through.join(" <- ")}` : ""}`);
      ctx.log(`consoles: ${file}`);
      ctx.expect(!ours.length, `no console error from ${OURS.join(" or ")} on either client (${rows.length} line(s) listed, ${ours.length} of ours in red)`);
      const alarms = rows.filter(r => ALARM.test(r.text)).map(r => `${r.who} ${r.step}`);
      ctx.expect(!alarms.length, `« DAS a relevé une erreur » is never shown (${alarms.join(", ") || "none"})`);
    };

    /** The GM's page on that scene, asked in short calls; what holds it is told when it does not come. */
    const opens = async id => {
      let at = null;
      for ( let i = 0; i < 40; i++ ) {
        at = await gm("return { scene: canvas.scene?.id ?? null, ready: canvas.ready, loading: canvas.loading, active: game.scenes.active?.id ?? null, tab: document.visibilityState, focus: document.hasFocus(), windows: windows().map(a => a.title) };").catch(err => ({ error: err.message }));
        if ( (at.scene === id) && at.ready ) { await pause(1200); return true; }
        await pause(1000);
      }
      ctx.log(`the GM's page does not open ${id}: ${tell(at)}`);
      return false;
    };

    // 2. Scene by scene.
    ctx.restore(listened);   // interrupted: what the consoles held is still written
    for ( const [i, layout] of LAYOUTS.entries() ) {
      if ( only && !only.includes(layout.key) ) continue;
      const id = idOf(`scene ${layout.key}`), title = STEPS[i].title;
      const errors = await gm("globalThis.dasEssaiErrors = []; globalThis.dasEssaiHook ??= Hooks.on('error', (where, err) => globalThis.dasEssaiErrors.push(where + ': ' + err?.message)); game.scenes.get(args.id).activate(); return true;", { id }) && (await opens(id));
      const there = await player("return onScene(args.id);", { id });
      ctx.expect(errors && (there || !STEPS[i].steps.some(s => s.who === "J")), `${title}: opens on both clients`);
      const state = await gm(`const s = game.scenes.get(args.id); return { walls: s.walls.size, tokens: s.tokens.size, dead: s.tokens.filter(t => t.actor.statuses.has("dead")).length, regions: s.regions.contents.map(r => r.name), notes: s.notes.size, drawings: s.drawings.size,
        stores: s.regions.filter(r => r.behaviors.some(b => fromUuidSync(b.system.actor ?? "", { strict: false })?.items.some(i => i.name.startsWith("Lanterne")))).length, wrong: globalThis.dasEssaiErrors };`, { id });
      const chests = (layout.regions ?? []).filter(r => r.behaviors[0].type.endsWith(".container")).length;
      ctx.expect((state.walls === (layout.walls ?? []).length) && (state.tokens === layout.tokens.length) && (state.dead === layout.tokens.filter(t => t.dead).length) && (state.stores === chests)
        && (layout.regions ?? []).every(r => state.regions.includes(r.name)) && (state.regions.length >= (layout.regions?.length ?? 0) + (layout.piles?.length ?? 0)) && !state.wrong.length, `${title}: everything is there (${tell(state)})`);
      const view = `await closeAll(); ui.notifications.clear(); await canvas.animatePan({ x: ${layout.cols * 50}, y: ${layout.rows * 50}, scale: Math.min((window.innerWidth - 380) / ${layout.cols * 100}, (window.innerHeight - 40) / ${layout.rows * 100}), duration: 0 }); await wait(700); return true;`;
      await gm(view); if ( there ) await player(view);
      await shoot(`${i + 1}-${layout.key}-mj`);
      if ( there ) await shoot(`${i + 1}-${layout.key}-joueur`, "player");

      heard(`${title}, opened`);
      const say = (step, ok, detail) => (heard(`${title} ${step}`), ctx.expect(ok, `${title} ${step}: ${tell(detail)}`));
      const tools = { gm, player, set, reload, say, pause, shoot: (n, who) => shoot(`${i + 1}-${layout.key}-${n}`, who), fr: start.lang === "fr", scene: id,
        id: (kind, key) => idOf(kind === "token" ? `token ${layout.key} ${key}` : `${kind} ${key}`),
        put: (key, col, row) => gm("await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); await wait(500); return true;", { id: idOf(`token ${layout.key} ${key}`), x: col * 100, y: row * 100 }) };
      // The menu's portraits: the Core's dynamic stack, on by default since 2026-12-26, takes their place. Off for that scene, on both clients.
      const unfold = v => [gm, player].reduce((p, side) => p.then(async was => [...was, await side("const w = game.settings.get('dnd5e-combat', 'stackUnfold'); await game.settings.set('dnd5e-combat', 'stackUnfold', args.v); await wait(500); return w;", { v })]), Promise.resolve([]));
      const portraits = layout.key === "menu", were = portraits ? await unfold(false) : null;
      try { await PLAYS[layout.key](tools); await AFTER[layout.key]?.(tools); }
      catch(err) { ctx.expect(false, `${title}: played to the end (${err.message})`); }
      finally { if ( portraits ) await unfold(were[0] !== false); }
    }

    // 3. Again, then removed.
    if ( only ) return listened();
    const again = await long(`return globalThis.dasEssai.buildEssai({ playerId: "${start.player}" });`);
    const twice = await gm(COUNT);
    ctx.expect(!again.error && (tell({ ...twice, all: 0, fights: 0 }) === tell({ ...built, all: 0, fights: 0 })) && (twice.fights === built.fights), `built again: the same documents, no duplicate (${again.error ?? "ok"})`);
    ctx.log(`counts: ${tell(built.all)} then ${tell(twice.all)}`);
    const removed = await long("return globalThis.dasEssai.removeEssai();"), after = await gm(COUNT);
    ctx.expect(!removed.error && !after.scenes.length && !after.actors.length && !after.items.length && !after.journals.length && !after.folders.length && (after.fights === before.fights), `removed: nothing left (${tell(removed)})`);
    // Left, and told in the protocol: the trap actors' folder (scene 4), the sphere's sheet dnd5e imports when it is summoned (scene 7).
    const more = (await gm(LIST)).filter(([id]) => !known.has(id)).map(([, what]) => what);
    ctx.expect(["scenes", "items", "journals"].every(k => after.all[k] === before.all[k]) && more.every(d => /phbsplFlamingSph$|^folders « DAS · Pièges »/.test(d)), `and nothing else is left in the world (${tell(before.all)} → ${tell(after.all)}; ${tell(more)})`);
    heard("built again, then removed");
    listened();
  }
};
