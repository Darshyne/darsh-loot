/**
 * Core#327 "One Search" (Loot setting `searchMerge`, set on for this scenario): the engine's Search action and Loot's "Search the
 * surroundings" are one. On a dedicated empty scene, a test character next to a hidden cache (DC 10, Perception, no passive):
 *  1. Loot's entry (`api.search`) launches the engine's Search item: ONE Perception roll (no hidden second roll), the cache found
 *     exactly when that total reaches 10, `lastSearch` written after the search duration;
 *  2. a second Search right away is refused by the delay between searches, in the engine's legality window ("do it anyway");
 *     forced, it is rolled once more, judged again by Loot, and the GM is told (gmAlert).
 *  3. the bar comes before the roll (Core 0.308.0, hook `beforeSearch`): full, then one roll; moved away during it: no roll, nothing found, no
 *     delay started.
 *  4. moved away once the die is thrown: judged on where the search was made.
 * Restored: Loot's `searchMerge` / `searchDuration` / `searchCooldown`, the Core's `refusalMode`, the viewed scene; the test scene and
 * actor are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/une-seule-fouille.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const LOOT = "darsh-loot";
const CORE = "dnd5e-combat";
const DC = 10;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "loot — one Search (Core#327): one Perception roll for creatures and hidden objects, forceable delay",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;

    // Settings this scenario checks, put back afterwards.
    const before = await gm(`return { merge: game.settings.get("${LOOT}", "searchMerge"), duration: game.settings.get("${LOOT}", "searchDuration"),
      cooldown: game.settings.get("${LOOT}", "searchCooldown") };`);
    if ( !ctx.expect(before && (typeof before.merge === "boolean"), `Loot has the "One Search" setting (${JSON.stringify(before)})`) ) return;
    const refusal = (await ctx.engine("setting", { key: "refusalMode" }))?.now ?? "level";
    ctx.restore(() => ctx.engine("setting", { key: "refusalMode", value: refusal }));
    ctx.restore(() => gm(`await game.settings.set("${LOOT}", "searchMerge", args.merge);
      await game.settings.set("${LOOT}", "searchDuration", args.duration);
      await game.settings.set("${LOOT}", "searchCooldown", args.cooldown); return true;`, before));
    await gm(`await game.settings.set("${LOOT}", "searchMerge", true); await game.settings.set("${LOOT}", "searchDuration", 2);
      await game.settings.set("${LOOT}", "searchCooldown", 10); return true;`);
    await ctx.engine("setting", { key: "refusalMode", value: "window" });

    const setup = await gm(`
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const scene = await Scene.create({ name: "DAS Loot — one Search (test)", width: 2000, height: 1500, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        flags: { "${LOOT}": { test: true } } });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.implementation.create({ name: "One Search tester", type: "character",
        system: { abilities: { wis: { value: 14 } } }, flags: { "${LOOT}": { test: true } } });
      const basic = game.modules.get("${CORE}").api.basics.data("search");
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [basic]);
      const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await actor.getTokenDocument({ x: 500, y: 500 })).toObject(), actorLink: true }]);
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "One Search cache", flags: { "${LOOT}": { test: true } },
        shapes: [{ type: "rectangle", x: 700, y: 500, width: 100, height: 100 }],
        behaviors: [{ type: "${LOOT}.container", name: "One Search cache", system: { rolled: true, sound: "", hidden: { enabled: true, dc: ${DC}, passive: 0 } } }] }]);
      return { previous, scene: scene.id, actor: actor.id, token: token.id, region: region.id, viewed: canvas.scene?.id === scene.id,
        search: actor.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search")?.id ?? null };`);
    if ( !ctx.expect(setup?.viewed && setup.search, `test scene, character with the engine's Search, hidden cache (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view(args.previous.level ? { level: args.previous.level } : {});
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    const state = () => gm(`const scene = game.scenes.get(args.scene);
      const behavior = scene.regions.get(args.region)?.behaviors.contents[0];
      return { found: behavior?.system.hidden?.found === true, last: game.actors.get(args.actor)?.getFlag("${LOOT}", "lastSearch") ?? null };`, setup);
    const checks = async since => (await ctx.messagesSince(since)).filter(m => (m.type === "check") || (m.rolls ?? []).length);
    const waitLast = async (previous, ms=20000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
        const s = await state();
        if ( s?.last && (JSON.stringify(s.last) !== JSON.stringify(previous)) ) return s;
      }
      return state();
    };

    // 1. Loot's entry launches the engine's Search: one roll, the cache judged with its total.
    let since = await ctx.lastMessageId();
    await gm(`game.modules.get("${LOOT}").api.search(canvas.tokens.get(args.token)); return true;`, setup);
    const began = await gm("return Date.now();");
    let first = await waitLast(null);
    const rolls = await checks(since);
    const total = rolls[0]?.rolls?.[0]?.total;
    // Loot writes `lastSearch` before it marks what was found (runtime/hidden.mjs `search`): give the reveal a moment.
    for ( const stop = Date.now() + 5000; first && (first.found !== (total >= DC)) && (Date.now() < stop); await pause(250) ) first = await state();
    ctx.expect(rolls.length === 1, `one Perception roll for the whole search (${rolls.length}: ${rolls.map(m => m.rolls?.[0]?.formula).join(" | ")})`);
    const rolledAt = await gm(`return game.messages.contents.filter(m => m.rolls.length).at(-1)?.timestamp ?? 0;`);
    ctx.expect(rolledAt - began >= 1500, `the roll waits for the end of the 2 s bar (${rolledAt - began} ms)`);
    ctx.expect(!!first?.last, `the search went to its end: lastSearch written (${JSON.stringify(first?.last)})`);
    ctx.expect(Number.isFinite(total) && (first?.found === (total >= DC)), `cache DC ${DC} judged with that same total ${total}: ${first?.found ? "found" : "not found"}`);

    let reports = [];
    for ( const stop = Date.now() + 5000; !reports.length && (Date.now() < stop); await pause(250) ) {
      reports = await gm(`return game.messages.filter(m => (m.timestamp >= args.began) && m.getFlag("${LOOT}", "searchReport")).map(m => ({ whisper: m.whisper.length, text: m.content.replace(/<[^>]+>/g, " ") }));`, { began });
    }
    ctx.expect((reports.length === 1) && (reports[0].whisper > 0) && reports[0].text.includes(String(total)), `one message for the GMs, with that total (${JSON.stringify(reports)})`);

    // 2. Right away: refused by the delay, in the engine's window; forced, rolled once more and judged again, the GM told.
    since = await ctx.lastMessageId();
    await gm(`const item = game.actors.get(args.actor).items.get(args.search);
      canvas.tokens.get(args.token)?.control({ releaseOthers: true });
      item.use({}, { configure: false }); return true;`, setup);
    let dialog = null;
    for ( const stop = Date.now() + 8000; !dialog && (Date.now() < stop); ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
      dialog = (r?.windows ?? []).find(w => (w.buttons ?? []).some(b => b.action === "go") && /One Search tester/.test(`${w.title} ${w.content ?? w.text ?? ""}`))
        ?? (r?.windows ?? []).find(w => (w.buttons ?? []).some(b => b.action === "go"));
    }
    const text = JSON.stringify(dialog ?? {});
    ctx.expect(!!dialog && /just searched|vient de fouiller/.test(text), `second search refused by the delay, "do it anyway" offered (${dialog ? (dialog.title ?? "") : "no window"})`);
    if ( !dialog ) return;
    await ctx.call("answer-dialog", { id: dialog.id, button: "go" });
    const second = await waitLast(first?.last);
    const after = await ctx.messagesSince(since);
    const rerolls = after.filter(m => (m.type === "check") || (m.rolls ?? []).length);
    ctx.expect(rerolls.length === 1, `forced: one Perception roll again (${rerolls.length})`);
    ctx.expect(JSON.stringify(second?.last) !== JSON.stringify(first?.last), "forced: Loot judged the surroundings again (lastSearch renewed)");
    ctx.expect(after.some(m => m.flags?.[CORE]?.gmAlert), "forced: the GM is told the rule was overridden");

    // 3. Moved away during the bar: no roll at all.
    await gm(`await game.settings.set("${LOOT}", "searchCooldown", 0);
      const b = game.scenes.get(args.scene).regions.get(args.region).behaviors.contents[0];
      await b.update({ "system.hidden.found": false, "system.hidden.dc": 1 });
      await b.unsetFlag("${LOOT}", "tried");   // a total below DC ${DC} above has used this character's one try
      await b.parent.update({ hidden: false }); return true;`, setup);
    const previous = (await state())?.last;
    since = await ctx.lastMessageId();
    await gm(`game.modules.get("${LOOT}").api.search(canvas.tokens.get(args.token));
      await new Promise(r => setTimeout(r, 800));
      await canvas.tokens.get(args.token).document.update({ x: 400 }, { animate: false }); return true;`, setup);
    await pause(6000);
    const none = await checks(since), stay = await state();
    ctx.expect(none.length === 0 && !stay?.found && JSON.stringify(stay?.last) === JSON.stringify(previous), `moved during the bar: no roll, nothing found, no delay started (${none.length} roll(s), ${JSON.stringify(stay)})`);

    // 4. Moved away as soon as the die is seen: judged on where the search was made.
    await gm(`await canvas.tokens.get(args.token).document.update({ x: 500, y: 500 }, { animate: false, teleport: true });
      const id = Hooks.on("createChatMessage", m => { if ( !m.rolls.length ) return; Hooks.off("createChatMessage", id);
        canvas.tokens.get(args.token).document.update({ x: 1800 }, { animate: false, teleport: true }); });
      game.modules.get("${LOOT}").api.search(canvas.tokens.get(args.token)); return true;`, setup);
    const away = await waitLast(previous);
    for ( const stop = Date.now() + 5000; !(await state())?.found && (Date.now() < stop); ) await pause(250);
    const at = await gm(`return canvas.tokens.get(args.token).document._source.x;`, setup);
    ctx.expect(at === 1800 && !!away?.last && (await state())?.found, `moved away once the die is thrown: the cache (DC 1) is judged all the same (x ${at})`);
  }
};
