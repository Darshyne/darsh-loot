/**
 * Lot 4c — what the single trap window gains from lots 1a and 3 (apps/trap-editor-group.mjs, runtime/trap-editor-group.mjs). On a
 * temporary scene with a trap zone (trigger elsewhere, an origin tile), a trapped door and a trap actor:
 *  1. the door's window has no Lock / Unlock (TRP-69) but has the trash; the prototype's window has neither, nor « Disabled »; the
 *     door has no region and no image: « Edit the regions » and « Edit the image » are greyed with the reason (TRP-133);
 *  2. the zone's window: « Unlock » in the row of buttons at the top of the advanced view (TRP-133), written at once (`system.linked`), and back;
 *  3. « Disabled (out of play) » ticked puts the whole trap out of play at once (its regions hidden, the pill shown), unticked back;
 *  4. (TRP-138) a trap's window offers no hazard and a hazard's no trap: the « Trap / Hazard » list is gone. A hazard's window has its own
 *     title, pill, pictogram and words, only the parts a hazard has, « Which hazard? » with only « My own hazard », and « Can be
 *     disarmed » in its disarming part, written at once, alone (the « once per turn » memory stays); a hazard an older version made from
 *     a trap opens as a hazard, with the origin it still has;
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
  name: "loot — lot 4c: the trap window's whole-trap part (lock, out of play, a hazard's own window, trash)",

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

    // 4. A trap and a hazard are two things (TRP-138): no switch in either window; a hazard's own words, parts and « Can be disarmed ».
    const hz = await gm(`
      const { hazardSet } = game.modules.get("darsh-loot").api.mcp;
      const level = scene => scene.levels.contents[0]?.id ?? null;
      const doc = fromUuidSync(args.zone);
      const scene = game.scenes.get(args.scene);
      const text = (app, tab) => app.element.querySelector('section[data-tab="' + tab + '"]')?.textContent ?? "";
      const lang = key => game.i18n.localize("DLO." + key);
      const switches = app => app.element.querySelectorAll('[data-apply="variant"], .dlo-trap-kind').length;
      const cards = app => [...app.element.querySelectorAll("fieldset[data-card]")].map(c => c.dataset.card).join();
      // The trap's window.
      let app = await open(doc);
      const out = { trap: { switches: switches(app), disarmable: !!app.element.querySelector('[data-apply="disarmable"]'), title: app.title, cards: cards(app) } };
      await app.close();
      // A hazard, made as one.
      const made = await game.modules.get("darsh-loot").api.createTrap({ hazard: true, scene, point: { x: 1150, y: 350 }, area: "one", level: level(scene), name: "Embers" });
      const b = made.behavior;
      await b.update({ "system.hazardHits": { "DAS-test": 1 } });
      app = await open(b);
      app.changeTab("advanced", "view");
      // Every text the GM reads, but the folder's own name and the DMG's « Trap or hazard » words of the import: none calls it a trap.
      const all = app.element.textContent.replaceAll(lang("SimpleTrap.NewHint"), "");
      const box = app.element.querySelector('[data-apply="disarmable"]');
      out.hazard = { switches: switches(app), title: app.title, wanted: game.i18n.format("DLO.HazardEditor.Title", { name: "Embers" }),
        pill: pills(app).includes(lang("HazardEditor.Pill")) || pills(app), icon: !!app.element.querySelector(".dlo-trap-pill .fa-biohazard"), cards: cards(app),
        chain: !!app.element.querySelector(".dlo-trap-chain"), tools: [...app.element.querySelectorAll(".dlo-trap-tools button")].map(x => x.dataset.action).join(),
        trapWords: all.match(/.{0,25}(pi[eè]ge|\\btrap).{0,25}/i)?.[0] ?? null,
        legend: (app.element.querySelector(".dlo-trap-which-box legend")?.textContent.trim() ?? "") === lang("TrapEditor.Which.LegendHazard"),
        dmgRadio: !!app.element.querySelector('input[name="dlo-which"][value="dmg"]'), inArming: !!box?.closest(".dlo-part-arming"),
        activation: !!app.element.querySelector('fieldset[data-card="area"] [data-draft="activation"]'),
        layout: app.element.querySelector('[data-action="areaLayout"][aria-pressed="true"]')?.dataset.layout ?? null };
      await apply(app, "disarmable", true);
      out.disarmable = b.system.disarmable;
      out.hitsKept = b.system.hazardHits?.["DAS-test"] === 1;
      await app.close();
      await scene.deleteEmbeddedDocuments("Region", [made.effect.id], { dloTrapDelete: true });
      // A trap an older version made a hazard: it opens as a hazard, with the origin it still has; its former settings stay, unused.
      await hazardSet({ uuid: doc.uuid });
      app = await open(doc);
      app.changeTab("advanced", "view");
      out.older = { cards: cards(app), switches: switches(app), lock: !!app.element.querySelector('[data-action="lock"]'), image: !!app.element.querySelector('[data-action="editImage"]'),
        memo: !!doc.getFlag("darsh-loot", "beforeHazard") };
      await app.close();
      await hazardSet({ uuid: doc.uuid, hazard: false });
      out.back = { variant: doc.system.variant, minSize: doc.system.minSize, trigger: !!doc.system.triggerRegion };
      return out;`, setup);
    ctx.log(`hazard: ${JSON.stringify(hz)}`);
    const h = hz?.hazard;
    ctx.expect(hz?.trap?.switches === 0 && !hz.trap.disarmable && hz.trap.cards === "trigger,origin,area", `a trap's window: no « Trap / Hazard » list, no « Can be disarmed », its three parts (${JSON.stringify(hz?.trap)})`);
    ctx.expect(h?.switches === 0 && h.title === h.wanted && h.pill === true && h.icon, `a hazard's window: no list either, « Hazard — … », its own pill and pictogram (${JSON.stringify(h)})`);
    ctx.expect(h?.cards === "area" && !h.chain && h.tools === "editRegions" && h.activation, `only the parts a hazard has: its area, one button for the scene (${h?.cards}; ${h?.tools})`);
    ctx.expect(h && h.trapWords === null, `no text calls it a trap (${h?.trapWords})`);
    ctx.expect(h?.legend === true && !h.dmgRadio, "a hazard: « Which hazard? », only « My own hazard » (TRP-74)");
    ctx.expect(h?.layout === "area3", `its layout is known from the start (${h?.layout})`);
    ctx.expect(h?.inArming && hz.disarmable === true, "« Can be disarmed » is in the disarming part, written at once");
    ctx.expect(hz?.hitsKept === true, "« Can be disarmed » writes only that field: the hazard's « once per turn » memory stays");
    ctx.expect(hz?.older?.cards === "origin,area" && hz.older.switches === 0 && hz.older.lock && hz.older.image && hz.older.memo,
      `a hazard an older version made from a trap: it stays one, with the origin it had, its kept settings unused (${JSON.stringify(hz?.older)})`);
    ctx.expect(hz?.back?.variant === "trap" && hz.back.minSize === "med" && hz.back.trigger, `(the zone given back for the next steps: ${JSON.stringify(hz?.back)})`);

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
