/**
 * OBJ-55 to OBJ-59: the rolls of a search are hidden from the player and given to the GMs, « One Search » off then on. A real PLAYER
 * client searches; it records its notices, its floating texts, every chat message drawn on its screen, its 3D dice and its windows. The
 * character has nothing to spend (with something: fouille-ajouter-un-de.mjs), and totals nobody can mistake: about -5000 in Perception, -7000 in Investigation.
 *  1. nothing hidden within reach: a card with question marks, no total anywhere; the GMs' message says nothing is hidden, with Perception;
 *  2. a cache found with Investigation, missed: word for word the same screen as 1.; the GMs' message gives both totals, its DC, « missed »;
 *  3. the same cache searched again: the same screen; the GMs read « already tried », and Investigation is not rolled;
 *  4. found: told to the player, still no total.
 * With « One Search » on, the card is the Core's: needs its VIS-175 (and « no window » needs it in both cases).
 * Restored: the settings, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --moteur "<core>" --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const LOOT = "darsh-loot", CORE = "dnd5e-combat";

/** One search by this client, and all that its screen showed. */
const PLAY = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene), hero = scene.tokens.get(args.token);
  hero.object.control({ releaseOthers: true });
  const log = [], known = new Set(game.messages.keys()), windows = new Set(foundry.applications.instances.keys()), opened = new Set(), own = ui.notifications.info;
  const plain = text => String(text).replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").trim();
  let dice = 0;
  ui.notifications.info = function(m, ...rest) { log.push("notice: " + plain(m)); return own.call(this, m, ...rest); };
  const floats = Hooks.on("${CORE}.notice", n => { if ( n.token === hero.uuid ) log.push("float: " + plain(n.text)); });
  const rolling = Hooks.on("diceSoNiceRollStart", (id, context) => { if ( !(context.dsnRoll ?? context.roll)?.ghost ) dice++; });
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) if ( !windows.has(id) && app.element?.matches?.(".dnd5e-combat-heroic, .dialog") ) opened.add(plain(app.element.textContent)); }, 200);
  const fresh = () => game.messages.filter(m => !known.has(m.id));
  try {
    game.modules.get("${LOOT}").api.search(hero);
    for ( const end = Date.now() + 15000; !fresh().some(m => m.getFlag("${LOOT}", "searchReport")) && (Date.now() < end); ) await wait(100);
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
  return { gm: game.user.isGM, log, cards, reports, dice, opened: [...opened] };`;

export default {
  name: "loot — the rolls of a search: question marks for the player, every total for the GMs (OBJ-55 to OBJ-59)",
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
      const scene = await Scene.create({ name: "DAS Loot — hidden search rolls (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.implementation.create({ name: "DAS hidden searcher", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 },
        system: { attributes: { inspiration: false }, skills: { prc: { bonuses: { check: "-5000" } }, inv: { bonuses: { check: "-7000" } } } } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x: 500, y: 500 })).toObject(), actorLink: true, disposition: 1 }]);
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Hidden rolls cache", flags: TEST, shapes: [{ type: "rectangle", x: 600, y: 500, width: 100, height: 100 }],
        behaviors: [{ type: "${LOOT}.container", name: "Hidden rolls cache", system: { label: "Hollow brick", rolled: true, sound: "", hidden: { enabled: true, found: true, skill: "inv", dc: 15, passive: 0 } } }] }]);
      const L = key => game.i18n.localize(key);
      return { settings, previous, scene: scene.id, actor: actor.id, token: token.id, cache: region.behaviors.contents[0].uuid,
        words: { prc: L("DND5E.SkillPrc"), inv: L("DND5E.SkillInv"), none: L("DLO.Hidden.Report.None"), missed: L("DLO.Hidden.Report.Outcome.missed"),
          tried: L("DLO.Hidden.Report.Outcome.tried"), found: L("DLO.Hidden.Report.Outcome.found"), cache: L("DLO.Hidden.Found.Cache") } };`));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("${LOOT}", k, v);
      const scene = game.scenes.get(args.scene);
      const stores = game.actors.filter(a => (a.getFlag("${LOOT}", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor].filter(id => game.actors.has(id)));
      return true;`));
    const there = await ctx.asPlayer(`
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.token)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;

    const show = value => JSON.stringify(value);
    /** One search with the cache as asked, on the player's client, then the GMs' message about it. */
    const play = async (label, { merge, hidden, forget=true, bonus="-7000" }) => {
      await gm(`
        await game.settings.set("${LOOT}", "searchMerge", args.merge);
        const b = fromUuidSync(args.cache);
        if ( args.forget && b.getFlag("${LOOT}", "tried") ) await b.unsetFlag("${LOOT}", "tried");
        await b.update({ "system.hidden.found": !args.hidden });
        await game.actors.get(args.actor).update({ "system.skills.inv.bonuses.check": args.bonus, "system.attributes.inspiration": false });
        await new Promise(r => setTimeout(r, 500)); return true;`, { merge, hidden, forget, bonus });
      const since = await gm("return Date.now();");
      const screen = await ctx.asPlayer(PLAY, s);
      const reports = await gm(`return game.messages.filter(m => (m.timestamp >= args.since) && m.getFlag("${LOOT}", "searchReport"))
        .map(m => ({ text: m.content.replace(/<[^>]+>/g, " ").replace(/\\s+/g, " "), visible: m.visible, gmsOnly: m.whisper.every(id => game.users.get(id)?.isGM), drawn: !!document.querySelector('.chat-log [data-message-id="' + m.id + '"]') }));`, { since });
      ctx.log(`${label}: ${show({ screen, reports })}`);
      const all = show([screen.log, screen.cards, screen.opened]);
      ctx.expect(!screen.gm && !/\d{4}/.test(all), `${label}: no total on the player's screen (${all})`);
      ctx.expect(![s.words.prc, s.words.inv].some(w => all.includes(w)), `${label}: no skill named on the player's screen`);
      ctx.expect(screen.cards.filter(c => /\?/.test(c)).length === 1, `${label}: one card with question marks (${show(screen.cards)})`);
      ctx.expect(!screen.dice && !screen.opened.length, `${label}: no readable 3D dice, no window offered (${screen.dice}, ${show(screen.opened)})`);
      ctx.expect(screen.reports.length === 1 && !screen.reports[0], `${label}: the GMs' message is not shown to the player (${show(screen.reports)})`);
      ctx.expect(reports.length === 1 && reports[0].visible && reports[0].gmsOnly && reports[0].drawn, `${label}: one message in the GM's chat, for the GMs alone (${show(reports)})`);
      return { screen: show([screen.log, screen.cards]), cards: screen.cards, text: reports[0]?.text ?? "" };
    };

    for ( const merge of [false, true] ) {
      const mode = `One Search ${merge ? "on" : "off"}`;
      const nothing = await play(`${mode}, 1. nothing hidden`, { merge, hidden: false });
      ctx.expect(nothing.text.includes(s.words.none) && nothing.text.includes(s.words.prc) && !nothing.text.includes(s.words.inv) && /-49\d\d/.test(nothing.text), `${mode}, 1. the GMs: nothing hidden, Perception and its total (${nothing.text})`);

      const missed = await play(`${mode}, 2. missed`, { merge, hidden: true });
      ctx.expect(missed.screen === nothing.screen, `${mode}, 2. the same screen as with nothing hidden (${missed.screen} / ${nothing.screen})`);
      ctx.expect(/-49\d\d/.test(missed.text) && /-69\d\d/.test(missed.text) && missed.text.includes("Hollow brick") && /\b15\b/.test(missed.text) && missed.text.includes(s.words.missed),
        `${mode}, 2. the GMs: both totals, the cache, its DC, missed (${missed.text})`);

      const again = await play(`${mode}, 3. searched again`, { merge, hidden: true, forget: false, bonus: "+7000" });
      ctx.expect(again.screen === nothing.screen, `${mode}, 3. still the same screen (${again.screen})`);
      ctx.expect(again.text.includes(s.words.tried) && !/70\d\d/.test(again.text), `${mode}, 3. the GMs: already tried, no Investigation roll (${again.text})`);

      const found = await play(`${mode}, 4. found`, { merge, hidden: true, bonus: "+7000" });
      ctx.expect(found.cards.some(c => c.includes(s.words.cache)) && found.text.includes(s.words.found), `${mode}, 4. found: told to the player, and to the GMs (${show([found.cards, found.text])})`);
    }
  }
};
