/**
 * Lot 4a-4 (TRP-71, TRP-41, TRP-42) — where the single trap window opens from, GM side. Rewritten for lot 4: the old trap forms of
 * the core's windows are gone. On a temporary scene with a trap zone (an origin tile), a container, a door and an NPC token:
 *  1. the door's window: only « Trapped » and « Trap… », no other trap field; « Trap… » with the box just ticked opens the trap window,
 *     whose « Save » writes `enabled`, the change made there and a new ambience image; the core's window, submitted, sends only the
 *     box (it has no image field any more: one writer per image, lot 4a review);
 *  2. the NPC token's and its prototype's windows: the same box and button in the Identity tab, nothing else of the trap;
 *  3. the container's window: Contents, Lock, Cache, then « Trap » with the box and « Trap… » only;
 *  4. the trap zone's behavior window and the GM menu's « Settings » open the trap window (one window per trap);
 *  5. « Edit on the scene » on the origin tile: the window steps aside, a « Done » bar shows; the tile moved, then « Cancel »: the tile
 *     is back where it was;
 *  6. the window closed by its cross in the middle of an edit: the tile and the zone are put back, the bar goes, no error;
 *  7. a number out of its bounds (disarm DC 41): the field is marked, « Save » refuses, nothing is written.
 * Restored: scene, actor, open windows.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/trap-settings-form.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const editors = () => [...foundry.applications.instances.values()].filter(a => a.constructor.name === "TrapEditor");
  const editorOf = uuid => until(() => editors().find(a => (a.carrier?.doc?.uuid === uuid) && a.rendered && a.element?.querySelector('[data-application-part="simple"]')));
  const raw = el => (el?.innerText ?? "").match(/DLO\\.[A-Za-z.]+/g) ?? [];
  const boxOf = async (app, cls) => {
    await app.render({ force: true });
    const fs = await until(() => app.element?.querySelector(cls));
    if ( !fs ) return null;
    return { fs, names: [...fs.querySelectorAll("[name]")].map(i => i.name), button: fs.querySelector(".dlo-trap-open"),
      box: fs.querySelector('[name="flags.darsh-loot.trap.enabled"]') };
  };`;

export default {
  name: "loot — lot 4a: the trap window opens from the door, token, container and behavior windows and the menu; edit on the scene",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — trap window entries (test)", width: 1400, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, flags: TEST });
      const square = (x, y, w=100, h=100) => [{ type: "rectangle", x, y, width: w, height: h }];
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 100, y: 100, width: 100, height: 100, texture: { src: "icons/svg/trap.svg" } }]);
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [zone, chest] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test trap zone", shapes: square(300, 300), behaviors: [{ type: "darsh-loot.trap", system: { label: "Darts", source: { uuid: tile.uuid } } }] },
        { name: "DAS test chest", shapes: square(800, 300), behaviors: [{ type: "darsh-loot.container", system: { label: "Bishop's chest" } }] }]),
        "DAS test trap zone", "DAS test chest");
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [600, 700, 700, 700], door: 1 }]);
      const actor = await Actor.create({ name: "DAS trap entries (test)", type: "npc", flags: TEST });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 1000, y: 600 }]);
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      return { previous, scene: scene.id, zone: zone.behaviors.contents[0].uuid, chest: chest.behaviors.contents[0].uuid, door: door.uuid,
        actor: actor.id, token: token.uuid, tile: tile.uuid };`);
    if ( !ctx.expect(setup?.zone, `scene with a trap zone, a container, a door and an NPC token (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      document.querySelector(".dlo-scene-edit-bar button")?.click();
      for ( const app of [...foundry.applications.instances.values()] ) {
        if ( ["WallConfig", "TokenConfig", "PrototypeTokenConfig", "TrapEditor"].includes(app.constructor.name)
          || app.options?.classes?.includes("dlo-trap-config") ) await app.close();
      }
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    // 1. The door.
    const door = await gm(`
      const wall = fromUuidSync(args.door);
      const app = wall.sheet;
      const b = await boxOf(app, ".dlo-wall-trap");
      if ( !b ) return { found: false };
      const out = { found: true, names: b.names, button: !!b.button, raw: raw(b.fs), legend: b.fs.querySelector("legend")?.innerText.trim() ?? "" };
      b.box.checked = true;
      b.button.click();
      const editor = await editorOf(args.door);
      out.opened = !!editor;
      out.draftEnabled = editor?.draft.enabled ?? null;
      out.imageFields = app.element.querySelectorAll('[name^="flags.darsh-loot.handout"]').length;
      if ( editor ) {
        for ( const [path, value] of [["disarmDc", "16"], ["handout.caption", "New caption"]] ) {
          const field = editor.element.querySelector('[data-draft="' + path + '"]');
          field.value = value;
          field.dispatchEvent(new Event("change", { bubbles: true }));
          await new Promise(r => setTimeout(r, 300));
        }
        editor.draft = { ...editor.draft, actor: "Actor.dasTestNoActor00" };   // a trap chosen: « Save » asks nothing (TRP-111)
        await editor.submit();
        await until(() => !editor.rendered, 4000);
      }
      out.afterEditor = wall.getFlag("darsh-loot", "trap") ?? null;
      await app.submit();
      await new Promise(r => setTimeout(r, 500));
      out.afterCore = wall.getFlag("darsh-loot", "trap") ?? null;
      out.caption = wall.getFlag("darsh-loot", "handout")?.caption ?? null;
      if ( app.rendered ) await app.close();
      return out;`, setup);
    ctx.log(`door: ${JSON.stringify(door)}`);
    if ( !ctx.expect(door?.found, "the door's window has the trap box") ) return;
    ctx.expect(door.names.length === 1 && door.button && !door.raw.length && door.legend.length > 0,
      `only « Trapped » and « Trap… », translated (${door.names}, « ${door.legend} »)`);
    ctx.expect(door.opened && door.draftEnabled === true, "« Trap… » with the box just ticked opens the trap window on a trap that is on");
    ctx.expect(door.afterEditor?.enabled === true && door.afterEditor.disarmDc === 16, `its « Save »: enabled and the DC (${JSON.stringify(door.afterEditor)})`);
    ctx.expect(door.afterCore?.enabled === true && door.afterCore.disarmDc === 16, `the core's window then keeps them (${JSON.stringify(door.afterCore)})`);
    ctx.expect(door.imageFields === 0 && door.caption === "New caption",
      `the image set in the trap window survives the door window's « Update » (fields in the door window: ${door.imageFields}, caption: ${door.caption})`);

    // 2. The NPC token and its prototype.
    const tokens = await gm(`
      const actor = game.actors.get(args.actor);
      const read = async app => {
        const b = await boxOf(app, ".dlo-token-trap");
        if ( !b ) { await app.close(); return { found: false }; }
        const out = { found: true, inIdentity: !!b.fs.closest('.tab[data-tab="identity"]'), names: b.names, checked: b.box?.checked ?? null,
          button: !!b.button, raw: raw(b.fs) };
        await app.close();
        return out;
      };
      const token = await read(fromUuidSync(args.token).sheet);
      const Proto = CONFIG.Token.prototypeSheetClass ?? foundry.applications.sheets.PrototypeTokenConfig;
      const prototype = Proto ? await read(new Proto({ prototype: actor.prototypeToken })) : { found: false, noClass: true };
      return { token, prototype };`, setup);
    ctx.log(`tokens: ${JSON.stringify(tokens)}`);
    for ( const [k, t] of Object.entries(tokens ?? { token: null, prototype: null }) ) {
      ctx.expect(t?.found && t.inIdentity && (t.names.length === 1) && t.button && (t.checked === false) && !t.raw.length,
        `${k}: « Trap » box and « Trap… » only, in the Identity tab (${JSON.stringify(t)})`);
    }

    // 3. The container.
    const chest = await gm(`
      const b = fromUuidSync(args.chest);
      const app = b.sheet;
      await app.render({ force: true });
      await until(() => app.element?.querySelector(".dlo-trap-open"));
      const el = app.element;
      const out = { legends: [...el.querySelectorAll("fieldset.dlo-trap-section > legend")].map(l => l.innerText.trim()),
        trapFields: [...el.querySelectorAll('[name^="system.trap."]')].map(i => i.name), button: !!el.querySelector(".dlo-trap-open"), raw: raw(el) };
      el.querySelector(".dlo-trap-open")?.click();
      out.opened = !!(await editorOf(args.chest));
      for ( const e of editors() ) await e.close();
      await app.close();
      return out;`, setup);
    ctx.log(`container: ${JSON.stringify(chest)}`);
    ctx.expect(chest?.legends?.length === 5 && JSON.stringify(chest.trapFields) === JSON.stringify(["system.trap.enabled"]) && chest.button && !chest.raw.length,
      `container: Contents, Lock, Cache, Trap, image; its trap is the box and « Trap… » (${JSON.stringify(chest)})`);
    ctx.expect(chest?.opened, "container: « Trap… » opens the trap window");

    // 4. The trap zone's behavior window and the menu.
    const zone = await gm(`
      const b = fromUuidSync(args.zone);
      await b.sheet.render(true);
      const fromSheet = await editorOf(args.zone);
      const out = { fromSheet: !!fromSheet, sheetDrawn: !!b.sheet.rendered };
      await fromSheet?.close();
      const { gmTrapEntries } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
      const entry = gmTrapEntries(b).find(e => e.icon === "fa-solid fa-gear");
      entry?.run();
      const fromMenu = await editorOf(args.zone);
      out.fromMenu = !!fromMenu;
      entry?.run();
      await new Promise(r => setTimeout(r, 300));
      out.windows = editors().filter(e => e.carrier.doc.uuid === args.zone).length;
      return out;`, setup);
    ctx.log(`zone: ${JSON.stringify(zone)}`);
    ctx.expect(zone?.fromSheet && !zone.sheetDrawn, "the « DAS · Trap » behavior's window is the trap window");
    ctx.expect(zone?.fromMenu && zone.windows === 1, "the menu's « Settings » opens it, one window per trap");

    // 5. Edit on the scene, then Cancel.
    const edit = await gm(`
      const editor = await editorOf(args.zone);
      if ( !editor ) return { opened: false };
      editor.changeTab("advanced", "view");
      await new Promise(r => setTimeout(r, 300));
      const button = editor.element.querySelector('[data-action="editOnScene"][data-uuid="' + args.tile + '"]');
      const out = { opened: true, button: !!button };
      if ( !button ) return out;
      const zoneRegion = fromUuidSync(args.zone).parent;
      const shapes = () => JSON.stringify(zoneRegion.toObject().shapes);
      const zoneBefore = shapes();
      button.click();
      const bar = await until(() => document.querySelector(".dlo-scene-edit-bar"));
      out.bar = !!bar;
      out.minimized = editor.minimized;
      out.controlled = fromUuidSync(args.tile).object?.controlled ?? false;
      await fromUuidSync(args.tile).update({ x: 400, y: 600 });
      bar?.querySelector("button")?.click();
      await until(() => !editor.minimized, 3000);
      out.moved = fromUuidSync(args.tile).x;
      out.layerBack = canvas.activeLayer?.options?.name ?? canvas.activeLayer?.constructor.name;
      out.zoneFollowed = shapes() !== zoneBefore;
      editor.element.querySelector('[data-action="cancel"]')?.click();
      await until(() => fromUuidSync(args.tile).x === 100, 4000);
      out.back = { x: fromUuidSync(args.tile).x, y: fromUuidSync(args.tile).y };
      out.closed = !editor.rendered;
      await until(() => shapes() === zoneBefore, 3000);
      out.zoneBack = shapes() === zoneBefore;
      return out;`, setup);
    ctx.log(`edit on the scene: ${JSON.stringify(edit)}`);
    if ( !ctx.expect(edit?.opened && edit.button, "« Edit on the scene » on the origin tile") ) return;
    ctx.expect(edit.bar && edit.minimized && edit.controlled, `the window steps aside, the tile is selected, « Done » shows (${JSON.stringify(edit)})`);
    ctx.expect(edit.moved === 400 && edit.closed && edit.back?.x === 100 && edit.back.y === 100, `« Cancel » puts the tile back (${JSON.stringify(edit.back)})`);
    ctx.expect(edit.zoneBack, `and the rest of the trap, which followed it as a block (followed: ${edit.zoneFollowed})`);

    // 6. The cross in the middle of an edit.
    const cross = await gm(`
      const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
      const editor = openTrapEditor(fromUuidSync(args.zone));
      await editorOf(args.zone);
      editor.changeTab("advanced", "view");
      await new Promise(r => setTimeout(r, 300));
      const zoneRegion = fromUuidSync(args.zone).parent;
      const shapes = () => JSON.stringify(zoneRegion.toObject().shapes);
      const zoneBefore = shapes();
      const errors = [];
      const onError = e => errors.push(String(e.reason?.message ?? e.message ?? e));
      window.addEventListener("unhandledrejection", onError);
      editor.element.querySelector('[data-action="editOnScene"][data-uuid="' + args.tile + '"]')?.click();
      const bar = await until(() => document.querySelector(".dlo-scene-edit-bar"));
      await fromUuidSync(args.tile).update({ x: 500, y: 500 });
      const moved = fromUuidSync(args.tile).x;
      await editor.close();
      await until(() => fromUuidSync(args.tile).x === 100, 4000);
      await until(() => shapes() === zoneBefore, 3000);
      await new Promise(r => setTimeout(r, 500));
      window.removeEventListener("unhandledrejection", onError);
      return { bar: !!bar, moved, back: fromUuidSync(args.tile).x, zoneBack: shapes() === zoneBefore,
        barGone: !document.querySelector(".dlo-scene-edit-bar"), closed: !editor.rendered, errors };`, setup);
    ctx.log(`cross: ${JSON.stringify(cross)}`);
    ctx.expect(cross?.bar && cross.moved === 500 && cross.back === 100 && cross.zoneBack,
      `closed by its cross during « Edit on the scene »: the tile and the zone are put back (${JSON.stringify(cross)})`);
    ctx.expect(cross?.barGone && cross.closed && !cross.errors.length, "the « Done » bar goes with the window, no error");

    // 7. A number out of its bounds.
    const bad = await gm(`
      const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
      const b = fromUuidSync(args.zone);
      const before = b.system.disarmDc;
      const editor = openTrapEditor(b);
      await editorOf(args.zone);
      const field = editor.element.querySelector('[data-draft="disarmDc"]');
      field.value = "41";
      field.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      const out = { marked: field.classList.contains("dlo-invalid"), message: field.validationMessage, draft: editor.draft.disarmDc, before };
      await editor.submit();
      await new Promise(r => setTimeout(r, 500));
      out.stillOpen = editor.rendered;
      out.after = fromUuidSync(args.zone).system.disarmDc;
      await editor.close();
      return out;`, setup);
    ctx.log(`bounds: ${JSON.stringify(bad)}`);
    ctx.expect(bad?.marked && bad.message && !bad.message.includes("DLO.") && bad.draft === bad.before,
      `a disarm DC of 41: the field is marked and says why, the draft keeps ${bad?.before} (${JSON.stringify(bad)})`);
    ctx.expect(bad?.stillOpen && bad.after === bad.before, "« Save » refuses: the window stays open, nothing written");
  }
};
