/**
 * TRP-147, TRP-148, TRP-161: a trap token's one state, at the GM and on the real client of « claude player »:
 *  1. each state set from the status panel of the token: the panel, the icon, the token's look, the squares drawn, on both sides — a
 *     hidden or out-of-play trap has no icon at all on the player's client;
 *  2. the GM's eye and « spotted » are one, both ways; the eye opened on a trap out of play brings it back;
 *  3. the menu changes the icon; a trap that goes off is « gone off »; « Reset » hides it again;
 *  4. « No image for the players »: the squares to avoid, neither image nor icon;
 *  5. TRP-170, the GM's own marks: disarmed while hidden told from disarmed in view, « no image for the players »; none for a player;
 *  6. a creature's panel has none of the six, and the trap keeps the immunities of an object.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const STATES = `
  const look = await import(S + "runtime/trap-token-look.mjs");
  const highlight = await import(S + "runtime/highlight.mjs");
  const h = () => trapHandle(trap());
  const run = async key => { const e = entries().find(e => e.label === text(key)); if ( !e ) return false; await e.run(); return true; };
  /** The status panel of a token, opened as Foundry opens it. */
  const panel = async token => { await canvas.hud.token.bind(token.object); await until(() => canvas.hud.token.element?.querySelector(".status-effects"));
    return [...canvas.hud.token.element.querySelectorAll("[data-dlo-state]")]; };
  const lit = list => list.filter(e => e.classList.contains("active")).map(e => e.dataset.dloState).join();
  const tick = async id => { const list = await panel(trap()); list.find(e => e.dataset.dloState === id)?.click(); await wait(900);
    const now = lit(await panel(trap())); canvas.hud.token.close(); return now; };
  const seen = () => ({ ...look.trapLookState(trap().object), hidden: trap().hidden, found: settings().hidden?.found === true });
`;
const PLAYER_LOOK = `
  const look = await import(S + "runtime/trap-token-look.mjs");
  await wait(500);
  const t = trap()?.object, s = highlight.highlightState();
  return { token: !!t?.visible, ...(t ? look.trapLookState(t) : {}), lines: s.traps, outline: s.outline.map(o => o.size.join("x")) };
`;
const GREY = 0x8c8c8c, BROKEN = 0x5e5e5e;

export default {
  name: "loot — TRP-147/148/161: the states of a trap token, what each side sees",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, states");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(STATES + code, extra);
    s.trap = (await set.gm(`const { token } = await drop("Actor", args.darts, 1050, 850); return token?.id ?? null;`));
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    // 1. The six states, from the panel.
    const first = await gm(`await wait(500); const list = await panel(trap()); const out = { ids: list.map(e => e.dataset.dloState), names: list.map(e => e.dataset.tooltipText), lit: lit(list) };
      canvas.hud.token.close(); return { ...out, ...seen() };`);
    ctx.log(`first: ${JSON.stringify(first)}`);
    ctx.expect(first?.ids.join() === "hidden,spotted,sprung,disarmed,destroyed,out" && first.lit === "hidden" && first.icon === "hidden", `dropped: six states offered, « hidden » lit and drawn (${first?.names?.join(", ")})`);
    const want = {
      spotted: { icon: "spotted", lines: 1, token: true }, sprung: { icon: "sprung", token: true }, disarmed: { icon: "disarmed", lines: 0, token: true, tint: GREY },
      destroyed: { icon: "destroyed", lines: 0, token: true, tint: BROKEN }, out: { icon: null, lines: 0, token: false }, hidden: { icon: null, lines: 0, token: false }
    };
    // Out of play is apart from « found »: what the players knew of the trap is kept for its return.
    for ( const [id, w] of Object.entries(want) ) {
      const g = await gm(`const now = await tick(args.id); return { now, ...seen() };`, { id });
      const p = await player(PLAYER_LOOK);
      ctx.log(`${id}: GM ${JSON.stringify(g)} — player ${JSON.stringify(p)}`);
      ctx.expect(g?.now === id && g.icon === id && g.image && (!w.tint || (g.tint === w.tint)), `${id}: the GM sees the token, its look and its icon`);
      ctx.expect(p && (p.token === w.token) && (p.icon === w.icon) && ((w.lines === undefined) || (p.lines === w.lines)) && (!w.tint || (p.tint === w.tint)),
        `${id}: the player sees ${w.token ? "the token and its icon" : "nothing"}`);
      if ( !w.token ) ctx.expect(!p?.children, `${id}: no icon exists on the player's client`);
      if ( id === "spotted" ) ctx.expect(p?.outline.join() === "100x100", `spotted: the token's own squares are drawn as not to step on (${p?.outline})`);
      ctx.expect(g?.hidden === !w.token && ((id === "out") || (g.found === w.token)), `${id}: the token's « hidden » says the same`);
    }

    // 2. The eye.
    const eye = await gm(`const out = {};
      await trap().update({ hidden: false }); await wait(700); out.open = seen();
      await trap().update({ hidden: true }); await wait(700); out.shut = seen();
      await h().update({ "hidden.found": true }); await wait(700); out.found = seen();
      await h().update({ "hidden.found": false }); await wait(700); out.lost = seen();
      await tick("out"); await trap().update({ hidden: false }); await wait(1200); out.back = { ...seen(), masked: !!settings().masked };
      return out;`);
    ctx.log(`eye: ${JSON.stringify(eye)}`);
    ctx.expect(eye?.open.icon === "spotted" && eye.open.found && eye.shut.icon === "hidden" && !eye.shut.found, "the eye opened spots the trap, closed hides it");
    ctx.expect(eye?.found.hidden === false && eye.lost.hidden === true, "found or concealed, the token follows");
    ctx.expect(eye?.back.icon === "spotted" && !eye.back.masked && !eye.back.hidden, "the eye opened on a trap out of play: back in play and seen");

    // 3. The menu, and a trap that goes off.
    const menu = await gm(`const out = {};
      out.destroy = await run("TrapToken.Destroy"); await wait(700); out.destroyed = seen();
      const labels = entries().map(e => e.label); out.left = [text("TrapMenu.Fire"), text("TrapMenu.GmDisarm"), text("TrapToken.Destroy")].filter(l => labels.includes(l)).length;
      await run("TrapMenu.Reset"); await wait(700); out.reset = seen();
      await run("TrapToken.Show"); await wait(700); out.shown = seen();
      await run("TrapToken.Hide"); await wait(700); out.hid = seen();
      const walker = scene.tokens.get(args.walker);
      await walker.update({ x: 800, y: 800 }, { teleport: true }); await wait(500);
      await walker.update({ x: 1000, y: 800 }); await until(() => settings().armed === false, 8000); await wait(1500);
      out.sprung = seen(); await walker.update({ x: 100, y: 1300 }, { teleport: true });
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      return out;`);
    ctx.log(`menu: ${JSON.stringify(menu)}`);
    ctx.expect(menu?.destroy && menu.destroyed.icon === "destroyed" && menu.left === 0, "« Destroy the trap »: broken, no longer to set off nor to disarm");
    ctx.expect(menu?.reset.icon === "hidden" && menu.shown.icon === "spotted" && menu.hid.icon === "hidden", "« Reset », « Show », « Hide »: the icon follows");
    ctx.expect(menu?.sprung.icon === "sprung" && !menu.sprung.hidden, "stepped on: « gone off », and seen by all");

    // 4. No image for the players.
    await gm(`await h().update({ noImage: true }); await tick("spotted"); return true;`);
    const glyph = { gm: await gm(`return seen();`), player: await player(PLAYER_LOOK) };
    ctx.log(`glyph: ${JSON.stringify(glyph)}`);
    ctx.expect(glyph.gm?.image && glyph.gm.icon === "spotted", "« No image for the players »: the GM keeps the token and its icon");
    ctx.expect(glyph.player && !glyph.player.image && !glyph.player.icon && !glyph.player.children && glyph.player.lines === 1, "the player: the squares to avoid, neither image nor icon");
    await gm(`await tick("disarmed"); return true;`);
    const quiet = await player(PLAYER_LOOK);
    ctx.expect(quiet && !quiet.image && !quiet.icon && !quiet.lines, "disarmed, nothing of it is left on the player's scene");

    // 5. The GM's marks.
    const marks = await gm(`const out = { noImage: seen().marks }; await h().update({ noImage: false });
      await tick("spotted"); await tick("disarmed"); out.inView = seen().marks;
      await tick("hidden"); await tick("spotted"); await tick("hidden"); await run("TrapMenu.GmDisarm"); await wait(900); out.unseen = seen(); return out;`);
    const none = await player(PLAYER_LOOK);
    ctx.log(`marks: ${JSON.stringify(marks)} — player ${JSON.stringify(none)}`);
    ctx.expect(marks?.noImage.includes("noImage") && !marks.inView.length, "« no image » marked at the GM; disarmed in view: no mark");
    ctx.expect(marks?.unseen.icon === "disarmed" && marks.unseen.marks.join() === "hidden", "disarmed while hidden: the « hidden » mark beside it");
    ctx.expect(none && !none.token && !none.children, "the player has none of it");
    ctx.expect(glyph.player.marks.length === 0, "nor any mark on the glyph");

    // 6. A creature's panel; the trap's immunities.
    const other = await gm(`const list = await panel(scene.tokens.get(args.walker)); const all = canvas.hud.token.element.querySelectorAll(".status-effects .effect-control").length; canvas.hud.token.close();
      return { mine: list.length, all, config: Object.keys(CONFIG.statusEffects).filter(k => /trap/i.test(k)).length, ci: [...trap().actor.system.traits.ci.value], effects: trap().actor.effects.size };`);
    ctx.expect(other && other.mine === 0 && other.all > 0 && other.config === 0, "a creature's panel has none of them");
    ctx.expect(other?.ci.includes("poisoned") && other.effects === 0, "the trap keeps an object's immunities; no effect was put on it");
  }
};
