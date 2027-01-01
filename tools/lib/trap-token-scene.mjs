/**
 * What the scenarios of the trap token share (`tools/scenarios/piege-jeton-*.mjs`): a temporary scene seen by the GM and by the real
 * client of « claude player », a trap actor able to play, and the gestures in the GM's client (`TOOLS`).
 * Restored: viewed and active scene, the settings changed, the test scene, actors and items, the actor folder if it was made here.
 */
export const TOOLS = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const { trapHandle, autoRegionOf } = await import(S + "adapter/trapped.mjs");
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
  const text = key => game.i18n.localize("DLO." + key);
  const count = () => ({ regions: scene.regions.size, tiles: scene.tiles.size, tokens: scene.tokens.size });
  const zonesBar = () => document.querySelector(".dlo-zones-bar"), pressBar = what => zonesBar()?.querySelector('[data-zones="' + what + '"]')?.click();
  /** A drop on the canvas, as Foundry announces it: vetoed or not, and the token placed (zones shown first are confirmed, TRP-204). */
  const drop = async (type, uuid, x, y) => {
    const before = new Set(scene.tokens.map(t => t.id));
    const vetoed = Hooks.call("dropCanvasData", canvas, { type, uuid, x, y }, { shiftKey: false }) === false;
    const token = vetoed ? await until(() => { pressBar("place"); return scene.tokens.find(t => !before.has(t.id)); }) : null;
    if ( token ) await until(() => autoRegionOf(token));
    await wait(800);
    return { vetoed, token };
  };
  const trap = () => scene.tokens.get(args.trap);
  const settings = () => trap().getFlag(L, "trap") ?? {};
  const entries = () => { canvas.tokens.releaseAll(); return game.modules.get("dnd5e-combat").api.ui.tokenMenu(trap().object ?? trap()) ?? []; };
`;

/** In a GM's code: `point(x, y, click)` answers the aim that opens (a click, else a right click); was it open? `moved` runs
 * between the move and the click. Needs `wait` and `until`. */
export const POINT = `
  const point = async (x, y, click, moved) => {
    await until(() => canvas.regions._placementContext, 4000); await wait(300);
    const opened = !!canvas.regions._placementContext;
    const send = type => {
      const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events), g = canvas.stage.worldTransform.apply(new PIXI.Point(x, y));
      ev.global.set(g.x, g.y); ev.client.set(innerWidth / 2, innerHeight / 2); ev.button = 0; ev.target = ev.currentTarget = canvas.stage;
      ev.nativeEvent = new PointerEvent(type); ev.type = type; canvas.stage.emit(type, ev);
    };
    canvas.mousePosition.set(x, y); send("pointermove");   // the click in the same breath: the core replays the real mouse in between
    moved?.();
    if ( click ) send("pointerdown"); else canvas.regions._cancelPlacement();
    await until(() => !canvas.regions._placementContext); await wait(1200);
    return opened;
  };`;

/** The body of a function on the player's client: the scene drawn there, and what it shows. */
export const PLAYER = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for ( let i = 0; i < 80 && !game.scenes.has(args.scene); i++ ) await wait(250);
  const scene = game.scenes.get(args.scene);
  if ( canvas.scene?.id !== scene.id ) await scene.view();
  for ( let i = 0; i < 80 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== scene.id)); i++ ) await wait(250);
  await wait(800);
  canvas.tokens.get(args.hero)?.control({ releaseOthers: true });
  await wait(300);
  const highlight = await import(S + "runtime/highlight.mjs");
  highlight.redraw();
  const trap = () => scene.tokens.get(args.trap);
  const text = key => game.i18n.localize("DLO." + key);
`;

/**
 * The scene, its hero (a character of « claude player ») and a trap actor of the world with one damage activity.
 * @returns {Promise<{ s: object, gm: Function, player: Function }|null>}  null: no such character (said in the log) or no scene
 */
export async function trapTokenScene(ctx, label) {
  const s = { scene: null };
  const gm = async (code, extra) => (await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
  const player = (code, extra) => ctx.asPlayer(PLAYER + code, { ...s, ...extra });
  Object.assign(s, await gm(`
    const user = game.users.find(u => u.name === "claude player");
    const actor = game.actors.find(a => (a.type === "character") && user && a.testUserPermission(user, "OWNER"));
    if ( !actor ) return { missing: true };
    const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null, paused: game.paused,
      folder: game.folders.some(f => f.getFlag(L, "trapActors")), actors: game.actors.map(a => a.id) };
    const flags = { [L]: { test: true } };
    const made = await Scene.create({ name: "DAS Loot — " + args.label + " (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5 },
      tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags });
    const darts = await Actor.implementation.create({ name: "DAS test darts", type: "npc", img: "icons/svg/trap.svg", flags,
      system: { details: { type: { value: "custom", custom: "Trap" } } }, prototypeToken: { flags: { [L]: { trap: { enabled: true, disarmDc: 19, rearm: "gm" } } } },
      items: [{ name: "Dart", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
        damage: { parts: [{ number: 1, denomination: 4, types: ["piercing"] }] } } } } }] });
    const plain = await Actor.implementation.create({ name: "DAS test walker", type: "npc", flags, system: { attributes: { hp: { value: 50, max: 50 } } } });
    const level = made.levels.contents[0]?.id ?? null, at = level ? { level } : {};
    const placed = await made.createEmbeddedDocuments("Token", [
      { name: actor.name, actorId: actor.id, actorLink: true, x: 1200, y: 900, elevation: 0, ...at, sight: { enabled: true, range: 120 } },
      { name: plain.name, actorId: plain.id, actorLink: false, x: 100, y: 1300, elevation: 0, ...at }]);
    const hero = placed.find(t => t.actorId === actor.id), walker = placed.find(t => t.actorId === plain.id);   // never by place: the order may change
    return { previous, scene: made.id, hero: hero.id, walker: walker.id, level, darts: darts.uuid, plain: plain.uuid };`, { label }));
  if ( s.scene ) ctx.restore(() => gm(`
    for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
    const p = args.previous;
    for ( const c of game.combats.filter(c => c.scene?.id === scene?.id) ) await c.delete();
    if ( game.paused !== p.paused ) await game.togglePause(p.paused, { broadcast: true });
    if ( p.active ) await game.scenes.get(p.active)?.activate();
    if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
    await scene?.delete();
    const made = game.actors.filter(a => !p.actors.includes(a.id) && (a.getFlag(L, "test") || a.getFlag(L, "trapCopy") || a.getFlag(L, "fromItem") || a.getFlag(L, "simpleTrap")));
    if ( made.length ) await Actor.implementation.deleteDocuments(made.map(a => a.id));
    if ( !p.folder ) await game.folders.find(f => f.getFlag(L, "trapActors"))?.delete();
    for ( const item of game.items.filter(i => i.getFlag(L, "test")) ) await item.delete();
    return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
  if ( s.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return null; }
  if ( !ctx.expect(s.scene, "test scene made") ) return null;
  await gm(`await scene.activate(); await until(() => (canvas.scene?.id === scene.id) && canvas.ready && !canvas.loading, 20000); await wait(1000); return true;`);
  return { s, gm, player };
}

/** In a GM's code: the zones of TRP-204 shown before they are laid, and what the mouse does on the scene meanwhile. Needs `until` and `wait`. */
export const PREVIEW = `
  const { zonesPreviewState } = await import(S + "runtime/trap-zones-preview.mjs");
  const opened = () => until(() => zonesBar() && zonesPreviewState()?.drawn?.length, 4000);
  const closed = async () => { await until(() => !zonesBar(), 3000); await wait(500); };
  /** The places of the zones shown, in squares from the token's corner. */
  const places = () => zonesPreviewState()?.drawn.map(d => {
    const xs = d.polygons.flat().filter((v, k) => !(k % 2)), ys = d.polygons.flat().filter((v, k) => k % 2), at = zonesPreviewState().token._source;
    return [(Math.min(...xs) - at.x) / 100, (Math.min(...ys) - at.y) / 100, (Math.max(...xs) - Math.min(...xs)) / 100, (Math.max(...ys) - Math.min(...ys)) / 100].map(v => Number(v.toFixed(2)) + 0).join();
  }) ?? null;
  const look = () => { const turn = zonesBar()?.querySelector('[data-zones="turn"]'); return zonesBar() && { text: zonesBar().textContent, off: turn.disabled, tip: turn.parentElement.dataset.tooltip, bars: document.querySelectorAll(".dlo-zones-bar").length,
    colors: zonesPreviewState()?.drawn.map(d => d.color.toString(16)), names: zonesPreviewState()?.drawn.map(d => d.label) }; };
  const mouse = (button, x, y) => {
    const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events), g = canvas.stage.worldTransform.apply(new PIXI.Point(x, y));
    ev.global.set(g.x, g.y); ev.client.set(g.x, g.y); ev.button = button; ev.target = ev.currentTarget = canvas.stage;
    ev.nativeEvent = new PointerEvent("pointerdown"); ev.type = "pointerdown"; canvas.stage.emit("pointerdown", ev);
  };
  // From the page, as a real key: at the window itself the core would hear it first.
  const escape = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  const announce = (uuid, x, y) => Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid, x, y }, { shiftKey: false }) === false;
`;
