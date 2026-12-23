/**
 * The player's own token wins over click-to-loot, and a token may stand on a container. Played by the real player client, with mouse and
 * keyboard events on the canvas:
 *  1. OBJ-52: own token on a corpse, on a chest, on a pile, `clickToLoot` off / reach / walk: a press and drag moves the token, a plain
 *     click selects it and opens no loot window; the corpse alone still opens with a click; with the ruler tool (Foundry then calls
 *     every token not interactive) the press on the own token still opens nothing (review of 2026-12-23);
 *  2. OBJ-53: the token moves onto a container's square by drag, by the keyboard (D: in V14 the arrow keys pan the map) and by the engine's « Move here », for a chest shown, still to
 *     be found, out of play (masked): it gets there, and the last two show nothing (no cursor, no notice, no message received, not found).
 * Everything is found by id. Restored: the settings, the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const hero = () => scene.tokens.get(args.token);
  const send = (type, p, buttons=0, target=canvas.app.view) => { const c = canvas.clientCoordinatesFromCanvas(p);
    target.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, bubbles: true, cancelable: true, composed: true,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true })); };
  const hover = async p => { send("pointermove", { x: 1450, y: 950 }); await wait(300); send("pointermove", p); await wait(400); return document.body.dataset.darshLootCursor ?? null; };
  const windows = () => [...foundry.applications.instances.values()].filter(a => a.id?.startsWith("darsh-loot-") && a.rendered);
  const closeAll = async () => { for ( const a of windows() ) await a.close({ animate: false }); };
  const center = t => ({ x: t._source.x + 50, y: t._source.y + 50 });
  const click = async p => { canvas.tokens.releaseAll(); await hover(p); send("pointerdown", p, 1); await wait(80); send("pointerup", p); await wait(1800);
    const r = { windows: windows().length, selected: hero().object.controlled }; await closeAll(); return r; };
  const drag = async (from, to) => { await hover(from); send("pointerdown", from, 1); await wait(120);
    for ( let i = 1; i <= 10; i++ ) { send("pointermove", { x: from.x + ((to.x - from.x) * i / 10), y: from.y + ((to.y - from.y) * i / 10) }, 1); await wait(40); }
    await wait(150); send("pointerup", to); await wait(2500);
    const r = { x: hero()._source.x, y: hero()._source.y, windows: windows().length }; await closeAll(); return r; };
  /** One step to the right with the keyboard. */
  const step = async () => { hero().object.control({ releaseOthers: true }); await wait(100); canvas.app.view.focus?.(); document.activeElement?.blur?.();
    const at = type => window.dispatchEvent(new KeyboardEvent(type, { key: "d", code: "KeyD", bubbles: true, cancelable: true })); at("keydown"); await wait(300); at("keyup"); await wait(2000); };
  /** What this client is told and receives while \`run\` goes. */
  const told = async run => { const said = [], back = {}, known = new Set(game.messages.keys());
    for ( const k of ["info", "warn", "error"] ) { back[k] = ui.notifications[k]; ui.notifications[k] = function(m, ...rest) { said.push(k + ": " + m); return back[k].call(this, m, ...rest); }; }
    try { await run(); } finally { for ( const k of Object.keys(back) ) ui.notifications[k] = back[k]; }
    return { said, received: game.messages.filter(m => !known.has(m.id)).length }; };`;

export default {
  name: "loot — the player's own token wins over click-to-loot, and may stand on a container",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    const tell = r => JSON.stringify(r);
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const paused = game.paused, previous = canvas.scene?.id ?? null;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const scene = await Scene.create({ name: "DAS Loot — own token on loot (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.create({ name: "DAS loot walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 20, max: 20 } } } });
      const guard = await Actor.create({ name: "DAS dead guard", type: "npc", flags: TEST, system: { attributes: { hp: { value: 10, max: 10 } } },
        items: [{ name: "DAS test sword", type: "weapon", system: { quantity: 1, properties: ["gear"] } }] });
      const [corpse] = await scene.createEmbeddedDocuments("Token", [{ ...(await guard.getTokenDocument({ x: 300, y: 200 })).toObject(), actorLink: false }]);
      await corpse.actor.update({ "system.attributes.hp.value": 0 });
      for ( let i = 0; i < 20 && !corpse.actor.statuses.has("dead"); i++ ) await new Promise(r => setTimeout(r, 250));   // the engine marks it dead
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 100, y: 200 }]);
      const chest = async (name, x, y, system={}, hidden=false) => (await scene.createEmbeddedDocuments("Region", [{ name, hidden, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Chest", system: { label: name, ...system } }] }]))[0];
      const shown = await chest("Shown chest", 600, 200), concealed = await chest("Concealed chest", 600, 500, { hidden: { enabled: true, found: false, dc: 30, passive: 0 } }), masked = await chest("Masked chest", 600, 800, {}, true);
      const item = await Item.create({ name: "DAS test rope", type: "loot", flags: TEST });
      const drop = await game.modules.get("darsh-loot").api.mcp.groundDrop({ itemUuid: item.uuid, x: 950, y: 250 });
      for ( const r of [shown, concealed, masked] ) {
        for ( let i = 0; i < 20 && !r.behaviors.contents[0].system.actor; i++ ) await new Promise(done => setTimeout(done, 250));
        const store = fromUuidSync(r.behaviors.contents[0].system.actor ?? "", { strict: false });
        await store?.createEmbeddedDocuments("Item", [{ name: "DAS test lantern", type: "loot" }]);
      }
      await new Promise(r => setTimeout(r, 1500));
      return { paused, previous, scene: scene.id, actor: actor.id, guard: guard.id, corpse: corpse.id, token: token.id, item: item.id, pile: !!drop?.region,
        dead: corpse.actor.statuses.has("dead"), regions: { shown: shown.id, concealed: concealed.id, masked: masked.id } };`, {}, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(s.scene && s.pile && s.dead, `the test scene is ready (${tell(s)})`) ) return;
    ctx.restore(() => gm(`
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor, args.guard].filter(id => game.actors.has(id)));
      await game.items.get(args.item)?.delete();
      if ( args.paused ) await game.togglePause(true, { broadcast: true });
      return true;`));
    const there = await player(`
      await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await wait(200);
      canvas.animatePan({ x: 750, y: 500, scale: 0.6, duration: 0 }); canvas.tokens.activate(); await wait(1000);
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, mode: game.settings.get("darsh-loot", "clickToLoot"), view: [innerWidth, innerHeight],
        owner: hero().isOwner, corpse: scene.tokens.get(args.corpse).isOwner };`);
    if ( !ctx.expect(there?.on && !there.gm && there.owner && !there.corpse, `the player's client shows the scene (${tell(there)})`) ) return;
    ctx.restorePlayer(`await game.settings.set("darsh-loot", "clickToLoot", args.mode); return true;`, { mode: there.mode });
    const put = (x, y) => gm(`await hero().update({ x: args.x, y: args.y }, { animate: false, teleport: true }); await wait(700); return true;`, { x, y });
    const mode = m => player(`await game.settings.set("darsh-loot", "clickToLoot", args.m); return true;`, { m });

    // 1. The own token on loot.
    const places = { nothing: [100, 200], corpse: [300, 200], chest: [600, 200], pile: [900, 200] };
    for ( const m of ["off", "reach", "walk"] ) {
      await mode(m);
      for ( const [name, [x, y]] of Object.entries(places) ) {
        await put(x, y);
        const one = await player(`return click(center(hero()));`);
        ctx.expect(one?.selected && !one.windows, `${m}, on ${name}: a click selects the token, no loot window (${tell(one)})`);
        const moved = await player(`return drag(center(hero()), { x: center(hero()).x, y: center(hero()).y + 200 });`);
        ctx.expect(moved?.x === x && moved.y === y + 200 && !moved.windows, `${m}, on ${name}: a drag moves the token (${tell(moved)})`);
      }
    }
    // The ruler tool points at no token: the press on the own token is still not the chest's, the corpse's or the pile's under it.
    await mode("reach");
    for ( const [name, [x, y]] of Object.entries(places) ) {
      await put(x, y);
      const ruled = await player(`
        await ui.controls.activate({ control: "tokens", tool: "ruler" }); await wait(400);
        const tool = ui.controls.tool?.name ?? null, pointed = hero().object.interactive;
        const p = center(hero()); const cursor = await hover(p);
        send("pointerdown", p, 1); await wait(80); send("pointerup", p); await wait(1800);
        const r = { tool, pointed, cursor, windows: windows().length }; await closeAll();
        await ui.controls.activate({ control: "tokens", tool: "select" }); await wait(300);
        return { ...r, back: ui.controls.tool?.name ?? null };`);
      ctx.expect(ruled?.tool === "ruler" && ruled.back === "select", `the ruler tool is chosen, then the select tool again (${tell(ruled)})`);
      ctx.expect(ruled?.pointed === false, `with the ruler Foundry calls the own token not interactive: the case does test a token that may not be pointed at (${tell(ruled)})`);
      ctx.expect(ruled?.cursor === null && !ruled.windows, `ruler tool, own token on ${name}: no loot cursor, a click opens no loot window (${tell(ruled)})`);
    }
    await put(400, 200);
    const alone = await player(`hero().object.control({ releaseOthers: true }); const p = center(scene.tokens.get(args.corpse)); const cursor = await hover(p);
      send("pointerdown", p, 1); await wait(80); send("pointerup", p); await wait(1800); const r = { cursor, windows: windows().length }; await closeAll(); return r;`);
    ctx.expect(alone?.cursor === "loot" && alone.windows === 1, `the corpse alone, within reach: a click still opens it (${tell(alone)})`);
    await mode("off");

    // 2. Onto a container's square.
    for ( const [name, y] of [["shown", 200], ["concealed", 500], ["masked", 800]] ) {
      const quiet = name !== "shown";
      const ways = {
        drag: [300, `await drag(center(hero()), { x: 650, y: args.y + 50 });`],
        keyboard: [500, `await step();`],
        "Move here": [300, `hero().object.control({ releaseOthers: true }); await wait(100);
          await game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 650, y: args.y + 50 }).find(e => e.label === game.i18n.localize("DND5ECOMBAT.Menu.SeDeplacer"))?.run(new Event("click")); await wait(4000);`]
      };
      for ( const [way, [x, code]] of Object.entries(ways) ) {
        await put(x, y);
        const r = await player(`const t = await told(async () => { ${code} }); const p = { x: 650, y: args.y + 50 };
          const labels = game.modules.get("dnd5e-combat").api.ui.groundMenu(p).map(e => e.label);
          return { ...t, x: hero()._source.x, y: hero()._source.y, search: labels.includes(game.i18n.localize("DLO.Window.SearchContainer")) };`, { y });
        ctx.expect(r?.x === 600 && r.y === y, `${name} chest, ${way}: the token gets onto its square (${tell(r)})`);
        if ( quiet ) ctx.expect(!r?.said.length && !r?.received && !r?.search, `${name} chest, ${way}: nothing says that it is there (${tell(r)})`);
      }
      if ( !quiet ) continue;
      await put(500, y);
      const cursor = await player(`return hover({ x: 650, y: args.y + 50 });`, { y });
      const state = await gm(`const r = scene.regions.get(args.regions[args.name]); return { found: r.behaviors.contents[0].system.hidden.found, hidden: r.hidden };`, { name });
      ctx.expect(cursor === null && !state?.found && (name !== "masked" || state.hidden), `${name} chest: no cursor over it, still ${name} (${tell([cursor, state])})`);
    }
  }
};
