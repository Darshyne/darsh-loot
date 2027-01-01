/**
 * TRP-188 to TRP-191: the trap window after the owner's trial, on a trap token, with real clicks and drags in the GM's client:
 *  1. the tabs' names; the ambience image in the advanced options, the state last of the basic settings; no second list of what it launches;
 *  2. « in the drawn zone » clicked: only an answer — same tab, nothing opened nor drawn; « Save » refused while there is no zone;
 *  3. « Draw the region » draws the zone, the window comes back on the same tab; another answer then this one again: that zone again;
 *  4. saved; « Edit the region » (TRP-193) edits that zone alone, « Cancel » puts it back; « Hits »: the same answer with a template, saved at once;
 *  5. a state clicked at the bottom of the basic settings leaves the window where it was.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const h = () => trapHandle(trap());
  const app = () => TrapEditor.open.get(trap().uuid);
  const el = selector => app()?.element?.querySelector(selector);
  const open = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el('[data-draft="disarmDc"]')); await wait(400); };
  const mine = () => scene.regions.filter(r => !r.getFlag(L, "trapToken"));
  const click = async (selector, ms=500) => { el(selector).click(); await wait(ms); };
  const answer = (part, id) => click('.dlo-trap-answers [data-action="areaLayout"][data-part="' + part + '"][data-layout="' + id + '"]');
  const hand = part => el('[data-action="zoneByHand"][data-part="' + part + '"]');
  const look = part => ({ tab: app()?.tabGroups.view, lit: [...app().element.querySelectorAll('.dlo-trap-answers [data-part="' + part + '"].active')].map(b => b.dataset.layout).join(),
    button: hand(part)?.disabled ? null : (hand(part)?.textContent.trim() ?? "absent"), none: hand(part)?.closest(".dlo-trap-legend").querySelector(".hint")?.textContent.trim() ?? null,
    bar: !!document.querySelector(".dlo-scene-edit-bar"), layer: canvas.activeLayer === canvas.tokens, regions: mine().length, folded: !!app()?.minimized });
  const save = async () => { el('button[type="submit"]').click(); await wait(1500); return !app()?.rendered; };
  const shape = r => { const b = r?.object?.bounds ?? r?.bounds; return b ? [b.x, b.y, b.width, b.height].map(Math.round).join() : null; };
  const drag = async (a, b) => {
    const view = canvas.app.view, at = p => canvas.clientCoordinatesFromCanvas(p), from = at(a), to = at(b);
    const fire = (type, p, buttons) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
    fire("pointermove", from, 0); await wait(100);
    fire("pointerdown", from, 1); await wait(150);
    for ( let i = 1; i <= 8; i++ ) { fire("pointermove", { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }, 1); await wait(50); }
    fire("pointerup", to, 0); await wait(100);
  };
`;

export default {
  name: "loot — TRP-188 to 191, 193: the trap window's tabs, and « in the drawn zone » without leaving the basic settings",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap window, drawn zone");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(WINDOW + code, extra), show = v => JSON.stringify(v);
    s.trap = await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    await gm(`await until(() => app()?.rendered, 3000); await app()?.close(); await wait(300); return true;`);

    // 1. Where things are.
    const first = await gm(`await open();
      const tab = x => el(x)?.closest("section[data-tab]")?.dataset.tab ?? null, basic = [...el('section[data-tab="simple"]').children];
      return { tabs: [...app().element.querySelectorAll('nav [data-tab]')].map(a => a.textContent.trim()), names: [text("TrapEditor.View.simple"), text("TrapEditor.View.advanced")],
        handout: tab('[data-draft="handout.src"]'), state: tab('[data-action="reset"]'), last: basic.at(-1).classList.contains("dlo-part-state"),
        twice: !!el('section[data-tab="advanced"] [data-draft="activity"], .dlo-trap-strike'), shapes: el(".dlo-trap-shapes")?.textContent.trim(),
        raw: app().element.textContent.match(/DLO\\.[\\w.]+/g), before: [look("trigger"), look("effect")] };`);
    ctx.log(`first: ${show(first)}`);
    ctx.expect(first?.tabs.join() === first?.names.join() && first.shapes === "Templates" && !first.raw, "the two tabs and the templates bear their names, nothing untranslated");
    ctx.expect(first?.handout === "advanced" && first.state === "simple" && first.last && !first.twice, "the image in the advanced options; the state last of the basic settings; no second list");
    ctx.expect(first?.before.every(b => b.button === null && b.lit), "« Edit the region » greyed while another answer is chosen");

    // 2. An answer, nothing else.
    const chosen = await gm(`await answer("trigger", "custom"); const a = look("trigger"); const warned = []; const warn = ui.notifications.warn;
      ui.notifications.warn = (m, o) => { warned.push(m); return warn.call(ui.notifications, m, o); };
      let gone; try { gone = await save(); } finally { delete ui.notifications.warn; } return { a, gone, warned, b: gone ? null : look("trigger") };`);
    ctx.log(`chosen: ${show(chosen)}`);
    ctx.expect(chosen?.a.tab === "simple" && chosen.a.lit === "custom" && !chosen.a.bar && chosen.a.layer && !chosen.a.regions && !chosen.a.folded && chosen.a.button && chosen.a.none,
      "clicked: chosen, same tab, nothing opened on the scene; its button and « no zone yet »");
    ctx.expect(chosen && !chosen.gone && chosen.warned.length === 1 && chosen.b.tab === "simple", "« Save » with no zone: refused, one message, the window stays");

    // 3. Drawn from its button.
    const drawn = await gm(`await canvas.animatePan({ x: 700, y: 600, scale: 0.6, duration: 0 }); await wait(300);
      hand("trigger").click(); await until(() => document.querySelector(".dlo-scene-edit-bar")); await wait(600);
      await drag({ x: 700, y: 400 }, { x: 900, y: 500 }); await until(() => mine().length && !app().minimized && hand("trigger")); await wait(1000);
      const now = look("trigger"), region = mine()[0]?.uuid;
      await answer("trigger", "single"); const away = look("trigger"); await answer("trigger", "custom");
      return { now, away, again: look("trigger"), box: shape(mine()[0]), same: app().draft.triggerRegion === region };`);
    ctx.log(`drawn: ${show(drawn)}`);
    ctx.expect(drawn?.box === "700,400,200,100" && drawn.now.tab === "simple" && drawn.now.lit === "custom" && drawn.now.layer && !drawn.now.none && drawn.now.button !== chosen?.a.button,
      "its button: the zone drawn, back on the same tab, the button now edits it");
    ctx.expect(drawn?.away.button === null && drawn.away.lit === "single" && drawn.again.lit === "custom" && drawn.same && drawn.again.regions === 1, "another answer, then this one: the same zone");

    // 4. Edited, cancelled; a template.
    const edited = await gm(`const saved = await save(); const kept = settings().triggerRegion === mine()[0]?.uuid;
      await open(); const opened = [look("trigger"), app().unsaved];
      hand("trigger").click(); await until(() => document.querySelector(".dlo-scene-edit-done")); await wait(500);
      const mid = { folded: app().minimized, only: canvas.regions.controlled.map(r => r.document.uuid).join() === mine()[0].uuid, buttons: document.querySelectorAll(".dlo-scene-edit-bar button").length };
      await mine()[0].update({ shapes: [{ type: "rectangle", x: 800, y: 700, width: 300, height: 100 }] }); await wait(500);
      document.querySelector(".dlo-scene-edit-done").click(); await until(() => !app().minimized); await wait(700);
      const after = [look("trigger"), shape(mine()[0])]; await click('[data-action="cancel"]', 1200);
      return { saved, kept, opened, mid, after, back: shape(mine()[0]), closed: !app() };`);
    ctx.log(`edited: ${show(edited)}`);
    ctx.expect(edited?.saved && edited.kept && edited.opened[0].lit === "custom" && edited.opened[1] === false, "saved; opened again: the drawn zone is the answer, nothing to save");
    ctx.expect(edited?.mid.folded && edited.mid.only && edited.mid.buttons === 2 && edited.after[0].tab === "simple" && edited.after[1] === "800,700,300,100", "its button edits that zone alone, then the same tab");
    ctx.expect(edited?.closed && edited.back === "700,400,200,100", "« Cancel »: the zone is where it was");

    const template = await gm(`await open(); await answer("effect", "custom"); const none = look("effect");
      await click('.dlo-trap-sizes [data-part="effect"][data-layout="area3"]'); const picked = look("effect"); await answer("effect", "custom"); const kept = app().area?.id;
      const saved = await save(); return { none, picked, kept, saved, regions: mine().length, region: !!settings().effectRegion };`);
    ctx.log(`template: ${show(template)}`);
    ctx.expect(template?.none.none && template.picked.lit === "custom" && !template.picked.none && template.kept === "area3" && template.saved && template.regions === 2 && template.region,
      "« Hits »: a template is the zone; the answer clicked again keeps it; saved");

    // 5. The state, at the bottom.
    const state = await gm(`await open(); const scroller = () => { for ( let n = el('[data-action="reset"]'); n && (n !== document.body); n = n.parentElement ) if ( (n.scrollHeight > (n.clientHeight + 5)) && ["auto", "scroll"].includes(getComputedStyle(n).overflowY) ) return n; return null; };
      const box = scroller(); if ( box ) box.scrollTop = box.scrollHeight; await wait(200); const top = box?.scrollTop ?? -1;
      await click('[data-action="tokenState"][data-state="spotted"]', 1500); const now = scroller()?.scrollTop ?? -1;
      const lit = el('[data-action="tokenState"].active')?.dataset.state; await app().close(); return { top, now, lit, scroller: box?.className ?? null };`);
    ctx.log(`state: ${show(state)}`);
    ctx.expect(state?.lit === "spotted" && state.top > 0 && Math.abs(state.now - state.top) < 5, "a state clicked at the bottom: written, the window has not moved");
  }
};
