/**
 * TRP-114, « Search for traps » on a chest or a door, played by the real player client through the Core's right-click menus:
 *  1. the entry is on a trapped and on an untrapped chest, on a trapped and on an untrapped door; not on a ground pile;
 *  2. a missed search of a trapped chest says exactly what an untrapped one says (notices, chat); the try is noted: « Search the
 *     surroundings », then the entry again, find nothing more even with a better roll, and the entry still says the same;
 *  3. the reverse: missed by « Search the surroundings », the entry finds nothing;
 *  4. a good roll finds the trap of the chest, and of the door; only the object aimed at: the other trap beside it is not found nor tried;
 *  5. out of reach: the character walks there first;
 *  6. in combat: costs the action; once spent, refused, no roll, no try;
 *  7. a trap asking for Arcana: the player sees nothing more than for an untrapped chest, the GMs' message names Arcana (OBJ-57);
 *     2, 3 and 7 are played with « One Search » off, then on, and compare every message the player's client holds, but the GMs' one (it is
 *     received, never shown: checked);
 *  8. « One Search » on: the Core's Search is used, and only the object aimed at is judged, even « done anyway » in the Core's window;
 *  9. a forged request for a door still hidden is refused, as for something that does not exist.
 * Everything is found by id. Restored: the settings, the viewed scene; the test documents are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const S = "/modules/darsh-loot/scripts/";
  const { trapHandle } = await import(S + "adapter/trapped.mjs");
  const scene = game.scenes.get(args.scene);
  const L = key => game.i18n.localize("DLO." + key);
  const hero = () => scene.tokens.get(args.token);
  const state = key => { const doc = fromUuidSync(args.docs[key]), h = trapHandle(doc); return { found: h?.hidden.found ?? null, tried: (doc.getFlag("darsh-loot", "trapTried") ?? []).length }; };
  const entries = key => { const ui5 = game.modules.get("dnd5e-combat").api.ui, at = args.points[key];
    return at ? ui5.groundMenu(at) : ui5.doorMenu(fromUuidSync(args.docs[key]).object); };
  const entry = key => entries(key).find(e => e.label === L("Hidden.SearchTraps"));
  /** What this client is told while \`run\` goes: the notices and the messages it can see. */
  const told = async run => {
    const said = [], back = {};
    for ( const k of ["info", "warn", "error"] ) { back[k] = ui.notifications[k]; ui.notifications[k] = function(m, ...rest) { said.push(k + ": " + m); return back[k].call(this, m, ...rest); }; }
    const known = new Set(game.messages.keys());
    const all = () => game.messages.filter(m => !known.has(m.id)), report = m => !!m.getFlag("darsh-loot", "searchReport");
    const fresh = () => all().filter(m => !report(m));
    try {
      await run();
      for ( let n = -1, end = Date.now() + 15000; (fresh().length !== n) && (Date.now() < end); ) { n = fresh().length; await wait(2000); }
    } finally { for ( const k of Object.keys(back) ) delete ui.notifications[k]; for ( const k of Object.keys(back) ) if ( ui.notifications[k] !== back[k] ) ui.notifications[k] = back[k]; }
    const seen = fresh().filter(m => m.visible).map(m => m.rolls.length ? "roll" : m.content.replace(/<[^>]+>/g, "").trim());
    // Every message this client holds, shown or not: ids and numbers left out (the dice differ from one time to the next).
    const plain = text => text.replace(/\\b[A-Za-z0-9]{16}\\b/g, "ID").replace(/[+-]?\\s*\\d+(\\.\\d+)?/g, "N");
    const data = fresh().map(m => { const o = m.toObject(); return plain(JSON.stringify({ type: o.type, whisper: o.whisper.length, blind: o.blind, flavor: o.flavor, content: o.content, flags: o.flags, system: o.system, rolls: m.rolls.map(r => r.formula) })); }).sort();
    // The GMs' message: one per search, not drawn here (OBJ-57).
    const reports = all().filter(report).map(m => m.visible || !!document.querySelector('[data-message-id="' + m.id + '"]'));
    return { said: said.map(plain), seen: seen.map(plain), data, reports };
  };
  const aimed = async key => { hero().object.control({ releaseOthers: true }); await wait(100); const e = entry(key); return { entry: !!e, ...(await told(() => e?.run(new Event("click")))) }; };
  const around = () => told(() => game.modules.get("darsh-loot").api.search(hero()));`;

const HID = { enabled: true, found: false, skill: "prc", dc: 20, passive: 0, radius: 0 };
const KEYS = ["searchDuration", "searchCooldown", "searchMerge", "searchRadius"];

export default {
  name: "loot — TRP-114: Search for traps on a chest or a door, played by a player",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      if ( !user ) return { missing: true };
      const settings = Object.fromEntries(args.KEYS.map(k => [k, game.settings.get("darsh-loot", k)]));
      const set = (k, v) => game.settings.set("darsh-loot", k, v);
      await set("searchDuration", 0); await set("searchCooldown", 0); await set("searchMerge", false); await set("searchRadius", 15);
      const paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });   // a player's character does not walk in a paused game
      const previous = canvas.scene?.id ?? null;
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — search for traps (test)", width: 3000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.create({ name: "DAS trap seeker", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 20, max: 20 } } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 500, y: 500 }]);
      const chest = async (name, x, y) => (await scene.createEmbeddedDocuments("Region", [{ name, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Chest", system: { label: "Old chest" } }] }]))[0].behaviors.contents[0].uuid;
      // The doors are below the character, the chests above: no wall between the character and any of them.
      const door = async (x, type=1, flags={}) => (await scene.createEmbeddedDocuments("Wall", [{ c: [x, 600, x + 100, 600], door: type, flags }]))[0].uuid;
      const docs = { trapped: await chest("Trapped chest", 500, 400), beside: await chest("Chest beside", 600, 400), plain: await chest("Plain chest", 400, 400),
        trappedDoor: await door(500), plainDoor: await door(400), secret: await door(600, 2, { "darsh-loot": { hidden: { enabled: true, found: false, dc: 20, passive: 0 } } }) };
      const api = game.modules.get("darsh-loot").api;
      for ( const k of ["trapped", "beside", "trappedDoor"] ) await api.createTrap({ carrier: fromUuidSync(docs[k]) });
      const item = await Item.create({ name: "DAS test rope", type: "loot", flags: TEST });
      const drop = await api.mcp.groundDrop({ itemUuid: item.uuid, x: 550, y: 750 });
      await new Promise(r => setTimeout(r, 1500));
      return { settings, paused, previous, scene: scene.id, actor: actor.id, token: token.id, item: item.id, docs,
        points: { trapped: { x: 550, y: 450 }, beside: { x: 650, y: 450 }, plain: { x: 450, y: 450 }, pile: { x: 550, y: 750 } }, pile: !!drop?.region };`, { KEYS }, ""));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    if ( !ctx.expect(!!s.scene && Object.values(s.docs).every(Boolean), `the test scene is ready (${JSON.stringify(s)})`) ) return;
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("darsh-loot", k, v);
      if ( args.paused ) await game.togglePause(true, { broadcast: true });
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor].filter(id => game.actors.has(id)));
      await game.items.get(args.item)?.delete();
      return true;`));
    const there = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${JSON.stringify(there)})`) ) return;
    const tell = r => JSON.stringify(r);
    /** Every trap hidden again, untried; the character beside the chests and the doors, always missing (-30) or always beating the DC (+30). */
    const reset = (bonus, skill="prc") => gm(`
      const fields = prefix => Object.fromEntries(Object.entries({ ...args.HID, skill: args.skill }).map(([k, v]) => [prefix + k, v]));
      for ( const k of ["trapped", "beside", "trappedDoor"] ) {
        const doc = fromUuidSync(args.docs[k]);
        await trapHandle(doc).update({ ...fields("hidden."), masked: false, armed: true, disarmed: false });
        if ( doc.getFlag("darsh-loot", "trapTried") ) await doc.unsetFlag("darsh-loot", "trapTried");
      }
      for ( const c of game.combats.filter(c => c.scene?.id === scene.id) ) await c.delete();
      await hero().update({ x: 500, y: 500 }, { animate: false, teleport: true });
      await hero().actor.update({ "system.skills.prc.bonuses.check": args.bonus, "system.skills.arc.bonuses.check": args.bonus });
      await wait(400); return state("trapped");`, { bonus, skill, HID });
    const bonus = b => gm(`await hero().actor.update({ "system.skills.prc.bonuses.check": args.b }); await wait(300); return true;`, { b });
    const at = key => gm("return state(args.key);", { key });

    // 1. Where the entry is.
    await reset("-30");
    const where = await player(`hero().object.control({ releaseOthers: true }); await wait(100);
      const r = {}; for ( const k of ["trapped", "plain", "trappedDoor", "plainDoor"] ) r[k] = !!entry(k);
      r.pile = !!entry("pile"); r.secret = !!entry("secret"); r.order = ["trapped", "plain"].map(k => entries(k).map(e => e.label).join()); return r;`);
    ctx.expect(where?.trapped && where.plain && where.trappedDoor && where.plainDoor, `the entry is on every chest and door, trapped or not (${tell(where)})`);
    ctx.expect(s.pile && where && !where.pile && !where.secret, `not on a ground pile, nor on a secret door still hidden (${tell(where)})`);
    ctx.expect(where?.order[0] === where?.order[1], `the player's menu is the same on a trapped and an untrapped chest (${tell(where?.order)})`);

    // 2, 3, 7. Every miss, with « One Search » off, then on (the default): what the player's client receives is compared, not only what it shows.
    const arcanaName = await gm(`return game.i18n.localize("DND5E.SkillArc");`);
    const reported = () => gm(`const m = game.messages.contents.findLast(m => m.getFlag("darsh-loot", "searchReport")); return m ? { text: m.content.replace(/<[^>]+>/g, " "), visible: m.visible } : null;`);
    for ( const merge of [false, true] ) {
      const mode = `One Search ${merge ? "on" : "off"}`;
      await reset("-30");
      await gm(`await game.settings.set("darsh-loot", "searchMerge", args.merge); return true;`, { merge });
      // 2. Missed: the same words as an untrapped chest, the try spent for both searches.
      const plain = await player(`return aimed("plain");`);
      const miss = await player(`return aimed("trapped");`);
      const noted = await at("trapped"), others = await at("beside");
      ctx.expect(tell([plain?.reports, miss?.reports]) === "[[false],[false]]", `${mode}: one message for the GMs per search, not shown to the player (${tell([plain?.reports, miss?.reports])})`);
      ctx.expect(plain?.said.at(-1)?.startsWith("info") && plain.data.length > 0 && tell(plain) === tell(miss), `${mode}: a missed trap: word for word what an untrapped chest says (${tell([plain, miss])})`);
      ctx.expect(noted?.found === false && noted.tried === 1 && others?.tried === 0, `${mode}: the try is noted on that chest only (${tell([noted, others])})`);
      await bonus("+30");
      const again = await player(`return aimed("trapped");`);
      await player(`return around();`);
      const after = await at("trapped"), beside = await at("beside");
      ctx.expect(tell(again) === tell(plain), `${mode}: the try used: still the same words (${tell(again)})`);
      ctx.expect(after?.found === false && beside?.found === true, `${mode}: « Search the surroundings » does not find it either, it finds the chest beside (${tell([after, beside])})`);

      // 3. The reverse.
      await reset("-30");
      await player(`return around();`);
      await bonus("+30");
      const reverse = await player(`return aimed("trapped");`);
      const kept = await at("trapped");
      ctx.expect(kept?.found === false && kept.tried === 1 && tell(reverse) === tell(plain), `${mode}: missed by « Search the surroundings »: the entry does not find it (${tell([kept, reverse])})`);

      await reset("-30");
      const doorPlain = await player(`return aimed("plainDoor");`);
      const doorMiss = await player(`return aimed("trappedDoor");`);
      ctx.expect(doorPlain?.entry && doorPlain.data.length > 0 && tell(doorPlain) === tell(doorMiss), `${mode}: an untrapped door and a missed one: the same words (${tell([doorPlain, doorMiss])})`);
      // 7. A trap asking for Arcana.
      await reset("-30", "arc");
      const arcana = await player(`return aimed("trapped");`);
      const gmTold = await reported();
      ctx.expect(gmTold?.visible && gmTold.text.includes(arcanaName), `${mode}: the GMs' message gives that roll (${tell(gmTold)})`);
      const arcanaState = await at("trapped");
      ctx.expect(tell(arcana) === tell(plain) && arcanaState?.tried === 1, `${mode}: a trap asking for Arcana, missed: nothing more is seen by the player (${tell([arcana, arcanaState])})`);

      // The surroundings, that trap within reach: nothing in what the player receives says that Arcana was rolled.
      await reset("-30", "arc");
      const wide = await player(`return around();`);
      const wideState = await at("trapped");
      ctx.expect(wideState?.tried === 1 && wide.data.filter(d => !d.includes('"rolls":[]')).length === (merge ? 1 : 0) && !wide.data.some(d => d.includes('"skill":"arc"')),
        `${mode}: « Search the surroundings » near a trap asking for Arcana: ${merge ? "one roll received, the Core's Perception" : "no roll received"} (${tell([wide?.data?.map(d => d.slice(0, 60)), wideState])})`);
    }
    await gm(`await game.settings.set("darsh-loot", "searchMerge", false); return true;`);

    // 4. Found: that object only. Doors.
    await reset("+30");
    const hit = await player(`return aimed("trapped");`);
    const found = await at("trapped"), alone = await at("beside");
    ctx.expect(found?.found === true && alone?.found === false && !alone.tried && !hit.said.some(m => m.startsWith("info")), `a good roll finds that chest's trap, not the one beside (${tell([hit, found, alone])})`);
    await reset("+30");
    await player(`return aimed("trappedDoor");`);
    const doorFound = await at("trappedDoor");
    ctx.expect(doorFound?.found === true, `a trapped door: found (${tell(doorFound)})`);

    // 5. Out of reach.
    await reset("+30");
    await gm(`await hero().update({ x: 1200, y: 400 }, { animate: false, teleport: true }); await wait(500); return true;`);
    const way = await player(`const c = game.combat; const r = await aimed("beside"); await until(() => hero()._source.x < 900, 8000); await wait(3000); return { ...r, combat: c ? [c.id, c.started, c.scene?.id] : null };`);
    const walked = { way, ...(await at("beside")), x: await gm("return hero()._source.x;") };
    ctx.expect(walked.found === true && walked.x < 900, `out of reach: the character walks there, then finds it (${tell(walked)})`);

    // 6. In combat.
    await reset("+30");
    const fight = await gm(`const combat = await Combat.implementation.create({ scene: scene.id });
      await combat.createEmbeddedDocuments("Combatant", [{ tokenId: args.token, sceneId: scene.id, initiative: 20 }]);
      await combat.activate(); await combat.startCombat(); await wait(500); return combat.started && (combat.combatant?.tokenId === args.token);`);
    await player(`return aimed("trapped");`);
    const inFight = { ...(await at("trapped")), left: await gm(`return game.modules.get("dnd5e-combat").api.budget.issues(hero().actor, "action");`) };
    ctx.expect(fight && inFight.found === true && inFight.left.length > 0, `in combat: found, and it costs the action (${tell(inFight)})`);
    const spent = await player(`return aimed("beside");`), spentPlain = await player(`return aimed("plain");`);
    const untouched = await at("beside");
    ctx.expect(spent?.entry && spent.said.length === 1 && spent.said[0].startsWith("warn") && !spent.seen.length && tell(spent) === tell(spentPlain) && !untouched?.found && !untouched?.tried,
      `the action spent: refused with the reason, no roll, no try, the same without a trap (${tell([spent, spentPlain, untouched])})`);

    // 8. « One Search » on.
    await reset("+30");
    await gm(`await game.settings.set("darsh-loot", "searchMerge", true); return true;`);
    const merged = await player(`const r = await aimed("trapped"); await until(() => state("trapped").found, 8000); return r;`);
    const one = await at("trapped"), other = await at("beside");
    ctx.expect(merged?.entry && one?.found === true && !other?.found && !other?.tried, `« One Search » on: the Core's Search finds that chest's trap, not the one beside (${tell([merged, one, other])})`);
    await player(`await around(); await until(() => state("beside").found, 8000); return true;`);
    ctx.expect((await at("beside"))?.found === true, "the next search is no longer aimed: it finds the chest beside");
    await gm(`await game.settings.set("darsh-loot", "searchMerge", false); return true;`);

    // 8 bis. « One Search » on, searched again within the delay: the Core's window, « do it anyway »; still that object only.
    await reset("-30");
    const mode = await gm(`const was = game.settings.get("dnd5e-combat", "refusalMode"); await game.settings.set("dnd5e-combat", "refusalMode", "window");
      await game.settings.set("darsh-loot", "searchMerge", true); await game.settings.set("darsh-loot", "searchCooldown", 10); return was;`);
    ctx.restore(() => gm(`await game.settings.set("dnd5e-combat", "refusalMode", args.mode); return true;`, { mode }));
    await player(`return aimed("plain");`);
    const anyway = await player(`let asked = 0; const watch = setInterval(() => { const b = document.querySelector('.application.dialog button[data-action="go"]'); if ( b ) { asked++; b.click(); } }, 300);
      try { await aimed("trapped"); await until(() => state("trapped").tried, 8000); } finally { clearInterval(watch); } return asked;`);
    const forcedAim = [await at("trapped"), await at("beside")];
    ctx.expect(anyway > 0 && forcedAim[0]?.tried === 1 && forcedAim[1]?.tried === 0 && !forcedAim[1].found, `done anyway within the delay: that chest only, the one beside keeps its try (${tell([anyway, forcedAim])})`);
    await gm(`await game.settings.set("darsh-loot", "searchMerge", false); await game.settings.set("darsh-loot", "searchCooldown", 0); return true;`);

    // 9. A forged request. The wide searches above may have found the secret door: hidden again first.
    const secret = await gm(`const w = fromUuidSync(args.docs.secret), before = { door: w.door, found: w.getFlag("darsh-loot", "hidden")?.found };
      await w.update({ door: 2, "flags.darsh-loot.hidden.found": false }); await wait(400);
      return { before, now: { door: w.door, found: w.getFlag("darsh-loot", "hidden")?.found } };`);
    ctx.log(`the secret door, before and after hiding it again: ${tell(secret)}`);
    ctx.expect(secret?.now.door === 2 && secret.now.found === false, "the secret door is hidden for this check");
    const forged = await player(`const ask = aim => game.users.activeGM.query("darsh-loot.search", { token: hero().uuid, delayMs: 0, perception: null, aim }, { timeout: 10000 }).then(() => "accepted", e => e.message);
      return [await ask(args.docs.secret), await ask(args.docs.secret.slice(0, -1) + "x"), L("Refus.Introuvable")];`);
    ctx.expect(forged?.[0].includes(forged[2]) && forged[1].includes(forged[2]), `a request for a door still hidden: « not found », as for nothing at all (${tell(forged)})`);
  }
};
