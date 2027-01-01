/**
 * TRP-207: « Edit the trap » while the same trap is changed elsewhere, in the GM's client. What the other window or the sheet wrote stays,
 * and is shown at once; what the GM touched here is saved over it; a sheet that outgrows the form is said, and « Save » goes on. Zones of a
 * later version are never written over. A trap on a door counts among those placed. « — Choose — » gives the copied trap up.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
  const { isTrapToEdit } = await import(S + "adapter/trap-source.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(300); };
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(300); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(300); };
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const save = async () => { await goTo("check"); await press('button[type="submit"]'); await until(() => !TrapCreator.instance); await wait(200); };
  const own = a => a.prototypeToken.flags[L].trap, blow = a => a.items.contents[0].system.activities.contents[0];
  const told = () => [...document.querySelectorAll("#notifications .notification")].map(n => n.textContent).join(" | ");`;

export default {
  name: "loot — TRP-207: « Edit the trap » while it is changed elsewhere",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator meanwhile");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    const made = await gm(`
      await open({ name: "DAS meanwhile" }); for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "check"); k++ ) await press('button[type="submit"]'); await press('button[type="submit"]'); await until(() => !TrapCreator.instance);
      const a = await until(() => game.actors.getName("DAS meanwhile")); return a?.uuid;`);
    const seen = await gm(`
      const a = fromUuidSync(args.a); await open({ actor: a }); await type('[name="name"]', "DAS meanwhile 2"); await goTo("strike"); await type('[name="formula"]', "3d6");
      await blow(a).update({ "save.dc.formula": "19" }); await a.update({ ["prototypeToken.flags." + L + ".trap.disarmDc"]: 21 }); await wait(500);
      const shown = [el('[name="dc"]').value, el('[name="formula"]').value]; await goTo("spot"); shown.push(el('[name="disarmDc"]').value); await type('[name="spotDc"]', "16"); await save();
      const v = simpleTrapOf(a).values; return { shown, name: a.name, dc: v.dc, formula: v.formula, disarm: own(a).disarmDc, spot: own(a).hidden.dc };`, { a: made });
    ctx.expect(seen?.shown.join() === "19,3d6,21" && seen.name === "DAS meanwhile 2" && seen.dc === "19" && seen.formula === "3d6" && seen.disarm === 21 && seen.spot === 16,
      `its sheet and its settings changed meanwhile: seen in the window at once, kept by « Save » beside what was typed here (${JSON.stringify(seen)})`);

    const same = await gm(`
      const a = fromUuidSync(args.a); ui.notifications.clear(); await wait(300); await open({ actor: a }); await save(); await wait(400); const nothing = told().includes(text("TrapCreator.Edit.Same").split("{name}")[0].trim());
      await open({ actor: a }); await goTo("strike"); await type('[name="dc"]', "14"); const [extra] = await a.createEmbeddedDocuments("Item", [{ name: "DAS extra", type: "feat" }]); await wait(500);
      const grown = { said: told().includes(text("TrapCreator.Sheet.Grown")), form: !!el('[name="dc"]'), lines: TrapCreator.instance.element.querySelectorAll(".dlo-creator-sheet li").length }; await goTo("look"); await type('[name="name"]', "DAS meanwhile 3"); await save();
      const dc = blow(a).save.dc.formula; await extra.delete(); return { nothing, grown, name: a.name, dc };`, { a: made });
    ctx.expect(same?.nothing, "saved without a change: it is said so, not « changed »");
    ctx.expect(same?.grown.said && !same.grown.form && same.grown.lines === 1 && same.name === "DAS meanwhile 3" && same.dc === "19", `its sheet does more than the form now: said, its sheet's line takes the form's place, and the rest is saved (${JSON.stringify(same)})`);

    const later = await gm(`
      const a = fromUuidSync(args.a), path = "prototypeToken.flags." + L + ".trap.zones", zones = { version: 9, pieces: [{ role: "effect", fog: true }] }; await a.update({ [path]: zones });
      await open({ actor: a }); await goTo("hits"); const cards = TrapCreator.instance.element.querySelectorAll('[data-field="hits"][data-value]').length, hint = el(".dlo-creator-main").textContent.includes(text("TrapCreator.Shape.KeptLaterHint")); await goTo("spot"); await type('[name="spotDc"]', "13"); await save();
      const out = { cards, hint, zones: JSON.stringify(own(a).zones) === JSON.stringify(zones), spot: own(a).hidden.dc }; await a.update({ [path]: null }); return out;`, { a: made });
    ctx.expect(later?.cards === 1 && later.hint && later.zones && later.spot === 13, `zones of a later version: one card, said, and kept to the letter (${JSON.stringify(later)})`);

    const count = await gm(`
      const a = fromUuidSync(args.a), { token } = await drop("Actor", a.uuid, 850, 850), [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1400, 400, 1400, 500], door: 1, flags: { [L]: { trap: { enabled: true, armed: true, actor: a.uuid } } } }]);
      await open({ actor: a }); await goTo("check"); const said = el(".dlo-creator-main").textContent.includes(text("TrapCreator.Edit.PlacedMany").replace("{n}", "2")); TrapCreator.instance.close({ force: true }); await until(() => !TrapCreator.instance);
      await token.delete({ isUndo: true }); await door.delete(); return said;`, { a: made });
    ctx.expect(count === true, "a trap token and a trapped door of this kind: two are placed");

    const start = await gm(`
      await open({}); await press('[data-value="copy"]'); await type('[name="source"]', args.a); await until(() => TrapCreator.instance.draft.source); await wait(300); await type('[name="source"]', ""); await wait(300);
      const none = { source: TrapCreator.instance.draft.source, value: el('[name="source"]').value, blocked: el('button[type="submit"]').disabled, closed: TrapCreator.instance.element.querySelectorAll(".dlo-creator-steps button:disabled").length }; await TrapCreator.instance.close({ force: true });
      const a = fromUuidSync(args.a), can = [isTrapToEdit(a)]; for ( const flag of ["trapCopy", "simpleModel"] ) { await a.setFlag(L, flag, true); can.push(isTrapToEdit(a)); await a.unsetFlag(L, flag); }
      await open({ actor: a }); await type('[name="name"]', "DAS gone"); await a.delete(); const closed = await until(() => !TrapCreator.instance); return { none, can, closed: !!closed };`, { a: made });
    ctx.expect(start?.none.source === "" && start.none.value === "" && start.none.blocked && start.none.closed > 4, `« — Choose — » again: no trap is chosen any more (${JSON.stringify(start)})`);
    ctx.expect(start?.can.join() === "true,false,false", "« Edit the trap » is for the GM's own: not a premium trap's shared copy, nor the ready-made model");
    ctx.expect(start?.closed, "the trap deleted meanwhile: the window goes, without asking");
  }
};
