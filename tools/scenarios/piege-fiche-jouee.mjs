/**
 * TRP-180: a premium-content trap is played through its copy in this world, even one the GM changed; its window shows that copy's values.
 *  0. another adventure's trap, built from the same premium one and named and set otherwise, is not that copy;
 *  1. the first premium trap with a saving throw; its world copy made, as when a trap goes off: nothing said, the DC is the original's;
 *  2. the GM changes the copy's DC: the window shows the changed DC and says whose sheet it is; the trap plays that same DC;
 *  3. put back as it was: nothing said any more.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-180: the trap window shows the values of the sheet that is played",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "sheet played");
    if ( !set ) return;
    const { s, gm } = set;
    Object.assign(s, await gm(`
      const { dmgTraps } = await import(S + "adapter/trap-carrier.mjs"), { worldCopyOf } = await import(S + "adapter/trap-actor.mjs");
      const { placeableActor } = await import(S + "runtime/trap-ready.mjs");
      for ( const t of await dmgTraps() ) {
        const actor = await fromUuid(t.uuid), save = actor.items.contents.flatMap(i => i.system.activities?.contents ?? []).find(a => a.type === "save");
        if ( !save || await worldCopyOf(t.uuid) ) continue;
        const other = await Actor.implementation.create({ ...game.actors.fromCompendium(actor), name: "DAS test other trap" });
        await other.items.get(save.item.id).system.activities.get(save.id).update({ "save.dc.calculation": "", "save.dc.formula": "25" });
        const taken = (await worldCopyOf(t.uuid))?.uuid ?? null, copy = await placeableActor(t.uuid), sources = [other._stats.compendiumSource, t.uuid];
        const mistaken = (taken !== null) || (copy.id === other.id); await other.delete();
        const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test trap", levels: args.level ? [args.level] : [], shapes: [{ type: "rectangle", x: 800, y: 800, width: 100, height: 100 }],
          behaviors: [{ name: "t", type: L + ".trap", system: { actor: t.uuid, activity: save.id } }] }]);
        return { mistaken, sources, source: t.uuid, item: save.item.id, activity: save.id, dc: save.save.dc.value, copy: copy.uuid, behavior: region.behaviors.contents[0].uuid };
      }
      return {};`));
    if ( !s.source ) { ctx.log("no premium trap with a saving throw: not applicable"); return; }
    ctx.log(`trap ${s.source}, DC ${s.dc}`);
    ctx.expect(!s.mistaken && (s.sources[0] === s.sources[1]), `another trap built from the same source is not taken for its copy (${s.sources[0]})`);
    const LOOK = `
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
      for ( const app of [...TrapEditor.open.values()] ) await app.close();
      await openTrapEditor(await fromUuid(args.behavior));
      const win = await until(() => [...TrapEditor.open.values()].find(a => a.rendered)); await wait(600);
      const { editorContext } = await import(S + "apps/trap-editor-context.mjs");
      const box = win?.element.querySelector(".dlo-trap-which-box");
      const out = { summary: [...(box?.querySelectorAll(".dlo-strike-summary li") ?? [])].map(l => l.textContent.trim()), note: box?.querySelector(".dlo-sheet-note")?.textContent.trim() ?? null, read: (await editorContext(win)).strike.summary };
      await win?.close(); return out;`;
    const PLAY = `const { trapActivity } = await import(S + "runtime/trap-ready.mjs");
      const { activity } = await trapActivity(trapHandle(await fromUuid(args.behavior)), []); return { dc: activity?.save?.dc?.value ?? null, actor: activity?.actor?.uuid ?? null };`;
    const has = (r, dc) => r?.summary.some(l => new RegExp(`\\b${dc}\\b`).test(l));

    const as = await gm(LOOK);
    ctx.log(`as it came: ${JSON.stringify(as)}`);
    ctx.expect(has(as, s.dc) && as.note === null, `the copy as it was made: DC ${s.dc}, nothing said`);

    const dc = s.dc + 7;
    await gm(`const a = fromUuidSync(args.copy).items.get(args.item).system.activities.get(args.activity); await a.update({ "save.dc.calculation": "", "save.dc.formula": String(args.dc2) }); await wait(300); return true;`, { dc2: dc });
    const changed = await gm(LOOK), played = await gm(PLAY);
    ctx.log(`changed: ${JSON.stringify(changed)}, played ${JSON.stringify(played)}`);
    ctx.expect(played?.dc === dc && played.actor === s.copy, `the trap plays the copy's DC ${dc}`);
    ctx.expect(has(changed, dc), `the window shows DC ${dc}`);
    ctx.expect(!!changed?.note, `and says whose sheet it is (${changed?.note})`);

    const back = await gm(`const item = fromUuidSync(args.copy).items.get(args.item), from = (await fromUuid(args.source)).items.get(args.item)?.toObject();
      await item.update({ ["system.activities." + args.activity + ".save.dc"]: from.system.activities[args.activity].save.dc }); await wait(300); ${LOOK}`);
    ctx.expect(has(back, s.dc) && back.note === null, `put back: DC ${s.dc}, nothing said (${JSON.stringify(back)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
