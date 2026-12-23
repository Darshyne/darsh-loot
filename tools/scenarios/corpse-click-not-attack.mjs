/**
 * A left click does what the hover cursor shows, with the Core's « Basic attack on enemy click » on: a corpse that shows the loot cursor
 * is never attacked. Played with real mouse events on the canvas, by the real player client and by the GM client, out of combat and in
 * combat, for every value of the Core's `clickToAttack` (always / combat / off) and of `clickToLoot` (off / reach / walk).
 *
 * The scene (5 ft squares), « claude player »'s hero in hand:
 *  - `near`: a lootable hostile corpse on the next square; `far`: the same 45 ft away — out of combat « In reach » opens its window to
 *    look only and « Walk there » walks then opens; in combat it shows « too far » and the click does nothing;
 *  - `bare`: a hostile corpse with nothing to take, `fallen`: a dead hostile character, which is no corpse to Loot (no loot cursor, and
 *    no attack either: the Core never attacks a dead creature on a plain click, its §813);
 *  - `foe`: a living enemy (the control: the click attacks it whenever the Core's setting says so);
 *  - `rider`: a living enemy standing on a lootable corpse; `keeper`: a living enemy standing on a chest — both within reach: when the
 *    Core's click attacks them they win the click and the cursor (Core §813), otherwise the click opens what lies under them on
 *    « In reach » and « Walk there », and on « Never » nothing shows and nothing opens;
 *  - `farRider`: a living enemy standing on a lootable corpse 45 ft away (never « too far »: out of reach, the click is the enemy's);
 *  - `lower`: a living enemy under a lootable corpse created after it (`upper`) and drawn above it, with no `sort` to help: Foundry
 *    hovers the corpse, and the enemy still wins the click when the Core attacks;
 *  - `box`: a chest nothing stands on, within reach; `farBox`: the same 20 ft away. With click-to-loot on « Never » they show the loot
 *    cursor and the click does nothing — the Core's click-to-move does not walk the character onto them (owner, 2026-12-23: « Rien,
 *    comme un cadavre »); in combat and out of reach the click stays the Core's whatever the setting (0.25.0): with movement left the
 *    character walks there, with none left the Core's refusal window opens;
 *  - `pet`: a dead creature the player owns (OBJ-52: its click is Foundry's, never loot, never an attack);
 *  - `victim` (lootable) and `husk` (nothing to take): a living enemy killed, then raised, under a mouse that does not move: the cursor
 *    and the Core's hit chance follow.
 * And a walk (the Core's click-to-move) that a click on the corpse stops, although that click is not the Core's.
 * An attack is seen without being made: the Core targets the creature before anything else, and `dnd5e.preUseActivity` is recorded and
 * refused on the player's client. Restored: the settings of both clients, the scenes, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const tok = k => scene.tokens.get(args.tokens[k]);
  const hero = () => tok("hero");
  const send = (type, p, buttons=0) => { const c = canvas.clientCoordinatesFromCanvas(p);
    canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, bubbles: true, cancelable: true, composed: true,
      button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true })); };
  const center = t => ({ x: t._source.x + 50, y: t._source.y + 50 });
  const windows = () => [...foundry.applications.instances.values()].filter(a => a.rendered && !args.keep.includes(a.id));
  const lootWindows = () => windows().filter(a => a.id?.startsWith("darsh-loot-"));
  const closeAll = async () => { for ( const a of windows() ) await a.close({ animate: false }).catch(() => null); };
  const uses = (globalThis.dasClickUses ??= []);
  if ( !globalThis.dasClickHook ) globalThis.dasClickHook = Hooks.on("dnd5e.preUseActivity", activity => { uses.push(activity.type + " — " + activity.item?.name); return false; });
  const targets = () => [...game.user.targets].map(t => Object.keys(args.tokens).find(k => args.tokens[k] === t.id) ?? t.id);
  const shown = () => ({ loot: document.body.dataset.darshLootCursor ?? null, core: document.body.dataset.dnd5eCombatCursor ?? null,
    badge: [...document.querySelectorAll(".dnd5e-combat-hitchance")].some(b => !b.hidden) });
  /** Hover the point, read the cursors, click, and say what happened: an attack (target, use), a loot window, a walk. */
  const probe = async key => {
    const p = args.points?.[key] ?? center(tok(key)), from = { x: hero()._source.x, y: hero()._source.y };
    uses.length = 0;
    for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
    hero().object.control({ releaseOthers: true });
    send("pointermove", { x: 1550, y: 950 }); await wait(250);
    send("pointermove", p); await wait(150); send("pointermove", { x: p.x + 2, y: p.y + 2 }); await wait(450);
    const cursor = shown();
    send("pointerdown", p, 1); await wait(80); send("pointerup", p);
    for ( const end = Date.now() + 2500; (Date.now() < end) && !lootWindows().length && !targets().length && !uses.length; ) await wait(100);
    // A walk (the Core's approach, Loot's « go there »): until the token stands still.
    for ( let last = null, still = 0, end = Date.now() + 9000; (Date.now() < end) && (still < 4); ) {
      const now = hero()._source.x + "," + hero()._source.y + "," + !!hero().object?.animationContexts?.size;
      still = (now === last) ? still + 1 : 0; last = now; await wait(200);
    }
    await wait(400);
    // The loot window, when one opened: does it only let look (« too far »: its note, the grid and « Take all » disabled)?
    const el = lootWindows()[0]?.element ?? null, others = windows().filter(a => !a.id?.startsWith("darsh-loot-"));
    const look = el && { note: !!el.querySelector(".dlo-blocked"), grid: el.querySelector(".dlo-grid")?.classList.contains("disabled") ?? null, takeAll: el.querySelector('[data-action="takeAll"]')?.disabled ?? null };
    const r = { cursor, attack: targets().length || uses.length ? { targets: targets(), uses: [...uses] } : null, loot: lootWindows().length, look,
      // The Core's refusal window (« Use anyway » / « Give up », askAnyway in its runtime/turn/turn.mjs): its answer to a move it may not make.
      other: others.map(a => a.id), anyway: others.some(a => !!a.element?.querySelector('button[data-action="go"]') && !!a.element.querySelector('button[data-action="cancel"]')), walked: (hero()._source.x !== from.x) || (hero()._source.y !== from.y),
      selected: canvas.tokens.controlled.map(t => Object.keys(args.tokens).find(k => args.tokens[k] === t.id) ?? t.id) };
    await closeAll();
    for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
    return r;
  };`;

const ATTACK_MODES = ["always", "combat", "off"];
const LOOT_MODES = ["off", "reach", "walk"];
const KEYS = ["near", "far", "bare", "fallen", "foe", "rider", "keeper", "farRider", "lower", "pet"];

export default {
  name: "loot — a click does what the cursor shows: a lootable corpse is searched, never attacked by the Core's click attack",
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
      const scene = await Scene.create({ name: "DAS Loot — corpse click, not an attack (test)", width: 1600, height: 1000, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      const data = model.toObject(); delete data._id; delete data.folder;
      const actor = await Actor.create({ ...data, name: "DAS click hero", flags: TEST, ownership: { default: 0, [user.id]: 3 } });
      const npc = (name, items, ownership={}, type="npc") => Actor.create({ name, type, img: "icons/svg/skull.svg", flags: TEST, ownership: { default: 0, ...ownership },
        system: { attributes: { hp: { value: 9, max: 9 } }, ...((type === "npc") ? { details: { cr: 0.25, type: { value: "humanoid" } } } : {}) },
        items: items.map(n => ({ name: n, type: "weapon", system: { quantity: 1, properties: ["gear"] } })) });
      const H = CONST.TOKEN_DISPOSITIONS.HOSTILE, F = CONST.TOKEN_DISPOSITIONS.FRIENDLY;
      const cast = { near: [500, 300, ["DAS test sword"], H, true], far: [1300, 300, ["DAS test axe"], H, true], bare: [300, 300, [], H, true], fallen: [200, 300, ["DAS test helm"], H, true], foe: [400, 400, ["DAS test club"], H, false],
        under: [500, 400, ["DAS test bow"], H, true], rider: [500, 400, ["DAS test spear"], H, false], keeper: [300, 400, ["DAS test whip"], H, false],
        farUnder: [1300, 500, ["DAS test dagger"], H, true], farRider: [1300, 500, ["DAS test pike"], H, false], victim: [300, 200, ["DAS test ring"], H, false], husk: [200, 200, [], H, false],
        lower: [500, 200, ["DAS test flail"], H, false], upper: [500, 200, ["DAS test cloak"], H, true], pet: [400, 200, ["DAS test collar"], F, true] };
      const actors = {}, tokens = {};
      const [heroToken] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 400, y: 300, disposition: F }]);
      tokens.hero = heroToken.id;
      for ( const [k, [x, y, items, disposition]] of Object.entries(cast) ) {
        actors[k] = await npc("DAS click " + k, items, (k === "pet") ? { [user.id]: 3 } : {}, (k === "fallen") ? "character" : "npc");
        // The prototype's data without its level: getTokenDocument gives the level of the scene the GM views, not one of this scene.
        const data = (await actors[k].getTokenDocument({ x, y })).toObject(); delete data.level;
        const [t] = await scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, disposition, sort: ["under", "farUnder"].includes(k) ? -10 : 0 }]);
        tokens[k] = t.id;
      }
      await scene.activate();
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      for ( const [k, row] of Object.entries(cast) ) {
        if ( !row[4] ) continue;
        const a = scene.tokens.get(tokens[k]).actor;
        await a.update({ "system.attributes.hp.value": 0 });
        for ( let i = 0; i < 12 && !a.statuses.has("dead"); i++ ) await new Promise(r => setTimeout(r, 250));   // the engine marks it dead
        if ( !a.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: true, overlay: true });
      }
      // Three chests: under the keeper, and two that nothing stands on (box within reach of the hero, farBox 20 ft away).
      const boxes = { keeper: [300, 400], box: [600, 300], farBox: [900, 300] };
      let chest = null;
      for ( const [k, [x, y]] of Object.entries(boxes) ) {
        const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS click chest " + k, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }],
          behaviors: [{ type: "darsh-loot.container", name: "Chest", system: { label: "DAS click chest " + k } }] }]);
        for ( let i = 0; i < 20 && !region.behaviors.contents[0].system.actor; i++ ) await new Promise(done => setTimeout(done, 250));
        await fromUuidSync(region.behaviors.contents[0].system.actor ?? "", { strict: false })?.createEmbeddedDocuments("Item", [{ name: "DAS test lantern " + k, type: "loot" }]);
        chest ??= region;
      }
      await new Promise(r => setTimeout(r, 1200));
      const dead = Object.fromEntries(Object.keys(cast).map(k => [k, scene.tokens.get(tokens[k]).actor.statuses.has("dead")]));
      return { before, scene: scene.id, hero: actor.id, npcs: Object.values(actors).map(a => a.id), tokens, dead, chest: chest.id, user: user.id,
        points: { box: { x: 650, y: 350 }, farBox: { x: 950, y: 350 } },
        keep: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.id) };`, {}, ""));
    if ( s.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(s.scene && s.dead?.near && s.dead.far && s.dead.bare && s.dead.fallen && s.dead.under && s.dead.farUnder && s.dead.pet && !s.dead.foe && !s.dead.farRider && !s.dead.lower && s.dead.upper, `the test scene is ready (${tell(s.dead)})`) ) return;
    ctx.restore(() => gm(`
      const b = args.before;
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( b.active ) await game.scenes.get(b.active)?.activate();
      if ( b.viewed ) await game.scenes.get(b.viewed)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.hero, ...args.npcs].filter(id => game.actors.has(id)));
      for ( const [k, v] of Object.entries(b.settings) ) await game.settings.set("darsh-loot", k, v);
      if ( b.paused ) await game.togglePause(true, { broadcast: true });
      return true;`, {}, "const scene = game.scenes.get(args.scene);").catch(err => ctx.log(`cleanup: ${err.message}`)));

    const READY = `
      await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await wait(200);
      canvas.animatePan({ x: 800, y: 500, scale: 0.6, duration: 0 }); canvas.tokens.activate(); await wait(1000);
      const core = k => game.settings.get("dnd5e-combat", k);
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, view: [innerWidth, innerHeight], owner: hero().isOwner, pet: tok("pet").isOwner, near: tok("near").isOwner,
        keep: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.id),
        was: { clickToLoot: game.settings.get("darsh-loot", "clickToLoot"), clickToAttack: core("clickToAttack"), clickToMove: core("clickToMove"), situationalCursor: core("situationalCursor") } };`;
    const RESTORE = `
      if ( globalThis.dasClickHook ) { Hooks.off("dnd5e.preUseActivity", globalThis.dasClickHook); globalThis.dasClickHook = null; }
      await game.settings.set("darsh-loot", "clickToLoot", args.was.clickToLoot);
      for ( const k of ["clickToAttack", "clickToMove", "situationalCursor"] ) await game.settings.set("dnd5e-combat", k, args.was[k]);
      return true;`;
    const MODES = `await game.settings.set("dnd5e-combat", "clickToAttack", args.attack); await game.settings.set("darsh-loot", "clickToLoot", args.loot);
      await game.settings.set("dnd5e-combat", "situationalCursor", true); await wait(150); return true;`;

    const there = await player(READY, { keep: [] });
    if ( !ctx.expect(there?.on && !there.gm && there.owner && there.pet && !there.near, `the player's client shows the scene (${tell(there)})`) ) return;
    ctx.restorePlayer(TOOLS + RESTORE, { ...s, keep: [], was: there.was });
    ctx.log(`player's settings before: ${tell(there.was)}`);
    const reset = (fresh=false) => gm(`if ( (hero()._source.x !== 400) || (hero()._source.y !== 300) ) await hero().move({ x: 400, y: 300, elevation: 0, action: "displace" }, { animate: false });
      if ( args.fresh ) await hero().clearMovementHistory();   // its movement of the turn, whole again
      const c = game.combats.find(c => c.scene?.id === scene.id);
      if ( c && (c.combatant?.tokenId !== hero().id) ) await c.update({ turn: c.turns.findIndex(t => t.tokenId === hero().id) });
      await wait(500); return true;`, { fresh });

    /** One table: every target for every pair of settings, on one client. */
    const table = async (label, run, { attacks=ATTACK_MODES, loots=LOOT_MODES, keys=KEYS, keep }) => {
      const rows = {};
      for ( const attack of attacks ) for ( const loot of loots ) {
        await run(MODES, { attack, loot, keep });
        for ( const key of keys ) {
          await reset();
          const r = await run(`return probe(args.key);`, { key, keep });
          rows[`${attack}/${loot}/${key}`] = r;
          ctx.log(`${label} | attack ${attack} | loot ${loot} | ${key}: cursor ${tell(r?.cursor)} → ${r?.attack ? `ATTACK ${tell(r.attack)}` : "no attack"}, loot windows ${r?.loot}, walked ${r?.walked}${r?.other?.length ? `, other windows ${tell(r.other)}` : ""}, in hand ${tell(r?.selected)}`);
        }
      }
      return rows;
    };
    /** The rule, checked on a table. */
    const check = (label, rows, { combat, isGM=false }) => {
      for ( const [id, r] of Object.entries(rows) ) {
        const [attack, loot, key] = id.split("/");
        const coreAttacks = !isGM && ((attack === "always") || ((attack === "combat") && combat));
        const lootCursor = r?.cursor?.loot ?? null;
        const where = `${label}, attack ${attack}, loot ${loot}, ${key}`;
        // What the cursor shows is what the click does.
        if ( lootCursor ) ctx.expect(!r.attack, `${where}: the ${lootCursor} cursor shows, the click attacks nothing (${tell(r.attack)})`);
        if ( lootCursor ) ctx.expect(!r.cursor.badge && !r.cursor.core, `${where}: no attack preview under the ${lootCursor} cursor (${tell(r.cursor)})`);
        if ( ["near", "far"].includes(key) ) ctx.expect(!r?.attack, `${where}: a lootable corpse is never attacked by a click (${tell(r?.attack)})`);
        if ( (key === "near") && (loot !== "off") && !isGM ) ctx.expect(lootCursor === "loot" && r.loot === 1, `${where}: the click opens the corpse (${tell(r)})`);
        // Out of reach. Out of combat: « In reach » opens the window to look only, « Walk there » walks first. In combat: « too far »,
        // and the click does nothing — it opens nothing and the character does not walk.
        if ( (key === "far") && (loot !== "off") && !isGM ) {
          if ( combat ) ctx.expect(lootCursor === "far" && !r.cursor.core && !r.loot && !r.walked, `${where}: in combat a corpse out of reach — « too far », the click opens nothing and the character does not walk (${tell(r)})`);
          else if ( loot === "reach" ) ctx.expect(lootCursor === "far" && (r.loot === 1) && r.look?.note && (r.look.takeAll === true) && !r.walked, `${where}: a corpse out of reach — the window opens to look only, the character does not walk (${tell(r)})`);
          else ctx.expect(lootCursor === "go" && (r.loot === 1) && r.walked && !r.look?.note, `${where}: a corpse out of reach — the character walks within reach, then the corpse opens (${tell(r)})`);
        }
        // Owner, 2026-12-23: with click-to-loot off the plain click does nothing — searching stays on the right click.
        if ( ["near", "far"].includes(key) && (loot === "off") && !isGM ) ctx.expect(!!lootCursor && !r.loot, `${where}: click-to-loot off — the cursor shows, the click opens nothing (${tell(r)})`);
        // A living enemy stands on it. The Core's click attacks it: it wins the click and the cursor, in reach of the loot or not (Core
        // §813). Otherwise our cursor only when the click opens what lies under, and nobody is attacked.
        if ( ["rider", "keeper", "farRider", "lower"].includes(key) && !isGM && coreAttacks ) ctx.expect(!lootCursor && !!r?.attack && !r.loot && !!r.cursor?.core, `${where}: the living enemy wins — the attack's cursor, the click attacks it, nothing opens (${tell(r)})`);
        if ( ["rider", "keeper", "lower"].includes(key) && !isGM && !coreAttacks ) {
          // Within reach: « Never » shows nothing and opens nothing; « In reach » and « Walk there » open what lies under the creature.
          if ( loot === "off" ) ctx.expect(!r?.attack && !lootCursor && !r.loot && !r.walked, `${where}: click-to-loot off — no loot cursor under a creature, nothing opens, the creature is left alone (${tell(r)})`);
          else ctx.expect(!r?.attack && (lootCursor === "loot") && (r.loot === 1) && !r.walked && !r.look?.note, `${where}: within reach, the click opens what lies under the creature, to take from; the creature is left alone (${tell(r)})`);
        }
        if ( (key === "farRider") && !isGM && !coreAttacks ) {
          // Out of reach: only « Walk there », out of combat, opens it (the character walks first); otherwise nothing shows, nothing opens.
          if ( !combat && (loot === "walk") ) ctx.expect(!r?.attack && (lootCursor === "go") && (r.loot === 1) && r.walked, `${where}: the character walks within reach, then what lies under the creature opens (${tell(r)})`);
          else ctx.expect(!r?.attack && !lootCursor && !r.loot && !r.walked, `${where}: out of reach under a creature — no loot cursor, nothing opens, the character does not walk (${tell(r)})`);
        }
        if ( key === "farRider" ) ctx.expect(lootCursor !== "far", `${where}: never « too far » under a creature (${tell(r?.cursor)})`);
        if ( key === "foe" ) ctx.expect(!!r?.attack === coreAttacks && !r.loot, `${where}: a living enemy is ${coreAttacks ? "attacked" : "left alone"} (${tell(r?.attack)})`);
        // Core §813: a dead creature is never attacked by a plain click, lootable or not — and shows no attack preview.
        if ( ["bare", "fallen"].includes(key) ) ctx.expect(!lootCursor && !r.loot && !r?.attack && !r.cursor?.badge && !r.cursor?.core, `${where}: ${(key === "bare") ? "a corpse with nothing to take" : "a dead creature that is no corpse to Loot"} — no loot, no attack, no attack preview (${tell(r)})`);
        if ( key === "pet" ) ctx.expect(!lootCursor && !r?.attack && !r.loot, `${where}: one's own dead creature — no loot, no attack (${tell(r)})`);
      }
    };

    /**
     * A chest nothing stands on, the Core's click-to-move on (« always ») and its click attack too: for every value of click-to-loot,
     * what the click on `box` and on `farBox` does. On « Never » the cursor shows and the click does nothing — no walk.
     */
    const chests = async (label, run, { combat, isGM=false, loots=LOOT_MODES, keys=["box", "farBox"], keep, was }) => {
      for ( const loot of loots ) {
        await run(`await game.settings.set("dnd5e-combat", "clickToMove", "always"); ${MODES}`, { attack: "always", loot, keep });
        for ( const key of keys ) {
          await reset(combat);   // in combat, the hero's movement of the turn is whole again
          const r = await run(`return probe(args.key);`, { key, keep });
          const where = `${label}, loot ${loot}, ${key}`;
          ctx.log(`${where}: cursor ${tell(r?.cursor)} → loot windows ${r?.loot}, walked ${r?.walked}, attack ${tell(r?.attack)}, in hand ${tell(r?.selected)}`);
          const shows = r?.cursor?.loot ?? null;
          ctx.expect(!r?.attack, `${where}: nothing is attacked (${tell(r?.attack)})`);
          // 0.25.0, unchanged: in combat a chest out of reach leaves the click to the Core, whatever click-to-loot says — its movement
          // cursor shows beside our « too far », and the click moves the character there: with its movement whole it walks, nothing opens.
          if ( combat && (key === "farBox") ) {
            ctx.expect(shows === "far" && !!r.cursor.core && !r.loot && r.walked && !r.anyway,
              `${where}: in combat and out of reach, movement left — the click stays the Core's: its cursor shows beside « too far », the character walks there, nothing opens (${tell(r)})`);
            if ( loot !== "off" ) continue;
            // The same click once that movement is spent (the hero is put back each time, its walks still count; a fast character needs
            // more than one): the Core's own refusal window (« Use anyway » / « Give up »), no walk.
            let spent = r, walks = 1;
            for ( ; (walks < 6) && spent?.walked; walks++ ) {
              await reset();
              spent = await run(`return probe(args.key);`, { key, keep });
            }
            ctx.log(`${where}, movement spent after ${walks - 1} walk(s): cursor ${tell(spent?.cursor)} → loot windows ${spent?.loot}, walked ${spent?.walked}, refusal window ${spent?.anyway}`);
            ctx.expect(!!spent?.cursor?.loot && !spent.loot && !spent.walked && spent.anyway && !spent.attack,
              `${where}: the same click with no movement left — the Core's refusal window opens, the character does not walk, nothing opens (${tell(spent)})`);
          }
          else if ( loot === "off" ) {
            // The selection is Foundry's: a player keeps the character in hand; for a GM a click on the ground releases it, as anywhere.
            ctx.expect(shows === ((key === "box") ? "loot" : "far") && !r.cursor.core && !r.loot && !r.walked && (isGM || r.selected?.includes("hero")),
              `${where}: « Never » — the ${shows} cursor shows without the Core's, the click opens nothing and the character does not walk (${tell(r)})`);
          }
          else if ( key === "box" ) ctx.expect(shows === "loot" && (r.loot === 1) && !r.walked && !r.look?.note && (r.look?.takeAll === false), `${where}: the click opens the chest, to take from (${tell(r)})`);
          else if ( !combat && (loot === "walk") ) ctx.expect(shows === "go" && (r.loot === 1) && r.walked, `${where}: the character walks within reach, then the chest opens (${tell(r)})`);
          // Out of reach with click-to-loot on « In reach » (as on main): the « too far » cursor, and the click opens the window to LOOK only
          // — it says « too far », nothing can be taken (the grid and « Take all » are disabled) —; the character does not walk.
          else if ( !combat ) ctx.expect(shows === "far" && !r.cursor.core && !r.walked && (r.loot === 1) && r.look?.note && (r.look.grid === true) && (r.look.takeAll === true),
            `${where}: « too far » — the window opens to look only (its note, nothing to take), the character does not walk (${tell(r)})`);
        }
      }
      await run(`await game.settings.set("dnd5e-combat", "clickToMove", args.was); return true;`, { keep, was });
    };

    // 1. The player, out of combat.
    const out = await table("player, out of combat", player, { keep: there.keep });
    check("player, out of combat", out, { combat: false });

    // 2. The GM, the hero in hand, out of combat (for a GM a left click on a token is Foundry's: it selects).
    const gmThere = await gm(READY, { keep: [] });
    ctx.restore(() => gm(RESTORE, { keep: [], was: gmThere.was }));
    const gmOut = await table("GM, out of combat", gm, { attacks: ["always"], keys: ["near", "far", "bare", "fallen", "foe"], keep: gmThere.keep });
    check("GM, out of combat", gmOut, { combat: false, isGM: true });

    // 2 bis. A chest nothing stands on: the player for every value of click-to-loot; the GM with the hero in hand, on « Never ».
    await chests("player, out of combat", player, { combat: false, keep: there.keep, was: there.was.clickToMove });
    await chests("GM, out of combat", gm, { combat: false, isGM: true, loots: ["off"], keys: ["box"], keep: gmThere.keep, was: gmThere.was.clickToMove });

    // 3. Under a still mouse: the hovered enemy dies, then is raised — the cursor and the Core's attack preview follow. `victim` leaves a
    // lootable corpse (our cursor appears), `husk` an empty one (nothing of ours: the Core alone must drop its preview, its §813).
    await player(MODES, { attack: "always", loot: "off", keep: there.keep });
    for ( const [key, lootable] of [["victim", true], ["husk", false]] ) {
      await reset();
      const alive = await player(`hero().object.control({ releaseOthers: true });
        const p = center(tok(args.key));
        send("pointermove", { x: 1550, y: 950 }); await wait(250);
        send("pointermove", p); await wait(150); send("pointermove", { x: p.x + 2, y: p.y + 2 }); await wait(450);
        return shown();`, { keep: there.keep, key });
      ctx.expect(!alive?.loot && alive?.badge && (alive.core === "melee"), `${key}, a living enemy under the mouse: the Core's attack preview (${tell(alive)})`);
      await gm(`const a = tok(args.key).actor;
        await a.update({ "system.attributes.hp.value": 0 });
        for ( let i = 0; i < 12 && !a.statuses.has("dead"); i++ ) await wait(250);
        if ( !a.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: true, overlay: true });
        await wait(900); return true;`, { key });
      const killed = await player(`await wait(300); return shown();`, { keep: there.keep });
      ctx.expect((killed?.loot ?? null) === (lootable ? "loot" : null) && !killed?.badge && !killed?.core, `${key} dies, the mouse does not move: ${lootable ? "the loot cursor" : "no cursor of ours"}, no attack preview left (${tell(killed)})`);
      await gm(`const a = tok(args.key).actor;
        for ( const e of a.effects.filter(e => e.statuses.has("dead")) ) await e.delete();
        await a.update({ "system.attributes.hp.value": 9 });
        await wait(900); return a.statuses.has("dead");`, { key });
      const raised = await player(`await wait(300); return shown();`, { keep: there.keep });
      ctx.expect(!raised?.loot && raised?.badge && (raised.core === "melee"), `${key} is raised, the mouse does not move: the Core's attack preview is back (${tell(raised)})`);
    }

    // 4. A walk (click-to-move) is stopped by a click on the corpse, although the Core does not get that click (§99).
    const walk = await player(`await game.settings.set("dnd5e-combat", "clickToMove", "always"); await wait(150);
      hero().object.control({ releaseOthers: true });
      const to = { x: 1450, y: 850 }, corpse = center(tok("near"));
      send("pointermove", to); await wait(200);
      send("pointerdown", to, 1); await wait(60); send("pointerup", to);
      for ( const end = Date.now() + 3000; (Date.now() < end) && (hero()._source.x === 400) && (hero()._source.y === 300); ) await wait(50);
      const started = (hero()._source.x !== 400) || (hero()._source.y !== 300);
      send("pointermove", corpse); await wait(80);
      send("pointerdown", corpse, 1); await wait(60); send("pointerup", corpse);
      for ( let last = null, still = 0, end = Date.now() + 12000; (Date.now() < end) && (still < 5); ) {
        const now = hero()._source.x + "," + hero()._source.y + "," + !!hero().object?.animationContexts?.size;
        still = (now === last) ? still + 1 : 0; last = now; await wait(200);
      }
      const r = { started, at: [hero()._source.x, hero()._source.y], attack: targets().length || uses.length, loot: lootWindows().length };
      await closeAll();
      await game.settings.set("dnd5e-combat", "clickToMove", args.was);
      return r;`, { keep: there.keep, was: there.was.clickToMove });
    ctx.log(`walk stopped by a click on the corpse: ${tell(walk)}`);
    ctx.expect(walk?.started && ((walk.at[0] < 1300) || (walk.at[1] < 700)) && !walk.attack && !walk.loot, `the character was walking to (1400, 800): the click on the corpse stops it on the way, attacks nothing, opens nothing (${tell(walk)})`);

    // 5. In combat, on the hero's turn.
    const fight = await gm(`
      const combat = await Combat.implementation.create({ scene: scene.id });
      await combat.createEmbeddedDocuments("Combatant", ["hero", "foe", "rider", "keeper", "farRider", "lower"].map(k => ({ tokenId: args.tokens[k], sceneId: scene.id })));
      await combat.activate();
      await combat.startCombat();
      await combat.update({ turn: combat.turns.findIndex(c => c.tokenId === hero().id) });
      await wait(800);
      return { started: combat.started, active: game.combat?.id === combat.id, mine: combat.combatant?.tokenId === hero().id };`, { keep: gmThere.keep });
    if ( !ctx.expect(fight?.started && fight.active && fight.mine, `a combat started, on the hero's turn (${tell(fight)})`) ) return;
    const inFight = await table("player, in combat", player, { keep: there.keep });
    check("player, in combat", inFight, { combat: true });
    const gmFight = await table("GM, in combat", gm, { attacks: ["always"], loots: ["walk"], keys: ["near", "far", "foe"], keep: gmThere.keep });
    check("GM, in combat", gmFight, { combat: true, isGM: true });
    await chests("player, in combat", player, { combat: true, keep: there.keep, was: there.was.clickToMove });
  }
};
