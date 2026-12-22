/**
 * An item is thrown on the ground and the GM looks at another scene before it lands (runtime/drop-fx.mjs). On two temporary scenes:
 *  1. the scene changes during the flight: no error, nothing left flying;
 *  2. it changes before the flight starts (the picture is still loading): nothing flies over the other scene;
 *  3. no change of scene: the item flies and lands as usual.
 * Restored: the viewed scene; both scenes are deleted.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/lancer-changer-scene.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { for ( const end = Date.now() + ms; Date.now() < end; ) { const r = test(); if ( r ) return r; await wait(20); } return null; };
  const look = async id => { await game.scenes.get(id).view(); await until(() => (canvas.scene?.id === id) && canvas.ready); await wait(500); };`;

export default {
  name: "loot — an item thrown on the ground, the scene changed before it lands",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, args, waitMs: 30000 }))?.result;
    const s = await gm(`
      const make = name => Scene.create({ name, width: 1400, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: { "darsh-loot": { test: true } } });
      const previous = canvas.scene?.id ?? null;
      const a = await make("DAS Loot — throw (test)"), b = await make("DAS Loot — elsewhere (test)");
      return { previous, a: a.id, b: b.id };`, {});
    ctx.restore(() => gm(`if ( args.previous ) await look(args.previous); for ( const id of [args.a, args.b] ) await game.scenes.get(id)?.delete(); return true;`, s));

    /** Throws an item on scene A; \`go\`: when the scene changes ("flight", "loading", never). What went wrong and what flew. */
    const play = go => gm(`
      await look(args.a);
      const errors = [], onError = e => errors.push(String(e.message ?? e.reason?.message ?? e.reason));
      addEventListener("error", onError); addEventListener("unhandledrejection", onError);
      const added = [], layer = canvas.interface, add = layer.addChild;
      // The thrown item alone, a bare centred sprite: a scene being drawn adds its own layers here.
      const watch = l => { l.addChild = function(...c) { if ( (c[0]?.constructor === PIXI.Sprite) && (c[0].anchor.x === 0.5) ) added.push({ scene: canvas.scene?.id, c: c[0] }); return add.apply(this, c); }; };
      watch(layer);
      try {
        const lastDrop = { from: { x: 200, y: 200 }, to: { x: 900, y: 700 }, img: "icons/svg/sword.svg", sound: "metal", at: Date.now() };
        const drop = () => game.scenes.get(args.a).createEmbeddedDocuments("Tile", [{ x: 875, y: 675, width: 50, height: 50, texture: { src: "icons/svg/sword.svg" }, flags: { "darsh-loot": { lastDrop } } }]);
        if ( args.go === "loading" ) {
          const { playDrop } = await import("/modules/darsh-loot/scripts/runtime/drop-fx.mjs");
          const [tile] = await game.scenes.get(args.a).createEmbeddedDocuments("Tile", [{ x: 0, y: 0, width: 50, height: 50, texture: { src: "icons/svg/sword.svg" } }]);
          const moved = game.scenes.get(args.b).view();
          for ( const end = Date.now() + 5000; (canvas.scene?.id === args.a) && canvas.ready && (Date.now() < end); ) { playDrop(tile, lastDrop); await wait(0); }
          await moved;
        } else {
          await drop();
          await until(() => added.length, 3000); await wait(100);
          if ( args.go === "flight" ) await game.scenes.get(args.b).view();
        }
        await wait(1500);
      } finally { removeEventListener("error", onError); removeEventListener("unhandledrejection", onError); delete layer.addChild; }
      return { errors: [...new Set(errors)], times: errors.length, flew: added.length, left: added.filter(x => !x.c.destroyed).length,
        astray: added.filter(x => x.scene !== args.a).length, on: canvas.scene?.id === (args.go === "never" ? args.a : args.b) };`, { ...s, go });

    const flight = await play("flight");
    ctx.expect(flight?.on && flight.flew === 1 && !flight.times && !flight.left, `the scene changed during the flight: no error, nothing left (${JSON.stringify(flight)})`);
    const loading = await play("loading");
    ctx.expect(loading?.on && !loading.times && !loading.left && !loading.astray, `changed before it starts: no error, nothing over the other scene (${JSON.stringify(loading)})`);
    const usual = await play("never");
    ctx.expect(usual?.on && usual.flew === 1 && !usual.times && !usual.left, `no change: it flies and lands (${JSON.stringify(usual)})`);
  }
};
