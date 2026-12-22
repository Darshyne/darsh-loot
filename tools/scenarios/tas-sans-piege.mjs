/**
 * OBJ-50: no trap is created on a ground pile, by any path; a pile already trapped in an older world keeps its trap. On a temporary
 * viewed scene (GM side; the ground menu is the Core's):
 *  1. a plain pile: the menu offers neither « Trap this chest » nor « Create a trap here »; the gesture, even forced, is refused by a
 *     window that only gives the reason; `createTrap` is refused; the pile is unchanged;
 *  2. the pile trapped as in an older world: the menu offers that trap's settings and its deletion, its window opens and a save is
 *     kept; deleted, no trap can be created again;
 *  3. made a container, it can be trapped; back to a pile, it keeps that trap (nothing is removed).
 * Everything is found by id. Restored: the viewed scene; the test scene, item, stores and restore message are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { createAndOpen } = await import(S + "runtime/trap-gesture.mjs");
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const { saveTrap } = await import(S + "runtime/trap-editor.mjs");
  const { carrierOf } = await import(S + "adapter/trap-carrier.mjs");
  const { planTrapDeletion, deleteTrapPlan } = await import(S + "runtime/trap-delete.mjs");
  const { makeContainer, backToPile } = await import(S + "runtime/pile-convert.mjs");
  const api = game.modules.get("darsh-loot").api;
  const L = key => game.i18n.localize("DLO." + key);
  const scene = game.scenes.get(args.scene);
  const pile = () => scene.regions.get(args.region).behaviors.find(b => b.type === "darsh-loot.container");
  const raw = () => JSON.stringify(pile()._source.system.trap);
  const menu = () => { canvas.tokens.releaseAll();
    const labels = game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: args.x, y: args.y }).map(e => e.label);
    return { chest: labels.includes(L("PlaceMenu.TrapChest")), floor: labels.includes(L("PlaceMenu.CreateTrap")),
      settings: labels.includes(L("TrapMenu.Configure")), labels }; };
  const dialog = () => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.textContent.includes(L("TrapGesture.Title")));
  const attempt = async force => {
    const pending = createAndOpen({ carrier: pile(), force });
    const d = await until(dialog, 4000);
    const buttons = d ? [...d.element.querySelectorAll("footer button")].map(b => b.dataset.action) : null;
    const reason = d?.element.textContent.includes(L("TrapCreate.Pile")) === true;
    d?.element.querySelector('button[data-action="cancel"]')?.click();
    return { buttons, reason, made: d ? await pending : "no window" };
  };`;

export default {
  name: "loot — OBJ-50: no trap is created on a ground pile; an old one stays",

  async run(ctx) {
    const s = {};
    const gm = async (code, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: s, waitMs: 30000 }))?.result;
    Object.assign(s, await gm(`
      const previous = canvas.scene?.id ?? null;
      const scene = await Scene.create({ name: "DAS Loot — pile without a trap (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: { "darsh-loot": { test: true } } });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const item = await Item.create({ name: "DAS test rope", type: "loot", flags: { "darsh-loot": { test: true } } });
      return { previous, scene: scene.id, itemId: item.id, itemUuid: item.uuid };`, ""));
    if ( !ctx.expect(!!s.scene, `the test scene is ready (${JSON.stringify(s)})`) ) return;
    // The square menu's creation entries show only while the Core's « Create on canvas » button is on.
    const wasOn = await gm("const b = game.modules.get('dnd5e-combat').api.createOnCanvas; const was = b?.active() ?? null; await b?.set(true); return was;");
    ctx.restore(() => gm(`await game.modules.get("dnd5e-combat").api.createOnCanvas?.set(${wasOn === true});
      await dialog()?.close();
      for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments(stores);
      await game.items.get(args.itemId)?.delete();
      await ChatMessage.deleteDocuments(game.messages.filter(m => args.restoreId && (m.getFlag("darsh-loot", "trapRestore")?.id === args.restoreId)).map(m => m.id));
      return true;`));
    const drop = (await ctx.call("call-module-api", { moduleId: "darsh-loot", fn: "groundDrop", args: { itemUuid: s.itemUuid, x: 650, y: 450 }, waitMs: 8000 }))?.result;
    if ( !ctx.expect(!!drop?.region, `a pile on the ground (${JSON.stringify(drop)})`) ) return;
    s.region = drop.region;
    Object.assign(s, await gm(`const b = (await until(() => scene.regions.get(args.region)?.object && scene.regions.get(args.region))).bounds;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };`));

    const none = `
      const before = raw(); const out = { menu: menu(), gesture: await attempt(false), forced: await attempt(true) };
      out.api = await api.createTrap({ carrier: pile() }); out.same = raw() === before; out.enabled = pile().system.trap.enabled;
      out.editors = TrapEditor.open.size; return out;`;
    const refused = r => r && !r.menu.chest && !r.menu.floor && !r.menu.settings && r.gesture.made === null && r.forced.made === null
      && r.gesture.reason && r.forced.reason && (r.gesture.buttons?.join() === "cancel") && r.api === null && r.same && !r.enabled && !r.editors;

    const plain = await gm(none);
    ctx.expect(refused(plain), `a plain pile: no entry, gesture (even forced) and createTrap refused, nothing written (${JSON.stringify(plain)})`);

    const old = await gm(`
      await pile().update({ "system.trap.enabled": true, "system.trap.armed": true, "system.trap.disarmDc": 17 });
      const out = { menu: menu() };
      const app = await until(async () => { if ( !TrapEditor.open.get(pile().uuid) ) await game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: args.x, y: args.y }).find(e => e.label === L("TrapMenu.Configure"))?.run();
        return TrapEditor.open.get(pile().uuid)?.rendered && TrapEditor.open.get(pile().uuid); }, 6000);
      out.opened = !!app; await app?.close();
      out.saved = await saveTrap(carrierOf(pile()), { "system.trap.disarmDc": 12 }); out.dc = pile().system.trap.disarmDc;
      return out;`);
    ctx.expect(old?.menu.settings && !old.menu.chest && old.opened, `a pile trapped in an older world: its trap's settings are offered and open (${JSON.stringify(old)})`);
    ctx.expect(old?.saved !== false && old?.dc === 12, `its trap is still editable (DC 17 → ${old?.dc})`);

    const erased = await gm(`return { id: await deleteTrapPlan(scene, planTrapDeletion(scene, { whole: [pile().uuid] })), enabled: pile().system.trap.enabled };`);
    s.restoreId = erased?.id ?? null;
    ctx.expect(erased?.enabled === false, `its trap can be deleted (${JSON.stringify(erased)})`);
    const after = await gm(none);
    ctx.expect(refused(after), `its trap deleted, no new one can be created (${JSON.stringify(after)})`);

    const converted = await gm(`
      const out = { made: await makeContainer(pile()), menu: menu() };
      out.trap = (await api.createTrap({ carrier: pile() }))?.kind ?? null;
      out.back = await backToPile(pile()); out.enabled = pile().system.trap.enabled; out.after = menu();
      return out;`);
    ctx.expect(converted?.made && converted.menu.chest && converted.trap === "container", `made a container, it can be trapped (${JSON.stringify(converted)})`);
    ctx.expect(converted?.back && converted.enabled && converted.after.settings && !converted.after.chest, "back to a pile, it keeps that trap, still editable");
  }
};
