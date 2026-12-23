/**
 * The pile under the mouse, read as the Core reads it (runtime/pointer.mjs, adapter/under.mjs) — the owner's rulings of 2026-12-23
 * (option 1 of the coherence audit) and the points of the review that followed: stacked lootables, a flier above loot, the secret
 * disposition, a spotted trap on « Never », a tool that points at no token, a merchant whose shop is closed, the double press.
 * On the fake Foundry of tests/fake-foundry.mjs, as tests/pointer.test.mjs (whose older cases stay there).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { installFakeFoundry, FakeActor, FakeCollection, settings } from "./fake-foundry.mjs";

/** What a release opens, and the spotted trap under the mouse (a test's own), without their windows and their scene of traps. */
const stub = vi.hoisted(() => ({ opened: [], trap: null }));
vi.mock("../module/scripts/runtime/open.mjs", () => ({ openSource: source => { stub.opened.push(source); }, visitSource: source => { stub.opened.push(source); } }));
vi.mock("../module/scripts/runtime/trap-ground-menu.mjs", async original => ({ ...(await original()), trapPlaceAt: () => stub.trap }));

installFakeFoundry();
const VIEW = { name: "the canvas view" };
const listeners = {};
const hooks = {};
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
/** A mouse move, then the time for its scan (paced: core/pace.mjs). */
const move = () => { listeners.pointermove({ target: VIEW, clientX: 150, clientY: 150 }); vi.advanceTimersByTime(50); };

afterAll(() => vi.useRealTimers());

beforeAll(() => {
  vi.useFakeTimers();
  Object.assign(settings, { clickToLoot: "off", autoTreasure: false });
  game.user = { id: "player", isGM: false, character: null };
  // The Core's two answers (its §813): would its click attack apply to that token, and the token its click strikes at a point.
  const struckAt = () => (engine.strikes ? engine.strikes() : (canvas.tokens.placeables.map(p => p.document).find(d => engine.attacks?.(d)) ?? null));
  game.modules.get = id => ((id === "dnd5e-combat") ? { active: true, api: { ui: { targeting: () => engine.targeting,
    clickAttacks: doc => !!engine.attacks?.(doc), clickAttackAt: struckAt } } } : null);
  const scene = { grid: { size: 100, distance: 5, units: "ft" },
    regions: new FakeCollection(), walls: new FakeCollection(), tokens: new FakeCollection(), tiles: new FakeCollection() };
  const tokens = { placeables: [], controlled: [] };
  globalThis.canvas = { ready: true, app: { view: VIEW }, scene, tokens, activeLayer: tokens,
    interface: { addChild() {} }, canvasCoordinatesFromClient: ({ x, y }) => ({ x, y }) };
  registerPointer();
});

beforeEach(() => {
  game.combat = null;
  settings.combatLoot = "action";
  settings.clickToLoot = "off";
  canvas.tokens.controlled = [];
  engine = { targeting: null };
  move();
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
      for ( const mode of ["off", "reach", "walk"] ) {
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

  it("review B2: with a tool that points at no token (the ruler), a player's own token still keeps its press — the chest under it does not open", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    const { region } = regionWith("darsh-loot.container");
    // Foundry calls every token not interactive while such a tool is chosen (Token#isInteractable): the token is still seen there.
    withRegions([region], () => pile([spot(doc("mine", { isOwner: true, type: "character" }), { interactive: false })], () => {
      move();
      expect(cursor()).toBe(null);
      expect(coreKeeps()).toBe(true);
      expect(clicked()).toEqual([]);
    }));
  });

  it("review B2: the same for the GM — a press on a token above a chest is Foundry's, whatever the tool", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    const { region } = regionWith("darsh-loot.container");
    game.user.isGM = true;
    try {
      withRegions([region], () => pile([spot(doc("guard"), { interactive: false })], () => {
        canvas.tokens.controlled = [];   // preparing the map: the GM opens a bare chest from anywhere
        move();
        expect(cursor()).toBe(null);
        expect(clicked()).toEqual([]);
      }));
      // Opposite: the bare chest, no token on it — the GM's click opens it.
      withRegions([region], () => pile([], () => {
        canvas.tokens.controlled = [];
        expect(clicked()).toEqual(["b1"]);
      }));
    } finally { game.user.isGM = false; }
  });

  it("review B2, opposite: a token this player does not own and may not point at hides nothing — the chest under it opens", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    const { region } = regionWith("darsh-loot.container");
    withRegions([region], () => pile([spot(doc("husk", { dead: true }), { interactive: false })], () => {
      expect(clicked()).toEqual(["b1"]);
    }));
  });

  it("second review (a): with the ruler, a player's own token on a merchant of « secret » disposition — the double press is Foundry's, the shop does not open", () => {
    Object.assign(settings, { clickToLoot: "off", reach: 5 });
    const keeper = doc("keeper", { flags: { "darsh-loot": { merchant: { enabled: true } } } });
    keeper.isSecret = true;
    const stall = spot(keeper, { interactive: false, layer: { active: true } });
    // The ruler: the player's token is seen there and may not be pointed at; the secret merchant is still read (ruling 1).
    pile([stall, spot(doc("mine", { isOwner: true, type: "character" }), { interactive: false })], () => {
      vi.advanceTimersByTime(400);
      stub.opened.length = 0;
      expect(taken()).toBe(false);
      expect(taken()).toBe(false);   // the second press, at once: still not ours
      expect(stub.opened).toEqual([]);
    });
    // Opposite: the merchant alone — the second press is ours, the shop opens.
    pile([stall], () => {
      vi.advanceTimersByTime(400);
      stub.opened.length = 0;
      expect(taken()).toBe(false);
      expect(taken()).toBe(true);
      expect(stub.opened.map(s => s.doc.id)).toEqual(["keeper"]);
    });
  });

  it("review B3 (ruling 4): in a combat a merchant's shop is closed — drawn on top of a corpse to search, it is passed like an empty corpse", () => {
    Object.assign(settings, { clickToLoot: "reach", reach: 5 });
    const keeper = doc("keeper", { flags: { "darsh-loot": { merchant: { enabled: true } } } });
    pile([spot(doc("below", { dead: true, items: sword("below") })), spot(keeper)], () => {
      vi.advanceTimersByTime(400);   // not the second press of a double click on the merchant
      game.combat = { started: true, combatants: [{ tokenId: "h" }] };
      move();
      expect(cursor()).toBe("loot");
      expect(coreKeeps()).toBe(false);
      expect(clicked()).toEqual(["below"]);
      // Opposite, out of combat: the shop is open, and the merchant on top is the one the click opens.
      game.combat = null;
      vi.advanceTimersByTime(400);
      move();
      expect(cursor()).toBe("shop");
      expect(clicked()).toEqual(["keeper"]);
    });
  });
});
