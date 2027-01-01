/**
 * TRP-209, in the GM's client, through the real editors:
 *  1. notes typed in the window then deleted: none is written;
 *  2. a note typed inside the summary's list on the actor's own sheet (Enter at its last line, which is where the editor puts the caret):
 *     kept as a note when the window saves again, the summary's lines alone rewritten; saved without a change, nothing is written;
 *  3. the trap changed elsewhere while the GM types: the editor stays, with its caret; players who may open its sheet: the screen says so;
 *  4. its actor deleted while the window asks whether to leave: both close.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(400); };
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const save = async () => { await goTo("check"); await press('button[type="submit"]'); await until(() => !TrapCreator.instance); await wait(300); };
  const pen = async root => { const e = await until(() => root()?.querySelector("prose-mirror.active .ProseMirror")); await wait(300); return e; };
  const mine = () => pen(() => TrapCreator.instance?.element);
  const atEnd = e => { e.focus(); const s = getSelection(); s.selectAllChildren(e); s.collapseToEnd(); };
  const key = (e, k) => e.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k, keyCode: { Enter: 13, Backspace: 8 }[k], bubbles: true, cancelable: true }));
  const bio = a => a.system.details.biography.value, lines = a => a.getFlag(L, "trapSummary")?.length;
  const trapActor = () => fromUuidSync(args.actor);`;

export default {
  name: "loot — TRP-209: a trap's notes, typed in the window or inside the summary on its sheet, are never lost",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator text, sheet");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    await gm(`await open({ name: "DAS text sheet" }); for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "text"); k++ ) await press('button[type="submit"]'); return true;`);
    const made = await gm(`
      const e = await mine(); atEnd(e); for ( const c of "abc" ) { document.execCommand("insertText", false, c); await wait(200); } const typed = e.textContent;
      getSelection().selectAllChildren(e); await wait(100); key(e, "Backspace"); await wait(300); const left = e.textContent;
      await press('button[type="submit"]'); await save(); const a = await until(() => game.actors.getName("DAS text sheet")); return { typed, left, actor: a?.uuid, html: bio(a), lines: lines(a) };`);
    ctx.log(`typed then deleted: ${JSON.stringify(made)}`);
    if ( !ctx.expect(made?.typed.includes("abc") && !made.left.trim() && made.html.endsWith("</ul>") && made.lines === 6, "typed then deleted: the biography is the summary alone") ) return;
    const actor = { actor: made.actor };

    const sheet = await gm(`
      const a = trapActor(); await a.sheet.render({ force: true }); await until(() => a.sheet.rendered); await wait(500); a.sheet.changeTab?.("biography", "primary"); await wait(300);
      a.sheet.element.querySelector('[data-action="editDescription"][data-target="system.details.biography.value"]').click();
      const e = await pen(() => a.sheet.element); atEnd(e); await wait(100); const inList = !!getSelection().anchorNode?.parentElement?.closest("li");
      key(e, "Enter"); await wait(200); document.execCommand("insertText", false, "Levier derriere la statue"); await wait(300);
      a.sheet.element.querySelector('prose-mirror [data-action="save"]').click(); await until(() => bio(a).includes("Levier")); await wait(500); await a.sheet.close(); return { inList, html: bio(a) };`, actor);
    ctx.log(`on the sheet: ${JSON.stringify(sheet)}`);
    ctx.expect(sheet?.inList && sheet.html.includes("dlo-trap-summary") && (sheet.html.indexOf("Levier") < sheet.html.indexOf("</ul>")), "the sheet's own editor puts the note inside the summary's list, and keeps the list's class");
    const before = await gm(`
      const a = trapActor(); await open({ actor: a }); await goTo("text"); const shown = (await mine()).textContent; await goTo("strike");
      const dc = el('[name="dc"]'); dc.value = "19"; dc.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); await save(); return shown;`, actor);
    const again = await gm(`
      const a = trapActor(), html = bio(a), cut = html.indexOf("</ul>") + 5, time = a._stats.modifiedTime; await open({ actor: a }); await save();
      return { list: html.slice(0, cut).split("<li").length - 1, dc: html.slice(0, cut).includes("19"), notes: html.slice(cut), still: a._stats.modifiedTime === time };`, actor);
    ctx.expect(before === "Levier derriere la statue" && again?.notes === "<p>Levier derriere la statue</p>" && again.list === 6 && again.dc && again.still,
      `saved by the window: the note is under the list, its six lines follow the settings; saved again as it is, nothing is written (${JSON.stringify(again)})`);

    const typing = await gm(`
      const a = trapActor(); await open({ actor: a }); await goTo("text"); const quiet = !el(".dlo-creator-problem"), e = await mine(); atEnd(e); document.execCommand("insertText", false, " ici"); await wait(300);
      const at = getSelection().anchorOffset; await a.update({ "prototypeToken.flags.darsh-loot.trap.delay": 7 }); await wait(700);
      const same = el(".ProseMirror") === e, caret = (getSelection().anchorOffset === at) && e.contains(getSelection().anchorNode); return { quiet, same, caret };`, actor);
    const opened = await gm(`
      const a = trapActor(); await goTo("look"); await a.update({ "ownership.default": 2 }); await wait(500); await goTo("text"); const said = !!el(".dlo-creator-problem");
      await a.update({ "ownership.default": 0 }); await wait(400); return { said, text: TrapCreator.instance.draft.text };`, actor);
    ctx.expect(typing?.same && typing.caret && opened?.text.includes("statue ici"), `changed elsewhere while typing: the editor and its caret stay (${JSON.stringify([typing, opened])})`);
    ctx.expect(typing?.quiet && opened?.said, "the screen says when players may open the sheet, and only then");

    const gone = await gm(`
      const a = trapActor(); TrapCreator.instance.close(); const asked = await until(() => document.querySelector(".dlo-loot.dialog, dialog.dlo-loot")); await wait(300); await a.delete();
      await until(() => !TrapCreator.instance, 3000); await wait(600); return { asked: !!asked, window: !!TrapCreator.instance, question: !!document.querySelector(".dlo-loot.dialog, dialog.dlo-loot"), actor: !!trapActor() };`, actor);
    ctx.expect(gone?.asked && !gone.window && !gone.question && !gone.actor, `its actor deleted while it asks: the window and its question are closed (${JSON.stringify(gone)})`);
  }
};
