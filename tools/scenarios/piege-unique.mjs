/**
 * TRP-110: a door or a container carries one trap at most, on a temporary viewed scene (GM side; the ground and door menus are the Core's).
 *  1. a door and a chest, their trap in each state (armed, gone off, disarmed, out of play, found, locked or not): the menu shows that trap's settings and not « Trap
 *     this door / chest »; the gesture (even asked to force) is refused by a window with « Open its trap » and no way to replace;
 *     `createTrap` is refused; the trap is unchanged, byte for byte, and still alone;
 *  2. its trap deleted: « Trap this door / chest » is back and makes one; « Restore the trap » then refuses to overwrite the new one;
 *     the new one deleted, it gives the first one back.
 * Everything is found by id. Restored: viewed and active scene; the test scene, the chest's actor and the restore messages are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/piege-unique.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const TOOLS = `
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { createAndOpen } = await import(S + "runtime/trap-gesture.mjs");
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const { planTrapDeletion, deleteTrapPlan, restoreTrap } = await import(S + "runtime/trap-delete.mjs");
  const { allTraps } = await import(S + "adapter/trapped.mjs");
  const api = game.modules.get("darsh-loot").api;
  const L = key => game.i18n.localize("DLO." + key);
  const scene = game.scenes.get(args.scene);
  const carrier = () => (args.kind === "door") ? scene.walls.get(args.door) : scene.regions.get(args.chest).behaviors.find(b => b.type === "darsh-loot.container");
  const path = (args.kind === "door") ? "flags.darsh-loot.trap" : "system.trap";
  const canon = v => JSON.stringify(v, (k, x) => ((x && (typeof x === "object") && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  const raw = () => foundry.utils.deepClone(foundry.utils.getProperty(carrier()._source, path) ?? null);
  const write = data => carrier().update(Object.fromEntries(Object.entries(data).map(([k, v]) => [path + "." + k, v])));
  const menu = () => { canvas.tokens.releaseAll(); const ui5 = game.modules.get("dnd5e-combat").api.ui;
    return (args.kind === "door") ? ui5.doorMenu(args.door) : ui5.groundMenu({ x: 1050, y: 350 }); };
  const offers = () => { const labels = menu().map(e => e.label);
    return { create: labels.includes(L((args.kind === "door") ? "PlaceMenu.TrapDoor" : "PlaceMenu.TrapChest")), settings: labels.filter(l => [L("TrapMenu.Configure"), L("TrapMenu.ConfigureNoTrap")].includes(l)).length }; };
  const dialog = () => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.querySelector('button[data-action="open"]'));
  const closeEditors = async () => { for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); } };
  const erase = () => deleteTrapPlan(scene, planTrapDeletion(scene, { whole: [carrier().uuid] }));`;

const STATES = {
  armed: { armed: true, disarmed: false, triggeredAt: null, masked: false },
  "gone off": { armed: false, disarmed: false, triggeredAt: 5, masked: false },
  disarmed: { armed: false, disarmed: true, triggeredAt: null, masked: false },
  "out of play": { armed: true, disarmed: false, triggeredAt: null, masked: true },
  "found by the players": { armed: true, disarmed: false, triggeredAt: null, masked: false, "hidden.found": true, "source.hidden.found": true },
  unlocked: { armed: true, disarmed: false, triggeredAt: null, masked: false, linked: false },
  "locked, found and disarmed": { armed: false, disarmed: true, triggeredAt: null, masked: false, linked: true, "hidden.found": true }
};

export default {
  name: "loot — TRP-110: one trap at most on a door or a container",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, args: args ?? {}, waitMs: 30000 }))?.result;
    const setup = await ctx.call("run-script", { waitMs: 30000, code: `
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const scene = await Scene.create({ name: "DAS Loot — one trap (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: { "darsh-loot": { test: true } } });
      const door = foundry.utils.randomID(), chest = foundry.utils.randomID();
      await scene.createEmbeddedDocuments("Wall", [{ _id: door, c: [500, 300, 500, 400], door: 1 }], { keepId: true });
      await scene.createEmbeddedDocuments("Region", [{ _id: chest, name: "Test chest", shapes: [{ type: "rectangle", x: 1000, y: 300, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Chest" }] }], { keepId: true });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      return { previous, scene: scene.id, door, chest, viewed: canvas.scene?.id === scene.id };` }).then(r => r?.result);
    if ( !ctx.expect(!!setup?.viewed, `the test scene is ready (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      await dialog()?.close(); await closeEditors();
      const actors = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await scene.delete();
      await Actor.deleteDocuments(actors);
      const notes = game.messages.filter(m => (args.messages ?? []).includes(m.getFlag("darsh-loot", "trapRestore")?.id)).map(m => m.id);
      await ChatMessage.deleteDocuments(notes);
      return { actors: actors.length, notes: notes.length };`, setup));
    setup.messages = [];

    for ( const kind of ["door", "chest"] ) {
      const run = (code, extra) => gm(code, { ...setup, kind, ...extra });
      for ( const [name, state] of Object.entries(STATES) ) {
        const r = await run(`
          await write({ enabled: true, rearm: "never", disarmDc: 17, "hidden.dc": 18, "hidden.found": false, "hidden.enabled": true, ...args.state });
          const before = canon(raw()); const out = { menu: offers() };
          for ( const force of [false, true] ) {
            const pending = createAndOpen({ carrier: carrier(), force });
            const d = await until(dialog, 4000);
            const buttons = d ? [...d.element.querySelectorAll(".form-footer button, footer button")].map(b => b.dataset.action) : null;
            const button = d?.element.querySelector('button[data-action="' + (force ? "open" : "cancel") + '"]');
            button?.click();
            const made = d ? await pending : "no window";
            const opened = force ? !!(await until(() => TrapEditor.open.get(carrier().uuid)?.rendered, 5000)) : null;
            await closeEditors();
            out[force ? "forced" : "gesture"] = { buttons, made, opened };
          }
          out.api = await api.createTrap({ carrier: carrier() });
          out.same = canon(raw()) === before; out.traps = allTraps(scene).filter(h => h.doc.uuid === carrier().uuid).length;
          return out;`, { state });
        ctx.expect(r?.menu.settings === 1 && !r.menu.create, `${kind}, trap ${name}: its settings in the menu, no « Trap this … » (${JSON.stringify(r?.menu)})`);
        ctx.expect(r && r.gesture.made === null && r.forced.made === null && r.forced.opened && r.gesture.buttons?.includes("open") && !r.gesture.buttons.includes("replace"),
          `${kind}, trap ${name}: the gesture is refused with « Open its trap », even forced (${JSON.stringify([r?.gesture, r?.forced])})`);
        ctx.expect(r && r.api === null && r.same && r.traps === 1, `${kind}, trap ${name}: createTrap refused, the trap unchanged and alone (${JSON.stringify([r?.api, r?.same, r?.traps])})`);
      }

      const again = await run(`
        const first = raw(); const ids = [await erase()];
        const out = { menu: offers() };
        const made = await api.createTrap({ carrier: carrier() });
        out.made = made?.kind ?? null;
        await write({ disarmDc: 11 });
        const fresh = canon(raw());
        out.restore = await restoreTrap(ids[0]); out.kept = canon(raw()) === fresh;
        ids.push(await erase());
        out.restoredLater = await restoreTrap(ids[0]); out.dc = raw()?.disarmDc; out.enabled = raw()?.enabled; out.firstDc = first.disarmDc;
        return { ...out, ids };`);
      setup.messages.push(...(again?.ids ?? []));
      ctx.expect(again?.menu.create && !again.menu.settings && !!again.made, `${kind}: its trap deleted, « Trap this … » is back and makes one (${JSON.stringify(again)})`);
      ctx.expect(again?.restore === false && again.kept, `${kind}: « Restore the trap » does not overwrite the new one`);
      ctx.expect(again?.restoredLater === true && again.enabled === true && again.dc === again.firstDc, `${kind}: the new one deleted, « Restore the trap » gives the first one back`);
    }
  }
};
