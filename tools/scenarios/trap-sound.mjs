/**
 * Lot 4c (TRP-70) — a trap's sound choice, from the window to the moment it goes off. Owner's decisions (2026-12-21): no default
 * sound, as before lot 4c (« pas de son par défaut, comme aujourd'hui ») and the animation list hidden for now. A trap zone with the
 * DMG's poisoned darts (simple mode, `advancedTraps` off for the scenario):
 *  1. an old trap (never edited, « Automatic »), set off: Loot & Trade plays nothing of its own;
 *  2. the window's « Sound » block: no animation list, no « None » (hidden too); the DAS · Animations hint shown exactly when that
 *     module is active; a trap that already stores « None » shows it and keeps it; set off: the hook carries `sound: { mode: "none" }`,
 *     nothing from Loot & Trade;
 *  3. « Choose… » a sound file: that file is played for everyone (broadcast);
 *  4. « Automatic » again: nothing from Loot & Trade.
 * The sounds played are recorded by wrapping `AudioHelper.play`, without stopping them. With DAS · Animations active (the bench), its
 * own sound is played too: what Loot & Trade plays is what the « None » firing did not (both play the same trap). Restored: setting,
 * scene, actors, windows.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<that path>"`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const TOOLS = `
  const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
  const { fireTrap, resetTrap } = await import("/modules/darsh-loot/scripts/runtime/traps.mjs");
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
    return { played: played.map(x => x.src), broadcast: played.filter(x => x.broadcast).map(x => x.src), payloads,
      animations: game.modules.get("darsh-animations")?.active === true };
  };`;

export default {
  name: "loot — lot 4c-2: a trap's sound choice (no default sound; « None » and old traps: nothing from Loot & Trade)",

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

    // 1. An old trap, never edited: set off as it is.
    const old = await gm(`return await fire(fromUuidSync(args.zone));`, setup);
    ctx.log(`old: ${JSON.stringify(old)}`);

    // 2. « None » set and saved through the window, then the trap goes off.
    const none = await gm(`
      const doc = fromUuidSync(args.zone);
      const app = await open(doc);
      const options = () => [...(app.element.querySelector('[data-draft="sound.mode"]')?.options ?? [])].map(o => o.value);
      const out = { offered: options(), block: !!app.element.querySelector(".dlo-trap-fx"), soundList: !!app.element.querySelector('[data-draft="sound.mode"]'),
        animationList: !!app.element.querySelector('[data-draft="animation.mode"]'),
        hint: [...app.element.querySelectorAll(".dlo-trap-fx .hint")].some(h => h.textContent.trim() === game.i18n.localize("DLO.TrapEditor.Fx.AnimationsActive")),
        fileHidden: app.element.querySelector('[data-draft="sound.src"]')?.hidden ?? null };
      await app.close();
      await until(() => !app.rendered, 4000);
      await doc.update({ "system.sound": { mode: "none", src: "" } });   // stored before « None » was hidden
      const again = await open(doc);
      out.storedShown = again.element.querySelector('[data-draft="sound.mode"]')?.value;
      await again.submit();
      await until(() => !again.rendered, 4000);
      out.saved = { sound: doc.system.sound.toObject?.() ?? doc.system.sound, animation: doc.system.animation.toObject?.() ?? doc.system.animation };
      out.fire = await fire(doc);
      return out;`, setup);
    ctx.log(`none: ${JSON.stringify(none)}`);
    ctx.expect(none?.offered?.join() === "auto,pick", `« None » is not offered for now (${JSON.stringify(none?.offered)})`);
    ctx.expect(none?.storedShown === "none", "a trap that stores « None » shows it, and saving keeps it");
    ctx.expect(none?.block && none.soundList && !none.animationList && none.fileHidden === true,
      "the window shows the sound list, no animation list (hidden for now); no file field while « Default »");
    ctx.expect(none && (none.hint === none.fire?.animations), `the DAS · Animations hint shows exactly when that module is active (${none?.hint})`);
    ctx.expect(none?.saved?.sound?.mode === "none" && none.saved.animation?.mode === "auto", `kept: sound « None », animation untouched (${JSON.stringify(none?.saved)})`);
    const p = none?.fire?.payloads?.[0];
    ctx.expect(p?.sound?.mode === "none" && p.animation?.mode === "auto", `the trapFired hook carries the choices (${JSON.stringify(none?.fire?.payloads)})`);
    // What « None » played can only be DAS · Animations' own (Loot & Trade plays nothing for « None », core/trap-fx.mjs).
    const others = new Set(none?.fire?.played ?? []);
    const fromLoot = f => (f?.played ?? []).filter(src => !others.has(src));
    ctx.expect(old && !fromLoot(old).length,
      `an old trap (« Automatic »), DAS · Animations ${old?.animations ? "on" : "off"}: no sound from Loot & Trade (${JSON.stringify(old?.played)})`);

    // 3. A chosen sound file, played for everyone.
    const pick = await gm(`
      const doc = fromUuidSync(args.zone);
      await doc.update({ "system.sound": { mode: "pick", src: "sounds/lock.wav" } });
      return await fire(doc);`, setup);
    ctx.log(`pick: ${JSON.stringify(pick)}`);
    ctx.expect(pick?.broadcast?.includes("sounds/lock.wav") && (fromLoot(pick).join() === "sounds/lock.wav"),
      `a chosen sound, and only it, is played by Loot & Trade for everyone (${JSON.stringify(pick?.played)})`);

    // 4. « Automatic » again: nothing from Loot & Trade.
    const auto = await gm(`
      const doc = fromUuidSync(args.zone);
      await doc.update({ "system.sound": { mode: "auto", src: "" } });
      return await fire(doc);`, setup);
    ctx.log(`auto: ${JSON.stringify(auto)}`);
    ctx.expect(auto && !fromLoot(auto).length, `« Default »: no sound from Loot & Trade (${JSON.stringify(auto?.played)})`);
  }
};
