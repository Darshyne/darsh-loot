/**
 * TRP-206 (3): « Take the actor's zones », with real clicks in the trap window and in the bar, at the GM:
 *  1. an actor without zones: greyed, the reason written;
 *  2. given up with Escape: the trap keeps its zone, its window is still there;
 *  3. turned and confirmed: its former zone is gone, the actor's are laid and linked; « Save » then does not bring the former one back;
 *  4. a zone another trap uses too: that one stays, same shape, and the other trap keeps it (TRP-83);
 *  5. the actor and the other trap have not changed; what the trap already has is not offered;
 *  6. Ctrl+Z after a take, its window open: the trap keeps its token, its former zones are back, a part the actor has none for included; the
 *     window follows, its « Save » does not lose them;
 *  7. a trap out of play: its new zones are hidden, and shown again with the trap.
 */
import { trapTokenScene, PREVIEW } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const app = () => TrapEditor.open.get(trap().uuid);
  const el = selector => app()?.element?.querySelector(selector);
  const open = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el('[data-draft="disarmDc"]'), 4000); await wait(300); };
  const take = () => el('[data-action="takeZones"]');
  const offer = () => ({ off: take()?.disabled, tip: take()?.parentElement.dataset.tooltip, text: el(".dlo-trap-kept")?.textContent.replace(/\\s+/g, " ") });
  const shut = async () => { await app()?.close(); await wait(200); };
  const save = async () => { el('button[type="submit"]').click(); await until(() => !app()?.rendered, 5000); await wait(300); };
  const box = uuid => { const b = fromUuidSync(uuid ?? "", { strict: false })?.object?.bounds; return b ? [b.x - trap().x, b.y - trap().y, b.width, b.height].map(v => Math.round(v) / 100).join() : null; };
  const zone = async (x, y, token) => (await scene.createEmbeddedDocuments("Region", [{ name: "DAS test zone", levels: [args.level], shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }], flags: { [L]: { trapZone: token } } }]))[0];
`;

export default {
  name: "loot — TRP-206: a placed trap takes its actor's zones",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap actor, zones taken");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(PREVIEW + WINDOW + code, extra), show = v => JSON.stringify(v);
    Object.assign(s, await set.gm(`const a = await drop("Actor", args.darts, 450, 450), b = await drop("Actor", args.darts, 1450, 1250); return { trap: a.token?.id, other: b.token?.id };`));
    if ( !ctx.expect(s.trap && s.other, "two traps of the same actor, without zones") ) return;

    // 1. Nothing to take.
    const none = await gm(`
      const old = await zone(600, 400, args.trap); await trap().update({ "flags.darsh-loot.trap.triggerRegion": old.uuid }); await wait(400);
      await open(); const seen = offer(); await shut();
      await fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [{ role: "trigger", shapes: [{ type: "rectangle", x: 2, y: 1, width: 1, height: 1 }] },
        { role: "effect", layout: { id: "line", rotation: 0, length: 5 } }] } });
      return { seen, old: old.uuid };`);
    ctx.log(`none: ${show(none)}`);
    ctx.expect(none?.seen?.off && none.seen.tip && none.seen.text.includes(none.seen.tip) && !none.seen.text.includes("DLO."), "an actor without zones: greyed, the reason written");
    s.old = none?.old;

    // 2. Given up.
    const kept = await gm(`
      await open(); const before = JSON.stringify([settings(), count()]), ready = offer(); take().click(); const seen = !!(await opened()), small = app().minimized;
      escape(); await closed(); await wait(500);
      return { ready, seen, small, same: JSON.stringify([settings(), count()]) === before, open: !!app()?.rendered && !app().minimized, again: offer().off };`);
    ctx.log(`given up: ${show(kept)}`);
    ctx.expect(kept?.ready && !kept.ready.off && kept.seen && kept.small, "ready: clicked, the window steps aside and the zones are shown");
    ctx.expect(kept?.same && kept.open && kept.again === false, "Escape: the trap keeps its zone, its window is back");

    // 3. Taken.
    const taken = await gm(`
      const before = count(), kept = JSON.stringify([fromUuidSync(args.darts).toObject(), scene.tokens.get(args.other).getFlag(L, "trap")]);
      take().click(); await opened(); pressBar("turn"); await wait(200); pressBar("place"); await closed();
      await until(() => settings().effectRegion && app() && !app().minimized, 4000); await wait(500);
      const links = [settings().triggerRegion, settings().effectRegion], boxes = links.map(box), after = offer(), gone = !fromUuidSync(args.old, { strict: false }), dirty = app().unsaved;
      await save();
      return { boxes, gone, after, dirty, saved: [settings().triggerRegion, settings().effectRegion].join() === links.join(), more: scene.regions.size - before.regions,
        same: JSON.stringify([fromUuidSync(args.darts).toObject(), scene.tokens.get(args.other).getFlag(L, "trap")]) === kept };`);
    ctx.log(`taken: ${show(taken)}`);
    ctx.expect(taken?.boxes?.join(" ") === "-1,2,1,1 0,0,1,5" && taken.gone && taken.more === 1, "turned and confirmed: the actor's two zones, its former one is gone");
    ctx.expect(taken && !taken.dirty && taken.saved, "the window has nothing left to save, « Save » keeps them");
    ctx.expect(taken?.same, "neither the actor nor the other trap changed");

    // 4. Shared.
    const shared = await gm(`
      const both = await zone(900, 900, args.trap), drawn = () => JSON.stringify([both.name, both.shapes.map(s => s.toObject()), [...both.levels], both.color?.css, both.elevation]), was = drawn();
      await trap().update({ "flags.darsh-loot.trap.triggerRegion": both.uuid }); await scene.tokens.get(args.other).update({ "flags.darsh-loot.trap.triggerRegion": both.uuid }); await wait(500);
      await open(); take().click(); await opened(); pressBar("place"); await closed(); await until(() => settings().triggerRegion !== both.uuid, 4000); await wait(800);
      const after = offer(); await shut();
      return { stays: scene.regions.has(both.id), unchanged: drawn() === was, other: scene.tokens.get(args.other).getFlag(L, "trap").triggerRegion === both.uuid, boxes: [settings().triggerRegion, settings().effectRegion].map(box), after };`);
    ctx.log(`shared: ${show(shared)}`);
    ctx.expect(shared?.stays && shared.unchanged && shared.other && shared.boxes.join(" ") === "2,1,1,1 0,0,5,1", "a zone another trap uses stays as it was, and stays that trap's");
    ctx.expect(shared?.after?.off && shared.after.tip, "what the trap already has is not offered again");

    // 6. Undone.
    const undone = await gm(`
      const actor = fromUuidSync(args.darts), flag = "prototypeToken.flags.darsh-loot.trap.zones";
      await actor.update({ [flag]: { version: 1, pieces: [{ role: "trigger", shapes: [{ type: "rectangle", x: 1, y: 0, width: 1, height: 1 }] }] } });
      const state = () => JSON.stringify([settings().triggerRegion, settings().effectRegion, ...[settings().triggerRegion, settings().effectRegion].map(box), scene.regions.size]);
      const auto = () => scene.regions.filter(r => r.getFlag(L, "trapToken") === args.trap).length;
      const before = state(), autos = auto();
      await open(); take().click(); await opened(); pressBar("place"); await closed(); await until(() => !settings().effectRegion && app() && !app().minimized, 4000); await wait(800);
      const taken = { boxes: [settings().triggerRegion, settings().effectRegion].map(box), changed: state() !== before };
      await canvas.tokens.undoHistory(); await until(() => settings().effectRegion, 4000); await wait(1200);
      const back = state(), relay = fromUuidSync(settings().triggerRegion).behaviors.filter(b => b.type.endsWith("trapTrigger")).length, alive = scene.tokens.has(args.trap), open2 = !!app()?.rendered, dirty = app()?.unsaved;
      await save();
      return { taken, alive, same: back === before, before, back, autos: [autos, auto()], relay, open: open2, dirty, saved: state() === before };`);
    ctx.log(`undone: ${show(undone)}`);
    ctx.expect(undone?.taken?.changed && undone.taken.boxes.join("|") === "1,0,1,1|", "an actor with a trigger alone: the trap's effect area is removed");
    ctx.expect(undone?.alive && undone.same && undone.autos[0] === undone.autos[1] && undone.relay === 1, "one Ctrl+Z: the trap stays, its two former zones are back and linked, nothing else left");
    ctx.expect(undone?.open && !undone.dirty && undone.saved, "its window follows, « Save » keeps them");

    // 7. Out of play.
    const out = await gm(`
      const { maskTrapGroup } = await import(S + "runtime/trap-mask.mjs"), zoneHidden = () => fromUuidSync(settings().triggerRegion).hidden;
      await maskTrapGroup(trapHandle(trap()), true); await wait(600); await open(); take().click(); await opened(); pressBar("place"); await closed();
      await until(() => !settings().effectRegion, 4000); await wait(800); const during = [zoneHidden(), trap().hidden, settings().masked]; await shut();
      await maskTrapGroup(trapHandle(trap()), false); await wait(800);
      return { during, after: [zoneHidden(), !!settings().masked] };`);
    ctx.log(`out of play: ${show(out)}`);
    ctx.expect(show(out?.during) === "[true,true,true]" && show(out?.after) === "[false,false]", "out of play: the zones it takes are hidden too, and back with the trap");
  }
};
