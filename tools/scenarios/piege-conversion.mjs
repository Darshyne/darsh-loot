/**
 * TRP-154, in a real Foundry with a real PLAYER client: a zone trap converted into a trap token, nothing lost.
 *  1. a zone trap with EVERY field set away from its default: the entry in its right-click menu, « Cancel » changes nothing, then converted;
 *     each field read on the token and compared with what it was on the zone; the lever, the regions, the picture, the lock of the DCs;
 *  2. the player saw nothing before and sees nothing after; once spotted, the picture they are shown is the same;
 *  3. it works: the player walks in, struck by the token's trap;
 *  4. « Back to the zone trap »: the scene exactly as it was;
 *  5. a GM's own origin with its own detection stays beside the token; the window's box offers the conversion; a click trap is refused;
 *  6. converted in a running combat, and one cut short by a reload of the page: one trap each time.
 * Restored: the viewed scene, the pause; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const NAME = "DAS converted darts";
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const at = path => import("/modules/darsh-loot/scripts/" + path + ".mjs");
  const { trapHandle, allTraps } = await at("adapter/trapped");
  const { toDraft, fieldsFor } = await at("core/trap-draft");
  const { ZONE_ONLY } = await at("core/trap-to-token");
  const scene = game.scenes.get(args.scene);
  const zoneOf = id => scene?.regions.get(id)?.behaviors.find(b => b.type === "darsh-loot.trap") ?? null;
  const get = (o, path) => path.split(".").reduce((v, k) => v?.[k], o);
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.api.DialogV2 && a.rendered && !/New modules detected/.test(a.title));
  const answer = async action => { const d = await until(() => dialogs().at(-1), 6000); if ( !d ) return null;
    const text = d.element.textContent.replace(/\\s+/g, " "); d.element.querySelector('button[data-action="' + action + '"]')?.click(); await until(() => !d.rendered, 4000); return text; };
  const L = (key, data) => (data ? game.i18n.format("DLO." + key, data) : game.i18n.localize("DLO." + key));
  const { gmTrapEntries } = await at("runtime/traps");
  const entry = (doc, key) => gmTrapEntries(doc).find(e => e.label === L(key));
  const canon = v => JSON.stringify(v, (k, x) => ((x && (typeof x === "object") && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  /** The scene but the walker, without the core's statistics nor the module's relays (made again under a new id). */
  const state = () => ["regions", "tiles", "tokens"].flatMap(k => scene[k].contents.filter(d => d.id !== args.walker).map(d => { const o = d.toObject(); delete o._stats; delete o.delta?._stats; for ( const [k, v] of Object.entries(o.flags) ) if ( !Object.keys(v ?? {}).length ) delete o.flags[k];   // a scope the Core emptied
   
    o.behaviors = o.behaviors?.filter(b => b.type !== "darsh-loot.trapTrigger"); for ( const b of o.behaviors ?? [] ) delete b._stats; return canon(o); })).sort();
  const differ = (a, b) => [...a.filter(x => !b.includes(x)), ...b.filter(x => !a.includes(x))].map(s => s.slice(0, 700));
  const works = () => allTraps(scene).map(h => h.kind + " " + h.name);
  const lever = () => scene.regions.get(args.lever).behaviors.contents[0]._source.system.actions[0].target;`;

const DART = { name: "Darts", type: "feat", system: { activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage",
  damage: { parts: [{ custom: { enabled: true, formula: "5" }, types: ["piercing"] }] } } } } };

export default {
  name: "loot — TRP-154: a zone trap converted into a trap token, every setting kept, and back",
  players: true,

  async run(ctx) {
    const s = {}, show = v => JSON.stringify(v);
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 400)}`);
      return r.result;
    };
    const player = code => ctx.asPlayer(`
      for ( let i = 0; i < 100 && !(canvas.ready && canvas.scene?.id === args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
      await new Promise(r => setTimeout(r, 800)); const scene = canvas.scene; ${code}`, s);
    // What an earlier scenario of the same pass had the debugger note is not this one's.
    s.noted = await gm(`return game.modules.get("dnd5e-combat").api.debug.errors().map(e => e.sig);`);
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } }, previous = canvas.scene?.id ?? null, paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const made = await Scene.create({ name: "DAS Loot — zone conversion (test)", width: 2000, height: 1200, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await made.activate();
      await until(() => (canvas.scene?.id === made.id) && canvas.ready, 15000);
      const level = made.levels.contents[0].id;
      const hero = await Actor.create({ name: "DAS trap walker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 200, max: 200 }, movement: { walk: 30 } } } });
      const npc = await Actor.create({ name: "DAS test darts", type: "npc", flags: TEST, items: [args.dart], prototypeToken: { width: 1, height: 1, texture: { src: "icons/svg/trap.svg" } } });
      const other = await Actor.create({ name: "DAS test other", type: "npc", flags: TEST });
      const square = (x, y, w=100, h=100) => [{ type: "rectangle", x, y, width: w, height: h }], V = CONST.REGION_VISIBILITY.LAYER;
      const region = async (name, shapes, more={}) => (await made.createEmbeddedDocuments("Region", [{ name, shapes, levels: [level], visibility: V, ...more }], { dloTrapDelete: true }))[0];
      const hidden = o => ({ enabled: true, skill: "inv", dc: 17, passive: 20, radius: 25, found: false, text: "a loose slab", ...o });
      const slab = await region("DAS slab", square(800, 300));
      const spot = await region("DAS origin", square(1300, 200, 200, 100), { flags: { "darsh-loot": { createdTrap: true, trapSource: true } } });
      const [tile] = await made.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/statue.svg", tint: "#ff8800" }, x: 1400, y: 250, width: 200, height: 100, rotation: 15, levels: [level], hidden: true,
        flags: { "darsh-loot": { trapOrigin: true, concealedTile: false } } }]);
      await spot.update({ "flags.darsh-loot.tile": tile.id });
      const act = npc.items.contents[0].system.activities.contents[0];
      // Every field away from its default; the state too: disarmed since, one try missed.
      const full = { label: args.name, actor: npc.uuid, activity: act.id, triggerRegion: slab.uuid, activation: "enter", minSize: "med", height: 5,
        source: { uuid: spot.uuid, likeTrigger: true, hidden: hidden({ skill: "arc", dc: 19, passive: 5, radius: 35, text: "a statue" }) }, initiative: 7,
        armed: true, rearm: "time", delay: 30, triggeredAt: 1234, disarmDc: 23, disarmCheck: "arc", failure: "nothing", disarmed: false, linked: false, masked: false,
        animation: { mode: "pick", src: "toolclips/tools/token-select.webm" }, sound: { mode: "none", src: "" }, hidden: hidden() };
      const hall = await region("DAS hall", square(800, 300, 300, 200), { flags: { "darsh-loot": { createdTrap: true } }, behaviors: [{ type: "darsh-loot.trap", name: args.name, system: full,
        flags: { "darsh-loot": { tried: [hero.id], sourceTried: [hero.id], checksFrom: npc.uuid, handout: { src: "icons/svg/trap.svg", caption: "The hall" } } } }] });
      const [vase] = await made.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/barrel.svg" }, x: 450, y: 850, width: 100, height: 100, levels: [level] }]);
      const own = await region("DAS own", square(700, 800), { behaviors: [{ type: "darsh-loot.trap", name: "DAS own", system: { label: "DAS own", actor: npc.uuid, armed: false, rearm: "gm", disarmDc: 11, disarmed: true, linked: false, hidden: hidden(),
        source: { uuid: vase.uuid, likeTrigger: false, hidden: hidden({ dc: 21, found: true }) } } }] });
      const click = await region("DAS click", square(1200, 800), { behaviors: [{ type: "darsh-loot.trap", name: "DAS click", system: { label: "DAS click", actor: npc.uuid, activation: "click", armed: true } }] });
      const pull = await region("DAS lever", square(100, 900), { behaviors: [{ type: "darsh-loot.mechanism", name: "DAS lever", system: { label: "DAS lever", mode: "toggle",
        actions: [{ type: "trap", target: hall.behaviors.contents[0].uuid, mode: "fire" }] } }] });
      const [walker] = await made.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 400, y: 300, level, disposition: 1, sight: { enabled: true } }]);
      await wait(2000);
      return { previous, paused, scene: made.id, hero: hero.id, npc: npc.id, other: other.id, hall: hall.id, slab: slab.id, spot: spot.id, tile: tile.id, vase: vase.id, own: own.id, click: click.id, lever: pull.id, walker: walker.id };`,
    { name: NAME, dart: DART }));
    ctx.restore(async () => {
      await gm(`for ( const d of dialogs() ) await d.close();
        for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
        await game.scenes.get(args.previous)?.activate(); await scene?.delete();
        for ( const a of game.actors.filter(a => a.getFlag("darsh-loot", "test")) ) await a.delete();
        if ( args.paused !== game.paused ) await game.togglePause(args.paused, { broadcast: true });
        return true;`).catch(err => ctx.log(`cleanup: ${err.message}`));
    });
    if ( !ctx.expect(!s.missing && s.walker, `a player connected, the scene ready (${show(s)})`) ) return;
    const seen = `return { tokens: scene.tokens.filter(t => t.id !== args.walker && t.object?.visible).map(t => t.texture.src), tiles: scene.tiles.filter(t => t.object?.visible && !t.hidden).map(t => t.id),
      names: [...document.querySelectorAll("#notifications .notification, #chat .message")].filter(e => e.textContent.includes(${JSON.stringify(NAME)})).length };`;
    const blind = await player(seen);

    // 1. The entry, « Cancel », the conversion; field by field.
    const kept = JSON.parse((await gm(`
      const b = zoneOf(args.hall), before = state(), out = { menu: !!entry(b, "TrapToToken.Menu") };
      const cancel = entry(b, "TrapToToken.Menu").run(); out.question = await answer("no"); await cancel; await wait(500);
      out.cancelled = !differ(before, state()).length;
      const own = b.flags["darsh-loot"], draft = toDraft("zone", b.toObject().system, { handout: own.handout }), empty = toDraft("zone", {});
      const memo = foundry.utils.deepClone({ tried: own.tried, sourceTried: own.sourceTried }), pic = scene.tiles.get(args.tile).toObject(), regions = [args.hall, args.slab].map(id => canon(scene.regions.get(id).shapes));
      const run = entry(b, "TrapToToken.Menu").run(); out.asked = await answer("yes"); await run; await wait(1500);
      const token = scene.tokens.find(t => t.name === args.name), trap = trapHandle(token), now = token.flags["darsh-loot"], after = toDraft("token", now.trap, { handout: now.handout });
      const fields = [...fieldsFor("zone")].filter(f => !ZONE_ONLY.includes(f));
      const special = { "triggerRegion": 1, "effectRegion": 1, "source.uuid": 1, "source.likeTrigger": 1 };
      out.table = fields.filter(f => !special[f]).map(f => ({ f, was: get(draft, f), is: get(after, f), set: canon(get(draft, f)) !== canon(get(empty, f)) }));
      Object.assign(out, { id: token.id, name: token.name, actor: "Actor." + token.actorId, elements: [trap.triggerRegion?.id, trap.effectRegion?.id], source: now.trap.source, noImage: now.trap.noImage, linked: now.trap.linked,
        memo: [canon(memo), canon({ tried: now.trapTried, sourceTried: now.sourceTried })], handout: now.handout, checks: now.trapChecksFrom, disarmDc: now.trap.disarmDc,
        shapes: canon(regions) === canon([args.hall, args.slab].map(id => canon(scene.regions.get(id).shapes))), lever: lever() === token.uuid,
        image: [pic.texture.src, pic.x - pic.width / 2, pic.y - pic.height / 2, pic.width / 100, pic.height / 100, pic.rotation, pic.texture.tint], jeton: [token.texture.src, token.x, token.y, token.width, token.height, token.rotation, token.texture.tint?.css ?? token.texture.tint],
        state: [token.hidden, now.trapShown, now.trap.masked, token.locked], gone: [!scene.tiles.has(args.tile), !scene.regions.has(args.spot), !zoneOf(args.hall)], works: works() });
      globalThis.dasBefore = before;
      return { json: JSON.stringify(out) };`, { name: NAME })).json);
    ctx.expect(kept.menu && kept.question?.includes(NAME) && kept.cancelled, `the entry is in the zone trap's menu, « Cancel » changes nothing (${kept.question?.slice(0, 400)})`);
    for ( const r of kept.table ) ctx.log(`  ${r.f}: ${show(r.was)} → ${show(r.is)}${r.set ? "" : " (default)"}`);
    const lost = kept.table.filter(r => show(r.was) !== show(r.is));
    ctx.expect(kept.table.length > 16 && !lost.length && kept.linked === false, `${kept.table.length} fields the same on the token (${show(lost)})`);
    ctx.expect(kept.name === NAME && kept.actor === `Actor.${s.npc}` && show(kept.elements) === show([s.slab, s.hall]) && kept.shapes, `name, actor, trigger and effect regions, their shapes (${show([kept.name, kept.actor, kept.elements])})`);
    ctx.expect(kept.memo[0] === kept.memo[1] && kept.handout?.caption === "The hall" && kept.checks === `Actor.${s.npc}` && kept.disarmDc === 23, `tries missed, ambience image, DCs not read again (${show([kept.memo, kept.handout, kept.checks])})`);
    ctx.expect(show(kept.image) === show(kept.jeton) && !kept.noImage && kept.gone.every(Boolean), `its picture became the token: same place, size, rotation, tint (${show([kept.image, kept.jeton, kept.gone])})`);
    ctx.expect(kept.lever && show(kept.state) === show([true, false, false, true]) && kept.works.filter(w => w.includes(NAME)).length === 1, `its lever follows, hidden and locked, one trap (${show([kept.lever, kept.state, kept.works])})`);

    // 2. The player.
    const still = await player(seen);
    ctx.expect(!blind.tokens.length && !blind.tiles.includes(s.tile) && show(blind) === show(still), `the player saw nothing of it before, and sees nothing more after (${show([blind, still])})`);
    await gm(`await entry(scene.tokens.get(args.jeton), "TrapToken.Show").run(); await wait(800); return true;`, { jeton: kept.id });
    const spotted = await player(seen);
    ctx.expect(show(spotted.tokens) === show(["icons/svg/statue.svg"]), `once spotted, the player sees the same picture (${show(spotted)})`);

    // 3. It strikes.
    const hp = () => gm("return game.actors.get(args.hero).system.attributes.hp.value;");
    const full = await hp();
    await player(`const t = scene.tokens.get(args.walker); await t.move([{ x: 800, y: 300 }], { animate: false }); return true;`);
    await gm(`await until(() => game.actors.get(args.hero).system.attributes.hp.value < 200, 10000); return true;`);
    ctx.expect(full === 200 && (await hp()) === 195, `the player steps on the trigger: struck once (${await hp()})`);
    await gm(`await scene.tokens.get(args.walker).move([{ x: 400, y: 300 }], { animate: false }); return true;`);

    // 4. Back.
    const back = await gm(`
      const token = scene.tokens.get(args.jeton);
      await token.update({ "flags.darsh-loot.trap.disarmDc": 5 });
      const run = entry(token, "TrapToToken.BackMenu").run(), text = await answer("yes"); await run; await wait(1500);
      return { text, differ: differ(globalThis.dasBefore, state()), copies: Object.keys(scene.getFlag("darsh-loot", "zoneBackups") ?? {}).length, works: works() };`, { jeton: kept.id });
    ctx.expect(back.text && !back.differ.length && !back.copies, `« Back to the zone trap »: the scene exactly as it was, no copy left (${show(back.differ)})`);

    // 5. A GM's own origin, from the window's box; a click trap.
    const own = await gm(`
      const { TrapEditor } = await at("apps/trap-editor");
      const b = zoneOf(args.own); await entry(b, "TrapMenu.Configure").run();
      const app = await until(() => TrapEditor.open.get(b.uuid)?.rendered && TrapEditor.open.get(b.uuid), 5000), button = app?.element.querySelector('[data-action="convertToken"]');
      const box = button?.textContent.trim(); button?.click();
      const text = await answer("yes"); const token = await until(() => scene.tokens.find(t => t.name === "DAS own"), 8000); await wait(1200);
      const now = token.flags["darsh-loot"].trap;
      const errors = game.modules.get("dnd5e-combat").api.debug.errors()
        .filter(e => !args.noted.includes(e.sig) && /darsh-loot/.test(JSON.stringify(e)) && !/syntax for forced deletion/.test(e.message)).map(e => JSON.stringify(e).slice(0, 700));   // this module's; left out: Foundry's notice of an older way to write, used all over it
      const said = [], warn = ui.notifications.warn; ui.notifications.warn = m => ((m === game.i18n.localize("DND5ECOMBAT.Debogueur.Avis")) ? null : said.push(m));   // "errors" says what it noted
      await entry(zoneOf(args.click), "TrapToToken.Menu").run(); ui.notifications.warn = warn;
      return { box, text, closed: !app?.rendered, source: now.source, noImage: now.noImage, end: [now.armed, now.disarmed, now.rearm], at: [token.x, token.y], vase: scene.tiles.has(args.vase), said, errors, click: !!zoneOf(args.click), asked: dialogs().length };`);
    ctx.expect(own.box && own.text && own.closed && own.source.uuid?.endsWith(s.vase) && own.source.likeTrigger === false && own.source.hidden.dc === 21 && own.source.hidden.found && own.vase, `from the window: the GM's own origin stays, with its own detection (${show(own)})`);
    ctx.expect(own.noImage && show(own.at) === show([700, 800]) && show(own.end) === show([false, true, "gm"]), `the token on the middle of its trigger, no image for the players; gone off and disarmed as it was (${show([own.noImage, own.at, own.end])})`);
    ctx.expect(own.said.length === 1 && !own.errors.length && own.click && !own.asked, `a click trap: refused with the reason, nothing changed; the debugger noted nothing of this module all along (${show([own.said, own.errors])})`);

    // 6. In a combat; cut short by a reload.
    const fight = await gm(`
      const combat = await Combat.create({ scene: scene.id }); await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.walker, actorId: args.hero, initiative: 10 }]); await combat.startCombat();
      const { convertZone } = await at("runtime/trap-to-token"), token = await convertZone(zoneOf(args.hall)); await wait(1000);
      const lines = combat.combatants.size; await combat.delete();
      // Cut short: the zone trap put back beside a token still out of play, the mark on, as a page closed in the middle leaves them.
      const copy = JSON.parse(scene.getFlag("darsh-loot", "zoneBackups")[token.id].data);
      await token.update({ "flags.darsh-loot.trap.masked": true, hidden: true }, { dloTrapDelete: true, dloTrapMask: true });
      await scene.regions.get(args.hall).createEmbeddedDocuments("RegionBehavior", [copy.trap], { keepId: true, dloTrapDelete: true });
      await scene.update({ ["flags.darsh-loot.zoneBackups." + token.id + ".pending"]: { user: game.user.id, to: "token" } });
      return { lines, id: token.id };`);
    ctx.expect(fight.lines === 1, `converted in a combat: no combatant more (${fight.lines})`);
    const booted = (await ctx.engine("status")).bootedAt;
    await ctx.engine("reload").catch(() => {});
    let ready = null;
    for ( const end = Date.now() + 120000; (Date.now() < end) && !ready; ) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== booted) ) ready = now;
    }
    if ( !ctx.expect(!!ready, "the GM's page is reloaded") ) return;
    const repaired = await gm(`await until(() => !zoneOf(args.hall) && !scene.getFlag("darsh-loot", "zoneBackups")[args.jeton]?.pending, 15000);
      const t = scene.tokens.get(args.jeton);
      return { zone: !!zoneOf(args.hall), pending: scene.getFlag("darsh-loot", "zoneBackups")[args.jeton]?.pending ?? null, masked: t?.getFlag("darsh-loot", "trap").masked, hidden: t?.hidden, lever: lever() === t?.uuid,
        told: [...document.querySelectorAll("#notifications .notification")].some(n => n.textContent.includes("DAS converted darts")) };`, { jeton: fight.id });
    ctx.expect(!repaired.zone && !repaired.pending && repaired.masked === false && repaired.hidden && repaired.lever && repaired.told, `at the next load the conversion is finished: one trap, the GM told (${show(repaired)})`);
  }
};
