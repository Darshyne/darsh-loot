/**
 * TRP-204: the zones of a trap actor are shown before they are laid. At the GM, and on the real client of « claude player »:
 *  1. dropped: the bar and the two zones in their colours, nothing written, a click on the scene does nothing; the player has neither bar nor zone;
 *  2. « Turn » then « Confirm »: laid as they were turned, the token and its actor are not turned;
 *  3. « Cancel », a right click, Escape (an open window stays), another scene: nothing is left;
 *  4. a second drop meanwhile: the first is given up, one bar;
 *  5. zones that are the same all around: « Turn » is greyed, with the reason; an actor without zones drops with no bar.
 */
import { trapTokenScene, PREVIEW } from "../lib/trap-token-scene.mjs";

const ZONES = `
  const carry = pieces => fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap.zones": pieces && { version: 1, pieces } });
  const box = (t, uuid) => { const b = fromUuidSync(uuid ?? "", { strict: false })?.object?.bounds; return b ? [(b.x - t.x) / 100, (b.y - t.y) / 100, b.width / 100, b.height / 100].map(v => Number(v.toFixed(2)) + 0).join() : null; };
  const worldNow = () => JSON.stringify([count(), game.actors.size]);
`;
const PIECES = `[{ role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 1, width: 1, height: 1 }] }, { role: "effect", layout: { id: "line", rotation: 0, length: 5 } }]`;

export default {
  name: "loot — TRP-204: a trap actor's zones shown and turned before they are laid",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, zones shown");
    if ( !set ) return;
    const { player } = set, gm = (code, extra) => set.gm(PREVIEW + ZONES + code, extra), show = v => JSON.stringify(v);

    // 1. Shown.
    const first = await gm(`
      await carry(${PIECES});
      const before = worldNow(), vetoed = announce(args.darts, 450, 450);
      await opened();
      const out = { vetoed, look: look(), places: places() };
      mouse(0, 1500, 1200); await wait(300);
      return { ...out, still: !!zonesBar(), same: worldNow() === before, raw: zonesBar()?.textContent.match(/DLO\\.[\\w.]+/g) };`);
    ctx.log(`shown: ${show(first)}`);
    ctx.expect(first?.vetoed && first.look && !first.look.off && first.look.text.includes("DAS test darts") && !first.raw, "the bar names the trap, « Turn » is offered");
    ctx.expect(first?.places?.join(" ") === "2,1,1,1 0,0,5,1" && first.look.colors.join() === "e0312b,ff9f1c" && first.look.names.every(Boolean), `its two zones around the square, in their colours (${show([first?.places, first?.look?.colors])})`);
    ctx.expect(first?.still && first.same, "a click on the scene does nothing, nothing is written");
    const unseen = await player("return { gm: game.user.isGM, bar: !!document.querySelector('.dlo-zones-bar'), regions: canvas.regions.placeables.length + canvas.regions.preview.children.length };");
    ctx.expect(unseen && !unseen.gm && !unseen.bar && !unseen.regions, `the player has neither bar nor zone (${show(unseen)})`);

    // 2. Turned, confirmed.
    const turned = await gm(`
      pressBar("turn"); await wait(200);
      const at = places(), kept = JSON.stringify(fromUuidSync(args.darts).prototypeToken.toObject());
      pressBar("place");
      const token = await until(() => scene.tokens.find(t => t.actorId === fromUuidSync(args.darts).id)); await closed(); await wait(500);
      const raw = token?.getFlag(L, "trap") ?? {};
      return token && { id: token.id, at, spin: token.rotation, trigger: box(token, raw.triggerRegion), effect: box(token, raw.effectRegion), bar: !!zonesBar(), preview: !!zonesPreviewState(), held: !!canvas.regions._placementContext,
        actor: JSON.stringify(fromUuidSync(args.darts).prototypeToken.toObject()) === kept };`);
    ctx.log(`turned: ${show(turned)}`);
    ctx.expect(turned?.at?.join(" ") === "-1,2,1,1 0,0,1,5", "« Turn »: a quarter turn clockwise around the token");
    ctx.expect(turned && [turned.trigger, turned.effect].join(" ") === turned.at.join(" ") && !turned.spin && turned.actor, "« Confirm »: laid as shown; neither the token nor its actor is turned");
    ctx.expect(turned && !turned.bar && !turned.preview && !turned.held, "the bar and the drawing are gone");

    // 3. Given up.
    const given = await gm(`
      const before = worldNow(), out = {};
      for ( const [name, leave] of [["cancel", () => pressBar("cancel")], ["right click", () => mouse(2, 1000, 1000)], ["escape", () => escape()]] ) {
        const sheet = (name === "escape") ? fromUuidSync(args.darts).sheet : null;
        if ( sheet ) { await sheet.render({ force: true }); await wait(300); }
        announce(args.darts, 1050, 450); const seen = !!(await opened());
        leave(); await closed();
        out[name] = { seen, left: !!zonesBar() || !!zonesPreviewState() || !!canvas.regions._placementContext, same: worldNow() === before, sheet: sheet ? sheet.rendered : null };
        await sheet?.close();
      }
      return out;`);
    ctx.log(`given up: ${show(given)}`);
    for ( const [name, r] of Object.entries(given ?? { none: null }) ) ctx.expect(r?.seen && !r.left && r.same && r.sheet !== false, `${name}: nothing is left`);
    const away = await gm(`
      const before = worldNow(), other = game.scenes.get(args.previous.viewed);
      announce(args.darts, 1050, 450); const seen = !!(await opened());
      await other.view(); await until(() => (canvas.scene === other) && canvas.ready && !canvas.loading, 7000);
      return { seen, other: other.id !== scene.id, left: !!zonesBar() || !!zonesPreviewState(), same: worldNow() === before };`);
    await gm("await scene.view(); return !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready && !canvas.loading, 8000));");
    ctx.expect(away?.seen && away.other && !away.left && away.same, `another scene: nothing is left (${show(away)})`);

    const layers = [];
    for ( const [name, tool, end] of [["walls", null, "cancel"], ["drawings", "ellipse", "place"], ["regions", "rectangle", "cancel"]] ) layers.push(await gm(`
      const at = () => [canvas.activeLayer.options.name, ui.controls.tool?.name].join(), tokens = new Set(scene.tokens.map(t => t.id));
      canvas[args.name].activate(args.tool ? { tool: args.tool } : {}); await wait(300); const before = at();
      announce(args.darts, 1050, 1250); const seen = !!(await opened()); pressBar(args.end); await closed(); await wait(600); const after = at();
      await scene.tokens.find(t => !tokens.has(t.id))?.delete({ isUndo: true });
      canvas.tokens.activate({ tool: "select" }); await wait(300);
      return { seen, before, after };`, { name, tool, end }));
    ctx.expect(layers.every((l, k) => l?.seen && l.before === l.after && l.before.startsWith(["walls", "drawings,ellipse", "regions,rectangle"][k])), `from another layer: its layer and tool are given back (${show(layers)})`);

    // 4. Two drops.
    const two = await gm(`
      const before = count();
      announce(args.darts, 1050, 450); await opened();
      announce(args.darts, 1050, 1050); await until(() => zonesPreviewState()?.token._source.y === 1000, 4000); await wait(300);
      const bars = look()?.bars; pressBar("place");
      await until(() => scene.tokens.size > before.tokens); await closed();
      return { bars, tokens: scene.tokens.size - before.tokens, at: scene.tokens.contents.filter(t => t.x === 1000 && t.y === 1000).length };`);
    ctx.expect(two?.bars === 1 && two.tokens === 1 && two.at === 1, `a second drop: the first is given up, one bar, one trap (${show(two)})`);

    // 5. Nothing to turn, nothing to show.
    const round = await gm(`
      await carry([{ role: "effect", layout: { id: "area3", rotation: 0, length: null } }]);
      announce(args.darts, 1550, 450); await opened(); const seen = look(); pressBar("turn"); pressBar("cancel"); await closed();
      await carry(null);
      const n = scene.tokens.size; announce(args.darts, 1550, 450);
      let shown = false; await until(() => { shown ||= !!zonesBar(); return scene.tokens.size > n; });
      return { seen, shown, placed: scene.tokens.size - n };`);
    ctx.log(`round: ${show(round)}`);
    ctx.expect(round?.seen?.off && round.seen.tip && round.seen.text.includes(round.seen.tip), "the same all around: « Turn » is greyed, the reason is written");
    ctx.expect(round && !round.shown && round.placed === 1, "an actor without zones drops at once");
  }
};
