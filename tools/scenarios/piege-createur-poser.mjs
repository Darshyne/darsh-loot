/**
 * TRP-208, « spot it, disarm it » and « Create and place on the scene »: in the GM's client, the DCs and the rearming chosen, then the
 * trap made, the square clicked, and placed with what was chosen — its zones shown first when it has some; given up, the actor
 * stays. And the players: a hidden trap shows them nothing, one in plain sight is seen.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const { pickOpen } = await import(S + "runtime/pick.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(300); };
  const state = () => ({ at: TrapCreator.instance.at, blocked: el('button[type="submit"]').disabled, why: el(".dlo-creator-footer p").textContent.trim(), say: el(".dlo-creator-say").textContent.replace(/\\s+/g, " ").trim(), focus: document.activeElement?.name });
  const open = async name => { game.modules.get(L).api.openTrapCreator({ name }); await until(() => el(".dlo-creator-footer")); await wait(300); };
  const upTo = async step => { for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== step); k++ ) await next(); };
  // A real click of the mouse, at this place of the scene.
  const click = async (x, y, button=0) => {
    const view = canvas.app.view, { x: clientX, y: clientY } = canvas.clientCoordinatesFromCanvas({ x, y });
    view.dispatchEvent(new PointerEvent("pointerdown", { clientX, clientY, button, bubbles: true, cancelable: true })); await wait(400);
  };
  const told = key => [...document.querySelectorAll("#notifications li")].some(l => l.textContent.includes(key));`;

export default {
  name: "loot — TRP-208: « Create a trap », spotting, disarming, rearming, then « Create and place on the scene »",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator place");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    const spot = await gm(`
      await open("DAS creator placed"); await upTo("spot"); const start = state();
      await type('[name="spotDc"]', "99"); const bad = state(); await type('[name="spotDc"]', "17"); el('[name="skill"]').value = "inv"; el('[name="skill"]').dispatchEvent(new Event("input", { bubbles: true })); await wait(300);
      const good = state(); await press('[data-value="false"]'); const seen = { field: !!el('[name="spotDc"]'), say: state().say }; await press('[data-value="true"]');
      await type('[name="disarmDc"]', ""); const sure = state().say; await type('[name="disarmDc"]', "14");
      const before = !!el('[name="delay"]'); await press('[data-value="time"]'); await type('[name="delay"]', "0"); const late = state(); await type('[name="delay"]', "30");
      await upTo("check"); return { start, bad, good, seen, sure, before, late, at: state().at, kept: el(".dlo-creator-recap").textContent.replace(/\\s+/g, " ") };`);
    ctx.log(`spot: ${JSON.stringify(spot)}`);
    ctx.expect(spot?.start.at === "spot" && !spot.start.blocked && spot.bad.blocked && spot.bad.why && spot.bad.focus === "spotDc" && !spot.good.blocked && spot.good.say.includes("17"),
      "« spot it, disarm it »: passable as it is; a DC out of bounds blocks and says why, the sentence follows");
    ctx.expect(spot?.seen.field === false && spot.seen.say !== spot.good.say && spot.sure !== spot.good.say && !spot.before && spot.late.blocked && spot.late.focus === "delay" && spot.at === "check" && spot.kept.includes("30"),
      "in plain sight, there is nothing to spot; no DC, disarming always succeeds; the delay is asked only for a trap that rearms by itself");

    const placed = await gm(`
      const n = game.actors.size, tokens = scene.tokens.size; await press('[data-action="createAndPlace"]'); await until(pickOpen);
      const waiting = { window: !!TrapCreator.instance, actors: game.actors.size - n, tokens: scene.tokens.size - tokens, prompt: told(text("TrapCreator.PickSquare")), cross: canvas.app.view.classList.contains("dlo-picking") };
      await click(850, 450); const token = await until(() => scene.tokens.find(t => t.name === "DAS creator placed")); await wait(600); const t = token?.getFlag(L, "trap");
      return { waiting, at: [token?.x, token?.y], hidden: token?.hidden, spot: [t?.hidden?.skill, t?.hidden?.dc], disarm: t?.disarmDc, rearm: [t?.rearm, t?.delay], actors: game.actors.size - n, bar: !!zonesBar(), over: !pickOpen() && !canvas.app.view.classList.contains("dlo-picking"), token: token?.id, actor: token?.actorId };`);
    ctx.expect(placed && !placed.waiting.window && placed.waiting.actors === 1 && placed.waiting.tokens === 0 && placed.waiting.prompt && placed.waiting.cross, `« Create and place »: made, the window gone, the GM asked for a square (${JSON.stringify(placed)})`);
    ctx.expect(placed?.at.join() === "800,400" && placed.hidden && placed.spot.join() === "inv,17" && placed.disarm === 14 && placed.rearm.join() === "time,30" && placed.actors === 1 && !placed.bar && placed.over,
      "the square clicked: one hidden trap there, with the DCs and the rearming chosen");

    const zoned = await gm(`
      await open("DAS creator zoned"); await upTo("hits"); await press('[data-value="line"]'); await upTo("spot"); await press('[data-value="false"]'); await upTo("check"); await press('[data-action="createAndPlace"]'); await until(pickOpen);
      await click(1050, 650); const bar = !!(await until(zonesBar)), early = scene.tokens.some(t => t.name === "DAS creator zoned"); pressBar("turn"); await wait(300); pressBar("place");
      const token = await until(() => scene.tokens.find(t => t.name === "DAS creator zoned")); await wait(600); const r = fromUuidSync(token?.getFlag(L, "trap").effectRegion ?? "")?.toObject().shapes[0];
      const out = { bar, early, hidden: token?.hidden, token: token?.id, actor: token?.actorId, line: r && [(r.x - token.x) / 100, (r.y - token.y) / 100, r.width / 100, r.height / 100].join() };
      return out;`);
    ctx.expect(zoned?.bar && !zoned.early && zoned.hidden === false && zoned.line === "0,0,1,5", `with a zone: it is shown first and can be turned; a trap in plain sight is not hidden (${JSON.stringify(zoned)})`);

    const shown = await set.player(`const of = id => { const t = canvas.tokens.get(id); return [!!scene.tokens.get(id), !!t?.visible]; }; return { hidden: of(args.hiddenTrap), plain: of(args.plainTrap) };`, { hiddenTrap: placed?.token, plainTrap: zoned?.token });
    ctx.expect(shown?.hidden[1] === false && shown.plain[1] === true, `the player: nothing of the hidden trap, the one in plain sight is seen (${JSON.stringify(shown)})`);
    await gm(`await scene.tokens.get(args.token)?.delete({ isUndo: true }); await game.actors.get(args.actor)?.delete(); return true;`, { token: zoned?.token, actor: zoned?.actor });

    const own = await gm(`
      await open("DAS creator own"); await upTo("hits"); await press('[data-value="single"]'); await upTo("check"); await press('[data-action="createAndPlace"]'); await until(pickOpen);
      await click(1250, 250); const token = await until(() => scene.tokens.find(t => t.name === "DAS creator own")); await wait(600); const t = token?.getFlag(L, "trap"), out = { on: t?.effectOn, region: t?.effectRegion };
      await token?.delete({ isUndo: true }); await game.actors.getName("DAS creator own")?.delete(); return out;`);
    ctx.expect(own?.on === "cells" && !own.region, `« its own squares » hit: placed so, without a zone (${JSON.stringify(own)})`);

    const later = await gm(`
      const tokens = scene.tokens.size; await open("DAS creator later"); await upTo("check"); ui.notifications.clear(); await press('[data-action="createAndPlace"]'); await until(pickOpen);
      await click(-250, 850); const on = pickOpen() && told(text("TrapCreator.PickOutside")); await click(850, 850, 2); await wait(500); const a = game.actors.getName("DAS creator later"), out = { actor: !!a, tokens: scene.tokens.size - tokens, over: !pickOpen(), told: told("DAS creator later"), on }; await a?.delete();
      await scene.tokens.get(args.token)?.delete({ isUndo: true }); await game.actors.get(args.actor)?.delete(); return out;`, { token: placed?.token, actor: placed?.actor });
    ctx.expect(later?.actor && later.tokens === 0 && later.over && later.told && later.on, `a click outside the scene is said and waits for another; a right click instead: nothing is placed, the actor stays and the GM is told where (${JSON.stringify(later)})`);

    const given = await gm(`
      const tokens = scene.tokens.size, out = {}; await open("DAS creator escape"); await upTo("hits"); await press('[data-value="line"]'); await upTo("check"); ui.notifications.clear(); await press('[data-action="createAndPlace"]'); await until(pickOpen);
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true })); await wait(500); const a = game.actors.getName("DAS creator escape");
      return { escape: [!!a, scene.tokens.size - tokens, !pickOpen(), told("DAS creator escape")], tokens, actor: a?.id };`);
    const bar = await gm(`
      await open("DAS creator bar"); await upTo("hits"); await press('[data-value="line"]'); await upTo("check"); ui.notifications.clear(); await press('[data-action="createAndPlace"]'); await until(pickOpen);
      await click(1050, 650); const shown = !!(await until(zonesBar)); pressBar("cancel"); await until(() => !zonesBar(), 3000); await wait(500); const a = game.actors.getName("DAS creator bar");
      const out = [shown, !!a, scene.tokens.size - args.tokens, !zonesBar(), told("DAS creator bar")]; await a?.delete(); await game.actors.get(args.actor)?.delete(); return out;`, given);
    ctx.expect(given?.escape.join() === "true,0,true,true", `Escape while a square is asked for: the same (${JSON.stringify(given)})`);
    ctx.expect(bar?.join() === "true,true,0,true,true", `given up at the bar of its zones: the same (${JSON.stringify(bar)})`);

    const none = await gm(`
      await open("DAS creator nowhere"); await upTo("check"); const on = !el('[data-action="createAndPlace"]').disabled, level = canvas.level?.id;
      await canvas.draw(null); await until(() => el('[data-action="createAndPlace"]').disabled, 3000); const b = el('[data-action="createAndPlace"]'), off = b.disabled, why = b.parentElement.dataset.tooltip, create = !el('button[type="submit"]').disabled;
      await scene.view(level ? { level } : {}); await until(() => canvas.ready && !canvas.loading, 20000); const back = await until(() => !el('[data-action="createAndPlace"]').disabled, 4000);
      await TrapCreator.instance.close({ force: true }); return { on, off, why, create, back: !!back };`);
    ctx.expect(none?.on && none.off && none.why && none.create && none.back, `no scene displayed: « Create and place » is greyed and says why, « Create » is not; offered again with a scene (${JSON.stringify(none)})`);
  }
};
