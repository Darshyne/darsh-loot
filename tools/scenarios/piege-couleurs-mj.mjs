/**
 * TRP-121, TRP-122 (2026-12-26, owner's requests) — on the GM's canvas each piece of a trap takes the colour the trap window gives it
 * (trigger red, origin purple, effect area orange), every piece of every trap is always drawn, and the line says the state; a
 * player's drawing does not change at all.
 * On a temporary ACTIVE scene (one level, default ownership None, token vision), a token of « claude player »'s character in the
 * middle, and around it:
 *  - A: a trap with trigger, origin region (TRP-124) and 3 × 3 area, trigger and origin spotted;
 *  - B: the same, still hidden;
 *  - C: the same, out of play;
 *  - D: the same, disarmed (never spotted);
 *  - E: a one-square trap (trigger = area), spotted;
 *  - two trapped doors (one spotted, one disarmed) and a trapped chest, disarmed.
 * Read on the GM's client and on the real player's client, highlight key released then held:
 *  1. the player's drawing is, line for line, the one recorded on the code before this change (`PLAYER`);
 *  2. the GM, per-client setting on (default), the same with the key released or held: A in red / purple / orange with full lines,
 *     E red with a orange halo, B dashed and C dashed and pale (trigger, origin and area), D's trigger alone as a thin pale red
 *     line (nor its origin nor its area), the disarmed door and chest alike, the spotted door red;
 *  3. the GM, setting off: line for line the drawing recorded before this change (`GM_BEFORE`), nothing for D.
 * Each region keeps its own shape for the GM (a created trap's origin region sits on its trigger's square: its line is set in, TRP-128).
 *  4. the regions a created trap gets wear those colours (trigger red, area orange); at « Save », an effect area still wearing a
 *     former module colour is repainted orange, one the GM coloured himself is left alone.
 * With `DLO_CAPTURES=<folder>`, a picture of the scene is saved for the GM and for the player.
 * Needs the bench's player client. Restored: active scene, the test scene, stores, the GM's client setting.
 *
 * On the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this file>"`.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The drawing of the code before this change, read on the bench (2026-12-26, origin/main 3c5bdc0): lines as colour/width/alpha/kind × count. */
const PLAYER = {
  plain: "#e0312b/10/18/line×4 #e0312b/14/25/line×1 #e0312b/2/90/line×1 #e0312b/3/95/fill×4 #e0312b/6/18/line×1",
  key: "#e0312b/10/18/line×4 #e0312b/14/25/line×1 #e0312b/2/90/line×1 #e0312b/3/95/fill×4 #e0312b/5/95/line×1 #e0312b/6/18/line×1 #f2e3b3/10/18/line×1 #f2e3b3/3/95/fill×1"
};
/** The GM saw the players' red outline, plus in mauve, key held, the trigger and origin of B and of C. */
const GM_BEFORE = { plain: PLAYER.plain, key: `#9d8cd6/10/18/line×4 #9d8cd6/3/95/fill×4 ${PLAYER.key}` };

/** The close view of the captures: traps A, B and C. */
const ZOOM = { x: 100, y: 100, width: 1500, height: 500 };
const RED = "#e0312b", PURPLE = "#8e6fc8", ORANGE = "#ff9f1c", MAUVE = "#9d8cd6", FORMER = ["#3f8fd2", "#e08a2c"];

/**
 * Runs in a client's page: sets the highlight key (or just redraws), then reads our layer — every line really drawn, and what the
 * module says it drew. Our layer is found by its name, or (code before this change) as the one whose drawing was just replaced.
 */
const READ = `
  const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
  const old = new Set(canvas.interface.children.flatMap(c => c.children ?? []));
  Hooks.callAll("highlightObjects", args.key === true);
  highlight.redraw();
  const ours = canvas.interface.children.find(c => c.name === "darsh-loot.highlight")
    ?? canvas.interface.children.find(c => (c.interactiveChildren === false) && (c.children ?? []).some(g => !old.has(g) && g.geometry?.graphicsData));
  const hex = n => "#" + Number(n).toString(16).padStart(6, "0");
  const count = {};
  for ( const g of ours?.children ?? [] ) {
    for ( const d of g.geometry?.graphicsData ?? [] ) {
      const dashed = d.lineStyle.shader ? "dash" : (d.fillStyle?.visible ? "fill" : "line");
      const key = [hex(d.lineStyle.color), Number(d.lineStyle.width), Math.round(d.lineStyle.alpha * 100) * (g.alpha ?? 1), dashed].join("/");
      count[key] = (count[key] ?? 0) + 1;
    }
  }
  const lines = Object.keys(count).sort().map(k => k + "×" + count[k]).join(" ");
  const s = highlight.highlightState();
  const names = args.names ?? {};
  const pieces = s.pieces ? s.pieces.map(p => [names[p.uuid] ?? p.uuid, p.role, p.state, p.halo ?? "-"].join(":")).sort() : null;
  const sizes = Object.fromEntries((s.pieces ?? []).filter(p => names[p.uuid] && p.size).map(p => [names[p.uuid], p.size.join("x")]));
  if ( args.key !== undefined ) Hooks.callAll("highlightObjects", false);
  return { gm: game.user.isGM, lines, pieces, sizes, traps: s.traps, effects: s.effects, doors: s.doors };`;

/** Runs in a client's page: the view fitted to the scene, drawn once, and returned as a light jpeg (or the error's text). */
const SHOT = `
  try {
    const view = canvas.app.view, d = canvas.dimensions.sceneRect;
    const z = ((typeof args !== "undefined") && args?.zoom) || { x: d.x, y: d.y, width: d.width, height: d.height };
    await canvas.pan({ x: z.x + (z.width / 2), y: z.y + (z.height / 2), scale: Math.min(view.width / (z.width + 100), view.height / (z.height + 100)) });
    await new Promise(r => setTimeout(r, 500));
    canvas.app.renderer.render(canvas.stage);
    return view.toDataURL("image/jpeg", 0.8);
  } catch(err) { return "error: " + err.message; }`;

function save(folder, name, dataUrl, ctx) {
  if ( !folder ) return;
  if ( !String(dataUrl).startsWith("data:image") ) { ctx.log(`capture ${name}: ${String(dataUrl).slice(0, 120)}`); return; }
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), Buffer.from(dataUrl.split(",")[1], "base64"));
  ctx.log(`capture saved: ${join(folder, name)}`);
}

export default {
  name: "loot — TRP-121, TRP-122: every trap piece in its colour on the GM's canvas, the player's drawing unchanged",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const captures = process.env.DLO_CAPTURES || null;
    const tag = process.env.DLO_CAPTURES_TAG || "after";

    const setup = await gm(`
      const api = game.modules.get("darsh-loot").api;
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !player || !actor ) return { missing: true };
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const scene = await Scene.create({ name: "DAS Loot — trap piece colours (test)", width: 2600, height: 1800, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        flags: { "darsh-loot": { test: true } } });
      const level = scene.levels.contents[0]?.id ?? null;
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 1200, y: 800,
        elevation: 0, ...(level ? { level } : {}), sight: { enabled: true, range: 300 } }]);
      await scene.activate();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const names = {};
      const trap = async (label, x, area, options={}) => {
        const made = await api.createTrap({ scene, point: { x, y: 350 }, area, level, name: "DAS test " + label, ...options });
        names[made.trigger.uuid] = label + ".trigger";
        if ( made.effect && (made.effect !== made.trigger) ) names[made.effect.uuid] = label + ".area";
        if ( made.origin ) names[made.origin.uuid] = label + ".origin";
        return made;
      };
      const a = await trap("A", 350, "one");
      await trap("B", 850, "one");
      await trap("C", 1350, "one", { outOfPlay: true });
      const d = await trap("D", 1850, "one");
      const e = await trap("E", 2350, "cell");
      await a.behavior.update({ "system.hidden.found": true, "system.source.hidden.found": true });
      await d.behavior.update({ "system.disarmed": true });
      await e.behavior.update({ "system.hidden.found": true, "system.source.hidden.found": true });
      const doors = await scene.createEmbeddedDocuments("Wall", [{ c: [400, 1300, 400, 1500], door: 1 }, { c: [800, 1300, 800, 1500], door: 1 }]);
      const [spotted, disarmed] = [doors.find(w => w.c[0] === 400), doors.find(w => w.c[0] === 800)];
      for ( const door of doors ) await api.createTrap({ carrier: door });
      await spotted.update({ "flags.darsh-loot.trap.hidden.found": true });
      await disarmed.update({ "flags.darsh-loot.trap.disarmed": true });
      names[spotted.uuid] = "door-spotted";
      names[disarmed.uuid] = "door-disarmed";
      const [chest] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test chest", ...(level ? { levels: [level] } : {}),
        shapes: [{ type: "rectangle", x: 1700, y: 1300, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "Chest" }] }]);
      const chestBehavior = chest.behaviors.contents[0];
      await api.createTrap({ carrier: chestBehavior });
      await chestBehavior.update({ "system.trap.disarmed": true });
      names[chest.uuid] = "chest";
      await new Promise(r => setTimeout(r, 2000));
      const known = game.settings.settings.has("darsh-loot.trapPieceColors");
      return { previous, scene: scene.id, token: token.id, names, known, was: known ? game.settings.get("darsh-loot", "trapPieceColors") : null };`);
    if ( setup?.missing || !setup?.scene ) { ctx.log("no character owned by « claude player », or no scene: not applicable"); return; }
    ctx.restore(() => gm(`
      const p = args.previous;
      if ( args.known ) await game.settings.set("darsh-loot", "trapPieceColors", args.was);
      const scene = game.scenes.get(args.scene);
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
      const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
      await scene?.delete();
      for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" && a.getFlag("darsh-loot", "containerOf") ) await a.delete(); }
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    // The player's client: on the scene, its token controlled (what it sees is what its character sees).
    const ready = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      for ( let i = 0; i < 60 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== scene.id)); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1500));
      canvas.tokens.get(args.token)?.control({ releaseOthers: true });
      await new Promise(r => setTimeout(r, 1000));
      return { gm: game.user.isGM, scene: canvas.scene?.id === scene.id, controlled: canvas.tokens.controlled.length };`, setup);
    ctx.expect(ready?.gm === false && ready.scene && ready.controlled === 1, `the player's client is on the scene with its token (${JSON.stringify(ready)})`);

    const read = (who, key) => (who === "gm" ? gm : ctx.asPlayer)(READ, { key, names: setup.names });
    const same = (got, wanted) => JSON.stringify(got) === JSON.stringify(wanted);

    // 1. The player: line for line the drawing of the code before this change.
    const player = { plain: await read("player", false), key: await read("player", true) };
    ctx.log(`player, key released: ${player.plain?.lines}`);
    ctx.log(`player, key held: ${player.key?.lines}`);
    ctx.expect(player.plain?.lines === PLAYER.plain, `player, key released: the drawing recorded before the change (${player.plain?.lines})`);
    ctx.expect(player.key?.lines === PLAYER.key, `player, key held: the drawing recorded before the change (${player.key?.lines})`);
    ctx.expect(player.plain?.pieces == null && !/#8e6fc8|#ff9f1c/.test(`${player.plain?.lines} ${player.key?.lines}`),
      `player: no piece colour, no piece list (${JSON.stringify(player.plain?.pieces)})`);
    ctx.expect(player.plain?.traps === 4 && player.plain.effects === 1 && player.plain.doors === 1,
      `player: A's and E's trigger and origin in red, A's area, the spotted door; nothing of B, C, D (${JSON.stringify(player.plain)})`);

    // 2. The GM, setting on (its default).
    if ( setup.known ) await gm(`await game.settings.set("darsh-loot", "trapPieceColors", true); return true;`);
    const on = { plain: await read("gm", false), key: await read("gm", true), released: await read("gm", false) };
    ctx.log(`GM, colours on, key released: ${on.plain?.lines} — ${JSON.stringify(on.plain?.pieces)}`);
    ctx.log(`GM, colours on, key held: ${on.key?.lines} — ${JSON.stringify(on.key?.pieces)}`);
    const always = ["A.area:area:spotted:-", "A.origin:origin:spotted:-", "A.trigger:trigger:spotted:-",
      "B.area:area:hidden:-", "B.origin:origin:hidden:-", "B.trigger:trigger:hidden:-",
      "C.area:area:masked:-", "C.origin:origin:masked:-", "C.trigger:trigger:masked:-", "D.trigger:trigger:disarmed:-",
      "E.origin:origin:spotted:-", "E.trigger:trigger:spotted:area", "chest:trigger:disarmed:-", "door-disarmed:trigger:disarmed:-", "door-spotted:trigger:spotted:-"].sort();
    ctx.expect(same(on.plain?.pieces, always),
      `GM, key released: every piece — A and E spotted, B hidden, C out of play, and of each disarmed trap its trigger alone (${JSON.stringify(on.plain?.pieces)})`);
    ctx.expect(same(on.key?.pieces, always),
      `GM, key held: the same pieces, the key adds none (${JSON.stringify(on.key?.pieces)})`);
    ctx.expect(same(on.released?.pieces, always) && on.released?.lines === on.plain?.lines,
      `GM, key released again: back to the first drawing (${JSON.stringify(on.released?.pieces)})`);
    const z = on.plain?.sizes ?? {};
    ctx.expect(z["A.trigger"] === "100x100" && z["A.area"] === "300x300" && z["A.origin"] === "88x88",
      `GM: each piece keeps its own shape — the trigger its square, the area its 3 × 3, the origin set in from the trigger's line (${JSON.stringify(z)})`);
    const lines = on.plain?.lines ?? "";
    ctx.expect([RED, PURPLE, ORANGE].every(c => lines.includes(c)) && !lines.includes(MAUVE) && !FORMER.some(c => lines.includes(c)),
      `GM, colours on: red, purple and orange lines, no mauve nor former blue or orange trap line (${lines})`);
    ctx.expect(/dash/.test(lines), `GM: dashed lines for what the players do not see, with no key (${lines})`);

    // 4. The colours of the regions themselves, and the repaint of a former effect area at « Save ».
    const paint = await gm(`
      const byName = Object.fromEntries(Object.entries(args.names).map(([uuid, name]) => [name, uuid]));
      const colour = name => String(fromUuidSync(byName[name])?._source.color ?? "").toLowerCase();
      const made = { trigger: colour("A.trigger"), area: colour("A.area") };
      const { saveTrap } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
      const { carrierOf } = await import("/modules/darsh-loot/scripts/adapter/trap-carrier.mjs");
      const region = fromUuidSync(byName["B.area"]);
      const carrier = () => carrierOf(region.behaviors.contents[0]);
      await region.update({ color: "#f08c2b" });
      await saveTrap(carrier(), {});
      const former = colour("B.area");
      await region.update({ color: "#123456" });
      await saveTrap(carrier(), {});
      const own = colour("B.area");
      await region.update({ color: made.area });
      return { made, former, own };`, { names: setup.names });
    ctx.expect(paint?.made?.trigger === RED && paint.made.area === ORANGE,
      `a created trap's regions wear the window's colours: trigger red, area orange (${JSON.stringify(paint?.made)})`);
    ctx.expect(paint?.former === ORANGE, `« Save » repaints an effect area still wearing a former module colour (${paint?.former})`);
    ctx.expect(paint?.own === "#123456", `« Save » leaves a colour the GM chose (${paint?.own})`);
    if ( captures ) save(captures, `gm-${tag}-colours-key-released.jpg`, await gm(`const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs"); highlight.redraw(); ${SHOT}`), ctx);
    if ( captures ) {
      save(captures, `gm-${tag}-colours-key-held.jpg`, await gm(`
        const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
        Hooks.callAll("highlightObjects", true); highlight.redraw();
        const shot = await (async () => { ${SHOT} })();
        Hooks.callAll("highlightObjects", false);
        return shot;`), ctx);
      save(captures, `gm-${tag}-colours-key-held-zoom.jpg`, await gm(`
        const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
        Hooks.callAll("highlightObjects", true); highlight.redraw();
        const shot = await (async () => { ${SHOT} })();
        Hooks.callAll("highlightObjects", false);
        return shot;`, { zoom: ZOOM }), ctx);
    }

    // 5. TRP-123: the trap whose window is open shows its pieces filled; an ungrouped trap's trigger and origin region move one by one,
    //    a grouped trap's together (TRP-126); the window's layout preview follows the trigger and draws nothing once the area has that layout.
    const edit = await gm(`
      const byName = Object.fromEntries(Object.entries(args.names).map(([uuid, name]) => [name, uuid]));
      const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
      const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
      const trigger = fromUuidSync(byName["B.trigger"]), origin = fromUuidSync(byName["B.origin"]), area = fromUuidSync(byName["B.area"]);
      const behavior = area.behaviors.contents[0];
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const states = () => { highlight.redraw(); return (highlight.highlightState().pieces ?? []).filter(p => (args.names[p.uuid] ?? "").startsWith("B."))
        .map(p => args.names[p.uuid] + ":" + p.state).sort().join(" "); };
      const fills = () => (canvas.interface.children.find(c => c.name === "darsh-loot.highlight")?.children ?? [])
        .flatMap(g => g.geometry?.graphicsData ?? []).filter(d => d.fillStyle?.visible && (Math.round(d.fillStyle.alpha * 100) === 30)).length;
      const at = () => ({ region: trigger._source.shapes[0].x, origin: origin._source.shapes[0].x });
      const shift = async (region, dx) => { await region.update({ shapes: region.toObject().shapes.map(s => ({ ...s, x: s.x + dx })) }); await wait(600); };
      const kept = { trigger: trigger.toObject().shapes, area: area.toObject().shapes, origin: origin.toObject().shapes };
      const before = states();
      const app = openTrapEditor(behavior);
      await wait(800);
      const open = states(), filled = fills(), previewAtOpen = highlight.highlightState().areaPreview;
      const texts = () => (canvas.interface.children.find(c => c.name === "darsh-loot.highlight")?.children ?? [])
        .flatMap(g => g.children ?? []).map(t => t.text).filter(Boolean).sort().join(" | ");
      const named = texts(), expected = ["Trigger", "Origin", "Area"].map(k => game.i18n.localize("DLO.TrapEditor.Card." + k)).sort().join(" | ");
      await behavior.update({ "system.linked": true }); await wait(300);
      const start = at();
      await shift(origin, 100);
      const grouped = at();
      await behavior.update({ "system.linked": false }); await wait(300);
      await shift(origin, 100);
      const originAlone = at();
      await shift(trigger, -100);
      const regionAlone = at();
      app.actions.preview(app.draft, { id: "area3", rotation: 0, length: null });
      const shown = highlight.highlightState().areaPreview;
      await trigger.update({ shapes: trigger.toObject().shapes.map(s => ({ ...s, x: s.x + 200 })) }); await wait(600);
      highlight.redraw();
      const followed = highlight.highlightState().areaPreview;
      const t = trigger._source.shapes[0];
      await area.update({ shapes: [{ type: "rectangle", x: t.x - 100, y: t.y - 100, width: 300, height: 300 }] }); await wait(600);
      highlight.redraw();
      const written = highlight.highlightState().areaPreview;
      await app.close(); await wait(500);
      const closed = states(), unfilled = fills(), unnamed = texts();
      await behavior.update({ "system.linked": true }); await wait(200);
      const quiet = { dloNoFollow: true, isUndo: true };
      await trigger.update({ shapes: kept.trigger }, quiet); await area.update({ shapes: kept.area }, quiet); await origin.update({ shapes: kept.origin }, quiet);
      const image = canvas.scene.tiles.get(origin.getFlag("darsh-loot", "tile"));
      await image.update({ x: kept.origin[0].x + 50, y: kept.origin[0].y + 50 }, quiet);
      await wait(300);
      return { before, open, filled, named, expected, unnamed, previewAtOpen, start, grouped, originAlone, regionAlone, shown, followed, written, closed, unfilled };`, { names: setup.names });
    ctx.log(`window open: ${JSON.stringify(edit)}`);
    ctx.expect(edit?.open === "B.area:edit B.origin:edit B.trigger:edit" && edit.filled >= 3,
      `trap window open: its three pieces are drawn filled (${edit?.open}, ${edit?.filled} fills)`);
    ctx.expect(!!edit?.named && edit.named === edit.expected && edit.unnamed === "",
      `trap window open: each piece is named on the scene, and no name stays once it is closed (${edit?.named})`);
    ctx.expect(edit?.closed === edit?.before && edit?.unfilled === 0, `window closed: back to the lines of the game view (${edit?.closed})`);
    ctx.expect(edit?.previewAtOpen === null, `window open on an area never laid out: no preview on the scene (${JSON.stringify(edit?.previewAtOpen)})`);
    ctx.expect((edit?.grouped?.origin === edit?.start?.origin + 100) && (edit.grouped.region === edit.start.region + 100),
      `grouped trap: the trigger follows the origin region (${JSON.stringify(edit?.start)} → ${JSON.stringify(edit?.grouped)})`);
    ctx.expect((edit?.originAlone?.origin === edit?.grouped?.origin + 100) && (edit.originAlone.region === edit.grouped.region),
      `ungrouped trap: the origin region moves alone (${JSON.stringify(edit?.originAlone)})`);
    ctx.expect((edit?.regionAlone?.region === edit?.originAlone?.region - 100) && (edit.regionAlone.origin === edit.originAlone.origin),
      `ungrouped trap: the trigger moves alone (${JSON.stringify(edit?.regionAlone)})`);
    ctx.expect(edit?.shown?.cells === 9 && edit?.followed?.anchor?.j === edit.shown.anchor.j + 2,
      `layout preview: 9 squares around the trigger, moved along with it (${JSON.stringify(edit?.shown)} → ${JSON.stringify(edit?.followed)})`);
    ctx.expect(edit?.written === null, `layout preview: nothing once the effect area has that layout (${JSON.stringify(edit?.written)})`);

    // 3. The GM, setting off: today's drawing.
    if ( setup.known ) await gm(`await game.settings.set("darsh-loot", "trapPieceColors", false); await new Promise(r => setTimeout(r, 300)); return true;`);
    const off = { plain: await read("gm", false), key: await read("gm", true) };
    ctx.log(`GM, colours off, key released: ${off.plain?.lines}`);
    ctx.log(`GM, colours off, key held: ${off.key?.lines}`);
    ctx.expect(off.plain?.lines === GM_BEFORE.plain && off.key?.lines === GM_BEFORE.key && off.plain?.pieces == null,
      `GM, colours off: the drawing recorded before the change, key released and held (${off.plain?.lines} | ${off.key?.lines})`);
    if ( captures ) save(captures, `gm-${tag}-classic-key-released.jpg`, await gm(`const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs"); highlight.redraw(); ${SHOT}`), ctx);
    if ( setup.known ) await gm(`await game.settings.set("darsh-loot", "trapPieceColors", true); return true;`);

    // The player again, after the GM's readings: still the same drawing.
    const again = await read("player", false);
    ctx.expect(again?.lines === PLAYER.plain, `player, at the end: still the drawing recorded before the change (${again?.lines})`);
    if ( captures ) save(captures, `player-${tag}.jpg`, await ctx.asPlayer(`const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs"); highlight.redraw(); ${SHOT}`), ctx);
    if ( captures ) save(captures, `player-${tag}-zoom.jpg`, await ctx.asPlayer(SHOT, { zoom: ZOOM }), ctx);
    await pause(200);
  }
};
