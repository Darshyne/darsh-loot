/**
 * TRP-142, TRP-143: a trap dropped on the scene is one hidden trap token, and nothing else. At the GM and on the real client of
 * « claude player »:
 *  1. a trap actor of the world: one hidden, unlinked token of that actor on the square, armed, never found, its prototype's DC kept; no
 *     window, no tile; the region that hears the steps is not shown on the regions layer nor in the sidebar;
 *  2. the player sees nothing: no token, no line;
 *  3. a premium trap actor dropped twice: two tokens, one world copy, in the folder of the trap actors;
 *  4. an item marked « trap »: a token of its carrier actor; an ordinary NPC is left to Foundry;
 *     and every trap placed, a marked beast included, is an object for the engine (no shadow, TRP-162);
 *  5. a creature walks on it: it goes off on that creature alone, not on the one beside it.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-142/143: a trap dropped is one hidden trap token",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, drop");
    if ( !set ) return;
    const { s, gm, player } = set;

    // 1. A trap actor of the world.
    const own = await gm(`
      const before = count();
      const { vetoed, token } = await drop("Actor", args.darts, 450, 450);
      const region = token ? autoRegionOf(token) : null;
      canvas.regions.activate(); await wait(600);
      const onLayer = region?.object?.isVisible ?? null, shown = region?.object?.visible ?? null;
      ui.sidebar.changeTab?.("placeables", "primary"); await wait(1500);
      const listed = [...document.querySelectorAll(".placeable-entry.region")].map(li => li.dataset.entryId);
      canvas.tokens.activate(); await wait(300);
      const raw = token?.getFlag(L, "trap");
      return { vetoed, trap: token?.id, after: count(), before, x: token?.x, y: token?.y, hidden: token?.hidden, linked: token?.actorLink, actor: token?.baseActor?.uuid,
        disposition: token?.disposition === CONST.TOKEN_DISPOSITIONS.SECRET, raw, windows: TrapEditor.open.size, region: !!region, locked: region?.locked, onLayer, shown,
        listed: listed.includes(region?.id) };`);
    ctx.log(`own: ${JSON.stringify(own)}`);
    if ( !ctx.expect(own?.vetoed && own.trap && own.after.tokens === own.before.tokens + 1, "a trap actor dropped: one token more") ) return;
    s.trap = own.trap;
    ctx.expect(own.x === 400 && own.y === 400 && own.hidden && own.linked === false && own.actor === s.darts && own.disposition,
      "on its square, hidden from the players, an unlinked token of the actor dropped, neither friend nor foe");
    ctx.expect(own.raw?.effectOn === "opener" && own.raw.armed === true && own.raw.hidden?.found === false && own.raw.disarmDc === 19,
      `armed, never found, its actor's settings kept (${JSON.stringify(own.raw)})`);
    ctx.expect(own.windows === 0 && own.after.tiles === own.before.tiles, "no window opens, no image is added");
    ctx.expect(own.region && own.locked && own.onLayer === false && !own.shown && !own.listed,
      `the region that hears the steps: never shown on the regions layer, nor in the sidebar (${JSON.stringify([own.onLayer, own.shown, own.listed])})`);

    // 2. The player.
    const seen = await player(`return { gm: game.user.isGM, token: !!trap()?.object?.visible, lines: highlight.highlightState().traps };`);
    ctx.expect(seen && !seen.gm && !seen.token && seen.lines === 0, `the player sees nothing (${JSON.stringify(seen)})`);

    // 3 and 4. A premium actor, a marked item, an ordinary NPC.
    const others = await gm(`
      const out = { objects: {} };
      /** TRP-162: an object for the engine, so without a shadow (DAS · Shadows & Ambience reads this flag). */
      const object = token => token?.getFlag("dnd5e-combat", "object") === true;
      out.objects.world = object(trap());
      const DMG = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra";
      if ( game.packs.get("dnd-dungeon-masters-guide.actors") ) {
        const actors = game.actors.size;
        const [a, b] = [await drop("Actor", DMG, 650, 450), await drop("Actor", DMG, 850, 450)];
        out.objects.premium = object(a.token) && object(b.token);
        out.dmg = { tokens: !!a.token && !!b.token, same: a.token?.baseActor === b.token?.baseActor, world: !a.token?.baseActor?.pack, more: game.actors.size - actors,
          folder: !!a.token?.baseActor?.folder?.getFlag(L, "trapActors") || !a.token?.baseActor?.getFlag(L, "trapCopy"), hidden: a.token?.hidden && b.token?.hidden };
      }
      const item = await Item.implementation.create({ name: "DAS test bell trap", type: "equipment", flags: { [L]: { test: true, trap: true } } });
      const m = await drop("Item", item.uuid, 1050, 450);
      out.item = { token: !!m.token, from: m.token?.baseActor?.getFlag(L, "fromItem") === item.uuid };
      out.objects.item = object(m.token);
      const beast = await Actor.implementation.create({ name: "DAS test marked beast", type: "npc", flags: { [L]: { test: true } }, system: { details: { type: { value: "beast" } } },
        prototypeToken: { flags: { [L]: { trap: { enabled: true } } } } });
      out.objects.marked = object((await drop("Actor", beast.uuid, 1450, 450)).token);
      out.npc = { vetoed: (await drop("Actor", args.plain, 1250, 450)).vetoed };
      out.windows = TrapEditor.open.size;
      return out;`);
    ctx.log(`others: ${JSON.stringify(others)}`);
    if ( others?.dmg ) ctx.expect(others.dmg.tokens && others.dmg.same && others.dmg.world && others.dmg.more <= 1 && others.dmg.folder && others.dmg.hidden,
      `a premium trap dropped twice: two hidden tokens of one world actor, in the trap actors' folder (${JSON.stringify(others.dmg)})`);
    else ctx.log("premium traps not installed: not checked");
    ctx.expect(others?.item?.token && others.item.from, "an item marked « trap »: a token of its carrier actor");
    ctx.expect(others?.npc?.vetoed === false && others.windows === 0, "an ordinary NPC is left to Foundry; no window opened");

    ctx.expect(others && Object.values(others.objects).every(Boolean) && Object.keys(others.objects).length >= 3,
      `TRP-162: whatever was dropped, an object for the engine, so no shadow (${JSON.stringify(others?.objects)})`);

    // 5. It goes off on whoever sets it off.
    const fired = await gm(`
      let seen = null;
      const id = Hooks.on("darsh-loot.trapFired", d => { seen = { targets: d.targets.map(t => t.id), by: d.triggerer?.id, area: d.effectRegion?.id ?? null }; });
      await scene.tokens.get(args.walker).update({ x: 300, y: 500 }, { teleport: true }); await wait(500);
      const beside = await scene.createEmbeddedDocuments("Token", [{ name: "DAS test beside", actorId: fromUuidSync(args.plain).id, x: 500, y: 400, level: args.level }]);
      await scene.tokens.get(args.walker).update({ x: 400, y: 400 });
      await until(() => seen, 10000);
      Hooks.off("darsh-loot.trapFired", id); await wait(1500);
      await scene.deleteEmbeddedDocuments("Token", beside.map(t => t.id));
      return { seen, armed: settings().armed, triggeredAt: settings().triggeredAt };`);
    ctx.log(`fired: ${JSON.stringify(fired)}`);
    ctx.expect(fired?.seen?.by === s.walker && fired.seen.targets.join() === s.walker && fired.seen.area === null && fired.armed === false,
      `stepped on, it goes off on that creature alone (${JSON.stringify(fired?.seen)})`);
  }
};
