/**
 * Lot 4d — Import / Export in the single trap window (TRP-42, TRP-43, TRP-94), GM side. On a temporary scene with a zone striking with a
 * DMG 2024 trap (when the premium module is active), an empty zone, a door and a zone striking with a hand-made actor:
 *  1. « Export » of the DMG zone: the file holds its settings and the DMG actor as a link only — no item text, no premium path, no
 *     state, no scene id;
 *  2. « Import » of that file (its DCs changed to values the DMG text does not give) into the empty zone, through the dialog: it lists
 *     what it sets; « Import » fills the window and writes nothing; « Save » writes the settings and the link, the zone keeps its own
 *     state (armed) and has no origin, and the file's DCs are still there after the active GM's reading of the actor (review §3);
 *  3. a link to a module that is not installed: the dialog lists it as missing, « Which trap? » stays empty;
 *  4. « Export » of the hand-made zone: the actor is in the file; the file is then crafted (ownership for all, another module's macro
 *     flag, an item of another type); importing it onto the door creates nothing before « Save », « Export » is refused meanwhile;
 *     « Save » creates a **new** actor (never the existing one by its id) in the « DAS · Traps » folder, without the crafted parts, and
 *     the door strikes with it;
 *  5. a file that is not a trap file: the dialog says so and « Import » stays greyed.
 * Restored: scene, actors (the imported one too), open windows, `URL.createObjectURL` and the anchors' `dispatchEvent` (the download is caught there).
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/trap-export.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page helpers: open the trap window, export (the download is caught), import a text through the dialog's file field. */
const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector('[data-application-part="footer"]')); await new Promise(r => setTimeout(r, 300)); return app; };
  const closed = app => until(() => !app.rendered, 4000);
  // foundry.utils is a read-only module namespace: the download is caught where saveDataToFile hands it to the browser.
  const exported = async app => {
    const make = URL.createObjectURL, send = HTMLAnchorElement.prototype.dispatchEvent;
    let blob = null, name = null;
    URL.createObjectURL = b => { blob = b; return make.call(URL, b); };
    HTMLAnchorElement.prototype.dispatchEvent = function(event) { if ( this.download ) { name = this.download; return true; } return send.call(this, event); };
    try { app.element.querySelector('[data-action="exportTrap"]').click(); await until(() => blob && name); }
    finally { URL.createObjectURL = make; HTMLAnchorElement.prototype.dispatchEvent = send; }
    return blob ? { data: await blob.text(), type: blob.type, name } : null;
  };
  const dialogOf = () => [...foundry.applications.instances.values()].find(a => a.element?.classList.contains("dlo-trap-import") && a.rendered);
  const importText = async (app, text, go=true) => {
    app.element.querySelector('[data-action="importTrap"]').click();
    const dialog = await until(dialogOf);
    if ( !dialog ) return { dialog: false };
    const input = dialog.element.querySelector('input[name="file"]');
    const dt = new DataTransfer();
    dt.items.add(new File([text], "trap.json", { type: "application/json" }));
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const button = dialog.element.querySelector('button[data-action="import"]');
    await until(() => dialog.element.querySelector(".dlo-import-summary")?.innerHTML);
    await new Promise(r => setTimeout(r, 200));
    const out = { dialog: true, summary: dialog.element.querySelector(".dlo-import-summary")?.textContent ?? "",
      set: [...dialog.element.querySelectorAll(".dlo-import-set li")].length,
      missing: [...dialog.element.querySelectorAll(".dlo-import-missing li")].map(li => li.textContent),
      disabled: button.disabled, raw: (dialog.element.textContent.match(/DLO\\.[A-Za-z_.]+/g) ?? []) };
    if ( go && !button.disabled ) button.click();
    else dialog.element.querySelector('button[data-action="cancel"]').click();
    await until(() => !dialogOf());
    await new Promise(r => setTimeout(r, 300));
    return out;
  };`;

export default {
  name: "loot — lot 4d: import and export a trap (link to a premium trap, hand-made actor in the file)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      // A DMG 2024 trap, by the pack index only (never its text).
      let dmg = null;
      for ( const pack of game.packs ) {
        if ( (pack.metadata.packageName !== "dnd-dungeon-masters-guide") || (pack.documentName !== "Actor") ) continue;
        const index = await pack.getIndex({ fields: ["system.details.type"] });
        const entry = index.find(e => (e.system?.details?.type?.value === "custom") && /^traps?$/i.test(String(e.system.details.type.custom ?? "").trim()));
        if ( entry ) { dmg = entry.uuid; break; }
      }
      const scene = await Scene.create({ name: "DAS Loot — trap export (test)", width: 1400, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, flags: TEST });
      const square = (x, y) => [{ type: "rectangle", x, y, width: 200, height: 200 }];
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 100, y: 100, width: 100, height: 100, texture: { src: "icons/svg/trap.svg" } }]);
      const own = await Actor.create({ name: "DAS hand-made trap (test)", type: "npc", img: "icons/svg/trap.svg", flags: TEST,
        items: [{ name: "Test darts", type: "weapon", system: { description: { value: "<p>Hand-made test text</p>" } } }] });
      const trap = (label, actor, extra={}) => ({ type: "darsh-loot.trap", system: { label, actor, disarmDc: 17, rearm: "time", delay: 10,
        hidden: { enabled: true, dc: 14, text: "A glint" }, armed: false, source: { uuid: tile.uuid, hidden: { enabled: true, dc: 12 } }, ...extra } });
      const [a, b, d] = await scene.createEmbeddedDocuments("Region", [
        { name: "DAS export A", shapes: square(200, 200), behaviors: [trap("Roof test", dmg)] },
        { name: "DAS export B", shapes: square(600, 200), behaviors: [{ type: "darsh-loot.trap", system: { label: "", armed: true } }] },
        { name: "DAS export D", shapes: square(200, 600), behaviors: [trap("Own darts", own.uuid)] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [900, 700, 1000, 700], door: 1, flags: { "darsh-loot": { trap: { enabled: true } } } }]);
      await scene.view();
      return { previous, scene: scene.id, dmg, own: own.id, ownUuid: own.uuid, a: a.behaviors.contents[0].uuid, b: b.behaviors.contents[0].uuid,
        d: d.behaviors.contents[0].uuid, door: door.uuid };`);
    if ( !ctx.expect(setup?.a, `scene with two trap zones, an empty zone and a door (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( ["TrapEditor", "DialogV2"].includes(app.constructor.name) ) await app.close();
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.own)?.delete();
      for ( const a of game.actors.filter(a => a.name === "DAS hand-made trap (test)") ) await a.delete();
      for ( const f of game.folders.filter(f => (f.type === "Actor") && ["DAS · Traps", "DAS · Pièges"].includes(f.name) && !f.contents.length) ) await f.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);
    if ( !setup.dmg ) ctx.log("the DMG 2024 module is not active in this world: parts 1–2 use no premium actor");

    // 1. Export the DMG zone.
    const one = await gm(`
      const app = await open(fromUuidSync(args.a));
      const file = await exported(app);
      await app.close();
      const json = JSON.parse(file?.data ?? "null");
      // A DMG actor's DCs are read into the zone by the active GM (applyTrapChecks): the file must hold the zone's values as they are.
      const z = fromUuidSync(args.a).system;
      const zone = { disarmDc: z.disarmDc, hiddenDc: z.hidden.dc, rearm: z.rearm, delay: z.delay, label: z.label };
      return { name: file?.name, type: file?.type, json, text: file?.data ?? "", zone };`, setup);
    ctx.log(`1: ${one?.name} ${one?.text?.length} chars, actor ${JSON.stringify(one?.json?.actor)}`);
    if ( !ctx.expect(one?.json?.format === "darsh-loot.trap" && one.json.version === 1, `« Export » downloads a trap file (${one?.name})`) ) return;
    const s = one.json.settings;
    const z = one.zone;
    ctx.expect(s.disarmDc === z.disarmDc && s.rearm === "time" && s.delay === 10 && s.hidden?.dc === z.hiddenDc && s.label === "Roof test",
      `the file holds the zone's settings (${JSON.stringify(s)} / zone ${JSON.stringify(z)})`);
    ctx.expect(!/"armed"|"disarmed"|"triggeredAt"|"found"|Scene\./.test(one.text), "no state and no scene id in the file");
    if ( setup.dmg ) {
      ctx.expect(one.json.actor?.link?.uuid === setup.dmg && one.json.actor.link.module === "dnd-dungeon-masters-guide" && !one.json.actor.data,
        "the DMG trap is a link only");
      ctx.expect(!/"description"|"items"|modules\/dnd-dungeon-masters-guide\//.test(one.text), "no premium text, item or image path in the file");
    }

    // 2. Import into the empty zone; nothing written before « Save »; DCs the DMG text does not give stay after « Save ».
    const crafted = JSON.parse(one.text);
    crafted.settings.disarmDc = 9;
    crafted.settings.hidden.dc = 23;
    const f = crafted.settings;
    const two = await gm(`
      const doc = fromUuidSync(args.b);
      const app = await open(doc);
      const dialog = await importText(app, args.text);
      const before = { disarmDc: doc.system.disarmDc, label: doc.system.label };
      const draft = { disarmDc: app.draft.disarmDc, actor: app.draft.actor, label: app.draft.label };
      await app.submit();
      await closed(app);
      await new Promise(r => setTimeout(r, 2000));   // the active GM reads the new actor's DCs (applyTrapChecks) after the write
      const s = doc.system;
      return { dialog, before, draft, checksFrom: doc.getFlag("darsh-loot", "checksFrom") ?? null, saved: { disarmDc: s.disarmDc, rearm: s.rearm, delay: s.delay, hiddenDc: s.hidden.dc, label: s.label,
        actor: s.actor, armed: s.armed, source: s.source.uuid, text: s.hidden.text } };`, { ...setup, text: JSON.stringify(crafted) });
    ctx.log(`2: ${JSON.stringify(two)}`);
    ctx.expect(two?.dialog?.dialog && two.dialog.set > 3 && !two.dialog.raw.length, `the dialog lists what it sets, translated (${two?.dialog?.set})`);
    ctx.expect(two?.before?.label === "" && two.draft.label === "Roof test" && two.draft.disarmDc === 9,
      "« Import » fills the window and writes nothing");
    ctx.expect(two?.saved?.disarmDc === 9 && two.saved.hiddenDc === 23,
      `the file's DCs win over the actor's text, 2 s after « Save » (${JSON.stringify(two?.saved)}, checks from ${two?.checksFrom})`);
    ctx.expect(two?.saved?.rearm === "time" && two.saved.delay === 10 && f.rearm === "time"
      && two.saved.label === "Roof test" && two.saved.text === "A glint", `« Save » writes the imported settings (${JSON.stringify(two?.saved)})`);
    ctx.expect(two?.saved?.armed === true && !two.saved.source, "the zone keeps its own state (armed) and gets no origin");
    if ( setup.dmg ) ctx.expect(two?.saved?.actor === setup.dmg, "the DMG link is found: « Which trap? » is the DMG trap");

    // 3. A link to a module that is not installed.
    const lost = JSON.parse(one.text);
    lost.actor = { link: { uuid: "Compendium.das-not-installed.traps.Actor.zzz", module: "das-not-installed", name: "Lost trap" } };
    const three = await gm(`
      const app = await open(fromUuidSync(args.b));
      const dialog = await importText(app, args.text);
      const out = { dialog, actor: app.draft.actor };
      await app.close();
      return out;`, { ...setup, text: JSON.stringify(lost) });
    ctx.log(`3: ${JSON.stringify(three)}`);
    ctx.expect(three?.dialog?.missing?.some(m => m.includes("Lost trap") && m.includes("das-not-installed")), "the missing trap is named, with its module");
    ctx.expect(three?.actor === null, "« Which trap? » stays empty");

    // 4. A hand-made actor travels in the file and is created at « Save ».
    const four = await gm(`
      const app = await open(fromUuidSync(args.d));
      const file = await exported(app);
      await app.close();
      const json = JSON.parse(file.data);
      // An untrusted file: its actor asks for the original's id, ownership for all, another module's macro, an item of another type.
      const crafted = structuredClone(json);
      Object.assign(crafted.actor.data, { _id: args.own, ownership: { default: 3 }, flags: { ...crafted.actor.data.flags, "midi-qol": { onUseMacroName: "evil" } } });
      crafted.actor.data.items.push({ name: "Crafted class", type: "class", system: {} });
      const count = game.actors.filter(a => a.name === "DAS hand-made trap (test)").length;
      const wall = fromUuidSync(args.door);
      const door = await open(wall);
      const dialog = await importText(door, JSON.stringify(crafted));
      const none = game.actors.filter(a => a.name === "DAS hand-made trap (test)").length === count;
      const pendingExport = await exported(door);
      await door.submit();
      await closed(door);
      const flag = wall.getFlag("darsh-loot", "trap");
      const actor = flag?.actor ? fromUuidSync(flag.actor) : null;
      return { data: !!json.actor?.data, name: json.actor?.data?.name, itemText: json.actor?.data?.items?.[0]?.system?.description?.value ?? "",
        dialog: dialog.summary, none, pendingExport: !!pendingExport, flagActor: flag?.actor, newId: !!actor && (actor.id !== args.own),
        original: !!game.actors.get(args.own), items: actor?.items.map(i => i.type) ?? [], folder: actor?.folder?.name ?? null,
        ownership: actor?.ownership?.default ?? null, midi: actor?.flags?.["midi-qol"]?.onUseMacroName ?? null, disarmDc: flag?.disarmDc };`, setup);
    ctx.log(`4: ${JSON.stringify(four)}`);
    ctx.expect(four?.data && four.name === "DAS hand-made trap (test)" && four.itemText.includes("Hand-made"), "the hand-made actor is in the file, whole");
    ctx.expect(four?.none, "nothing created before « Save »");
    ctx.expect(four?.pendingExport === false, "« Export » is refused while the imported actor waits for « Save »");
    ctx.expect(four?.newId && four.original && four.flagActor && (four.flagActor !== setup.ownUuid) && four.disarmDc === 17,
      `« Save » creates a new actor, never the existing one by its id, and the door strikes with it (${JSON.stringify(four)})`);
    ctx.expect(four?.folder === "DAS · Traps" || four?.folder === "DAS · Pièges", `the new actor sits in the « DAS · Traps » folder (${four?.folder})`);
    ctx.expect(four?.ownership !== 3 && four.midi === null && JSON.stringify(four.items) === '["weapon"]',
      `the crafted parts are not created: no ownership for all, no other module's macro, no item of another type (${JSON.stringify(four?.items)})`);

    // 5. Not a trap file.
    const five = await gm(`
      const app = await open(fromUuidSync(args.b));
      const dialog = await importText(app, JSON.stringify({ hello: 1 }), false);
      await app.close();
      return dialog;`, setup);
    ctx.expect(five?.disabled === true && five.summary.length > 0 && !five.raw.length, `a wrong file is refused in words (« ${five?.summary} »)`);
  }
};
