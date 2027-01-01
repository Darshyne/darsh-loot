/**
 * TRP-208, the drawn shapes of « Create a trap »: in the GM's client, « what sets it off » and « whom it hits » chosen among drawings, turned
 * and lengthened, shown on the small grid and said in the sentence; then the actor made, dropped on a scene: its two zones are where the
 * window drew them, and a creature on the trigger sets it off.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const squares = cls => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-grid rect." + cls)].map(r => [Math.floor(r.getAttribute("x")), Math.floor(r.getAttribute("y"))].join()).sort();
  const state = () => ({ at: TrapCreator.instance.at, box: el(".dlo-creator-grid").getAttribute("viewBox"), goes: squares("dlo-goes"), hits: squares("dlo-hits"),
    say: el(".dlo-creator-say").textContent.replace(/\\s+/g, " ").trim(), turn: !!el('[data-field$="Turn"]'), length: el('select[name$="Length"]')?.value, on: el('.dlo-creator-shapes [aria-pressed="true"]')?.dataset.value,
    focus: document.activeElement?.id?.replace(/^.*creator-/, "") });`;

export default {
  name: "loot — TRP-208: « Create a trap », its shapes chosen among drawings, laid on the scene as they were drawn",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator shapes");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    const trigger = await gm(`
      game.modules.get(L).api.openTrapCreator({ name: "DAS creator shapes" }); await until(() => el(".dlo-creator-footer")); await wait(300);
      const before = state(); await next(); await next(); await next(); const start = { ...state(), cards: TrapCreator.instance.element.querySelectorAll(".dlo-creator-shapes button").length };
      el('[data-value="tile"]').focus(); await press('[data-value="tile"]'); const tile = state();
      for ( let k = 0; k < 4; k++ ) await press('[data-field="triggerTurn"]'); return { before, start, tile, turned: state() };`);
    ctx.log(`trigger: ${JSON.stringify(trigger)}`);
    ctx.expect(trigger?.before.goes.length === 0 && trigger.start.at === "trigger" && trigger.start.cards === 10 && trigger.start.on === "single" && trigger.start.goes.join() === "1,1" && !trigger.start.turn,
      "« what sets it off »: ten drawings, its own squares to start with; the small grid had no zone before that screen");
    ctx.expect(trigger?.tile.goes.join() === "2,1" && trigger.tile.turn && trigger.tile.focus === "trigger-tile" && trigger.turned.goes.join() === "0,1" && trigger.turned.say !== trigger.start.say,
      "a single tile, on the right, then turned to the left: the grid and the sentence follow, the focus stays");

    const hits = await gm(`
      await next(); const start = state(); await press('[data-value="line"]'); const line = state();
      const s = el('[name="hitsLength"]'); s.focus(); s.value = "3"; s.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); const short = state();
      await press('[data-field="hitsTurn"]'); const turned = state(); for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "check"); k++ ) await next();
      return { start, line, short, turned, recap: [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-recap dd")].map(d => d.textContent.trim()), last: state().at, links: TrapCreator.instance.element.querySelectorAll(".dlo-creator-link").length };`);
    ctx.log(`hits: ${JSON.stringify(hits)}`);
    ctx.expect(hits?.start.on === "opener" && hits.start.hits.length === 0 && hits.line.hits.length === 5 && hits.line.box === "0 0 9 9" && hits.line.length === "5",
      "« whom it hits »: whoever sets it off to start with; a line of five squares, the grid grows with it");
    ctx.expect(hits?.short.hits.length === 3 && hits.short.focus === "hits-length" && hits.turned.hits.join() === "2,2,2,3,2,4" && hits.turned.goes.join() === "1,2", "its length and its turn are drawn at once, the trigger stays");
    ctx.expect(hits?.last === "check" && hits.links === 10 && hits.recap[3]?.includes("3"), "the last screen names both shapes, each with « Change »");

    const made = await gm(`
      await next(); const a = await until(() => game.actors.getName("DAS creator shapes")); await until(() => !TrapCreator.instance);
      const { vetoed, token } = await drop("Actor", a.uuid, 850, 450), t = token?.getFlag(L, "trap"), rect = uuid => { const s = fromUuidSync(uuid)?.toObject().shapes ?? []; return s.map(r => [(r.x - token.x) / 100, (r.y - token.y) / 100, r.width / 100, r.height / 100].join()).join(";"); };
      return { vetoed, token: token?.id, actor: a.uuid, at: [token?.x, token?.y], trigger: rect(t?.triggerRegion), effect: rect(t?.effectRegion), armed: t?.armed };`);
    ctx.expect(made?.vetoed && made.trigger === "-1,0,1,1" && made.effect === "0,0,1,3", `dropped: its zones are on the scene where the window drew them (${JSON.stringify(made)})`);

    const fired = await gm(`
      const token = scene.tokens.get(args.token), walker = scene.tokens.get(args.walker), at = args.at;
      const plain = await fromUuid(args.plain), level = args.level ? { level: args.level } : {};
      const both = await scene.createEmbeddedDocuments("Token", [[0, 200], [100, 200]].map(([x, y], k) => ({ name: "DAS " + (k ? "outside" : "inside"), actorId: plain.id, actorLink: false, x: at[0] + x, y: at[1] + y, elevation: 0, ...level })));
      const [inside, outside] = ["DAS inside", "DAS outside"].map(name => both.find(t => t.name === name));   // never by place: the order may change
      await wait(500);
      await walker.update({ x: args.at[0] - 300, y: args.at[1] }, { animate: false }); await wait(500);
      await walker.move({ x: args.at[0] - 100, y: args.at[1] }, { animate: false });
      const armed = await until(() => token.getFlag(L, "trap").armed === false, 6000); return { off: !!armed, inside: inside.id, outside: outside.id };`, { token: made?.token, at: made?.at });
    // Asked again apart: the bridge answers within ten seconds.
    const struck = await gm(`
      const hp = id => scene.tokens.get(id).actor.system.attributes.hp.value, { inside, outside } = args; await until(() => hp(inside) < 50, 6000); await wait(1500);
      const out = { off: args.off, inside: hp(inside), outside: hp(outside), walker: hp(args.walker) }; await scene.deleteEmbeddedDocuments("Token", [inside, outside]); return out;`, fired);
    ctx.expect(struck?.off && struck.inside < 50 && struck.outside === 50 && struck.walker === 50, `a creature on the red tile sets it off: the one in the orange line is struck, the one beside it and the one on the tile are not (${JSON.stringify(struck)})`);
    await gm(`await wait(2500); await scene.tokens.get(args.token)?.delete({ isUndo: true }); await fromUuidSync(args.actor)?.delete(); return true;`, { token: made?.token, actor: made?.actor });
  }
};
