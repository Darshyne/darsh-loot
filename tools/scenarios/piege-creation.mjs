/**
 * Lot 3c (2026-12-21) — create a trap with its three elements, and its red effect area (TRP-07, TRP-11, TRP-13, TRP-21, TRP-86).
 * On a temporary ACTIVE scene with two levels (ground 0–20, upper 20–40), a token of « claude player »'s character on the ground:
 *  1. the GM views the upper level and calls `api.createTrap` with no level and no size: a one-square trigger, a 3 × 3 effect area
 *     carrying the « DAS · Trap » behavior (trigger and origin named), an origin region on the trigger's square whose image is a
 *     TILE (no token), hidden, with its memo (TRP-124); everything on the viewed level, the tile on its floor; the trap born hidden and locked (`linked` absent or true);
 *  2. `area: "cell"` gives one region (trigger = effect area), `"two"` a 5 × 5 area; the world setting `trapArea` exists, « one »;
 *  3. on a hex scene (never viewed), « one » gives a grid shape of 7 hexes, the trigger one hex;
 *  4. a container as carrier: its trap is switched on, with no effect area, and no tile is made;
 *  5. player side, a trap on the ground: nothing drawn and the tile hidden; the trigger spotted → the trigger and the effect area in
 *     red, the tile still hidden; the origin spotted → the tile shows; gone off without rearm → the area goes, the trigger stays;
 *     armed again; gone off and re-armed by a 1-minute delay → the area comes back when the world clock moves, with no forced
 *     redraw; disarmed → nothing drawn.
 * Review of lot 3c (between 4 and 5): the origin tile spotted before or after the trigger, with « one » and « cell », ends shown;
 * a trap on the chest, live or spent, is refused untouched; deleted, the new one is born clean; a scene of two levels, not viewed, no level given,
 * is refused; a created trap moved by its trigger, then by its origin region, moves every element once, and its image moves alone (TRP-125). Secrecy (after 5, player side): a
 * decoration tile on the trigger stays shown; the origin stays hidden once disarmed and once removed from its trap; out of play then
 * found, it shows when back in play. Hazard round trip (player side): made a hazard, the origin shows and the kept trigger stays in the
 * group; a trap again, everything is given back and the tile is hidden again. Back in play (player side, three rounds): an area « one »
 * trap and a door with a tile origin, out of play then found, show their origin tile once back.
 * Needs the bench's player client (step 5): without it, steps 1–4 only.
 * Restored: active scene, both test scenes, stores.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/piege-creation.mjs"`
 * (on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const api = game.modules.get("darsh-loot").api;
  const scene = game.scenes.get(args.scene);
  // An origin found on its own: a new trap's is found with its trigger (TRP-136, tools/scenarios/piege-source-idem.mjs).
  const APART = { system: { source: { likeTrigger: false } } };
  const shape = r => { const s = r?.shapes?.[0]; return s ? { type: s.type, x: s.x, y: s.y, w: s.width, h: s.height, n: s.offsets?.length ?? null } : null; };
  // A review trap leaves the scene at the end of its step, so the player side counts only its own trap.
  const drop = async made => {
    const regions = [...new Set([made.trigger?.id, made.effect?.id, made.origin?.id])].filter(id => id && scene.regions.has(id));
    if ( regions.length ) await scene.deleteEmbeddedDocuments("Region", regions, { dloTrapDelete: true });
    if ( made.image && scene.tiles.has(made.image.id) ) await scene.deleteEmbeddedDocuments("Tile", [made.image.id], { dloTrapDelete: true });
  };
  const describe = made => {
    const b = made.behavior;
    return { kind: made.kind, trigger: made.trigger?.id ?? null, effect: made.effect?.id ?? null, origin: made.origin?.id ?? null,
      triggerShape: shape(made.trigger), effectShape: shape(made.effect),
      originShape: shape(made.origin), originKind: made.origin?.documentName ?? null, originColor: String(made.origin?._source.color ?? "").toLowerCase(),
      imageOf: { origin: made.origin?.getFlag("darsh-loot", "tile") === made.image?.id, trigger: made.trigger?.getFlag("darsh-loot", "tile") ?? null },
      originLevels: [...(made.origin?.levels ?? [])], triggerLevels: [...(made.trigger?.levels ?? [])],
      effectLevels: [...(made.effect?.levels ?? [])],
      named: b ? { trigger: b.system.triggerRegion, source: b.system.source?.uuid, triggerUuid: made.trigger?.uuid, originUuid: made.origin?.uuid } : null,
      hidden: b ? { trigger: b.system.hidden?.enabled, found: b.system.hidden?.found, source: b.system.source?.hidden?.enabled } : null,
      linked: b ? (b._source.system.linked ?? "absent") : null,
      tile: made.image ? { hidden: made.image.hidden, memo: made.image.getFlag("darsh-loot", "concealedTile"), x: made.image.x, y: made.image.y,
        w: made.image.width, elevation: made.image.elevation, levels: [...made.image.levels], src: made.image.texture.src } : null };
  };`;

/**
 * Review point 1: the origin tile sits inside the trigger, and only the trap's own sync decides whether it shows. Spotted in either
 * order, with an effect area (« one ») or the square alone (« cell »), the tile ends shown — and stays shown.
 */
async function originOrders(ctx, gm, setup) {
  const cases = [["one", "origin", 1250, 250], ["one", "trigger", 1650, 250], ["cell", "origin", 1250, 650], ["cell", "trigger", 1650, 650]];
  for ( const [area, first, x, y] of cases ) {
    const r = await gm(`
      const made = await api.createTrap({ scene, point: { x: args.x, y: args.y }, area: args.area, level: args.upper, name: "DAS test order", ...APART });
      const tile = () => scene.tiles.get(made.image.id);
      const keys = args.first === "origin" ? ["system.source.hidden.found", "system.hidden.found"] : ["system.hidden.found", "system.source.hidden.found"];
      await made.behavior.update({ [keys[0]]: true });
      await new Promise(r => setTimeout(r, 1500));
      const between = tile().hidden;
      await made.behavior.update({ [keys[1]]: true });
      await until(() => !tile().hidden, 5000);
      await new Promise(r => setTimeout(r, 1500));
      const result = { between, end: tile().hidden, memo: tile().getFlag("darsh-loot", "concealedTile") ?? "none",
        triggerMemo: made.trigger.getFlag("darsh-loot", "concealed") ?? null };
      await drop(made);
      return result;`, { ...setup, area, first, x, y });
    const expected = first === "origin" ? false : true;
    ctx.expect(r && r.between === expected && r.end === false && r.memo === "none" && r.triggerMemo === null,
      `« ${area} », ${first} spotted first: the tile ${expected ? "still hidden" : "shows"}, then shows and stays shown (${JSON.stringify(r)})`);
  }
}

/** Review point 2, TRP-110: a carrier's trap, live or spent, is refused and left as it is; once deleted, the new trap is born clean. */
async function carrierAgain(ctx, gm, setup) {
  const r = await gm(`
    const behavior = scene.regions.get(args.chest).behaviors.contents[0];
    const before = JSON.stringify(behavior.system.toObject().trap);
    const refused = await api.createTrap({ carrier: behavior });
    const kept = JSON.stringify(behavior.system.toObject().trap) === before;
    await behavior.update({ "system.trap.disarmed": true, "system.trap.armed": false, "system.trap.triggeredAt": 5, "system.trap.linked": false,
      "system.trap.hidden.found": true, "flags.darsh-loot.trapTried": { someone: true } });
    const spent = JSON.stringify(behavior.system.toObject().trap);
    const spentRefused = (await api.createTrap({ carrier: behavior })) === null && (JSON.stringify(behavior.system.toObject().trap) === spent);
    await behavior.update({ "system.trap.enabled": false });   // what « Delete the trap » writes on a container
    const made = await api.createTrap({ carrier: behavior });
    const t = behavior.system.trap;
    return { refused, kept, spentRefused, kind: made?.kind, armed: t.armed, disarmed: t.disarmed, triggeredAt: t.triggeredAt, linked: t.linked,
      found: t.hidden?.found ?? null, tried: behavior.getFlag("darsh-loot", "trapTried") ?? null };`, setup);
  ctx.expect(r && r.refused === null && r.kept, `a live trap on the chest: refused, nothing overwritten (${JSON.stringify(r)})`);
  ctx.expect(r?.spentRefused, `a spent trap on the chest: refused too, nothing overwritten (TRP-110)`);
  ctx.expect(r?.kind === "container" && r.armed === true && r.disarmed === false && r.triggeredAt === null && r.linked === true
    && r.found === false && r.tried === null, `that trap deleted: the new one is armed, hidden, locked and clean (${JSON.stringify(r)})`);
}

/** Review point 5: a scene of several levels that is not viewed, no level given — refused, nothing made. */
async function levelRefused(ctx, gm, setup) {
  const r = await gm(`
    const other = game.scenes.get(args.hex);
    await other.createEmbeddedDocuments("Level", [{ name: "Second", elevation: { bottom: 20, top: 40 } }]);
    const tiles = other.tiles.size, regions = other.regions.size;
    const made = await api.createTrap({ scene: other, cell: { i: 8, j: 8 } });
    return { made, levels: other.levels.size, tiles: other.tiles.size - tiles, regions: other.regions.size - regions };`, setup);
  ctx.expect(r && r.levels === 2 && r.made === null && r.tiles === 0 && r.regions === 0,
    `several levels, not viewed, no level: refused, nothing made (${JSON.stringify(r)})`);
}

/** The created trap moved by its trigger, then by its origin region: every element moves once (lot 3b); its image moves alone (TRP-125). */
async function movedOnce(ctx, gm, setup) {
  const r = await gm(`
    const made = await api.createTrap({ scene, point: { x: 1650, y: 1050 }, area: "one", level: args.upper, name: "DAS test moved" });
    const at = () => ({ trigger: shape(scene.regions.get(made.trigger.id)), effect: shape(scene.regions.get(made.effect.id)),
      origin: shape(scene.regions.get(made.origin.id)), tile: { x: scene.tiles.get(made.image.id).x, y: scene.tiles.get(made.image.id).y } });
    const start = at();
    const s = made.trigger._source.shapes[0];
    await made.trigger.update({ shapes: [{ ...s, x: s.x + 100 }] });
    await until(() => at().tile.x !== start.tile.x, 5000);
    await new Promise(r => setTimeout(r, 1500));
    const byTrigger = at();
    const o = made.origin._source.shapes[0];
    await made.origin.update({ shapes: [{ ...o, y: o.y + 100 }] });
    await until(() => at().trigger.y !== byTrigger.trigger.y, 5000);
    await new Promise(r => setTimeout(r, 1500));
    const byOrigin = at();
    await scene.tiles.get(made.image.id).update({ y: byOrigin.tile.y + 100 });
    await new Promise(r => setTimeout(r, 1500));
    const byTile = at();
    await drop(made);
    return { start, byTrigger, byOrigin, byTile };`, setup);
  const ok = (p, dx, dy, ty = dy) => r && p && (p.trigger.x === r.start.trigger.x + dx) && (p.trigger.y === r.start.trigger.y + dy)
    && (p.effect.x === r.start.effect.x + dx) && (p.effect.y === r.start.effect.y + dy) 
    && (p.origin.x === r.start.origin.x + dx) && (p.origin.y === r.start.origin.y + dy) && (p.tile.x === r.start.tile.x + dx) && (p.tile.y === r.start.tile.y + ty);
  ctx.expect(ok(r?.byTrigger, 100, 0), `moved by its trigger: effect area, origin region and its image follow, once (${JSON.stringify(r?.byTrigger)})`);
  ctx.expect(ok(r?.byOrigin, 100, 100), `moved by its origin region: trigger, effect area and image follow, once (${JSON.stringify(r?.byOrigin)})`);
  ctx.expect(ok(r?.byTile, 100, 100, 200), `its image moved: it moves alone (${JSON.stringify(r?.byTile)})`);
}

/**
 * Lot 3c review, second round (secrecy), on the PLAYER's client: a decoration tile on a created trap's square stays shown; the created
 * origin stays hidden once the trap is disarmed, and once the GM removes it from the trap; a trap out of play whose origin is marked
 * found meanwhile shows its tile when it comes back in play (not hidden for good).
 */
async function secrecy(ctx, gm, setup) {
  const made = await gm(`
    // The decoration is there first: the trap made on its square must not hide it (the trigger's sync runs when the trap is made).
    const [deco] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/item-bag.svg" }, x: 1100, y: 300, width: 100,
      height: 100, levels: [args.ground], hidden: false }]);
    const one = await api.createTrap({ scene, point: { x: 1150, y: 350 }, area: "one", level: args.ground, name: "DAS test secret", ...APART });
    const two = await api.createTrap({ scene, point: { x: 1150, y: 750 }, area: "one", level: args.ground, name: "DAS test out of play", ...APART });
    await new Promise(r => setTimeout(r, 1500));
    return { one: { behavior: one.behavior.uuid, trigger: one.trigger.id, effect: one.effect.id, origin: one.origin.id, image: one.image.id },
      two: { behavior: two.behavior.uuid, trigger: two.trigger.id, effect: two.effect.id, origin: two.origin.id, image: two.image.id }, deco: deco.id };`, setup);
  if ( !ctx.expect(made?.deco, `secrecy: two traps and a decoration tile made (${JSON.stringify(made)})`) ) return;
  const look = () => ctx.asPlayer(`
    const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.level ) await scene.view({ level: args.level });
    for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000));
    const seen = id => { const t = scene.tiles.get(id); return t ? (!t.hidden && !!t.object?.visible) : null; };
    return { gm: game.user.isGM, deco: seen(args.deco), one: seen(args.one), two: seen(args.two) };`,
  { scene: setup.scene, level: setup.ground, deco: made.deco, one: made.one.image, two: made.two.image });
  const gmDo = code => gm(`${code}; await new Promise(r => setTimeout(r, 1500)); return true;`, { ...setup, made });
  const states = {};
  states.made = await look();
  await gmDo(`await fromUuidSync(args.made.one.behavior).update({ "system.disarmed": true })`);
  states.disarmed = await look();
  await gmDo(`await fromUuidSync(args.made.one.behavior).update({ "system.source.uuid": null })`);
  states.removed = await look();
  const mask = on => gmDo(`
    const { maskTrapGroup } = await import("/modules/darsh-loot/scripts/runtime/trap-mask.mjs");
    const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
    await maskTrapGroup(trapHandle(fromUuidSync(args.made.two.behavior)), ${on})`);
  await mask(true);
  await gmDo(`await fromUuidSync(args.made.two.behavior).update({ "system.source.hidden.found": true })`);
  states.outFound = await look();
  await mask(false);
  states.back = await look();
  const gmSide = await gm(`
    const t = scene.tiles.get(args.made.one.image);
    const out = { removedHidden: t?.hidden ?? null, memo: t?.getFlag("darsh-loot", "concealedTile") ?? "none" };
    for ( const m of [args.made.one, args.made.two] ) await drop({ trigger: scene.regions.get(m.trigger), effect: scene.regions.get(m.effect), origin: scene.regions.get(m.origin), image: scene.tiles.get(m.image) });
    await scene.deleteEmbeddedDocuments("Tile", [args.made.deco]);
    return out;`, { ...setup, made });
  ctx.log(`secrecy, player: ${JSON.stringify(states)}`);
  ctx.expect(states.made && !states.made.gm && states.made.deco === true && states.made.one === false,
    `a decoration tile on the trigger stays shown, the origin hidden (${JSON.stringify(states.made)})`);
  ctx.expect(states.disarmed?.one === false, `disarmed, origin never spotted: the origin tile stays hidden (${JSON.stringify(states.disarmed)})`);
  ctx.expect(states.removed?.one === false && gmSide?.removedHidden === true && gmSide.memo === "none",
    `origin removed from the trap: the tile stays hidden, no memo left (${JSON.stringify([states.removed, gmSide])})`);
  ctx.expect(states.outFound?.two === false && states.back?.two === true,
    `out of play, origin found meanwhile: hidden while out, shown once back in play (${JSON.stringify([states.outFound, states.back])})`);
}

/**
 * Lot 3c review, point 4, on the PLAYER's client: a created trap converted into a hazard (as an older version did; only the bench can now, TRP-138) shows its origin tile (a hazard is always visible); its
 * one-square trigger, kept for later, is still one of the trap's elements (out of play hides it); a trap again, everything is given back
 * and the tile is hidden again.
 */
async function hazardRoundTrip(ctx, gm, setup) {
  const made = await gm(`
    const one = await api.createTrap({ scene, point: { x: 1550, y: 350 }, area: "one", level: args.ground, name: "DAS test hazard" });
    await new Promise(r => setTimeout(r, 1000));
    return { behavior: one.behavior.uuid, trigger: one.trigger.id, triggerUuid: one.trigger.uuid, effect: one.effect.id,
      origin: one.origin.id, image: one.image.id };`, setup);
  if ( !ctx.expect(made?.origin, `hazard: a trap made (${JSON.stringify(made)})`) ) return;
  const look = () => ctx.asPlayer(`
    const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.level ) await scene.view({ level: args.level });
    for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000));
    const t = scene.tiles.get(args.image);
    return { gm: game.user.isGM, tile: t ? (!t.hidden && !!t.object?.visible) : null };`, { scene: setup.scene, level: setup.ground, image: made.image });
  const gmRead = code => gm(`
    const { trapsOfElement } = await import("/modules/darsh-loot/scripts/adapter/trap-group.mjs");
    const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
    const { maskTrapGroup } = await import("/modules/darsh-loot/scripts/runtime/trap-mask.mjs");
    const b = fromUuidSync(args.made.behavior);
    ${code}`, { ...setup, made });
  const trap = await look();
  const asHazard = await gmRead(`
    await api.mcp.hazardSet({ uuid: b.uuid });
    await new Promise(r => setTimeout(r, 1500));
    const listed = trapsOfElement(scene.regions.get(args.made.trigger)).length;
    await maskTrapGroup(trapHandle(b), true);
    const maskedTrigger = scene.regions.get(args.made.trigger).hidden;
    await maskTrapGroup(trapHandle(b), false);
    return { variant: b.system.variant, triggerRegion: b.system.triggerRegion, source: b.system.source.hidden.enabled, listed, maskedTrigger,
      shownAfter: scene.regions.get(args.made.trigger).hidden };`);
  await pause(1000);
  const hazard = await look();
  const back = await gmRead(`
    await api.mcp.hazardSet({ uuid: b.uuid, hazard: false });
    await new Promise(r => setTimeout(r, 1500));
    const t = scene.tiles.get(args.made.image);
    return { variant: b.system.variant, triggerRegion: b.system.triggerRegion, minSize: b.system.minSize, source: b.system.source.hidden.enabled,
      found: b.system.source.hidden.found, tileHidden: t.hidden, memo: t.getFlag("darsh-loot", "concealedTile") ?? "none" };`);
  const trapAgain = await look();
  await gm(`await drop({ trigger: scene.regions.get(args.made.trigger), effect: scene.regions.get(args.made.effect),
    origin: scene.regions.get(args.made.origin), image: scene.tiles.get(args.made.image) }); return true;`, { ...setup, made });
  ctx.log(`hazard round trip: ${JSON.stringify({ trap, asHazard, hazard, back, trapAgain })}`);
  ctx.expect(trap?.tile === false && hazard?.tile === true && asHazard?.variant === "hazard" && asHazard.triggerRegion === null
    && asHazard.source === false, `made a hazard: the player sees its origin tile, not findable (${JSON.stringify([trap, asHazard, hazard])})`);
  ctx.expect(asHazard?.listed >= 1 && asHazard.maskedTrigger === true && asHazard.shownAfter === false,
    `its kept trigger is still the trap's: listed, hidden out of play, back after (${JSON.stringify(asHazard)})`);
  ctx.expect(back?.variant === "trap" && back.triggerRegion === made.triggerUuid && back.source === true && back.found === false
    && back.tileHidden === true && back.memo === false && trapAgain?.tile === false,
    `a trap again: trigger and origin spotting given back, the tile hidden again (${JSON.stringify([back, trapAgain])})`);
}

/**
 * Lot 3c final review, point 1, on the PLAYER's client, three times in a row: a trap out of play whose origin is found meanwhile shows
 * its origin tile once back in play — a created trap of area « one » (its tile inside the effect area that carries the behavior) and a
 * trapped door whose origin is a tile. The order of the writes used to decide it; now one owner does.
 */
async function backInPlay(ctx, gm, setup) {
  const made = await gm(`
    const one = await api.createTrap({ scene, point: { x: 1550, y: 750 }, area: "one", level: args.ground, name: "DAS test back in play", ...APART });
    const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1800, 1100, 1800, 1300], door: 1 }]);
    await api.createTrap({ carrier: door });
    const [statue] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/statue.svg" }, x: 1700, y: 1150, width: 100,
      height: 100, levels: [args.ground], hidden: false }]);
    await door.update({ "flags.darsh-loot.trap.source": { uuid: statue.uuid, likeTrigger: false, hidden: { enabled: true, found: false } } });
    await new Promise(r => setTimeout(r, 1500));
    return { zone: one.behavior.uuid, zoneTile: one.image.id, zoneRegions: [one.trigger.id, one.effect.id, one.origin.id], door: door.uuid, doorTile: statue.id };`, setup);
  if ( !ctx.expect(made?.doorTile, `back in play: a zone and a door with a tile origin (${JSON.stringify(made)})`) ) return;
  const look = () => ctx.asPlayer(`
    const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.level ) await scene.view({ level: args.level });
    for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000));
    const seen = id => { const t = scene.tiles.get(id); return t ? (!t.hidden && !!t.object?.visible) : null; };
    return { zone: seen(args.zone), door: seen(args.door) };`, { scene: setup.scene, level: setup.ground, zone: made.zoneTile, door: made.doorTile });
  const round = () => gm(`
    const { maskTrapGroup } = await import("/modules/darsh-loot/scripts/runtime/trap-mask.mjs");
    const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
    const zone = fromUuidSync(args.made.zone), door = fromUuidSync(args.made.door);
    await zone.update({ "system.source.hidden.found": false });
    await door.update({ "flags.darsh-loot.trap.source.hidden.found": false });
    await new Promise(r => setTimeout(r, 1000));
    await maskTrapGroup(trapHandle(zone), true);
    await maskTrapGroup(trapHandle(door), true);
    await zone.update({ "system.source.hidden.found": true });
    await door.update({ "flags.darsh-loot.trap.source.hidden.found": true });
    await new Promise(r => setTimeout(r, 1000));
    const out = { zone: scene.tiles.get(args.made.zoneTile).hidden, door: scene.tiles.get(args.made.doorTile).hidden };
    await maskTrapGroup(trapHandle(zone), false);
    await maskTrapGroup(trapHandle(door), false);
    await new Promise(r => setTimeout(r, 2000));
    const t = id => ({ hidden: scene.tiles.get(id).hidden, memo: scene.tiles.get(id).getFlag("darsh-loot", "concealedTile") ?? "none",
      was: scene.tiles.get(id).getFlag("darsh-loot", "trapMaskWas") ?? "none" });
    return { whileOut: out, back: { zone: t(args.made.zoneTile), door: t(args.made.doorTile) } };`, { ...setup, made });
  for ( let i = 1; i <= 3; i++ ) {
    const r = await round();
    const seen = await look();
    ctx.log(`back in play, round ${i}: ${JSON.stringify({ r, seen })}`);
    ctx.expect(r?.whileOut.zone === true && r.whileOut.door === true && r.back.zone.hidden === false && r.back.door.hidden === false
      && r.back.zone.memo === "none" && r.back.door.memo === "none" && seen?.zone === true && seen.door === true,
      `round ${i}: out of play, found meanwhile — hidden while out; back in play, both origin tiles shown to the player (${JSON.stringify([r, seen])})`);
  }
  await gm(`
    for ( const id of args.made.zoneRegions ) if ( scene.regions.has(id) ) await scene.regions.get(id).delete({ dloTrapDelete: true });
    for ( const id of [args.made.zoneTile, args.made.doorTile] ) if ( scene.tiles.has(id) ) await scene.tiles.get(id).delete({ dloTrapDelete: true });
    await fromUuidSync(args.made.door)?.delete({ dloTrapDelete: true });
    return true;`, { ...setup, made });
}

/** Final review, case B, PLAYER's client: a chest whose image is another, spotted trap's origin — chest out of play hides it, back shows it. */
async function chestImage(ctx, gm, setup) {
  const made = await gm(`
    const [image] = await scene.createEmbeddedDocuments("Tile", [{ texture: { src: "icons/svg/chest.svg" }, x: 300, y: 1500, width: 100,
      height: 100, levels: [args.ground], hidden: false }]);
    const [chest] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test chest image", levels: [args.ground],
      shapes: [{ type: "rectangle", x: 300, y: 1500, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "Chest" }],
      flags: { "darsh-loot": { tile: image.id } } }]);
    const other = await api.createTrap({ scene, point: { x: 750, y: 1550 }, area: "cell", level: args.ground, name: "DAS test other", ...APART });
    await other.behavior.update({ "system.source": { uuid: image.uuid, hidden: { enabled: true, found: true } } });
    await new Promise(r => setTimeout(r, 1500));
    return { image: image.id, chest: chest.id, other: { trigger: other.trigger.id, origin: other.origin.id, image: other.image.id } };`, setup);
  const look = () => ctx.asPlayer(`
    const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.level ) await scene.view({ level: args.level });
    for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000));
    const t = scene.tiles.get(args.image);
    return t ? (!t.hidden && !!t.object?.visible) : null;`, { scene: setup.scene, level: setup.ground, image: made?.image });
  const mask = on => gm(`await scene.regions.get(args.made.chest).update({ hidden: ${on} }); await new Promise(r => setTimeout(r, 2000)); return true;`,
    { ...setup, made });
  const seen = { before: await look() };
  await mask(true);
  seen.out = await look();
  await mask(false);
  seen.back = await look();
  await gm(`for ( const id of [args.made.chest, args.made.other.trigger, args.made.other.origin] ) await scene.regions.get(id)?.delete({ dloTrapDelete: true });
    for ( const id of [args.made.image, args.made.other.image] ) await scene.tiles.get(id)?.delete({ dloTrapDelete: true }); return true;`, { ...setup, made });
  ctx.expect(seen.before === true && seen.out === false && seen.back === true,
    `a chest whose image is another, spotted trap's origin: out of play hides it, back shows it (${JSON.stringify(seen)})`);
}

export default {
  name: "loot — lot 3c: create a trap with its three elements; the effect area in red for the player once spotted",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const player = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && player && a.testUserPermission(player, "OWNER"));
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const TEST = { "darsh-loot": { test: true } };
      const made = await Scene.create({ name: "DAS Loot — trap creation (test)", width: 2000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const ground = made.levels.contents[0];
      await ground.update({ name: "Ground", elevation: { bottom: 0, top: 20 } });
      const [upper] = await made.createEmbeddedDocuments("Level", [{ name: "Upper", elevation: { bottom: 20, top: 40 } }]);
      const hex = await Scene.create({ name: "DAS Loot — trap creation hex (test)", width: 2000, height: 2000, padding: 0,
        grid: { type: CONST.GRID_TYPES.HEXODDR, size: 100, distance: 5 }, flags: TEST });
      const tokens = actor ? await made.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 300,
        elevation: 0, level: ground.id, sight: { enabled: true, range: 60 } }]) : [];
      const [chest] = await made.createEmbeddedDocuments("Region", [{ name: "DAS test chest", levels: [ground.id],
        shapes: [{ type: "rectangle", x: 1500, y: 1500, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "Chest" }] }]);
      return { previous, scene: made.id, hex: hex.id, ground: ground.id, upper: upper.id, token: tokens[0]?.id ?? null, actor: actor?.id ?? null,
        chest: chest.id, setting: game.settings.get("darsh-loot", "trapArea") };`, { scene: null });
    if ( setup?.scene ) {
      ctx.restore(() => gm(`
        const p = args.previous;
        if ( p.active ) await game.scenes.get(p.active)?.activate();
        if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
        const stores = (scene?.regions?.contents ?? []).flatMap(r => r.behaviors.contents.map(b => b.system?.actor)).filter(Boolean);
        await scene?.delete();
        await game.scenes.get(args.hex)?.delete();
        for ( const uuid of stores ) { const a = fromUuidSync(uuid, { strict: false }); if ( a?.documentName === "Actor" && a.getFlag("darsh-loot", "containerOf") ) await a.delete(); }
        return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
      // Activated, then the GM views the upper level: short calls (a single long one timed out on the bench).
      await gm(`scene.activate(); return !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 15000));`, setup);
      await pause(1500);
      setup.viewed = await gm(`
        if ( canvas.level?.id !== args.upper ) scene.view({ level: args.upper });
        return !!(await until(() => (canvas.scene?.id === scene.id) && canvas.ready && (canvas.level?.id === args.upper), 15000));`, setup);
      await pause(1000);
    }
    if ( !ctx.expect(setup?.scene && setup.viewed, `scenes ready, the GM views the upper level (${JSON.stringify(setup)})`) ) return;

    // 1. Default size, viewed level.
    const one = await gm(`return describe(await api.createTrap({ scene, point: { x: 550, y: 550 }, name: "DAS test trap" }));`, setup);
    ctx.log(`one around: ${JSON.stringify(one)}`);
    ctx.expect(setup.setting === "one", `the world setting trapArea exists, « one » by default (${setup.setting})`);
    ctx.expect(one?.kind === "zone" && one.trigger && one.effect && one.origin && (one.trigger !== one.effect), "three elements: trigger, effect area, origin");
    ctx.expect(one?.originKind === "Region" && one.originColor === "#8e6fc8" && JSON.stringify(one.originShape) === JSON.stringify(one.triggerShape)
      && one.imageOf.origin === true && one.imageOf.trigger === null && one.originLevels.join() === setup.upper,
      `the origin is a purple region on the trigger's square, the image is its own, the trigger has none (${JSON.stringify([one?.originKind, one?.originColor, one?.originShape, one?.imageOf])})`);
    ctx.expect(JSON.stringify(one?.triggerShape) === JSON.stringify({ type: "rectangle", x: 500, y: 500, w: 100, h: 100, n: null }),
      `the trigger is the one square (${JSON.stringify(one?.triggerShape)})`);
    ctx.expect(JSON.stringify(one?.effectShape) === JSON.stringify({ type: "rectangle", x: 400, y: 400, w: 300, h: 300, n: null }),
      `the effect area is 3 × 3 around it (${JSON.stringify(one?.effectShape)})`);
    ctx.expect(one?.named && (one.named.trigger === one.named.triggerUuid) && (one.named.source === one.named.originUuid),
      `the trap names its trigger and its origin (${JSON.stringify(one?.named)})`);
    ctx.expect(one?.tile && one.tile.hidden === true && one.tile.memo === false && one.tile.x === 550 && one.tile.y === 550 && one.tile.w === 100,
      `its image is a tile on the trigger, hidden, with its memo (${JSON.stringify(one?.tile)})`);
    ctx.expect(one?.hidden?.trigger === true && one.hidden.found === false && one.hidden.source === true, "born hidden: trigger and origin to discover");
    ctx.expect([true, "absent"].includes(one?.linked), `born locked (linked: ${one?.linked})`);
    ctx.expect(one?.triggerLevels.join() === setup.upper && one.effectLevels.join() === setup.upper && one.tile.levels.join() === setup.upper
      && one.tile.elevation === 20, `on the viewed level, the tile on its floor (${JSON.stringify([one?.triggerLevels, one?.tile?.levels, one?.tile?.elevation])})`);
    const tokens = await gm(`return scene.tokens.size;`, setup);
    ctx.expect(tokens === (setup.token ? 1 : 0), `no token made for the trap (TRP-13: ${tokens} token(s))`);

    // 2. The other sizes.
    const sizes = await gm(`
      const cell = describe(await api.createTrap({ scene, point: { x: 850, y: 250 }, area: "cell", level: args.ground }));
      const two = describe(await api.createTrap({ scene, cell: { i: 10, j: 10 }, area: "two", level: args.ground }));
      return { cell, two };`, setup);
    ctx.expect(sizes?.cell.trigger === sizes?.cell.effect && sizes.cell.named.trigger === null && sizes.cell.triggerLevels.join() === setup.ground,
      `« the square alone »: one region, trigger and effect area at once (${JSON.stringify(sizes?.cell?.triggerShape)})`);
    ctx.expect(sizes?.cell.originKind === "Region" && sizes.cell.origin !== sizes.cell.trigger, `« the square alone »: an origin region of its own`);
    ctx.expect(JSON.stringify(sizes?.two.effectShape) === JSON.stringify({ type: "rectangle", x: 800, y: 800, w: 500, h: 500, n: null }),
      `« two squares »: 5 × 5 (${JSON.stringify(sizes?.two?.effectShape)})`);

    // 3. Hex grid.
    const hex = await gm(`
      const other = game.scenes.get(args.hex);
      const made = describe(await api.createTrap({ scene: other, cell: { i: 5, j: 5 }, area: "one" }));
      return { ...made, tiles: other.tiles.size, regions: other.regions.size };`, setup);
    ctx.expect(hex?.triggerShape?.type === "grid" && hex.triggerShape.n === 1 && hex.effectShape?.type === "grid" && hex.effectShape.n === 7 && hex.tiles === 1
      && hex.regions === 3 && hex.originShape?.n === 1,
      `hex grid: one hex, then the 7 hexes around, the origin one hex (${JSON.stringify([hex?.triggerShape, hex?.effectShape, hex?.originShape])})`);

    // 4. A container as carrier.
    const carrier = await gm(`
      const behavior = scene.regions.get(args.chest).behaviors.contents[0];
      const tiles = scene.tiles.size;
      const made = await api.createTrap({ carrier: behavior });
      return { kind: made.kind, enabled: behavior.system.trap.enabled, effect: behavior.system.trap.effectRegion, tiles: scene.tiles.size - tiles };`, setup);
    ctx.expect(carrier?.kind === "container" && carrier.enabled === true && carrier.effect === null && carrier.tiles === 0,
      `a trapped container: its trap on, no effect area, no tile (${JSON.stringify(carrier)})`);

    // Lot 3c review: one owner for the origin tile, the carrier's clean state, the level refusal, a created trap moved as one block.
    await originOrders(ctx, gm, setup);
    await carrierAgain(ctx, gm, setup);
    await levelRefused(ctx, gm, setup);
    await movedOnce(ctx, gm, setup);

    // 5. Player side.
    if ( !setup.token ) { ctx.log("no character owned by « claude player »: player side not applicable"); return; }
    const trap = await gm(`
      const made = await api.createTrap({ scene, point: { x: 550, y: 350 }, area: "one", level: args.ground, name: "DAS test seen trap", ...APART });
      return { behavior: made.behavior.uuid, trigger: made.trigger.id, effect: made.effect.id, image: made.image.id };`, setup);
    // `force: false` reads what is drawn without redrawing first: what the module's own hooks drew.
    const look = (force = true) => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id || canvas.level?.id !== args.level ) await scene.view({ level: args.level });
      for ( let i = 0; i < 40 && (!canvas.ready || canvas.loading); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1000));
      if ( args.force ) canvas.tokens.get(args.token)?.control({ releaseOthers: true });
      const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
      if ( args.force ) highlight.redraw();
      const s = highlight.highlightState();
      const tile = scene.tiles.get(args.image);
      const bounds = canvas.interface.children.find(c => c.name === "darsh-loot.highlight")?.getLocalBounds();
      return { gm: game.user.isGM, traps: s.traps, effects: s.effects, drawn: s.drawn, wide: Math.round(bounds?.width ?? 0), tileHidden: tile?.hidden ?? null, tileVisible: !!tile?.object?.visible };`,
    { scene: setup.scene, level: setup.ground, token: setup.token, image: trap?.image, force });
    const write = changes => gm(`await fromUuidSync(args.behavior).update(args.changes); await new Promise(r => setTimeout(r, 1500)); return true;`,
      { ...setup, behavior: trap?.behavior, changes });
    const states = {};
    states.hidden = await look();
    await write({ "system.hidden.found": true });
    states.trigger = await look();
    await write({ "system.source.hidden.found": true });
    states.origin = await look();
    await write({ "system.armed": false, "system.rearm": "never", "system.triggeredAt": 0 });
    states.fired = await look();
    await write({ "system.armed": true });
    states.armed = await look();
    // Gone off, re-armed by delay (1 minute): the world clock moves on, the area comes back with no other change (review point 3).
    await write({ "system.armed": false, "system.rearm": "time", "system.delay": 1, "system.triggeredAt": await gm(`return game.time.worldTime;`, setup) });
    states.waiting = await look();
    await gm(`await game.time.advance(120); await new Promise(r => setTimeout(r, 1500)); return true;`, setup);
    states.rearmed = await look(false);
    await gm(`await game.time.advance(-120); return true;`, setup);
    await write({ "system.armed": true, "system.rearm": "never" });
    await write({ "system.disarmed": true });
    states.disarmed = await look();
    ctx.log(`player: ${JSON.stringify(states)}`);
    if ( !ctx.expect(states.hidden && !states.hidden.gm, `a player client (${JSON.stringify(states.hidden)})`) ) return;
    ctx.expect(states.hidden.traps === 0 && states.hidden.effects === 0 && states.hidden.tileHidden === true && !states.hidden.tileVisible,
      `not spotted: nothing drawn, the tile hidden (${JSON.stringify(states.hidden)})`);
    ctx.expect(states.trigger.traps >= 1 && states.trigger.effects === 1 && states.trigger.tileHidden === true,
      `the trigger spotted: trigger and effect area in red, the tile still hidden (${JSON.stringify(states.trigger)})`);
    ctx.expect(states.origin.tileHidden === false && states.origin.tileVisible && states.origin.effects === 1,
      `the origin spotted: the tile shows (${JSON.stringify(states.origin)})`);
    ctx.expect(states.fired.effects === 0 && states.fired.traps >= 1, `gone off, not rearmed: the area goes, the trigger stays (${JSON.stringify(states.fired)})`);
    ctx.expect(states.armed.effects === 1, `armed again: the area is back (${JSON.stringify(states.armed)})`);
    // One outline for all the squares (TRP-170): what is really drawn grows, the number of lines does not.
    ctx.expect(states.waiting.effects === 0 && states.rearmed.effects === 1 && states.waiting.wide > 0 && states.rearmed.wide > states.waiting.wide,
      `re-armed by delay: the area is drawn again when the clock moves, with no forced redraw (${JSON.stringify([states.waiting, states.rearmed])})`);
    ctx.expect(states.disarmed.traps === 0 && states.disarmed.effects === 0, `disarmed: nothing drawn (${JSON.stringify(states.disarmed)})`);
    await secrecy(ctx, gm, setup);
    await hazardRoundTrip(ctx, gm, setup);
    await backInPlay(ctx, gm, setup);
    await chestImage(ctx, gm, setup);
    await pause(200);
  }
};
