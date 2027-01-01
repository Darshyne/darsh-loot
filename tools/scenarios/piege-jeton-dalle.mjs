/**
 * TRP-192, 193, 194: a trap token's window — « a single tile » turned around the token, « Edit the region », « Group / Ungroup » on the banner:
 *  1. the template chosen: one square of preview on the token's right, then around it at each « Rotate », eight squares and back;
 *  2. saved: a region on that square; opened again it is still that template, at that place;
 *  3. on the player's step: the trap's own square does nothing, the tile sets it off;
 *  4. another template chosen, « Edit the region »: laid on the scene, edited alone; « Cancel » gives the tile back, still that template;
 *  5. the banner: grouped, the trap moved takes the tile along, the tile moves alone (TRP-216), and the tooltip says so; ungrouped from the banner, the trap leaves it; the window says the same;
 *  6. a door's trap: no « Ungroup » on the banner (TRP-175).
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const { layoutCells } = await import(S + "core/trap-layouts.mjs");
  const { areaPreviewState } = await import(S + "runtime/trap-area.mjs");
  const app = () => TrapEditor.open.get((args.door ? scene.walls.get(args.door) : trap()).uuid);
  const el = selector => app()?.element?.querySelector(selector);
  const open = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el('[data-draft="disarmDc"]')); await wait(400); };
  const click = async (selector, ms=400) => { el(selector).click(); await wait(ms); };
  const tile = () => scene.regions.get(settings().triggerRegion?.split(".").at(-1));
  const box = r => { const s = r?.toObject().shapes[0]; return s ? [s.x, s.y, s.width, s.height].join() : null; };
  const save = async () => { el('button[type="submit"]').click(); await wait(1500); return !app()?.rendered; };
  const bar = () => document.querySelector(".dlo-scene-edit-bar");
  const group = () => { const g = bar()?.querySelector(".dlo-scene-edit-group"); return (!g || g.hidden) ? null : { state: g.querySelector("span").textContent.trim(), label: g.querySelector("button").textContent.trim() }; };
  const byHand = async () => { el('[data-action="zoneByHand"][data-part="trigger"]').click(); await until(bar); await wait(500); };
  const done = async () => { document.querySelector(".dlo-scene-edit-done").click(); await until(() => !app().minimized); await wait(600); };
`;

export default {
  name: "loot — TRP-192 to 194: a single tile around the trap, « Edit the region », grouped from the banner",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "a single tile");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(WINDOW + code, extra), show = v => JSON.stringify(v);
    s.trap = await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    await gm(`await until(() => app()?.rendered, 3000); await app()?.close(); await wait(300); return true;`);

    // 1. Around the token.
    const around = await gm(`await open(); await click('[data-part="trigger"][data-layout="tile"]');
      const thumb = el('[data-part="trigger"][data-layout="tile"]'), name = thumb.textContent.trim(), places = [], cells = [];
      for ( let k = 0; k < 9; k++ ) {
        const { i, j } = layoutCells("tile", { carrier: "trapToken", rotation: app().triggerZone.area.rotation }, { i: 4, j: 4 }).hit[0];
        places.push([i - 4, j - 4].join()); cells.push(areaPreviewState()?.trigger ?? 0);
        await click('[data-action="areaRotate"][data-part="trigger"]', 250);
      }
      return { name, wanted: text("TrapArea.Layout.tile"), places, cells, effect: !!el('[data-part="effect"][data-layout="tile"]'), written: scene.regions.filter(r => !r.getFlag(L, "trapToken")).length };`);
    ctx.log(`around: ${show(around)}`);
    ctx.expect(around?.name === around?.wanted && around.places.join(" ") === "0,1 1,1 1,0 1,-1 0,-1 -1,-1 -1,0 -1,1 0,1", "« Rotate » goes around the token, clockwise, and comes back");
    ctx.expect(around?.cells.every(n => n === 1) && !around.effect && !around.written, "one square shown at each place, nothing written yet; the trigger's alone");

    // 2. Saved below the token (it stands on the second place now: one more turn).
    const saved = await gm(`await click('[data-action="areaRotate"][data-part="trigger"]'); const closed = await save(); const at = box(tile()); await open();
      return { closed, at, chosen: app().triggerZone.area, same: !app().unsaved, lit: el('.dlo-trap-sizes [data-part="trigger"].active')?.dataset.layout };`);
    ctx.log(`saved: ${show(saved)}`);
    ctx.expect(saved?.closed && saved.at === "400,500,100,100" && saved.lit === "tile" && saved.chosen.rotation === 2 && saved.same, "saved below the token; opened again, still that template, nothing to save");

    // 3. Steps.
    const steps = await gm(`await app().close(); const fired = []; const hook = Hooks.on("darsh-loot.trapFired", d => { fired.push(d.targets.map(t => t.id)); });
      const walker = scene.tokens.get(args.walker), go = async (x, y) => { await walker.update({ x, y }); await wait(2000); return fired.length; };
      await walker.update({ x: 700, y: 400 }, { teleport: true }); await wait(500);
      const own = await go(400, 400), off = await go(200, 400); await go(200, 500); const tileHit = await go(400, 500); Hooks.off("darsh-loot.trapFired", hook);
      return { own, off, tileHit, who: fired[0]?.join() === args.walker };`);
    ctx.log(`steps: ${show(steps)}`);
    ctx.expect(steps?.own === 0 && steps.off === 0 && steps.tileHit === 1 && steps.who, "the trap's own square does nothing; the tile sets it off");

    // 4. A template edited by hand, then « Cancel ».
    const laid = await gm(`await open(); const id = tile().id; await click('[data-part="trigger"][data-layout="area3"]'); await byHand();
      const now = { box: box(tile()), same: tile().id === id, only: canvas.regions.controlled.map(r => r.document.id).join() === id }; await done();
      const lit = el('.dlo-trap-sizes [data-part="trigger"].active')?.dataset.layout, unsaved = app().unsaved; await click('[data-action="cancel"]', 1200);
      const back = box(tile()); await open(); const again = [app().triggerZone.area?.id, app().triggerZone.area?.rotation, app().unsaved]; return { now, lit, unsaved, back, again };`);
    ctx.log(`laid: ${show(laid)}`);
    ctx.expect(laid?.now.box === "300,300,300,300" && laid.now.same && laid.now.only && laid.lit === "area3" && laid.unsaved, "the template shown is what is edited");
    ctx.expect(laid?.back === "400,500,100,100" && laid.again.join() === "tile,2,false", "« Cancel »: the tile again, and still that template");

    // 5. Grouped or not, from the banner.
    const grouped = await gm(`app().setPosition({ top: 10, left: (innerWidth - 640) / 2 }); await wait(300); await byHand(); const first = group();
      const spot = bar().querySelector(".dlo-scene-edit-group button").getBoundingClientRect(), onTop = !!document.elementFromPoint(spot.x + (spot.width / 2), spot.y + (spot.height / 2))?.closest(".dlo-scene-edit-group button"); const words = ["StateLinked", "UnlockShort", "StateFree", "LockShort"].map(k => text("TrapEditor.Lock." + k));
      const move = async dx => { const r = tile(), [shape] = r.toObject().shapes, before = trap()._source.x; await r.update({ shapes: [{ ...shape, x: shape.x + dx }] }); await wait(1200); return trap()._source.x - before; };
      const lead = async dx => { const was = tile().toObject().shapes[0].x; await trap().update({ x: trap()._source.x + dx }); await wait(1200); return tile().toObject().shapes[0].x - was; };
      const tip = bar().querySelector(".dlo-scene-edit-group button").dataset.tooltip, alone = await move(100), together = await lead(100); bar().querySelector(".dlo-scene-edit-group button").click(); await until(() => group()?.state !== first.state, 4000); await wait(300);
      const second = group(), linked = settings().linked, left = await lead(100); await done(); app().changeTab("advanced", "view"); await wait(200);
      const window = el('[data-action="lock"]').textContent.trim(); await click('[data-action="cancel"]', 1200);
      return { first, onTop, words, together, second, linked, alone, left, tip, tipWanted: text("TrapEditor.Lock.TipToken"), window, wanted: text("TrapEditor.Lock.Lock"), back: [box(tile()), trap()._source.x] };`);
    ctx.log(`grouped: ${show(grouped)}`);
    ctx.expect(grouped?.onTop, "the banner's button is above the window folded in the same place");
    ctx.expect(grouped?.first?.state === grouped?.words[0] && grouped.first.label === grouped.words[1] && grouped.together === 100 && grouped.alone === 0 && grouped.tip === grouped.tipWanted, "the banner: grouped, its button ungroups; the tile follows the trap, never the other way, and its tooltip says so");
    ctx.expect(grouped?.second?.state === grouped?.words[2] && grouped.second.label === grouped.words[3] && grouped.linked === false && grouped.left === 0 && grouped.window === grouped.wanted,
      "ungrouped from the banner: the trap leaves the tile, the window's button says « Group »");
    ctx.expect(grouped?.back.join() === "400,500,100,100,400", "« Cancel »: both back in place");

    // 6. A door.
    const door = await gm(`const at = args.level ? [args.level] : []; const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Door area", shapes: [{ type: "rectangle", x: 900, y: 500, width: 200, height: 100 }], levels: at }]);
      const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [900, 500, 1000, 500], door: 1, levels: at, flags: { [L]: { trap: { enabled: true, effectRegion: region.uuid } } } }]);
      args.door = wall.id; await wait(500); openTrapEditor(wall); await until(() => app()?.rendered); await wait(500); el('[data-action="editRegions"]').click(); await until(bar); await wait(500);
      const out = { bar: !!bar(), group: group() }; await done(); await app().close(); return out;`);
    ctx.log(`door: ${show(door)}`);
    ctx.expect(door?.bar && door.group === null, "a door's trap: the banner has no « Ungroup »");
  }
};
