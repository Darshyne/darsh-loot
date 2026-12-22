/**
 * Lot 5d (TRP-52, TRP-57, TRP-102, TRP-103, TRP-106 to TRP-108), in a real Foundry: a trap token replaced with a zone trap, and put back.
 * 1. The GM's entry; « Cancel » leaves everything as it was.
 * 2. Converted: one zone trap, its settings, its lever, its image hidden from players; a second trap token left alone is unchanged.
 * 3. A write refused at the two dangerous moments (the token's deletion, the zone trap's switch on): the token is still the one trap.
 *    Cut short by a reload between the two: put back at the next load.
 * 4. In a combat: refused, « do it anyway », the GMs told.
 * 5. Back: the token exactly as it was. A named image still to discover is never shown to players meanwhile, in either direction.
 * 6. The converted trap deleted: its window and a private message say a copy is kept; the square's menu offers it; « Back » puts the token
 *    back, and « Restore the trap » then brings no second trap. « Forget » drops the copy alone.
 * 7. Both traps still go off on a creature entering: the converted one, and the one left alone.
 *
 * Run on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this path>"`.
 */
export const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const { trapHandle, allTraps, trapMasked, autoRegionOf } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
  const { trapBackups, convertedTrap, markTrapBackup } = await import("/modules/darsh-loot/scripts/adapter/trap-backup.mjs");
  const { gmTrapEntries } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
  const { convertToken } = await import("/modules/darsh-loot/scripts/runtime/trap-convert.mjs");
  const { putTokenBack, repairConversions } = await import("/modules/darsh-loot/scripts/runtime/trap-convert-back.mjs");
  const L = key => game.i18n.localize("DLO." + key);
  const scene = game.scenes.get(args.scene);
  const token = key => scene.tokens.get(args[key]);
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.api.DialogV2 && a.rendered);
  /** The newest window: its text, then a click. */
  const answer = async action => {
    const d = await until(() => dialogs().at(-1), 6000);
    if ( !d ) return null;
    const text = d.element.querySelector(".dialog-content, .window-content")?.textContent ?? "";
    d.element.querySelector('button[data-action="' + action + '"]')?.click();
    await until(() => !d.rendered, 4000);
    return text;
  };
  const entry = (entries, key, data) => entries.find(e => e.label === (data ? game.i18n.format("DLO." + key, data) : L(key)));
  const canon = v => JSON.stringify(v, (k, x) => ((x && (typeof x === "object") && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  /** Every region, tile and token of the scene but the walkers, without the core's own statistics. */
  const state = () => canon(["regions", "tiles", "tokens"].map(k => scene[k].contents.filter(d => !d.name?.startsWith("DAS test walker")).map(d => {
    const o = d.toObject(); delete o._stats; delete o._movementHistory; delete o._regions; delete o.delta?._stats;
    // The relays (« DAS · Trap trigger ») are the module's own, made again under a new id, so in another order, whenever the trap changes.
    for ( const b of o.behaviors ?? [] ) { delete b._stats; if ( b.type === "darsh-loot.trapTrigger" ) delete b._id; }
    o.behaviors?.sort((a, b) => canon(a).localeCompare(canon(b)));
    return o; }).sort((a, b) => a._id.localeCompare(b._id))));
  /** The first place two such states differ, for the log. */
  const differ = (a, b) => { if ( a === b ) return null; let i = 0; while ( a[i] === b[i] ) i++; return [a.slice(Math.max(0, i - 120), i + 80), b.slice(Math.max(0, i - 120), i + 80)]; };
  const live = key => allTraps(scene).filter(h => (h.uuid === args.uuids[key]) || (h.doc.name === args.names[key] && h.kind === "zone")).map(h => h.kind);
  const lever = () => scene.regions.get(args.lever).behaviors.contents[0]._source.system.actions[0].target;`;

export default {
  name: "loot — lot 5d: a trap token replaced with a zone trap, and put back",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: args ?? { scene: null }, waitMs: 30000 });   // the connector takes no more
      if ( !r?.settled ) ctx.log(`a step did not end in 30 s (${JSON.stringify(r).slice(0, 200)})`);
      return r?.result;
    };

    const setup = await gm(`
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null,
        advanced: game.settings.get("darsh-loot", "advancedTraps"), paused: game.paused };
      // Simple mode: a trap that goes off stops nobody's game here (no pause, no combat, no window).
      await game.settings.set("darsh-loot", "advancedTraps", false);
      const TEST = { "darsh-loot": { test: true } };
      const made = await Scene.create({ name: "DAS Loot — trap conversion (test)", width: 2400, height: 1600, padding: 0, grid: { size: 100, distance: 5 }, flags: TEST });
      const level = made.levels.contents[0].id;
      // With something to play: a trap that has nothing does not go off (TRP-111).
      const npc = await Actor.create({ name: "DAS test darts", type: "npc", flags: TEST, items: [{ name: "Dart", type: "feat", system: { activities: {
        dasDart000000000: { _id: "dasDart000000000", type: "damage", damage: { parts: [{ custom: { enabled: true, formula: "1" }, types: ["piercing"] }] } } } } }] });
      const walker = await Actor.create({ name: "DAS test walker", type: "npc", flags: TEST, system: { attributes: { hp: { value: 50, max: 50 } } } });
      const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      // Several documents made in one call do not come back in the order asked (Foundry 14.371): found by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [slab, area, leverRegion] = named(await made.createEmbeddedDocuments("Region", [
        { name: "DAS test slab", shapes: square(1200, 300), levels: [level] }, { name: "DAS test area", shapes: square(1500, 300), levels: [level] },
        { name: "DAS test lever", shapes: square(200, 1200), levels: [level] }]), "DAS test slab", "DAS test area", "DAS test lever");
      const [statue] = await made.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/statue.svg" }, x: 1850, y: 350, width: 100, height: 100, levels: [level] }]);
      const trap = extra => ({ "darsh-loot": { trap: { enabled: true, disarmDc: 23, rearm: "never", ...extra } } });
      const base = { actorId: npc.id, actorLink: false, level };
      const [alone, far, other] = named(await made.createEmbeddedDocuments("Token", [
        { ...base, name: "DAS trap alone", x: 400, y: 300, flags: trap({}) },
        { ...base, name: "DAS trap far", x: 1500, y: 800, flags: trap({ triggerRegion: slab.uuid, effectRegion: area.uuid, source: { uuid: statue.uuid } }) },
        { ...base, name: "DAS trap other", x: 400, y: 800, flags: trap({}) }]), "DAS trap alone", "DAS trap far", "DAS trap other");
      await leverRegion.createEmbeddedDocuments("RegionBehavior", [{ type: "darsh-loot.mechanism", name: "Lever", system: { actions: [{ type: "trap", target: alone.uuid }] } }]);
      const [w] = await made.createEmbeddedDocuments("Token", [{ name: walker.name, actorId: walker.id, x: 100, y: 100, level }]);
      return { previous, scene: made.id, level, lever: leverRegion.id, statue: statue.id, alone: alone.id, far: far.id, other: other.id, walker: w.id, npc: npc.id, uuids: { alone: alone.uuid, far: far.uuid, other: other.uuid },
        names: { alone: alone.name, far: far.name, other: other.name } };`);
    ctx.restore(() => gm(`
      for ( const d of dialogs() ) await d.close();
      const p = args.previous;
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      if ( p?.active ) await game.scenes.get(p.active)?.activate();
      if ( p?.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
      await scene?.delete();
      for ( const a of game.actors.filter(a => a.getFlag("darsh-loot", "test")) ) await a.delete();
      if ( p ) await game.settings.set("darsh-loot", "advancedTraps", p.advanced);
      if ( p && (game.paused !== p.paused) ) await game.togglePause(p.paused, { broadcast: true });
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const ready = setup?.scene ? await gm(`
      const { syncTrapParts } = await import("/modules/darsh-loot/scripts/runtime/concealed-regions.mjs");
      await scene.activate();
      const viewed = !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 12000));
      const regions = !!(await until(() => ["alone", "far", "other"].every(k => autoRegionOf(token(k))), 6000));
      // A trap token does not hide its named image by itself: any change of a trap on the scene does, as here.
      await syncTrapParts(scene); await wait(1500);
      return { viewed, regions, statue: scene.tiles.get(args.statue).hidden };`, setup) : null;
    if ( !ctx.expect(ready?.viewed && ready.regions && ready.statue, `scene ready, three trap tokens with their regions, the named image hidden (${JSON.stringify({ setup, ready })})`) ) return;

    // 1. The entry, then « Cancel ».
    const cancelled = await gm(`
      const before = state();
      const e = entry(gmTrapEntries(token("alone")), "TrapConvert.Menu");
      const run = e?.run();
      const text = await answer("no");
      await run; await wait(500);
      return { entry: !!e, text, same: state() === before, copies: trapBackups(scene).length,
        onZone: !!entry(gmTrapEntries(token("other")), "TrapConvert.BackMenu") };`, setup);
    ctx.expect(cancelled?.entry && cancelled.text?.includes("DAS trap alone") && !cancelled.onZone, `a trap token's menu offers the replacement, its window names it (${cancelled?.text?.slice(0, 160)})`);
    ctx.expect(cancelled?.same && cancelled.copies === 0, `« Cancel » leaves the scene as it was, no copy kept`);

    // 2. Converted through the menu.
    const done = await gm(`
      const other = canon(token("other").toObject());
      const run = entry(gmTrapEntries(token("alone")), "TrapConvert.Menu").run();
      await answer("yes");
      const b = await run; await wait(1500);
      const h = trapHandle(b);
      const tile = h?.source.doc;
      return { live: live("alone"), gone: !scene.tokens.has(args.alone), dc: h?.trap.disarmDc, actor: h?.trap.actor === "Actor." + args.npc, kept: game.actors.has(args.npc),
        lever: lever() === b?.uuid, tile: { id: tile?.id, type: tile?.documentName, hidden: tile?.hidden, x: tile?.x, y: tile?.y }, masked: trapMasked(h),
        other: canon(token("other").toObject()) === other, otherLive: live("other"), region: h?.region?.getFlag("darsh-loot", "trapToken") ?? null,
        menu: ["BackMenu", "ForgetMenu"].map(k => !!entry(gmTrapEntries(b), "TrapConvert." + k)), pending: trapBackups(scene)[0]?.pending };`, setup);
    ctx.log(`converted: ${JSON.stringify(done)}`);
    ctx.expect(done?.gone && done.live.join() === "zone" && done.dc === 23 && done.actor && done.kept && !done.masked, `converted: one zone trap, DC 23, on the world actor, in play; the token gone`);
    ctx.expect(done?.lever && done.region === null, `its lever sets the zone trap off; the token's region is now the trap's own`);
    ctx.expect(done?.tile.type === "Tile" && done.tile.hidden === true && done.tile.x === 450 && done.tile.y === 350, `its image where the token stood, hidden from players (${JSON.stringify(done?.tile)})`);
    ctx.expect(done?.menu.every(Boolean) && done.pending === null, `its menu offers « Back to the trap token » and « Forget the old token »`);
    ctx.expect(done?.other && done.otherLive.join() === "token", `the trap token left alone is unchanged and still a trap`);
    if ( typeof ctx.asPlayer === "function" ) {
      const p = await ctx.asPlayer(`
        const scene = game.scenes.get(args.scene);
        for ( let i = 0; i < 100 && !(canvas.ready && canvas.scene?.id === args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
        const tile = scene.tiles.get(args.tile);
        const entries = canvas.scene?.id === args.scene ? game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 450, y: 350 }) : null;
        const L = key => game.i18n.localize("DLO.TrapConvert." + key);
        return { gm: game.user.isGM, there: canvas.scene?.id === args.scene, hidden: tile?.hidden, visible: tile?.object?.visible ?? false,
          entries: (entries ?? []).map(e => e.label).filter(l => ["Menu", "BackMenu", "ForgetMenu"].some(k => l === L(k))),
          messages: game.messages.filter(m => m.getFlag("darsh-loot", "trapCopy") || m.getFlag("darsh-loot", "trapRepaired")).filter(m => m.visible).length };`, { scene: setup.scene, tile: done?.tile.id });
      ctx.log(`player: ${JSON.stringify(p)}`);
      ctx.expect(p && !p.gm && p.there && p.hidden && !p.visible && !p.entries.length && !p.messages, `a player sees no image, no entry, no message`);
    } else ctx.log("no player client: player side not checked");

    // 5 (first half). Back, exactly as it was. Then 3, on the same token.
    const back = await gm(`
      const id = trapBackups(scene)[0].id;
      const run = entry(gmTrapEntries(convertedTrap(scene, id)), "TrapConvert.BackMenu").run();
      const text = await answer("yes");
      await run; await wait(1500);
      return { text, live: live("alone"), lever: lever() === args.uuids.alone, copies: trapBackups(scene).length, state: state() };`, setup);
    const same = await gm(`
      const before = state();
      const b = await convertToken(token("alone"));
      await b.update({ "system.disarmDc": 5 });
      await putTokenBack(scene, b.id); await wait(1000);
      return { same: state() === before, differ: differ(before, state()), dc: trapHandle(token("alone"))?.trap.disarmDc };`, setup);
    ctx.expect(back?.live.join() === "token" && back.lever && back.copies === 0, `« Back to the trap token »: the token is the trap again, its lever too, no copy left`);
    ctx.expect(same?.same && same.dc === 23, `converted, changed, then back: the scene exactly as before (${JSON.stringify(same?.differ)})`);

    // 5d-3. From the settings window, with a change not saved; then a trigger given since, named by the « Back » window and left inert.
    const win = await gm(`
      const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
      const { TrapEditor } = await import("/modules/darsh-loot/scripts/apps/trap-editor.mjs");
      const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector('[data-application-part="simple"] input')); await wait(300); return app; };
      const button = app => app.element.querySelector('[data-action="convertToken"]');
      const before = state();
      let app = await open(token("alone"));
      const field = app.element.querySelector('[data-draft="disarmDc"]');
      field.value = 7; field.dispatchEvent(new Event("change", { bubbles: true })); await wait(300);
      const out = { label: button(app)?.textContent.trim(), unsaved: app.unsaved };
      button(app)?.click();
      out.refusedText = await answer("no"); await wait(300);
      out.kept = app.rendered && app.element.querySelector('[data-draft="disarmDc"]').value === "7" && state() === before;
      button(app)?.click();
      await answer("yes");
      await until(() => live("alone").join() === "zone", 6000); await wait(1200);
      const b = trapBackups(scene)[0]?.trap;
      Object.assign(out, { live: live("alone"), closed: !app.rendered && TrapEditor.open.size === 0, dc: trapHandle(b)?.trap.disarmDc });
      app = await open(b);
      out.onZone = !!button(app);
      const [added] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test added", levels: [args.level], shapes: [{ type: "rectangle", x: 800, y: 1200, width: 100, height: 100 }] }]);
      await b.update({ "system.triggerRegion": added.uuid });
      out.relay = !!(await until(() => added.behaviors.some(r => r.type === "darsh-loot.trapTrigger"), 4000));
      const run = entry(gmTrapEntries(b), "TrapConvert.BackMenu").run();   // its window still open
      out.backText = await answer("yes");
      await run; await wait(1500);
      Object.assign(out, { back: live("alone"), inert: scene.regions.has(added.id) && (added.behaviors.size === 0), windows: TrapEditor.open.size });
      await added.delete(); await wait(500);
      return { ...out, same: state() === before, differ: differ(before, state()) };`, setup);
    ctx.log(`window: ${JSON.stringify(win)}`);
    ctx.expect(win?.label && win.unsaved && win.kept, `the settings window has the button; « Cancel » keeps the window and its unsaved change (${win?.label})`);
    ctx.expect(win?.live.join() === "zone" && win.closed && win.dc === 23, `replaced from its window, now closed; the change not saved is lost, as said (${win?.refusedText?.slice(0, 700)})`);
    ctx.expect(win?.onZone === false, `no such button on a zone trap`);
    ctx.expect(win?.relay && win.backText?.includes("DAS test added") && win.back.join() === "token" && win.inert && !win.windows,
      `« Back » names the trigger given since and leaves it with nothing that fires; the zone trap's open window closed`);
    ctx.expect(win?.same, `and the scene is as before (${JSON.stringify(win?.differ)})`);

    // 5d-3. The message, once per world.
    const notice = await gm(`
      const { tellTrapTokens } = await import("/modules/darsh-loot/scripts/runtime/trap-notice.mjs");
      const KEY = ["darsh-loot", "trapTokensTold"];
      const mine = () => game.messages.contents.filter(m => m.getFlag("darsh-loot", "trapNotice"));
      const out = { atLoad: game.settings.get(...KEY), messagesAtLoad: mine().length };
      await game.settings.set(...KEY, false);
      const known = new Set(mine().map(m => m.id));
      // One is in the chat already: a GM sent it and left before noting it. Noted, not sent again.
      const old = mine();
      out.again = old.length ? [await tellTrapTokens(), game.settings.get(...KEY)] : null;
      for ( const m of old ) await m.update({ "flags.darsh-loot.trapNotice": false });
      await game.settings.set(...KEY, false);
      out.sent = [await tellTrapTokens(), await tellTrapTokens()];
      for ( const m of old ) await m.update({ "flags.darsh-loot.trapNotice": true });
      const fresh = mine().filter(m => !known.has(m.id));
      return { ...out, fresh: fresh.map(m => m.id), text: fresh[0]?.content.replace(/<[^>]+>/g, " "), named: fresh[0]?.content.includes(scene.name) };`, setup);
    ctx.log(`notice: ${JSON.stringify(notice)}`);
    ctx.expect(notice?.atLoad === true, `the message was dealt with at this world's first load (${notice?.messagesAtLoad} message(s))`);
    ctx.expect(notice && (!notice.again || (notice.again.join() === "false,true")), `already in the chat: noted, not sent again (${notice?.again})`);
    ctx.expect(notice?.sent.join() === "true,false" && notice.fresh.length === 1 && notice.named, `sent once, it names the scene and its trap tokens`);
    if ( typeof ctx.asPlayer === "function" ) {
      const seen = await ctx.asPlayer(`return game.messages.filter(m => args.ids.includes(m.id) && m.visible).length;`, { ids: notice?.fresh ?? [] });
      ctx.expect(seen === 0, `a player does not see it (${seen})`);
    }
    await gm(`for ( const m of game.messages.contents.filter(m => args.fresh.includes(m.id)) ) await m.delete(); return true;`, { scene: setup.scene, fresh: notice?.fresh ?? [] });

    // 3. The two dangerous moments: a write refused, then a reload between them.
    const broken = await gm(`
      const out = {};
      const refuse = async (hook, when) => {
        const before = state();
        const id = Hooks.on(hook, (...a) => (when(...a) ? false : undefined));
        let error = null;
        try { await convertToken(token("alone")); } catch(err) { error = err.message; } finally { Hooks.off(hook, id); }
        await wait(1200);
        return { error: !!error, live: live("alone"), same: state() === before, differ: differ(before, state()), copies: trapBackups(scene).length };
      };
      out.deletion = await refuse("preDeleteToken", t => t.id === args.alone);
      out.switchOn = await refuse("preUpdateRegionBehavior", (b, c) => c.disabled === false);
      // The state a reload leaves between the token's deletion and the switch on.
      const before = state();
      const b = await convertToken(token("alone"));
      await b.update({ disabled: true });
      await markTrapBackup(scene, b.id, game.user.id);
      out.cut = { live: live("alone"), repaired: await repairConversions() };
      await wait(1200);
      const told = game.messages.contents.filter(m => m.getFlag("darsh-loot", "trapRepaired") === b.id);
      Object.assign(out.cut, { after: live("alone"), same: state() === before, differ: differ(before, state()), told: told.length });
      for ( const m of game.messages.contents.filter(m => m.getFlag("darsh-loot", "trapRepaired") || (m.getFlag("darsh-loot", "operation") && m.timestamp > Date.now() - 60000)) ) await m.delete();
      return out;`, setup);
    ctx.log(`broken: ${JSON.stringify(broken)}`);
    for ( const [key, text] of [["deletion", "the token's deletion refused"], ["switchOn", "the zone trap's switch on refused, the token already gone"]] ) {
      const r = broken?.[key];
      ctx.expect(r?.error && r.live.join() === "token" && r.same && r.copies === 0, `${text}: exactly one trap, the token, and nothing left over (${JSON.stringify(r?.live)})`);
    }
    ctx.expect(broken?.cut.live.length === 0 && broken.cut.repaired === 1 && broken.cut.after.join() === "token" && broken.cut.same && broken.cut.told === 1,
      `cut short by a reload between the two: at the next load the token is the one trap again, the GMs told (${JSON.stringify(broken?.cut)})`);

    // 4 and 5. In a combat, with named trigger, area and image; the image never shown to players meanwhile.
    const fight = await gm(`
      const before = state();
      const shown = [];
      const id = Hooks.on("updateTile", (t, c) => { if ( (t.id === args.statue) && (c.hidden === false) ) shown.push(Date.now()); });
      const combat = await Combat.create({ scene: scene.id });
      await combat.startCombat();
      const click = () => entry(gmTrapEntries(token("far")), "TrapConvert.Menu").run();
      let run = click();
      const reason = await answer("no");
      await run; await wait(300);
      const refused = { reason, same: state() === before, more: dialogs().length };
      const start = Date.now();
      run = click();
      await answer("yes");
      const text = await answer("yes");
      const b = await run; await wait(1500);
      const h = trapHandle(b);
      const zone = { live: live("far"), trigger: h?.triggerRegion?.name, area: h?.region?.name, origin: h?.source.doc?.id === args.statue, text };
      const told = game.messages.contents.filter(m => m.getFlag("darsh-loot", "forced") && (m.timestamp >= start - 1000)).length;
      await combat.delete();
      await putTokenBack(scene, b.id); await wait(1500);
      Hooks.off("updateTile", id);
      for ( const m of game.messages.contents.filter(m => m.getFlag("darsh-loot", "forced") && (m.timestamp >= start - 1000)) ) await m.delete();
      return { refused, zone, told, shown: shown.length, same: state() === before, differ: differ(before, state()) };`, setup);
    ctx.log(`combat: ${JSON.stringify(fight)}`);
    ctx.expect(fight?.refused.reason && fight.refused.same && !fight.refused.more, `in a combat: refused with the reason, giving up writes nothing (${fight?.refused.reason?.slice(0, 80)})`);
    ctx.expect(fight?.zone.live.join() === "zone" && fight.told === 1, `« do it anyway »: converted, the GMs told`);
    ctx.expect(fight?.zone.trigger === "DAS test slab" && fight.zone.area === "DAS test area" && fight.zone.origin, `the named trigger, area and image are kept (${JSON.stringify(fight?.zone)})`);
    ctx.expect(fight?.same && fight.shown === 0, `put back as it was; the image still to discover never shown meanwhile (${fight?.shown}, ${JSON.stringify(fight?.differ)})`);

    // 6. The converted trap deleted, its copy found again.
    const orphan = await gm(`
      const before = state();
      const { restoreTrap } = await import("/modules/darsh-loot/scripts/runtime/trap-delete.mjs");
      const b = await convertToken(token("alone")); await wait(800);
      const start = Date.now();
      const run = entry(gmTrapEntries(b), "TrapDelete.Menu").run();
      const text = await answer("yes");
      await run; await wait(1200);
      const mine = key => game.messages.contents.filter(m => m.getFlag("darsh-loot", key) && (m.timestamp >= start - 1000));
      const copy = mine("trapCopy")[0], restore = mine("trapRestore")[0]?.getFlag("darsh-loot", "trapRestore");
      const data = { name: args.names.alone };
      const menu = [];
      Hooks.callAll("dnd5e-combat.groundMenu", menu, { token: null, point: { x: 450, y: 350 } });
      const elsewhere = [];
      Hooks.callAll("dnd5e-combat.groundMenu", elsewhere, { token: null, point: { x: 950, y: 350 } });
      const out = { text, live: live("alone"), menu: [!!entry(menu, "TrapConvert.BackMenuOf", data), !!entry(menu, "TrapConvert.ForgetMenuOf", data)],
        elsewhere: !!entry(elsewhere, "TrapConvert.BackMenuOf", data), message: !!copy };
      const html = copy ? await copy.renderHTML() : null;
      html?.querySelector('button[data-do="back"]')?.click();
      await answer("yes");
      await until(() => scene.tokens.has(args.alone), 5000); await wait(1500);
      Object.assign(out, { back: live("alone"), same: state() === before, differ: differ(before, state()) });
      await restoreTrap(restore?.id); await wait(1000);
      out.restored = live("alone");
      for ( const m of [...mine("trapCopy"), ...mine("trapRestore")] ) await m.delete();
      return out;`, setup);
    ctx.log(`orphan: ${JSON.stringify(orphan)}`);
    ctx.expect(orphan?.live.length === 0 && orphan.text?.includes("DAS trap alone") && orphan.message, `deleted: its window and a private message say the token's copy is kept`);
    ctx.expect(orphan?.menu.every(Boolean) && !orphan.elsewhere, `the square where the token stood offers « Back » and « Forget », another square does not (${JSON.stringify(orphan?.menu)})`);
    ctx.expect(orphan?.back.join() === "token" && orphan.same, `the message's « Back » puts the token back as it was (${JSON.stringify(orphan?.differ)})`);
    ctx.expect(orphan?.restored.join() === "token", `« Restore the trap » afterwards makes no second trap (${JSON.stringify(orphan?.restored)})`);

    // 6 and 7. Converted and forgotten, then both traps set off by a creature.
    const last = await gm(`
      // A region that never noted what it conceals (a trap token just placed): its image must still show once the trap is found.
      await autoRegionOf(token("alone")).unsetFlag("darsh-loot", "concealed");
      const b = await convertToken(token("alone")); await wait(800);
      const image = trapHandle(b).source.doc;
      const run = entry(gmTrapEntries(b), "TrapConvert.ForgetMenu").run();
      await answer("yes"); await run; await wait(500);
      const out = { copies: trapBackups(scene).length, zone: live("alone"), image: [image.hidden], menu: !!entry(gmTrapEntries(b), "TrapConvert.BackMenu") };
      const w = scene.tokens.get(args.walker);
      const off = h => (h().trap.triggeredAt ?? null) !== null;
      const zone = () => trapHandle(b), other = () => trapHandle(token("other"));
      out.before = [off(zone), off(other)];
      await w.update({ x: 400, y: 100 }); await w.update({ x: 400, y: 300 });
      await until(() => off(zone), 6000);
      out.first = [off(zone), off(other)];
      await until(() => !image.hidden, 4000);
      out.image.push(image.hidden);
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await wait(1500);
      await w.update({ x: 700, y: 300 }); await wait(500);
      await w.update({ x: 700, y: 800 }); await wait(500);
      await w.update({ x: 400, y: 800 });
      await until(() => off(other), 6000);
      out.second = [off(zone), off(other)];
      return out;`, setup);
    ctx.log(`last: ${JSON.stringify(last)}`);
    ctx.expect(last?.copies === 0 && last.zone.join() === "zone" && !last.menu, `« Forget the old token »: the copy gone, the zone trap stays, no way back in its menu`);
    ctx.expect(last?.before.join() === "false,false" && last.first.join() === "true,false", `a creature entering sets the converted trap off (${JSON.stringify(last)})`);
    ctx.expect(last?.image.join() === "true,false", `its image, hidden until then, shows once the trap is found (${last?.image})`);
    ctx.expect(last?.second.join() === "true,true", `and the trap token left alone still goes off`);
  }
};
