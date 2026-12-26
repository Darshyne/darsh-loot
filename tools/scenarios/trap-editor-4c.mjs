/**
 * Lot 4c — what the single trap window gains from lots 1a and 3 (apps/trap-editor-group.mjs, runtime/trap-editor-group.mjs). On a
 * temporary scene with a trap zone (trigger elsewhere, an origin tile), a trapped door and a trap actor:
 *  1. the door's window has no Lock / Unlock (TRP-69) but has the trash; the prototype's window has neither, nor « Disabled »; the
 *     door has no region and no image: « Edit the regions » and « Edit the image » are greyed with the reason (TRP-133);
 *  2. the zone's window: « Unlock » in the row of buttons at the top of the advanced view (TRP-133), written at once (`system.linked`), and back;
 *  3. « Disabled (out of play) » ticked puts the whole trap out of play at once (its regions hidden, the pill shown), unticked back;
 *  4. « Trap / Hazard » → hazard at once: one visible area, its settings kept in the memo; the simple view says « Which hazard? »
 *     with only « My own hazard »; « Disarmable » written at once, alone (the « once per turn » memory stays); an unsaved size makes
 *     the switch warn (« Stay » / « Switch anyway »); the unused trigger region is named; back to a trap: its settings given back;
 *  5. the banner: the origin tile's image is clicked, a new file chosen: the tile takes it at once, « Cancel » puts it back, « Save »
 *     keeps it, an image changed meanwhile by something else is left (TRP-93);
 *  6. the trash of the title bar opens lot 3a's confirmation; « Cancel »: nothing deleted, the window stays; « Delete »: the
 *     trap's regions are gone and the window closes.
 * Restored: scene, actor, open windows.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector('[data-application-part="simple"]')); await new Promise(r => setTimeout(r, 300)); return app; };
  const apply = async (app, key, value) => {
    const el = app.element.querySelector('[data-apply="' + key + '"]');
    if ( !el ) return false;
    if ( el.type === "checkbox" ) el.checked = value; else el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(r => setTimeout(r, 1200));
    return true;
  };
  const click = async (app, action, ms=1000) => { const b = app.element.querySelector('[data-action="' + action + '"]'); b?.click(); await new Promise(r => setTimeout(r, ms)); return !!b; };
  const tools = app => ["editRegions", "editImage"].map(a => { const b = app.element.querySelector('[data-action="' + a + '"]');
    return b ? { off: b.disabled, why: b.closest("[data-tooltip]")?.dataset.tooltip ?? "" } : null; });
  const pills = app => [...app.element.querySelectorAll(".dlo-trap-pill")].map(p => p.textContent.trim());
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a.options?.classes?.includes("dlo-trap-delete") && a.rendered);
  const closed = app => until(() => !app.rendered, 4000);
  const confirms = () => [...foundry.applications.instances.values()].filter(a => a.rendered
    && (a.options?.window?.title === game.i18n.localize("DLO.TrapEditor.Kind.Unsaved.Title")));
  const pickers = () => [...foundry.applications.instances.values()].filter(a => (a instanceof foundry.applications.apps.FilePicker) && a.rendered);
  const choose = async (app, src) => {
    app.element.querySelector('button[data-action="changeImage"]')?.click();
    const picker = await until(() => pickers()[0] ?? null);
    if ( !picker ) return false;
    await (picker.callback ?? picker.options?.callback)?.(src, picker);
    await picker.close();
    await new Promise(r => setTimeout(r, 800));
    return true;
  };`;

export default {
  name: "loot — lot 4c: the trap window's whole-trap part (lock, out of play, trap / hazard, trash)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — trap window 4c (test)", width: 1400, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const square = (x, y, w=100, h=100) => [{ type: "rectangle", x, y, width: w, height: h }];
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 100, y: 100, width: 100, height: 100, texture: { src: "icons/svg/trap.svg" } }]);
      const [slab] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test slab", shapes: square(600, 600) }]);
      const [zone] = await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test trap zone", shapes: square(200, 200, 300, 300), behaviors: [{ type: "darsh-loot.trap", name: "Darts", system: {
          label: "Darts", actor: "Actor.dasTestNoActor00", triggerRegion: slab.uuid, source: { uuid: tile.uuid, hidden: { enabled: true, dc: 12 } },
          hidden: { enabled: true, dc: 15 }, minSize: "med" } }] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [900, 700, 1000, 700], door: 1, flags: { "darsh-loot": { trap: { enabled: true } } } }]);
      const actor = await Actor.create({ name: "DAS trap window 4c (test)", type: "npc", flags: TEST,
        prototypeToken: { flags: { "darsh-loot": { trap: { enabled: true } } } } });
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      return { previous, scene: scene.id, zone: zone.behaviors.contents[0].uuid, region: zone.id, slab: slab.id, tile: tile.uuid,
        door: door.uuid, actor: actor.id };`);
    if ( !ctx.expect(setup?.zone, `scene with a trap zone, a door and a trap actor (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( app.constructor.name === "TrapEditor" ) await app.close();
      for ( const d of dialogs() ) await d.close();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    // 1. Door: no lock, a trash; prototype: none of the whole-trap controls.
    const carriers = await gm(`
      const door = await open(fromUuidSync(args.door));
      const out = { door: { lock: !!door.element.querySelector('[data-action="lock"]'), trash: !!door.element.querySelector('[data-action="deleteTrap"]'),
        masked: !!door.element.querySelector('[data-apply="masked"]'), pills: pills(door), tools: tools(door) },
        why: ["NoRegion", "NoImage"].map(k => game.i18n.localize("DLO.TrapEditor.SceneEdit." + k)) };
      await door.close();
      const proto = await open(game.actors.get(args.actor));
      out.proto = { lock: !!proto.element.querySelector('[data-action="lock"]'), trash: !!proto.element.querySelector('[data-action="deleteTrap"]'),
        masked: !!proto.element.querySelector('[data-apply="masked"]'), row: !!proto.element.querySelector(".dlo-trap-tools") };
      await proto.close();
      return out;`, setup);
    ctx.log(`carriers: ${JSON.stringify(carriers)}`);
    ctx.expect(carriers?.door && !carriers.door.lock && carriers.door.trash && carriers.door.masked,
      `door: no Lock / Unlock (TRP-69), the trash and « Disabled (out of play) » (${JSON.stringify(carriers?.door)})`);
    ctx.expect(carriers?.proto && !carriers.proto.lock && !carriers.proto.trash && !carriers.proto.masked, "prototype: no lock, trash or out of play");

    ctx.expect(carriers?.door?.tools?.every((t, i) => t?.off && t.why === carriers.why[i]),
      `door with no effect area: « Edit the regions » and « Edit the image » greyed, the reason in the tooltip (${JSON.stringify(carriers?.door?.tools)})`);
    ctx.expect(carriers?.proto?.row === false, "prototype: a model, no row of scene buttons");

    // 2. Lock / Unlock, written at once.
    const lock = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      const label = () => app.element.querySelector('[data-action="lock"]')?.textContent.trim() ?? "";
      const out = { before: doc.system.linked, label: label() };
      await click(app, "lock");
      out.after = doc.system.linked; out.labelAfter = label(); out.pills = pills(app);
      await click(app, "lock");
      out.back = doc.system.linked;
      await app.close();
      return out;`, setup);
    ctx.log(`lock: ${JSON.stringify(lock)}`);
    ctx.expect(lock?.before === true && lock.after === false && lock.back === true, `« Unlock » then « Lock », written at once (${JSON.stringify(lock)})`);
    ctx.expect(lock?.label !== lock?.labelAfter, "the button's word follows the state");

    // 3. Disabled (out of play), the whole trap, at once.
    const play = await gm(`
      const doc = fromUuidSync(args.zone);
      const scene = game.scenes.get(args.scene);
      const app = await open(doc);
      app.changeTab("advanced", "view");
      await apply(app, "masked", true);
      const out = { zone: scene.regions.get(args.region).hidden, slab: scene.regions.get(args.slab).hidden, pills: pills(app),
        box: app.element.querySelector('[data-apply="masked"]')?.checked };
      await apply(app, "masked", false);
      out.back = { zone: scene.regions.get(args.region).hidden, slab: scene.regions.get(args.slab).hidden };
      await app.close();
      return out;`, setup);
    ctx.log(`out of play: ${JSON.stringify(play)}`);
    ctx.expect(play?.zone === true && play.slab === true && play.box === true, `« Disabled (out of play) »: area and trigger hidden at once (${JSON.stringify(play)})`);
    ctx.expect(play?.back?.zone === false && play.back.slab === false, "unticked: put back in play");

    // 4. Trap → hazard → trap.
    const hz = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      app.changeTab("advanced", "view");
      const answer = async which => { const d = await until(() => confirms()[0] ?? null); d?.element.querySelector('button[data-action="' + which + '"]')?.click();
        await new Promise(r => setTimeout(r, 1500)); return !!d; };
      app.draft.minSize = "lg";   // an unsaved change the switch would write over
      await apply(app, "variant", "hazard");
      const warned = { asked: await answer("no"), variant: doc.system.variant, draftKept: app.draft.minSize === "lg",
        list: app.element.querySelector('[data-apply="variant"]')?.value };
      await apply(app, "variant", "hazard");
      warned.again = await answer("yes");
      const s = () => ({ variant: doc.system.variant, hidden: doc.system.hidden.enabled, trigger: doc.system.triggerRegion, minSize: doc.system.minSize,
        disarmable: doc.system.disarmable, memo: !!doc.getFlag("darsh-loot", "beforeHazard") });
      await doc.update({ "system.hazardHits": { "DAS-test": 1 } });
      const out = { warned, hazard: s(), draftVariant: app.draft.variant,
        stray: !!app.element.querySelector(".dlo-trap-kind .dlo-trap-warn-hint"),
        legend: (app.element.querySelector(".dlo-trap-which-box legend")?.textContent.trim() ?? "") === game.i18n.localize("DLO.TrapEditor.Which.LegendHazard"),
        dmgRadio: !!app.element.querySelector('input[name="dlo-which"][value="dmg"]'),
        disarmBox: !!app.element.querySelector('[data-apply="disarmable"]') };
      await apply(app, "disarmable", true);
      out.disarmable = doc.system.disarmable;
      out.hitsKept = doc.system.hazardHits?.["DAS-test"] === 1;
      await apply(app, "variant", "trap");
      out.trap = s();
      out.disarmBoxGone = !app.element.querySelector('[data-apply="disarmable"]');
      await app.close();
      return out;`, setup);
    ctx.log(`hazard: ${JSON.stringify(hz)}`);
    ctx.expect(hz?.warned?.asked && hz.warned.variant === "trap" && hz.warned.draftKept && hz.warned.list === "trap" && hz.warned.again,
      `an unsaved size: the switch warns; « Stay » keeps the trap and the draft, « Switch anyway » goes on (${JSON.stringify(hz?.warned)})`);
    ctx.expect(hz?.stray === true, "a hazard whose trigger region stays on the scene: the window says it is unused");
    ctx.expect(hz?.hitsKept === true, "« Disarmable » writes only that field: the hazard's « once per turn » memory stays");
    ctx.expect(hz?.hazard?.variant === "hazard" && hz.hazard.hidden === false && hz.hazard.trigger === null && hz.hazard.memo && hz.draftVariant === "hazard",
      `« Hazard »: one visible area, the trap's settings kept (${JSON.stringify(hz?.hazard)})`);
    ctx.expect(hz?.legend === true && !hz.dmgRadio, "a hazard: « Which hazard? », only « My own hazard » (TRP-74)");
    ctx.expect(hz?.disarmBox && hz.disarmable === true, "« Disarmable » shown for a hazard, written at once");
    ctx.expect(hz?.trap?.variant === "trap" && hz.trap.hidden === true && !!hz.trap.trigger && hz.trap.minSize === "med" && !hz.trap.memo && hz.disarmBoxGone,
      `back to a trap: detection, distant trigger and size given back (${JSON.stringify(hz?.trap)})`);

    // 5. The banner's image (TRP-93): the origin is a tile, a click opens the file picker; « Cancel » puts the image back, « Save » keeps it.
    const banner = await gm(`
      const doc = fromUuidSync(args.zone);
      const tile = fromUuidSync(args.tile);
      const out = { before: tile.texture.src };
      let app = await open(doc);
      out.clickable = !!app.element.querySelector('button[data-action="changeImage"]');
      out.picked = await choose(app, "icons/svg/skull.svg");
      out.changed = tile.texture.src;
      out.bannerShows = app.element.querySelector(".dlo-trap-ident img")?.getAttribute("src") ?? "";
      app.element.querySelector('[data-action="cancel"]')?.click();
      await closed(app);
      await new Promise(r => setTimeout(r, 1000));
      out.afterCancel = tile.texture.src;
      app = await open(doc);
      await choose(app, "icons/svg/skull.svg");
      await tile.update({ "texture.src": "icons/svg/door-closed.svg" });   // changed in play meanwhile: not the window's to undo
      await app.close();
      await closed(app);
      await new Promise(r => setTimeout(r, 1000));
      out.otherKept = tile.texture.src;
      app = await open(doc);
      await choose(app, "icons/svg/skull.svg");
      await app.submit();
      await closed(app);
      await new Promise(r => setTimeout(r, 800));
      out.afterSave = tile.texture.src;
      return out;`, setup);
    ctx.log(`banner: ${JSON.stringify(banner)}`);
    ctx.expect(banner?.clickable && banner.picked, "the origin tile's image in the banner opens the file picker");
    ctx.expect(banner?.changed === "icons/svg/skull.svg" && banner.bannerShows === "icons/svg/skull.svg", `the tile and the banner take the new image (${JSON.stringify(banner)})`);
    ctx.expect(banner?.afterCancel === banner?.before, "« Cancel » puts the old image back");
    ctx.expect(banner?.otherKept === "icons/svg/door-closed.svg", "an image changed since by something else is not put back");
    ctx.expect(banner?.afterSave === "icons/svg/skull.svg", "« Save » keeps the new image");

    // 6. The trash: lot 3a's confirmation; « Cancel » keeps everything, « Delete » deletes the trap and closes the window.
    const trash = await gm(`
      const doc = fromUuidSync(args.zone);
      const scene = game.scenes.get(args.scene);
      const app = await open(doc);
      const tileBefore = fromUuidSync(args.tile)?.texture.src;
      await choose(app, "icons/svg/fire.svg");
      const button = app.element.querySelector('.window-header [data-action="deleteTrap"]');
      const out = { inHeader: !!button };
      button?.click();
      let d = await until(() => dialogs()[0] ?? null);
      out.dialog = !!d;
      d?.element.querySelector('button[data-action="no"]')?.click();
      await until(() => !dialogs().length);
      await new Promise(r => setTimeout(r, 500));
      out.kept = scene.regions.has(args.region) && app.rendered;
      app.element.querySelector('.window-header [data-action="deleteTrap"]')?.click();
      d = await until(() => dialogs()[0] ?? null);
      d?.element.querySelector('button[data-action="yes"]')?.click();
      out.closed = !!(await closed(app));
      await new Promise(r => setTimeout(r, 1000));
      out.gone = !scene.regions.has(args.region) && !scene.regions.has(args.slab);
      const left = fromUuidSync(args.tile, { strict: false });
      out.tile = left ? left.texture.src : null;
      out.tileOk = !left || (left.texture.src === tileBefore);
      return out;`, setup);
    ctx.log(`trash: ${JSON.stringify(trash)}`);
    ctx.expect(trash?.inHeader && trash.dialog, "the trash in the title bar opens lot 3a's confirmation");
    ctx.expect(trash?.kept === true, "« Cancel »: nothing deleted, the window stays");
    ctx.expect(trash?.tileOk === true, `a tile left after the trash has its image from before the window (${JSON.stringify(trash)})`);
    ctx.expect(trash?.closed && trash.gone, `« Delete »: the trap's regions are gone, the window closes (${JSON.stringify(trash)})`);
  }
};
