/**
 * Trapped doors (TRP-22, runtime/trap-door.mjs) at the active GM's client: the update that opens the door is held back, the trap goes
 * off, the door opens on the next try. The fake wall calls the module's hooks as Foundry does (`preUpdateWall` may cancel).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { installFakeFoundry, documents, tick } from "./fake-foundry.mjs";

installFakeFoundry();
const hooks = {};
Hooks.on = (name, fn) => { (hooks[name] ??= []).push(fn); };
CONST.WALL_DOOR_STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
const { registerTrapDoors, heldClosed, DOOR_FOR } = await import("../module/scripts/runtime/trap-door.mjs");
const { startRun, releaseTrap } = await import("../module/scripts/runtime/trap-playing.mjs");
registerTrapDoors();

const UUID = "Scene.s.Wall.w";
let wall, token, near;
const call = (name, ...args) => (hooks[name] ?? []).map(fn => fn(...args));
const settle = () => tick(250);   // wide enough for a loaded machine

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
    await wall.update({ ds: 1 }); await settle();
    expect(wall.ds).toBe(1);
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
    releaseTrap(UUID);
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

  it("the lever that opens it knows whether it stayed closed, and only for its own pull", async () => {
    door();
    await wall.update({ ds: 1 });
    expect(await heldClosed(wall)).toEqual({ fired: true });
    await settle();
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

describe("a player's request", () => {
  it("may not force the door, nor open one without the right to", async () => {
    door();
    const ask = (payload, can) => CONFIG.queries["darsh-loot.trapDoor"]({ wall: UUID, ...payload }, { user: { isGM: false, can: () => can } });
    await expect(ask({ force: true }, true)).rejects.toThrow("DLO.Refus.PasAToi");
    await expect(ask({}, false)).rejects.toThrow("DLO.Refus.PasAToi");
    expect(trap().armed).toBe(true);
  });
});
