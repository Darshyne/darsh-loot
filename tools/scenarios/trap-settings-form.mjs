/**
 * The trap settings form (`apps/trap-fieldset.mjs` `trapFieldset`, moved out of runtime/traps.mjs on 2026-12-08), inserted by
 * runtime/traps.mjs into the core's config windows, GM side. On a temporary scene with a door and an NPC token:
 *  1. a door's config window gets « DAS · Trapped door »: the five sections (trap, area, source, trigger, arming), the actor field;
 *     edited and submitted, the values land in `flags.darsh-loot.trap` of the wall;
 *  2. an NPC token's config window gets the trap block in its Identity tab: the « Trap » box, the rest folded until it is ticked,
 *     the region pickers of a placed token;
 *  3. the NPC's prototype token window gets the same block, without the region and source fields (a placed token only).
 * Restored: scene, actor, open windows.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/trap-settings-form.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "loot — the trap settings form in the door, token and prototype token windows",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;

    const setup = await gm(`
      const previous = canvas.scene?.id ?? null;
      const scene = await Scene.create({ name: "DAS Loot — trap form (test)", width: 1000, height: 1000, padding: 0,
        grid: { size: 100, distance: 5 }, flags: { "darsh-loot": { test: true } } });
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [300, 500, 500, 500], door: 1 }]);
      const actor = await Actor.create({ name: "DAS trap form (test)", type: "npc", flags: { "darsh-loot": { test: true } } });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, x: 600, y: 600 }]);
      await scene.view();
      return { previous, scene: scene.id, door: door.id, actor: actor.id, token: token.id };`);
    if ( !ctx.expect(setup?.scene, `scene with a door and an NPC token (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) {
        if ( ["WallConfig", "TokenConfig", "PrototypeTokenConfig"].includes(app.constructor.name) ) await app.close();
      }
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    // 1. The door: the fieldset, its sections, and a submit that writes the flags.
    const door = await gm(`
      const wall = game.scenes.get(args.scene).walls.get(args.door);
      const app = wall.sheet;
      await app.render({ force: true });
      let fs = null;
      for ( let i = 0; (i < 40) && !fs; i++ ) { await new Promise(r => setTimeout(r, 100)); fs = app.element?.querySelector(".dlo-wall-trap"); }
      if ( !fs ) return { found: false };
      const sections = [...fs.querySelectorAll("[data-dlo-section]")].map(s => s.dataset.dloSection);
      const field = n => fs.querySelector('[name="flags.darsh-loot.trap.' + n + '"]');
      const out = { found: true, sections, legend: fs.querySelector("legend")?.textContent ?? "", actor: !!field("actor"),
        effectRegion: !!field("effectRegion"), trigger: !!field("trigger"), height: !!field("height") };
      field("enabled").checked = true;
      field("disarmDc").value = "17";
      field("trigger").value = "pick";
      await app.submit();
      await new Promise(r => setTimeout(r, 500));
      out.saved = wall.getFlag("darsh-loot", "trap") ?? null;
      await app.close();
      return out;`, setup);
    ctx.log(`door: ${JSON.stringify(door)}`);
    if ( !ctx.expect(door?.found, "the door's config window has the trap fieldset") ) return;
    ctx.expect(JSON.stringify(door.sections) === JSON.stringify(["Trap", "Area", "Source", "Trigger", "Arming"]),
      `five sections in order (${door.sections})`);
    ctx.expect(door.legend.trim().length > 0 && !door.legend.includes("DLO."), `translated legend (« ${door.legend} »)`);
    ctx.expect(door.actor && door.effectRegion && door.trigger && !door.height, "door fields: actor, effect region, trigger, no height");
    ctx.expect(door.saved?.enabled === true && Number(door.saved?.disarmDc) === 17 && door.saved?.trigger === "pick",
      `submitted values saved on the wall (${JSON.stringify(door.saved)})`);

    // 2 and 3. The placed NPC token, then its prototype.
    const tokens = await gm(`
      const read = async (app, cls) => {
        await app.render({ force: true });
        let fs = null;
        for ( let i = 0; (i < 40) && !fs; i++ ) { await new Promise(r => setTimeout(r, 100)); fs = app.element?.querySelector(cls); }
        if ( !fs ) { await app.close(); return { found: false }; }
        const toggle = fs.querySelector('[name="flags.darsh-loot.trap.enabled"]');
        const field = n => !!fs.querySelector('[name="flags.darsh-loot.trap.' + n + '"]');
        const hidden = () => [...fs.querySelectorAll(".form-group, .dlo-trap-section")].filter(g => !g.contains(toggle)).every(g => g.hidden);
        const out = { found: true, inIdentity: !!fs.closest('.tab[data-tab="identity"]'), checked: toggle?.checked ?? null,
          folded: hidden(), triggerRegion: field("triggerRegion"), source: field("source.uuid"), height: field("height"),
          actor: field("actor") };
        toggle.checked = true;
        toggle.dispatchEvent(new Event("change"));
        out.unfolded = [...fs.querySelectorAll(".form-group")].filter(g => !g.contains(toggle)).some(g => !g.hidden);
        await app.close();
        return out;
      };
      const scene = game.scenes.get(args.scene);
      const actor = game.actors.get(args.actor);
      const token = await read(scene.tokens.get(args.token).sheet, ".dlo-token-trap");
      const Proto = CONFIG.Token.prototypeSheetClass ?? foundry.applications.sheets.PrototypeTokenConfig;
      const prototype = Proto ? await read(new Proto({ prototype: actor.prototypeToken }), ".dlo-token-trap") : { found: false, noClass: true };
      return { token, prototype };`, setup);
    ctx.log(`tokens: ${JSON.stringify(tokens)}`);
    const t = tokens?.token;
    if ( ctx.expect(t?.found && t.inIdentity, "the NPC token's window has the trap block in its Identity tab") ) {
      ctx.expect(t.checked === false && t.folded, "an NPC that is not a trap: only the « Trap » box shows, the rest is folded");
      ctx.expect(t.unfolded, "ticking « Trap » unfolds the rest");
      ctx.expect(t.triggerRegion && t.source && t.height && !t.actor, "placed token fields: trigger region, source, height, no actor");
    }
    const p = tokens?.prototype;
    if ( ctx.expect(p?.found, `the prototype token's window has the trap block (${JSON.stringify(p)})`) ) {
      ctx.expect(!p.triggerRegion && !p.source && p.height, "prototype fields: no trigger region or source, a height");
    }
  }
};
