/**
 * OBJ-49: the GM's right-click menu on a container opens the sheet of its contents, on a temporary viewed scene.
 *  1. with no token in hand, on a container and on a ground pile: « Open the container's sheet » is there, right before « Container
 *     settings »; clicked, the sheet of its own Group actor opens (and not the settings window);
 *  2. the container's actor was deleted: the entry makes a new one, the container points to it, its sheet opens;
 *  3. a player: the entry is not in the menu.
 * Everything is found by id. Restored: viewed and active scene; the test scene and the containers' actors are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/fiche-conteneur.mjs"`
 * (on the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<repo>" "<this path>"`).
 */
const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const L = key => game.i18n.localize("DLO." + key);
  const scene = game.scenes.get(args.scene);
  const holder = id => scene.regions.get(id).behaviors.find(b => b.type === "darsh-loot.container");
  const store = id => fromUuidSync(holder(id).system.actor ?? "", { strict: false });
  const click = async (id, point) => {
    canvas.tokens.releaseAll();
    const entries = game.modules.get("dnd5e-combat").api.ui.groundMenu(point);
    const labels = entries.map(e => e.label);
    await entries.find(e => e.label === L("ContainerMenu.Sheet"))?.run(new Event("click"));
    const open = await until(() => store(id)?.sheet.rendered, 6000);
    const out = { next: labels[labels.indexOf(L("ContainerMenu.Sheet")) + 1] === L("ContainerMenu.Configure"), offered: labels.includes(L("ContainerMenu.Sheet")),
      open: !!open, type: store(id)?.type ?? null, own: store(id)?.getFlag("darsh-loot", "containerOf") === holder(id).uuid, settings: !!holder(id).sheet?.rendered, actor: store(id)?.id ?? null };
    await store(id)?.sheet.close();
    return out;
  };`;

export default {
  name: "loot — OBJ-49: the container's sheet from the GM's menu",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, args: args ?? {}, waitMs: 30000 }))?.result;
    const setup = await gm(`
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const made = await Scene.create({ name: "DAS Loot — container sheet (test)", width: 1500, height: 1000, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, flags: { "darsh-loot": { test: true } } });
      const ids = { chest: foundry.utils.randomID(), pile: foundry.utils.randomID() };
      const box = (_id, name, x, flags={}) => ({ _id, name, flags, shapes: [{ type: "rectangle", x, y: 300, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name }] });
      await made.createEmbeddedDocuments("Region", [box(ids.chest, "Test chest", 300), box(ids.pile, "Test pile", 700, { "darsh-loot": { pile: true } })], { keepId: true });
      await made.activate(); await made.view();
      await until(() => canvas.scene?.id === made.id && canvas.ready, 15000);
      return { previous, scene: made.id, ...ids };`);
    ctx.log(`setup ${JSON.stringify(setup)}`);
    if ( !ctx.expect(!!setup?.scene, "the test scene is ready") ) return;
    ctx.restore(() => gm(`
      const actors = game.actors.filter(a => (a.getFlag("darsh-loot", "containerOf") ?? "").startsWith(scene.uuid + ".")).map(a => a.id);
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await scene.delete();
      await Actor.deleteDocuments(actors.filter(id => game.actors.has(id)));
      return actors.length;`, setup));

    const chest = await gm(`return click(args.chest, { x: 350, y: 350 });`, setup);
    ctx.expect(chest?.offered && chest.next && chest.open && chest.type === "group" && chest.own && !chest.settings,
      `a container: its own Group actor's sheet opens, not its settings; right before « Container settings » (${JSON.stringify(chest)})`);
    const pile = await gm(`return click(args.pile, { x: 750, y: 350 });`, setup);
    ctx.expect(pile?.offered && pile.next && pile.open && pile.own && pile.actor !== chest?.actor, `a ground pile: the same, on its own actor (${JSON.stringify(pile)})`);

    const lost = await gm(`const old = store(args.chest)?.id; await store(args.chest)?.delete();
      return { old, ...(await click(args.chest, { x: 350, y: 350 })) };`, setup);
    ctx.expect(lost?.open && lost.own && lost.actor && lost.actor !== lost.old, `its actor deleted: a new one is made and opened (${JSON.stringify(lost)})`);

    if ( typeof ctx.asPlayer !== "function" ) { ctx.log("no player client: player side not checked"); return; }
    const player = await ctx.asPlayer(`
      for ( let i = 0; i < 60 && ((canvas.scene?.id !== ${JSON.stringify(setup.scene)}) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const entries = game.modules.get("dnd5e-combat").api.ui.groundMenu({ x: 350, y: 350 });
      return { gm: game.user.isGM, scene: canvas.scene?.id, offered: entries.some(e => e.label === game.i18n.localize("DLO.ContainerMenu.Sheet")) };`);
    ctx.expect(player && !player.gm && player.scene === setup.scene && !player.offered, `a player: no such entry (${JSON.stringify(player)})`);
  }
};
