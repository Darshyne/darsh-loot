/**
 * Trapped doors (TRP-22, runtime/trap-door.mjs) at the active GM's client: the update that opens the door is held back, the trap goes
 * off, the door opens on the next try. The fake wall calls the module's hooks as Foundry does (`preUpdateWall` may cancel).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { installFakeFoundry, documents, tick, chat } from "./fake-foundry.mjs";

installFakeFoundry();
const hooks = {};
Hooks.on = (name, fn) => { (hooks[name] ??= []).push(fn); };
CONST.WALL_DOOR_STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
const { registerTrapDoors, heldClosed, DOOR_FOR } = await import("../module/scripts/runtime/trap-door.mjs");
const { startRun, releaseTrap } = await import("../module/scripts/runtime/trap-playing.mjs");
game.scenes = [];
registerTrapDoors();

let UUID, count = 0;   // another door in each test
let wall, token, near;
const call = (name, ...args) => (hooks[name] ?? []).map(fn => fn(...args));
const settle = () => tick(250);   // wide enough for a loaded machine
const later = () => tick(1300);   // past the moment a held door ignores the same gesture

/** Foundry's update, hooks included; `noHook`: as a module that turns them off. */
async function update(changes, options={}) {
  const sent = { ...changes };
  if ( !options.noHook && call("preUpdateWall", wall, sent, options, "gm").includes(false) ) return;
  if ( !Object.keys(sent).length ) return;
  await tick();
  for ( const [path, value] of Object.entries(sent) ) foundry.utils.setProperty(wall, path, value);
  call("updateWall", wall, sent, options, "gm");
}

function door(trap={}, ds=0) {
  wall = { uuid: UUID, id: "w", documentName: "Wall", door: 1, ds, c: [100, 0, 100, 100], update,
    flags: { "darsh-loot": { trap: { enabled: true, armed: true, trigger: "open", rearm: "never", ...trap } } },
    getFlag(scope, key) { return this.flags[scope]?.[key]; } };
  const scene = { grid: { size: 100, distance: 5, units: "ft" }, dimensions: { size: 100, distance: 5 }, regions: [], tiles: [], walls: [wall],
    tokens: near ? [token] : [], getFlag: () => undefined };
  wall.parent = scene; token.parent = scene;
  documents.set(UUID, wall);
  return wall;
}
const trap = () => wall.flags["darsh-loot"].trap;

beforeEach(() => {
  UUID = `Scene.s.Wall.w${++count}`;
  documents.clear();
  near = true;
  game.combats = new Map();
  Object.assign(game.user, { isSelf: true, active: true });
  game.users.activeGM = game.user;
  game.settings.get = (scope, key) => ({ reach: 5, advancedTraps: false })[key];
  token = { uuid: "Scene.s.Token.t", id: "t", name: "Ann", documentName: "Token", actor: { hasPlayerOwner: true, testUserPermission: () => true, system: { traits: { size: "med" } } },
    x: 0, y: 0, width: 1, height: 1, elevation: 0, _source: { x: 0, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined };
  documents.set(token.uuid, token);
  releaseTrap(UUID); startRun("fire", UUID)();
});

describe("opening a trapped door", () => {
  it("sets it off and stays closed; the next try opens it", async () => {
    door();
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(0);
    expect(trap().armed).toBe(false);
    await later();
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(1);
  });

  it("nobody near: it opens for the GM, who is told outside the chat", async () => {
    near = false; door();
    const said = [], info = ui.notifications.info, before = chat.length;
    if ( !game.users.includes(game.user) ) game.users.push(game.user);
    ui.notifications.info = m => said.push(m);
    await wall.update({ ds: 1 }); await settle();
    ui.notifications.info = info;
    expect([wall.ds, trap().armed, said.length, chat.length - before]).toEqual([1, true, 1, 0]);
  });

  it("a locked door of a scene imported meanwhile, opened past the hooks, is locked again", async () => {
    door({}, 2);
    call("createScene", wall.parent);
    await wall.update({ ds: 1 }, { noHook: true }); await settle();
    expect(wall.ds).toBe(2);
  });

  it("a walk that clicks it three times in a row: one trap, one reason, still closed", async () => {
    door();
    const said = [], warn = ui.notifications.warn;
    ui.notifications.warn = m => said.push(m);
    for ( let i = 0; i < 3; i++ ) { await wall.update({ ds: 1 }); await tick(30); }
    await settle();
    ui.notifications.warn = warn;
    expect([wall.ds, trap().armed, said]).toEqual([0, false, ["DLO.TrappedTrap.Door.StaysClosed"]]);
  });

  it("locked and opened directly: stays locked", async () => {
    door({}, 2);
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(2);
  });

  it("its lock forced: what else the update writes goes through, the door is unlocked, still closed", async () => {
    door({}, 2);
    await wall.update({ ds: 1, tries: null });
    expect(wall.tries).toBe(null);
    call("dnd5e-combat.lockAttempt", { door: wall, token, method: "force", outcome: "success" }); await settle();
    expect(wall.ds).toBe(0);
  });

  it("nobody near, out of play, disarmed, or set for a failed pick only: it opens, nothing goes off", async () => {
    near = false; door();
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed]).toEqual([1, true]);
    near = true;
    for ( const set of [{ masked: true }, { disarmed: true, armed: false }, { trigger: "pick" }] ) {
      door(set);
      await wall.update({ ds: 1 }); await settle();
      expect([wall.ds, trap().triggeredAt ?? null]).toEqual([1, null]);
    }
  });

  it("still being played: closed; released: it opens", async () => {
    door({ armed: false, triggeredAt: 0 });
    const end = startRun("fire", UUID);
    await wall.update({ ds: 1 }, { [DOOR_FOR]: token.uuid }); await settle();   // for a lever's user: no question to the GM
    expect(wall.ds).toBe(0);
    releaseTrap(UUID); await later();
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(1);
    end();
  });

  it("opened past the hooks: the trap goes off, the door closes again", async () => {
    door();
    await wall.update({ ds: 1 }, { noHook: true });   // the hook-less write, then the active GM's `updateWall`
    await settle();
    expect([wall.ds, trap().armed]).toEqual([0, false]);
  });

  it("locked, and opened past the hooks: locked again", async () => {
    door({}, 2);
    call("createWall", wall);
    await wall.update({ ds: 1 }, { noHook: true });
    await settle();
    expect([wall.ds, trap().armed]).toEqual([2, false]);
  });

  it("a scene imported over: the doors it locks are known as locked", async () => {
    door({}, 2);
    call("updateScene", wall.parent, { name: "Crypt" });
    await wall.update({ ds: 1 }, { noHook: true }); await settle();
    expect(wall.ds, "never seen locked: only closed").toBe(0);
    door({}, 2);
    call("updateScene", wall.parent, { walls: [{}] });
    await wall.update({ ds: 1 }, { noHook: true }); await settle();
    expect([wall.ds, trap().armed]).toEqual([2, false]);
  });

  it("the lever that opens it knows whether it stayed closed, and only for its own pull", async () => {
    door();
    await wall.update({ ds: 1 });
    expect(await heldClosed(wall)).toEqual({ fired: true });
    await later();
    await wall.update({ ds: 1 });
    expect(await heldClosed(wall)).toBe(null);
  });

  it("no GM connected: it opens, the trap stays armed", async () => {
    door();
    game.users.activeGM = null;
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed]).toEqual([1, true]);
  });

  it("already open, or closing: left alone", async () => {
    door({}, 1);
    await wall.update({ ds: 0 }); await settle();
    expect([wall.ds, trap().armed]).toEqual([0, true]);
  });
});

describe("a player opens it: never open before its trap has gone off", () => {
  /** This client is a player's; the GM's side answers through the module's own query. */
  let said, gm;
  const warn = ui.notifications.warn;
  beforeEach(() => {
    said = [];
    ui.notifications.warn = m => said.push(m);
    const me = game.user;
    gm = { id: "gm2", isGM: true, isSelf: false, active: true, query: async (name, payload) => {
      const self = [game.user, me.isGM];
      me.isGM = true; gm.isSelf = true;
      try { return await CONFIG.queries[name](payload, { user: { isGM: false, id: "p", uuid: "User.p", name: "Pat", can: () => true } }); }
      finally { me.isGM = self[1]; gm.isSelf = false; }
    } };
    game.users.activeGM = gm;
    me.isGM = false;
  });
  afterEach(() => { game.user.isGM = true; ui.notifications.warn = warn; });

  it.each([["never rearmed", {}], ["rearmed at once", { rearm: "time", delay: 0 }]])("from afar, when the Core lets it: the trap goes off, closed; the next try opens it (%s)", async (_, how) => {
    near = false;
    door(how);
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().hidden.found, said]).toEqual([0, true, ["DLO.TrappedTrap.Door.StaysClosed"]]);
    await later();
    const own = foundry.applications.api.DialogV2;
    foundry.applications.api.DialogV2 = { wait: async () => "open" };   // found, and armed again at once: asked
    try { await wall.update({ ds: 1 }); await settle(); }
    finally { foundry.applications.api.DialogV2 = own; }
    expect(wall.ds).toBe(1);
  });

  it("from afar, spotted: asked first, without the disarming; given up, nothing happens", async () => {
    near = false;
    const own = foundry.applications.api.DialogV2, asked = [];
    let answer = "cancel";
    foundry.applications.api.DialogV2 = { wait: async ({ buttons }) => { asked.push(buttons.map(b => b.action)); return answer; } };
    try {
      door({ hidden: { enabled: true, found: true } });
      await wall.update({ ds: 1 }); await settle();
      expect([wall.ds, trap().armed, said]).toEqual([0, true, []]);
      await later();
      answer = "open";
      await wall.update({ ds: 1 }); await settle();
      expect([wall.ds, trap().armed, said]).toEqual([0, false, ["DLO.TrappedTrap.Door.StaysClosed"]]);
      expect(asked).toEqual([["open", "cancel"], ["open", "cancel"]]);
    } finally { foundry.applications.api.DialogV2 = own; }
  });

  describe("spotted, and the player walks away while the question is on screen", () => {
    const own = foundry.applications.api.DialogV2, before = [...(hooks.preUpdateWall ?? [])];
    afterEach(() => { foundry.applications.api.DialogV2 = own; hooks.preUpdateWall = before; });
    /** Click next to the door, then « open anyway » from far away; `refuses`: the Core's own handler, called first as in Foundry. */
    const walkAway = async refuses => {
      let writes = 0;
      hooks.preUpdateWall = [() => { writes++; if ( near || !refuses ) return; said.push("the Core's sentence"); return false; }, ...before];
      door({ hidden: { enabled: true, found: true } });
      // As Foundry does: the first refusal ends the call.
      wall.update = async (changes, options={}) => {
        if ( "ds" in changes ) for ( const fn of hooks.preUpdateWall ) if ( fn(wall, { ...changes }, options, "p") === false ) return;
        return update(changes, { ...options, noHook: true });
      };
      foundry.applications.api.DialogV2 = { wait: async () => { near = false; wall.parent.tokens = []; return "open"; } };
      await wall.update({ ds: 1 }); await settle();
      return [wall.ds, trap().armed, said, writes];
    };
    it("the Core refuses from there: its sentence alone, the trap still armed", async () => {
      expect(await walkAway(true)).toEqual([0, true, ["the Core's sentence"], 2]);
    });
    it("the Core has no such rule: as any opening from afar, nothing asked again", async () => {
      expect(await walkAway(false)).toEqual([0, false, ["DLO.TrappedTrap.Door.StaysClosed"], 2]);
    });
  });

  it("from afar, no GM connected: refused as from near", async () => {
    near = false; door();
    game.users.activeGM = null;
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed, said]).toEqual([0, true, ["DLO.TrappedTrap.Door.NoGM"]]);
  });

  it("no GM connected: refused, the trap stays armed", async () => {
    door();
    game.users.activeGM = null;
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed, said]).toEqual([0, true, ["DLO.TrappedTrap.Door.NoGM"]]);
  });

  it("the trap's smallest size does not count for a door: a creature below it sets it off, then opens it", async () => {
    door({ minSize: "lg" });
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed, said]).toEqual([0, false, ["DLO.TrappedTrap.Door.StaysClosed"]]);
    await later(); await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(1);
  });

  it("once the GM's client says the trap is over, it opens at once, without asking again", async () => {
    door();
    await wall.update({ ds: 1 }); await settle();
    const { triggeredAt } = trap();
    trap().triggeredAt = triggeredAt ?? 0;
    CONFIG.queries["darsh-loot.trapDoorOver"]({ wall: UUID, at: trap().triggeredAt }, { user: { isGM: false } });
    await later();
    let asked = 0;
    const query = gm.query;
    gm.query = (...args) => { asked++; return query(...args); };
    CONFIG.queries["darsh-loot.trapDoorOver"]({ wall: UUID, at: trap().triggeredAt }, { user: { isGM: true } });
    const opening = wall.update({ ds: 1 });
    await opening;
    expect([wall.ds, asked]).toEqual([1, 0]);
  });

  it("re-armed once known as over: it goes off again, and is asked about while it is played, at the same world time", async () => {
    door();
    await wall.update({ ds: 1 }); await settle();
    CONFIG.queries["darsh-loot.trapDoorOver"]({ wall: UUID, at: trap().triggeredAt }, { user: { isGM: true } });
    await later();
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds, "over: it opens").toBe(1);
    wall.ds = 0;
    const at = trap().triggeredAt;
    // What « Reset » writes (runtime/traps.mjs `resetTrap`).
    Object.assign(trap(), { armed: true, disarmed: false, triggeredAt: null, hidden: { enabled: true, found: false }, source: { hidden: { found: false } } });
    call("updateWall", wall, { flags: { "darsh-loot": { trap: { armed: true } } } }, {}, "gm");
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed, trap().triggeredAt]).toEqual([0, false, at]);
    await later();
    const end = startRun("fire", UUID);
    await wall.update({ ds: 1 }); await settle();
    end();
    expect([wall.ds, said.at(-1)]).toEqual([0, "DLO.TrappedTrap.Door.StillPlaying"]);
  });

  it("near: the trap goes off, the door stays closed", async () => {
    door();
    await wall.update({ ds: 1 }); await settle();
    expect([wall.ds, trap().armed, said]).toEqual([0, false, ["DLO.TrappedTrap.Door.StaysClosed"]]);
  });

  it("asked at the GM's side directly: the trap goes off, whatever the player's client sends", async () => {
    near = false; door();
    expect(await gm.query("darsh-loot.trapDoor", { wall: UUID, by: token.uuid })).toEqual({ fired: true });   // only a GM's client says who pulls a lever
    await settle();
    expect(trap().armed).toBe(false);
  });
});

describe("made by the GM's client for a character far from the door", () => {
  const far = () => { near = false; door({}, 2); };

  it("a lever: its trap goes off, the door stays locked", async () => {
    far();
    await wall.update({ ds: 1 }, { [DOOR_FOR]: token.uuid });
    expect(await heldClosed(wall)).toEqual({ fired: true });
    await settle();
    expect([wall.ds, trap().armed]).toEqual([2, false]);
  });

  it("a forced lock: the same, unlocked", async () => {
    far();
    call("dnd5e-combat.noise", { token, wall, cause: "forceDoor" });
    await wall.update({ ds: 1, tries: null });
    call("dnd5e-combat.lockAttempt", { door: wall, token, method: "force", outcome: "success" }); await settle();
    expect([wall.ds, trap().armed]).toEqual([0, false]);
  });
});

describe("a player's request", () => {
  it("may not force the door, nor open one without the right to", async () => {
    door();
    const ask = (payload, can) => CONFIG.queries["darsh-loot.trapDoor"]({ wall: UUID, ...payload }, { user: { isGM: false, can: () => can } });
    await expect(ask({ force: true }, true)).rejects.toThrow("DLO.Refus.PasAToi");
    await expect(ask({}, false)).rejects.toThrow("DLO.Refus.PasAToi");
    expect(trap().armed).toBe(true);
  });
});
