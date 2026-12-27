/**
 * TRP-153 (5), TRP-181: a trap destroyed does not go off, one that explodes included; the GM still sets it off by hand. While it is damaged it
 * gets no status of a creature.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeFoundry } from "./fake-foundry.mjs";
import { firedUpdate, normalizeTrap } from "../module/scripts/core/traps.mjs";
import { stateChanges, trapStateOf } from "../module/scripts/core/trap-token-state.mjs";

const routes = vi.hoisted(() => ({}));
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...(await original()),
  route: (hook, name, run) => { routes[`${hook} ${name}`] = run; }, routeClaim: (hook, name, run) => { routes[`${hook} ${name}`] = run; } }));
installFakeFoundry();
const { armedNow, fireTrap, gmFire, trapArmed } = await import("../module/scripts/runtime/traps.mjs");
const { trapTokenEntries } = await import("../module/scripts/runtime/trap-token-menu.mjs");
const { registerDestructibleTraps } = await import("../module/scripts/runtime/trap-destructible.mjs");

const used = vi.fn(async () => null);
const activity = { id: "a", name: "Explosion", type: "save", use: used };
const item = { name: "Explosion", system: { activities: Object.assign(new Map([["a", activity]]), { contents: [activity] }) } };
Object.assign(activity, { item, actor: { items: [item] } });

let scene, near;
/** An armed trap token, then what being destroyed writes on it (its paths are flat here: none of those read is nested). */
function destroyed(over={}) {
  const written = stateChanges("destroyed", {}, 0);
  const trap = { ...normalizeTrap({ enabled: true, rearm: "gm", destructible: true, effectOn: "cells", ...over, ...written }), actor: "Actor.trap" };
  return { kind: "token", doc: { flags: {} }, token: { locked: true, actor: null, getFlag: () => undefined }, uuid: "Scene.s.Token.trap", name: "Powder keg", scene, trap,
    hidden: { enabled: true, found: true }, source: { doc: null, hidden: {} }, region: null, updates: [],
    effectRegion: { parent: scene, polygonTree: { testPoint: () => true } }, async update(changes) { this.updates.push(changes); } };
}

beforeEach(() => {
  used.mockClear();
  globalThis.fromUuid = async uuid => ((uuid === "Actor.trap") ? activity.actor : null);
  scene = { id: "s", uuid: "Scene.s", tokens: [], regions: [], grid: { isGridless: true, size: 100 }, getFlag: () => undefined };
  near = { id: "t", uuid: "Scene.s.Token.t", name: "Ann", parent: scene, actor: { uuid: "Actor.ann", type: "character", hasPlayerOwner: true, statuses: new Set(), system: { traits: { size: "med" } } },
    _source: { x: 0, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined };
  scene.tokens = [near];
  Object.assign(game, { combats: [] });
  Object.assign(game.user, { isGM: true, targets: new Set() });
  game.users.activeGM = game.user;
  globalThis.canvas = { ready: true, scene, tokens: { get: () => null, setTargets: vi.fn() } };
});

describe("an exploding trap that is destroyed", () => {
  it("is no longer armed, what everything that sets a trap off by itself asks first", () => {
    const h = destroyed({ eachRound: true });
    expect(armedNow(h)).toBe(false);
    expect(trapArmed(h)).toBe(false);
    expect(armedNow({ ...h, trap: { ...h.trap, destroyed: false, armed: true, disarmed: false } }), "the same trap, whole").toBe(true);
  });

  it("the GM's menu still sets it off, and it strikes who is in its zone; it stays destroyed", async () => {
    const h = destroyed(), fired = vi.fn(target => fireTrap(target, null, { gm: true }));
    const entry = trapTokenEntries(h, { fire: fired, reset: () => {}, settings: () => {} }).find(e => e.label.includes("TrapMenu.Fire"));
    expect(await entry.run()).toBe(true);
    expect(used).toHaveBeenCalledTimes(1);
    expect(canvas.tokens.setTargets.mock.calls[0][0]).toEqual(["t"]);
    expect(h.updates[0]).toMatchObject(firedUpdate(h.trap, game.time.worldTime));
    expect(trapStateOf({ known: true, armed: false, trap: { ...h.trap, ...h.updates[0] } })).toBe("destroyed");
  });

  it("one that is not destructible, destroyed by the GM: no such entry", () => {
    const entries = trapTokenEntries(destroyed({ destructible: false }), { fire: gmFire, reset: () => {}, settings: () => {} });
    expect(entries.some(e => e.label.includes("TrapMenu.Fire"))).toBe(false);
  });
});

describe("a trap token gets no status of a creature (TRP-153, TRP-181)", () => {
  registerDestructibleTraps();
  const refuse = (status, trap) => {
    const token = { documentName: "Token", getFlag: (scope, key) => ((key === "trap") ? trap : undefined), flags: {}, parent: { regions: [], tokens: [] }, name: "x", uuid: "Scene.s.Token.x" };
    token.actor = { isToken: true, token };
    return routes["preCreateActiveEffect destructible trap: no status of a creature"]({ parent: token.actor, statuses: new Set([status]) }) === false;
  };
  it("dead, unconscious, bloodied: refused on a trap; any other effect is not, nor anything on a creature", () => {
    const trap = { enabled: true, destructible: true, effectOn: "cells" };
    for ( const status of ["dead", "unconscious", "bloodied"] ) expect(refuse(status, trap), status).toBe(true);
    expect(refuse("prone", trap)).toBe(false);
    expect(refuse("bloodied", { enabled: false })).toBe(false);
  });
});

describe("its Hit Points gone (TRP-153, TRP-196)", () => {
  const broken = async masked => {
    game.users.activeGM = { isSelf: true };
    const written = [], trap = { enabled: true, destructible: true, effectOn: "cells", masked, hidden: { enabled: true, found: false } };
    const token = { documentName: "Token", id: "x", name: "x", uuid: "Scene.s.Token.x", hidden: true, disposition: 0, _source: {}, flags: {}, parent: { uuid: "Scene.s", regions: [], tokens: [], tiles: [] },
      getFlag: (scope, key) => ((key === "trap") ? trap : undefined), update: async changes => { written.push(changes); } };
    token.actor = { isToken: true, token };
    routes["updateActor destructible trap: its Hit Points"](token.actor, { system: { attributes: { hp: { value: 0 } } } });
    await new Promise(resolve => setTimeout(resolve, 5));
    return Object.assign({}, ...written);
  };
  const at = path => `flags.darsh-loot.trap.${path}`;
  it("in play: destroyed, and shown", async () => {
    expect(await broken(false)).toMatchObject({ [at("destroyed")]: true, [at("hidden.found")]: true });
  });
  it("out of play: destroyed, still out of play and unseen", async () => {
    const written = await broken(true);
    expect(written).toMatchObject({ [at("destroyed")]: true, [at("armed")]: false });
    for ( const path of ["masked", "hidden.found", "source.hidden.found"] ) expect(written, path).not.toHaveProperty([at(path)]);
    expect(written).not.toHaveProperty("hidden");
  });
});
