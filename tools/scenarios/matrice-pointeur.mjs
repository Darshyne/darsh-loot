/**
 * The pointer matrix (audit of 2026-12-23): for every pile of things under the mouse, every gesture reads the same pile and gives the
 * click to the same element — for the GM and for a player. The acceptance test of « keep and unify » (option 1 of the audit), and the
 * safety net of what follows.
 *
 * Three scenes of the same plan are built — square grid, hex grid, gridless —, one labelled station per case (tools/matrice/stations.mjs:
 * what stands there and what each gesture must give by the owner's settled rules, not by what the code does today). On each station,
 * on the real player client then on the GM's, with real pointer and key events:
 *  - hover: Loot's cursor and the Core's attack preview;
 *  - plain left click: an attack (recorded, then stopped before any roll), a loot window, a shop, a walk, nothing;
 *  - right click: the portraits in their order and Loot's entries; for what a player may not see, the menu is compared word for word
 *    with an empty square's;
 *  - aim (the hero's bow) then a click: the creature taken; aim then Tab: the pile, and the token the key chose.
 * The GM plays with the hero in hand. Away from the square grid, the aims are played on the piles only and the GM plays the piles
 * and the hex stations only: the whole matrix lasts about half an hour.
 * Then, player, square grid: five stations for every pair of « left click searches » and « basic attack on enemy click ».
 * On the hex grid, four more stations keep the mouse inside a hex and inside the rectangle of the token of the next hex.
 *
 * Every cell is played, whatever the cells before it gave. The table of all the cells and the list of those that differ go to the
 * bench's `preuves/matrice-pointeur/` (`.md` and `.json`); a cell that differs names the audit's defect it belongs to.
 *
 * Environment:
 *  MATRICE=rapport          report only: the differences are written and logged, and do not fail the scenario
 *  MATRICE_GRILLES=square,hex,gridless   the grids played (default: all three)
 *  MATRICE_POSTES=b,d1,…    only these stations (« z » and « Z », the empty squares the others are compared with, are always played)
 *  MATRICE_COTES=player,gm  the clients played (default: both)
 *  MATRICE_BALAYAGE=0       without the sweep of the settings
 *  MATRICE_GARDER=1         the three scenes and their actors stay in the bench's world, for the owner to open them
 *
 * On the bench, from `Dev Foundry/banc-de-test`:
 *   MATRICE=rapport npm run banc:passe -- --banc auto --sans-rejeu "<this file's full path>"
 * (add `--moteur "<Core folder>" --module darsh-loot "<Loot folder>"` to play other folders than the main ones).
 * Restored: both clients' settings, the world's, the scenes shown, the pause; the test documents are deleted.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { STATIONS, PLAYER, GM, GESTURES, LETTER, SWEEP, LOOT_MODES, ATTACK_MODES, sweepExpected, defectOf, holds, agrees } from "../matrice/stations.mjs";
import { HEAD, START, BUILD, PAGE, READY, RESTORE, MODES, PUT, THERE, STATION, CLEAN } from "../matrice/page.mjs";

const GRIDS = { square: "grille carrée", hex: "hexagones", gridless: "sans grille" };
/** A list given in the environment, or its default. */
const env = (name, fallback) => { const list = (process.env[name] ?? "").split(",").map(text => text.trim()).filter(Boolean); return list.length ? list : fallback; };
const REPORT = process.env.MATRICE === "rapport";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const tell = value => JSON.stringify(value);
/** Away from the square grid only the piles are aimed at: the aim reads the same pile whatever the grid. */
const AIM_ELSEWHERE = ["d1", "d2", "g1", "g2", "h", "e3"];
/** The GM, away from the square grid: the piles and the hex stations. */
const GM_ELSEWHERE = ["z", "d1", "d2", "g1", "g2", "h", "e1", "e3", "p", "x1", "x2", "x3", "x4"];
const GM_AIM = ["z", "d1", "d2", "g1", "g2", "h", "e3", "i", "j1"];

/** The text of a right click's reading: « =z » for the empty square's menu to the letter, else the portraits and Loot's entries. */
function rightText(r, base) {
  if ( !r?.open ) return "none";
  const same = Object.keys(base).find(key => base[key] === r.sig);
  return same ? `=${same}` : `${r.portraits.join(">") || "-"} [${r.marks.join(",")}]`;
}

export default {
  name: "loot — the pointer matrix: hover, left click, right click and aim read the same pile, for the GM and for a player",
  players: true,

  async run(ctx) {
    const driver = process.env.BANC_JOUEUR;
    if ( !driver ) { ctx.log("no player client (the test bench alone opens one): not applicable"); return; }
    const s = { run: `mx${Date.now().toString(36)}`, sword: "DAS matrix sword", bow: "DAS matrix bow", keepScenes: process.env.MATRICE_GARDER === "1" };
    const grids = env("MATRICE_GRILLES", Object.keys(GRIDS)).filter(g => GRIDS[g]), sides = env("MATRICE_COTES", ["player", "gm"]);
    const only = env("MATRICE_POSTES", null), wanted = st => !only || only.includes(st.key) || ["z", "Z"].includes(st.key);
    let job = 0;
    /** GM: a script that may take long. The bench's connector waits ten seconds for an answer: the script is started, then asked for. */
    const gm = async (code, extra={}, ms=240000) => {
      const id = `${s.run}-${++job}`, args = { ...s, ...extra, job: id };
      await ctx.call("run-script", { waitMs: 8000, args, code: `const jobs = (globalThis.dasMxJobs ??= {}), job = jobs[args.job] = { done: false };
        (async () => { ${HEAD} ${code} })().then(r => { job.result = r ?? null; job.done = true; }, e => { job.error = String(e?.stack ?? e); job.done = true; }); return true;` });
      for ( const end = Date.now() + ms; Date.now() < end; ) {
        await pause(350);
        const r = (await ctx.call("run-script", { waitMs: 8000, args: { job: id }, code: `const j = globalThis.dasMxJobs?.[args.job]; if ( !j?.done ) return { wait: true }; delete globalThis.dasMxJobs[args.job]; return j;` }))?.result;
        if ( r && !r.wait ) { if ( r.error ) throw new Error(`GM script: ${r.error}`); return r.result; }
      }
      throw new Error("GM script: no answer in time");
    };
    const player = (code, extra={}) => ctx.asPlayer(HEAD + code, { ...s, ...extra });
    const on = { player, gm };

    Object.assign(s, await gm(START));
    if ( s.missing ) { ctx.log("no user « claude player », or a Core with no portraits: not applicable"); return; }
    ctx.restore(() => gm(CLEAN).then(r => ctx.log(`cleaned: ${tell(r)}`), err => ctx.log(`cleanup: ${err.message}`)));

    const cells = [], notes = [], restored = {};
    /** One cell of the matrix, judged. */
    const cell = (c, detail) => {
      c.ok = holds(c.expected, c.seen); c.judged = (c.expected !== null) && (c.expected !== undefined);
      if ( !c.ok ) c.defect = defectOf(c);
      c.detail = detail ?? null;
      cells.push(c);
      return c.ok;
    };
    const where = c => `${c.grid} · ${c.side} · ${c.station}${c.point && (c.point !== "centre") ? `@${c.point}` : ""}${c.loot ? ` · loot ${c.loot}, attack ${c.attack}` : ""}`;
    /** The cells of one station are told together: one line, and one check unless the pass only reports. */
    const told = (label, from) => {
      const mine = cells.slice(from), red = mine.filter(c => !c.ok);
      const text = `${label}: ${mine.filter(c => c.judged).length} cell(s) judged${red.length ? ` — ${red.map(c => `${c.gesture}${c.point && (c.point !== "centre") ? `@${c.point}` : ""}: « ${c.seen} », expected « ${c.expected} »${c.defect ? ` (defect ${c.defect})` : ""}`).join("; ")}` : ""}`;
      if ( REPORT ) ctx.log(`${red.length ? "✗" : "✓"} ${text}`); else ctx.expect(!red.length, text);
    };

    for ( const grid of grids ) {
      const stations = STATIONS.filter(st => (!st.grids || st.grids.includes(grid)) && wanted(st));
      const built = await gm(BUILD, { grid, title: GRIDS[grid], stations: STATIONS.filter(st => !st.grids || st.grids.includes(grid)) });
      ctx.log(`${grid}: scene built — ${built.tokens} tokens, ${built.regions} regions, ${built.walls} doors, cell ${tell(built.size)}`);
      if ( !ctx.expect(built?.scene && !built.notDead, `${grid}: the scene is ready, every corpse is dead (${built?.notDead} not)`) ) continue;
      const g = { scene: built.scene, hero: built.hero }, at = built.stations;
      await gm(`const sc = game.scenes.get(A.scene); await sc.activate(); await sc.view(); await until(() => (canvas.scene?.id === A.scene) && canvas.ready, 25000); await wait(800); return true;`, g);

      const ready = {};
      for ( const side of sides ) {
        ready[side] = await on[side](PAGE + READY, { ...g, keep: [] });
        const good = ready[side]?.on && (side === "gm" ? ready[side].gm : (!ready[side].gm && ready[side].owner));
        if ( !ctx.expect(good, `${grid}: the ${side}'s client shows the scene (${tell({ on: ready[side]?.on, gm: ready[side]?.gm, owner: ready[side]?.owner, lang: ready[side]?.lang })})`) ) ready[side] = null;
        else if ( restored[side] ) continue;   // this client's own settings were read on the first scene
        else if ( side === "player" ) ctx.restorePlayer(HEAD + PAGE + RESTORE, { ...s, ...g, keep: [], was: ready.player.was });
        else { const was = ready.gm.was; ctx.restore(() => gm(PAGE + RESTORE, { ...g, keep: [], was }).catch(err => ctx.log(`GM's settings: ${err.message}`))); }
        restored[side] = true;
      }
      /** The hero on its standing square, seen there by the player's client. */
      const put = async stand => {
        await gm(PUT, { ...g, at: stand }, 20000);
        if ( ready.player && !(await player(THERE, { ...g, at: stand })) ) notes.push(`${grid}: the player's client did not show the hero at ${tell(stand)} in time`);
      };
      const run = (side, st, p, play) => on[side](PAGE + STATION, { ...g, keep: ready[side].keep, p, play, hand: (side === "gm") ? true : at[st.key].hand, rightHand: (side === "gm") ? true : at[st.key].hand });

      for ( const side of sides.filter(k => ready[k]) ) {
        const table = (side === "gm") ? GM : PLAYER, base = {}, quiet = {};
        // The Core walks a token to a clicked point on a square grid only (its planner knows no other): elsewhere the click on
        // empty ground moves nobody and says so. There, a secret station must say what the empty square says, to the letter.
        const adapt = (gesture, want, key) => (grid === "square") ? want : (gesture === "left") && (want === "walk") ? "walk|nothing"
          : (gesture === "said") && (want === "-") ? (quiet[key === "Z" ? "Z" : "z"] ?? "-") : want;
        for ( const st of stations ) {
          const expected = table[st.key];
          if ( !expected || ((side === "gm") && (grid !== "square") && !GM_ELSEWHERE.includes(st.key)) ) continue;
          const aims = (side === "gm") ? ((grid === "square") && GM_AIM.includes(st.key)) : ((grid === "square") || AIM_ELSEWHERE.includes(st.key));
          const play = [...st.play].filter(l => (l !== "a") || aims).join(""), from = cells.length;
          for ( const [point, p] of Object.entries(at[st.key].p) ) {
            if ( !p ) { notes.push(`${grid} · ${st.key}: no point « ${point} » on this grid`); continue; }
            await put(at[st.key].stand);
            let r;
            try { r = await run(side, st, p, play); }
            catch ( err ) { notes.push(`${where({ grid, side, station: st.key, point })}: not played (${err.message.split("\n")[0]})`); ctx.expect(false, `${grid} · ${side} · ${st.key}: played (${err.message.split("\n")[0]})`); continue; }
            if ( ["z", "Z"].includes(st.key) && r.right?.open ) base[st.key] = r.right.sig;
            if ( ["z", "Z"].includes(st.key) && r.left ) quiet[st.key] = r.left.said;
            const seen = { hover: r.hover?.value, left: r.left?.value, right: r.right && rightText(r.right, base), aimClick: r.aimClick?.value, aimTab: r.aimTab?.value, said: r.left?.said };
            GESTURES.forEach((gesture, i) => {
              if ( !play.includes(LETTER[gesture]) || (seen[gesture] === undefined) || ((gesture === "said") && (expected[i] === undefined)) ) return;
              cell({ grid, side, station: st.key, point, gesture, expected: adapt(gesture, expected[i] ?? null, st.key), seen: seen[gesture] }, r[gesture === "said" ? "left" : gesture]);
            });
            // The owner's rule: what the cursor shows is what the click does.
            if ( (side === "player") && play.includes("h") && play.includes("l") ) cell({ grid, side, station: st.key, point, gesture: "agree", expected: "yes", seen: agrees(seen.hover, seen.left) ? "yes" : `no (${seen.hover} → ${seen.left})` });
          }
          told(`${grid} · ${side} · ${st.key} ${st.label ? `(${st.label.split(" · ")[1]})` : `(${st.same}${st.on ? ", the hero on it" : ""}${st.hand === false ? ", nothing in hand" : ""})`}`, from);
        }
      }

      // The sweep: the player, the square grid, every pair of settings (the pair of the matrix itself is not played twice).
      if ( (grid === "square") && ready.player && (process.env.MATRICE_BALAYAGE !== "0") ) {
        for ( const attack of ATTACK_MODES ) for ( const loot of LOOT_MODES ) {
          if ( (attack === "always") && (loot === "reach") ) continue;
          await player(PAGE + MODES, { ...g, keep: ready.player.keep, loot, attack });
          const from = cells.length;
          for ( const key of SWEEP.filter(k => wanted({ key: k })) ) {
            await put(at[key].stand);
            let r;
            try { r = await player(PAGE + STATION, { ...g, keep: ready.player.keep, p: at[key].p.centre, play: "hl", hand: true }); }
            catch ( err ) { notes.push(`sweep ${key}, loot ${loot}, attack ${attack}: not played (${err.message.split("\n")[0]})`); continue; }
            const want = sweepExpected(key, loot, attack), common = { grid, side: "player", station: key, point: "centre", loot, attack };
            cell({ ...common, gesture: "hover", expected: want.hover, seen: r.hover.value }, r.hover);
            cell({ ...common, gesture: "left", expected: want.left, seen: r.left.value }, r.left);
            cell({ ...common, gesture: "agree", expected: "yes", seen: agrees(r.hover.value, r.left.value, { loot }) ? "yes" : `no (${r.hover.value} → ${r.left.value})` });
          }
          told(`sweep · click-to-loot « ${loot} », click attack « ${attack} »`, from);
        }
        await player(PAGE + MODES, { ...g, keep: ready.player.keep, loot: "reach", attack: "always" });
      }
    }

    // The table: every cell, then those that differ, then what has no rule.
    const red = cells.filter(c => !c.ok), noted = cells.filter(c => !c.judged), stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const folder = join(dirname(driver), "..", "preuves", "matrice-pointeur");
    mkdirSync(folder, { recursive: true });
    const row = c => `| ${c.grid} | ${c.side} | ${c.station} | ${c.point ?? ""} | ${c.loot ? `${c.loot} / ${c.attack}` : ""} | ${c.gesture} | ${c.expected ?? "(no rule)"} | ${String(c.seen).replaceAll("|", "¦")} | ${c.ok ? (c.judged ? "ok" : "noted") : "DIFFERS"} | ${c.defect ?? ""} |`;
    const head = "| grid | client | station | point | loot / attack | gesture | expected | seen | | defect |\n|---|---|---|---|---|---|---|---|---|---|";
    const byDefect = {};
    for ( const c of red ) (byDefect[c.defect ?? "none named"] ??= []).push(c);
    const text = [`# Pointer matrix — ${stamp}`, "",
      `${cells.length} cells played, ${cells.filter(c => c.judged).length} judged: ${cells.filter(c => c.judged && c.ok).length} hold, ${red.length} differ; ${noted.length} have no settled rule and are only written down.`,
      `Grids: ${grids.join(", ")}. Clients: ${sides.join(", ")}.${only ? ` Stations: ${only.join(", ")}.` : ""}${REPORT ? " Report only." : ""}`, "",
      "## Cells that differ, by defect of the audit", "",
      ...Object.entries(byDefect).flatMap(([defect, list]) => [`### Defect ${defect} — ${list.length} cell(s)`, "", head, ...list.map(row), ""]),
      ...(notes.length ? ["## Not played", "", ...notes.map(n => `- ${n}`), ""] : []),
      "## Stations", "", ...STATIONS.filter(st => st.label).map(st => `- ${st.label}`), "",
      "## Every cell", "", head, ...cells.map(row), ""].join("\n");
    const file = join(folder, `matrice-${stamp}.md`);
    writeFileSync(file, text);
    writeFileSync(join(folder, `matrice-${stamp}.json`), JSON.stringify({ stamp, grids, sides, only, cells, notes }, null, 2));
    ctx.log(`table: ${file}`);
    for ( const [defect, list] of Object.entries(byDefect) ) ctx.log(`defect ${defect}: ${list.length} cell(s) — ${[...new Set(list.map(where))].slice(0, 12).join("; ")}`);
    for ( const n of notes ) ctx.log(`not played: ${n}`);
    ctx.expect(cells.length > 0, `${cells.length} cells played, ${red.length} differ, ${noted.length} without a rule${REPORT ? " (report only: the differences do not fail the scenario)" : ""}`);
  }
};
