/**
 * TRP-209: the explanatory text, in the GM's client. Written with the trap — a summary, then the GM's own words, typed in the real editor —;
 * saved again, the summary follows the settings and the words stay as they are, whatever their shape; a trap of the DMG 2024 (when its
 * module is there) keeps its text. And the players: no right on the actor, no word of it in the chat when the trap goes off.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(400); };
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const save = async () => { await goTo("check"); await next(); await until(() => !TrapCreator.instance); await wait(300); };
  const upTo = async step => { for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== step); k++ ) await next(); };
  const pen = async () => { const e = await until(() => el("prose-mirror.active .ProseMirror")); await wait(200); return e; };
  const atEnd = e => { e.focus(); const s = getSelection(); s.selectAllChildren(e); s.collapseToEnd(); };
  const bio = a => a.system.details.biography.value;
  const WORDS = "Le levier est derri\\u00e8re la statue";`;

export default {
  name: "loot — TRP-209: the text of a trap, its summary and the GM's own words",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator text");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    const made = await gm(`
      await open({ name: "DAS text pit" }); await upTo("text"); const lines = [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-sheet li")].map(li => li.textContent), blocked = el('button[type="submit"]').disabled;
      const e = await pen(); atEnd(e); document.execCommand("insertText", false, WORDS); await wait(400); const typed = { same: el(".ProseMirror") === e };
      getSelection().selectAllChildren(e); await wait(100); e.dispatchEvent(new KeyboardEvent("keydown", { key: "b", code: "KeyB", ctrlKey: true, bubbles: true, cancelable: true })); await wait(200);
      await next(); const at = TrapCreator.instance.at, recap = el(".dlo-creator-recap").textContent.replace(/\\s+/g, " "); await goTo("text"); await pen(); const shown = el(".ProseMirror").textContent; await save();
      const a = await until(() => game.actors.getName("DAS text pit")); return { lines, blocked, typed, at, recap, shown, actor: a?.uuid, html: bio(a), pub: a.system.details.biography.public, own: a.ownership.default };`);
    ctx.log(`made: ${JSON.stringify(made)}`);
    ctx.expect(made && !made.blocked && made.lines.length === 6 && made.lines[0].includes("12") && made.typed.same && made.at === "check" && made.shown.includes("levier"),
      "the screen shows the summary and can be passed; the words are taken as typed, the editor stays, and they are there again");
    ctx.expect(made?.html.startsWith('<ul class="dlo-trap-summary">') && /<strong>Le levier[^<]*<\/strong>/.test(made.html) && !made.pub && made.own === 0, "the biography: the summary, then the words, bold set without typing included; nothing in the public one");

    const looked = await gm(`
      const a = fromUuidSync(args.actor), time = a._stats.modifiedTime; await open({ actor: a }); await save(); const still = a._stats.modifiedTime === time;
      await open({ actor: a }); await goTo("text"); await pen(); await goTo("look"); await save(); return { still, seen: a._stats.modifiedTime === time };`, { actor: made?.actor });
    const edit = await gm(`
      const a = fromUuidSync(args.actor);
      const mine = '<h2>Salle 3</h2><p style="text-align:center"><em>Voir</em> la note</p><ul><li>un</li></ul>', list = bio(a).slice(0, bio(a).indexOf("</ul>") + 5); await a.update({ "system.details.biography.value": list + mine });
      await open({ actor: a }); await goTo("strike"); await type('[name="dc"]', "18"); await goTo("text"); await pen(); await save(); const html = bio(a);
      return { kept: html.endsWith("</ul>" + mine), dc: html.slice(0, html.indexOf("</ul>")).includes("18"), one: html.split("dlo-trap-summary").length };`, { actor: made?.actor });
    ctx.expect(looked?.still && looked.seen, `saved without a change, its text looked at or not: nothing is written (${JSON.stringify(looked)})`);
    ctx.expect(edit?.kept && edit.dc && edit.one === 2, "a DC changed: the summary follows, alone; what the GM wrote on the sheet stays to the letter (" + JSON.stringify(edit) + ")");

    const dmg = await gm(`
      const pack = game.packs.get("dnd-dungeon-masters-guide.actors"); if ( !pack ) return { missing: true };
      const uuid = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgPoisonedDarts", from = await fromUuid(uuid); await open({}); await press('[data-value="copy"]'); await type('[name="source"]', uuid); await until(() => TrapCreator.instance.draft.source); await wait(400);
      await goTo("text"); const kept = { editor: !!el("prose-mirror"), said: el(".dlo-creator-main").textContent.includes(text("TrapCreator.Text.KeptHintCopy")) }; await goTo("look"); await type('[name="name"]', "DAS text darts"); await save();
      const a = await until(() => game.actors.getName("DAS text darts")), same = bio(a) === bio(from); await open({ actor: a }); await goTo("spot"); await type('[name="spotDc"]', "19"); await save();
      const out = { kept, same, after: bio(a) === bio(from), ours: bio(a).includes("dlo-trap-summary"), dc: a.prototypeToken.flags[L].trap.hidden.dc }; await a.delete(); return out;`);
    if ( dmg?.missing ) ctx.log("DMG not installed: its text not checked");
    else ctx.expect(dmg?.same && dmg.after && !dmg.ours && !dmg.kept.editor && dmg.kept.said && dmg.dc === 19, `a DMG trap copied, then changed: its text stays as it is, and the screen says so (${JSON.stringify(dmg)})`);

    const fired = await gm(`
      const a = fromUuidSync(args.actor), { token } = await drop("Actor", a.uuid, 850, 450), walker = scene.tokens.get(args.walker), n = game.messages.size; await walker.update({ x: 600, y: 400 }, { animate: false }); await wait(400);
      await walker.move({ x: 800, y: 400 }, { animate: false }); const off = await until(() => token.getFlag(L, "trap").armed === false, 5000); return { token: token.id, off: !!off, n };`, { actor: made?.actor });
    const told = await gm(`await until(() => game.messages.size > args.n, 5000); await wait(1500); return { chat: game.messages.size - args.n, leak: game.messages.contents.slice(args.n).some(m => /Salle 3|dlo-trap-summary/.test(JSON.stringify(m.toObject()))) };`, fired);
    const player = await set.player(`const a = fromUuidSync(args.actor); return { right: !!a?.testUserPermission(game.user, "LIMITED"), page: /Salle 3/.test(document.body.textContent) };`, { actor: made?.actor });
    ctx.expect(fired?.off && told?.chat > 0 && !told.leak && player && !player.right && !player.page, `it goes off: no word of its text in the chat; the player has no right on the actor and sees none of it (${JSON.stringify({ fired, told, player })})`);
    await gm(`await wait(1500); await scene.tokens.get(args.token)?.delete({ isUndo: true }); await fromUuidSync(args.actor)?.delete(); return true;`, { token: fired?.token, actor: made?.actor });
  }
};
