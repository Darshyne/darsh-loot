/**
 * TRP-207, TRP-208: « Copy a trap » and « Edit the trap », in the GM's client. One of the GM's traps copied then changed: the original does
 * not move; a DMG 2024 trap copied (when its module is there): its sheet comes along, the DCs chosen are those of the trap placed. « Edit
 * the trap », from the real right-click menu of the Actors tab: saved on the actor, a trap already placed keeps its own DCs.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); };
  const shown = async () => { await until(() => el(".dlo-creator-footer")); await wait(400); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await shown(); };
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const gone = () => until(() => !TrapCreator.instance);
  const copyOf = async uuid => { await press('[data-value="copy"]'); await type('[name="source"]', uuid); await until(() => TrapCreator.instance.draft.source === uuid); await wait(400); };
  const state = () => ({ at: TrapCreator.instance.at, blocked: el('button[type="submit"]').disabled, why: el(".dlo-creator-footer p").textContent.trim(), say: el(".dlo-creator-say").textContent.replace(/\\s+/g, " ").trim(),
    closed: [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-steps button:disabled")].length, steps: TrapCreator.instance.element.querySelectorAll(".dlo-creator-steps button").length });
  const own = a => a.prototypeToken.flags[L].trap;`;

export default {
  name: "loot — TRP-207/208: « Create a trap », copied from another, and « Edit the trap »",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator copy");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    // In two calls: the bridge gives up after 10 s.
    const from = await gm(`
      await open({ name: "DAS copy source" }); await next(); await next(); await type('[name="dc"]', "15"); await next(); await next(); await press('[data-value="line"]'); await next(); await type('[name="spotDc"]', "17"); for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "check"); k++ ) await next(); await next(); await gone();
      const a = await until(() => game.actors.getName("DAS copy source")); return a?.uuid;`);
    const mine = await gm(`
      const a = fromUuidSync(args.from), before = JSON.stringify(a.toObject());
      await open({}); await press('[data-value="copy"]'); const waiting = state(); await type('[name="source"]', a.uuid); await until(() => TrapCreator.instance.draft.source); await wait(400);
      const chosen = { ...state(), name: TrapCreator.instance.draft.name, hits: TrapCreator.instance.draft.zones.hits.id, focus: document.activeElement?.name };
      await goTo("strike"); const dc = el('[name="dc"]').value; await type('[name="dc"]', "18"); await type('[name="condition"]', "prone"); await goTo("hits"); await press('[data-field="hitsTurn"]'); await goTo("spot"); await type('[name="disarmDc"]', "9"); await goTo("check"); await next(); await gone();
      const b = await until(() => game.actors.getName("DAS copy source 2")), v = simpleTrapOf(b)?.values;
      return { a: a.uuid, b: b?.uuid, waiting, chosen, dc, same: JSON.stringify(a.toObject()) === before, made: { dc: v?.dc, condition: v?.condition, spot: own(b).hidden.dc, disarm: own(b).disarmDc, rotation: own(b).zones.pieces[0].layout.rotation, folder: !!b.folder?.getFlag(L, "trapActors"), items: b.items.size, effects: b.items.contents[0].effects.size } };`, { from });
    ctx.log(`mine: ${JSON.stringify(mine)}`);
    ctx.expect(mine?.waiting.blocked && mine.waiting.why && mine.chosen.closed === 0 && mine.chosen.steps === 10 && !mine.chosen.blocked && mine.chosen.name === "DAS copy source 2" && mine.chosen.hits === "line" && mine.dc === "15" && mine.chosen.focus === "source",
      "« Copy a trap »: « Next » waits for one; chosen, every screen is filled and open, under a free name");
    ctx.expect(mine?.same && mine.made.dc === "18" && mine.made.condition === "prone" && mine.made.effects === 1 && mine.made.spot === 17 && mine.made.disarm === 9 && mine.made.rotation === 1 && mine.made.folder && mine.made.items === 1,
      `the copy has what was changed and keeps the rest; the original did not move (${JSON.stringify(mine?.made)})`);

    const dmg = await gm(`
      const pack = game.packs.get("dnd-dungeon-masters-guide.actors"); if ( !pack ) return { missing: true };
      const uuid = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgPoisonedDarts", n = game.actors.size; await open({});
      await press('[data-value="copy"]'); const groups = TrapCreator.instance.element.querySelectorAll("optgroup").length; await type('[name="source"]', uuid); await until(() => TrapCreator.instance.draft.source); await wait(400);
      await goTo("strike"); const sheet = { lines: TrapCreator.instance.element.querySelectorAll(".dlo-creator-sheet li").length, form: !!el('[name="dc"]'), open: !!el('[data-action="openSheet"]'), say: state().say };
      await goTo("spot"); const read = [el('[name="skill"]').value, el('[name="spotDc"]').value, el('[name="disarmDc"]').value]; await type('[name="spotDc"]', "19"); await goTo("look"); await type('[name="name"]', "DAS copy darts"); await goTo("check"); await next(); await gone();
      const a = await until(() => game.actors.getName("DAS copy darts")), original = await fromUuid(uuid);
      const placed = await drop("Actor", a.uuid, 850, 450); await wait(800); const t = placed.token?.getFlag(L, "trap");
      const straight = await drop("Actor", uuid, 1250, 450); await wait(800); const s = straight.token?.getFlag(L, "trap"), other = straight.token?.actorId;
      const out = { groups, sheet, read, locked: game.modules.get(L).api.openTrapCreator({ actor: straight.token.baseActor }) === null, a: a?.uuid, made: game.actors.size - n, items: [a.items.size, original.items.size], dc: [t?.hidden.skill, t?.hidden.dc, t?.disarmDc, t?.effectOn], straight: [s?.hidden.skill, s?.hidden.dc, s?.disarmDc, s?.effectOn], apart: other !== a.id };
      await placed.token?.delete({ isUndo: true }); await straight.token?.delete({ isUndo: true }); if ( other !== a.id && game.actors.size - n > 1 ) await game.actors.get(other)?.delete(); return out;`);
    ctx.log(`dmg: ${JSON.stringify(dmg)}`);
    if ( dmg?.missing ) ctx.log("DMG not installed: its copy not checked");
    else {
      ctx.expect(dmg?.groups === 2 && dmg.sheet.lines > 0 && !dmg.sheet.form && !dmg.sheet.open && dmg.sheet.say.length > 40 && dmg.items[0] === dmg.items[1], "a DMG trap: what its sheet launches is listed, copied as it is");
      ctx.expect(dmg?.dc[1] === 19 && dmg.straight[1] !== 19 && String(dmg.straight[1]) === dmg.read[1] && dmg.read[0] === dmg.straight[0] && (dmg.dc[2] ?? 1) === (dmg.straight[2] ?? 1) && dmg.dc[3] === dmg.straight[3] && dmg.apart && dmg.locked,
        // No DC to disarm it: null in the copy, 1 as read from the texts; both always succeed.
        "the DCs shown are the original's; the one chosen is the placed copy's; the original dropped is another trap, unchanged, and not one to change here");
    }

    const edit = await gm(`
      const a = fromUuidSync(args.b), { token } = await drop("Actor", a.uuid, 850, 850), had = token.getFlag(L, "trap").hidden.dc; ui.sidebar.changeTab("actors", "primary"); await wait(300);
      a.folder?.expanded || ui.actors.element.querySelector('[data-folder-id="' + a.folder.id + '"] .folder-header')?.click(); await wait(300);
      const row = ui.actors.element.querySelector('[data-entry-id="' + a.id + '"]'); row.scrollIntoView(); const r = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.x + 10, clientY: r.y + 5, button: 2 }));
      const line = await until(() => [...document.querySelectorAll("#context-menu li")].find(li => li.textContent.trim() === text("TrapCreator.Edit.Entry"))); line?.click(); await shown();
      const start = { ...state(), title: TrapCreator.instance.element.querySelector(".window-title").textContent }; await goTo("check"); const said = el(".dlo-creator-main").textContent, place = !!el('[data-action="createAndPlace"]');
      await goTo("look"); await type('[name="name"]', "DAS copy changed"); await press('[data-value*="net.webp"]'); await goTo("strike"); await type('[name="dc"]', "20"); await goTo("spot"); await type('[name="spotDc"]', "11"); await goTo("check"); await next(); await gone(); await wait(500);
      const t = token.getFlag(L, "trap"), out = { menu: !!line, start, one: said.includes(text("TrapCreator.Edit.PlacedOne")), place, name: [a.name, a.prototypeToken.name, token.name], img: [a.img, a.prototypeToken.texture.src, a.items.contents[0].img], dc: simpleTrapOf(a)?.values.dc, follows: simpleTrapOf(token.actor)?.values.dc, spot: [own(a).hidden.dc, had, t.hidden.dc], zone: own(a).zones.pieces[0].layout };
      const time = a._stats.modifiedTime; await open({ actor: a.uuid }); await goTo("check"); await next(); await gone(); out.still = a._stats.modifiedTime === time;
      await token.delete({ isUndo: true }); return out;`, { b: mine?.b });
    ctx.log(`edit: ${JSON.stringify(edit)}`);
    ctx.expect(edit?.menu && edit.start.at === "look" && edit.start.steps === 9 && edit.start.closed === 0 && edit.start.title.includes("DAS copy source 2") && edit.one && !edit.place, "right click, « Edit the trap »: every screen is open; the last one says how many are placed");
    ctx.expect(edit?.name.join() === "DAS copy changed,DAS copy changed,DAS copy source 2" && edit.img.every(i => i.includes("net.webp")) && edit.dc === "20" && edit.spot[0] === 11 && edit.zone.id === "line" && edit.zone.rotation === 1, "saved on the actor, its zone untouched");
    ctx.expect(edit?.follows === "20" && edit.spot[1] === 17 && edit.spot[2] === 17, "the trap already placed: its roll follows, its name and its DCs are its own");
    ctx.expect(edit?.still, "saved without a change: nothing is written");

    const failed = await gm(`
      const a = fromUuidSync(args.b), n = game.actors.size; await open({ actor: a.uuid }); await goTo("look"); await type('[name="name"]', "DAS copy refused"); await goTo("spot"); await type('[name="spotDc"]', "5"); await goTo("check");
      const q = () => [...foundry.applications.instances.values()].find(x => x.rendered && x.element.querySelector('[data-action="no"]')); el('[data-action="leave"]').click(); const ask = await until(q), words = ask.element.textContent.includes(text("TrapCreator.Edit.LeaveText")); ask.element.querySelector('[data-action="yes"]').click(); await gone();
      const out = { words, name: a.name, dc: own(a).hidden.dc };
      if ( args.darts ) { const d = fromUuidSync(args.darts); await open({ actor: d }); await goTo("strike"); el('[data-action="openSheet"]').click(); const sheet = await until(() => d.sheet.rendered || [...foundry.applications.instances.values()].some(x => x.rendered && x.document?.actor === d)); out.sheet = !!sheet;
        const item = d.items.find(i => i.system.activities?.size), was = el(".dlo-creator-sheet").textContent; await item.system.activities.contents[0].update({ name: "DAS renamed" }); await wait(600); out.fresh = el(".dlo-creator-sheet").textContent.includes("DAS renamed") && !was.includes("DAS renamed");
        await d.sheet.close(); await d.delete(); await gone(); out.closed = !TrapCreator.instance; }
      for ( const uuid of [args.a, args.b] ) await fromUuidSync(uuid)?.delete(); out.left = game.actors.filter(x => x.name.startsWith("DAS copy")).length; return out;`, { a: mine?.a, b: mine?.b, darts: dmg?.a });
    ctx.expect(failed?.words && failed.name === "DAS copy changed" && failed.dc === 11, `given up: asked in its own words, the trap stays as it was (${JSON.stringify(failed)})`);
    if ( dmg?.a ) ctx.expect(failed?.sheet && failed.fresh && failed.closed, "a richer trap: its sheet opens from the window, a change there is read at once; deleted, the window goes");
    ctx.expect(failed?.left === 0, "nothing left");

    const seen = await set.player(`return game.modules.get(L).api.openTrapCreator({ actor: game.actors.contents[0] });`);
    ctx.expect(seen === null, "a player cannot open it");
  }
};
