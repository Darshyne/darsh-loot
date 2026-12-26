/**
 * OBJ-54, TRP-119: Loot's portraits in the Core's menu (hook `pointTargets`), on the real player client, with real right-clicks. A creature
 * stands in turn on: nothing; a chest (shown, still to be found, out of play); a trap (spotted, not spotted, out of play); a lever (plain, out
 * of play, holding only a trap a click sets off: spotted, not spotted, two of which only the second is spotted).
 *  1. player, their own token on it: the shown chest is reached by its portrait and « Search » opens it; the spotted trap offers « Disarm » and
 *     does not tell its own name; the plain lever offers « Use »; the lever holding only a trap not spotted is a lever like any other (owner's
 *     ruling of 2026-12-23): a lever's portrait with « Use », nothing that tells a trap is there. For everything else the menu is, to the
 *     letter, the one on an empty square, and nothing is declared;
 *  2. player, another creature on it: two portraits for the shown chest and for the lever with a trap not spotted, the same menu as on an
 *     empty square for the rest;
 *  3. GM, with no token in hand: everything is declared, by its own name; the trapped chest is one portrait, and holds its trap's entries.
 *  4. player: a trapped lever pulled and a trap disarmed. The menu, the windows and the chat of the whole table say « this mechanism », « this
 *     trap », never the trap's own name (TRP-119);
 *  5. player, token vision on: a wall between, nothing declared; standing on the chest, it is.
 * Everything is found by id. Restored: the settings, the viewed scene, the pause; the test documents are deleted.
 * Not applicable with a Core that has no `pointTargets`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = game.scenes.get(args.scene);
  const loc = (k, d) => d ? game.i18n.format("DLO." + k, d) : game.i18n.localize("DLO." + k);
  const windows = () => [...foundry.applications.instances.values()].filter(a => a.id?.startsWith("darsh-loot-") && a.rendered);
  const closeMenu = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const read = () => { const menu = document.querySelector(".dnd5e-combat-menu");
    const plain = menu?.cloneNode(true); plain?.removeAttribute("style"); plain?.querySelectorAll("[style], [id]").forEach(n => { n.removeAttribute("style"); n.removeAttribute("id"); }); plain?.removeAttribute("id");
    return { html: plain?.outerHTML ?? "", portraits: [...(menu?.querySelectorAll(".dnd5e-combat-menu-portraits button") ?? [])].map(b => ({ kind: b.dataset.kind, name: b.getAttribute("aria-label"), img: b.querySelector("img")?.getAttribute("src") ?? null })),
      labels: menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()) : [] }; };
  const pick = async name => { const b = [...document.querySelectorAll(".dnd5e-combat-menu-portraits button")].find(b => b.getAttribute("aria-label") === name); b?.click(); await wait(300); return read(); };
  const choose = async label => { const b = [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim() === label); b?.click(); await wait(1800); return !!b; };
  /** A real right-click on this point, \`hold\` in hand. */
  const press = async (p, hold) => {
    closeMenu(); await canvas.hud.token?.close?.(); document.querySelector(".dnd5e-combat-menu")?.remove();
    canvas.tokens.activate(); canvas.tokens.releaseAll(); if ( hold ) scene.tokens.get(hold).object.control({ releaseOthers: true });
    await canvas.animatePan({ x: p.x, y: p.y, duration: 0 }); await wait(700);
    const c = canvas.clientCoordinatesFromCanvas(p), base = { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
    const send = (type, more) => canvas.app.view.dispatchEvent(new PointerEvent(type, { ...base, button: -1, buttons: 0, ...more }));
    send("pointermove", { clientX: 5, clientY: 5 }); await wait(100); send("pointermove"); await wait(250);
    send("pointerdown", { button: 2, buttons: 2 }); await wait(60); send("pointerup", { button: 2 }); await wait(450);
    return read(); };
  /** What Loot declares there, as the Core asks it. */
  const declared = (p, token) => { const out = []; Hooks.callAll("dnd5e-combat.pointTargets", out, { token: token ? scene.tokens.get(token) : null, point: p });
    return out.map(t => ({ id: t.id, name: t.name, img: t.img ?? null, bounds: t.bounds ?? null, labels: t.entries().map(e => e.label) })); };`;

const LEVER_TRAPS = ["leverFound", "leverTwo"];
const SHOWN = ["chest", "trapFound", "lever", ...LEVER_TRAPS];
/** A lever holding only a trap not spotted: a lever to the player (owner's ruling of 2026-12-23), its trap to the GM. */
const LEVER_UNSPOTTED = "leverTrap";
const SECRET = ["chestToFind", "chestOut", "trapToFind", "trapOut", "leverOut"];

export default {
  name: "loot — portraits of the chests, traps and levers under a token, and nothing of what a player may not see",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra, tools=TOOLS) => (await ctx.call("run-script", { code: tools + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    const player = (code, extra) => ctx.asPlayer(TOOLS + code, { ...s, ...extra });
    const tell = r => JSON.stringify(r);
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      if ( !user || !game.settings.settings.has("dnd5e-combat.menuPortraits") ) return { missing: true };
      const TEST = { "darsh-loot": { test: true } };
      const advanced = game.settings.get("darsh-loot", "advancedTraps");
      await game.settings.set("darsh-loot", "advancedTraps", false);
      const paused = game.paused, previous = canvas.scene?.id ?? null;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      const scene = await Scene.create({ name: "DAS Loot — portraits (test)", width: 3000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, flags: TEST });
      await scene.view();
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const actor = await Actor.create({ name: "DAS portrait hero", type: "character", flags: TEST, ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 20, max: 20 } } } });
      const other = await Actor.create({ name: "DAS portrait guard", type: "npc", flags: TEST, system: { attributes: { hp: { value: 10, max: 10 } } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 1400, y: 900 }]);
      const [guard] = await scene.createEmbeddedDocuments("Token", [{ name: other.name, actorId: other.id, x: 1600, y: 900 }]);
      const toFind = { enabled: true, found: false, dc: 30, passive: 0 };
      const make = {
        chest: [{ type: "container", system: { label: "SECRET-chest" } }], chestToFind: [{ type: "container", system: { label: "SECRET-chestToFind", hidden: toFind } }],
        chestOut: [{ type: "container", system: { label: "SECRET-chestOut" } }], trapFound: [{ type: "trap", system: { armed: true, label: "SECRET-trapFound", hidden: { enabled: true, found: true } } }],
        trapToFind: [{ type: "trap", system: { armed: true, label: "SECRET-trapToFind", hidden: toFind } }], trapOut: [{ type: "trap", system: { armed: true, label: "SECRET-trapOut", hidden: { enabled: true, found: true } } }],
        lever: [{ type: "mechanism", system: { label: "Old lever" } }], leverOut: [{ type: "mechanism", system: { label: "SECRET-leverOut" } }],
        leverTrap: [{ type: "trap", system: { armed: true, label: "SECRET-leverTrap", activation: "click", hidden: toFind } }],
        leverFound: [{ type: "trap", system: { armed: true, label: "SECRET-leverFound", activation: "click", rearm: "gm", hidden: { enabled: true, found: true } } }],
        leverTwo: [{ type: "trap", system: { armed: true, label: "SECRET-leverTwo-hidden", activation: "click", hidden: toFind } },
          { type: "trap", system: { armed: true, label: "SECRET-leverTwo-found", activation: "click", hidden: { enabled: true, found: true } } }]
      };
      // A creature of this size does not set them off: only what the menu says of an armed trap matters here.
      for ( const b of Object.values(make).flat() ) if ( b.type === "trap" ) b.system.minSize = "grg";
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/chest.svg" }, x: 700, y: 300, width: 100, height: 100 }]);
      const at = { empty: { x: 500, y: 300 } }, regions = {};
      let i = 0;
      for ( const [key, behaviors] of Object.entries(make) ) {
        const x = 700 + (200 * i++);
        at[key] = { x, y: 300 };
        const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "SECRET-" + key, hidden: key.endsWith("Out"), flags: (key === "chest") ? { "darsh-loot": { tile: tile.id } } : {}, shapes: [{ type: "rectangle", x, y: 300, width: 100, height: 100 }],
          behaviors: behaviors.map(b => ({ ...b, type: "darsh-loot." + b.type, name: "SECRET-" + key })) }]);
        regions[key] = region.id;
      }
      const chest = scene.regions.get(regions.chest).behaviors.contents[0];
      for ( let n = 0; n < 20 && !chest.system.actor; n++ ) await new Promise(r => setTimeout(r, 250));
      await fromUuidSync(chest.system.actor ?? "", { strict: false })?.createEmbeddedDocuments("Item", [{ name: "DAS test lantern", type: "loot" }]);
      await new Promise(r => setTimeout(r, 1500));
      return { paused, advanced, previous, scene: scene.id, actor: actor.id, other: other.id, token: token.id, guard: guard.id, at, regions };`, {}, ""));
    if ( s.missing ) { ctx.log("no user « claude player », or a Core with no portraits: not applicable"); return; }
    if ( !ctx.expect(s.scene && Object.keys(s.regions ?? {}).length === 11, `the test scene is ready (${tell(s)})`) ) return;
    ctx.restore(() => gm(`
      closeMenu();
      const stores = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      await game.settings.set("darsh-loot", "advancedTraps", args.advanced);
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await scene.delete();
      await Actor.deleteDocuments([...stores, args.actor, args.other].filter(id => game.actors.has(id)));
      if ( args.paused ) await game.togglePause(true, { broadcast: true });
      return true;`));
    const SET = `const before = {};
      // The Core's dynamic stack, on by default, takes the portraits' place where a creature is among the elements: off here.
      for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) { if ( !game.settings.settings.has("dnd5e-combat." + key) ) continue; before[key] = game.settings.get("dnd5e-combat", key); await game.settings.set("dnd5e-combat", key, value); }`;
    const BACK = `document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); for ( const [key, value] of Object.entries(args.before) ) await game.settings.set("dnd5e-combat", key, value); return true;`;
    const gmBefore = await gm(`${SET} return before;`);
    ctx.restore(() => gm(BACK, { before: gmBefore }));
    const there = await player(`
      await scene.view();
      for ( const end = Date.now() + 20000; ((canvas.scene?.id !== scene.id) || !canvas.ready) && (Date.now() < end); ) await wait(200);
      await wait(1000); ${SET}
      return { gm: game.user.isGM, on: canvas.scene?.id === scene.id, before };`);
    if ( !ctx.expect(there?.on && !there.gm, `the player's client shows the scene (${tell(there)})`) ) return;
    ctx.restore(() => player(BACK, { before: there.before }));
    // Placed by the GM; the player's client has it there too before anything is read (on a loaded machine a fixed delay was too short).
    const put = async (id, key) => {
      await gm(`await scene.tokens.get(args.id).update({ ...args.at[args.key] }, { animate: false, teleport: true }); await wait(900); return true;`, { id, key });
      const placed = await player(`const there = () => { const t = scene.tokens.get(args.id), at = args.at[args.key]; return (t?.x === at.x) && (t.y === at.y) && (t.object?.x === at.x) && (t.object.y === at.y); };
        for ( let i = 0; (i < 100) && !there(); i++ ) await wait(100); await wait(200); return there();`, { id, key });
      if ( !placed ) ctx.expect(false, `the player's client has the token on ${key} before anything is read there`);
      return placed;
    };
    const look = (key, extra="") => player(`const p = { x: args.at[args.key].x + 50, y: args.at[args.key].y + 50 }; const seen = declared(p, args.token); let menu = await press(p, args.token); const first = menu; ${extra}
      const r = { seen, menu, first }; closeMenu(); return r;`, { key });
    const words = await player(`return { search: loc("Window.SearchContainer"), disarm: loc("TrappedTrap.Disarm"), trap: loc("PointTargets.Trap"), use: loc("Mechanism.Use", { name: "Old lever" }), useTrap: loc("Mechanism.Use", { name: loc("Mechanism.ThisLever") }), thisLever: loc("Mechanism.ThisLever") };`);

    // 1. The player's own token.
    await put(s.token, "empty");
    const alone = await look("empty");
    ctx.expect(!alone.seen.length && !alone.menu.portraits.length, `own token on an empty square: no portrait (${tell([alone.seen, alone.menu.labels])})`);
    await put(s.token, "chest");
    const chest = await look("chest", `const portrait = menu.portraits.find(b => b.name === "SECRET-chest"); if ( portrait ) menu = await pick("SECRET-chest"); menu.portrait = !!portrait;
      menu.ran = await choose(loc("Window.SearchContainer")); menu.windows = windows().length; for ( const a of windows() ) await a.close({ animate: false });`);
    ctx.expect(chest.seen.length === 1 && chest.seen[0].bounds?.width === 100 && chest.seen[0].img === "icons/svg/chest.svg", `own token on the shown chest: it is declared, with its frame and its tile's image (${tell(chest.seen)})`);
    ctx.expect(chest.menu.ran && chest.menu.windows === 1, `« ${words.search} » from there opens the chest (${tell([chest.first.portraits, chest.menu.labels, chest.menu.windows])})`);
    await put(s.token, "trapFound");
    const trap = await look("trapFound", `if ( menu.portraits.length ) menu = await pick(loc("PointTargets.Trap"));`);
    ctx.expect(trap.seen.length === 1 && trap.seen[0].name === words.trap && trap.menu.labels.includes(words.disarm), `the spotted trap: « ${words.trap} », « ${words.disarm} » (${tell([trap.seen, trap.menu.labels])})`);
    ctx.expect(!(trap.menu.html + trap.first.html + tell(trap.seen)).includes("SECRET"), "the spotted trap does not tell its own name");
    await put(s.token, "lever");
    const lever = await look("lever", `if ( menu.portraits.length ) menu = await pick("Old lever");`);
    ctx.expect(lever.seen.length === 1 && lever.menu.labels.includes(words.use), `the lever: « ${words.use} » (${tell([lever.seen, lever.menu.labels])})`);
    for ( const key of LEVER_TRAPS ) {
      await put(s.token, key);
      const r = await look(key, `if ( menu.portraits.length ) menu = await pick(loc("PointTargets.Trap"));`);
      ctx.expect(r.seen.length === 1 && r.seen[0].name === words.trap && r.menu.labels.includes(words.useTrap) && r.menu.labels.includes(words.disarm),
        `${key}: one portrait, « ${words.trap} », with « ${words.useTrap} » and « ${words.disarm} » (${tell([r.seen, r.menu.labels])})`);
      ctx.expect(!(r.menu.html + r.first.html + tell(r.seen)).includes("SECRET"), `${key}: no trap's own name, spotted or not`);
    }
    // A lever holding only a trap not spotted: a lever's portrait with « Use », and nothing tells a trap is there — neither its own
    // name, nor « Trap », nor « Disarm ».
    await put(s.token, LEVER_UNSPOTTED);
    const snare = await look(LEVER_UNSPOTTED, `if ( menu.portraits.length ) menu = await pick(loc("Mechanism.ThisLever"));`);
    ctx.expect(snare.seen.length === 1 && snare.seen[0].name === words.thisLever && snare.menu.labels.includes(words.useTrap) && !snare.menu.labels.includes(words.disarm),
      `own token on ${LEVER_UNSPOTTED}: one portrait, a lever's (« ${words.thisLever} »), with « ${words.useTrap} » and no « ${words.disarm} » (${tell([snare.seen, snare.menu.labels])})`);
    ctx.expect(!(snare.menu.html + snare.first.html + tell(snare.seen)).includes("SECRET") && snare.seen.every(t => t.name !== words.trap) && snare.menu.portraits.every(p => p.name !== words.trap),
      `own token on ${LEVER_UNSPOTTED}: neither the trap's own name nor « ${words.trap} » (${tell(snare.menu.portraits)})`);
    for ( const key of SECRET ) {
      await put(s.token, key);
      const r = await look(key);
      ctx.expect(!r.seen.length && r.menu.html === alone.menu.html, `own token on ${key}: nothing declared, the menu of an empty square to the letter (${tell([r.seen, r.menu.portraits, r.menu.labels])})`);
      ctx.expect(!r.menu.html.includes("SECRET"), `own token on ${key}: its name is nowhere in the menu`);
    }

    // 2. Another creature stands there.
    await put(s.token, "empty");
    await gm(`await scene.tokens.get(args.token).update({ x: 500, y: 700 }, { animate: false, teleport: true }); return true;`);
    await put(s.guard, "empty");
    const guard = await look("empty");
    await put(s.guard, "chest");
    const over = await look("chest");
    ctx.expect(over.menu.portraits.map(p => p.kind).join() === "token,declared", `a creature on the shown chest: its portrait and the chest's (${tell(over.menu.portraits)})`);
    await put(s.guard, LEVER_UNSPOTTED);
    const guarded = await look(LEVER_UNSPOTTED);
    ctx.expect(guarded.menu.portraits.map(p => p.kind).join() === "token,declared" && guarded.seen[0]?.name === words.thisLever && !guarded.menu.html.includes("SECRET"),
      `a creature on ${LEVER_UNSPOTTED}: its portrait and a lever's, no trap's name (${tell([guarded.seen, guarded.menu.portraits])})`);
    for ( const key of SECRET ) {
      await put(s.guard, key);
      const r = await look(key);
      ctx.expect(!r.seen.length && r.menu.html === guard.menu.html, `a creature on ${key}: the menu of an empty square to the letter (${tell([r.seen, r.menu.portraits, r.menu.labels])})`);
    }

    // 3. The GM.
    const all = await gm(`const out = {}; for ( const key of Object.keys(args.regions) ) out[key] = declared({ x: args.at[key].x + 50, y: args.at[key].y + 50 }, null); return out;`);
    for ( const key of [...SHOWN, ...SECRET, LEVER_UNSPOTTED] ) ctx.expect(all?.[key]?.length === ((key === "leverTwo") ? 2 : 1) && all[key].every(t => t.labels.length > 0), `GM, ${key}: each thing declared once, with entries (${tell(all?.[key]?.map(t => [t.name, t.labels.length]))})`);
    ctx.expect(all?.trapToFind?.[0]?.name === "SECRET-trapToFind", `the GM reads the trap's own name (${all?.trapToFind?.[0]?.name})`);
    const both = await gm(`
      const chest = scene.regions.get(args.regions.chest).behaviors.contents[0];
      await game.modules.get("darsh-loot").api.createTrap({ carrier: chest }); await wait(1200);
      return { seen: declared({ x: args.at.chest.x + 50, y: args.at.chest.y + 50 }, null), fire: loc("TrapMenu.Fire"), sheet: loc("ContainerMenu.Configure") };`);
    ctx.expect(both?.seen.length === 1 && both.seen[0].labels.includes(both.fire) && both.seen[0].labels.includes(both.sheet), `the trapped chest: one portrait, both sets of entries (${tell(both)})`);
    await put(s.guard, "chestOut");
    const menu = await gm(`return press({ x: args.at.chestOut.x + 50, y: args.at.chestOut.y + 50 }, null);`);
    ctx.expect(menu?.portraits.some(p => p.kind === "declared" && p.name === "SECRET-chestOut"), `the GM sees the portrait of the chest out of play (${tell(menu?.portraits)})`);

    // 4. A trapped lever pulled, a trap disarmed, by the player: what they read, and the chat of the whole table.
    await put(s.guard, "empty");
    const play = (key, label, button) => player(`
      const p = { x: args.at[args.key].x + 50, y: args.at[args.key].y + 50 }, known = new Set(game.messages.keys()), windowsRead = [], answered = new WeakSet();
      const watch = setInterval(() => { for ( const d of document.querySelectorAll("dialog.application, .application.dialog") ) {
        const b = d.querySelector('button[data-action="' + args.button + '"]'); if ( b && !answered.has(d) ) { answered.add(d); windowsRead.push(d.outerHTML.replace(/\\s+/g, " ")); b.click(); } } }, 100);   // each window once: asked twice counts twice
      const bars = new Set(), look = setInterval(() => { for ( const [found] of document.body.outerHTML.matchAll(/.{0,80}SECRET.{0,40}/g) ) bars.add(found); }, 100);   // attributes too (title, aria-label)
      const menu = await press(p, args.token); if ( menu.portraits.length ) await pick(loc("PointTargets.Trap"));
      const ran = await choose(args.label);
      const seconds = Number(game.settings.get("darsh-loot", "disarmDuration")) || 0;
      await wait(5000 + (1000 * seconds)); clearInterval(watch); clearInterval(look);
      const fresh = game.messages.contents.filter(m => !known.has(m.id));
      // The data this client received, whispers to the GMs included: content, flags, speaker, flavor.
      const received = fresh.map(m => JSON.stringify(m.toObject()));
      return { ran, windowsRead, bars: [...bars], received, said: fresh.filter(m => m.visible).map(m => m.content), uses: loc("Mechanism.UseCard", { name: "DAS portrait hero", thing: loc("Mechanism.ThisLever") }), tries: loc("TrapZone.DisarmStart", { name: "DAS portrait hero", trap: loc("TrapZone.ThisTrap") }) };`, { key, label, button });
    await put(s.token, "leverFound");
    const pulled = await play("leverFound", words.useTrap, "open");
    const spent = await gm(`return scene.regions.get(args.regions.leverFound).behaviors.contents[0].system.armed === false;`);
    ctx.expect(pulled?.ran && spent && pulled.windowsRead.length === 1 && pulled.said.some(m => m.includes(pulled.uses)), `the spotted trapped lever pulled: asked first, it goes off, the table reads « ${pulled?.uses} » (${tell(pulled)})`);
    await put(s.token, "trapFound");
    const tried = await play("trapFound", words.disarm, "yes");
    ctx.expect(tried?.ran && tried.windowsRead.length === 1 && tried.said.some(m => m.includes(tried.tries)) && tried.said.length >= 2, `the spotted trap disarmed: « ${tried?.tries} », then what came of it (${tell(tried)})`);
    for ( const [what, r] of [["lever", pulled], ["trap", tried]] ) {
      ctx.expect(!!r && !tell([r.windowsRead, r.bars, r.received]).includes("SECRET") && (r.received.length >= r.said.length) && (r.said.length > 0), `${what}: the trap's own name is nowhere: windows, page, every message received, whispers and flags included (${tell([r?.bars, r?.received?.filter(m => m.includes("SECRET"))])})`);
    }

    // 5. The real case, token vision on: a wall between the character and the chest, then the character on it.
    await put(s.token, "empty");
    await gm(`await scene.createEmbeddedDocuments("Wall", [{ c: [650, 0, 650, 1500] }]);
      await scene.tokens.get(args.token).update({ sight: { enabled: true, range: 60 } }); await scene.update({ tokenVision: true }); await wait(1500); return true;`);
    const far = await player(`scene.tokens.get(args.token).object.control({ releaseOthers: true }); await wait(800);
      return { vision: canvas.visibility.tokenVision, chest: declared({ x: args.at.chest.x + 50, y: args.at.chest.y + 50 }, args.token) };`);
    ctx.expect(far?.vision && !far.chest.length, `token vision on, a wall between: the chest is not declared (${tell(far)})`);
    await put(s.token, "chest");
    const near = await player(`scene.tokens.get(args.token).object.control({ releaseOthers: true }); await wait(800);
      return declared({ x: args.at.chest.x + 50, y: args.at.chest.y + 50 }, args.token);`);
    ctx.expect(near?.length === 1 && near[0].name === "SECRET-chest", `token vision on, standing on it: declared (${tell(near)})`);
  }
};
