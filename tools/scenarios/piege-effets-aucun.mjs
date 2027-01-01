/**
 * TRP-213: « None » for the image and the sound of a trap's zone, with DAS · Animations active and following the choices:
 *  1. the creation window: « Default » there, silenced and restored; nothing of it on the trap itself; made, its settings say « none »;
 *  2. gone off, nothing is shown or played, by either module; « Default » again, DAS · Animations plays its own;
 *  3. a trapped chest: its window shows the image the trap brought, and changes it;
 *  4. an older DAS · Animations (its mark taken away for a moment): « None » is not offered, both windows say that it also plays its own; one
 *     chosen earlier can be taken back, and neither window says that it silences anything;
 *  5. a sound chosen on the trap: the zone's own stays offered, a chest takes that one alone; the video on the small grid is not loaded again
 *     by a button pressed, and one that is missing is said.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs"), { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel), press = async sel => { el(sel).click(); await wait(400); };
  const toEffects = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(400); for ( let k = 0; (k < 10) && (TrapCreator.instance.at !== "effects"); k++ ) await press('button[type="submit"]'); };
  const places = () => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-effect")].map(p => [...p.querySelectorAll(".dlo-creator-pair > small")].map(s => s.textContent.trim() + "|" + (s.parentElement.querySelector(".dlo-creator-link")?.textContent.trim() ?? "")));
  const said = key => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-notes > p")].some(p => p.textContent === text("TrapCreator.Effects.Note." + key));
  const editor = async doc => { const app = openTrapEditor(doc); await until(() => app?.rendered && app.element?.querySelector(".dlo-trap-fx")); await wait(400); return app; };
  const options = (app, path) => [...app.element.querySelector('[data-draft="' + path + '"]').options].map(o => o.value).join();
  const hint = (app, key) => [...app.element.querySelectorAll(".dlo-trap-fx .hint")].some(h => h.textContent.trim() === text("TrapEditor.Fx." + key));
  const words = { def: text("TrapCreator.Effects.Default"), noV: text("TrapCreator.Effects.NoVisual"), noS: text("TrapCreator.Effects.NoSound"), off: text("TrapCreator.Effects.Silence"), on: text("TrapCreator.Effects.Restore") };`;

export default {
  name: "loot — TRP-213: « None » silences DAS · Animations for a trap",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "no effects");
    if ( !set ) return;
    const gm = async (what, code, extra) => { const r = await set.gm(LOCAL + code, extra); ctx.log(`${what}: ${JSON.stringify(r)}`); return r; };
    if ( !(await gm("follows", `return game.modules.get("darsh-animations")?.api?.trapChoices === true;`)) ) { ctx.log("DAS · Animations absent, or a version that does not follow the choices: not applicable"); return; }

    // 1. The creation window.
    const one = await gm("window", `await toEffects({ name: "DAS silent pit" }); const start = { places: places(), note: said("default"), old: said("animations") };
      await press('[data-field="zoneVisual"][data-value=":none"]'); await press('[data-field="zoneSound"][data-value=":none"]'); const none = { places: places(), note: said("default") };
      await press('[data-field="zoneSound"][data-value=""]'); const back = places()[1][1]; await press('[data-field="zoneSound"][data-value=":none"]');
      for ( let k = 0; (k < 5) && (TrapCreator.instance.at !== "check"); k++ ) await press('button[type="submit"]'); const recap = el(".dlo-creator-recap").textContent.replace(/\\s+/g, " ");
      await press('button[type="submit"]'); const a = await until(() => game.actors.getName("DAS silent pit")); const { animation, sound } = a.prototypeToken.flags[L].trap; return { words, start, none, back, recap, animation, sound };`);
    const w = one?.words;
    ctx.expect(one && one.start.places.flat().join() === [`${w.noV}|`, `${w.noS}|`, `${w.def}|${w.off}`, `${w.def}|${w.off}`].join() && one.start.note && !one.start.old, "in the zone « Default », with « Silence » to press; on the trap none of it; « Default » is explained");
    ctx.expect(one && one.none.places[1].join() === [`${w.noV}|${w.on}`, `${w.noS}|${w.on}`].join() && !one.none.note && one.back === `${w.def}|${w.off}`, "silenced: « None » is shown, and « Restore » takes it back");
    ctx.expect(one?.animation.mode === "none" && one.sound.mode === "none", "made: its settings say « none », twice");

    // 5. Beside a sound and a video on the trap itself.
    const beside = await gm("beside", `await toEffects({ name: "DAS beside" }); const d = TrapCreator.instance, { setCreatorValue } = await import(S + "core/trap-creator.mjs"); const give = async (k, v) => { d.draft = setCreatorValue(d.draft, k, v); await d.render(); await wait(900); };
      await give("trapVisual", "toolclips/tools/token-select.webm"); await give("trapSound", "sounds/lock.wav"); const grid = () => el(".dlo-creator-fx > video"), video = grid(), slot = places()[1][1], note = said("instead");
      await press('[data-field="zoneVisual"][data-value=":none"]'); await wait(300); const kept = (grid() === video) && (getComputedStyle(video).visibility === "visible") && !video.paused;
      await give("trapVisual", "toolclips/tools/das-absent.webm"); const lost = await until(() => el(".dlo-creator-lost"), 4000); const r = { slot, note, kept, lost: !!lost }; await d.close({ force: true }); return r;`);
    ctx.expect(beside?.slot === `${w?.def}|${w?.off}` && beside.note, "a sound on the trap: the zone's « Default » and « Silence » stay offered, and what becomes of it is said");
    ctx.expect(beside?.kept && beside.lost, "on the small grid the same video goes on when a button is pressed; a missing one leaves a mark");

    // 2. Gone off.
    const fire = (what, choice) => gm(what, `const { fireTrap } = await import(S + "runtime/traps.mjs"), st = await import(S + "runtime/trap-token-state.mjs"), fx = await import(S + "runtime/trap-effects.mjs");
      const t = trap() ?? (await drop("Actor", args.darts, 650, 650)).token, h = trapHandle(t), c = { mode: args.choice, src: "" }; await t.update({ ["flags." + L + ".trap"]: { animation: c, sound: c } }); await st.setTrapState(st.tokenTrap(t), "spotted"); await wait(300);
      const seen = [], before = fx.trapSoundsCount(); let told = 0; const hooks = [["createSequencerEffect", () => seen.push("image")], ["createSequencerSound", () => seen.push("sound")], [L + ".trapFired", () => { told++; }]].map(([n, f]) => [n, Hooks.on(n, f)]);
      fireTrap(trapHandle(t), scene.tokens.get(args.walker)); await until(() => told, 4000); await wait(3000); for ( const [n, id] of hooks ) Hooks.off(n, id); return { trap: t.id, told, seen, own: fx.trapSoundsCount() - before };`, choice);
    const silent = await fire("none", { choice: "none" }), auto = await fire("default", { choice: "auto", trap: silent?.trap });
    ctx.expect(silent?.told === 1 && !silent.seen.length && !silent.own, "« None »: nothing is shown or played, by either module");
    ctx.expect(auto?.told === 1 && auto.seen.includes("image") && auto.seen.includes("sound"), "« Default »: DAS · Animations plays its own");

    // 3. A chest's own window.
    const chest = await gm("chest", `const levels = args.level ? [args.level] : [], ART = "icons/environment/traps/spiked-wall.webp";
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "chest", levels, shapes: [{ type: "rectangle", x: 1100, y: 800, width: 100, height: 100 }], behaviors: [{ type: L + ".container", name: "chest", system: { label: "Old chest", trap: { enabled: true, actor: args.darts, animation: { mode: "pick", src: ART } } } }] }]); await wait(600);
      const doc = region.behaviors.contents[0], app = await editor(doc), q = p => app.element.querySelector('[data-draft="' + p + '"]'); const shown = { mode: q("animation.mode").value, src: q("animation.src").value, hidden: q("animation.src").hidden, images: options(app, "animation.mode"), sounds: options(app, "sound.mode"), follow: hint(app, "AnimationsFollow"), always: hint(app, "AnimationsActive") };
      q("animation.mode").value = "none"; q("animation.mode").dispatchEvent(new Event("change", { bubbles: true })); await wait(300); await app.submit(); await until(() => !app.rendered, 4000); const { animation } = doc.system.trap; return { uuid: doc.uuid, shown, saved: animation.mode };`);
    ctx.expect(chest?.shown.mode === "pick" && chest.shown.src.endsWith("spiked-wall.webp") && !chest.shown.hidden, "a trapped chest: its window shows its image");
    ctx.expect(chest?.shown.images === "auto,none,pick" && chest.shown.sounds === "auto,none,pick" && chest.shown.follow && !chest.shown.always && chest.saved === "none", "« None » is offered there, explained, and saved");

    // 4. An older DAS · Animations.
    const old = await gm("older", `const api = game.modules.get("darsh-animations").api; api.trapChoices = false;
      try { await toEffects({ name: "DAS older pit" }); const r = { places: places(), note: said("animations"), other: said("default") }; await TrapCreator.instance.close({ force: true });
        game.modules.get(L).api.openTrapCreator({ actor: game.actors.getName("DAS silent pit") }); await until(() => el('[data-step="effects"]')); await press('[data-step="effects"]'); r.stored = places()[1]; await press('[data-field="zoneVisual"][data-value=""]'); r.back = places()[1][0];
        r.step = el('[data-step="effects"]').textContent; r.claims = [text("TrapCreator.Effects.Said.noZoneVisual"), text("TrapCreator.Effects.Said.noZoneSound")].some(s => TrapCreator.instance.element.textContent.includes(s)); await TrapCreator.instance.close({ force: true });
        const doc = fromUuidSync(args.uuid); await doc.update({ "system.trap.sound": { mode: "none", src: "" } }); const was = await editor(doc), s = was.element.querySelector('[data-draft="sound.mode"]'); r.unheard = s.selectedOptions[0].textContent.trim() === text("TrapEditor.Fx.Mode.noneSoundUnheard"); await was.close({ force: true });
        await doc.update({ "system.trap.animation": { mode: "auto", src: "" } }); const app = await editor(doc); Object.assign(r, { images: options(app, "animation.mode"), always: hint(app, "AnimationsActive"), follow: hint(app, "AnimationsFollow") }); await app.close({ force: true }); return r; }
      finally { api.trapChoices = true; }`, { uuid: chest?.uuid });
    ctx.expect(old && old.places.flat().every(p => p.endsWith("|")) && old.note && !old.other && old.images === "auto,pick" && old.always && !old.follow, "an older version: no « None », and both windows say that it also plays its own");
    ctx.expect(old && old.stored.join() === [`${w?.noV}|${w?.on}`, `${w?.noS}|${w?.on}`].join() && old.back === `${w?.noV}|` && !old.claims && old.unheard, "« None » chosen earlier: it can be taken back, and is said to silence nothing");
  }
};
