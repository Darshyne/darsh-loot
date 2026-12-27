/**
 * TRP-173 to TRP-175, TRP-178: a simple trap set from its token's window, for this trap or for every trap of its kind. At the GM's, and
 * on the real client of « claude player »:
 *  1. dropped: nothing drawn on the scene until a shape is clicked (TRP-179); the window has the form of what it does; no « Power » (one activity); every shape's label on one line, both parts;
 *  2. a roll and a damage changed at the drop: no question (no other trap of it), its own actor holds them, a second drop gives the same;
 *  3. two tokens of it, and a chest that uses it: a change of the form asks; the question closed writes nothing;
 *  4. « This trap only »: this token's copy alone — the actor, the other token and the chest keep theirs; no field untouched is written;
 *  5. « Every trap of this kind »: the actor, its prototype token, the other token, the chest; the first token, set apart, keeps what was not
 *     changed; a token renamed keeps its name; a change of place alone (« Hits ») asks nothing;
 *  6. played on the player's character: the save of the token set apart, then the attack of the other, from the player's page;
 *  7. a trap whose sheet holds more than the form: no form, what it launches to read, « Open the sheet » of this token's actor;
 *  8. a chest: no « Ungroup » in its window nor its menu; ungrouped before, it can be grouped.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
  const windowOf = doc => until(() => { const a = TrapEditor.open.get(doc?.uuid); return (a?.rendered && a.element.querySelector('[data-draft="disarmDc"]')) ? a : null; });
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const open = async doc => { openTrapEditor(doc); const a = await windowOf(doc); await wait(400); return a; };
  const set = async (app, name, value) => {
    const i = app.element.querySelector('[data-simple="' + name + '"], [data-draft="' + name + '"]');
    if ( i.type === "checkbox" ) i.checked = value; else i.value = value;
    i.dispatchEvent(new Event("change", { bubbles: true })); await wait(400);
  };
  const question = ms => until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered
    && a.element.querySelector('[data-action="kind"]')), ms);
  /** « Save », the question answered (« one », « kind », null: closed) when it comes; how it went. */
  const save = async (app, answer) => {
    app.submit(); const q = await question(2500), out = { asked: !!q, text: q?.element.querySelector(".dialog-content, .window-content")?.innerText ?? "" };
    if ( q ) { if ( answer ) q.element.querySelector('[data-action="' + answer + '"]').click(); else await q.close(); }
    out.closed = !!(await until(() => !app.rendered, answer === null ? 1200 : 8000)); await wait(700); return out;
  };
  const token = id => scene.tokens.get(id);
  const brief = actor => { const v = simpleTrapOf(actor)?.values; return v ? [v.kind, v.bonus || v.ability + v.dc, v.formula, v.type].join(" ") : null; };
  const dc = doc => (doc.documentName === "Token" ? doc.getFlag(L, "trap") : doc.system.trap).disarmDc;
  const chest = () => fromUuidSync(args.chest);
  const all = () => ({ base: brief(game.actors.get(args.base)), proto: game.actors.get(args.base).prototypeToken.flags[L].trap.disarmDc,
    a: [brief(token(args.a).actor), dc(token(args.a)), token(args.a).name], b: [brief(token(args.b).actor), dc(token(args.b)), token(args.b).name], chest: dc(chest()) });
`;

export default {
  name: "loot — TRP-173/174/175: a simple trap's roll and damage from its token, for this trap or for every trap of its kind",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "simple trap, settings");
    if ( !set ) return;
    const { s, player } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(WINDOW + code, extra);

    // 1. Dropped.
    const first = await gm(`
      const { isSimpleModel } = await import(S + "adapter/simple-trap-model.mjs");
      const { token: t } = await drop("Actor", game.actors.find(isSimpleModel).uuid, 450, 450), app = await windowOf(t);
      if ( !app ) return null;
      const el = app.element, q = x => el.querySelector(x);
      const lines = () => [...el.querySelectorAll(".dlo-trap-sizes button > span:last-child")].map(x => ({ text: x.textContent, lines: Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)) }));
      return { id: t.id, base: t.actorId, kind: q('[data-simple="kind"]')?.value, dc: q('[data-simple="dc"]')?.value, formula: q('[data-simple="formula"]')?.value, name: q('[data-simple="name"]')?.value,
        power: !!q('[data-draft="activity"]'), shared: !!q(".dlo-simple-shared"), sheet: !!q('[data-action="editStrike"]:not([disabled])'), raw: el.innerText.match(/DLO\\.[\\w.]+/g), lines: lines() };`);
    ctx.log(`dropped: ${show(first)}`);
    if ( !ctx.expect(first?.kind === "save" && first.dc === "12" && first.formula === "1d10" && first.name && !first.raw, "dropped: its window has the form of what it does") ) return;
    ctx.expect(!first.power && !first.shared && first.sheet, "one activity: no « Power »; no warning of other traps; its sheet can be opened");
    ctx.expect(first.lines.length > 10 && first.lines.every(l => l.lines === 1), `every shape's label holds on one line (${show(first.lines.filter(l => l.lines !== 1))})`);
    Object.assign(s, { a: first.id, base: first.base });

    const drawn = await gm(`
      const { highlightState } = await import(S + "runtime/highlight.mjs");
      const app = await windowOf(token(args.a)), read = () => { const h = highlightState(); return { pieces: h.pieces?.length ?? null, preview: !!h.areaPreview }; };
      const click = async id => { app.element.querySelector('[data-action="areaLayout"][data-part="trigger"][data-layout="' + id + '"]').click(); await wait(500); return read(); };
      return { opened: read(), chosen: await click("area3"), back: await click("single") };`);
    ctx.expect(drawn && !drawn.opened.pieces && !drawn.opened.preview && drawn.chosen.preview && !drawn.back.preview && !drawn.back.pieces,
      `its window draws nothing on the scene; a shape clicked is previewed, taken back it is gone (${show(drawn)})`);

    // 2. Changed at the drop.
    const atDrop = await gm(`
      const app = await windowOf(token(args.a));
      await set(app, "dc", "14"); await set(app, "formula", "2d6"); await set(app, "type", "fire"); await set(app, "disarmDc", "13");
      const r = await save(app, "kind");
      const { token: b } = await drop("Actor", "Actor." + args.base, 650, 450);
      return { ...r, b: b?.id, base: brief(game.actors.get(args.base)), own: brief(token(args.a).actor), again: brief(b?.actor), dc: [dc(token(args.a)), dc(b)] };`);
    ctx.log(`at the drop: ${show(atDrop)}`);
    ctx.expect(atDrop && !atDrop.asked && atDrop.closed && [atDrop.base, atDrop.own, atDrop.again].every(v => v === "save dex14 2d6 fire") && atDrop.dc.join() === "13,13",
      "no other trap of it: nothing asked, its actor holds the change, a second drop gives the same trap");
    s.b = atDrop?.b;
    s.chest = await gm(`
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Old chest", shapes: [{ type: "rectangle", x: 1500, y: 400, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Old chest", system: { label: "Old chest", trap: { enabled: true, actor: "Actor." + args.base, disarmDc: 13, hidden: { enabled: true } } } }] }]);
      await wait(800); return region.behaviors.contents[0].uuid;`);
    ctx.restore(() => set.gm(`const stores = game.actors.filter(a => (a.getFlag(L, "containerOf") ?? "").startsWith("Scene." + args.scene + "."));
      if ( stores.length ) await Actor.implementation.deleteDocuments(stores.map(a => a.id)); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));

    // 3 and 4. The question; this trap only.
    const before = await gm(`return all();`);
    const closed = await gm(`const app = await open(token(args.a)); await set(app, "dc", "18"); const r = await save(app, null); return { ...r, now: all(), still: app.rendered };`);
    ctx.log(`closed: ${show(closed)}`);
    ctx.expect(closed?.asked && closed.text.includes("2") && !/DLO\./.test(closed.text) && closed.still && show(closed.now) === show(before), "two other traps: the question; closed, back to the window, nothing written");
    const one = await gm(`const app = await windowOf(token(args.a)); await set(app, "disarmDc", "15"); const r = await save(app, "one"); return { ...r, now: all() };`);
    ctx.log(`one: ${show(one)}`);
    ctx.expect(one?.closed && one.now.a.slice(0, 2).join() === "save dex18 2d6 fire,15" && one.now.b.join() === before.b.join() && one.now.base === before.base && one.now.proto === 13 && one.now.chest === 13,
      "« This trap only »: this token alone, neither the actor, nor the other token, nor the chest");

    // 5. Every trap.
    const every = await gm(`
      await token(args.b).update({ name: "Named by the GM" });
      const app = await open(token(args.b)); await set(app, "formula", "3d6"); await set(app, "disarmDc", ""); const r = await save(app, "kind"); return { ...r, now: all() };`);
    ctx.log(`every: ${show(every)}`);
    ctx.expect(every?.asked && every.now.base === "save dex14 3d6 fire" && every.now.proto === null && every.now.chest === null && every.now.b.join() === "save dex14 3d6 fire,,Named by the GM",
      "« Every trap of this kind »: the actor, the next drops, the other traps, the chest; an emptied DC is empty for all");
    ctx.expect(every?.now.a.slice(0, 2).join() === "save dex18 3d6 fire,", `the trap set apart takes the changed fields and keeps its own DC (${show(every?.now.a)})`);
    const kind = await gm(`const app = await open(token(args.b)); await set(app, "kind", "attack"); await set(app, "bonus", "30"); const r = await save(app, "one"); return { ...r, now: all() };`);
    ctx.expect(kind?.now.b[0] === "attack 30 3d6 fire" && kind.now.base === "save dex14 3d6 fire" && kind.now.b[2] === "Named by the GM", `another kind of effect for this trap only (${show(kind?.now)})`);
    const place = await gm(`const app = await open(token(args.a)); app.element.querySelector('[data-action="areaLayout"][data-part="effect"][data-layout="single"]').click(); await wait(400); const r = await save(app, "one");
      return { ...r, on: token(args.a).getFlag(L, "trap").effectOn };`);
    ctx.expect(place && !place.asked && place.on === "cells", `what it hits is this trap's: nothing asked (${show(place)})`);

    // 6. Played.
    s.hp = await gm(`const { value, temp } = token(args.hero).actor.system.attributes.hp; return { value, temp };`);
    ctx.restore(() => set.gm(`await scene?.tokens.get(args.hero)?.actor.update({ "system.attributes.hp": args.hp }); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const fire = id => gm(`
      const { fireTrap } = await import(S + "runtime/traps.mjs");
      const known = new Set(game.messages.map(m => m.id));
      fireTrap(token(args.id), token(args.hero), { choice: { targets: [token(args.hero)] } }); await wait(5000);   // not awaited: a save waits for the player
      return game.messages.filter(m => !known.has(m.id) && m.getFlag(L, "trapCard")).map(m => m.id);`, { id });
    const card = id => player(`for ( let i = 0; i < 50 && !document.querySelector('[data-message-id="' + args.id + '"]'); i++ ) await wait(100); await wait(800);
      const card = document.querySelector('[data-message-id="' + args.id + '"]');
      return { title: card?.querySelector(".card-header .title")?.textContent.trim(), text: card?.textContent.replace(/\\s+/g, " "), buttons: card?.querySelectorAll("button[data-action], button[data-forward-action]").length };`, { id });
    const saved = await fire(s.a), hit = await fire(s.b);
    const cards = [saved?.[0] && await card(saved[0]), hit?.[0] && await card(hit[0])];
    ctx.log(`cards: ${show(cards)}`);
    ctx.expect(saved?.length === 1 && cards[0]?.buttons > 0 && !/D[CD] ?18/.test(cards[0].text), "the player reads the save asked, without its DC");
    ctx.expect(hit?.length === 1 && !!cards[1]?.text, "the other one attacks: its card on the player's page");

    // 7. More than the form.
    const sheet = await gm(`
      const { token: t } = await drop("Actor", args.darts, 850, 450), app = await open(t);
      const out = { form: !!app.element.querySelector("[data-simple]"), lines: [...app.element.querySelectorAll(".dlo-strike-summary li")].filter(l => !l.closest('[data-fold="destructible"]')).map(l => l.innerText), text: app.element.innerText.includes(text("TrapEditor.Strike.OnSheet")),
        power: !!app.element.querySelector('[data-draft="activity"]') };
      app.element.querySelector('[data-action="editStrike"]').click(); await until(() => t.actor.sheet.rendered); out.own = t.actor.sheet.rendered && t.actor.isToken; await t.actor.sheet.close();
      await app.close(); return out;`);
    ctx.log(`sheet: ${show(sheet)}`);
    ctx.expect(sheet && !sheet.form && !sheet.power && sheet.text && sheet.lines.length === 1 && sheet.own, "a trap of another sheet: what it launches to read, and its own sheet to open");

    // 8. A chest is not ungrouped.
    const chest = await gm(`
      const { trapGroupEntries } = await import(S + "runtime/trap-mask.mjs");
      const words = [text("TrapMenu.Lock"), text("TrapMenu.Unlock")];
      const read = async () => { const app = await open(chest()), b = app.element.querySelector('[data-action="lock"]')?.innerText.trim() ?? "", wide = [...app.element.querySelectorAll(".dlo-trap-sizes button > span:last-child")]
          .filter(x => x.getBoundingClientRect().height > 1.5 * parseFloat(getComputedStyle(x).lineHeight)).map(x => x.textContent);
        await app.close(); return { button: b, wide, menu: trapGroupEntries(trapHandle(chest())).map(e => words.indexOf(e.label)).filter(i => i >= 0).join() }; };
      const out = { grouped: await read() }; await chest().update({ "system.trap.linked": false }); out.free = await read(); return out;`);
    ctx.log(`chest: ${show(chest)}`);
    ctx.expect(chest && !chest.grouped.button && !chest.grouped.menu && chest.free.button && chest.free.menu === "0", "a chest: nothing to ungroup; one ungrouped before can be grouped");
    ctx.expect(chest && !chest.grouped.wide.length, `the chest's shapes too have one-line labels (${show(chest?.grouped.wide)})`);
  }
};
