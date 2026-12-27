/**
 * TRP-146, TRP-156, TRP-160: the GM's menu of a trap token and its window, at the GM and on the real client of « claude player »:
 *  1. the menu: its entries, no region → nothing to group; « Trigger » opens a small choice, « Effect » too, and writes it;
 *  2. locked once dropped: neither dragged nor taken by the selection rectangle (a creature in it is); « Unlock », then it is dragged;
 *     locked or not, the module writes on it, and its zones follow it;
 *  3. the window: no source card, no image button; layouts for the trigger and for the effect area, a preview only once chosen,
 *     « Save » makes the regions, « its squares » / « whoever sets it off » remove them, a cancelled choice leaves nothing;
 *  4. the player: no entry of the GM's, nothing drawn.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const MENU = `
  const zones = await import(S + "runtime/trap-zones.mjs");
  const area = await import(S + "runtime/trap-area.mjs");
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const h = () => trapHandle(trap());
  const mine = () => scene.regions.filter(r => !r.getFlag(L, "trapToken"));
  const labels = () => entries().filter(e => e.group === "trap").map(e => e.label);
  const run = async key => { const e = entries().find(e => e.label.startsWith(text(key).split("{")[0])); if ( !e ) return false; await e.run(); return true; };
  const choice = () => [...foundry.applications.instances.values()].find(a => a.options.classes?.includes("dlo-trap-choice"));
  /** Opens a part's choice from the menu, reads it, answers it. */
  const choose = async (key, action) => {
    const e = entries().find(e => e.label.startsWith(text(key).split("{")[0]));
    const done = e?.run();
    const app = await until(() => choice()?.rendered && choice());
    const seen = { text: app?.element.querySelector("h3")?.textContent ?? "", buttons: [...(app?.element.querySelectorAll("button[data-action]") ?? [])].map(b => b.dataset.action).filter(a => !["toggleControls", "close"].includes(a)) };
    app?.element.querySelector(\`button[data-action="\${action}"]\`)?.click();
    await done; await wait(500);
    return seen;
  };
  const at = (x, y) => canvas.clientCoordinatesFromCanvas({ x, y });
  const drag = async (a, b) => {
    const view = canvas.app.view, from = at(a.x, a.y), to = at(b.x, b.y);
    const fire = (type, p, buttons) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
    fire("pointermove", from, 0); await wait(100);
    fire("pointerdown", from, 1); await wait(150);
    for ( let i = 1; i <= 8; i++ ) { fire("pointermove", { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }, 1); await wait(50); }
    fire("pointerup", to, 0); await wait(800);
  };
  const place = () => [trap()._source.x, trap()._source.y].join();
`;

export default {
  name: "loot — TRP-146/156/160: a trap token's menu, lock and window",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, menu");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(MENU + code, extra);
    s.trap = (await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`));
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    // 1. The menu.
    const menu = await gm(`
      const first = labels();
      const effect = await choose("TrapToken.MenuEffect", "cells");
      const after = { on: settings().effectOn, labels: labels(), regions: mine().length };
      const trigger = await choose("TrapToken.MenuTrigger", "cells");
      return { first, effect, after, trigger, want: { group: text("TrapMenu.Unlock"), own: text("TrapToken.Choice.cells"), opener: text("TrapToken.Choice.opener") } };`);
    ctx.log(`menu: ${JSON.stringify(menu)}`);
    ctx.expect(menu?.first.length === 10 && !menu.first.includes(menu.want.group), `ten entries, nothing to group (${menu?.first?.join(" | ")})`);
    ctx.expect(menu?.first.some(l => l.includes(menu.want.opener)) && menu.first.some(l => l.includes(menu.want.own)), "« Trigger » and « Effect » say what is chosen now");
    ctx.expect(menu?.effect.buttons.join() === "opener,cells,draw" && menu.trigger.buttons.join() === "cells,draw" && menu.effect.text, "each opens its small choice");
    ctx.expect(menu?.after.on === "cells" && menu.after.regions === 0 && !menu.after.labels.some(l => l.includes(menu.want.opener)), "« its own squares »: written, said by the menu, no region");

    // 2. The lock.
    const lock = await gm(`
      canvas.tokens.activate({ tool: "select" });
      const walker = scene.tokens.get(args.walker);
      await walker.update({ x: 600, y: 400 }, { teleport: true }); await wait(500);
      await canvas.animatePan({ x: 700, y: 500, scale: 0.6, duration: 0 }); await wait(300);
      const out = { locked: trap().locked, sort: trap().sort < walker.sort };
      canvas.tokens.releaseAll();
      await drag({ x: 320, y: 320 }, { x: 780, y: 580 });
      out.rectangle = canvas.tokens.controlled.map(t => t.id);
      canvas.tokens.releaseAll();
      trap().object.control({ releaseOthers: true }); out.click = trap().object.controlled;
      await drag({ x: 450, y: 450 }, { x: 450, y: 750 }); out.held = place();
      canvas.tokens.releaseAll();
      await h().update({ "hidden.found": true, "source.hidden.found": true }); await wait(400); out.written = settings().hidden?.found === true;
      await h().update({ "hidden.found": false, "source.hidden.found": false }); await wait(400);
      out.entry = await run("TrapToken.Unlock"); await wait(300); out.unlocked = !trap().locked;
      trap().object.control({ releaseOthers: true });
      await drag({ x: 450, y: 450 }, { x: 450, y: 750 }); await until(() => place() !== "400,400", 4000); await wait(1000); out.moved = place();
      canvas.tokens.releaseAll();
      await trap().update({ x: 400, y: 400 }); await wait(800);
      out.again = await run("TrapToken.Lock"); await wait(300); out.relocked = trap().locked;
      await walker.update({ x: 100, y: 1300 }, { teleport: true });
      return out;`);
    ctx.log(`lock: ${JSON.stringify(lock)}`);
    ctx.expect(lock?.locked && lock.sort, "dropped: locked, under the creatures");
    ctx.expect(lock?.rectangle.join() === s.walker, `the selection rectangle takes the creature, not the trap (${JSON.stringify(lock?.rectangle)})`);
    ctx.expect(lock?.click && lock.held === "400,400", "a drag does not move it");
    ctx.expect(lock?.written, "locked, the module still writes its state");
    ctx.expect(lock?.entry && lock.unlocked && lock.moved === "400,700", `« Unlock », then the drag moves it (${lock?.moved})`);
    ctx.expect(lock?.again && lock.relocked, "« Lock » again");

    // 3. The window.
    const win = await gm(`
      const out = {};
      const open = async () => { openTrapEditor(trap()); return until(() => { const a = [...TrapEditor.open.values()][0]; return a?.rendered && a.element.querySelector(".dlo-trap-area") && a; }); };
      const pick = async (app, part, id) => { app.element.querySelector(\`[data-action="areaLayout"][data-part="\${part}"][data-layout="\${id}"]\`)?.click(); await wait(400); };
      const active = app => ["trigger", "effect"].map(p => app.element.querySelector(\`[data-part="\${p}"].active\`)?.dataset.layout ?? null).join();
      const save = async app => { app.element.querySelector('footer button[type="submit"], button[type="submit"]')?.click(); await until(() => !app.rendered, 6000); await wait(800); };
      let app = await open();
      out.source = !!app.element.querySelector('[data-card="origin"]');
      out.image = !!app.element.querySelector('[data-action="editImage"]');
      out.convert = !!app.element.querySelector('[data-action="convertToken"]');
      out.now = active(app); out.preview0 = area.areaPreviewState();
      await pick(app, "trigger", "area3"); await pick(app, "effect", "line");
      out.preview = area.areaPreviewState(); out.none = mine().length;
      await app.close(); await wait(500); out.cancelled = { regions: mine().length, preview: area.areaPreviewState() };
      app = await open();
      await pick(app, "trigger", "area3"); await pick(app, "effect", "line"); await save(app);
      const box = p => { const b = zones.partRegion(h(), p)?.object?.bounds; return b ? [b.x, b.y, b.width, b.height].join() : null; };
      out.saved = { trigger: box("trigger"), effect: box("effect"), regions: mine().length, groups: labels().includes(text("TrapMenu.Unlock")), preview: area.areaPreviewState() };
      await trap().update({ x: 500, y: 500 }); await wait(1200); out.followed = [box("trigger"), box("effect")];
      app = await open(); out.reopened = active(app);
      await pick(app, "trigger", "area5"); await save(app); out.reshaped = { trigger: box("trigger"), regions: mine().length };
      app = await open(); await pick(app, "trigger", "single"); await pick(app, "effect", "opener"); await save(app);
      out.back = { regions: mine().length, raw: [settings().triggerRegion, settings().effectRegion, settings().effectOn] };
      return out;`);
    ctx.log(`window: ${JSON.stringify(win)}`);
    ctx.expect(win && !win.source && !win.image && !win.convert, "no source card, no image button, no conversion");
    ctx.expect(win?.now === "single,single" && win.preview0 === null, `what the trap has now is marked, nothing drawn (${win?.now})`);
    ctx.expect(win?.preview?.cells === 5 && win.preview.trigger === 9 && win.none === 0, `layouts chosen for both parts: previewed, nothing written (${JSON.stringify(win?.preview)})`);
    ctx.expect(win?.cancelled.regions === 0 && !win.cancelled.preview, "closed without « Save »: nothing left");
    ctx.expect(win?.saved.trigger === "300,300,300,300" && win.saved.effect === "400,400,500,100" && win.saved.regions === 2 && !win.saved.preview, `« Save »: two regions (${JSON.stringify(win?.saved)})`);
    ctx.expect(win?.saved.groups, "the menu now offers to ungroup");
    ctx.expect(win?.followed.join(" ") === "400,400,300,300 500,500,500,100", "grouped: they follow the token");
    ctx.expect(win?.reopened === "area3,line", `reopened: the layouts are read back (${win?.reopened})`);
    ctx.expect(win?.reshaped.trigger === "300,300,500,500" && win.reshaped.regions === 2, "another layout reshapes the same region");
    ctx.expect(win?.back.regions === 0 && !win.back.raw[0] && !win.back.raw[1] && win.back.raw[2] === "opener", `back to no region (${JSON.stringify(win?.back)})`);

    // 4. The player.
    const seen = await player(`
      const list = game.modules.get("dnd5e-combat").api.ui.tokenMenu(trap()?.object ?? trap()) ?? [];
      return { token: !!trap()?.object?.visible, trap: list.filter(e => e.group === "trap").map(e => e.label), lines: highlight.highlightState().traps };`);
    ctx.expect(seen && !seen.token && !seen.trap.length && !seen.lines, `the player: nothing drawn, no entry (${JSON.stringify(seen)})`);
  }
};
