/**
 * The Core's « finds nothing » line speaks of hidden creatures only: it must not come when the same Search found something of Loot's.
 * « One Search » on, every search launched on a real PLAYER client, which records its notices, the texts floating over the tokens
 * and the chat lines it can see:
 *  1. a hidden cache, no hidden creature: the cache is told, no « finds nothing », no « Nothing » floating;
 *  2. a hidden cache and a hidden creature: both told, no « finds nothing »;
 *  3. nothing hidden at all: the « finds nothing » line, once;
 *  4. a hidden cache the roll misses: word for word and in the same order what 3. says;
 *  5. « Search for traps » on a trapped chest: the trap is told, no « finds nothing ».
 * Restored: the settings, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --moteur "<core>" --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const LOOT = "darsh-loot", CORE = "dnd5e-combat";

const PLAY = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene), hero = scene.tokens.get(args.token);
  hero.object.control({ releaseOthers: true });
  const log = [], known = new Set(game.messages.keys()), own = ui.notifications.info;
  const plain = text => String(text).replace(/<[^>]+>/g, "").replace(/-?\\d+/g, "N").trim();
  ui.notifications.info = function(m, ...rest) { log.push("notice: " + plain(m)); return own.call(this, m, ...rest); };
  const floats = Hooks.on("${CORE}.notice", n => { if ( n.token === hero.uuid ) log.push("float: " + plain(n.text)); });
  let searched = false;
  const done = Hooks.on("${CORE}.searched", () => { searched = true; });
  const chat = () => game.messages.filter(m => !known.has(m.id) && m.visible && !m.rolls.length).map(m => plain(m.content));
  try {
    if ( args.aim ) {
      const label = game.i18n.localize("DLO.Hidden.SearchTraps");
      game.modules.get("${CORE}").api.ui.groundMenu(args.aim).find(e => e.label === label).run(new Event("click"));
    } else game.modules.get("${LOOT}").api.search(hero);
    for ( const end = Date.now() + 15000; !searched && (Date.now() < end); ) await wait(100);
    // Quiet for 2 s: everything both modules had to say is said.
    for ( let n = -1, end = Date.now() + 10000; ((log.length + chat().length) !== n) && (Date.now() < end); ) { n = log.length + chat().length; await wait(2000); }
  } finally { delete ui.notifications.info; if ( ui.notifications.info !== own ) ui.notifications.info = own; Hooks.off("${CORE}.notice", floats); Hooks.off("${CORE}.searched", done); }
  const L = (key, data) => plain(data ? game.i18n.format(key, data) : game.i18n.localize(key));
  return { searched, log, chat: chat(), words: { nothing: L("DND5ECOMBAT.Chercher.Rien", { name: hero.actor.name, total: 1 }), floatNothing: L("DND5ECOMBAT.Retour.Action.Rien"),
    creature: L("DND5ECOMBAT.Chercher.Trouves", { name: hero.actor.name, names: args.foeName }), cache: L("DLO.Hidden.Found.Cache"), trap: L("DLO.Hidden.Found.Trap") } };`;

export default {
  name: "loot — no « finds nothing » line when the same Search found a cache or a trap, played by a player",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    const passive = await ctx.engine("setting", { key: "passivePerception", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "passivePerception", value: passive.before }));
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.active && !u.isGM);
      if ( !user ) return { missing: true };
      const values = { searchMerge: true, searchDuration: 1, searchCooldown: 0, searchRadius: 15 };
      const settings = Object.fromEntries(Object.keys(values).map(k => [k, game.settings.get("${LOOT}", k)]));
      for ( const [k, v] of Object.entries(values) ) await game.settings.set("${LOOT}", k, v);
      const previous = canvas.scene?.id ?? null, TEST = { "${LOOT}": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — finds nothing (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.implementation.create({ name: "DAS searcher", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const foe = await Actor.implementation.create({ name: "DAS lurker", type: "npc", flags: TEST });
      const place = async (a, x, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y: 500 })).toObject(), actorLink: true, disposition }]))[0].id;
      const token = await place(actor, 500, 1), foeToken = await place(foe, 900, -1);
      const region = async (name, x, system) => (await scene.createEmbeddedDocuments("Region", [{ name, flags: TEST, shapes: [{ type: "rectangle", x, y: 500, width: 100, height: 100 }],
        behaviors: [{ type: "${LOOT}.container", name, system: { rolled: true, sound: "", ...system } }] }]))[0].behaviors.contents[0].uuid;
      const cache = await region("Test cache", 600, { hidden: { enabled: true, found: true, dc: 15, passive: 0 } });
      return { settings, previous, scene: scene.id, actor: actor.id, foeActor: foe.id, foeName: foe.name, token, foeToken, cache };`));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("${LOOT}", k, v);
      const scene = game.scenes.get(args.scene);
      const stores = game.actors.filter(a => (a.getFlag("${LOOT}", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor, args.foeActor].filter(id => game.actors.has(id)));
      return true;`));
    const there = await ctx.asPlayer(`
      // The new scene reaches this client after the GM one.
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.token)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;

    /** The cache hidden again and untried (or already found: out of play), the creature hidden or not, the roll far from every DC. */
    const play = async (label, { cache, foe, bonus, aim=null }) => {
      await gm(`
        const b = fromUuidSync(args.cache), foe = game.actors.get(args.foeActor);
        if ( b.getFlag("${LOOT}", "tried") ) await b.unsetFlag("${LOOT}", "tried");
        await b.update({ "system.hidden.found": !args.hideCache });
        await foe.deleteEmbeddedDocuments("ActiveEffect", foe.effects.map(e => e.id));
        if ( args.hideFoe ) await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Hidden", img: "icons/svg/mystery-man.svg", flags: { "${CORE}": { hidden: { dc: 15 } } } }]);
        await game.actors.get(args.actor).update({ "system.skills.prc.bonuses.check": args.bonus });
        await new Promise(r => setTimeout(r, 500)); return true;`, { hideCache: cache, hideFoe: foe, bonus });
      const r = await ctx.asPlayer(PLAY, { ...s, aim });
      const state = await gm(`return { cache: fromUuidSync(args.cache).system.hidden.found, tried: (fromUuidSync(args.cache).getFlag("${LOOT}", "tried") ?? []).length,
        foe: game.actors.get(args.foeActor).effects.some(e => e.getFlag("${CORE}", "hidden")) };`);
      ctx.log(`${label}: ${JSON.stringify({ log: r.log, chat: r.chat, state })}`);
      const count = line => r.log.filter(l => l === line).length;
      return { ...r, state, nothing: count(`notice: ${r.words.nothing}`), floatNothing: count(`float: ${r.words.floatNothing}`),
        creature: count(`notice: ${r.words.creature}`), said: line => r.chat.includes(line) };
    };
    const show = r => JSON.stringify([r.log, r.chat]);

    const found = await play("cache only", { cache: true, foe: false, bonus: "+40" });
    ctx.expect(found.state.cache && found.said(found.words.cache), `1. the cache is found and told (${show(found)})`);
    ctx.expect(!found.nothing, `1. no « ${found.words.nothing} »`);
    ctx.expect(!found.floatNothing, `1. no « ${found.words.floatNothing} » over the searcher`);

    const both = await play("cache and creature", { cache: true, foe: true, bonus: "+40" });
    ctx.expect(both.state.cache && !both.state.foe && both.said(both.words.cache) && (both.creature === 1), `2. the cache and the creature are both told (${show(both)})`);
    ctx.expect(!both.nothing && !both.floatNothing, "2. no « finds nothing »");

    const none = await play("nothing hidden", { cache: false, foe: false, bonus: "-40" });
    ctx.expect(none.nothing === 1, `3. nothing hidden: « ${none.words.nothing} », once (${show(none)})`);

    const missed = await play("cache missed", { cache: true, foe: false, bonus: "-40" });
    ctx.expect(!missed.state.cache && (missed.state.tried === 1), `4. the cache is judged and missed (${JSON.stringify(missed.state)})`);
    ctx.expect(show(missed) === show(none), `4. word for word what 3. says (${show(missed)})`);

    // 5. Last: from here on, a trap is within reach of every search.
    const chest = await gm(`
      const scene = game.scenes.get(args.scene);
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "Test chest", shapes: [{ type: "rectangle", x: 400, y: 500, width: 100, height: 100 }],
        behaviors: [{ type: "${LOOT}.container", name: "Test chest", system: { rolled: true, sound: "", label: "Old chest" } }] }]);
      const chest = r.behaviors.contents[0];
      await game.modules.get("${LOOT}").api.createTrap({ carrier: chest });
      const { trapHandle } = await import("/modules/${LOOT}/scripts/adapter/trapped.mjs");
      await trapHandle(chest).update({ "hidden.enabled": true, "hidden.found": false, "hidden.skill": "prc", "hidden.dc": 15, "hidden.passive": 0 });
      await new Promise(r => setTimeout(r, 1500)); return chest.uuid;`);
    const aimed = await play("trap aimed at", { cache: false, foe: false, bonus: "+40", aim: { x: 450, y: 550 } });
    ctx.expect(!!chest && aimed.said(aimed.words.trap), `5. « Search for traps »: the trap is told (${show(aimed)})`);
    ctx.expect(!aimed.nothing && !aimed.floatNothing, "5. no « finds nothing »");
  }
};
