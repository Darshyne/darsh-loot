/**
 * TRP-168, TRP-167: a new trap of the GM's own. At the GM's and on the real client of « claude player »:
 *  1. « Simple trap » is in the trap actors' folder, made once, out of the players' sight, ready to play;
 *  2. dropped twice: two new actors, two hidden tokens, each with its settings window open; the player sees neither tokens nor actors; the
 *     first is saved, then goes off on a creature; the second is cancelled: neither token nor actor is left;
 *  3. the saved one dropped again from the folder: another token of the same actor, no window;
 *  4. an NPC marked as a trap from the actors sidebar, then dropped: a trap token; the mark removed: an ordinary NPC again;
 *  5. « Duplicate »: a duplicate of the model is a trap like any other; a duplicate of a compendium trap's world copy never replaces it;
 *  6. the three gestures that are gone: the placed token's box, the tile tool's trap type, « DAS · Trap » among the behaviors to add.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const windows = () => [...TrapEditor.open.values()].filter(a => a.rendered);
  const windowOf = token => until(() => { const a = TrapEditor.open.get(token?.uuid); return (a?.rendered && a.element.querySelector('[data-application-part="simple"]')) ? a : null; });
  const gone = id => until(() => !game.actors.has(id), 6000);
  /** The sidebar's right-click entries of this actor, as its menu would show them. */
  const sidebar = actor => {
    const options = [], li = document.createElement("li");
    li.dataset.entryId = actor.id;
    Hooks.callAll("getActorContextOptions", ui.actors, options);
    return options.filter(o => o.label?.startsWith("DLO.TrapActor.") && o.visible(li)).map(o => ({ label: o.label, run: () => o.onClick(null, li) }));
  };`;

export default {
  name: "loot — TRP-168/167: the simple trap dropped, an NPC marked, a duplicate; the gestures that are gone",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "simple trap, drop");
    if ( !set ) return;
    const { s, player } = set;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    // 1. The model.
    const model = await gm(`
      const { isSimpleModel } = await import(S + "adapter/simple-trap-model.mjs");
      const { simpleTrapOf } = await import(S + "adapter/simple-trap-edit.mjs");
      const found = game.actors.filter(isSimpleModel), a = found[0];
      return { n: found.length, uuid: a?.uuid, name: a?.name, folder: !!a?.folder?.getFlag(L, "trapActors"), ownership: a?.ownership.default, img: a?.img,
        values: simpleTrapOf(a)?.values, trap: a?.prototypeToken.flags[L]?.trap, menu: a ? sidebar(a).length : null };`);
    ctx.log(`model: ${JSON.stringify(model)}`);
    if ( !ctx.expect(model?.n === 1 && model.folder && model.ownership === 0 && model.values && model.trap?.disarmDc === 12 && model.menu === 0,
      "« Simple trap »: one, in the trap actors' folder, no right for players, a complete trap with its DCs, nothing to mark") ) return;

    // 2. Dropped twice.
    const twice = await gm(`
      const actors = game.actors.size;
      const a = await drop("Actor", args.model, 450, 450), wa = await windowOf(a.token);
      const b = await drop("Actor", args.model, 650, 450), wb = await windowOf(b.token);
      return { vetoed: a.vetoed && b.vetoed, a: a.token?.id, b: b.token?.id, actors: game.actors.size - actors, names: [a, b].map(d => d.token?.baseActor?.name),
        ids: [a, b].map(d => d.token?.baseActor?.id), open: !!wa && !!wb, hidden: a.token?.hidden && b.token?.hidden, src: a.token?.texture.src,
        raw: a.token?.getFlag(L, "trap"), untouched: fromUuidSync(args.model).name, said: [...document.querySelectorAll("#notifications li, #notifications .notification")].map(n => n.innerText) };`, { model: model.uuid });
    ctx.log(`twice: ${JSON.stringify(twice)}`);
    ctx.expect(twice?.vetoed && twice.actors === 2 && twice.ids[0] !== twice.ids[1] && twice.names.join() === [2, 3].map(n => `${model.name} ${n}`).join() && twice.untouched === model.name,
      `dropped twice: two new trap actors (${twice?.names}), the model is left as it was`);
    ctx.expect(twice?.open && twice.hidden && twice.raw?.disarmDc === 12 && twice.raw.hidden?.dc === 12 && twice.raw.effectOn === "opener",
      "each has its hidden token, its DCs, and its settings window open");
    s.trap = twice?.a;
    const seen = await player(`return { gm: game.user.isGM, token: !!trap()?.object?.visible, lines: highlight.highlightState().traps, windows: [...foundry.applications.instances.values()].filter(a => a.hasFrame && a.rendered && a.element?.classList.contains("dlo-loot")).length,
      actors: ui.actors.element ? [...ui.actors.element.querySelectorAll("[data-entry-id]")].filter(li => args.ids.includes(li.dataset.entryId)).length : 0,
      visible: args.ids.filter(id => game.actors.get(id)?.visible).length };`, { ids: [...(twice?.ids ?? []), model.uuid.split(".").pop()] });
    ctx.expect(seen && !seen.gm && !seen.token && !seen.lines && !seen.windows && !seen.actors && !seen.visible, `the player sees nothing: no token, no line, no window, no actor (${JSON.stringify(seen)})`);

    const kept = await gm(`
      const a = scene.tokens.get(args.a), b = scene.tokens.get(args.b), wa = await windowOf(a), wb = await windowOf(b);
      await wa.submit(); await until(() => !wa.rendered);
      wb.element.querySelector('[data-action="cancel"]').click(); await until(() => !wb.rendered);
      await gone(args.ids[1]); await wait(600);
      return { a: scene.tokens.has(args.a) && game.actors.has(args.ids[0]), b: scene.tokens.has(args.b) || game.actors.has(args.ids[1]), regions: scene.regions.size, open: windows().length };`, twice);
    ctx.expect(kept?.a && !kept.b && kept.regions === 1 && !kept.open, `« Save » keeps the first; « Cancel » leaves neither the token nor the actor of the second (${JSON.stringify(kept)})`);
    const fired = await gm(`
      let seen = null;
      const id = Hooks.on("darsh-loot.trapFired", d => { seen = { targets: d.targets.map(t => t.id) }; });
      const known = new Set(game.messages.map(m => m.id));
      await scene.tokens.get(args.walker).update({ x: 300, y: 500 }, { teleport: true }); await wait(500);
      await scene.tokens.get(args.walker).update({ x: 400, y: 400 });
      await until(() => seen, 10000); await wait(4000);
      Hooks.off("darsh-loot.trapFired", id);
      return { seen, cards: game.messages.filter(m => !known.has(m.id)).length, hp: scene.tokens.get(args.walker).actor.system.attributes.hp.value };`);
    ctx.expect(fired?.seen?.targets.join() === s.walker && fired.cards > 0, `as it is, it goes off on whoever steps on it (${JSON.stringify(fired)})`);

    // 3. A kind of trap like any other.
    const again = await gm(`
      const n = game.actors.size;
      const { token } = await drop("Actor", "Actor." + args.ids[0], 850, 450);
      return { same: token?.actorId === args.ids[0], actors: game.actors.size - n, open: windows().length };`, twice);
    ctx.expect(again?.same && !again.actors && !again.open, `the new trap dropped again from the folder: another token of it, no window (${JSON.stringify(again)})`);

    // 4. An NPC marked.
    const marked = await gm(`
      const actor = fromUuidSync(args.plain), before = sidebar(actor);
      await before[0]?.run(); await wait(300);
      const during = sidebar(actor), d = await drop("Actor", args.plain, 1050, 450);
      const out = { before: before.map(e => e.label), during: during.map(e => e.label), vetoed: d.vetoed, hidden: d.token?.hidden, on: d.token?.getFlag(L, "trap")?.effectOn, open: windows().length };
      await during[0]?.run(); await wait(300);
      out.after = sidebar(actor).map(e => e.label); out.left = (await drop("Actor", args.plain, 1250, 450)).vetoed;
      out.still = !!trapHandle(d.token);
      return out;`);
    ctx.log(`marked: ${JSON.stringify(marked)}`);
    ctx.expect(marked?.before.join() === "DLO.TrapActor.Mark" && marked.during.join() === "DLO.TrapActor.Unmark" && marked.after.join() === "DLO.TrapActor.Mark",
      "an ordinary NPC: « Mark as trap », then « Remove the trap mark », one at a time");
    ctx.expect(marked?.vetoed && marked.hidden && marked.on === "opener" && !marked.open, "marked and dropped: a hidden trap token, no window");
    ctx.expect(marked?.left === false && marked.still, "unmarked: left to Foundry again; the trap already placed stays one");

    // 5. Duplicates.
    const copies = await gm(`
      const { isSimpleModel } = await import(S + "adapter/simple-trap-model.mjs");
      const { lockedTrapActor } = await import(S + "adapter/trap-sheet.mjs");
      const duplicate = a => a.clone({ name: a.name + " (Copy)" }, { save: true, addSource: true });
      const model = fromUuidSync(args.model), twin = await duplicate(model), n = game.actors.size;
      const d = await drop("Actor", twin.uuid, 450, 750);
      const out = { model: isSimpleModel(twin), own: d.token?.actorId === twin.id, more: game.actors.size - n, open: windows().length };
      const DMG = "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra";
      if ( game.packs.get("dnd-dungeon-masters-guide.actors") ) {
        const copy = (await drop("Actor", DMG, 650, 750)).token?.baseActor;
        const second = await duplicate(copy);
        const placed = (await drop("Actor", second.uuid, 850, 750)).token;
        const third = (await drop("Actor", DMG, 1050, 750)).token;
        out.dmg = { shared: third?.actorId === copy.id, own: placed?.actorId === second.id, locks: [lockedTrapActor(copy), lockedTrapActor(second)] };
      }
      return out;`, { model: model.uuid });
    ctx.log(`copies: ${JSON.stringify(copies)}`);
    ctx.expect(copies && !copies.model && copies.own && !copies.more && !copies.open, "a duplicate of « Simple trap »: a trap of its own, dropped as it is");
    if ( copies?.dmg ) ctx.expect(copies.dmg.shared && copies.dmg.own && copies.dmg.locks.join() === "copy,",
      `a duplicate of a compendium trap's copy: a kind of its own, free to edit; the compendium trap still uses its copy (${JSON.stringify(copies.dmg)})`);

    // 6. What is gone.
    const left = await gm(`
      const dialog = () => until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.querySelector("select")), 5000);
      const values = (app, name) => [...(app?.element.querySelectorAll('select[name="' + name + '"] option') ?? [])].map(o => o.value);
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test region", shapes: [{ type: "rectangle", x: 100, y: 100, width: 100, height: 100 }] }]);
      RegionBehavior.implementation.createDialog({}, { parent: region });
      let d = await dialog(); await wait(300);
      const behaviors = values(d, "type"); await d?.close();
      const [tile] = await scene.createEmbeddedDocuments("Tile", [{ x: 1500, y: 100, width: 100, height: 100, texture: { src: "icons/svg/trap.svg" } }]);
      await until(() => tile.object); canvas.tiles.activate(); await wait(300);
      await canvas.hud.tile.bind(tile.object); await wait(400);
      canvas.hud.tile.element?.querySelector(".dlo-hud")?.click();
      d = await dialog(); await wait(200);
      const kinds = values(d, "kind"); await d?.close(); canvas.hud.tile.close(); canvas.tokens.activate();
      const sheet = scene.tokens.get(args.walker).sheet;
      await sheet.render({ force: true }); await until(() => sheet.element?.querySelector('.tab[data-tab="identity"]')); await wait(400);
      const box = !!sheet.element.querySelector(".dlo-token-trap"), tab = !!sheet.element.querySelector('.tab[data-tab="identity"]'); await sheet.close();
      return { behaviors, kinds, box, tab, type: !!CONFIG.RegionBehavior.dataModels["darsh-loot.trap"] };`);
    ctx.log(`gone: ${JSON.stringify(left)}`);
    ctx.expect(left?.behaviors.includes("darsh-loot.container") && !left.behaviors.includes("darsh-loot.trap") && left.type,
      "« DAS · Trap » is not among the behaviors to add; its type stays registered");
    ctx.expect(left?.kinds.includes("container") && !left.kinds.includes("trap"), `the tile tool makes no trap (${left?.kinds})`);
    ctx.expect(left?.tab && !left.box, "a placed token's window has no trap box");
  }
};
