/**
 * TRP-228, TRP-231, TRP-236, TRP-237: what becomes of quick zones once confirmed, at the GM:
 *  1. squares across a wall and under another trap's zone are whole; the entry is offered on a square of the zone too, not on an empty one;
 *  2. the token moved, then turned: the squares follow, and the quick zones opened again show them where they are;
 *  3. a region that was both, split: it keeps its name and stays the trigger's;
 *  4. a creature already standing on a square made trigger is not struck; one on an effect square is, its neighbour is not;
 *  5. saved in the actor from the trap's window; out of play, new regions are born hidden.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

export default {
  name: "loot — TRP-231/237: quick zones once confirmed",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "quick zones, afterwards");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(QUICK + code, extra);
    s.trap = await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true }); const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    const placed = await gm(`
      const levels = args.level ? [args.level] : [], out = {}; await view();
      await scene.createEmbeddedDocuments("Wall", [{ c: [600, 300, 600, 700], levels }]);
      const { token: other } = await drop("Actor", args.darts, 1450, 1150);
      const [under] = await scene.createEmbeddedDocuments("Region", [{ name: "das other zone", levels, shapes: [{ type: "rectangle", x: 700, y: 400, width: 100, height: 100 }] }]);
      await trapHandle(other).update({ effectRegion: under.uuid, effectOn: "cells" }); await wait(400);
      await openByMenu(); await press("both"); await click(450, 450); await click(550, 450); await click(650, 450); await click(750, 450);
      await press("place"); await until(() => !bar(), 6000); await wait(600);
      out.region = box(partRegion(h(), "trigger")); out.area = partRegion(h(), "trigger")?.object?.document.area;
      const on = (x, y) => (ui5.groundMenu({ x, y }) ?? []).filter(e => e.label === text("TrapToken.Quick.Entry")).length;
      out.onZone = on(650, 450); out.onEmpty = on(650, 950);
      await other.delete({ dloTrapDelete: true }); if ( scene.regions.has(under.id) ) await under.delete(); return out;`);
    ctx.log(`placed: ${show(placed)}`);
    ctx.expect(placed?.region === "400,400,400,100", `across a wall and under another trap's zone: whole squares (${placed?.region})`);
    ctx.expect(placed?.onZone === 1 && placed.onEmpty === 0, "the entry is there on a square of the zone, not on an empty one");

    const moved = await gm(`
      const out = {}, read = async () => { openQuickZones(trap()); await wait(200); const q = quickZonesState()?.trigger.slice().sort().join(" "); await press("cancel"); return q; };
      await trap().update({ y: 500 }); await wait(1200); out.moved = box(partRegion(h(), "trigger")); out.movedCells = await read();
      await trap().update({ rotation: 90 }); await wait(1200); out.turned = box(partRegion(h(), "trigger")); out.turnedCells = await read();
      await trap().update({ rotation: 0 }); await wait(1200); await trap().update({ y: 400 }); await wait(1200); out.back = box(partRegion(h(), "trigger")); return out;`);
    ctx.log(`moved: ${show(moved)}`);
    ctx.expect(moved?.moved === "400,500,400,100" && moved.movedCells === "5,4 5,5 5,6 5,7", "the token moved: the squares follow, and are read where they are");
    ctx.expect(moved?.turned === "400,500,100,400" && moved.turnedCells === "5,4 6,4 7,4 8,4", `turned: the same (${moved?.turned}, ${moved?.turnedCells})`);
    ctx.expect(moved?.back === "400,400,400,100", "and back");

    const split = await gm(`
      await partRegion(h(), "trigger").update({ name: "das my name" }); await view(); const walker = scene.tokens.get(args.walker), out = {};
      const [beside] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test beside", actorId: fromUuidSync(args.plain).id, x: 900, y: 600, level: args.level }]);
      const [inside] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test inside", actorId: fromUuidSync(args.plain).id, x: 900, y: 500, level: args.level }]);
      const fired = [], id = Hooks.on("darsh-loot.trapFired", d => fired.push({ by: d.triggerer?.id, targets: d.targets.map(t => t.id) }));
      await openByMenu(); await press("effect"); for ( const x of [450, 550, 650, 750] ) await click(x, 450); await click(950, 550); await press("trigger"); await click(950, 550);
      await press("place"); await until(() => !bar(), 6000); await wait(1200); out.still = fired.length;
      out.trigger = partRegion(h(), "trigger")?.name; out.effect = box(partRegion(h(), "effect")); out.two = partRegion(h(), "trigger") !== partRegion(h(), "effect");
      await walker.update({ x: 400, y: 300 }, { teleport: true }); await wait(300); await walker.update({ x: 400, y: 400 }); await until(() => fired.length, 2500); await wait(600);
      Hooks.off("darsh-loot.trapFired", id); out.fired = fired; out.ids = { inside: inside.id, beside: beside.id };
      await walker.update({ x: 100, y: 1300 }, { teleport: true }); await scene.deleteEmbeddedDocuments("Token", [inside.id, beside.id]); return out;`);
    ctx.log(`split: ${show(split)}`);
    ctx.expect(split?.two && split.trigger === "das my name" && split.effect === "900,500,100,100", "split: the region keeps its name and the trigger, the effect has its own");
    ctx.expect(split?.still === 0, "a creature already standing on a square made trigger is not struck");
    ctx.expect(split?.fired.length === 1 && split.fired[0].targets.includes(split.ids.inside) && !split.fired[0].targets.includes(split.ids.beside), "on the effect square: struck; beside it: not");

    const kept = await gm(`
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs"), out = {}; openTrapEditor(trap());
      const app = await until(() => { const a = [...TrapEditor.open.values()][0]; return a?.rendered && a; });
      const button = app.element.querySelector('[data-action="keepZones"]'); out.off = button?.disabled ?? null; button?.click();
      out.pieces = (await until(() => fromUuidSync(args.darts).prototypeToken.flags[L].trap.zones?.pieces, 3000))?.map(p => p.role).sort().join(); await app.close(); await wait(300);
      await trap().update({ rotation: 0 }); await view();
      await entries().find(e => e.label === text("ContainerMenu.Hide"))?.run(); await wait(600);
      const before = partRegion(h(), "trigger"); await h().update({ triggerRegion: null }); await before.delete(); await wait(400);
      await openByMenu(); await click(550, 450); await press("place"); await until(() => !bar(), 6000); await wait(500); out.hidden = partRegion(h(), "trigger")?.hidden; return out;`);
    ctx.log(`kept: ${show(kept)}`);
    ctx.expect(kept?.off === false && kept.pieces === "effect,trigger", `saved in the actor as any zone (${kept?.pieces})`);
    ctx.expect(kept?.hidden === true, "out of play: a new region is born hidden");
  }
};
