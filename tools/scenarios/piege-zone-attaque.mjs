/**
 * TRP-157, TRP-158: a trap token that strikes with its attack's own area. GM and player clients, a temporary scene, a real player
 * walking onto each trigger:
 *  1. a statue in a wall niche at the end of a corridor, a line of 100 ft, its trigger in the middle: at the drop its effect is the
 *     attack's area; spotted, the player's screen shows the trigger and the statue, no area; whoever steps on the trigger is hit with
 *     the two others in the corridor — not the creature beside it, nor the one behind the wall that closes it; no region is made;
 *  2. a sphere with a range is centred on who set it off, far from the trap;
 *  3. « where the token faces »: the line keeps the statue's direction, who set it off aside is not hit;
 *  4. the trap window: the choice first and pressed, « Aim », the arrow on the token while it is chosen, written on « Save »;
 *  5. an attack roll of a trap whose token the players do not see is judged as a trap's without a token: no Advantage of an unseen
 *     attacker, no speaker token (no cover measured from its place).
 * Everything is found by id. Restored: the setting, the viewed scene; the test scene and actors are deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
`;

const FEET = { units: "ft" };
/** One save activity: Dexterity 40 (always missed), a flat 10. */
const strike = (name, template, range) => ({ name, type: "feat", system: { activities: { dasTrapStrike000: { _id: "dasTrapStrike000", type: "save", name,
  activation: { type: "special" }, range: { ...FEET, ...range, override: true }, target: { template: { count: "1", ...FEET, ...template }, affects: {}, override: true, prompt: false },
  save: { ability: ["dex"], dc: { calculation: "", formula: "40" } },
  damage: { onSave: "half", parts: [{ custom: { enabled: true, formula: "10" }, types: ["lightning"] }] } } } } });
const DART = { name: "Test dart", type: "feat", system: { activities: { dasTrapStrike000: { _id: "dasTrapStrike000", type: "attack", name: "Test dart",
  activation: { type: "special" }, range: { ...FEET, value: "60", override: true }, target: { affects: { type: "creature", count: "1" }, override: true, prompt: false },
  attack: { flat: true, bonus: "50", type: { value: "ranged", classification: "weapon" } },
  damage: { includeBase: false, parts: [{ custom: { enabled: true, formula: "10" }, types: ["piercing"] }] } } } } };
const ITEMS = { line: strike("Test bolt", { type: "line", size: "100", width: "5" }, { units: "self" }),
  sphere: strike("Test burst", { type: "sphere", size: "15" }, { value: "120" }), dart: DART };

const SETUP = `
  const user = game.users.find(u => u.name === "claude player");
  if ( !user ) return { missing: true };
  const TEST = { [L]: { test: true } };
  const previous = canvas.scene?.id ?? null, advanced = game.settings.get(L, "advancedTraps");
  await game.settings.set(L, "advancedTraps", false);   // no pause, no combat, no window to launch: it strikes at once
  const made = await Scene.create({ name: "DAS Loot — a trap's own attack area (test)", width: 2600, height: 1400, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
  await made.view();
  await until(() => (canvas.scene?.id === made.id) && canvas.ready, 15000);
  const level = made.levels.contents[0]?.id ?? null, lv = level ? { level } : {}, lvs = level ? { levels: [level] } : {};
  const system = { attributes: { hp: { value: 100, max: 100 } } };
  const hero = await Actor.implementation.create({ name: "DAS trap stepper", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system });
  const extra = await Actor.implementation.create({ name: "DAS trap bystander", type: "npc", flags: TEST, system });
  const actors = {};
  for ( const [key, item] of Object.entries(args.ITEMS) ) actors[key] = await Actor.implementation.create({ name: "DAS test trap " + key, type: "npc", flags: TEST,
    system: { details: { type: { value: "custom", custom: "Trap" } } }, items: [item] });
  const wall = (...c) => ({ c, ...lvs });
  await made.createEmbeddedDocuments("Wall", [wall(300, 500, 300, 600), wall(1500, 400, 1500, 700)]);
  const at = { corridorA: [500, 500], corridorB: [1100, 500], beside: [1100, 700], behind: [1700, 500], facingA: [500, 1000], facingB: [1100, 1000],
    burstA: [2100, 800], burstB: [2000, 900], farTrap: [2300, 400] };
  const people = await made.createEmbeddedDocuments("Token", [{ name: hero.name, actorId: hero.id, actorLink: true, x: 800, y: 700, ...lv },
    ...Object.entries(at).map(([name, [x, y]]) => ({ name, actorId: extra.id, actorLink: false, x, y, ...lv }))]);
  const square = (name, x, y) => ({ name, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }], ...lvs });
  const slabs = await made.createEmbeddedDocuments("Region", [square("slab line", 800, 500), square("slab sphere", 2000, 800), square("slab facing", 800, 1200), square("slab dart", 500, 200)]);
  const place = async (actor, x, y, slab, more={}, look={}) => {
    const doc = await actor.getTokenDocument({ x, y, actorLink: false, ...lv, ...look }, { parent: made });
    const data = doc.toObject();
    foundry.utils.setProperty(data, "flags.darsh-loot.trap", { enabled: true, triggerRegion: slab.uuid, rearm: "gm", hidden: { enabled: true, dc: 30, passive: 0 },
      source: { likeTrigger: true }, ...more });
    return (await made.createEmbeddedDocuments("Token", [data]))[0].id;
  };
  const traps = { line: await place(actors.line, 200, 500, slabs[0]), sphere: await place(actors.sphere, 2300, 200, slabs[1]),
    facing: await place(actors.line, 200, 1000, slabs[2], { aim: "facing" }, { rotation: 270 }), dart: await place(actors.dart, 200, 200, slabs[3], { effectRegion: slabs[3].uuid }, { hidden: true }) };
  globalThis.dasTrapFired = [];
  globalThis.dasTrapHook = Hooks.on("darsh-loot.trapFired", d => globalThis.dasTrapFired.push({ trap: d.token?.id ?? null, hit: d.targets.map(t => t.name).sort() }));
  await wait(1500);
  return { previous, advanced, scene: made.id, hero: people[0].id, level, traps, slabs: slabs.map(r => r.uuid), regions: made.regions.size, actors: [hero, extra, ...Object.values(actors)].map(a => a.id),
    effects: Object.fromEntries(Object.entries(traps).map(([k, id]) => [k, made.tokens.get(id).getFlag(L, "trap").effectOn ?? null])) };`;

const CLEAN = `
  Hooks.off("darsh-loot.trapFired", globalThis.dasTrapHook); delete globalThis.dasTrapHook; delete globalThis.dasTrapFired;
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  for ( const app of [...TrapEditor.open.values()] ) await app.close();
  for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
  await game.settings.set(L, "advancedTraps", args.advanced);
  if ( args.previous ) await game.scenes.get(args.previous)?.view();
  await scene?.delete();
  await Actor.deleteDocuments(args.actors.filter(id => game.actors.has(id)));
  if ( game.paused ) await game.togglePause(false, { broadcast: true });
  return true;`;

/** What this client's screen draws of the traps. */
const SCREEN = `
  const highlight = await import(S + "runtime/highlight.mjs");
  highlight.redraw();
  const h = highlight.highlightState();
  const flash = (await import(S + "runtime/trap-attack-area.mjs")).attackFlashState();
  return { gm: game.user.isGM, effects: h.effects, drawn: h.outline.map(o => o.uuid.split(".").at(-1)), flash: !!flash };`;

export default {
  name: "loot — TRP-157, TRP-158: a trap token strikes with its attack's own area",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 400)}`);
      return r.result;
    };
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    const show = v => JSON.stringify(v);
    Object.assign(s, await gm(SETUP, { ITEMS }));
    if ( s.missing ) { ctx.log("no user « claude player »: not applicable"); return; }
    ctx.restore(() => gm(CLEAN));
    ctx.expect(show(s.effects) === show({ line: "attack", sphere: "attack", facing: "attack", dart: null }), `at the drop: the attack's own area when it has one (${show(s.effects)})`);
    const there = await ctx.asPlayer(`
      for ( const end = Date.now() + 10000; !game.scenes.has(args.scene) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100));
      const scene = game.scenes.get(args.scene); await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready || !canvas.tokens.get(args.hero)) && (Date.now() < end); ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id };`, s);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${show(there)})`) ) return;

    /** The player walks onto a trigger; who was hit, as the trap says it and as the hit points say it. */
    const step = async (key, from, to) => {
      await gm(`
        for ( const t of scene.tokens ) if ( t.actor?.system.attributes?.hp?.max === 100 ) await t.actor.update({ "system.attributes.hp.value": 100 });
        const t = scene.tokens.get(args.hero);
        await t.move({ x: args.from[0], y: args.from[1], action: "displace" });
        globalThis.dasTrapFired.length = 0; globalThis.dasTrapSince = Date.now();
        await wait(800); return true;`, { from });
      await player(`const t = canvas.tokens.get(args.hero); t.control({ releaseOthers: true });
        await t.document.move({ x: args.to[0], y: args.to[1], action: "walk" }); return true;`, { to });
      const fired = await gm(`
        await until(() => globalThis.dasTrapFired.length, 15000);
        const flash = (await import(S + "runtime/trap-attack-area.mjs")).attackFlashState();
        const xs = flash?.points.flatMap(p => p.filter((_, i) => i % 2 === 0)) ?? [];
        return { fired: globalThis.dasTrapFired, flash: (flash?.at >= globalThis.dasTrapSince) ? [Math.round(Math.min(...xs)), Math.round(Math.max(...xs))] : null, regions: scene.regions.size };`);
      // A player's own save may be asked for in a window: rolled there as the player would.
      const windows = await player(`const seen = new Set(); await until(() => {
          for ( const a of foundry.applications.instances.values() ) {
            const b = a.element?.querySelector?.('.dialog-buttons button, button[data-action="roll"], button[data-action="normal"], footer button');
            if ( b && !seen.has(a.id) && !["sidebar", "chat"].includes(a.id) ) { seen.add(a.id); b.click(); }
          } return false; }, 5000); return [...seen];`);
      const hp = await gm(`
        const hurt = () => scene.tokens.filter(t => t.actor?.system.attributes?.hp?.max === 100 && (t.actor.system.attributes.hp.value < 100)).map(t => t.name).sort();
        const want = JSON.stringify(globalThis.dasTrapFired[0]?.hit ?? []);
        await until(() => JSON.stringify(hurt()) === want, 15000);
        return { hurt: hurt(), cards: game.messages.filter(m => m.timestamp >= globalThis.dasTrapSince).map(m => m.type) };`);
      ctx.log(`${key}: ${show({ fired, windows, hp })}`);
      ctx.expect((fired.fired.length === 1) && (fired.fired[0].trap === s.traps[key]), `${key}: the player's step sets this trap off, once (${show(fired.fired)})`);
      return { hit: fired.fired[0]?.hit ?? [], hurt: hp.hurt, flash: fired.flash, regions: fired.regions };
    };
    const HERO = "DAS trap stepper";
    const same = (a, b) => show([...a].sort()) === show([...b].sort());

    // 1. The corridor.
    const before = await player(SCREEN);
    ctx.expect(!before.gm && !before.drawn.length && !before.effects, `hidden: the player's screen shows nothing of the traps (${show(before)})`);
    await gm(`await scene.tokens.get(args.traps.line).update({ "flags.darsh-loot.trap.hidden.found": true }); await wait(1500); return true;`);
    const seen = await player(SCREEN);
    ctx.expect(!seen.effects && seen.drawn.includes(s.slabs[0].split(".").at(-1)), `spotted: the player's screen shows the trigger, no area (${show(seen)})`);
    const line = await step("line", [800, 700], [800, 500]);
    ctx.expect(same(line.hit, [HERO, "corridorA", "corridorB"]), `the line hits the three in the corridor, not the one beside nor the one behind the wall (${show(line.hit)})`);
    ctx.expect(same(line.hurt, line.hit), `and those three alone lose hit points (${show(line.hurt)})`);
    ctx.expect(line.flash && (Math.abs(line.flash[0] - 302) <= 2) && (line.flash[1] <= 1501), `the area flashes on the GM's scene, from the statue to the wall (${show(line.flash)})`);
    ctx.expect(line.regions === s.regions, `no region is made (${line.regions} for ${s.regions})`);
    const after = await player(SCREEN);
    ctx.expect(!after.flash && !after.effects, `the player's screen draws no area when it goes off (${show(after)})`);

    // 2. The sphere.
    const burst = await step("sphere", [1900, 900], [2000, 800]);
    ctx.expect(same(burst.hit, [HERO, "burstA", "burstB"]) && same(burst.hurt, burst.hit), `the sphere is centred on who set it off (${show([burst.hit, burst.hurt])})`);

    // 3. Where the token faces.
    const facing = await step("facing", [800, 1300], [800, 1200]);
    ctx.expect(same(facing.hit, ["facingA", "facingB"]) && same(facing.hurt, facing.hit), `the line keeps the statue's direction, who stepped aside is safe (${show([facing.hit, facing.hurt])})`);

    // 4. The window.
    const window_ = await gm(`
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
      const { aimMarkShown } = await import(S + "runtime/trap-attack-area.mjs");
      const app = openTrapEditor(scene.tokens.get(args.traps.line));
      await until(() => app.element?.querySelector('[data-layout="attack"]')); await wait(500);
      const button = app.element.querySelector('[data-layout]'), aim = () => app.element.querySelector('select[data-area="aim"]');
      const out = { first: button.dataset.layout, pressed: button.getAttribute("aria-pressed"), aim: aim()?.value ?? null, mark: aimMarkShown() };
      aim().value = "facing"; aim().dispatchEvent(new Event("change", { bubbles: true })); await wait(800);
      out.chosen = aim()?.value; out.markChosen = aimMarkShown();
      app.element.querySelector('[data-layout="line"]').click(); await wait(500);
      out.preset = [app.area.id, !!aim(), aimMarkShown()];
      app.element.querySelector('[data-layout="attack"]').click(); await wait(500);
      await app.submit(); await until(() => !app.rendered);
      const trap = scene.tokens.get(args.traps.line).getFlag(L, "trap");
      return { ...out, saved: [trap.effectOn, trap.aim, trap.effectRegion ?? null], markClosed: aimMarkShown(), regions: scene.regions.size };`);
    ctx.log(`window: ${show(window_)}`);
    ctx.expect((window_.first === "attack") && (window_.pressed === "true") && (window_.aim === "triggerer") && !window_.mark, "the window: the attack's area is offered first and chosen, aimed at who sets it off, no arrow");
    ctx.expect((window_.chosen === "facing") && window_.markChosen, "« where the token faces » shows the arrow on the token");
    ctx.expect(same(window_.preset, ["line", false, false]), `a preset chosen instead: no « Aim », no arrow (${show(window_.preset)})`);
    ctx.expect(show(window_.saved) === show(["attack", "facing", null]) && !window_.markClosed && (window_.regions === s.regions), `« Save » writes the choice, no region, the arrow goes (${show(window_)})`);

    // 5. An attack roll.
    const dart = await step("dart", [500, 400], [500, 200]);
    const roll = await gm(`
      const m = game.messages.filter(m => (m.timestamp >= globalThis.dasTrapSince) && (m.type === "attack")).at(-1);
      const o = m?.rolls[0]?.options ?? {};
      return { found: !!m, token: m?.speaker.token ?? null, alias: m?.speaker.alias ?? "", advantage: !!o.advantage, disadvantage: !!o.disadvantage, why: m?.flags["dnd5e-combat"]?.modifiers ?? null, dice: m?.rolls[0]?.dice[0]?.number ?? 0 };`);
    ctx.log(`dart: ${show(roll)}`);
    ctx.expect(roll.found && !roll.token && roll.alias.includes("DAS test trap dart"), `the roll speaks in the trap's name, without its token (${show(roll)})`);
    ctx.expect((roll.dice === 1) && !roll.advantage && !roll.disadvantage && !roll.why, `a plain roll: no Advantage for an attacker nobody sees (${show(roll)})`);
    ctx.expect(same(dart.hurt, [HERO]), `it hits, and its damage is applied (${show(dart.hurt)})`);
  }
};
