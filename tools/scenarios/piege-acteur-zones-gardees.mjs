/**
 * TRP-206 (2): « Save these zones to the actor », with real clicks in the trap window, at the GM:
 *  1. a trap without zones, its actor without any: the button is greyed, the reason is written under it;
 *  2. a template chosen and not saved: the button is greyed; saved, then clicked: the actor carries it, and says so; nothing left to save;
 *  3. the next drop has the same zones around it; the first trap has not changed;
 *  4. that second trap's zone edited by hand: neither its actor nor the first trap follows, until the button is clicked again;
 *  5. a trap back without zones: the button removes the actor's, the traps placed keep theirs.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const app = () => TrapEditor.open.get(trap().uuid);
  const el = selector => app()?.element?.querySelector(selector);
  const open = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el('[data-draft="disarmDc"]'), 4000); await wait(300); };
  const block = () => { const box = el(".dlo-trap-kept"), b = box?.querySelector("button"); return box ? { off: b.disabled, tip: b.parentElement.dataset.tooltip, text: box.textContent.replace(/\\s+/g, " ").trim() } : null; };
  const click = async (selector, ms=400) => { el(selector).click(); await wait(ms); };
  const shut = async () => { await app()?.close(); await wait(200); };
  const save = async () => { el('button[type="submit"]').click(); await until(() => !app()?.rendered, 5000); await wait(300); };
  const keep = async () => { const was = JSON.stringify(carried()); el('[data-action="keepZones"]').click(); await until(() => JSON.stringify(carried()) !== was, 3000); await wait(300); };
  const carried = () => fromUuidSync(args.darts).prototypeToken.flags[L].trap.zones ?? null;
  const box = t => { const b = fromUuidSync(t?.getFlag(L, "trap")?.effectRegion ?? "", { strict: false })?.object?.bounds; return b ? [b.x - t.x, b.y - t.y, b.width, b.height].map(Math.round).join() : null; };
`;

export default {
  name: "loot — TRP-206: a placed trap's zones saved to its actor",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, zones saved");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(WINDOW + code, extra), show = v => JSON.stringify(v);
    s.trap = await set.gm(`return (await drop("Actor", args.darts, 450, 450)).token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    s.first = s.trap;

    // 1 and 2. In its window.
    const chosen = await gm(`
      await open(); const none = block();
      await click('[data-action="areaLayout"][data-part="effect"][data-layout="line"]');
      const early = block(); await save(); return { none, early };`);
    ctx.log(`chosen: ${show(chosen)}`);
    ctx.expect(chosen?.none?.off && chosen.none.tip && chosen.none.text.includes(chosen.none.tip), "no zone anywhere: greyed, the reason written");
    const kept = await gm(`
      await open(); const ready = block(); await keep();
      const after = block(), raw = app().element.textContent.match(/DLO\\.[\\w.]+/g); await shut();
      return { ready, after, raw, carried: carried(), trap: box(trap()) };`);
    ctx.log(`kept: ${show(kept)}`);
    ctx.expect(chosen?.early?.off && chosen.early.tip !== chosen.none?.tip, "not saved yet: greyed, for that reason");
    ctx.expect(kept?.ready && !kept.ready.off && kept.carried?.pieces?.length === 1 && kept.carried.pieces[0].layout?.id === "line", `clicked: the actor carries the template (${show(kept?.carried)})`);
    ctx.expect(kept?.after?.off && kept.after.tip && kept.after.text !== kept.ready.text && !kept.raw, "the block says what the actor carries, nothing left to save, nothing untranslated");

    // 3. The next one.
    const next = await gm(`const { token } = await drop("Actor", args.darts, 450, 1050); await wait(300); return { id: token?.id, second: box(token), first: box(trap()) };`);
    ctx.log(`next: ${show(next)}`);
    if ( !ctx.expect(next?.id && next.second === kept?.trap && next.first === kept.trap, `the next trap has the same zone around it (${show(next)})`) ) return;

    // 4. Edited by hand.
    s.trap = next.id;
    const edited = await gm(`
      const first = scene.tokens.get(args.first), region = fromUuidSync(settings().effectRegion), was = JSON.stringify(carried());
      await region.update({ shapes: [{ type: "rectangle", x: trap().x + 100, y: trap().y, width: 200, height: 200 }] }); await wait(400);
      const still = JSON.stringify(carried()) === was; await open(); const ready = block(); await keep(); await shut();
      return { still, ready, carried: carried(), first: box(first), second: box(trap()) };`);
    ctx.log(`edited: ${show(edited)}`);
    ctx.expect(edited?.still && !edited.ready?.off && edited.first === kept?.trap, "edited by hand: its actor did not follow by itself, the first trap neither");
    ctx.expect(edited?.carried?.pieces?.[0]?.shapes?.[0]?.x === 1 && edited.carried.pieces[0].shapes[0].width === 2, "clicked: its shape, in squares from the token");

    // 5. Removed.
    const gone = await gm(`
      await open(); await click('[data-action="areaLayout"][data-part="effect"][data-layout="opener"]'); await save();
      await open(); const ready = block(); await keep(); const after = block(); await shut();
      return { ready, after, carried: carried(), first: box(scene.tokens.get(args.first)) };`);
    ctx.log(`gone: ${show(gone)}`);
    ctx.expect(gone?.ready && !gone.ready.off && gone.carried === null && gone.after?.off && gone.after.tip === chosen?.none?.tip, "a trap without zones: the actor's removed, greyed again");
    ctx.expect(gone?.first === kept?.trap, "the first trap keeps its zone");
  }
};
