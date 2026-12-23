/**
 * On a hex grid, a click goes to what is under the mouse by the tokens' own shape (their hexagon), as Foundry's hover reads it — not by
 * their rectangle, which reaches into the neighbouring hexes (third review of the corpse click, 2026-12-23).
 *
 * The scene (hex rows, 5 ft), « claude player »'s hero in hand, the Core's « Basic attack on enemy click » on « always »:
 *  - `corpse`: a lootable hostile corpse within reach, and `foe`, a living enemy on a hex of the row above whose rectangle covers a
 *    corner of the corpse's hex. At a point of that corner (`P`: inside the corpse's hexagon and the foe's rectangle, outside the foe's
 *    hexagon) Foundry hovers the corpse: the loot cursor shows, the click searches the corpse and attacks nobody;
 *  - `chest`: a chest on a hex within reach, and `guard`, a living enemy on a hex of the row above. At a point of the chest's hex inside
 *    the guard's rectangle (`Q`) nobody stands on the chest: the loot cursor shows and the click opens it;
 *  - the control: at the centre of its own hex `foe` is attacked by the click;
 *  - `first`, then `second`, two living enemies created in that order on one hex with the same elevation and sort, then `husk`, an
 *    empty corpse, on them: Foundry draws the later-created token on top. The click on that pile strikes `second` (the one drawn on
 *    top under the corpse), not `first` (fourth review).
 * An attack is seen without being made: the Core targets the creature first, and `dnd5e.preUseActivity` is recorded and refused on the
 * player's client. Restored: the settings of both clients, the scenes, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --moteur "<Core worktree>" --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const tok = k => scene.tokens.get(args.tokens[k]);
  const hero = () => tok("hero");
  const send = (type, p, buttons=0) => { const c = canvas.clientCoordinatesFromCanvas(p);
    canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, bubbles: true, cancelable: true, composed: true,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true })); };
  const windows = () => [...foundry.applications.instances.values()].filter(a => a.rendered && !args.keep.includes(a.id));
  const lootWindows = () => windows().filter(a => a.id?.startsWith("darsh-loot-"));
  const closeAll = async () => { for ( const a of windows() ) await a.close({ animate: false }).catch(() => null); };
  const uses = (globalThis.dasHexUses ??= []);
  if ( !globalThis.dasHexHook ) globalThis.dasHexHook = Hooks.on("dnd5e.preUseActivity", activity => { uses.push(activity.type + " — " + activity.item?.name); return false; });
  const keyOf = id => Object.keys(args.tokens).find(k => args.tokens[k] === id) ?? id;
  const targets = () => [...game.user.targets].map(t => keyOf(t.id));
  const shown = () => ({ loot: document.body.dataset.darshLootCursor ?? null, core: document.body.dataset.dnd5eCombatCursor ?? null,
    badge: [...document.querySelectorAll(".dnd5e-combat-hitchance")].some(b => !b.hidden), hover: canvas.tokens.hover ? keyOf(canvas.tokens.hover.id) : null });
  /** Hover the point, read the cursors, click, and say what happened: an attack (target, use), a loot window. */
  const probe = async p => {
    uses.length = 0;
    for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
    hero().object.control({ releaseOthers: true });
    send("pointermove", { x: 60, y: 60 }); await wait(250);
    send("pointermove", p); await wait(150); send("pointermove", { x: p.x + 1, y: p.y }); await wait(450);
    const cursor = shown();
    send("pointerdown", p, 1); await wait(80); send("pointerup", p);
    for ( const end = Date.now() + 2500; (Date.now() < end) && !lootWindows().length && !targets().length && !uses.length; ) await wait(100);
    await wait(600);
    const r = { cursor, attack: targets().length || uses.length ? { targets: targets(), uses: [...uses] } : null, loot: lootWindows().length,
      walked: (hero()._source.x !== args.home.x) || (hero()._source.y !== args.home.y) };
    await closeAll();
    for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
    return r;
  };`;

export default {
  name: "loot — on a hex grid the click goes by the tokens' hexagons: a corpse or a chest beside an enemy's rectangle is searched, the enemy is not attacked",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    const tell = r => JSON.stringify(r);
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      const model = game.actors.find(a => (a.type === "character") && user && a.testUserPermission(user, "OWNER"));
      if ( !user || !model ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const LOOT = ["combatLoot", "corpseLoot", "reach", "autoTreasure", "whoLoots", "freeModeDefault"];
      const before = { paused: game.paused, viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null,
        settings: Object.fromEntries(LOOT.map(k => [k, game.settings.get("darsh-loot", k)])) };
      if ( before.paused ) await game.togglePause(false, { broadcast: true });
      const S = (k, v) => game.settings.set("darsh-loot", k, v);
      await S("combatLoot", "action"); await S("corpseLoot", true); await S("reach", 10); await S("autoTreasure", false); await S("whoLoots", "all"); await S("freeModeDefault", "never");
      const scene = await Scene.create({ name: "DAS Loot — corpse click on a hex grid (test)", width: 1400, height: 1000, padding: 0,
        grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      const grid = scene.grid;
      const at = offset => grid.getTopLeftPoint(offset);
      // The neighbour of a hex in the row above: the leftmost one, or the rightmost one.
      const above = (offset, rightmost) => grid.getAdjacentOffsets(offset).filter(o => o.i === offset.i - 1).sort((a, b) => rightmost ? b.j - a.j : a.j - b.j)[0];
      const cells = { hero: { i: 5, j: 5 }, corpse: { i: 5, j: 6 }, chest: { i: 5, j: 4 } };
      cells.foe = above(cells.corpse, true);
      cells.guard = above(cells.chest, false);
      cells.first = cells.second = cells.husk = { i: 6, j: 5 };
      const data = model.toObject(); delete data._id; delete data.folder;
      const actor = await Actor.create({ ...data, name: "DAS hex hero", flags: TEST, ownership: { default: 0, [user.id]: 3 } });
      const npc = (name, items) => Actor.create({ name, type: "npc", img: "icons/svg/skull.svg", flags: TEST, ownership: { default: 0 },
        system: { attributes: { hp: { value: 9, max: 9 } }, details: { cr: 0.25, type: { value: "humanoid" } } },
        items: items.map(n => ({ name: n, type: "weapon", system: { quantity: 1, properties: ["gear"] } })) });
      const H = CONST.TOKEN_DISPOSITIONS.HOSTILE, F = CONST.TOKEN_DISPOSITIONS.FRIENDLY;
      const actors = {}, tokens = {};
      const [heroToken] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, ...at(cells.hero), disposition: F }]);
      tokens.hero = heroToken.id;
      for ( const [k, items] of Object.entries({ corpse: ["DAS hex sword"], foe: ["DAS hex club"], guard: ["DAS hex spear"], first: ["DAS hex mace"], second: ["DAS hex flail"], husk: [] }) ) {
        actors[k] = await npc("DAS hex " + k, items);
        const t = (await actors[k].getTokenDocument(at(cells[k]))).toObject(); delete t.level;
        const [doc] = await scene.createEmbeddedDocuments("Token", [{ ...t, actorLink: false, disposition: H }]);
        tokens[k] = doc.id;
      }
      await scene.activate();
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const dead = scene.tokens.get(tokens.corpse).actor, husk = scene.tokens.get(tokens.husk).actor;
      for ( const a of [dead, husk] ) {
        await a.update({ "system.attributes.hp.value": 0 });
        for ( let i = 0; i < 12 && !a.statuses.has("dead"); i++ ) await new Promise(r => setTimeout(r, 250));
        if ( !a.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: true, overlay: true });
      }
      const equal = ["first", "second", "husk"].map(k => scene.tokens.get(tokens[k])).every(d => (d.elevation === 0) && (d.sort === scene.tokens.get(tokens.first).sort));
      // The chest: a region that is exactly its hex.
      const [chest] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS hex chest", shapes: [{ type: "polygon", points: grid.getVertices(cells.chest).flatMap(p => [p.x, p.y]) }],
        behaviors: [{ type: "darsh-loot.container", name: "Chest", system: { label: "DAS hex chest" } }] }]);
      for ( let i = 0; i < 20 && !chest.behaviors.contents[0].system.actor; i++ ) await new Promise(done => setTimeout(done, 250));
      await fromUuidSync(chest.behaviors.contents[0].system.actor ?? "", { strict: false })?.createEmbeddedDocuments("Item", [{ name: "DAS hex lantern", type: "loot" }]);
      await new Promise(r => setTimeout(r, 1200));
      return { before, scene: scene.id, hero: actor.id, npcs: Object.values(actors).map(a => a.id), tokens, cells, home: { x: heroToken._source.x, y: heroToken._source.y }, user: user.id, isDead: dead.statuses.has("dead") && husk.statuses.has("dead"), equal,
        hex: grid.isHexagonal, keep: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.id) };`, {}, ""));
    if ( s.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(s.scene && s.hex && s.isDead && s.cells?.foe && s.cells.guard, `the hex test scene is ready (${tell({ hex: s.hex, dead: s.isDead, cells: s.cells })})`) ) return;
    ctx.expect(s.equal, `the two enemies and the corpse on them have the same elevation and sort (${s.equal})`);
    ctx.restore(() => gm(`
      const b = args.before;
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( b.active ) await game.scenes.get(b.active)?.activate();
      if ( b.viewed ) await game.scenes.get(b.viewed)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.hero, ...args.npcs].filter(id => game.actors.has(id)));
      for ( const [k, v] of Object.entries(b.settings) ) await game.settings.set("darsh-loot", k, v);
      if ( b.paused ) await game.togglePause(true, { broadcast: true });
      return true;`, {}, "const scene = game.scenes.get(args.scene);").catch(err => ctx.log(`cleanup: ${err.message}`)));

    // The player's client: the scene, the settings, and the two points — read from the tokens as drawn there.
    const there = await player(`
      await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await wait(200);
      canvas.animatePan({ x: 700, y: 500, scale: 0.6, duration: 0 }); canvas.tokens.activate(); await wait(1000);
      const core = k => game.settings.get("dnd5e-combat", k);
      const was = { clickToLoot: game.settings.get("darsh-loot", "clickToLoot"), clickToAttack: core("clickToAttack"), clickToMove: core("clickToMove"), situationalCursor: core("situationalCursor") };
      await game.settings.set("dnd5e-combat", "clickToAttack", "always"); await game.settings.set("dnd5e-combat", "clickToMove", "off");
      await game.settings.set("dnd5e-combat", "situationalCursor", true); await wait(200);
      const inHex = (t, p) => t.hitArea.contains(p.x - t.x, p.y - t.y), inBox = (t, p) => t.bounds.contains(p.x, p.y);
      const same = (p, cell) => { const o = canvas.grid.getOffset(p); return (o.i === cell.i) && (o.j === cell.j); };
      /** A point of that hex inside the rectangle of the token of the row above and outside its hexagon; the deepest one found. */
      const corner = (cell, other, also=() => true) => {
        const o = other.object, c = canvas.grid.getCenterPoint(cell);
        let best = null;
        for ( let y = c.y - 70; y <= c.y; y += 2 ) for ( let x = c.x - 60; x <= c.x + 60; x += 2 ) {
          const p = { x, y };
          if ( !same(p, cell) || !inBox(o, p) || inHex(o, p) || !also(p) ) continue;
          const depth = Math.min(o.bounds.bottom - y, x - o.bounds.left, o.bounds.right - x);
          if ( !best || (depth > best.depth) ) best = { x, y, depth };
        }
        return best && { x: best.x, y: best.y };
      };
      const corpse = tok("corpse").object;
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, owner: hero().isOwner, was,
        P: corner(args.cells.corpse, tok("foe"), p => inHex(corpse, p)), Q: corner(args.cells.chest, tok("guard")),
        foe: canvas.grid.getCenterPoint(args.cells.foe), pile: canvas.grid.getCenterPoint(args.cells.husk), shape: tok("foe").object.hitArea?.constructor?.name ?? null,
        keep: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.id) };`, { keep: [] });
    if ( !ctx.expect(there?.on && !there.gm && there.owner, `the player's client shows the hex scene (${tell({ on: there?.on, gm: there?.gm, owner: there?.owner, shape: there?.shape })})`) ) return;
    ctx.restorePlayer(TOOLS + `
      if ( globalThis.dasHexHook ) { Hooks.off("dnd5e.preUseActivity", globalThis.dasHexHook); globalThis.dasHexHook = null; }
      await game.settings.set("darsh-loot", "clickToLoot", args.was.clickToLoot);
      for ( const k of ["clickToAttack", "clickToMove", "situationalCursor"] ) await game.settings.set("dnd5e-combat", k, args.was[k]);
      return true;`, { ...s, keep: [], was: there.was });
    if ( !ctx.expect(!!there.P && !!there.Q, `a point of the corpse's hex inside the foe's rectangle (P ${tell(there.P)}) and one of the chest's hex inside the guard's (Q ${tell(there.Q)}) exist`) ) return;
    const at = async (loot, point) => {
      await player(`await game.settings.set("darsh-loot", "clickToLoot", args.loot); await wait(150); return true;`, { loot, keep: there.keep });
      return player(`return probe(args.point);`, { point, keep: there.keep });
    };

    // 1. On the corpse's hex, inside the neighbouring enemy's rectangle.
    const p = await at("reach", there.P);
    ctx.log(`P, click-to-loot « In reach »: ${tell(p)}`);
    ctx.expect(p?.cursor?.hover === "corpse", `at P Foundry hovers the corpse, not the enemy of the next hex (${tell(p?.cursor)})`);
    ctx.expect(p?.cursor?.loot === "loot" && !p.cursor.badge && !p.cursor.core, `at P the loot cursor shows, with no attack preview on the neighbour (${tell(p?.cursor)})`);
    ctx.expect(!p?.attack && (p?.loot === 1), `at P the click searches the corpse and attacks nobody (${tell(p)})`);
    const never = await at("off", there.P);
    ctx.log(`P, click-to-loot « Never »: ${tell(never)}`);
    ctx.expect(never?.cursor?.loot === "loot" && !never.cursor.badge && !never.attack && !never.loot, `at P on « Never »: the loot cursor shows, the click attacks nobody and opens nothing (${tell(never)})`);

    // 2. On the chest's hex, inside the rectangle of the enemy of the row above.
    const q = await at("reach", there.Q);
    ctx.log(`Q, click-to-loot « In reach »: ${tell(q)}`);
    ctx.expect(q?.cursor?.loot === "loot" && !q.cursor.badge && !q.cursor.core, `at Q nobody stands on the chest: the loot cursor shows, no attack preview (${tell(q?.cursor)})`);
    ctx.expect(!q?.attack && (q?.loot === 1) && !q.walked, `at Q the click opens the chest and attacks nobody (${tell(q)})`);

    // 3. The control: on its own hex the enemy is attacked.
    const foe = await at("reach", there.foe);
    ctx.log(`the foe's own hex: ${tell(foe)}`);
    ctx.expect(!foe?.cursor?.loot && foe?.cursor?.badge && foe.attack?.targets?.includes("foe") && !foe.loot, `on its own hex the enemy is attacked by the click (${tell(foe)})`);

    // 4. Two equal enemies under an empty corpse: the one Foundry draws on top (the later-created) is struck.
    const pile = await at("reach", there.pile);
    ctx.log(`the pile of equal tokens: ${tell(pile)}`);
    ctx.expect(pile?.cursor?.hover === "husk", `on the pile Foundry hovers the corpse, created last (${tell(pile?.cursor)})`);
    ctx.expect(pile?.cursor?.badge && (pile.attack?.targets?.length === 1) && (pile.attack.targets[0] === "second") && !pile.loot,
      `under that corpse the click strikes « second », drawn above « first » (${tell(pile)})`);
  }
};
