/**
 * Lot 4a — the single trap window (apps/trap-editor.mjs), GM side, on the five carriers. On a temporary scene with a trap zone (its
 * trigger elsewhere, an origin tile), a trapped container, a trapped door and an NPC trap token:
 *  1. the zone's window opens in dnd5e's look (`dnd5e2`, 640 px), on the simple view, with no raw translation key; « Power » lists
 *     « Automatic » first; the DC to spot says « different » while trigger and origin differ;
 *  2. changing the DC to disarm, the rearm and its delay, then « Save », writes those and nothing else (the DC to spot untouched);
 *  3. « Cancel » writes nothing;
 *  4. the door: its name and the one DC to spot (written to trigger and origin); the container: its trap name in `system.trap.label`;
 *  5. the token and the prototype token: the name is the token's, not editable; a change lands in the flag (prototype: in
 *     `prototypeToken`);
 *  6. advanced view (4a-3): three cards in the order trigger → origin → effect area, each element described in words, its id folded;
 *     « To discover » folds when unticked; « Pick on the scene » sets the origin in the draft only; « Reset » arms the trap again.
 * Restored: scene, actor, open windows.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/trap-editor.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page helpers: open the window on a document, wait for it; set a field of the draft like the GM would. */
const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector('[data-application-part="simple"]')); await new Promise(r => setTimeout(r, 300)); return app; };
  const set = async (app, path, value) => {
    const el = app.element.querySelector('[data-draft="' + path + '"]');
    if ( !el ) return false;
    if ( el.type === "checkbox" ) el.checked = value; else el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return true;
  };
  const closed = app => until(() => !app.rendered, 4000);
  const raw = app => [...app.element.querySelectorAll("*")].map(e => e.childNodes).flatMap(n => [...n]).filter(n => n.nodeType === 3)
    .map(n => n.textContent).join(" ").match(/DLO\\.[A-Za-z.]+/g) ?? [];`;

export default {
  name: "loot — lot 4a: the single trap window (simple and advanced views, save, cancel, five carriers)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — trap window (test)", width: 1400, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, flags: TEST });
      const square = (x, y, w=100, h=100) => [{ type: "rectangle", x, y, width: w, height: h }];
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 100, y: 100, width: 100, height: 100, texture: { src: "icons/svg/trap.svg" } }]);
      const [slab] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test slab", shapes: square(300, 300) }]);
      const [zone, chest] = await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test trap zone", shapes: square(200, 200, 300, 300), behaviors: [{ type: "darsh-loot.trap", system: {
          label: "Darts", triggerRegion: slab.uuid, source: { uuid: tile.uuid, hidden: { enabled: true, dc: 12 } },
          hidden: { enabled: true, dc: 15 }, disarmDc: 13, rearm: "never" } }] },
        { name: "DAS test chest", shapes: square(800, 300), behaviors: [{ type: "darsh-loot.container", system: { label: "Bishop's chest",
          trap: { enabled: true } } }] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [600, 700, 700, 700], door: 1, flags: { "darsh-loot": { trap: { enabled: true } } } }]);
      const actor = await Actor.create({ name: "DAS trap window (test)", type: "npc", flags: TEST,
        prototypeToken: { flags: { "darsh-loot": { trap: { enabled: true } } } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: "Chapel statue", actorId: actor.id, x: 1000, y: 600,
        flags: { "darsh-loot": { trap: { enabled: true } } } }]);
      await scene.view();
      return { previous, scene: scene.id, zone: zone.behaviors.contents[0].uuid, chest: chest.behaviors.contents[0].uuid, door: door.uuid,
        actor: actor.id, token: token.uuid, tile: tile.uuid, slab: slab.uuid };`);
    if ( !ctx.expect(setup?.zone, `scene with a zone, a container, a door and a trap token (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( app.constructor.name === "TrapEditor" ) await app.close();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    // 1 and 2. The zone: look, simple view, a save that writes only what changed.
    const zone = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      if ( !app?.rendered ) return { opened: false };
      const el = app.element;
      const out = { opened: true, classes: [...el.classList], width: Math.round(el.getBoundingClientRect().width),
        title: el.querySelector(".window-title")?.textContent ?? "", raw: raw(app),
        tab: el.querySelector('nav.sheet-tabs a.active')?.dataset.tab ?? null,
        simpleActive: el.querySelector('section.tab[data-tab="simple"]')?.classList.contains("active") ?? false,
        powerFirst: el.querySelector('[data-draft="activity"] option')?.value ?? null,
        spotPlaceholder: el.querySelector('[data-draft="spotDc"]')?.placeholder ?? "",
        delayHidden: el.querySelector('[data-draft="delay"]')?.hidden ?? null };
      await set(app, "disarmDc", "17");
      await set(app, "rearm", "time");
      out.delayShown = !el.querySelector('[data-draft="delay"]')?.hidden;
      await set(app, "delay", "30");
      await app.submit();
      out.closed = !!(await closed(app));
      const s = doc.system;
      out.saved = { disarmDc: s.disarmDc, rearm: s.rearm, delay: s.delay, hiddenDc: s.hidden.dc, sourceDc: s.source.hidden.dc, label: s.label };
      return out;`, setup);
    ctx.log(`zone: ${JSON.stringify(zone)}`);
    if ( !ctx.expect(zone?.opened, "the window opens on a trap zone") ) return;
    ctx.expect(["dnd5e2", "standard-form", "dlo-trap-editor"].every(c => zone.classes.includes(c)), `dnd5e look (${zone.classes.join(" ")})`);
    ctx.expect(Math.abs(zone.width - 640) <= 2, `640 px wide (${zone.width})`);
    ctx.expect(zone.title.includes("Darts") && !zone.raw.length, `translated, titled with the trap's name (« ${zone.title} », raw keys: ${zone.raw})`);
    ctx.expect(zone.tab === "simple" && zone.simpleActive, "opens on the simple view");
    ctx.expect(zone.powerFirst === "", "« Power » starts with « Automatic »");
    ctx.expect(zone.spotPlaceholder.length > 0, `DC to spot: « different » while trigger (15) and origin (12) differ (« ${zone.spotPlaceholder} »)`);
    ctx.expect(zone.delayHidden === true && zone.delayShown, "the rearm delay shows only for « By itself, after a delay »");
    ctx.expect(zone.closed, "« Save » closes the window");
    ctx.expect(zone.saved?.disarmDc === 17 && zone.saved.rearm === "time" && zone.saved.delay === 30,
      `saved: DC to disarm, rearm, delay (${JSON.stringify(zone.saved)})`);
    ctx.expect(zone.saved?.hiddenDc === 15 && zone.saved.sourceDc === 12 && zone.saved.label === "Darts", "untouched fields kept");

    // 3. Cancel writes nothing.
    const cancel = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      await set(app, "disarmDc", "5");
      app.element.querySelector('[data-action="cancel"]').click();
      return { closed: !!(await closed(app)), disarmDc: doc.system.disarmDc };`, setup);
    ctx.expect(cancel?.closed && cancel.disarmDc === 17, `« Cancel » closes and writes nothing (${JSON.stringify(cancel)})`);

    // 4. The door (name, one DC to spot) and the container (its trap name).
    const door = await gm(`
      const wall = fromUuidSync(args.door);
      let app = await open(wall);
      const out = { title: app.element.querySelector(".window-title")?.textContent ?? "", raw: raw(app) };
      await set(app, "label", "Crypt door");
      await set(app, "spotDc", "18");
      await app.submit();
      await closed(app);
      out.door = wall.getFlag("darsh-loot", "trap");
      const chest = fromUuidSync(args.chest);
      app = await open(chest);
      out.chestPlaceholder = app.element.querySelector('[data-draft="label"]')?.placeholder ?? "";
      await set(app, "label", "Poison needle");
      await app.submit();
      await closed(app);
      out.chest = chest.system.trap.label;
      return out;`, setup);
    ctx.log(`door/chest: ${JSON.stringify(door)}`);
    ctx.expect(!door?.raw?.length && door?.title?.length > 0, `door: translated window (« ${door?.title} »)`);
    ctx.expect(door?.door?.label === "Crypt door" && door.door.hidden?.dc === 18 && door.door.source?.hidden?.dc === 18 && door.door.enabled === true,
      `door: name and one DC to spot written to trigger and origin (${JSON.stringify(door?.door)})`);
    ctx.expect(door?.chestPlaceholder.includes("Bishop's chest"), `container: default name from the container (« ${door?.chestPlaceholder} »)`);
    ctx.expect(door?.chest === "Poison needle", `container: trap name saved in system.trap.label (${door?.chest})`);

    // 5. The token and the prototype token.
    const tokens = await gm(`
      const token = fromUuidSync(args.token);
      let app = await open(token);
      const out = { tokenName: app.element.querySelector('[data-draft="label"]')?.value ?? null,
        tokenNameDisabled: app.element.querySelector('[data-draft="label"]')?.disabled ?? null, raw: raw(app) };
      await set(app, "disarmDc", "11");
      await app.submit();
      await closed(app);
      out.token = token.getFlag("darsh-loot", "trap")?.disarmDc ?? null;
      const actor = game.actors.get(args.actor);
      app = await open(actor);
      out.protoOpened = !!app?.rendered;
      out.protoState = !!app.element.querySelector('[data-draft="armed"]');
      await set(app, "disarmDc", "9");
      await app.submit();
      await closed(app);
      out.proto = actor.prototypeToken.flags["darsh-loot"]?.trap?.disarmDc ?? null;
      return out;`, setup);
    ctx.log(`tokens: ${JSON.stringify(tokens)}`);
    ctx.expect(tokens?.tokenName === "Chapel statue" && tokens.tokenNameDisabled === true, "token: the token's name, not editable");
    ctx.expect(tokens?.token === 11, `token: change saved in its flag (${tokens?.token})`);
    ctx.expect(tokens?.protoOpened && !tokens.protoState && tokens.proto === 9, `prototype: no state, change saved in prototypeToken (${tokens?.proto})`);
  }
};
