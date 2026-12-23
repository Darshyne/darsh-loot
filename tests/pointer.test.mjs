/**
 * Le curseur de fouille (runtime/pointer.mjs), sur le faux Foundry de tests/fake-foundry.mjs : en combat ou pendant la visée du
 * moteur, il n'y a jamais de curseur — et l'on ne cherche plus ce qui est sous la souris pour le savoir.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, settings } from "./fake-foundry.mjs";

/** What a release opens, and the spotted trap under the mouse (a test's own), without their windows and their scene of traps. */
const stub = vi.hoisted(() => ({ opened: [], trap: null }));
vi.mock("../module/scripts/runtime/open.mjs", () => ({ openSource: source => { stub.opened.push(source); }, visitSource: source => { stub.opened.push(source); } }));
vi.mock("../module/scripts/runtime/trap-ground-menu.mjs", async original => ({ ...(await original()), trapPlaceAt: () => stub.trap }));

installFakeFoundry();
const VIEW = { name: "la vue du canevas" };
const listeners = {};
const hooks = {};
/** Ce que le balayage coûte : lectures de l'emprise des tokens, conversions de coordonnées. */
const scans = { bounds: 0, coordinates: 0 };
let engine = { targeting: null };

globalThis.document = { body: { dataset: {} }, addEventListener: (type, fn) => { listeners[type] = fn; } };
globalThis.Hooks = { on: (hook, fn) => { hooks[hook] = fn; } };
globalThis.PIXI = {
  Container: class { children = []; removeChildren() { return this.children.splice(0); } addChild(c) { this.children.push(c); } },
  Graphics: class { lineStyle() {} beginFill() {} endFill() {} drawCircle() {} drawPolygon() {} destroy() {} },
  LINE_JOIN: {}
};

const { registerPointer } = await import("../module/scripts/runtime/pointer.mjs");

const cursor = () => globalThis.document.body.dataset.darshLootCursor ?? null;
/** A mouse move event, as the browser sends it. */
const moveEvent = () => listeners.pointermove({ target: VIEW, clientX: 150, clientY: 150 });
/** A mouse move, then the time for its scan: the scan under the mouse is paced (lot 0, defect 22 — core/pace.mjs). */
const move = () => { moveEvent(); vi.advanceTimersByTime(50); };

afterAll(() => vi.useRealTimers());

beforeAll(() => {
  vi.useFakeTimers();
  Object.assign(settings, { clickToLoot: "off", autoTreasure: false });
  game.user = { id: "joueur", isGM: false, character: null };
  // The Core's two answers (its §813). `clickAttacks(token)`: would its click attack apply to that token (`engine.attacks`)?
  // `clickAttackAt(point)`: the token its click strikes at that point — the test's own answer (`engine.strikes`), else the first
  // token there that `engine.attacks` names.
  const struckAt = () => (engine.strikes ? engine.strikes() : (canvas.tokens.placeables.map(p => p.document).find(d => engine.attacks?.(d)) ?? null));
  game.modules.get = id => ((id === "dnd5e-combat") ? { active: true, api: { ui: { targeting: () => engine.targeting,
    clickAttacks: doc => !!engine.attacks?.(doc), clickAttackAt: struckAt } } } : null);
  const scene = { grid: { size: 100, distance: 5, units: "ft" },
    regions: new FakeCollection(), walls: new FakeCollection(), tokens: new FakeCollection(), tiles: new FakeCollection() };
  const corpse = new FakeActor({ id: "mort", name: "Garde", type: "npc",
    items: [{ _id: "epee", name: "Épée longue", type: "weapon", system: { quantity: 1, properties: ["gear"] } }] });
  corpse.statuses.add("dead");
  const token = { id: "t1", uuid: "Scene.s.Token.t1", documentName: "Token", name: "Garde", parent: scene, actor: corpse,
    isOwner: false, getFlag: () => undefined, _source: { x: 100, y: 100, width: 1, height: 1, elevation: 0 } };
  scene.tokens.set(token.id, token);
  const placeable = { document: token, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100,
    get bounds() { scans.bounds++; return { contains: (x, y) => (x >= 100) && (x < 200) && (y >= 100) && (y < 200) }; } };
  token.object = placeable;
  const tokens = { placeables: [placeable], controlled: [] };
  globalThis.canvas = { ready: true, app: { view: VIEW }, scene, tokens, activeLayer: tokens,
    interface: { addChild() {} },
    canvasCoordinatesFromClient: ({ x, y }) => { scans.coordinates++; return { x, y }; } };
  registerPointer();
});

beforeEach(() => {
  game.combat = null;
  settings.combatLoot = "action";
  settings.clickToLoot = "off";
  canvas.tokens.controlled = [];
  engine = { targeting: null };
  move();
  scans.bounds = scans.coordinates = 0;
});

describe("curseur de fouille au survol", () => {
  it("hors combat : le cadavre sous la souris a son curseur (trop loin, sans personnage en main)", () => {
    expect(cursor()).toBe("far");
    move();
    expect(scans).toEqual({ bounds: 1, coordinates: 1 });
  });

  it("lot 0, defect 22 — thirty mouse moves in a row scan twice (the first and the last), not thirty times", () => {
    for ( let i = 0; i < 30; i++ ) moveEvent();
    vi.advanceTimersByTime(50);
    expect(cursor()).toBe("far");
    expect(scans).toEqual({ bounds: 2, coordinates: 2 });
  });

  it("in combat with « Loot during combat » off: no cursor, as before 0.25.0 — and no scan under the mouse", () => {
    settings.combatLoot = "off";
    game.combat = { started: true };
    move();
    expect(cursor()).toBe(null);
    expect(scans).toEqual({ bounds: 0, coordinates: 0 });
    game.combat = null;
    move();
    expect(cursor()).toBe("far");
  });

  it("pendant la visée du moteur : pareil", () => {
    engine.targeting = { activity: "un sort" };
    move();
    expect(cursor()).toBe(null);
    expect(scans).toEqual({ bounds: 0, coordinates: 0 });
  });

  it("with « Loot during combat » off, a hook that recomputes the cursor (HP, combat turn) does not scan in combat either", () => {
    settings.combatLoot = "off";
    hooks.updateActor(canvas.scene.tokens.get("t1").actor, {});
    expect(cursor()).toBe("far");
    expect(scans).toEqual({ bounds: 1, coordinates: 1 });
    game.combat = { started: true };
    scans.bounds = scans.coordinates = 0;
    hooks.updateCombat(game.combat, {});
    hooks.updateActor(canvas.scene.tokens.get("t1").actor, {});
    expect(cursor()).toBe(null);
    expect(scans).toEqual({ bounds: 0, coordinates: 0 });
  });
});

describe("0.25.0 — looting during a combat (world setting combatLoot, on by default)", () => {
  /** A left press on the corpse, as the browser sends it: was it kept from the Core? (Decided at the press; no release, no window.) */
  const press = () => {
    const event = { target: VIEW, button: 0, clientX: 150, clientY: 150, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
      stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() };
    listeners.pointerdown(event);
    return event.stopImmediatePropagation.mock.calls.length > 0;
  };
  const hero = () => {
    const scene = canvas.scene;
    const doc = { id: "h", uuid: "Scene.s.Token.h", documentName: "Token", name: "Héros", parent: scene, isOwner: true,
      actor: new FakeActor({ id: "heros", name: "Héros", type: "character" }), getFlag: () => undefined,
      _source: { x: 200, y: 100, width: 1, height: 1, elevation: 0 } };
    return { document: doc };
  };

  it("the corpse keeps its hover cursor in combat (default « costs the Utilize action »)", () => {
    game.combat = { started: true };
    move();
    expect(cursor()).toBe("far");
  });

  it("free mode: the same", () => {
    settings.combatLoot = "free";
    game.combat = { started: true };
    move();
    expect(cursor()).toBe("far");
  });

  it("in combat, out of reach, a left click does not open the corpse (the press stays Foundry's), even with click-to-loot on", () => {
    settings.clickToLoot = "walk";
    game.combat = { started: true };
    move();
    expect(press()).toBe(false);
  });

  it("in combat, within reach, a left click opens the corpse (kept from the Core) when click-to-loot is on", () => {
    settings.clickToLoot = "reach";
    settings.reach = 5;
    canvas.tokens.controlled = [hero()];
    game.combat = { started: true };
    move();
    expect(cursor()).toBe("loot");
    expect(press()).toBe(true);
  });

  it("combatLoot off: the click within reach is the Core's again", () => {
    settings.combatLoot = "off";
    settings.clickToLoot = "reach";
    settings.reach = 5;
    canvas.tokens.controlled = [hero()];
    game.combat = { started: true };
    move();
    expect(cursor()).toBe(null);
    expect(press()).toBe(false);
  });
});

describe("OBJ-52 — one's own token wins over click-to-loot", () => {
  const press = () => {
    const event = { target: VIEW, button: 0, clientX: 150, clientY: 150, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
      stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() };
    listeners.pointerdown(event);
    return event.stopImmediatePropagation.mock.calls.length > 0;
  };
  /** A living character's token on the corpse's own square, for the time of `run`. */
  const onCorpse = (isOwner, run) => {
    const doc = { id: "h", uuid: "Scene.s.Token.h", documentName: "Token", name: "Hero", parent: canvas.scene, isOwner,
      actor: new FakeActor({ id: "hero", name: "Hero", type: "character" }), getFlag: () => undefined, _source: { x: 100, y: 100, width: 1, height: 1, elevation: 0 } };
    canvas.tokens.placeables.push({ document: doc, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } });
    canvas.tokens.controlled = [{ document: doc }];
    try { run(); } finally { canvas.tokens.placeables.pop(); }
  };

  it.each(["reach", "walk"])("%s: standing on a corpse, the press stays Foundry's and there is no loot cursor", mode => {
    Object.assign(settings, { clickToLoot: mode, reach: 5 });
    onCorpse(true, () => {
      move();
      expect(cursor()).toBe(null);
      expect(press()).toBe(false);
      hooks.hoverToken(canvas.tokens.placeables[0], true);   // the corpse below, hovered by Foundry
      expect(cursor()).toBe(null);
    });
  });

  it("another player's token on the corpse: within reach, the click still opens the corpse", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    onCorpse(false, () => {
      // One's own character in hand on the next square (2026-12-23: out of reach, a corpse under a creature is no longer « too far »).
      const mine = { id: "m", uuid: "Scene.s.Token.m", documentName: "Token", name: "Mine", parent: canvas.scene, isOwner: true,
        actor: new FakeActor({ id: "mine", name: "Mine", type: "character" }), getFlag: () => undefined, _source: { x: 200, y: 100, width: 1, height: 1, elevation: 0 } };
      canvas.tokens.controlled = [{ document: mine }];
      move();
      expect(press()).toBe(true);
    });
  });
});

describe("the click does what the cursor shows (owner, 2026-12-23): a corpse under our cursor is never the Core's to attack", () => {
  const CLAIM = "dnd5e-combat.claimClick";
  const at = (extra={}) => ({ target: VIEW, button: 0, clientX: 150, clientY: 150, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });
  /** The Core asks before it handles a left press (attack, move): does it keep it? */
  const coreKeeps = extra => hooks[CLAIM](at(extra)) !== false;
  /** The press itself: do we take it from Foundry (to open the corpse at the release)? */
  const taken = () => {
    const event = at({ stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() });
    listeners.pointerdown(event);
    return event.stopImmediatePropagation.mock.calls.length > 0;
  };
  const token = (id, isOwner, x) => ({ id, uuid: `Scene.s.Token.${id}`, documentName: "Token", name: id, parent: canvas.scene, isOwner,
    actor: new FakeActor({ id: `actor-${id}`, name: id, type: "character" }), getFlag: () => undefined, _source: { x, y: 100, width: 1, height: 1, elevation: 0 } });
  /** The player's character in hand, on the square next to the corpse. */
  const inHand = () => { canvas.tokens.controlled = [{ document: token("h", true, 200) }]; };
  /** A living creature that is not the player's, standing on the corpse's square, for the time of `run`. */
  const standing = run => {
    canvas.tokens.placeables.push({ document: token("rider", false, 100), visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } });
    try { run(); } finally { canvas.tokens.placeables.pop(); }
  };
  /** The corpse with nothing left to take, for the time of `run`. */
  const emptied = run => {
    const items = canvas.scene.tokens.get("t1").actor.items, sword = items.get("epee");
    items.delete("epee");
    try { run(); } finally { items.set("epee", sword); }
  };

  it("click-to-loot off, within reach: the loot cursor shows, the Core does not get the press, Foundry keeps it (searching stays on the right click)", () => {
    settings.reach = 5;
    inHand();
    move();
    expect(cursor()).toBe("loot");
    expect(coreKeeps()).toBe(false);
    expect(taken()).toBe(false);
  });

  it("click-to-loot off, out of reach: « too far » shows, and the Core does not get the press either", () => {
    move();
    expect(cursor()).toBe("far");
    expect(coreKeeps()).toBe(false);
    expect(taken()).toBe(false);
  });

  it("click-to-loot off, in combat and out of reach: « too far » shows, the press is neither the Core's nor ours", () => {
    game.combat = { started: true, combatants: [{ tokenId: "t9" }] };
    move();
    expect(cursor()).toBe("far");
    expect(coreKeeps()).toBe(false);
    expect(taken()).toBe(false);
  });

  it("the keys of the Core's attack click (Alt, Ctrl: advantage, disadvantage) change nothing", () => {
    settings.reach = 5;
    inHand();
    move();
    expect(coreKeeps({ altKey: true })).toBe(false);
    expect(coreKeeps({ ctrlKey: true })).toBe(false);
  });

  it("in combat, out of reach, click-to-loot on: « too far » shows, the press is neither the Core's nor ours", () => {
    settings.clickToLoot = "walk";
    game.combat = { started: true };
    move();
    expect(cursor()).toBe("far");
    expect(coreKeeps()).toBe(false);
    expect(taken()).toBe(false);
  });

  it("within reach with click-to-loot on: ours, as before", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    move();
    expect(cursor()).toBe("loot");
    expect(coreKeeps()).toBe(false);
    expect(taken()).toBe(true);
  });

  it("opposite: a corpse with nothing to take shows no cursor, and its press stays the Core's", () => {
    settings.reach = 5;
    inHand();
    emptied(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  it("opposite: in combat with « Loot during combat » off, no cursor: the Core's", () => {
    settings.combatLoot = "off";
    game.combat = { started: true };
    move();
    expect(cursor()).toBe(null);
    expect(coreKeeps()).toBe(true);
  });

  it("opposite: while the Core aims, no cursor: the corpse is the Core's target", () => {
    engine.targeting = { activity: "a spell" };
    move();
    expect(cursor()).toBe(null);
    expect(coreKeeps()).toBe(true);
  });

  it("a creature stands on the corpse, click-to-loot off: no loot cursor, the press is the Core's (it may attack the creature)", () => {
    settings.reach = 5;
    inHand();
    standing(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(coreKeeps({ altKey: true })).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  it("a creature stands on the corpse, in combat and out of reach: the same, even with click-to-loot on", () => {
    settings.clickToLoot = "walk";
    game.combat = { started: true };
    standing(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
    });
  });

  it("a creature stands on the corpse, within reach with click-to-loot on: the loot cursor shows and the click opens the corpse", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    standing(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(coreKeeps({ altKey: true })).toBe(true);   // the Core's attack with advantage on the creature: not a plain click
      expect(taken()).toBe(true);
    });
  });

  it("a living enemy the Core's click attacks stands on the corpse, within reach with click-to-loot on: no loot cursor, the press is the Core's (Core §813)", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(doc => doc.id === "rider");
    standing(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
      expect(engine.attacks.mock.calls.some(([doc]) => doc.id === "rider")).toBe(true);   // asked with the token document
    });
  });

  it("opposite: the creature standing there is one the Core's click does not attack (an ally, click attack off): the click opens the corpse", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(() => false);
    standing(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("opposite: the corpse itself is never what the Core's click attacks — alone, it keeps our cursor and our click", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(doc => doc.id === "rider");
    move();
    expect(cursor()).toBe("loot");
    expect(taken()).toBe(true);
  });

  it.each(["reach", "walk"])("a creature stands on the corpse, out of reach and out of combat, click-to-loot « %s »: no « too far » cursor, the press is the Core's", mode => {
    settings.clickToLoot = mode;
    standing(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  /** A living merchant on the square instead of the corpse, a creature overlapping it or not, for the time of `run`. */
  const stall = (overlapped, run) => {
    const was = canvas.tokens.placeables;
    const keeper = token("keeper", false, 100);
    keeper.actor = new FakeActor({ id: "actor-keeper", name: "keeper", type: "npc", flags: { "darsh-loot": { merchant: { enabled: true } } } });
    const spot = document => ({ document, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } });
    canvas.tokens.placeables = [...(overlapped ? [spot(token("rider", false, 100))] : []), spot(keeper)];   // the merchant is drawn on top
    vi.advanceTimersByTime(400);   // not the second press of a double click on the merchant (it opens the shop)
    try { run(); } finally { canvas.tokens.placeables = was; }
  };

  it("a merchant alone, click-to-loot off: the shop cursor shows, the Core does not get the press", () => {
    settings.reach = 5;
    inHand();
    stall(false, () => {
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
    });
  });

  it("a creature overlaps the merchant, click-to-loot off: no shop cursor, the press is the Core's (it may attack the creature)", () => {
    settings.reach = 5;
    inHand();
    stall(true, () => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  it("a creature overlaps the merchant, within reach with click-to-loot on: the shop cursor shows and the click opens the shop", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    stall(true, () => {
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("a merchant the Core's click would attack (a Hostile one), alone: one click still opens its shop (pilot, 2026-12-23)", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(doc => doc.id === "keeper");
    stall(false, () => {
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("an enemy the Core's click attacks overlaps the merchant: the enemy wins, as over anything else — a double click is not the shop's either", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(doc => doc.id === "rider");
    stall(true, () => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
      expect(taken()).toBe(false);   // the second press of a double click, at once: left to the Core as well
    });
  });

  it("third review (a): an ally drawn above a living enemy on the corpse — the Core strikes nobody there, so the click is still the corpse's", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    engine.attacks = vi.fn(doc => doc.id === "rider");   // the enemy under the ally is one the click attack applies to…
    engine.strikes = () => null;                         // …but at this point the Core's click strikes nothing: the ally is on top
    standing(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("third review (b): a Hostile merchant drawn above an enemy — the Core would strike the merchant: never at its own stall, we keep that click", () => {
    settings.reach = 5;
    inHand();
    engine.attacks = vi.fn(() => true);
    stall(true, () => {
      engine.strikes = () => canvas.tokens.placeables.at(-1).document;   // the merchant, on top
      move();
      expect(cursor()).toBe(null);          // « Never », a creature overlaps the merchant: no shop cursor
      expect(coreKeeps()).toBe(false);      // and no attack on the merchant either
      expect(taken()).toBe(false);
      settings.clickToLoot = "reach";
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("third review (b): the same stack, a double click opens the shop", () => {
    Object.assign(settings, { clickToLoot: "off", reach: 5 });
    inHand();
    engine.attacks = vi.fn(() => true);
    stall(true, () => {
      engine.strikes = () => canvas.tokens.placeables.at(-1).document;
      expect(taken()).toBe(false);
      expect(taken()).toBe(true);   // the second press, at once: ours, the shop opens
    });
  });

  it("third review (c): a corpse drawn above a Hostile merchant, click-to-loot off — the Core would strike the merchant under it: we keep that click", () => {
    settings.reach = 5;
    inHand();
    const keeper = token("keeper", false, 100);
    keeper.actor = new FakeActor({ id: "actor-keeper", name: "keeper", type: "npc", flags: { "darsh-loot": { merchant: { enabled: true } } } });
    engine.attacks = vi.fn(doc => doc.id === "keeper");
    engine.strikes = () => keeper;
    canvas.tokens.placeables.unshift({ document: keeper, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } });   // under the corpse
    try {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
      // Opposite: in a combat a shop is closed — a Hostile merchant is fought as anyone else.
      game.combat = { started: true, combatants: [{ tokenId: "h" }] };
      settings.combatLoot = "off";
      expect(coreKeeps()).toBe(true);
    } finally { canvas.tokens.placeables.shift(); }
  });

  it("fourth review: in a combat a Hostile merchant is an enemy like any other — standing on a lootable corpse within reach, it is attacked, the corpse is not searched", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5, combatLoot: "free" });
    inHand();
    const keeper = token("keeper", false, 100);
    keeper.actor = new FakeActor({ id: "actor-keeper", name: "keeper", type: "npc", flags: { "darsh-loot": { merchant: { enabled: true } } } });
    engine.attacks = vi.fn(doc => doc.id === "keeper");
    engine.strikes = () => keeper;
    canvas.tokens.placeables.push({ document: keeper, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } });
    try {
      game.combat = { started: true, combatants: [{ tokenId: "h" }] };
      move();
      expect(cursor()).toBe(null);          // the cursor and the click are the attack's
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
      // Opposite, out of combat: its shop can be visited — never attacked at its own stall. Drawn on top of the corpse, it is the
      // one the click opens (owner, 2026-12-23: the top one first).
      game.combat = null;
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    } finally { canvas.tokens.placeables.pop(); game.combat = null; }
  });

  it("third review, a hex grid: an enemy on the next hex, whose rectangle holds the mouse point but whose hexagon does not, does not stand on the corpse", () => {
    settings.reach = 5;
    inHand();
    canvas.tokens.placeables.push({ document: token("rider", false, 200), visible: true, renderable: true, interactive: true, x: 200, y: 100, w: 100, h: 100,
      hitArea: { contains: () => false }, bounds: { contains: () => true } });
    try {
      move();
      expect(cursor()).toBe("loot");      // nothing stands on the corpse: its cursor shows on « Never »
      expect(coreKeeps()).toBe(false);
    } finally { canvas.tokens.placeables.pop(); }
  });

  it("opposite, a hex grid: the mouse is inside the hexagon of a creature (read in the token's own coordinates) — it stands on the corpse", () => {
    settings.reach = 5;
    inHand();
    const asked = [];
    canvas.tokens.placeables.push({ document: token("rider", false, 100), visible: true, renderable: true, interactive: true, x: 100, y: 100, w: 100, h: 100,
      hitArea: { contains: (x, y) => { asked.push([x, y]); return true; } }, bounds: { contains: () => false } });
    try {
      move();
      expect(cursor()).toBe(null);
      expect(asked[0]).toEqual([50, 50]);   // the mouse (150, 150), from the token's corner (100, 100)
    } finally { canvas.tokens.placeables.pop(); }
  });

  it("Foundry hovers the creature standing on the corpse: the cursor is the one the mouse position gives (none)", () => {
    settings.reach = 5;
    inHand();
    standing(() => {
      move();
      hooks.hoverToken(canvas.tokens.placeables[0], true);   // the corpse below
      expect(cursor()).toBe(null);
      hooks.hoverToken(canvas.tokens.placeables.at(-1), true);   // the creature
      expect(cursor()).toBe(null);
    });
  });

  it("the Core's question while hovering (a press it describes, not a DOM event) gets the same answer and takes nothing", () => {
    settings.reach = 5;
    inHand();
    move();
    expect(hooks[CLAIM](at(), { hover: true })).toBe(false);
    expect(cursor()).toBe("loot");
  });
});

describe("an uncovered chest or pile on « Never » keeps the click from the Core (owner, 2026-12-23: « Rien, comme un cadavre »)", () => {
  const CLAIM = "dnd5e-combat.claimClick";
  const at = (extra={}) => ({ target: VIEW, button: 0, clientX: 150, clientY: 150, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });
  const coreKeeps = () => hooks[CLAIM](at()) !== false;
  const taken = () => {
    const event = at({ stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() });
    listeners.pointerdown(event);
    return event.stopImmediatePropagation.mock.calls.length > 0;
  };
  const token = (id, isOwner, x) => ({ id, uuid: `Scene.s.Token.${id}`, documentName: "Token", name: id, parent: canvas.scene, isOwner,
    actor: new FakeActor({ id: `actor-${id}`, name: id, type: "character" }), getFlag: () => undefined, _source: { x, y: 100, width: 1, height: 1, elevation: 0 } });
  /** The player's character in hand: next to the chest, or eight squares away. */
  const inHand = (x=200) => { canvas.tokens.controlled = [{ document: token("h", true, x) }]; };
  /**
   * A chest (a pile is the same container) on the square under the mouse instead of the corpse, for the time of `run`; `rider`: a
   * living creature that is not the player's stands on it.
   */
  /** A collection that iterates its documents, as Foundry's does (the fake one is a plain Map). */
  class Docs extends FakeCollection { [Symbol.iterator]() { return this.values(); } }
  const chest = (run, { locked=false, rider=false }={}) => {
    const scene = canvas.scene, was = { placeables: canvas.tokens.placeables, regions: scene.regions };
    scene.regions = new Docs();
    const region = { id: "r1", uuid: "Scene.s.Region.r1", parent: scene, hidden: false, viewed: true, flags: {}, elevation: { bottom: 0, top: 0 },
      bounds: { x: 100, y: 100, width: 100, height: 100 }, polygonTree: { testPoint: () => true }, includedInLevel: () => true,
      behaviors: new Docs() };
    const behavior = { id: "b1", uuid: "Scene.s.Region.r1.RegionBehavior.b1", type: "darsh-loot.container", disabled: false, region, parent: region,
      getFlag: () => undefined, flags: {}, system: { actor: null, locked, rolled: false, displayName: "Chest" } };
    region.behaviors.set(behavior.id, behavior);
    scene.regions.set(region.id, region);
    canvas.tokens.placeables = rider
      ? [{ document: token("rider", false, 100), visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true } }] : [];
    try { run(); } finally { scene.regions = was.regions; canvas.tokens.placeables = was.placeables; }
  };

  it("within reach: the loot cursor shows, the Core does not get the press (no walk onto the chest), Foundry keeps it", () => {
    settings.reach = 5;
    inHand();
    chest(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
    });
  });

  it("a locked chest within reach: the same under the lock cursor", () => {
    settings.reach = 5;
    inHand();
    chest(() => {
      move();
      expect(cursor()).toBe("locked");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
    }, { locked: true });
  });

  it("out of reach, out of combat: « too far » shows, and the Core does not get the press either", () => {
    settings.reach = 5;
    inHand(900);
    chest(() => {
      move();
      expect(cursor()).toBe("far");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
    });
  });

  it("in combat and within reach: the loot cursor shows, the Core does not get the press", () => {
    settings.reach = 5;
    inHand();
    game.combat = { started: true, combatants: [{ tokenId: "h" }] };
    chest(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
    });
  });

  it("opposite, unchanged since 0.25.0: in combat and out of reach the Core keeps the press (it moves the character there)", () => {
    settings.reach = 5;
    inHand(900);
    game.combat = { started: true, combatants: [{ tokenId: "h" }] };
    chest(() => {
      move();
      expect(cursor()).toBe("far");
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  it("opposite: a creature stands on the chest — no cursor, the click is that creature's and the Core keeps it", () => {
    settings.reach = 5;
    inHand();
    chest(() => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    }, { rider: true });
  });

  it("opposite: click-to-loot « In reach » — the press is ours, the chest opens at the release", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    inHand();
    chest(() => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });
});

describe("option 1 of the coherence audit (owner's rulings, 2026-12-23): Loot reads the pile as the Core does", () => {
  const CLAIM = "dnd5e-combat.claimClick";
  const at = (extra={}) => ({ target: VIEW, button: 0, clientX: 150, clientY: 150, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });
  const coreKeeps = () => hooks[CLAIM](at()) !== false;
  const taken = () => {
    const event = at({ stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() });
    listeners.pointerdown(event);
    return event.stopImmediatePropagation.mock.calls.length > 0;
  };
  /** A press and its release: what opened, by its token's or behavior's id. */
  const clicked = () => { stub.opened.length = 0; taken(); listeners.pointerup(at()); return stub.opened.map(s => s.doc.id); };
  const doc = (id, { isOwner=false, x=100, dead=false, items=[], type="npc", flags={} }={}) => {
    const actor = new FakeActor({ id: `actor-${id}`, name: id, type, flags, items });
    if ( dead ) actor.statuses.add("dead");
    return { id, uuid: `Scene.s.Token.${id}`, documentName: "Token", name: id, parent: canvas.scene, isOwner, actor, getFlag: () => undefined,
      _source: { x, y: 100, width: 1, height: 1, elevation: 0 } };
  };
  const sword = id => [{ _id: `sword-${id}`, name: "Sword", type: "weapon", system: { quantity: 1, properties: ["gear"] } }];
  const spot = (document, more={}) => ({ document, visible: true, renderable: true, interactive: true, center: { x: 150, y: 150 }, w: 100, h: 100, bounds: { contains: () => true }, ...more });
  /** These tokens under the mouse, from the bottom to the top (Foundry's layer order), the hero in hand on the next square. */
  const pile = (placeables, run) => {
    const was = canvas.tokens.placeables;
    canvas.tokens.placeables = placeables;
    canvas.tokens.controlled = [{ document: doc("h", { isOwner: true, x: 200, type: "character" }) }];
    try { run(); } finally { canvas.tokens.placeables = was; stub.trap = null; }
  };
  class Docs extends FakeCollection { [Symbol.iterator]() { return this.values(); } }
  /** A region on the square under the mouse holding one behavior of this type. */
  const regionWith = (type, system={}) => {
    const region = { id: "r1", uuid: "Scene.s.Region.r1", documentName: "Region", parent: canvas.scene, hidden: false, viewed: true, flags: {}, elevation: { bottom: 0, top: 0 },
      bounds: { x: 100, y: 100, width: 100, height: 100 }, polygonTree: { testPoint: () => true }, includedInLevel: () => true, behaviors: new Docs() };
    const behavior = { id: "b1", uuid: "Scene.s.Region.r1.RegionBehavior.b1", documentName: "RegionBehavior", type, disabled: false, region, parent: region,
      getFlag: () => undefined, flags: {}, system: { actor: null, locked: false, rolled: false, displayName: "Thing", ...system } };
    region.behaviors.set(behavior.id, behavior);
    return { region, behavior };
  };
  const withRegions = (regions, run) => {
    const was = canvas.scene.regions;
    canvas.scene.regions = new Docs(regions.map(r => [r.id, r]));
    try { run(); } finally { canvas.scene.regions = was; }
  };

  it("ruling 4: two corpses to search on one square — the click opens the one drawn on top, not the first created", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    pile([spot(doc("below", { dead: true, items: sword("below") })), spot(doc("above", { dead: true, items: sword("above") }))], () => {
      move();
      expect(cursor()).toBe("loot");
      expect(clicked()).toEqual(["above"]);
    });
  });

  it("ruling 4: a corpse with nothing to take drawn on a corpse to search — the loot cursor shows and the click opens the one below", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    pile([spot(doc("below", { dead: true, items: sword("below") })), spot(doc("husk", { dead: true }))], () => {
      move();
      expect(cursor()).toBe("loot");
      expect(clicked()).toEqual(["below"]);
    });
  });

  it("ruling 4: an empty corpse lying on a chest does not stand on it — on « Never » the chest shows its cursor and keeps the click from the Core", () => {
    settings.reach = 5;
    const { region } = regionWith("darsh-loot.container");
    withRegions([region], () => pile([spot(doc("husk", { dead: true }))], () => {
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
      settings.clickToLoot = "reach";
      expect(clicked()).toEqual(["b1"]);
    }));
  });

  it("ruling 5: a living enemy flying above loot wins the click — above a corpse and above a chest, whatever the setting: no loot cursor, the press is the Core's", () => {
    settings.reach = 5;
    const { region } = regionWith("darsh-loot.container");
    const flier = doc("flier");
    flier._source.elevation = 30;
    const was = { attacks: engine.attacks, strikes: engine.strikes };
    engine.attacks = d => d.id === "flier";
    engine.strikes = () => flier;
    try {
      for ( const mode of ["off", "reach", "approach"] ) {
        settings.clickToLoot = mode;
        // The flier above a corpse to search, then above a chest nothing else stands on.
        pile([spot(doc("below", { dead: true, items: sword("below") })), spot(flier)], () => {
          move();
          expect(cursor(), mode).toBe(null);
          expect(coreKeeps(), mode).toBe(true);
          expect(clicked(), mode).toEqual([]);
        });
        withRegions([region], () => pile([spot(flier)], () => {
          move();
          expect(cursor(), mode).toBe(null);
          expect(coreKeeps(), mode).toBe(true);
          expect(clicked(), mode).toEqual([]);
        }));
      }
    } finally { Object.assign(engine, was); settings.clickToLoot = "off"; }
  });

  it("ruling 1: a dead creature of « secret » disposition is an empty square for a player — no cursor, the press is the Core's", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    const secret = doc("secret", { dead: true, items: sword("secret") });
    secret.isSecret = true;
    pile([spot(secret)], () => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });

  it("ruling 1, opposite: a merchant of « secret » disposition keeps its click", () => {
    settings.reach = 5;
    const keeper = doc("keeper", { flags: { "darsh-loot": { merchant: { enabled: true } } } });
    keeper.isSecret = true;
    // Foundry itself calls a token of secret disposition not interactive (Token#isInteractable): the merchant is read all the same,
    // as long as the token layer is the active one.
    pile([spot(keeper, { interactive: false, layer: { active: true } })], () => {
      vi.advanceTimersByTime(400);
      move();
      expect(cursor()).toBe("shop");
      expect(coreKeeps()).toBe(false);
    });
    pile([spot(keeper, { interactive: false, layer: { active: false } })], () => {
      vi.advanceTimersByTime(400);
      move();
      expect(cursor()).toBe(null);
    });
  });

  it("the Core's filter: a corpse Foundry does not let this user point at (not interactive, not drawn) has no cursor either", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    for ( const off of [{ interactive: false }, { renderable: false }, { visible: false }] ) {
      pile([spot(doc("there", { dead: true, items: sword("there") }), off)], () => {
        move();
        expect(cursor(), JSON.stringify(off)).toBe(null);
        expect(taken()).toBe(false);
      });
    }
  });

  it("ruling 3: a spotted trap on « Never » — the disarm cursor shows, the Core does not get the press (no walk onto the trap), Foundry keeps it", () => {
    settings.reach = 5;
    const { region, behavior } = regionWith("darsh-loot.trap");
    pile([], () => {
      stub.trap = { h: { doc: behavior }, place: region };
      move();
      expect(cursor()).toBe("disarm");
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(false);
      // Opposite: with click-to-loot on, the click is ours (it asks to disarm).
      settings.clickToLoot = "reach";
      expect(coreKeeps()).toBe(false);
      expect(taken()).toBe(true);
    });
  });

  it("ruling 3, opposite: out of reach in a combat the trap has no cursor and the press is the Core's, as for a chest", () => {
    settings.reach = 5;
    const { region, behavior } = regionWith("darsh-loot.trap");
    pile([], () => {
      canvas.tokens.controlled = [{ document: doc("h", { isOwner: true, x: 900, type: "character" }) }];
      stub.trap = { h: { doc: behavior }, place: region };
      game.combat = { started: true, combatants: [{ tokenId: "h" }] };
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(taken()).toBe(false);
    });
  });
});
