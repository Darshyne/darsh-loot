/**
 * TRP-144, TRP-145: a trap token has a region only when the GM asks for one, grouped or free. At the GM, with a real drag of the mouse on
 * the scene, and on the real client of « claude player »:
 *  1. « Draw the trigger »: the bar, the drag, one region named and coloured, linked to the trap, on its level; the bar gone, the
 *     token layer back; Escape gives up and writes nothing;
 *  2. the trap goes off in the drawn trigger, no longer on the token's squares; the area drawn is hit whole;
 *  3. grouped, the zones follow the token (move, turn on the spot); ungrouped, they stay;
 *  4. back to « its squares » and « whoever sets it off »: the regions are gone;
 *  5. the player sees none of it.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const ZONES = `
  const zones = await import(S + "runtime/trap-zones.mjs");
  const h = () => trapHandle(trap());
  const mine = () => scene.regions.filter(r => !r.getFlag(L, "trapToken"));
  const at = (x, y) => canvas.clientCoordinatesFromCanvas({ x, y });
  /** A drag of the left button on the canvas, as the GM's hand makes it. */
  const drag = async (a, b) => {
    const view = canvas.app.view, from = at(a.x, a.y), to = at(b.x, b.y);
    const fire = (type, p, buttons) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
    fire("pointermove", from, 0); await wait(100);
    fire("pointerdown", from, 1); await wait(150);
    for ( let i = 1; i <= 8; i++ ) { fire("pointermove", { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }, 1); await wait(50); }
    fire("pointerup", to, 0); await wait(100);
  };
  const box = r => { const b = r?.object?.bounds ?? r?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null; };
  const state = () => ({ trigger: box(zones.partRegion(h(), "trigger")), effect: box(zones.partRegion(h(), "effect")), regions: mine().length });
`;

export default {
  name: "loot — TRP-144/145: a trap token's zones, drawn on demand, grouped or free",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, zones");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(ZONES + code, extra);

    s.trap = (await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`));
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    // 1. Drawing.
    const drawn = await gm(`
      const none = state();
      await canvas.animatePan({ x: 700, y: 600, scale: 0.6, duration: 0 }); await wait(300);
      const given = zones.drawTrapZone(h(), "trigger"); await wait(600);
      const bar = document.querySelector(".dlo-scene-edit-bar")?.textContent ?? null;
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      const gaveUp = await given; await wait(300);
      const after = { ...state(), layer: canvas.activeLayer === canvas.tokens, bar: !!document.querySelector(".dlo-scene-edit-bar") };
      const pending = zones.drawTrapZone(h(), "trigger"); await wait(600);
      await drag({ x: 700, y: 400 }, { x: 900, y: 500 });
      const region = await Promise.race([pending, wait(6000)]); await wait(500);
      return { none, bar, gaveUp, after, made: region?.name, color: region?.color?.css ?? String(region?.color), levels: [...(region?.levels ?? [])], ...state(),
        done: { bar: !!document.querySelector(".dlo-scene-edit-bar"), layer: canvas.activeLayer === canvas.tokens, controlled: canvas.regions.controlled.length } };`);
    ctx.log(`drawn: ${JSON.stringify(drawn)}`);
    ctx.expect(drawn?.none.regions === 0 && !drawn.none.trigger && !drawn.none.effect, "before: no region of its own");
    ctx.expect(drawn?.bar && drawn.gaveUp === null && drawn.after.regions === 0 && drawn.after.layer && !drawn.after.bar, "a bar says what is awaited; Escape gives up, nothing written");
    if ( !ctx.expect(drawn?.made && drawn.regions === 1 && drawn.trigger?.join() === "700,400,200,100", `one region, where it was drawn (${JSON.stringify(drawn?.trigger)})`) ) return;
    ctx.expect(!drawn.done.bar && drawn.done.layer && drawn.done.controlled === 0 && drawn.levels.join() === (s.level ?? ""), "then back to the tokens, nothing selected, on the token's level");

    // 2. It goes off there, and hits its area.
    const fired = await gm(`
      const effect = zones.drawTrapZone(h(), "effect"); await wait(500);
      await drag({ x: 700, y: 200 }, { x: 1000, y: 500 });
      await Promise.race([effect, wait(6000)]); await wait(500);
      const seen = [];
      const id = Hooks.on("darsh-loot.trapFired", d => { seen.push({ targets: d.targets.map(t => t.id), by: d.triggerer?.id }); });
      const walker = scene.tokens.get(args.walker);
      const [other] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test beside", actorId: fromUuidSync(args.plain).id, x: 900, y: 200, level: args.level }]);
      await walker.update({ x: 300, y: 400 }, { teleport: true }); await wait(400);
      await walker.update({ x: 400, y: 400 }); await wait(1500);
      const onToken = seen.length;
      await walker.update({ x: 600, y: 400 }, { teleport: true }); await wait(400);
      await walker.update({ x: 700, y: 400 }); await until(() => seen.length > onToken, 8000); await wait(1200);
      Hooks.off("darsh-loot.trapFired", id);
      await walker.update({ x: 100, y: 1300 }, { teleport: true });
      await scene.deleteEmbeddedDocuments("Token", [other.id]);
      return { ...state(), onToken, last: seen.at(-1), other: other.id };`);
    ctx.log(`fired: ${JSON.stringify(fired)}`);
    ctx.expect(fired?.regions === 2 && fired.effect?.join() === "700,200,300,300", "the effect area drawn: a second region, never a third");
    ctx.expect(fired?.onToken === 0, "the token's own squares no longer set it off");
    ctx.expect(fired?.last?.by === s.walker && fired.last.targets.includes(s.walker) && fired.last.targets.includes(fired.other), "stepping on the drawn trigger does, and the whole area is hit");

    // 3. Grouped, then free.
    const follow = await gm(`
      const out = {};
      await trap().update({ x: 500, y: 500 }); await wait(1200); out.moved = state();
      await trap().update({ rotation: 90 }); await wait(1200); out.turned = state();
      await h().update({ linked: false }); await wait(300);
      await trap().update({ x: 400, y: 400 }); await wait(1200); out.free = state();
      await h().update({ linked: true }); await wait(300);
      await trap().update({ x: 400, y: 500 }); await wait(1200); out.back = state();
      return out;`);
    ctx.log(`follow: ${JSON.stringify(follow)}`);
    ctx.expect(follow?.moved.trigger?.join() === "800,500,200,100" && follow.moved.effect?.join() === "800,300,300,300", "grouped: both zones move with the token");
    // Around the token's centre (550, 550), a quarter turn: (800..1000, 500..600) goes to (500..600, 800..1000).
    ctx.expect(follow?.turned.trigger?.join() === "500,800,100,200", `turned on the spot, they turn around it (${JSON.stringify(follow?.turned)})`);
    ctx.expect(follow?.free.trigger?.join() === follow?.turned.trigger?.join() && follow?.free.effect?.join() === follow?.turned.effect?.join(), "ungrouped: they stay where they are");
    ctx.expect(follow?.back.trigger?.join() === "500,900,100,200", "grouped again: from where they are, they follow again");

    // 5. The player, the zones being there and the trap reset.
    await gm(`await h().update({ armed: true, triggeredAt: null, "hidden.found": false, "source.hidden.found": false }); await wait(800); return true;`);
    const seen = await player(`return { token: !!trap()?.object?.visible, lines: highlight.highlightState().traps, regions: canvas.regions.placeables.filter(r => r.visible).length };`);
    ctx.expect(seen && !seen.token && !seen.lines && !seen.regions, `the player sees none of it (${JSON.stringify(seen)})`);

    // TRP-170: found, with its two zones over one another: outlines of one look for the player.
    await gm(`await h().update({ "hidden.found": true, "source.hidden.found": true }); await wait(800); return true;`);
    const outline = await player(`await wait(500); const s = highlight.highlightState(); return { avoid: s.avoid, pieces: s.outline.length };`);
    ctx.log(`avoid: ${JSON.stringify(outline)}`);
    ctx.expect(outline?.avoid.length >= 1 && outline.avoid.length <= outline.pieces, "the player: outlines of one look around the squares to avoid");

    // 4. Back to no region.
    const back = await gm(`
      await zones.setTrapPart(h(), "trigger", "cells"); await wait(500); const one = state();
      await zones.setTrapPart(h(), "effect", "opener"); await wait(500);
      return { one, ...state(), raw: settings(), own: !!autoRegionOf(trap()) };`);
    ctx.log(`back: ${JSON.stringify(back)}`);
    ctx.expect(back?.one.regions === 1 && !back.one.trigger && back.regions === 0 && !back.effect && back.raw.effectOn === "opener" && back.own,
      "« its squares » and « whoever sets it off » again: their regions are gone");
  }
};
