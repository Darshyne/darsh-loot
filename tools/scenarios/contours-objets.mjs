/**
 * Lot 1b (OBJ-19 to OBJ-25, OBJ-47): the look of objects on the ground, GM side and player side. On a temporary scene: « claude
 * player »'s character, a pile the GM drops, six chests made from tiles — A placed by the module with a trap still to discover,
 * E the same image placed without a trap, B a map image without a trap, C with a spotted trap, D with a disarmed one, F with a
 * trap disarmed that nobody ever found — and G, the image of a spotted trap zone put out of play (its region hidden).
 *  1. GM: pile green on a card, A gold + « to discover » pictogram, B gold following its image, C red + pictogram, D and F
 *     orange (the GM always sees the true state), G red.
 *  2. Player (OBJ-21): A looks exactly like E — same look, and the very same texture on the player's client —, C red, D orange,
 *     F gold like a chest without a trap, G nothing of ours (a trap out of play does not exist for players).
 *  3. A's trap found: the player's A turns red with its pictogram.
 *  4. Switches (OBJ-20, OBJ-23): B's outline off draws nothing; C's outline off stays red; the pile's shape follows its image.
 *  5. Colours (OBJ-24): the pile's colour changed, then the original colours back; pictograms unchanged.
 *  6. World outlines off (OBJ-25): the pile keeps its card without a line, B is left as it is, C keeps its pictogram.
 *  7. The three starting worlds (OBJ-25): pile card never touched → outlines on; « rounded » → off, card kept; « off » → off and
 *     the plain icon; « gold » → on. Nothing written: neither the new setting nor the old one.
 *  7 bis. Refresh (review point 3): E's container region deleted: E loses its card at once.
 *  8. Ping (OBJ-47): B set « to discover », found by the character's passive Perception: the player's client draws a ping.
 * Without the bench's player client: steps 2, 3 and 8 not applicable. Restored: settings (stored or not), GM view; the scene,
 * stores and item deleted. Nobody looks at the colours here: what is checked is the look each client computes and draws.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/contours-objets.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const MODULE = "darsh-loot";
const KEYS = ["outlines", "pileFrame", "objectColors", "discoveryVisibility"];
const C = { pile: "#9be37a", container: "#e0b23c", trap: "#e0312b", disarmed: "#f08c2b" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On a client: its looks by tile id, after the scene is shown and drawn. */
const LOOKS = `
  const scene = game.scenes.get(args.scene);
  if ( canvas.scene?.id !== scene.id ) await scene.view();
  for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
  await new Promise(r => setTimeout(r, args.wait ?? 1500));
  const L = await import("/modules/${MODULE}/scripts/runtime/object-look.mjs");
  const out = {};
  for ( const [name, id] of Object.entries(args.tiles) ) {
    const t = scene.tiles.get(id);
    out[name] = { ...(L.lookOf(t) ?? {}), looked: L.tileLooked(t), tex: t?.object?.mesh?.texture?.baseTexture?.uid ?? null };
  }
  return { gm: game.user.isGM, world: L.worldOutlines(), looks: out };`;

export default {
  name: "loot — lot 1b: outlines, colours and pictograms of objects on the ground",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    async function api(fn, args) {
      let r = await ctx.call("call-module-api", { moduleId: MODULE, fn, args, waitMs: 8000 });
      for ( let i = 0; r && (r.settled === false) && (i < 10); i++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 8000 });
      return r?.result;
    }
    const setting = (key, value) => gm(`await game.settings.set("${MODULE}", args.key, args.value); return true;`, { key, value });

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      if ( !player || !actor ) return { missing: true };
      const storage = game.settings.storage.get("world");
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null, settings: {} };
      for ( const k of ${JSON.stringify(KEYS)} ) {
        const doc = storage.getSetting("${MODULE}." + k);
        previous.settings[k] = doc ? { stored: true, value: game.settings.get("${MODULE}", k) } : { stored: false };
      }
      await game.settings.set("${MODULE}", "outlines", true);
      await game.settings.set("${MODULE}", "objectColors", {});
      await game.settings.set("${MODULE}", "discoveryVisibility", "finder");
      const scene = await Scene.create({ name: "DAS Loot — outlines (test)", width: 1500, height: 1100, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        background: { color: "#3b3a33" }, ownership: { default: 2 }, flags: { "${MODULE}": { test: true } } });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 100, y: 500 }]);
      const chest = (x, placed) => ({ texture: { src: "icons/svg/chest.svg" }, x, y: 300, width: 100, height: 100,
        ...(placed ? { flags: { "${MODULE}": { objectTile: true } } } : {}) });
      const tiles = await scene.createEmbeddedDocuments("Tile", [chest(300, true), chest(500, true), chest(700, false), chest(900, false),
        chest(1100, false), chest(1300, false), { ...chest(1100, false), y: 600 }]);
      // Foundry does not always give documents created in one call back in the order asked: found back by place.
      const idAt = (x, y=300) => tiles.find(t => (t.x === x) && (t.y === y)).id;
      const item = await Item.create({ name: "DAS test goblet", type: "loot", img: "icons/containers/kitchenware/goblet-jeweled-gold-red.webp",
        flags: { "${MODULE}": { test: true } } });
      return { previous, scene: scene.id, token: token.id, item: item.uuid, itemId: item.id,
        tileIds: { A: idAt(300), E: idAt(500), B: idAt(700), C: idAt(900), D: idAt(1100), F: idAt(1300), G: idAt(1100, 600) } };`);
    if ( setup?.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(setup?.scene, `test scene created (${JSON.stringify(setup)?.slice(0, 300)})`) ) return;
    ctx.restore(() => gm(`
      const scene = game.scenes.get(args.scene);
      const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await scene?.delete();
      for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" ) await a.delete(); }
      await game.items.get(args.itemId)?.delete();
      const storage = game.settings.storage.get("world");
      for ( const [k, v] of Object.entries(args.previous.settings) ) {
        if ( v.stored ) await game.settings.set("${MODULE}", k, v.value);
        else await storage.getSetting("${MODULE}." + k)?.delete();
      }
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    // The chests: each tile becomes a container; then the traps.
    const behaviors = {};
    for ( const name of ["A", "E", "B", "C", "D", "F"] ) {
      const zone = await api("zoneFromTile", { tileId: setup.tileIds[name], kind: "container", name: `Chest ${name} (test)` });
      if ( !ctx.expect(zone?.id, `chest ${name} made from its tile`) ) return;
      behaviors[name] = zone.id;
    }
    // The tile tool makes no trap any more (TRP-167): a zone trap as those already placed are, on the tile's outline.
    const trapZone = await api("zoneFromTile", { tileId: setup.tileIds.G, kind: "macro", name: "Trap G (test)" });
    await gm(`
      const region = game.scenes.get(args.scene).regions.get(args.region);
      const former = region.behaviors.map(b => b.id);
      await region.createEmbeddedDocuments("RegionBehavior", [{ name: "Trap G", type: "${MODULE}.trap", system: { label: "Trap G (test)" } }]);
      await region.deleteEmbeddedDocuments("RegionBehavior", former);
      return true;`, { scene: setup.scene, region: trapZone?.id });
    if ( !ctx.expect(trapZone?.id, "trap zone made from tile G") ) return;
    const drop = await api("groundDrop", { itemUuid: setup.item, x: 160, y: 760 });
    if ( !ctx.expect(drop?.region, `GM drop (${JSON.stringify(drop)})`) ) return;
    const ids = await gm(`
      const scene = game.scenes.get(args.scene);
      const chest = id => scene.regions.get(id).behaviors.find(b => b.type === "${MODULE}.container");
      const trap = extra => ({ "system.trap": { enabled: true, armed: true, hidden: { enabled: true, found: false }, ...extra } });
      await chest(args.regions.A).update(trap({}));
      await chest(args.regions.C).update(trap({ hidden: { enabled: true, found: true } }));
      await chest(args.regions.D).update(trap({ disarmed: true, armed: false, hidden: { enabled: true, found: true } }));
      await chest(args.regions.F).update(trap({ disarmed: true, armed: false, hidden: { enabled: true, found: false } }));
      const g = scene.regions.get(args.trapZone);
      await g.behaviors.find(b => b.type === "${MODULE}.trap").update({ "system.hidden": { enabled: true, found: true } });
      await g.update({ hidden: true });
      const pile = scene.tiles.find(t => t.getFlag("${MODULE}", "pileTile"));
      return { pile: pile?.id ?? null, chestA: chest(args.regions.A).uuid, chestB: chest(args.regions.B).uuid };`,
    { scene: setup.scene, regions: behaviors, trapZone: trapZone.id });
    if ( !ctx.expect(ids?.pile, "the pile has its tile") ) return;
    const tiles = { pile: ids.pile, ...setup.tileIds };
    const looks = async (wait) => (await gm(LOOKS, { scene: setup.scene, tiles, wait }))?.looks;
    const player = async (wait) => (ctx.asPlayer ? ctx.asPlayer(LOOKS, { scene: setup.scene, tiles, wait }) : null);
    const same = (look, shape, stroke, picto) => look && (look.shape === shape) && (look.stroke === stroke) && (look.picto === picto);

    // 1. GM.
    let g = await looks(2500);
    ctx.log(`GM looks: ${JSON.stringify(g)}`);
    ctx.expect(same(g?.pile, "card", C.pile, null) && g.pile.looked, "GM: the pile is green on a card (OBJ-19)");
    ctx.expect(same(g?.A, "card", C.container, "concealed") && g.A.looked, "GM: A is gold, with the « to discover » pictogram, not red (OBJ-21)");
    ctx.expect(same(g?.E, "card", C.container, null), "GM: E, a chest without a trap, is gold on a card");
    ctx.expect(same(g?.B, "follow", C.container, null) && g.B.looked, "GM: B, a map image, is gold along its own outline (OBJ-20)");
    ctx.expect(same(g?.C, "follow", C.trap, "spotted"), "GM: C, its trap spotted, is red with a pictogram (OBJ-22)");
    ctx.expect(same(g?.D, "follow", C.disarmed, "disarmed"), "GM: D, its trap disarmed, is orange");
    ctx.expect(same(g?.F, "follow", C.disarmed, "disarmed"), "GM: F, disarmed but never found, is orange: the GM sees the true state");
    // TRP-123: a trap's own image has no line in its texture on a GM's client — the GM's drawing by piece gives it its line.
    ctx.expect(same(g?.G, "follow", null, "spotted"), `GM: G, the image of a spotted trap out of play, keeps its pictogram and has no line of its own (${JSON.stringify(g?.G)})`);

    // 2. Player: A tells nothing.
    let p = await player(2500);
    if ( p ) {
      ctx.log(`player looks: ${JSON.stringify(p)}`);
      if ( !ctx.expect(p && !p.gm, "a player client answered") ) return;
      const P = p.looks;
      ctx.expect(same(P.A, "card", C.container, null), "player: A is gold, no pictogram (OBJ-21)");
      ctx.expect(same(P.A, P.E.shape, P.E.stroke, P.E.picto) && P.A.tex && (P.A.tex === P.E.tex),
        `player: A shows the very texture of E, the chest without a trap (${P.A.tex} / ${P.E.tex})`);
      ctx.expect(same(P.C, "follow", C.trap, "spotted"), "player: C red with its pictogram");
      ctx.expect(same(P.D, "follow", C.disarmed, "disarmed"), "player: D orange");
      ctx.expect(same(P.F, P.B.shape, P.B.stroke, P.B.picto) && same(P.F, "follow", C.container, null),
        `player: F, disarmed but never found, is gold like B, a chest without a trap (${JSON.stringify(P.F)})`);
      ctx.expect((P.G.shape === undefined) && !P.G.looked,
        `player: G, the image of a trap out of play, is nothing of ours — no outline, no card (${JSON.stringify(P.G)})`);
      ctx.expect(same(P.pile, "card", C.pile, null), "player: the pile green");
    } else ctx.log("no player client: steps 2, 3 and 8 not applicable");

    // 3. A's trap found: red for the player.
    await gm(`await fromUuidSync(args.a).update({ "system.trap.hidden.found": true }); return true;`, { a: ids.chestA });
    p = await player(1500);
    if ( p ) ctx.expect(same(p.looks.A, "card", C.trap, "spotted") && p.looks.A.looked, `player: A found, red with its pictogram (${JSON.stringify(p.looks.A)})`);

    // 4. Per object switches.
    await gm(`
      const scene = game.scenes.get(args.scene);
      await scene.tiles.get(args.tiles.B).update({ "flags.${MODULE}.outline": false });
      await scene.tiles.get(args.tiles.C).update({ "flags.${MODULE}.outline": false });
      await scene.tiles.get(args.tiles.pile).update({ "flags.${MODULE}.outlineShape": "follow" });
      return true;`, { scene: setup.scene, tiles });
    g = await looks(1500);
    ctx.expect(same(g?.B, "plain", null, null) && !g.B.looked, `B's outline off: nothing drawn on it (OBJ-23) (${JSON.stringify(g?.B)})`);
    ctx.expect(same(g?.C, "follow", C.trap, "spotted"), "C's outline off: still red, a spotted trap shows (TRAPS.md)");
    ctx.expect(same(g?.pile, "follow", C.pile, null), "the pile's shape follows its image when the GM says so (OBJ-20)");
    const switchedBack = await gm(`
      const scene = game.scenes.get(args.scene);
      await scene.tiles.get(args.tiles.B).update({ "flags.${MODULE}.-=outline": null });
      await scene.tiles.get(args.tiles.C).update({ "flags.${MODULE}.-=outline": null });
      await scene.tiles.get(args.tiles.pile).update({ "flags.${MODULE}.-=outlineShape": null });
      return true;`, { scene: setup.scene, tiles });
    ctx.expect(switchedBack, "switches put back");

    // 5. Colours.
    await setting("objectColors", { pile: "#123456" });
    g = await looks(1500);
    ctx.expect(same(g?.pile, "card", "#123456", null), `the GM's pile colour reaches the pile (OBJ-24) (${JSON.stringify(g?.pile)})`);
    ctx.expect(same(g?.C, "follow", C.trap, "spotted"), "the other kinds keep their colour, pictograms unchanged");
    await gm(`const { ObjectColorsWindow } = await import("/modules/${MODULE}/scripts/apps/object-colors.mjs");
      await ObjectColorsWindow.save({}); return true;`);
    g = await looks(1500);
    ctx.expect(same(g?.pile, "card", C.pile, null), "« Original colours »: green again");

    // 6. World outlines off.
    await setting("outlines", false);
    g = await looks(1500);
    ctx.expect(same(g?.pile, "card", null, null) && g.pile.looked, "outlines off: the pile keeps its card, without a line (OBJ-25)");
    ctx.expect(same(g?.B, "plain", null, null) && !g.B.looked, "outlines off: a map image is left as it is");
    ctx.expect(same(g?.C, "plain", null, "spotted") && g.C.looked, "outlines off: C keeps its pictogram");

    // 7. The three starting worlds.
    const world = async (pileFrame) => gm(`
      const storage = game.settings.storage.get("world");
      for ( const k of ["outlines", "pileFrame"] ) await storage.getSetting("${MODULE}." + k)?.delete();
      if ( args.pileFrame ) await game.settings.set("${MODULE}", "pileFrame", args.pileFrame);
      const L = await import("/modules/${MODULE}/scripts/runtime/object-look.mjs");
      Hooks.callAll("${MODULE}.objectLook");
      await new Promise(r => setTimeout(r, 1500));
      const tile = game.scenes.get(args.scene).tiles.get(args.pile);
      return { after: L.worldOutlines(), stored: storage.getSetting("${MODULE}.outlines") ? game.settings.get("${MODULE}", "outlines") : "not stored",
        pileFrame: storage.getSetting("${MODULE}.pileFrame") ? game.settings.get("${MODULE}", "pileFrame") : "not stored",
        look: L.lookOf(tile), looked: L.tileLooked(tile) };`, { pileFrame, scene: setup.scene, pile: ids.pile });
    let w = await world(null);
    ctx.log(`never touched: ${JSON.stringify(w)}`);
    ctx.expect(w?.after?.outlines === true && w.stored === "not stored" && w.pileFrame === "not stored" && w.look?.stroke === C.pile,
      "world that never touched the pile card: outlines on, nothing written");
    w = await world("rounded");
    ctx.log(`card « rounded »: ${JSON.stringify(w)}`);
    ctx.expect(w?.stored === "not stored" && w.after?.outlines === false && w.pileFrame === "rounded" && w.look?.shape === "card" && !w.look.stroke && w.looked,
      "card « rounded »: outlines off, the rounded card kept without a line, the old setting untouched");
    w = await world("off");
    ctx.log(`card « off »: ${JSON.stringify(w)}`);
    ctx.expect(w?.stored === "not stored" && w.after?.outlines === false && w.pileFrame === "off" && w.look?.shape === "plain" && !w.looked,
      "card « off »: outlines off and the plain square icon kept");
    w = await world("gold");
    ctx.expect(w?.stored === "not stored" && w.after?.outlines === true && w.pileFrame === "gold" && w.look?.stroke === C.pile,
      `card « gold »: outlines on, nothing written (${JSON.stringify(w?.look)})`);

    // 7 bis. Refresh: E's container region deleted, E loses its card without anything else touched.
    g = await looks(500);
    ctx.expect(g?.E?.looked, "E drawn with its card before");
    await gm(`await game.scenes.get(args.scene).regions.get(args.region)?.delete(); return true;`, { scene: setup.scene, region: behaviors.E });
    g = await looks(1500);
    ctx.expect((g?.E?.shape === undefined) && !g.E.looked, `E's region deleted: E is no longer drawn as an object (${JSON.stringify(g?.E)})`);

    // 8. Ping.
    if ( !ctx.asPlayer ) return;
    await ctx.asPlayer(`
      window.__dloPings = [];
      const draw = canvas.controls.drawPing.bind(canvas.controls);
      if ( !canvas.controls.__dloSpy ) {
        canvas.controls.__dloSpy = true;
        canvas.controls.drawPing = (point, options) => { window.__dloPings.push({ x: point.x, y: point.y }); return draw(point, options); };
      }
      return true;`, {});
    await gm(`await fromUuidSync(args.b).update({ "system.hidden": { enabled: true, found: false, dc: 1, passive: 60, skill: "prc" } });
      return true;`, { b: ids.chestB });
    await pause(1500);
    await api("hiddenPassive", { tokenId: setup.token });
    await pause(2500);
    const pings = await ctx.asPlayer(`return window.__dloPings ?? [];`, {});
    const found = await gm(`const b = fromUuidSync(args.b); const r = b.parent.bounds;
      return { found: b.system.hidden.found, center: { x: r.x + (r.width / 2), y: r.y + (r.height / 2) }, bounds: [r.x, r.y, r.width, r.height] };`,
    { b: ids.chestB });
    ctx.expect(found?.found === true, `B found by passive Perception (${JSON.stringify(found)})`);
    ctx.expect(Array.isArray(pings) && pings.some(q => Math.abs(q.x - found.center.x) < 2 && Math.abs(q.y - found.center.y) < 2),
      `the finder's player sees a ping on the centre of B's zone (OBJ-47) (${JSON.stringify(pings)})`);
  }
};
