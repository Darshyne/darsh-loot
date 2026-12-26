/**
 * The pointer matrix: what runs in the Foundry pages (the GM's and the player's). Each text is the body of an async function whose
 * `args` holds the scenario's state; the texts are put one after the other, `HEAD` first.
 * Everything is found by id or by name, never by rank in what a creation returns.
 */

/** Both clients, before anything else. */
export const HEAD = String.raw`
const A = args;
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (test, ms=8000) => { for ( const end = Date.now() + ms; Date.now() < end; await wait(100) ) { const r = await test(); if ( r ) return r; } return null; };
`;

/** GM: the world's settings, the journal a zone opens, the hero. Returns what to put back. */
export const START = String.raw`
const user = game.users.find(u => u.name === "claude player");
if ( !user || !game.modules.get("dnd5e-combat")?.active || !game.settings.settings.has("dnd5e-combat.menuPortraits") ) return { missing: true };
const TEST = { "darsh-loot": { test: true, mx: A.run } };
const LOOT = ["combatLoot", "corpseLoot", "reach", "autoTreasure", "whoLoots", "freeModeDefault", "advancedTraps"];
const before = { paused: game.paused, viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null, character: user.character?.id ?? null,
  settings: Object.fromEntries(LOOT.map(k => [k, game.settings.get("darsh-loot", k)])) };
if ( before.paused ) await game.togglePause(false, { broadcast: true });
const S = (k, v) => game.settings.set("darsh-loot", k, v);
await S("combatLoot", "action"); await S("corpseLoot", true); await S("reach", 10); await S("autoTreasure", false); await S("whoLoots", "all");
await S("freeModeDefault", "never"); await S("advancedTraps", false);
const weapon = (name, kind, range) => ({ name, type: "weapon", img: "icons/svg/sword.svg", system: { quantity: 1, equipped: true, proficient: 1, type: { value: kind }, range,
  damage: { base: { number: 1, denomination: 4, types: ["piercing"] } },
  activities: { dasAttack0000000: { _id: "dasAttack0000000", type: "attack", attack: { bonus: "20", type: { value: kind === "simpleR" ? "ranged" : "melee", classification: "weapon" } } } } } });
const abilities = Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(k => [k, { value: 16 }]));
const hero = await Actor.create({ name: "mx·hero", type: "character", img: "icons/svg/cowled.svg", flags: TEST, ownership: { default: 0, [user.id]: 3 },
  system: { abilities, attributes: { hp: { value: 40, max: 40 } } },
  items: [weapon(A.sword, "simpleM", { reach: 5, units: "ft" }), weapon(A.bow, "simpleR", { value: 200, long: 600, units: "ft" })],
  prototypeToken: { name: "mx·hero", actorLink: true, disposition: 1, displayName: 50, sight: { enabled: false }, texture: { src: "icons/svg/cowled.svg" } } });
// The hero is the player's character: with nothing selected, Loot acts for it.
await user.update({ character: hero.id });
const journal = await JournalEntry.create({ name: "DAS matrix note", flags: TEST, ownership: { default: 2 }, pages: [{ name: "Note", type: "text", text: { content: "<p>DAS matrix note.</p>" } }] });
return { before, heroActor: hero.id, journal: journal.uuid, user: user.id };
`;

/**
 * GM: one scene of the matrix for `A.grid` (« square », « hex », « gridless »), its stations (`A.stations`) labelled.
 * Returns `{ scene, hero, actors, stations: { key: { p: { name: point }, stand, on, hand } } }`.
 */
export const BUILD = String.raw`
const TEST = { "darsh-loot": { test: true, mx: A.run } };
const types = { square: CONST.GRID_TYPES.SQUARE, hex: CONST.GRID_TYPES.HEXODDR, gridless: CONST.GRID_TYPES.GRIDLESS };
const sc = await Scene.create({ name: "DAS · matrice du pointeur — " + A.title, width: 3000, height: 2300, padding: 0, backgroundColor: "#3b3f45",
  grid: { type: types[A.grid], size: 100, distance: 5, units: "ft" }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
  ownership: { default: 2 }, flags: TEST });
const grid = sc.grid, hex = grid.isHexagonal, W = hex ? grid.sizeX : 100, H = hex ? grid.sizeY : 100;
const off = c => ({ i: c.row, j: c.col });
const mid = c => hex ? grid.getCenterPoint(off(c)) : { x: (c.col * 100) + 50, y: (c.row * 100) + 50 };
const tl = c => { const m = mid(c); return { x: Math.round(m.x - (W / 2)), y: Math.round(m.y - (H / 2)) }; };
const left = c => ({ col: c.col - 1, row: c.row });
/** The hex of the row above that also touches the hero's standing hex. */
const up = c => { const o = grid.getAdjacentOffsets(off(c)).filter(o => o.i === c.row - 1).sort((a, b) => a.j - b.j)[0]; return { col: o.j, row: o.i }; };
const inCell = (p, c) => { const o = grid.getOffset(p); return (o.i === c.row) && (o.j === c.col); };
/**
 * A point of the hex c inside the rectangle of the token of the hex n, as deep in it as can be — and 3 pixels clear of the edge the two
 * hexes share: the deepest point lies on that very edge, where the grid and a token's outline may differ by a pixel, and the hover is
 * read one pixel beside the click.
 */
const CLEAR = [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]];
const corner = (c, n) => { const b = tl(n), m = mid(c); let best = null;
  for ( let y = m.y - 70; y <= m.y; y += 2 ) for ( let x = m.x - 60; x <= m.x + 60; x += 2 ) {
    if ( !CLEAR.every(([dx, dy]) => inCell({ x: x + dx, y: y + dy }, c)) || (x < b.x) || (x >= b.x + W) || (y < b.y) || (y >= b.y + H) ) continue;
    const depth = Math.min((b.y + H) - y, x - b.x, (b.x + W) - x);
    if ( !best || (depth > best.depth) ) best = { x, y, depth }; }
  return best && { x: best.x, y: best.y }; };
/** A point of the hex c, 8 pixels from the edge it shares with the hex n. */
const edge = (c, n) => { const a = mid(c), b = mid(n), t = 0.5 + (8 / Math.hypot(b.x - a.x, b.y - a.y)); return { x: Math.round(b.x + ((a.x - b.x) * t)), y: Math.round(b.y + ((a.y - b.y) * t)) }; };

const D = CONST.TOKEN_DISPOSITIONS, IMG = { foe: "icons/svg/sword.svg", corpse: "icons/svg/skull.svg", husk: "icons/svg/bones.svg", ally: "icons/svg/shield.svg", merchant: "icons/svg/coins.svg" };
const actors = [], dead = [];
const creature = async (name, part, c) => {
  const merchant = part.kind === "merchant";
  const actor = await Actor.create({ name, type: "npc", img: IMG[part.kind], ownership: { default: 0 },
    flags: { "darsh-loot": { ...TEST["darsh-loot"], ...(merchant ? { merchant: { enabled: true, infiniteCoins: true } } : {}) } },
    system: { attributes: { hp: { value: 9, max: 9 } }, details: { cr: 0.25, type: { value: "humanoid" } } },
    items: ["husk", "ally"].includes(part.kind) ? [] : [{ name: "DAS matrix blade", type: "weapon", system: { quantity: 1, properties: ["gear"] } }] });
  actors.push(actor.id);
  const data = (await actor.getTokenDocument(tl(c))).toObject(); delete data.level; delete data._id;
  const disposition = part.secret ? D.SECRET : (part.kind === "ally") ? D.FRIENDLY : merchant ? D.NEUTRAL : D.HOSTILE;
  await sc.createEmbeddedDocuments("Token", [{ ...data, name, actorLink: false, disposition, displayName: 50, sort: part.sort ?? 0, elevation: part.elevation ?? 0,
    hidden: !!part.hidden, texture: { src: IMG[part.kind] }, flags: { "darsh-loot": { ...TEST["darsh-loot"], mxName: name } } }]);
  const doc = sc.tokens.find(t => t.getFlag("darsh-loot", "mxName") === name);
  if ( ["corpse", "husk"].includes(part.kind) ) dead.push(doc.id);
  return doc.id;
};
const found = { enabled: true, found: true }, toFind = { enabled: true, found: false, dc: 30, passive: 0 };
const shape = c => hex ? { type: "polygon", points: grid.getVertices(off(c)).flatMap(p => [p.x, p.y]) } : { type: "rectangle", x: tl(c).x, y: tl(c).y, width: 100, height: 100 };
const named = name => sc.regions.find(r => r.name === name);
const store = async behavior => { await until(() => behavior.system.actor, 6000);
  await fromUuidSync(behavior.system.actor ?? "", { strict: false })?.createEmbeddedDocuments("Item", [{ name: "DAS matrix lantern", type: "loot" }]); return !!behavior.system.actor; };
const drops = await import("/modules/darsh-loot/scripts/adapter/drop.mjs");
const place = async (name, part, c) => {
  const secret = "SECRET-" + name;
  if ( part.kind === "pile" ) {
    const m = mid(c), made = await drops.createPile(sc, { x: m.x - 20, y: m.y - 20 }, { img: drops.MIXED_PILE_IMG, name, shown: true });
    await store(made.behavior);
    return { p: { x: m.x - 20, y: m.y - 20 } };
  }
  const behaviors = {
    chest: () => [{ type: "darsh-loot.container", name, system: { label: name, ...(part.state === "toFind" ? { hidden: toFind } : {}) } }],
    zone: () => [{ type: "darsh-loot.document", name, system: { label: name, document: A.journal, reach: true } }],
    lever: () => [{ type: "darsh-loot.mechanism", name, system: { label: name } }],
    // A creature of this size never sets them off: only what the pointer says of an armed trap matters here.
    leverTrap: () => [{ type: "darsh-loot.trap", name: secret, system: { armed: true, label: secret, activation: "click", rearm: "gm", minSize: "grg", hidden: (part.state === "found") ? found : toFind } }],
    trap: () => [{ type: "darsh-loot.trap", name: secret, system: { armed: true, label: secret, minSize: "grg", hidden: (part.state === "toFind") ? toFind : found } }]
  }[part.kind]();
  const own = ["trap", "leverTrap"].includes(part.kind) ? secret : name;
  await sc.createEmbeddedDocuments("Region", [{ name: own, shapes: [shape(c)], flags: TEST, behaviors }]);
  const region = named(own), behavior = region.behaviors.contents[0];
  if ( part.kind === "chest" ) {
    await store(behavior);
    if ( part.trap === "masked" ) await behavior.update({ "system.trap": { enabled: true, armed: true, trigger: "open", minSize: "grg", hidden: found, masked: true } });
  }
  if ( part.state === "out" ) await region.update({ hidden: true });
  return {};
};

const stations = {}, labels = [];
let slot = 0;
for ( const st of A.stations.filter(st => !st.same) ) {
  const c = { col: 3 + (4 * (slot % 7)), row: 2 + (3 * Math.floor(slot / 7)) }; slot++;
  const m = mid(c), out = stations[st.key] = { p: { centre: { x: Math.round(m.x), y: Math.round(m.y) } }, stand: tl(st.on ? c : left(c)), home: tl(c), on: !!st.on, hand: st.hand !== false, ids: {} };
  for ( const part of st.parts ) {
    const name = "mx·" + st.key + "·" + part.role, at = part.up ? up(c) : c;
    if ( part.what === "token" ) out.ids[part.role] = await creature(name, part, at);
    else if ( part.what === "region" ) Object.assign(out.p.centre, (await place(name, part, at)).p ?? {});
    else {
      // On the far edge of its square: the hero, who stands on the near side, is not under the pointer on a scene with no grid.
      const x = Math.round(m.x + (W / 2)), trap = part.trap ? { trap: { enabled: true, hidden: found, ...(part.trap === "masked" ? { masked: true } : {}) } } : {};
      await sc.createEmbeddedDocuments("Wall", [{ c: [x, Math.round(m.y - 40), x, Math.round(m.y + 40)], door: 1, ds: 0, flags: { "darsh-loot": { ...TEST["darsh-loot"], mxName: name, ...trap } } }]);
      out.ids.door = sc.walls.find(w => w.getFlag("darsh-loot", "mxName") === name).id;
      out.p.centre = { x, y: Math.round(m.y) };
    }
  }
  if ( st.points ) { const n = up(c), all = { centre: out.p.centre, edge: edge(c, n), corner: corner(c, n) }; out.p = Object.fromEntries(st.points.map(k => [k, all[k]])); }
  labels.push({ author: game.user.id, x: Math.round(m.x - 190), y: Math.round(m.y + (H / 2) + 8), shape: { type: "r", width: 380, height: 44 }, text: st.label, fontSize: 20,
    textColor: "#ffffff", strokeWidth: 0, strokeAlpha: 0, fillType: 0, flags: TEST });
}
for ( const st of A.stations.filter(st => st.same) ) { const base = stations[st.same], c = base.home;
  stations[st.key] = { ...base, stand: st.on ? c : base.stand, on: !!st.on, hand: st.hand !== false }; }
await sc.createEmbeddedDocuments("Drawing", labels);
const heroActor = game.actors.get(A.heroActor), at = stations.z.stand;
const heroData = (await heroActor.getTokenDocument(at)).toObject(); delete heroData._id; delete heroData.level;
await sc.createEmbeddedDocuments("Token", [{ ...heroData, actorLink: true, sort: 5, flags: { "darsh-loot": { ...TEST["darsh-loot"], mxName: "mx·hero" } } }]);
const hero = sc.tokens.find(t => t.getFlag("darsh-loot", "mxName") === "mx·hero");
// The dead: 0 hit points, then the « dead » status where the engine has not put it (it does on the scene the GM views).
for ( const id of dead ) await sc.tokens.get(id).actor.update({ "system.attributes.hp.value": 0 });
await wait(1500);
for ( const id of dead ) { const a = sc.tokens.get(id).actor; if ( !a.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: true, overlay: true }); }
await wait(500);
const notDead = dead.filter(id => !sc.tokens.get(id).actor.statuses.has("dead")).length;
return { scene: sc.id, hero: hero.id, actors, stations, notDead, tokens: sc.tokens.size, regions: sc.regions.size, walls: sc.walls.size, size: [W, H] };
`;

/** Both clients: the gestures. Needs `A.scene`, `A.hero`, `A.bow`, `A.keep`. */
export const PAGE = String.raw`
const sc = game.scenes.get(A.scene);
const view = canvas.app.view, api = game.modules.get("dnd5e-combat")?.api;
const loc = (k, d) => d ? game.i18n.format("DLO." + k, d) : game.i18n.localize("DLO." + k);
const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? ""); return d.textContent.replace(/\s+/g, " ").trim(); };
const GENERIC = [[loc("PointTargets.Trap"), "trap"], [loc("Mechanism.ThisLever"), "lever"], [game.i18n.localize("DND5ECOMBAT.Menu.Porte"), "door"]];
const kind = name => /mx·(?:[^·]+·)?([A-Za-z0-9]+)/.exec(String(name ?? ""))?.[1] ?? null;
/** The role a name shown to this user stands for. A name of ours a player must never read is told as a leak. */
const role = name => { const text = String(name ?? ""); if ( !text ) return null; if ( text.includes("SECRET") ) return "LEAK(" + text + ")";
  return kind(text) ?? GENERIC.find(g => g[0] === text)?.[1] ?? ("«" + text + "»"); };
const hero = () => sc.tokens.get(A.hero);
const G = (globalThis.dasMx ??= { uses: [], said: [], changed: [], on: false });
const install = () => { if ( G.on ) return; G.on = true;
  G.use = Hooks.on("dnd5e.preUseActivity", activity => { G.uses.push({ item: activity.item?.name ?? null, targets: [...game.user.targets].map(t => role(t.document.name)) }); return false; });
  G.chat = Hooks.on("createChatMessage", m => { if ( m.visible ) G.said.push("chat: " + (plain(m.content) || m.flavor || m.type).slice(0, 140)); });
  G.behavior = Hooks.on("updateRegionBehavior", b => { G.changed.push(kind(b.parent?.name) ?? "?"); });
  G.notify = ui.notifications.notify;
  ui.notifications.notify = function(m, ...rest) { G.said.push("notice: " + plain(m?.message ?? m).slice(0, 140)); return G.notify.call(this, m, ...rest); }; };
const uninstall = () => { if ( !G.on ) return; G.on = false; Hooks.off("dnd5e.preUseActivity", G.use); Hooks.off("createChatMessage", G.chat); Hooks.off("updateRegionBehavior", G.behavior);
  delete ui.notifications.notify; if ( ui.notifications.notify !== G.notify ) ui.notifications.notify = G.notify; };
const ev = (type, p, o={}) => { const c = canvas.clientCoordinatesFromCanvas(p);
  view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o })); };
const pan = async p => { await canvas.animatePan({ x: p.x, y: p.y, scale: 1, duration: 0 }); await wait(250); };
const away = async p => { ev("pointermove", { x: p.x + 420, y: p.y + 330 }); await wait(200); };
const hoverAt = async p => { await away(p); ev("pointermove", p); await wait(200); ev("pointermove", { x: p.x + 1, y: p.y }); await wait(500); };
const press = async (p, button=0) => { ev("pointerdown", p, { button, buttons: button === 2 ? 2 : 1 }); await wait(70); ev("pointerup", p, { button }); };
const fresh = () => [...foundry.applications.instances.values()].filter(a => a.rendered && a.hasFrame && !A.keep.includes(a.id));
const closeMenu = () => { if ( document.querySelector(".dnd5e-combat-menu") ) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  document.querySelector(".dnd5e-combat-menu")?.remove(); };
const closeAll = async () => { closeMenu(); for ( const a of fresh() ) await a.close({ animate: false }).catch(() => null); };
const clearTargets = () => { for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); };
const hold = hand => { canvas.tokens.activate(); canvas.tokens.releaseAll(); if ( hand ) hero().object.control({ releaseOthers: true }); };
const held = () => canvas.tokens.controlled.map(t => role(t.document.name));
const cursors = () => ({ loot: document.body.dataset.darshLootCursor ?? null, core: document.body.dataset.dnd5eCombatCursor ?? null,
  badge: [...document.querySelectorAll(".dnd5e-combat-hitchance")].some(b => !b.hidden), over: role(canvas.tokens.hover?.document.name) });

/** What the pointer shows at rest on p. */
const hoverProbe = async (p, hand) => { await closeAll(); hold(hand); await pan(p); await hoverAt(p); const c = cursors(); await away(p);
  return { value: [c.loot, c.badge ? "attack" : null].filter(Boolean).join("+") || "-", ...c }; };

const hash = text => { let h = 5381; for ( let i = 0; i < text.length; i++ ) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36) + ":" + text.length; };
const USE = loc("Mechanism.Use", { name: "§" }).split("§")[0];
const marks = labels => [labels.some(l => [loc("Window.SearchCorpse"), loc("Window.SearchContainer")].includes(l)) && "search", labels.some(l => /disarm|désamor/i.test(l)) && "disarm",
  labels.some(l => l === loc("Shop.Menu")) && "shop", labels.some(l => l.startsWith(USE)) && "use"].filter(Boolean);
/** The menu a right click opens on p: its portraits in their order, Loot's entries in it, and a print of its whole content. */
const rightProbe = async (p, hand) => { await closeAll(); await canvas.hud.token?.close?.(); hold(hand); await pan(p); await hoverAt(p);
  await press(p, 2); await wait(600);
  const menu = document.querySelector(".dnd5e-combat-menu"), copy = menu?.cloneNode(true);
  copy?.removeAttribute("style"); copy?.removeAttribute("id"); copy?.querySelectorAll("[style], [id]").forEach(n => { n.removeAttribute("style"); n.removeAttribute("id"); });
  const labels = menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.replace(/\s+/g, " ").trim()) : [];
  const out = { open: !!menu, sig: menu ? hash(copy.outerHTML) : null, portraits: [...(menu?.querySelectorAll(".dnd5e-combat-menu-portraits button") ?? [])].map(b => role(b.getAttribute("aria-label"))),
    marks: marks(labels), labels, hud: !!canvas.hud.token?.rendered, over: role(canvas.tokens.hover?.document.name) };
  closeMenu(); await canvas.hud.token?.close?.(); await away(p); return out; };

/** A plain left click on p, and what came of it. */
const leftProbe = async (p, hand) => { await closeAll(); clearTargets(); hold(hand); await pan(p);
  G.uses.length = 0; G.said.length = 0; G.changed.length = 0;
  const from = { x: hero()._source.x, y: hero()._source.y }, before = held();
  const moved = () => (hero()._source.x !== from.x) || (hero()._source.y !== from.y);
  await hoverAt(p); const cursor = cursors();
  await press(p, 0);
  await until(() => fresh().length || game.user.targets.size || G.uses.length || G.changed.length || moved(), 2200);
  await wait(700);
  for ( let last = null, still = 0, end = Date.now() + 6000; moved() && (Date.now() < end) && (still < 3); ) {
    const now = hero()._source.x + "," + hero()._source.y + "," + !!hero().object?.animationContexts?.size; still = (now === last) ? still + 1 : 0; last = now; await wait(200); }
  const windows = fresh().map(a => ({ id: String(a.id), cls: a.constructor.name, title: String(a.title ?? a.options?.window?.title ?? ""), dialog: a instanceof foundry.applications.api.DialogV2 }));
  const targets = [...game.user.targets].map(t => role(t.document.name)), now = held();
  const loot = windows.find(w => w.id.startsWith("darsh-loot-") && !w.dialog), sheet = windows.find(w => /journal/i.test(w.cls)), dialog = windows.find(w => w.dialog);
  let value = "nothing";
  if ( targets.length || G.uses.length ) value = "attack " + (targets[0] ?? G.uses[0].targets[0] ?? "?");
  else if ( loot ) value = (/shop/i.test(loot.cls) ? "shop " : "open ") + role(loot.title);
  else if ( sheet ) value = "use zone";
  else if ( G.changed.length ) value = "use " + G.changed[0];
  else if ( dialog ) value = (dialog.title === loc("TrapZone.ConfirmTitle")) ? "disarm" : ("asks «" + dialog.title + "»");
  else if ( moved() ) value = "walk";
  else if ( now.join() !== before.join() ) value = "select " + (now[0] ?? "nobody");
  const out = { value, cursor, windows, targets, uses: [...G.uses], changed: [...G.changed], moved: moved(), held: now, said: G.said.length ? G.said.join(" / ") : "-" };
  await closeAll(); clearTargets(); G.uses.length = 0; await away(p); return out; };

const named = key => { if ( !key ) return null; let doc = null; try { doc = fromUuidSync(key, { strict: false }); } catch ( err ) { doc = null; } return doc?.name ?? canvas.tokens.get(key)?.document.name ?? key; };
const pileNow = async () => { const m = await import("/modules/dnd5e-combat/scripts/ui/aim-stack.mjs"), now = m.aimPileNow(); return { pile: now.pile.map(k => role(named(k))), chosen: role(named(now.chosen)), line: now.line ?? null }; };
/** The bow's aim opened by the hero, the pointer brought on p. */
const openAim = async p => { await closeAll(); clearTargets(); hold(true); await pan(p); G.uses.length = 0;
  const activity = hero().actor.items.find(i => i.name === A.bow)?.system.activities.contents[0];
  activity?.use({ consume: false }, { configure: false }, {}).catch(() => null);
  if ( !(await until(() => api.ui.targeting(), 5000)) ) return false;
  await wait(200); await hoverAt(p); return true; };
const closeAim = async p => { if ( api.ui.targeting() ) { await press(p, 2); await wait(400); }
  await closeAll(); clearTargets(); G.uses.length = 0; await away(p); };
/** An aim, then a click with no key pressed: the creature it takes. */
const aimClickProbe = async p => { if ( !(await openAim(p)) ) return { value: "no aim" };
  const pile = await pileNow(), over = role(canvas.tokens.hover?.document.name);
  await press(p, 0);
  await until(() => G.uses.length || fresh().some(a => a instanceof foundry.applications.api.DialogV2), 3000); await wait(300);
  const use = G.uses[0] ?? null, asked = fresh().filter(a => a instanceof foundry.applications.api.DialogV2).map(a => String(a.title ?? a.options?.window?.title ?? ""));
  const taken = use?.targets[0] ?? [...game.user.targets].map(t => role(t.document.name))[0] ?? null;
  const out = { value: taken ?? (asked.length ? "asks «" + asked[0] + "»" : "none"), use, asked, pile, over, still: !!api.ui.targeting() };
  await closeAim(p); return out; };
/** An aim, then Tab: the pile, and the token the key chose when the key was the aim's. */
const aimTabProbe = async p => { if ( !(await openAim(p)) ) return { value: "no aim" };
  const before = await pileNow();
  let reached = false; const spy = () => { reached = true; };
  window.addEventListener("keydown", spy);
  const init = { key: "Tab", code: "Tab", bubbles: true, cancelable: true };
  document.body.dispatchEvent(new KeyboardEvent("keydown", init)); await wait(60); document.body.dispatchEvent(new KeyboardEvent("keyup", init));
  window.removeEventListener("keydown", spy); await wait(450);
  const after = await pileNow();
  const out = { value: (before.pile.join(">") || "-") + (reached ? "" : " ⇥" + (after.chosen ?? "?")), before, after, reached };
  await closeAim(p); return out; };
`;

/** Both clients: the scene shown, this client's settings set for the matrix. Returns what to put back. */
export const READY = String.raw`
install();
if ( canvas.scene?.id !== A.scene ) await sc.view();
await until(() => (canvas.scene?.id === A.scene) && canvas.ready, 25000); await wait(1200);
canvas.tokens.activate();
const WANT = { "darsh-loot": { clickToLoot: "reach" }, "dnd5e-combat": { clickToAttack: "always", clickToMove: "always", situationalCursor: true, menuPortraits: true, actorMenuGesture: "right",
  stackUnfold: false } };   // the Core's dynamic stack, on by default, takes the place of the portraits and of the aim's Tab this matrix reads
const was = {};
for ( const [module, keys] of Object.entries(WANT) ) for ( const [key, value] of Object.entries(keys) ) {
  if ( !game.settings.settings.has(module + "." + key) ) continue;
  was[module + "." + key] = game.settings.get(module, key); await game.settings.set(module, key, value); }
await wait(300);
return { gm: game.user.isGM, on: canvas.scene?.id === A.scene, owner: !!hero()?.isOwner, was, lang: game.i18n.lang,
  keep: [...foundry.applications.instances.values()].filter(a => a.rendered).map(a => a.id) };
`;

/** Both clients: this client's settings put back, the listeners removed. */
export const RESTORE = String.raw`
await closeAll(); clearTargets(); uninstall();
for ( const [id, value] of Object.entries(A.was ?? {}) ) { const [module, key] = id.split("."); await game.settings.set(module, key, value); }
return true;
`;

/** Both clients: one pair of settings of the sweep. */
export const MODES = String.raw`
await game.settings.set("darsh-loot", "clickToLoot", A.loot); await game.settings.set("dnd5e-combat", "clickToAttack", A.attack); await wait(200); return true;
`;

/** GM: the hero put on its standing square. */
export const PUT = String.raw`
const t = game.scenes.get(A.scene).tokens.get(A.hero);
if ( (t._source.x !== A.at.x) || (t._source.y !== A.at.y) || t._source.elevation ) await t.move({ x: A.at.x, y: A.at.y, elevation: 0, action: "displace" }, { animate: false });
await wait(250); return { x: t._source.x, y: t._source.y };
`;

/** Player: the hero is drawn there before anything is read. */
export const THERE = String.raw`
const t = () => game.scenes.get(A.scene).tokens.get(A.hero);
const there = () => (t()?._source.x === A.at.x) && (t()._source.y === A.at.y) && (Math.abs((t().object?.x ?? -1) - A.at.x) < 1) && (Math.abs(t().object.y - A.at.y) < 1) && !t().object.animationContexts?.size;
await until(there, 10000); await wait(150); return there();
`;

/** Both clients: the gestures `A.play` on the point `A.p`. */
export const STATION = String.raw`
const out = {}, p = A.p, hand = A.hand;
if ( A.play.includes("h") ) out.hover = await hoverProbe(p, hand);
if ( A.play.includes("r") ) out.right = await rightProbe(p, A.rightHand);
if ( A.play.includes("a") ) { out.aimClick = await aimClickProbe(p); out.aimTab = await aimTabProbe(p); }
if ( A.play.includes("l") ) out.left = await leftProbe(p, hand);
return out;
`;

/** GM: everything the matrix made is deleted, the world put back. `A.keepScenes`: the scenes stay for the owner to open. */
export const CLEAN = String.raw`
const mine = d => d.getFlag("darsh-loot", "mx") === A.run;
const scenes = game.scenes.filter(mine), b = A.before ?? {};
const player = game.users.get(A.user);
if ( player && ("character" in b) && ((player.character?.id ?? null) !== b.character) ) await player.update({ character: b.character });
const stores = game.actors.filter(a => scenes.some(s => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(s.uuid + "."))).map(a => a.id);
if ( b.active && game.scenes.get(b.active) && (game.scenes.active?.id !== b.active) ) await game.scenes.get(b.active).activate();
if ( b.viewed && game.scenes.get(b.viewed) && (canvas.scene?.id !== b.viewed) ) await game.scenes.get(b.viewed).view();
if ( !A.keepScenes ) {
  for ( const s of scenes ) await s.delete();
  await Actor.deleteDocuments([...stores, ...game.actors.filter(mine).map(a => a.id)].filter(id => game.actors.has(id)));
  for ( const j of game.journal.filter(mine) ) await j.delete();
}
for ( const [k, v] of Object.entries(b.settings ?? {}) ) await game.settings.set("darsh-loot", k, v);
if ( b.paused && !game.paused ) await game.togglePause(true, { broadcast: true });
return { scenes: scenes.length, kept: !!A.keepScenes };
`;
