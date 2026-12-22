/**
 * Lot 4a — the single trap window (apps/trap-editor.mjs), GM side, on the five carriers. On a temporary scene with a trap zone (its
 * trigger elsewhere, an origin tile), a trapped container, a trapped door and an NPC trap token:
 *  1. the zone's window opens in dnd5e's look (`dnd5e2`, 640 px), on the simple view, with no raw translation key; « Power » lists
 *     « Automatic » first; the DC to spot says « different » while trigger and origin differ;
 *  2. changing the DC to disarm, the rearm and its delay, then « Save », writes those and nothing else (the DC to spot untouched);
 *  3. « Cancel » writes nothing;
 *  4. the door (no origin): its name and the one DC to spot, written to the trigger only (an origin's DC is written only when the trap
 *     has an origin — lot 4a review); the container: its trap name in `system.trap.label`;
 *  5. the token and the prototype token: the name is the token's, not editable; a change lands in the flag (prototype: in
 *     `prototypeToken`);
 *  6. advanced view (4a-3): three cards in the order trigger → origin → effect area, each element described in words, its id folded;
 *     « To discover » folds when unticked; « Pick on the scene » sets the origin in the draft only; « Reset » arms the trap again;
 *  7. lot 3e: an Arcana trap (disarm check and both finding skills Arcana) opens with Arcana shown everywhere, a save of another field
 *     keeps it untouched, and it can be switched back to thieves' tools;
 *  8. lot 3d: a hazard zone opens with nothing to discover and nothing to rearm; « Save » untouched writes nothing; saving the disarm DC
 *     keeps `variant`, `disarmable`, `hazardHits`, the `beforeHazard` memo, and its hidden state off; one area only: no distant
 *     trigger to pick or clear, no creature size.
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
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [zone, chest] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test trap zone", shapes: square(200, 200, 300, 300), behaviors: [{ type: "darsh-loot.trap", system: {
          label: "Darts", actor: "Actor.dasTestNoActor00", triggerRegion: slab.uuid, source: { uuid: tile.uuid, hidden: { enabled: true, dc: 12 } },
          hidden: { enabled: true, dc: 15 }, disarmDc: 13, rearm: "never" } }] },
        { name: "DAS test chest", shapes: square(800, 300), behaviors: [{ type: "darsh-loot.container", system: { label: "Bishop's chest",
          trap: { enabled: true, actor: "Actor.dasTestNoActor00", minSize: "lg" } } }] }]),
        "DAS test trap zone", "DAS test chest");
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [600, 700, 700, 700], door: 1, flags: { "darsh-loot": { trap: { enabled: true, actor: "Actor.dasTestNoActor00", minSize: "lg" } } } }]);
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
      const size = () => [!!app.element.querySelector('[data-draft="minSize"]'), !!app.element.querySelector('[data-draft="failure"]')];
      const out = { title: app.element.querySelector(".window-title")?.textContent ?? "", raw: raw(app), doorSize: size() };
      await set(app, "label", "Crypt door");
      await set(app, "spotDc", "18");
      await app.submit();
      await closed(app);
      out.door = wall.getFlag("darsh-loot", "trap");
      const chest = fromUuidSync(args.chest);
      app = await open(chest);
      out.chestSize = size();
      out.chestPlaceholder = app.element.querySelector('[data-draft="label"]')?.placeholder ?? "";
      await set(app, "label", "Poison needle");
      await app.submit();
      await closed(app);
      out.chest = chest.system.trap.label;
      out.kept = [out.door.minSize, chest.system.trap.minSize];
      app = await open(fromUuidSync(args.zone));
      out.zoneSize = size();
      await app.close();
      return out;`, setup);
    ctx.log(`door/chest: ${JSON.stringify(door)}`);
    // TRP-22: the smallest size is for what one steps on. Each pair: that field, another one of the advanced view.
    const sizes = JSON.stringify([door?.doorSize, door?.chestSize, door?.zoneSize]);
    ctx.expect(sizes === "[[false,true],[false,true],[true,true]]" && door.kept.join() === "lg,lg",
      `door and container: no smallest size, the stored one kept after « Save »; a zone still has it (${sizes}, ${door?.kept})`);
    ctx.expect(!door?.raw?.length && door?.title?.length > 0, `door: translated window (« ${door?.title} »)`);
    ctx.expect(door?.door?.label === "Crypt door" && door.door.hidden?.dc === 18 && door.door.source?.hidden?.dc === undefined && door.door.enabled === true,
      `door: name and one DC to spot written to the trigger, nothing to an origin it does not have (${JSON.stringify(door?.door)})`);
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

    // 6. The advanced view (4a-3): the cards in words, folding, « Pick on the scene » into the draft only, « Reset ».
    const adv = await gm(`
      const doc = fromUuidSync(args.zone);
      await doc.update({ "system.armed": false, "system.triggeredAt": game.time.worldTime });
      const app = await open(doc);
      if ( !app?.rendered ) return { opened: false };
      app.changeTab("advanced", "view");
      await new Promise(r => setTimeout(r, 300));
      const el = app.element;
      const text = card => el.querySelector('fieldset[data-card="' + card + '"] .dlo-trap-what')?.textContent.replace(/\\s+/g, " ").trim() ?? "";
      const out = { opened: true, raw: raw(app), order: [...el.querySelectorAll("fieldset[data-card]")].map(f => f.dataset.card),
        active: el.querySelector('section.tab[data-tab="advanced"]')?.classList.contains("active") ?? false,
        trigger: text("trigger"), origin: text("origin"), oneCell: game.i18n.localize("DLO.TrapEditor.Element.OneCell"),
        idFolded: el.querySelector('fieldset[data-card="trigger"] details.dlo-trap-id')?.open === false,
        idCode: el.querySelector('fieldset[data-card="trigger"] details.dlo-trap-id code')?.textContent ?? "",
        armedBox: el.querySelector('[data-draft="armed"]')?.checked ?? null,
        last: el.querySelector('[data-action="reset"]')?.closest("fieldset")?.querySelector('input[readonly]')?.value ?? "" };
      await set(app, "hidden.enabled", false);
      out.folded = el.querySelector('[data-fold="hidden.enabled"]')?.hidden === true;
      await set(app, "hidden.enabled", true);
      out.unfolded = el.querySelector('[data-fold="hidden.enabled"]')?.hidden === false;
      el.querySelector('[data-action="clearElement"][data-path="source.uuid"]')?.click();
      await new Promise(r => setTimeout(r, 400));
      out.cleared = app.draft.source.uuid === null;
      out.noOrigin = app.element.querySelector('fieldset[data-card="origin"] .dlo-trap-what')?.textContent.includes(game.i18n.localize("DLO.TrapEditor.Element.NoOrigin")) ?? false;
      app.element.querySelector('[data-action="pick"][data-path="source.uuid"]')?.click();
      await new Promise(r => setTimeout(r, 400));
      const at = canvas.clientCoordinatesFromCanvas({ x: 350, y: 350 });
      canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: at.x, clientY: at.y, button: 0 }));
      await until(() => app.draft.source.uuid, 3000);
      await new Promise(r => setTimeout(r, 400));
      out.picked = app.draft.source.uuid;
      out.docOrigin = doc.system.source.uuid;
      app.element.querySelector('[data-action="reset"]')?.click();
      await until(() => doc.system.armed, 3000);
      await new Promise(r => setTimeout(r, 400));
      out.resetDoc = { armed: doc.system.armed, triggeredAt: doc.system.triggeredAt ?? null };
      out.resetDraft = app.draft.armed;
      await set(app, "initiative", "15");
      await app.submit();
      out.closed = !!(await closed(app));
      out.after = { armed: doc.system.armed, initiative: doc.system.initiative, origin: doc.system.source.uuid };
      return out;`, setup);
    ctx.log(`advanced: ${JSON.stringify(adv)}`);
    if ( !ctx.expect(adv?.opened && adv.active, "advanced view opens") ) return;
    ctx.expect(adv.order.join(",") === "trigger,origin,area", `cards in the order of events (${adv.order})`);
    ctx.expect(!adv.raw.length, `advanced view translated (raw keys: ${adv.raw})`);
    ctx.expect(adv.trigger.includes("DAS test slab") && !adv.trigger.includes("«") && adv.trigger.includes(adv.oneCell), `trigger in words (« ${adv.trigger} »)`);
    ctx.expect(adv.origin.includes(adv.oneCell), `origin in words (« ${adv.origin} »)`);
    ctx.expect(adv.idFolded && adv.idCode === setup.slab, "the id is folded and holds the trigger's UUID");
    ctx.expect(adv.armedBox === false && adv.last.length > 0, `state shown: not armed, last went off (« ${adv.last} »)`);
    ctx.expect(adv.folded && adv.unfolded, "« To discover » folds while unticked");
    ctx.expect(adv.cleared && adv.noOrigin, "« None » empties the origin in the draft");
    ctx.expect(adv.picked === setup.slab && adv.docOrigin === setup.tile, `« Pick on the scene » sets the draft only (${adv.picked})`);
    ctx.expect(adv.resetDoc?.armed === true && adv.resetDoc.triggeredAt === null && adv.resetDraft === true, `« Reset » written at once (${JSON.stringify(adv.resetDoc)})`);
    ctx.expect(adv.closed && adv.after?.armed === true && adv.after.initiative === 15 && adv.after.origin === setup.slab,
      `« Save » after a reset keeps it armed, writes the rest (${JSON.stringify(adv.after)})`);

    // 7. An Arcana trap (lot 3e).
    const arc = await gm(`
      const zone = fromUuidSync(args.zone);
      const [b] = await zone.parent.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Glyph", system: {
        label: "Glyph", actor: "Actor.dasTestNoActor00", disarmCheck: "arc", hidden: { enabled: true, skill: "arc" }, source: { uuid: args.tile, hidden: { enabled: true, skill: "arc" } } } }]);
      let app = await open(b);
      app.changeTab("advanced", "view");
      await new Promise(r => setTimeout(r, 300));
      const el = app.element;
      const shown = sel => { const s = el.querySelector(sel); return s ? { value: s.value, text: s.selectedOptions?.[0]?.innerText.trim() } : null; };
      const out = { check: shown('[data-draft="disarmCheck"]'), skill: shown('[data-draft="hidden.skill"]'), originSkill: shown('[data-draft="source.hidden.skill"]'),
        hint: el.querySelector('[data-draft="disarmDc"]')?.closest(".form-group")?.querySelector(".hint")?.innerText.trim() ?? "", raw: raw(app) };
      await set(app, "initiative", "12");
      await app.submit();
      await closed(app);
      out.afterOther = { check: b.system.disarmCheck, skill: b.system.hidden.skill, originSkill: b.system.source.hidden.skill, initiative: b.system.initiative };
      app = await open(b);
      app.changeTab("advanced", "view");
      await new Promise(r => setTimeout(r, 300));
      await set(app, "disarmCheck", "thief");
      out.simpleHint = app.element.querySelector('[data-application-part="simple"] [data-draft="disarmDc"]')?.closest(".form-group")?.querySelector(".hint")?.innerText.trim() ?? "";
      await app.submit();
      await closed(app);
      out.back = b.system.disarmCheck;
      return out;`, { ...setup, tile: setup.tile });
    ctx.log(`arcana: ${JSON.stringify(arc)}`);
    ctx.expect(arc?.check?.value === "arc" && arc.skill?.value === "arc" && arc.originSkill?.value === "arc" && !arc.raw.length,
      `an Arcana trap shows Arcana for disarming and for finding trigger and origin (${JSON.stringify(arc)})`);
    ctx.expect(arc?.afterOther?.check === "arc" && arc.afterOther.skill === "arc" && arc.afterOther.originSkill === "arc" && arc.afterOther.initiative === 12,
      `saving another field keeps Arcana untouched (${JSON.stringify(arc?.afterOther)})`);
    ctx.expect(arc?.back === "thief", `switched back to thieves' tools and saved (${arc?.back}; simple view hint « ${arc?.simpleHint} »)`);

    // 8. A hazard (lot 3d).
    const hz = await gm(`
      const zone = fromUuidSync(args.zone);
      const hits = { turn: "c.1.2", ids: ["x"] };
      const [b] = await zone.parent.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.trap", name: "Embers", system: {
        label: "Embers", actor: "Actor.dasTestNoActor00", variant: "hazard", disarmable: true, hazardHits: hits, minSize: "tiny", hidden: { enabled: false, found: true } },
        flags: { "darsh-loot": { beforeHazard: { hiddenEnabled: true, hiddenFound: false } } } }]);
      await new Promise(r => setTimeout(r, 500));
      const state = () => ({ variant: b.system.variant, disarmable: b.system.disarmable, hits: b.system.hazardHits, hidden: b.system.hidden.enabled,
        memo: b.getFlag("darsh-loot", "beforeHazard") ?? null, disarmDc: b.system.disarmDc });
      const start = state();
      let writes = 0;
      const id = Hooks.on("updateRegionBehavior", doc => { if ( doc === b ) writes++; });
      let app = await open(b);
      const el = app.element;
      const out = { start, spot: !!el.querySelector('[data-draft="spotDc"]'), rearm: !!el.querySelector('[data-draft="rearm"]'),
        detect: !!el.querySelector('[data-draft="hidden.enabled"], [data-draft="source.hidden.enabled"]'), initiative: !!el.querySelector('[data-draft="initiative"]'),
        triggerPick: !!el.querySelector('[data-action="pick"][data-path="triggerRegion"], [data-action="clearElement"][data-path="triggerRegion"]'),
        minSize: !!el.querySelector('[data-draft="minSize"]'), raw: raw(app) };
      await app.submit();
      await closed(app);
      await new Promise(r => setTimeout(r, 300));
      out.untouchedWrites = writes;
      app = await open(b);
      await set(app, "disarmDc", "18");
      await app.submit();
      await closed(app);
      await new Promise(r => setTimeout(r, 500));
      Hooks.off("updateRegionBehavior", id);
      out.after = state();
      return out;`, setup);
    ctx.log(`hazard: ${JSON.stringify(hz)}`);
    ctx.expect(hz && !hz.spot && !hz.rearm && !hz.detect && !hz.initiative && !hz.raw.length,
      `a hazard: no DC to spot, nothing to discover, no rearm, no initiative (${JSON.stringify(hz)})`);
    ctx.expect(hz && !hz.triggerPick && !hz.minSize, `one area only: no distant trigger to pick or clear, no creature size (${hz?.triggerPick}, ${hz?.minSize})`);
    ctx.expect(hz?.untouchedWrites === 0, `« Save » untouched writes nothing (${hz?.untouchedWrites} writes)`);
    ctx.expect(hz?.after?.disarmDc === 18 && hz.after.variant === "hazard" && hz.after.disarmable === true && hz.after.hidden === false
      && JSON.stringify(hz.after.hits) === JSON.stringify(hz.start.hits) && JSON.stringify(hz.after.memo) === JSON.stringify(hz.start.memo),
      `the disarm DC saved, the hazard untouched (${JSON.stringify(hz?.after)})`);
  }
};
