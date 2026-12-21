/**
 * Lot 4c-2 (TRP-70) — a trap's animation and sound choices, from the window to the moment it goes off. A trap zone with the DMG's
 * poisoned darts (simple mode, `advancedTraps` off for the scenario):
 *  1. the window's « Animation and sound » block: « Sound » set to « None », « Animation » to « Choose… » with a file, saved;
 *  2. set off: the `darsh-loot.trapFired` hook carries `sound: { mode: "none" }` and the chosen animation; Loot & Trade plays no
 *     trap sound (neither Foundry's trap sound nor any chosen file);
 *  3. « Choose… » a sound file: that file is played for everyone (broadcast);
 *  4. « Automatic »: Foundry's trap sound for everyone when DAS · Animations is off, nothing from Loot & Trade when it is on.
 * The sounds played are recorded by wrapping `AudioHelper.play`, without stopping them. Restored: setting, scene, actors, windows.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const { fireTrap, resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
  const { TRAP_SOUND } = await import("/modules/darsh-loot/scripts/core/trap-fx.mjs");
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const open = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector('[data-application-part="simple"]')); await new Promise(r => setTimeout(r, 300)); return app; };
  const set = async (app, path, value) => {
    const el = app.element.querySelector('[data-draft="' + path + '"]');
    if ( !el ) return false;
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return true;
  };
  /** Sets the trap off and records what was played and what the hook carried. */
  const fire = async behavior => {
    const played = [], payloads = [];
    const Audio = foundry.audio.AudioHelper;
    const play = Audio.play;
    Audio.play = function(data, socketOptions) { played.push({ src: data?.src, broadcast: !!socketOptions }); return play.call(this, data, socketOptions); };
    const hook = Hooks.on("darsh-loot.trapFired", p => payloads.push({ sound: p.sound, animation: p.animation }));
    try {
      await resetTrap(behavior);
      await fireTrap(behavior, null, { gm: true });
      await new Promise(r => setTimeout(r, 2500));
    } finally {
      Audio.play = play;
      Hooks.off("darsh-loot.trapFired", hook);
    }
    return { played, payloads, trapSound: TRAP_SOUND, animations: game.modules.get("darsh-animations")?.active === true };
  };`;

export default {
  name: "loot — lot 4c-2: a trap's animation and sound choices (« None » → no sound from Loot & Trade)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const pack = game.packs.find(p => (p.documentName === "Actor") && p.index.has("dmgPoisonedDarts"));
      if ( !pack ) return { skipped: "no DMG 2024 compendium" };
      const previous = { scene: canvas.scene?.id ?? null, advanced: game.settings.get("darsh-loot", "advancedTraps") };
      await game.settings.set("darsh-loot", "advancedTraps", false);
      const TEST = { "darsh-loot": { test: true } };
      const data = game.actors.fromCompendium(await pack.getDocument("dmgPoisonedDarts"));
      delete data._id;
      const actor = await Actor.create({ ...data, name: "DAS trap sound (test)", flags: TEST });
      const scene = await Scene.create({ name: "DAS Loot — trap sound (test)", width: 1000, height: 800, padding: 0,
        grid: { size: 100, distance: 5 }, environment: { darknessLevel: 0, globalLight: { enabled: true } }, flags: TEST });
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test sound zone",
        shapes: [{ type: "rectangle", x: 300, y: 300, width: 200, height: 200 }],
        behaviors: [{ type: "darsh-loot.trap", name: "Darts", system: { label: "Darts", actor: actor.uuid, rearm: "gm" } }] }]);
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      return { previous, scene: scene.id, actor: actor.id, zone: zone.behaviors.contents[0].uuid };`);
    if ( setup?.skipped ) { ctx.log(`skipped: ${setup.skipped}`); return; }
    if ( !ctx.expect(setup?.zone, `scene with a trap zone and the DMG's darts (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      for ( const app of foundry.applications.instances.values() ) if ( app.constructor.name === "TrapEditor" ) await app.close();
      await game.settings.set("darsh-loot", "advancedTraps", args.previous.advanced);
      if ( args.previous.scene ) await game.scenes.get(args.previous.scene)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    await pause(1000);

    // 1 and 2. « None » set and saved through the window, then the trap goes off.
    const none = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      const out = { block: !!app.element.querySelector(".dlo-trap-fx"),
        fileHidden: app.element.querySelector('[data-draft="sound.src"]')?.hidden ?? null };
      await set(app, "sound.mode", "none");
      await set(app, "animation.mode", "pick");
      out.animFileShown = app.element.querySelector('[data-draft="animation.src"]')?.hidden === false;
      await set(app, "animation.src", "icons/svg/trap.svg");
      await app.submit();
      await until(() => !app.rendered, 4000);
      out.saved = { sound: doc.system.sound.toObject?.() ?? doc.system.sound, animation: doc.system.animation.toObject?.() ?? doc.system.animation };
      out.fire = await fire(doc);
      return out;`, setup);
    ctx.log(`none: ${JSON.stringify(none)}`);
    ctx.expect(none?.block && none.fileHidden === true, "the window shows « Animation and sound »; no file field while « Automatic »");
    ctx.expect(none?.animFileShown, "« Choose… » shows the file field");
    ctx.expect(none?.saved?.sound?.mode === "none" && none.saved.animation?.mode === "pick" && none.saved.animation.src === "icons/svg/trap.svg",
      `saved: sound « None », a chosen animation (${JSON.stringify(none?.saved)})`);
    const p = none?.fire?.payloads?.[0];
    ctx.expect(p?.sound?.mode === "none" && p.animation?.mode === "pick" && p.animation.src === "icons/svg/trap.svg",
      `the trapFired hook carries the choices (${JSON.stringify(none?.fire?.payloads)})`);
    ctx.expect(none?.fire && !none.fire.played.some(s => s.src === none.fire.trapSound),
      `« None »: Loot & Trade plays no trap sound (played: ${none?.fire?.played.map(s => s.src).join(", ") || "nothing"})`);

    // 3. A chosen sound file, played for everyone.
    const pick = await gm(`
      const doc = fromUuidSync(args.zone);
      await doc.update({ "system.sound": { mode: "pick", src: "sounds/lock.wav" } });
      return await fire(doc);`, setup);
    ctx.log(`pick: ${JSON.stringify(pick)}`);
    ctx.expect(pick?.played?.some(s => (s.src === "sounds/lock.wav") && s.broadcast), "a chosen sound is played for everyone");

    // 4. « Automatic »: Foundry's trap sound only without DAS · Animations.
    const auto = await gm(`
      const doc = fromUuidSync(args.zone);
      await doc.update({ "system.sound": { mode: "auto", src: "" } });
      return await fire(doc);`, setup);
    ctx.log(`auto: ${JSON.stringify(auto)}`);
    const heard = auto?.played?.some(s => (s.src === auto.trapSound) && s.broadcast);
    ctx.expect(auto && (auto.animations ? !heard : heard),
      `« Automatic » with DAS · Animations ${auto?.animations ? "on: nothing from Loot & Trade" : "off: Foundry's trap sound for everyone"}`);
  }
};
