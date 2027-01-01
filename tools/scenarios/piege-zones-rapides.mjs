/**
 * TRP-228 to TRP-233: a trap's quick zones, from its right-click menu, with the GM's real mouse; then on the client of « claude player ».
 *  1. the bar: three choices, Confirm, Cancel; one click per square, a second one takes it away; Ctrl+Z takes back the last click alone;
 *     a right click closes nothing and opens no menu; nothing is written before « Confirm »; Escape leaves the trap as it was;
 *  2. « Confirm »: two regions, one where trigger and effect are the same squares; what it hits now is said;
 *  3. one Ctrl+Z on the tokens gives the former zones back;
 *  4. the player sees none of it; their character sets the trap off on an added square, the added effect squares are hit, others are not.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";
import { QUICK } from "../lib/quick-zones-page.mjs";

export default {
  name: "loot — TRP-228/233: a trap's quick zones, square by square",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "quick zones");
    if ( !set ) return;
    const { s, player } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(QUICK + code, extra);
    s.trap = await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    // 1. The bar and the clicks.
    const clicks = await gm(`
      await view();
      const start = now(), opened = await openByMenu(), out = { start, opened };
      if ( !opened ) return out;
      out.buttons = [...bar().querySelectorAll("button")].map(b => b.dataset.zones).join(" ");
      out.pressed = bar().querySelector('[aria-pressed="true"]')?.dataset.zones; out.sentence = bar().querySelector("span").textContent;
      out.first = quickZonesState();
      await click(550, 450); await click(650, 450); out.added = quickZonesState();
      await click(650, 450); out.taken = quickZonesState().trigger;
      await key("z", { ctrlKey: true }); out.back = quickZonesState().trigger; out.token = !!trap();
      await press("effect"); await click(550, 450); await click(850, 450); out.both = quickZonesState();
      await click(550, 750, 2); out.right = { bar: !!bar(), menu: !!menu() };
      out.controlled = canvas.tokens.controlled.length; out.written = now();
      await key("Escape"); out.closed = { bar: !!bar(), state: quickZonesState(), ...now() };
      return out;`);
    ctx.log(`clicks: ${show(clicks)}`);
    if ( !ctx.expect(clicks?.opened, "the menu's entry opens the bar") ) return;
    ctx.expect(clicks.buttons === "trigger effect both place cancel" && clicks.pressed === "trigger", `three choices, Confirm, Cancel (${clicks.buttons})`);
    ctx.expect(clicks.first.trigger.join() === "4,4" && !clicks.first.effect.length, "it opens on what the trap has: its own square");
    ctx.expect(clicks.added.trigger.length === 3 && clicks.taken.length === 2, "one click adds a square, a second takes it away");
    ctx.expect(clicks.back.length === 3 && clicks.token, "Ctrl+Z takes back the last click, and nothing else");
    ctx.expect(clicks.both.effect.join(" ") === "4,5 4,8" && clicks.both.drawn.some(d => d.halo !== null), "a square with both parts wears both colours");
    ctx.expect(clicks.right.bar && !clicks.right.menu && !clicks.controlled, "a right click closes nothing, opens no menu; nothing is taken in hand");
    ctx.expect(show(clicks.written) === show(clicks.start) && !clicks.closed.bar && !clicks.closed.state && clicks.closed.regions === 0, "nothing written before « Confirm »; Escape gives up");

    // 2. « Confirm », and 3. one Ctrl+Z.
    const saved = await gm(`
      await view();
      const out = {};
      await openByMenu(); await click(550, 450); await press("effect"); await click(850, 450); await click(850, 550); out.two = await confirmed();
      out.zone = text("TrapToken.Hits.zone");
      await canvas.tokens.undoHistory(); await wait(900); out.undone = now();
      await openByMenu(); await press("both"); await click(450, 450); await click(550, 450); out.one = await confirmed();
      out.same = settings().triggerRegion && (settings().triggerRegion === settings().effectRegion);
      await canvas.tokens.undoHistory(); await wait(900); out.again = now(); out.token = !!trap();
      return out;`);
    ctx.log(`saved: ${show(saved)}`);
    ctx.expect(saved?.two.trigger === "400,400,200,100" && saved.two.effect === "800,400,100,200" && saved.two.regions === 2, `two regions, where the squares were clicked (${show(saved?.two)})`);
    ctx.expect(saved?.two.told.length === 1 && saved.two.told[0].includes("DAS test darts") && saved.two.told[0].includes(saved.zone), "the GM is told once, with what it hits now");
    ctx.expect(saved?.undone.regions === 0 && saved.undone.on === "opener", `one Ctrl+Z: as before (${show(saved?.undone)})`);
    ctx.expect(saved?.same && saved.one.regions === 1 && saved.one.trigger === "400,400,200,100", "the same squares for both: a single region");
    ctx.expect(saved?.again.regions === 0 && saved.token, "one Ctrl+Z again");

    // 4. The player.
    await gm(`await view(); await openByMenu(); await press("trigger"); await click(1050, 950); await press("effect"); await click(1050, 950); await click(1050, 1050);
      globalThis.dasFired = []; globalThis.dasHook = Hooks.on("darsh-loot.trapFired", d => dasFired.push({ by: d.triggerer?.id, targets: d.targets.map(t => t.id) })); return true;`);
    ctx.restore(() => gm(`Hooks.off("darsh-loot.trapFired", globalThis.dasHook); delete globalThis.dasHook; delete globalThis.dasFired; return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const SEEN = `return { bar: !!document.querySelector(".dlo-quick-bar"), token: !!trap()?.object?.visible, lines: highlight.highlightState().traps, avoid: highlight.highlightState().avoid.length,
      regions: canvas.regions.placeables.filter(r => r.visible).length, entries: (game.modules.get("dnd5e-combat").api.ui.tokenMenu(trap()?.object ?? trap()) ?? []).filter(e => e.group === "trap").length };`;
    const during = await player(SEEN);
    const placed = await gm(`const walker = scene.tokens.get(args.walker); await walker.update({ x: 1000, y: 1000 }, { teleport: true }); await wait(300); return confirmed();`);
    const after = await player(SEEN);
    ctx.log(`player: ${show({ during, placed, after })}`);
    for ( const [when, seen] of [["while the GM places the squares", during], ["once confirmed", after]] )
      ctx.expect(seen && !seen.bar && !seen.token && !seen.lines && !seen.avoid && !seen.regions && !seen.entries, `the player, ${when}: nothing (${show(seen)})`);
    await player(`const t = scene.tokens.get(args.hero);
      t.move([{ x: 1000, y: 900, elevation: 0, level: t._source.level, action: "walk", snapped: true, explicit: true, checkpoint: true }], { method: "dragging" }); await wait(2500); return true;`);
    const fired = await gm(`await until(() => dasFired.length, 7000); await wait(300); return dasFired;`);
    ctx.log(`fired: ${show(fired)}`);
    ctx.expect(fired?.length === 1 && fired[0].by === s.hero, "the player's character sets it off on an added square, once");
    ctx.expect(fired?.[0]?.targets.includes(s.hero) && fired[0].targets.includes(s.walker), "the added effect squares are hit");
  }
};
