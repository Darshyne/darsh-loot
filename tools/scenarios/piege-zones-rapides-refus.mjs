/**
 * TRP-229, TRP-234 to TRP-237: when quick zones cannot do what is asked, the GM is told why and nothing is written. At the GM:
 *  1. refused at the entry: the trap's window is open, another level is viewed; another scene or level closes the bar;
 *  2. refused at a click or at « Confirm »: outside the scene, no trigger square left, zones changed meanwhile (shown again);
 *  3. a zone that is not made of squares: squares are added to it, none taken away; one shared with another trap: greyed, with the reason;
 *  4. one gesture at a time: a zone being drawn is given up, and gives the bar up in its turn; the trap deleted closes the bar;
 *  5. a chest and a door: their effect area alone, the trigger greyed; the trap switched off meanwhile: « Confirm » says so;
 *  6. a zone with a hole: a square clicked in the hole fills it (the core takes the shapes in order).
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

export default {
  name: "loot — TRP-229/237: quick zones refused, with their reason",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "quick zones, refusals");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(QUICK + code, extra);
    s.trap = await gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    const entry1 = await gm(`
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs"), out = {};
      openTrapEditor(trap()); const app = await until(() => { const a = [...TrapEditor.open.values()][0]; return a?.rendered && a; });
      out.window = await notices(() => entry().run()); out.bar = !!bar(); await app.close(); await wait(400);
      out.want = text("TrapToken.Quick.WindowOpen"); return out;`);
    ctx.expect(!entry1?.bar && entry1?.window.join() === entry1?.want, `the trap's window open: refused (${show(entry1)})`);
    const level = await gm(`
      const out = {}, ground = canvas.level.id;
      const [upper] = await scene.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      await view(); await openByMenu(); await click(550, 450); out.open = !!bar();
      await scene.view({ level: upper.id }); await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === upper.id), 5000); await wait(300);
      out.closed = !bar(); out.nothing = mine().length;
      out.told = await notices(() => openQuickZones(trap())); out.bar = !!bar(); out.want = text("TrapToken.Quick.OtherLevel");
      await scene.view({ level: ground }); await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === ground), 5000); return out;`);
    ctx.log(`level: ${show(level)}`);
    ctx.expect(level?.open && level.closed && level.nothing === 0, "another level viewed: the bar closes, nothing written");
    ctx.expect(!level?.bar && level?.told.join() === level?.want, "a trap of another level: refused");

    const press = await gm(`
      await view(); const out = {}; await openByMenu();
      await view(0, 600); out.outside = await notices(() => click(-150, 450)); out.outsideWant = text("TrapToken.Quick.Outside"); await view();
      await click(450, 450); out.empty = quickZonesState().trigger.length;
      out.none = await notices(async () => { await press("place"); await wait(400); }); out.noneWant = text("TrapToken.Quick.NoTrigger"); out.still = !!bar();
      await click(450, 450); await click(550, 450);
      await h().update({ effectOn: "cells" }); await wait(300);
      out.changed = await notices(async () => { await press("place"); await wait(500); }); out.again = quickZonesState(); out.regions = mine().length;
      await press("cancel"); await h().update({ effectOn: "opener" }); return out;`);
    ctx.log(`clicks: ${show(press)}`);
    ctx.expect(press?.outside.join() === press?.outsideWant, "outside the scene: said");
    ctx.expect(press?.empty === 0 && press.still && press.none.join() === press.noneWant, "no trigger square left: refused, the bar stays");
    ctx.expect(press?.changed.length === 1 && press.again?.trigger.join() === "4,4" && press.again.effect.join() === "4,4" && press.regions === 0, "changed meanwhile: what it is now is shown, nothing written");

    const shapes = await gm(`
      await view(); const out = {}, levels = args.level ? [args.level] : [];
      const [round, shared] = await scene.createEmbeddedDocuments("Region", [{ name: "das round", levels, shapes: [{ type: "circle", x: 850, y: 450, radius: 140 }] },
        { name: "das shared", levels, shapes: [{ type: "rectangle", x: 800, y: 700, width: 100, height: 100 }] }]);
      await h().update({ triggerRegion: round.uuid }); await wait(400);
      await openByMenu(); out.solid = await notices(() => click(850, 450)); out.solidWant = text("TrapToken.Quick.NotSquares"); await click(1050, 450);
      out.saved = await confirmed(); out.shapes = round.toObject().shapes.map(x => x.type).join();
      const { token: other } = await drop("Actor", args.darts, 1450, 1150); await trapHandle(other).update({ effectRegion: shared.uuid, effectOn: "cells" });
      await h().update({ effectRegion: shared.uuid, effectOn: "cells" }); await wait(500);
      await openByMenu(); out.off = [...bar().querySelectorAll("button:disabled")].map(b => b.dataset.zones).join(" "); out.tip = zoneButton("effect").closest("[data-tooltip]")?.dataset.tooltip;
      out.tipWant = text("TrapToken.Quick.Blocked.shared"); out.said = bar().textContent.includes(out.tipWant); await press("cancel");
      await other.delete({ dloTrapDelete: true }); await h().update({ triggerRegion: null, effectRegion: null, effectOn: "opener" }); await wait(300);
      await scene.deleteEmbeddedDocuments("Region", [round, shared].filter(r => scene.regions.has(r.id)).map(r => r.id)); return out;`);
    ctx.log(`shapes: ${show(shapes)}`);
    ctx.expect(shapes?.solid.join() === shapes?.solidWant, "a circle: no square is taken away, the GM is told where to change it");
    ctx.expect(shapes?.shapes.startsWith("circle,") && shapes.saved.told.length === 1, `a square is added beside it, the circle stays (${shapes?.shapes})`);
    ctx.expect(shapes?.off === "effect both" && shapes.tip === shapes.tipWant && shapes.said, "shared with another trap: greyed, the reason in the tooltip and in the sentence");

    const one = await gm(`
      const zones = await import(S + "runtime/trap-zones.mjs"), out = {}; await view();
      const drawing = zones.drawTrapZone(h(), "trigger"); await wait(600); await openByMenu(); out.given = await Promise.race([drawing, wait(2000).then(() => "waiting")]); out.bars = document.querySelectorAll(".dlo-scene-edit-bar").length;
      const second = zones.drawTrapZone(h(), "trigger"); await wait(600); out.quick = !!bar(); out.drawBar = document.querySelectorAll(".dlo-scene-edit-bar").length;
      await key("Escape"); await Promise.race([second, wait(2000)]); await wait(300);
      const { token: gone } = await drop("Actor", args.darts, 1450, 1150); openQuickZones(gone); await wait(200); out.open = !!bar(); await gone.delete({ dloTrapDelete: true }); await wait(400); out.after = !!bar();
      out.regions = mine().length; return out;`);
    ctx.log(`one gesture: ${show(one)}`);
    ctx.expect(one?.given === null && one.bars === 1 && !one.quick && one.drawBar === 1, "a zone being drawn is given up, and the other way round: one bar at a time");
    ctx.expect(one?.open && !one.after && one.regions === 0, "the trap deleted: the bar closes");

    const made = await gm(`
      const levels = args.level ? [args.level] : [], out = {};
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "das chest", levels, shapes: [{ type: "rectangle", x: 1100, y: 800, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "DAS chest", system: { label: "DAS chest", trap: { enabled: true } } }] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1500, 700, 1600, 700], door: 1, levels, flags: { [L]: { trap: { enabled: true } } } }]); await wait(800); await view(1200, 700);
      for ( const [what, doc, x, y] of [["chest", region.behaviors.contents[0], 1250, 850], ["door", door, 1550, 750]] ) {
        const q = () => trapHandle(doc), opened = openQuickZones(doc); await wait(200);
        const off = [...(bar()?.querySelectorAll("button:disabled") ?? [])].map(b => b.dataset.zones).join(" "), pressed = bar()?.querySelector('[aria-pressed="true"]')?.dataset.zones;
        const said = bar()?.textContent.includes(text("TrapToken.Quick.Blocked." + (what === "chest" ? "container" : "door")));
        await click(x, y); const told = await notices(async () => { await press("place"); await until(() => !bar(), 5000); await wait(500); });
        const area = box(q().effectRegion); openQuickZones(doc); await wait(200); await click(x, y); await press("place"); await until(() => !bar(), 5000); await wait(500);
        out[what] = { opened, off, pressed, said, told: told.length, area, after: q().effectRegion?.id ?? null };
      }
      const wasOff = trapHandle(door); openQuickZones(door); await wait(200); await click(1550, 750); await door.update({ [wasOff.prefix + "enabled"]: false }); await wait(300);
      const still = !!bar(), regions = scene.regions.size; out.off = { still, told: await notices(async () => { await press("place"); await wait(400); }), bar: !!bar(), same: scene.regions.size === regions, want: text("TrapToken.Quick.Gone").split("{name}")[1] };
      return out;`);
    ctx.log(`chest, door: ${show(made)}`);
    for ( const [what, area] of [["chest", "1200,800,100,100"], ["door", "1500,700,100,100"]] ) {
      const r = made?.[what];
      ctx.expect(r?.opened && r.off === "trigger both" && r.pressed === "effect" && r.said, `${what}: the trigger is greyed, with its reason (${show(r)})`);
      ctx.expect(r?.area === area && r.told === 1 && r.after === null, `${what}: a square of effect added, then taken away`);
    }
    ctx.expect(made?.off.still && !made.off.bar && made.off.same && made.off.told.length === 1 && made.off.told[0].endsWith(made.off.want), `switched off meanwhile: nothing written, and said (${show(made?.off)})`);

    const hole = await gm(`
      await view(); const out = {}, levels = args.level ? [args.level] : [];
      const [ring] = await scene.createEmbeddedDocuments("Region", [{ name: "das ring", levels, shapes: [{ type: "rectangle", x: 700, y: 300, width: 300, height: 300 }, { type: "rectangle", x: 800, y: 400, width: 100, height: 100, hole: true }] }]);
      await h().update({ triggerRegion: ring.uuid }); await wait(400); out.before = Math.round(ring.area); await openByMenu(); await click(850, 450);
      out.drawn = quickZonesState().trigger.join(); out.saved = (await confirmed()).told.length; out.after = Math.round(ring.area); out.inside = ring.polygonTree.testPoint({ x: 850, y: 450 }); return out;`);
    ctx.log(`hole: ${show(hole)}`);
    ctx.expect(hole?.drawn === "4,8" && hole.saved === 1 && hole.before === 80000 && hole.after === 90000 && hole.inside, `a square clicked in a hole fills it (${hole?.before} then ${hole?.after})`);
  }
};
