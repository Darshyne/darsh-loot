/**
 * TRP-207, TRP-208: « Create a trap », step by step. In the GM's client, then on the real client of « claude player »:
 *  1. dnd5e's « Create Actor » dialog has the line « Trap », in its place; an NPC is still made from it as before;
 *  2. the line chosen: no actor is made, the window opens with the name typed; « Next » waits for what is missing and says so;
 *  3. closed: nothing is left, and it asks first once something was chosen;
 *  4. « Create »: one actor, as chosen, in the trap actors' folder or the one picked; dropped on a scene, it is a trap;
 *     A second « Trap » while the window is open keeps it and says so; a failed creation keeps the window;
 *  5. a player has neither the line nor the window.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const dialog = () => [...foundry.applications.instances.values()].find(a => a.constructor.name === "CreateDocumentDialog" && a.rendered);
  const ask = async () => { Actor.implementation.createDialog(); const d = await until(dialog); await wait(300); return d; };
  const type = async (sel, value) => { const i = el(sel); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(300); };
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const last = async () => { for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "check"); k++ ) await next(); if ( TrapCreator.instance.at !== "check" ) throw new Error("stuck on the screen " + TrapCreator.instance.at); };
  const state = () => ({ at: TrapCreator.instance?.at, blocked: el('button[type="submit"]')?.disabled, why: el(".dlo-creator-footer p")?.textContent.trim(), say: el(".dlo-creator-say")?.textContent.replace(/\\s+/g, " ").trim() });`;

export default {
  name: "loot — TRP-207/208: « Create a trap », step by step, from dnd5e's « Create Actor » dialog",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap creator");
    if ( !set ) return;
    const { player } = set;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    // 1. The dialog.
    const line = await gm(`
      const subtype = game.settings.get("dnd5e", "defaultDocumentSubtypes").Actor;
      const d = await ask(), names = [...d.element.querySelectorAll("ol li")].map(li => li.textContent.trim()), n = game.actors.size;
      const npc = d.element.querySelector('[name="type"][value="npc"]'); npc.click(); d.element.querySelector('[name="name"]').value = "DAS creator npc";
      d.element.querySelector('.form-footer button').click();
      const a = await until(() => game.actors.getName("DAS creator npc")); await wait(600);
      const out = { names, sorted: names.join() === [...names].sort((x, y) => x.localeCompare(y, game.i18n.lang)).join(), has: names.includes(text("TrapCreator.Entry")), made: a?.type, one: game.actors.size - n, creator: !!TrapCreator.instance };
      await a?.sheet?.close(); await a?.delete(); return { ...out, subtype };`);
    ctx.log(`line: ${JSON.stringify(line)}`);
    ctx.expect(line?.has && line.sorted, "« Create Actor » has the line « Trap », in the order of the names");
    ctx.expect(line?.made === "npc" && line.one === 1 && !line.creator, "an NPC is made from it as before");

    // 2. The window.
    const open = await gm(`
      const n = game.actors.size, d = await ask(), radio = d.element.querySelector('[value="das-trap"]'); radio.click(); await wait(200);
      const placeholder = d.element.querySelector('[name="name"]').placeholder;
      d.element.querySelector('.form-footer button').click();
      await until(() => el(".dlo-creator-footer")); await wait(500);
      const start = state(); await next(); const first = state(); const given = el('[name="name"]') === document.activeElement; await type('[name="name"]', "DAS creator pit"); const named = { ...state(), focus: document.activeElement?.name, title: TrapCreator.instance.element.querySelector(".window-title").textContent };
      return { placeholder, left: !!dialog(), actors: game.actors.size - n, start, first, named, given, subtype: game.settings.get("dnd5e", "defaultDocumentSubtypes").Actor };`);
    ctx.log(`open: ${JSON.stringify(open)}`);
    ctx.expect(open && !open.left && open.actors === 0 && open.subtype !== "das-trap", "« Trap » chosen: the dialog closes, no actor is made, dnd5e does not remember it");
    ctx.expect(open?.start.at === "start" && !open.start.blocked && open.first.at === "look" && open.first.blocked && open.first.why && !open.named.blocked && !open.named.why && open.named.title.includes("DAS creator pit"),
      "« Next » waits for the name and says so, then is offered as it is typed");

    // The dialog drawn again, and the window asked for while one is open.
    const again = await gm(`
      const d = await ask(); await d.render(); await wait(300); const lines = d.element.querySelectorAll('[value="das-trap"]').length;
      ui.notifications.clear(); d.element.querySelector('[value="das-trap"]').click(); d.element.querySelector('[name="name"]').value = "DAS creator other"; d.element.querySelector('.form-footer button').click();
      const said = await until(() => [...document.querySelectorAll("#notifications li")].some(l => l.textContent.includes(text("TrapCreator.AlreadyOpen"))), 3000);
      const out = { lines, said: !!said, name: el('[name="name"]').value, windows: document.querySelectorAll(".dlo-trap-creator").length };
      const card = el('[data-value*="net.webp"]'); card.focus(); card.click(); await wait(400); out.card = document.activeElement === el('[data-value*="net.webp"]');
      return out;`);
    ctx.expect(again?.lines === 1 && again.said && again.name === "DAS creator pit" && again.windows === 1, `the dialog drawn again has one line; « Trap » again keeps the open window and says so (${JSON.stringify(again)})`);
    ctx.expect(open?.given && again?.card, "the name has the focus as it is missing, then an image chosen keeps it");

    const strike = await gm(`
      await press('[data-value*="metal-spikes"]'); await next(); const start = state();
      await type('[name="dc"]', "99"); const bad = { ...state(), closed: el('[data-step="check"]').disabled };
      await type('[name="dc"]', "15"); await type('[name="formula"]', "2d6"); el('[name="condition"]').focus(); await type('[name="condition"]', "prone"); const good = { ...state(), focus: document.activeElement?.name };
      await press('[data-value="attack"]'); const attack = { ...state(), field: !!el('[name="bonus"]'), dc: !!el('[name="dc"]') };
      await press('[data-value="save"]'); const back = { dc: el('[name="dc"]')?.value };
      await last(); const check = { ...state(), rows: [...document.querySelectorAll(".dlo-creator-recap > div")].map(r => r.innerText.replace(/\\s+/g, " ")), unsure: !!el(".dlo-unsure") };
      return { start, bad, good, attack, back, check };`);
    ctx.log(`strike: ${JSON.stringify(strike)}`);
    ctx.expect(strike?.start.at === "strike" && !strike.start.blocked && strike.bad.blocked && strike.bad.why && strike.bad.closed && !strike.good.blocked,
      "what it does: a wrong DC closes what follows, and says why");
    ctx.expect(strike?.good.say.includes("15") && strike.good.say.includes("2d6") && strike.attack.blocked && strike.attack.field && !strike.attack.dc && strike.back.dc === "15",
      "the sentence follows; each kind shows its own fields and keeps what was typed");
    ctx.expect(strike?.check.at === "check" && strike.check.rows.length === 10 && !strike.check.unsure && strike.good.focus === "condition", "the last screen: the whole trap, nothing left unsure; a condition chosen kept the focus");

    // 3. Given up.
    const leave = await gm(`
      const n = game.actors.size, confirm = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element.querySelector('[data-action="yes"]'));
      el('[data-action="leave"]').click(); const q = await until(confirm); q.element.querySelector('[data-action="no"]').click(); await wait(500);
      const kept = state().at; TrapCreator.instance.close(); const q2 = await until(confirm); q2.element.querySelector('[data-action="yes"]').click(); await until(() => !TrapCreator.instance);
      const asked = !!q && !!q2; game.modules.get(L).api.openTrapCreator(); await until(() => el(".dlo-creator-footer")); await wait(300);
      const fresh = TrapCreator.instance.draft.name; await TrapCreator.instance.close(); await wait(300);
      return { asked, kept, fresh, closed: !TrapCreator.instance, actors: game.actors.size - n };`);
    ctx.expect(leave?.asked && leave.kept === "check" && leave.fresh === "" && leave.closed && leave.actors === 0,
      `given up: asked first, « No » goes on, « Yes » leaves nothing; untouched, it closes at once (${JSON.stringify(leave)})`);

    // 4. Made.
    const made = await gm(`
      const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
      const go = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(300); };
      const n = game.actors.size; await go({ name: "DAS creator pit" }); await next(); await press('[data-value*="metal-spikes"]'); await next(); await type('[name="dc"]', "15"); await last();
      const b = el('button[type="submit"]'); b.click(); b.click();
      const a = await until(() => game.actors.getName("DAS creator pit")); await until(() => !TrapCreator.instance); await wait(500);
      return { n: game.actors.size - n, uuid: a?.uuid, folder: !!a?.folder?.getFlag(L, "trapActors"), img: a?.img, token: a?.prototypeToken.texture.src, dc: simpleTrapOf(a)?.values.dc, own: a?.ownership.default, closed: !TrapCreator.instance };`);
    ctx.expect(made?.n === 1 && made.folder && made.img.includes("metal-spikes") && made.token === made.img && made.dc === "15" && made.own === 0 && made.closed,
      `« Create », pressed twice: one actor, as chosen, in the trap actors' folder, no right for players (${JSON.stringify(made)})`);
    const failed = await gm(`
      const n = game.actors.size; game.modules.get(L).api.openTrapCreator({ name: "DAS creator refused", folder: game.folders.find(f => f.type !== "Actor")?.id }); await until(() => el(".dlo-creator-footer")); await wait(300);
      const folder = TrapCreator.instance.draft.folder; await last();
      const hook = Hooks.on("preCreateActor", () => false); await next(); await wait(500); Hooks.off("preCreateActor", hook);
      const kept = state(), refused = game.actors.size - n; await next(); const a = await until(() => game.actors.getName("DAS creator refused")); await until(() => !TrapCreator.instance);
      const out = { told: text("TrapCreator.Failed"), folder, kept: kept.at, blocked: kept.blocked, refused, made: !!a?.folder?.getFlag(L, "trapActors"), closed: !TrapCreator.instance }; await a?.delete(); return out;`);
    ctx.expect(failed?.folder === null && failed.kept === "check" && !failed.blocked && failed.refused === 0 && failed.made && failed.closed,
      `a creation refused keeps the window, « Create » again makes it; a folder that is not the actors' is not taken (${JSON.stringify(failed)})`);
    // Read here, so that the runner's own check at the end only sees what was not meant; anything else said until now fails this one.
    const said = (await ctx.clientErrors()).map(e => String(e.message ?? e.text ?? e));
    ctx.expect(said.length === 2 && said[0].includes("the trap was not made") && said[1].trim() === failed?.told, `the console tells that refusal and the message shown to the GM, nothing else (${said.join(" | ").slice(0, 1000)})`);
    const placed = await gm(`
      const { vetoed, token } = await drop("Actor", args.made, 850, 450);
      const t = token?.getFlag(L, "trap"), out = { vetoed, hidden: token?.hidden, dcs: [t?.hidden?.dc, t?.disarmDc], on: !!trapHandle(token), name: token?.name };
      await token?.delete({ isUndo: true }); await fromUuidSync(args.made)?.delete();
      const folder = await Folder.create({ name: "DAS creator folder", type: "Actor" });
      // The button of the folder itself, in the Actors tab.
      const plus = await until(() => ui.actors.element.querySelector('[data-folder-id="' + folder.id + '"] [data-action="createEntry"]')); plus.click(); const d = await until(dialog); await wait(300);
      out.preset = d.element.querySelector('[name="folder"]').value === folder.id; d.element.querySelector('[value="das-trap"]').click(); d.element.querySelector('[name="name"]').value = "DAS creator filed";
      d.element.querySelector('.form-footer button').click(); await until(() => el(".dlo-creator-footer")); await wait(300); await last(); await next();
      const a = await until(() => game.actors.getName("DAS creator filed")); out.filed = a?.folder?.id === folder.id; await a?.delete(); await folder.delete();
      return out;`, { made: made?.uuid });
    ctx.expect(placed?.vetoed && placed.hidden && placed.on && placed.dcs.join() === "12,12" && placed.name === "DAS creator pit", `dropped on the scene: a hidden trap with its DCs (${JSON.stringify(placed)})`);
    ctx.expect(placed?.preset && placed.filed, "from a folder's own button: the name typed and the folder are kept");

    // 5. The player.
    const seen = await player(`
      // dnd5e's real dialog, as a player allowed to create actors opens it.
      Actor.implementation.createDialog(); let d; for ( let i = 0; i < 50 && !d; i++ ) { await wait(100); d = [...foundry.applications.instances.values()].find(a => a.constructor.name === "CreateDocumentDialog" && a.rendered); }
      const types = [...d.element.querySelectorAll('[name="type"]')].map(i => i.value); await d.close();
      return { gm: game.user.isGM, types, window: game.modules.get(L).api.openTrapCreator() };`);
    ctx.expect(seen && !seen.gm && seen.types.includes("npc") && !seen.types.includes("das-trap") && seen.window === null, `a player has neither the line nor the window (${JSON.stringify(seen)})`);
  }
};
