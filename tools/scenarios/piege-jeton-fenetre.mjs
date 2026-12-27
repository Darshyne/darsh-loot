/**
 * TRP-170: a trap token's settings window, in both views:
 *  1. « Hidden from the players » is one switch, written at once, in step with the token's eye; « Already found » is not there;
 *  2. the six states, written at once: the token follows, « Save » does not write the old state back;
 *  3. a trap whose sheet gives no DC to disarm it shows none, never « 1 »; a DC typed is written, emptied again it is none;
 *  4. no « Ungroup » without a drawn zone; the word « source » nowhere; « Goes off » and « Hits » are the two blocks;
 *  5. a chest's trap keeps its two boxes.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const h = () => trapHandle(trap());
  const app = () => [...TrapEditor.open.values()][0];
  const el = selector => app().element.querySelector(selector);
  const open = async doc => { openTrapEditor(doc ?? trap()); return until(() => app()?.rendered && el('[data-draft="disarmDc"]')); };
  const close = async () => { await app()?.close({ force: true }); for ( const d of foundry.applications.instances.values() ) if ( d.id?.startsWith("dialog-") && d.window?.title === app()?.title ) await d.close(); await wait(300); };
  const dc = () => [...app().element.querySelectorAll('[data-draft="disarmDc"]')].map(i => i.value).join("|");
  const type = async (selector, value) => { const i = el(selector); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); };
  const lit = () => el('[data-action="tokenState"].active')?.dataset.state ?? null;
  const save = async () => { el('[data-action="save"], button[type="submit"]').click(); await wait(1200); };
`;

export default {
  name: "loot — TRP-170: a trap token's settings window, one switch, six states, no « 1 » nor « source »",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, window");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(WINDOW + code, extra), show = v => JSON.stringify(v);
    s.trap = await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    ctx.restore(() => gm(`await close(); return true;`));

    const first = await gm(`await h().update({ disarmDc: 1 }); await open(); const text2 = app().element.innerText + [...app().element.querySelectorAll(".tab")].map(t => t.textContent).join(" ");
      return { concealed: el('[data-apply="concealed"]')?.checked, found: !!el('[data-draft="hidden.found"]'), enabled: !!el('[data-draft="hidden.enabled"]'),
        states: [...app().element.querySelectorAll('[data-action="tokenState"]')].map(b => b.dataset.state).join(), lit: lit(), dc: dc(), group: !!el('[data-action="lock"], [data-action="toggleLock"]'),
        source: /\\bsource\\b/i.test(text2) ? text2.match(/.{0,40}\\bsource\\b.{0,40}/i)[0] : null, boxes: !!el('[data-draft="armed"]') || !!el('[data-draft="disarmed"]'),
        titles: [text("TrapToken.When.Legend"), text("TrapToken.Hits.Legend")] };`);
    ctx.log(`first: ${show(first)}`);
    ctx.expect(first?.concealed === true && !first.found && !first.enabled, "one switch, ticked: hidden");
    ctx.expect(first?.states === "hidden,spotted,sprung,disarmed,destroyed,out" && first.lit === "hidden" && !first.boxes, `the six states, one lit (${first?.states}, ${first?.lit})`);
    ctx.expect(first?.dc === "|", `no DC to disarm: shown empty (« ${first?.dc} »)`);
    ctx.expect(first && !first.source && !first.group, `neither « source » nor « Ungroup » (${first?.source})`);

    const sight = await gm(`el('[data-apply="concealed"]').click(); await wait(1200);
      return { hidden: trap().hidden, checked: el('[data-apply="concealed"]').checked, lit: lit() };`);
    const seen = await player(`await wait(400); return !!trap()?.object?.visible;`);
    ctx.expect(sight && !sight.hidden && !sight.checked && sight.lit === "spotted" && seen, `unticked: spotted at once, on both sides (${show(sight)}, ${seen})`);

    const states = await gm(`const out = {};
      for ( const id of ["sprung", "disarmed", "destroyed", "out", "spotted", "hidden"] ) {
        el('[data-action="tokenState"][data-state="' + id + '"]').click(); await wait(1100);
        const { tokenState, tokenTrap } = await import(S + "runtime/trap-token-state.mjs");
        out[id] = [lit(), tokenState(tokenTrap(trap())).id];
      }
      return out;`);
    ctx.log(`states: ${show(states)}`);
    ctx.expect(states && Object.entries(states).every(([id, r]) => r.every(x => x === id)), "each state clicked: the window and the token say it");

    const saved = await gm(`el('[data-action="tokenState"][data-state="disarmed"]').click(); await wait(1000);
      await type('[data-draft="disarmDc"]', "14"); const typed = dc(); await save(); await close();
      const { tokenState, tokenTrap } = await import(S + "runtime/trap-token-state.mjs");
      const out = { typed, dc: settings().disarmDc, state: tokenState(tokenTrap(trap())).id };
      await open(); await type('[data-draft="disarmDc"]', ""); await save(); await close(); out.emptied = settings().disarmDc; return out;`);
    ctx.log(`saved: ${show(saved)}`);
    ctx.expect(saved?.dc === 14 && saved.state === "disarmed", "a DC typed is saved; the state set before is kept");
    ctx.expect(saved?.emptied === null, "emptied: no DC stored (TRP-176)");

    const chest = await gm(`
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Test chest", shapes: [{ type: "rectangle", x: 900, y: 400, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Test chest", system: { label: "Test chest", trap: { enabled: true, hidden: { enabled: true } } } }] }]);
      await wait(800); await open(region.behaviors.contents[0]);
      const out = { found: !!el('[data-draft="hidden.found"]'), states: !!el('[data-action="tokenState"]'), switch: !!el('[data-apply="concealed"]') };
      await close(); await region.delete(); return out;`);
    ctx.expect(chest?.found && !chest.states && !chest.switch, `a chest's trap keeps its boxes (${show(chest)})`);
  }
};
