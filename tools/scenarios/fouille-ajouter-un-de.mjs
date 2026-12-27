/**
 * OBJ-60, OBJ-61: the die added to a search counts for every hidden roll of it, « One Search » off then on. A real PLAYER client searches;
 * its character holds a Bardic Inspiration die, and has totals nobody can mistake: about -5000 in Perception, -7000 in Investigation.
 *  1. nothing hidden within reach, the window refused: the die is kept, the GMs' message has no added die;
 *  2. a cache found with Investigation, the die chosen: the same window as in 1., the die spent though nothing is found, the same result
 *     in both totals of the GMs' message, neither total nor skill on the player's screen;
 *  3. nothing to spend any more: no window.
 * Needs the Core's VIS-177 to VIS-182. Restored: the settings, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --moteur "<core>" --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const LOOT = "darsh-loot", CORE = "dnd5e-combat";

/** One search by this client, the window « add a die? » answered (`args.pick`: the text of the button), and all that its screen showed. */
const PLAY = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene), hero = scene.tokens.get(args.token);
  hero.object.control({ releaseOthers: true });
  const log = [], known = new Set(game.messages.keys()), windows = new Set(foundry.applications.instances.keys()), opened = new Set(), own = ui.notifications.info;
  const plain = text => String(text).replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").trim();
  let dice = 0;
  const title = game.i18n.localize("DND5ECOMBAT.FouilleDe.Titre"), windowTexts = [], answered = new Set();
  ui.notifications.info = function(m, ...rest) { log.push("notice: " + plain(m)); return own.call(this, m, ...rest); };
  const floats = Hooks.on("${CORE}.notice", n => { if ( n.token === hero.uuid ) log.push("float: " + plain(n.text)); });
  const rolling = Hooks.on("diceSoNiceRollStart", (id, context) => { if ( !(context.dsnRoll ?? context.roll)?.ghost ) dice++; });
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    if ( windows.has(id) || answered.has(id) || !app.element?.matches?.(".dnd5e-combat-heroic, .dialog") ) continue;
    const button = [...app.element.querySelectorAll('button[data-action^="pick"]')].find(b => b.textContent.includes(args.pick));
    if ( (app.options?.window?.title !== title) || !button ) { opened.add(plain(app.element.textContent)); continue; }
    answered.add(id); windowTexts.push(plain(app.element.textContent)); button.click();
  } }, 200);
  const fresh = () => game.messages.filter(m => !known.has(m.id));
  try {
    game.modules.get("${LOOT}").api.search(hero);
    for ( const end = Date.now() + 25000; !fresh().some(m => m.getFlag("${LOOT}", "searchReport")) && (Date.now() < end); ) await wait(100);
    for ( let n = -1, end = Date.now() + 10000; ((log.length + fresh().length) !== n) && (Date.now() < end); ) { n = log.length + fresh().length; await wait(2000); }
  } finally { clearInterval(watch); delete ui.notifications.info; if ( ui.notifications.info !== own ) ui.notifications.info = own; Hooks.off("${CORE}.notice", floats); Hooks.off("diceSoNiceRollStart", rolling); }
  // What the chat really draws here, not only what the documents hold.
  const cards = [], rules = [], reports = [];
  for ( const m of fresh() ) {
    const drawn = document.querySelector('.chat-log [data-message-id="' + m.id + '"]');
    if ( m.getFlag("${LOOT}", "searchReport") ) { reports.push(m.visible || !!drawn); continue; }
    if ( !m.visible ) continue;
    const html = drawn ?? await m.renderHTML();
    // The card of the Search action itself is the rule's own text (it names Perception for hidden creatures): not something the search tells.
    ((m.type === "usage") ? rules : cards).push([".message-sender", ".flavor-text", ".message-content"].map(q => plain(html.querySelector(q)?.textContent ?? "")).join(" | "));
  }
  return { gm: game.user.isGM, log, cards, reports, dice, windowTexts, opened: [...opened], held: hero.actor.effects.some(e => e.name === "Inspired by the bard") };`;

export default {
  name: "loot — a die added to a search: one window, every hidden roll, read by the GMs only (OBJ-60, OBJ-61)",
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
      const values = { searchMerge: false, searchDuration: 0, searchCooldown: 0, searchRadius: 15 };
      const settings = Object.fromEntries(Object.keys(values).map(k => [k, game.settings.get("${LOOT}", k)]));
      for ( const [k, v] of Object.entries(values) ) await game.settings.set("${LOOT}", k, v);
      const previous = canvas.scene?.id ?? null, TEST = { "${LOOT}": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — die added to a search (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.implementation.create({ name: "DAS added die searcher", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { inspiration: false }, skills: { prc: { bonuses: { check: "-5000" } }, inv: { bonuses: { check: "-7000" } } } } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const bard = await Actor.implementation.create({ name: "DAS added die bard", type: "character", flags: TEST, items: [{ name: "Bardic Inspiration", type: "feat", system: { identifier: "bardic-inspiration" } }] });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x: 500, y: 500 })).toObject(), actorLink: true, disposition: 1 }]);
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Hidden rolls cache", flags: TEST, shapes: [{ type: "rectangle", x: 600, y: 500, width: 100, height: 100 }],
        behaviors: [{ type: "${LOOT}.container", name: "Hidden rolls cache", system: { label: "Hollow brick", rolled: true, sound: "", hidden: { enabled: true, found: true, skill: "inv", dc: 15, passive: 0 } } }] }]);
      const L = key => game.i18n.localize(key);
      return { settings, previous, scene: scene.id, actor: actor.id, bard: bard.id, origin: bard.items.contents.find(i => i.system.identifier === "bardic-inspiration").uuid, token: token.id, cache: region.behaviors.contents[0].uuid,
        words: { prc: L("DND5E.SkillPrc"), inv: L("DND5E.SkillInv"), none: L("DLO.Hidden.Report.None"), missed: L("DLO.Hidden.Report.Outcome.missed"), without: L("DND5ECOMBAT.FouilleDe.Sans"), bardic: L("DND5ECOMBAT.Inspiration.Nom"),
          tried: L("DLO.Hidden.Report.Outcome.tried"), found: L("DLO.Hidden.Report.Outcome.found"), cache: L("DLO.Hidden.Found.Cache") } };`));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("${LOOT}", k, v);
      const scene = game.scenes.get(args.scene);
      const stores = game.actors.filter(a => (a.getFlag("${LOOT}", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor, args.bard].filter(id => game.actors.has(id)));
      return true;`));
    const there = await ctx.asPlayer(`
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.token)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;

    const show = value => JSON.stringify(value);
    /** One search with the cache as asked, on the player's client, then the GMs' message about it. */
    const play = async (label, { merge, hidden, inspired, pick }) => {
      await gm(`
        await game.settings.set("${LOOT}", "searchMerge", args.merge);
        const b = fromUuidSync(args.cache);
        if ( b.getFlag("${LOOT}", "tried") ) await b.unsetFlag("${LOOT}", "tried");
        await b.update({ "system.hidden.found": !args.hidden });
        const actor = game.actors.get(args.actor);
        await actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.map(e => e.id));
        if ( args.inspired ) await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Inspired by the bard", img: "icons/svg/sound.svg", origin: args.origin }]);
        await new Promise(r => setTimeout(r, 500)); return true;`, { merge, hidden, inspired });
      const since = await gm("return Date.now();");
      const screen = await ctx.asPlayer(PLAY, { ...s, pick });
      const reports = await gm(`return game.messages.filter(m => (m.timestamp >= args.since) && m.getFlag("${LOOT}", "searchReport"))
        .map(m => ({ text: m.content.replace(/<[^>]+>/g, " ").replace(/\\s+/g, " "), visible: m.visible, gmsOnly: m.whisper.every(id => game.users.get(id)?.isGM), drawn: !!document.querySelector('.chat-log [data-message-id="' + m.id + '"]') }));`, { since });
      ctx.log(`${label}: ${show({ screen, reports })}`);
      const all = show([screen.log, screen.cards, screen.opened, screen.windowTexts]);
      ctx.expect(!screen.gm && !/\d{4}/.test(all), `${label}: no total on the player's screen (${all})`);
      ctx.expect(![s.words.prc, s.words.inv].some(w => all.includes(w)), `${label}: no skill named on the player's screen`);
      ctx.expect(screen.cards.filter(c => /\?/.test(c)).length === 1, `${label}: one card with question marks (${show(screen.cards)})`);
      ctx.expect(!screen.dice && !screen.opened.length, `${label}: no readable 3D dice, no other window (${screen.dice}, ${show(screen.opened)})`);
      ctx.expect(screen.reports.length === 1 && !screen.reports[0], `${label}: the GMs' message is not shown to the player (${show(screen.reports)})`);
      ctx.expect(reports.length === 1 && reports[0].visible && reports[0].gmsOnly && reports[0].drawn, `${label}: one message in the GM's chat, for the GMs alone (${show(reports)})`);
      const text = reports[0]?.text ?? "";
      return { ...screen, text, added: [...text.matchAll(/(-\d{4}) \([^()]*?(-\d{4})\)/g)].map(m => Number(m[1]) - Number(m[2])) };
    };

    for ( const merge of [false, true] ) {
      const mode = `One Search ${merge ? "on" : "off"}`;
      const kept = await play(`${mode}, 1. refused`, { merge, hidden: false, inspired: true, pick: s.words.without });
      ctx.expect((kept.windowTexts.length === 1) && kept.held && !kept.added.length && !kept.text.includes(s.words.bardic), `${mode}, 1. one window, the die kept, none in the GMs' message (${show([kept.windowTexts, kept.text])})`);

      const spent = await play(`${mode}, 2. chosen`, { merge, hidden: true, inspired: true, pick: s.words.bardic });
      ctx.expect(show(spent.windowTexts) === show(kept.windowTexts), `${mode}, 2. the same window whatever is hidden (${show(spent.windowTexts)})`);
      ctx.expect(!spent.held && spent.text.includes(s.words.missed) && spent.cards.some(c => c.includes(s.words.bardic)), `${mode}, 2. spent though nothing is found, and said (${show(spent.cards)})`);
      ctx.expect(spent.text.includes(s.words.bardic) && (spent.added.length === 2) && (spent.added[0] === spent.added[1]) && (spent.added[0] >= 1) && (spent.added[0] <= 6),
        `${mode}, 2. the GMs: the die, the same result in both totals (${spent.text})`);

      const none = await play(`${mode}, 3. nothing to spend`, { merge, hidden: true, inspired: false, pick: s.words.bardic });
      ctx.expect(!none.windowTexts.length && !none.added.length, `${mode}, 3. no window (${show(none.windowTexts)})`);
    }
  }
};
