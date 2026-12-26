/**
 * TRP-136: the detection of a trap's source — « Same as the trigger », or its own. On a temporary scene, a trap as the creation tool
 * makes it, at the GM and on the real client of « claude player »:
 *  1. born ticked: the window shows the box alone, the source's block folded, one DC to spot; the player sees nothing;
 *  2. the trigger found: the source is found with it, its image shows to the player;
 *  3. unticked in the window: the block unfolds with the trigger's settings as they are; a DC of its own, « Save »;
 *  4. found on its own: the trigger found alone leaves the image hidden from the player, the source found shows it;
 *  5. ticked again: the source follows the trigger, hidden again, its own settings kept and given back when unticked;
 *  6. a trap written before the box, its source hidden apart: it opens unticked and unfolded, « Save » untouched writes nothing.
 * Everything is found by id. Restored: the viewed and the active scene, the test scene and the test actor deleted.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
const TOOLS = `
  const L = "darsh-loot", S = "/modules/darsh-loot/scripts/";
  const api = game.modules.get(L).api;
  const { TrapEditor } = await import(S + "apps/trap-editor.mjs");
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const { concealedTraps } = await import(S + "adapter/trapped.mjs");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=6000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const scene = game.scenes.get(args.scene);
  const trapDoc = () => fromUuidSync(args.t.behavior), tile = () => scene.tiles.get(args.t.image);
  const open = async doc => {
    const app = openTrapEditor(doc);
    await until(() => app.rendered && app.element.querySelector('[data-draft="source.likeTrigger"]'));
    app.changeTab("advanced", "view"); await wait(300);
    return app;
  };
  const field = (app, path) => app.element.querySelector('section[data-tab="advanced"] [data-draft="' + path + '"]');
  const set = async (app, path, value) => {
    const el = field(app, path);
    if ( el.type === "checkbox" ) el.checked = value; else el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true })); await wait(300);
  };
  const block = app => ({ ticked: field(app, "source.likeTrigger")?.checked ?? null, folded: !field(app, "source.hidden.dc")?.checkVisibility(),
    label: field(app, "source.likeTrigger")?.closest(".form-group")?.querySelector("label")?.textContent.trim(), dc: field(app, "source.hidden.dc")?.value,
    skill: field(app, "source.hidden.skill")?.value });
  const save = async app => { await app.submit(); await until(() => !app.rendered); await wait(1200); return !app.rendered; };
  const state = () => { const s = trapDoc()._source.system; return { like: s.source.likeTrigger, dc: s.source.hidden.dc, triggerDc: s.hidden.dc, tileHidden: tile().hidden,
    toFind: concealedTraps(scene).filter(t => t.doc === trapDoc()).map(t => t.kind) }; };
`;

export default {
  name: "loot — TRP-136: a trap's source found with its trigger, or on its own",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => (await ctx.call("run-script", { code: TOOLS + code, args: { scene: null, ...s, ...extra }, waitMs: 30000 }))?.result;
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && user && a.testUserPermission(user, "OWNER"));
      if ( !actor ) return { missing: true };
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, level: canvas.level?.id ?? null };
      const made = await Scene.create({ name: "DAS Loot — trap source detection (test)", width: 1600, height: 1200, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: true, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: { [L]: { test: true } } });
      // A trap with an actor: « Save » would otherwise ask about « No trap is chosen » (TRP-111).
      const darts = await Actor.implementation.create({ name: "DAS test trap (source detection)", type: "npc", flags: { [L]: { test: true } } });
      const level = made.levels.contents[0]?.id ?? null;
      const [token] = await made.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 1200, y: 900, elevation: 0,
        ...(level ? { level } : {}), sight: { enabled: true, range: 120 } }]);
      return { previous, scene: made.id, token: token.id, level, actor: darts.uuid };`));
    if ( s.scene ) ctx.restore(() => gm(`
      for ( const app of [...TrapEditor.open.values()] ) { app.created = false; await app.close(); }
      const p = args.previous;
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.viewed ) await game.scenes.get(p.viewed)?.view(p.level ? { level: p.level } : {});
      await scene?.delete();
      await fromUuidSync(args.actor, { strict: false })?.delete();
      return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( s.missing ) { ctx.log("no character owned by « claude player »: not applicable"); return; }
    if ( !ctx.expect(s.scene, "test scene made") ) return;
    s.t = await gm(`
      await scene.activate(); await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 15000); await wait(1500);
      const made = await api.createTrap({ scene, point: { x: 450, y: 450 }, area: "one", level: args.level, name: "DAS test same", actor: args.actor });
      await wait(1000);
      return { behavior: made.behavior.uuid, image: made.image.id };`);
    const look = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      for ( let i = 0; i < 60 && (!canvas.ready || canvas.loading || (canvas.scene?.id !== scene.id)); i++ ) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1000));
      canvas.tokens.get(args.token)?.control({ releaseOthers: true });
      const highlight = await import("/modules/darsh-loot/scripts/runtime/highlight.mjs");
      highlight.redraw();
      const tile = scene.tiles.get(args.t.image);
      return { gm: game.user.isGM, image: !tile.hidden && !!tile.object?.visible, lines: highlight.highlightState().traps };`, s);
    const write = changes => gm(`await trapDoc().update(args.changes); await wait(1500); return state();`, { changes });

    // 1. Born ticked.
    const born = await gm(`
      const app = await open(trapDoc());
      const out = { state: state(), block: block(app), label: game.i18n.localize("DLO.TrapEditor.Detect.Same"),
        both: app.element.querySelector('[data-application-part="simple"]').textContent.includes(game.i18n.localize("DLO.TrapEditor.Difficulty.SpotBoth")) };
      await app.close(); return out;`);
    const seenBorn = await look();
    ctx.log(`born: ${JSON.stringify({ born, seenBorn })}`);
    ctx.expect(born?.state.like === true && born.block.ticked === true && born.block.folded && born.block.label === born.label,
      `a new trap: « ${born?.label} » ticked, the source's detection folded (${JSON.stringify(born?.block)})`);
    ctx.expect(born?.both === false, "the simple view: one DC to spot, nothing said about a second one");
    ctx.expect(born?.state.toFind.join() === "trap" && born.state.tileHidden, `one thing to find, the image hidden (${JSON.stringify(born?.state)})`);
    if ( !ctx.expect(seenBorn && !seenBorn.gm && !seenBorn.image && seenBorn.lines === 0, `the player sees nothing (${JSON.stringify(seenBorn)})`) ) return;

    // 2. The trigger found.
    const found = await write({ "system.hidden.found": true });
    const seenFound = await look();
    ctx.expect(found?.tileHidden === false && !found.toFind.length && seenFound?.image && seenFound.lines > 0,
      `the trigger found: the source with it, its image shown to the player (${JSON.stringify([found, seenFound])})`);
    await write({ "system.hidden.found": false });
    const seenAgain = await look();
    ctx.expect(!seenAgain?.image && seenAgain?.lines === 0, `hidden again together (${JSON.stringify(seenAgain)})`);

    // 3. Unticked: settings of its own.
    const apart = await gm(`
      await trapDoc().update({ "system.hidden.dc": 17, "system.hidden.skill": "inv" }); await wait(300);
      const app = await open(trapDoc());
      await set(app, "source.likeTrigger", false);
      const out = { block: block(app) };
      await set(app, "source.hidden.dc", 21);
      out.saved = await save(app); out.state = state(); return out;`);
    ctx.log(`apart: ${JSON.stringify(apart)}`);
    ctx.expect(apart?.block.ticked === false && !apart.block.folded && apart.block.dc === "17" && apart.block.skill === "inv",
      `unticked: unfolded, starting from the trigger's settings (${JSON.stringify(apart?.block)})`);
    ctx.expect(apart?.saved && apart.state.like === false && apart.state.dc === 21 && apart.state.triggerDc === 17 && apart.state.toFind.length === 2,
      `saved: a DC of its own, two things to find (${JSON.stringify(apart?.state)})`);

    // 4. Found on its own.
    const alone = await write({ "system.hidden.found": true });
    const seenAlone = await look();
    ctx.expect(alone?.tileHidden && alone.toFind.join() === "trapSource" && seenAlone && !seenAlone.image && seenAlone.lines > 0,
      `the trigger found alone: the player sees its line, not the source's image (${JSON.stringify([alone, seenAlone])})`);
    const own = await write({ "system.source.hidden.found": true });
    const seenOwn = await look();
    ctx.expect(own?.tileHidden === false && seenOwn?.image, `the source found on its own: its image shows (${JSON.stringify([own, seenOwn])})`);

    // 5. Ticked again.
    const again = await gm(`
      await trapDoc().update({ "system.hidden.found": false }); await wait(500);
      const app = await open(trapDoc());
      await set(app, "source.likeTrigger", true);
      const out = { block: block(app) };
      await set(app, "source.likeTrigger", false); out.back = block(app);
      await set(app, "source.likeTrigger", true);
      out.saved = await save(app); out.state = state(); return out;`);
    const seenLike = await look();
    ctx.log(`ticked again: ${JSON.stringify({ again, seenLike })}`);
    ctx.expect(again?.block.folded && again.back.dc === "21", `ticked: folded; unticked: its own settings again (${JSON.stringify([again?.block, again?.back])})`);
    ctx.expect(again?.saved && again.state.like === true && again.state.tileHidden && again.state.toFind.join() === "trap" && !seenLike?.image,
      `saved ticked: hidden with its trigger, though it had been found on its own (${JSON.stringify([again?.state, seenLike])})`);

    // 6. A trap from before the box.
    const older = await gm(`
      await trapDoc().update({ "system.source.likeTrigger": null, "system.source.hidden.found": false, "system.source.hidden.dc": 13 }); await wait(500);
      let writes = 0;
      const id = Hooks.on("updateRegionBehavior", doc => { if ( doc === trapDoc() ) writes++; });
      const app = await open(trapDoc());
      const out = { block: block(app), saved: await save(app) };
      Hooks.off("updateRegionBehavior", id);
      return { ...out, writes, state: state() };`);
    ctx.expect(older?.block.ticked === false && !older.block.folded && older.block.dc === "13" && older.state.toFind.length === 2,
      `a trap placed before: unticked and unfolded, found apart as before (${JSON.stringify(older)})`);
    ctx.expect(older?.saved && older.writes === 0 && older.state.like === null, `« Save » untouched writes nothing (${older?.writes})`);
  }
};
