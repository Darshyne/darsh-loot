/**
 * TRP-203: a trap actor with zones dropped while the GM has another trap's zone to draw, and what else a drop may meet. At the GM:
 *  1. « draw the trigger » waited for on a first trap, an actor with zones dropped: its zones are its own, the first trap has none of them
 *     and its drawing is still waited for;
 *  2. one Ctrl+Z takes the dropped trap and its zones, though its DCs were read from its actor's text;
 *  3. the zone then drawn is the first trap's;
 *  4. a token of 2 × 2 squares: a template grows around all of them, a zone drawn by hand keeps its place from the corner.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const ZONES = `
  const { drawTrapZone, awaitedZone } = await import(S + "runtime/trap-zones.mjs");
  const mine = id => scene.regions.filter(r => r.getFlag(L, "trapZone") === id);
  const box = uuid => { const b = fromUuidSync(uuid ?? "", { strict: false })?.object?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round).join() : null; };
`;

export default {
  name: "loot — TRP-203: an actor with zones dropped while another trap's zone is to be drawn; DCs read and undone; a 2 × 2 trap",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, drawing awaited");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(ZONES + code, extra), show = v => JSON.stringify(v);
    s.trap = await gm(`return (await drop("Actor", args.darts, 450, 1050)).token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a first trap, without zones") ) return;
    await gm(`
      const actor = fromUuidSync(args.darts);
      await actor.items.contents[0].update({ "system.description.value": "<p>[[/check prc 13]] [[/check slt 16]]</p>" });
      await actor.update({ "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [
        { role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 2, width: 1, height: 1 }] }, { role: "effect", layout: { id: "area3", rotation: 0, length: null } }] } });
      return true;`);

    // 1. Dropped during the drawing.
    const laid = await gm(`
      drawTrapZone(trapHandle(trap()), "trigger");
      await until(() => awaitedZone(), 3000);
      const before = count(), { token } = await drop("Actor", args.darts, 450, 450);
      if ( !token ) return null;
      const raw = token.getFlag(L, "trap");
      return { id: token.id, before, own: mine(token.id).length, linked: [raw.triggerRegion, raw.effectRegion].every(u => fromUuidSync(u ?? "", { strict: false })?.getFlag(L, "trapZone") === token.id),
        first: settings().triggerRegion ?? null, firstOwn: mine(args.trap).length, awaited: awaitedZone()?.token === trap().uuid, tool: ui.controls.tool?.name, dc: [raw.hidden?.dc, raw.disarmDc] };`);
    ctx.log(`laid: ${show(laid)}`);
    if ( !ctx.expect(laid?.id, "dropped during the drawing") ) return;
    ctx.expect(laid.own === 2 && laid.linked, "its two zones are its own");
    ctx.expect(laid.first === null && laid.firstOwn === 0 && laid.awaited && laid.tool === "rectangle", "the first trap took none of them, its drawing is still waited for, tool in hand");
    ctx.expect(laid.dc.join() === "13,16", `its DCs are read from its actor's text (${show(laid.dc)})`);

    // 2. Undone.
    const undone = await gm(`
      canvas.tokens.releaseAll(); await canvas.tokens.undoHistory();
      await until(() => scene.regions.size === args.before.regions, 4000); await wait(300);
      return { left: scene.tokens.has(args.id), zones: mine(args.id).length, now: count() };`, laid);
    ctx.log(`undone: ${show(undone)}`);
    ctx.expect(undone && !undone.left && undone.zones === 0 && show(undone.now) === show(laid.before), "one Ctrl+Z takes it back with its zones");

    // 3. Drawn.
    const drawn = await gm(`
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "drawn", shapes: [{ type: "rectangle", x: 900, y: 900, width: 200, height: 100 }] }]);
      await until(() => settings().triggerRegion === region.uuid, 4000); await wait(300);
      return { mine: region.getFlag(L, "trapZone") === args.trap, linked: settings().triggerRegion === region.uuid, over: !awaitedZone() };`);
    ctx.expect(drawn?.mine && drawn.linked && drawn.over, `the zone drawn next is the first trap's (${show(drawn)})`);

    // 4. 2 × 2.
    const big = await gm(`
      await fromUuidSync(args.darts).update({ "prototypeToken.width": 2, "prototypeToken.height": 2 });
      const { token } = await drop("Actor", args.darts, 1400, 400), raw = token?.getFlag(L, "trap");
      await wait(300);
      return token && { at: [token.x, token.y, token.width], trigger: box(raw.triggerRegion), effect: box(raw.effectRegion) };`);
    ctx.log(`big: ${show(big)}`);
    const [x, y, size] = big?.at ?? [];
    ctx.expect(size === 2 && big.effect === [x - 100, y - 100, 400, 400].join() && big.trigger === [x + 200, y + 200, 100, 100].join(), "a 2 × 2 trap: the template around its four squares, the drawn zone at its place");
  }
};
