/**
 * TRP-150: a trapped chest, a trapped door, with no trap token. Beside each, a twin with no trap: what the player's client shows of the two
 * must be the same until the trap is spotted. At the GM's and on the real client of « claude player »:
 *  1. a trap dropped on the chest: the GM is asked; giving up places nothing; « Trap this chest »: no token, its window open, « Cancel »
 *     leaves the chest as it was, « Save » traps it, with the DCs of that kind of trap;
 *  2. the same trap dropped again on it: « Open its trap », nothing written; « on the scene »: a trap token, the chest unchanged;
 *  3. the GM's menu of the chest holds its trap's entries; the player's shows nothing more than its twin's;
 *  4. the player opens it: the trap goes off, it stays closed; the next try opens it;
 *  5. a chest trapped from its own window: the « Trapped » box and « Trap… »;
 *  6. a door: the drop beside it (within reach), the simple trap: a new actor carried by the door, gone with « Cancel », kept with « Save »;
 *     the menus of both sides; the player opens it: hurt or saved, still closed, then open; a drop in the middle of the next square is not
 *     the door's;
 *  7. an actor that carries zones (TRP-205): on a chest and on a door, the question says in one line that they are not laid; trapped, no zone.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { trapMasked } = await import(S + "adapter/trapped.mjs");
  const { simpleModel } = await import(S + "adapter/simple-trap-model.mjs");
  const engine = game.modules.get("dnd5e-combat").api.ui;
  const chest = () => fromUuidSync(args.chest), door = () => scene.walls.get(args.door);
  const editor = doc => until(() => { const a = TrapEditor.open.get(doc.uuid); return (a?.rendered && a.element.querySelector('[data-application-part="simple"]')) ? a : null; }, 6000);
  const question = () => until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.classList.contains("dlo-loot")), 4000);
  /** A drop with a question: what it offers and says, then the answer. */
  const dropped = async (uuid, x, y, action) => {
    const vetoed = Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid, x, y }, { shiftKey: false }) === false;
    const d = await question();
    const out = { vetoed, asked: !!d, offers: [...(d?.element.querySelectorAll("button[data-action]") ?? [])].map(b => b.dataset.action).filter(a => !["close", "toggleControls"].includes(a)), text: d?.element.querySelector(".dialog-content")?.innerText ?? "" };
    d?.element.querySelector('button[data-action="' + action + '"]')?.click();
    await until(() => !d?.rendered); await wait(900);
    return out;
  };
  const shut = async (app, action) => { if ( action === "save" ) await app.submit(); else app.element.querySelector('[data-action="cancel"]').click(); await until(() => !app.rendered); await wait(900); };
  const trapOf = doc => (doc.documentName === "Wall") ? doc.getFlag(L, "trap") : doc._source.system.trap;
  const state = doc => { const t = trapOf(doc); return { enabled: t?.enabled === true, actor: t?.actor ?? null, dc: t?.hidden?.dc, disarm: t?.disarmDc, found: t?.hidden?.found, masked: t?.masked === true }; };`;

/** What the player's own menus hold at a chest or a door, and what is drawn. */
const LOOK = `
  const engine = game.modules.get("dnd5e-combat").api.ui;
  const labels = list => (list ?? []).map(e => e.label);
  const at = async p => labels(await engine.groundMenu(p));
  const wall = async id => labels(await engine.doorMenu(scene.walls.get(id)));`;

export default {
  name: "loot — TRP-150: a trap dropped on a chest or a door: the object carries it, the player sees nothing of it",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trapped chest and door");
    if ( !set ) return;
    const { s } = set;
    const gm = (code, extra) => set.gm(LOCAL + code, extra), player = (code, extra) => set.player(LOOK + code, extra);
    const tell = r => JSON.stringify(r);
    Object.assign(s, await gm(`
      const levels = args.level ? [args.level] : [];
      const chestAt = (name, x) => ({ name, levels, shapes: [{ type: "rectangle", x, y: 800, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name, system: { label: "Old chest" } }] });
      const regions = await scene.createEmbeddedDocuments("Region", [chestAt("chest", 1100), chestAt("twin", 1300), chestAt("third", 300)]);
      const of = name => regions.find(r => r.name === name).behaviors.contents[0].uuid;
      const walls = await scene.createEmbeddedDocuments("Wall", [{ c: [1200, 1000, 1300, 1000], door: 1, levels }, { c: [1500, 1000, 1600, 1000], door: 1, levels }]);
      const front = walls.find(w => w.c[0] === 1200), twin = walls.find(w => w.c[0] === 1500);
      await wait(1200);
      return { chest: of("chest"), twinChest: of("twin"), third: of("third"), door: front.id, twinDoor: twin.id };`));
    if ( !ctx.expect(s.chest && s.door, "two chests and two doors, one of each with no trap") ) return;

    // 1. Dropped on the chest.
    const first = await gm(`
      const before = JSON.stringify(trapOf(chest())), start = count();
      const no = await dropped(args.darts, 1150, 850, "cancel");
      const out = { no, afterNo: count().tokens === start.tokens && JSON.stringify(trapOf(chest())) === before };
      out.yes = await dropped(args.darts, 1150, 850, "trap");
      let app = await editor(chest());
      out.open = !!app; out.during = state(chest());
      if ( app ) await shut(app, "cancel");
      out.cancelled = !state(chest()).enabled;
      await dropped(args.darts, 1150, 850, "trap");
      app = await editor(chest()); if ( app ) await shut(app, "save");
      return { ...out, tokens: count().tokens - start.tokens, saved: state(chest()) };`);
    ctx.log(`chest: ${tell(first)}`);
    ctx.expect(first?.no.vetoed && first.no.offers.join() === "trap,scene,cancel" && first.no.text.includes("Old chest") && !first.no.text.includes("DLO.") && first.afterNo,
      "dropped on a chest: « Trap this chest », « on the scene », give up; given up, nothing changes");
    ctx.expect(first?.open && first.during.masked && first.cancelled, "« Trap this chest »: its window opens, out of play meanwhile; « Cancel » leaves the chest without a trap");
    ctx.expect(first?.saved.enabled && !first.saved.masked && first.saved.actor === s.darts && first.saved.disarm === 19 && first.saved.found === false && !first.tokens,
      `« Save »: the chest carries the trap, with that kind's DC, and no token was placed (${tell(first?.saved)})`);

    // 2. Dropped again.
    const second = await gm(`
      const before = JSON.stringify(trapOf(chest())), start = count();
      const open = await dropped(args.darts, 1150, 850, "open");
      const app = await editor(chest()), out = { open, window: !!app };
      if ( app ) await app.close();
      await wait(500);
      return { ...out, same: JSON.stringify(trapOf(chest())) === before && count().tokens === start.tokens };`);
    const third = await gm(`
      const before = JSON.stringify(trapOf(chest())), out = {}, t0 = Date.now();
      out.scene = await dropped(args.darts, 1150, 850, "scene");
      const token = scene.tokens.find(t => t.actorId === fromUuidSync(args.darts).id);
      out.token = !!token && token.hidden; out.stillSame = JSON.stringify(trapOf(chest())) === before; out.asked = !!(await question()); out.ms = Date.now() - t0;
      if ( token ) await token.delete({ dloTrapDelete: true });   // no « delete the whole trap? » question
      await wait(800);
      out.left = scene.tokens.filter(t => trapHandle(t)).length;
      return out;`);
    ctx.log(`again: ${tell({ second, third })}`);
    ctx.expect(second?.open.offers.join() === "open,scene,cancel" && second.window && second.same, "already trapped: « Open its trap » opens its window, nothing written");
    ctx.expect(third?.token && !third.left && third.stillSame && !third.asked, "« on the scene »: a hidden trap token, asked about once, the chest unchanged");

    // 3. The menus.
    const menus = await gm(`
      const list = async p => (await engine.groundMenu(p) ?? []).map(e => e.label);
      return { chest: await list({ x: 1150, y: 850 }), twin: await list({ x: 1350, y: 850 }) };`);
    const seen = await player(`return { gm: game.user.isGM, chest: await at({ x: 1150, y: 850 }), twin: await at({ x: 1350, y: 850 }), lines: highlight.highlightState().traps };`);
    ctx.log(`menus: ${tell({ menus, seen })}`);
    ctx.expect(menus && menus.chest.length > menus.twin.length, "at the GM's, the chest's menu holds its trap's entries");
    ctx.expect(seen && !seen.gm && seen.chest.length > 0 && seen.chest.join() === seen.twin.join() && !seen.lines,
      `at the player's, the chest and the one without a trap show the same menu, and no line (${tell(seen)})`);

    // 4. The player opens it.
    const open = () => player(`
      const { openSource } = await import(S + "runtime/open.mjs");
      const { resolveSource } = await import(S + "adapter/sources.mjs");
      const { LootWindow } = await import(S + "apps/loot-window.mjs");
      await openSource(resolveSource({ kind: "container", uuid: args.chest }), scene.tokens.get(args.hero)); await wait(2500);
      const shown = [...LootWindow.open.values()].some(a => a.rendered);
      for ( const a of [...LootWindow.open.values()] ) await a.close();
      return { shown, fired: (fromUuidSync(args.chest).system.trap.triggeredAt ?? null) !== null };`);
    const tries = [await open(), await open()];
    ctx.expect(tries[0]?.fired && !tries[0].shown && tries[1]?.shown, `the player opens it: the trap goes off, still closed; the next try opens it (${tell(tries)})`);

    // 5. From the chest's window.
    const box = await gm(`
      const b = fromUuidSync(args.third), app = b.sheet;
      await app.render({ force: true });
      const el = await until(() => app.element?.querySelector('[name="system.trap.enabled"]'));
      if ( !el ) return { found: false };
      el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true }));
      app.element.querySelector(".dlo-trap-open").click();
      const w = await editor(b);
      if ( !w ) return { found: true, window: false };
      w.draft = { ...w.draft, actor: args.darts };
      await shut(w, "save"); await app.close();
      return { found: true, window: true, saved: state(b) };`);
    ctx.expect(box?.window && box.saved.enabled && box.saved.actor === s.darts, `from the chest's window, « Trapped » then « Trap… »: trapped (${tell(box)})`);

    // 6. The door. The world out of its pause (put back at the end): the core opens no door meanwhile.
    await gm("if ( game.paused ) await game.togglePause(false, { broadcast: true }); return true;");
    const firstTry = await gm(`
      const model = simpleModel(), start = { ...count(), actors: game.actors.size }, out = {}, t0 = Date.now(), at = [];
      const mark = () => at.push(Date.now() - t0);
      out.no = await dropped(model.uuid, 1250, 1020, "trap"); mark();
      let app = await editor(door()); mark();
      out.open = !!app; out.form = !!app?.element.querySelector("[data-simple]"); out.made = game.actors.size - start.actors;
      if ( app ) await shut(app, "cancel");
      await wait(600); mark();
      out.cancelled = !state(door()).enabled && game.actors.size === start.actors;
      return { ...out, at };`);
    ctx.log(`door, first: ${tell(firstTry)}`);
    const byDoor = await gm(`
      const model = simpleModel(), start = { ...count(), actors: game.actors.size };
      await dropped(model.uuid, 1250, 1020, "trap");
      const app = await editor(door()); if ( app ) await shut(app, "save");
      const t = state(door());
      return { saved: t, name: fromUuidSync(t.actor ?? "")?.name ?? null, model: model.name, kept: game.actors.size - start.actors, tokens: count().tokens - start.tokens };`);
    ctx.log(`door: ${tell(byDoor)}`);
    ctx.expect(firstTry?.no.offers.join() === "trap,scene,cancel" && firstTry.open && firstTry.form && firstTry.made === 1 && firstTry.cancelled,
      "« Simple trap » on a door: its window opens on the form; « Cancel » leaves neither the trap nor its actor");
    ctx.expect(byDoor?.saved.enabled && !byDoor.saved.masked && byDoor.saved.dc === 12 && byDoor.saved.disarm === 12 && byDoor.name === `${byDoor.model} 2` && byDoor.kept === 1 && !byDoor.tokens,
      `« Save »: the door carries a new trap of the GM's own, no token (${tell([byDoor?.saved, byDoor?.name])})`);
    const gmDoors = await gm(`const list = async id => (await engine.doorMenu(scene.walls.get(id)) ?? []).map(e => e.label); return { door: await list(args.door), twin: await list(args.twinDoor) };`);
    const pcDoors = await player(`return { door: await wall(args.door), twin: await wall(args.twinDoor), lines: highlight.highlightState().traps + highlight.highlightState().doors };`);
    ctx.log(`door menus: ${tell({ gmDoors, pcDoors })}`);
    ctx.expect(gmDoors && gmDoors.door.length > gmDoors.twin.length, "at the GM's, the door's menu holds its trap's entries");
    ctx.expect(pcDoors && pcDoors.door.join() === pcDoors.twin.join() && !pcDoors.lines, `at the player's, both doors show the same menu (${tell(pcDoors)})`);
    const click = () => player(`
      const ask = setInterval(() => document.querySelector('.application.dialog button[data-action="open"]')?.click(), 100);
      scene.walls.get(args.door).object.doorControl._onMouseDown({ button: 0, stopPropagation() {} }); await wait(3500); clearInterval(ask);
      const d = scene.walls.get(args.door); return { ds: d.ds, armed: d.getFlag(L, "trap").armed };`);
    const doors = [await click()];
    await gm(`await until(() => ![...foundry.applications.instances.values()].some(a => a.rendered && a.element?.querySelector('[data-action="advantage"]')), 100); await wait(3000); return true;`);
    doors.push(await click());
    ctx.expect(doors[0]?.ds === 0 && doors[0].armed === false && doors[1]?.ds === 1, `the player opens it: the trap goes off, still closed; the next click opens it (${tell(doors)})`);

    const middle = await gm(`
      const n = count().tokens;
      const vetoed = Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid: args.darts, x: 1550, y: 1050 }, { shiftKey: false }) === false;
      await until(() => count().tokens > n);
      return { vetoed, tokens: count().tokens - n, asked: !!(await until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.classList.contains("dlo-loot")), 500)) };`);
    ctx.expect(middle?.vetoed && middle.tokens === 1 && !middle.asked, `in the middle of the square beside a door: a trap token, nothing asked (${tell(middle)})`);

    // 7. An actor with zones.
    const zoned = await gm(`
      const plain = await dropped(args.darts, 350, 850, "cancel");   // the third chest, trapped in 5
      await fromUuidSync(args.third).update({ "system.trap.enabled": false });
      const bare = await dropped(args.darts, 350, 850, "cancel");
      await fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [{ role: "effect", layout: { id: "line", rotation: 0, length: 5 } }] } });
      const line = text("TrapOnto.NoZones"), regions = scene.regions.size, tokens = scene.tokens.size;
      const box = await dropped(args.darts, 350, 850, "trap"), app = await editor(fromUuidSync(args.third));
      if ( app ) await shut(app, "save");
      const wall = await dropped(args.darts, 1550, 1020, "cancel");
      return { trapped: plain.offers[0], bare: bare.text.includes(line), chest: box.text.includes(line), door: wall.asked && wall.text.includes(line), saved: state(fromUuidSync(args.third)).enabled, bar: !!zonesBar(),
        more: [scene.regions.size - regions, scene.tokens.size - tokens] };`);
    ctx.log(`zones: ${tell(zoned)}`);
    ctx.expect(zoned && !zoned.bare && zoned.chest && zoned.door, "an actor with zones: the question says they are not laid, on a chest and on a door; not for one without");
    ctx.expect(zoned?.saved && !zoned.bar && zoned.more.join() === "0,0", "the chest is trapped, no zone is laid or shown");
  }
};
