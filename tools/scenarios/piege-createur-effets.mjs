/**
 * TRP-208, TRP-212: the screen « Its effects » of the creation window, in the GM's client:
 *  1. nothing to choose to go on; files chosen in Foundry's real file window, a visual or a sound; on the small grid the one on the trap and
 *     the one in its zone, cut to it; « Listen » plays and stops, and never outlives the screen;
 *  2. made « for as long as it has gone off » and placed: gone off, the scene shows and plays what was chosen;
 *  3. changed: looked at, nothing is written; « once », only its effects change, and nothing loops any more; a trap that acts each round
 *     starts with « for as long »;
 *  4. copied: the copy has the same effects; the window closed while a sound is heard, silence.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs"), lp = await import(S + "runtime/trap-loops.mjs");
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const upTo = async step => { for ( let k = 0; (k < 10) && (TrapCreator.instance.at !== step); k++ ) await next(); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(400); };
  const save = async () => { await goTo("check"); await next(); await until(() => !TrapCreator.instance); await wait(300); };
  const pick = async (field, path) => {
    el('[data-action="chooseFile"][data-field="' + field + '"]').click();
    const app = await until(() => [...foundry.applications.instances.values()].find(a => (a instanceof FilePicker) && a.rendered && a.element.querySelector('[name="file"]'))); await wait(400);
    const seen = { type: app.type, files: app.element.querySelectorAll("[data-file], .file, [data-path]").length };
    app.element.querySelector('[name="file"]').value = path; app.element.querySelector('button[type="submit"]').click(); await until(() => !app.rendered); await wait(500); return seen; };
  const places = () => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-effect")].map(p => ({ media: p.querySelector(".dlo-creator-frame :is(img, video)")?.getAttribute("src") ?? null, said: [...p.querySelectorAll("div small")].map(s => s.textContent), where: p.querySelector("header small").textContent, hear: !!p.querySelector('[data-action="hear"]') }));
  const lasts = () => TrapCreator.instance.element.querySelector('[data-field="loop"][aria-pressed="true"]')?.dataset.value ?? null;
  const notes = () => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-notes > p")].map(p => p.textContent);
  const onGrid = async n => { await until(() => { const all = [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-fx > *")]; return (all.length === n) && all.every(m => m.style.visibility === "visible"); }, 4000);
    const floor = el(".dlo-creator-floor").getBoundingClientRect(); return [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-fx > *")].map(m => { const b = m.getBoundingClientRect(), side = floor.width / 100; return { src: m.getAttribute("src").split("/").pop(), cut: !!m.parentElement.style.clipPath, seen: m.style.visibility === "visible", x: Math.round((b.x - floor.x) / side), y: Math.round((b.y - floor.y) / side), w: Math.round(b.width / side), h: Math.round(b.height / side) }; }); };
  const trapOf = a => a.prototypeToken.flags[L].trap;
  const VIDEO = "toolclips/tools/token-select.webm", ART = "icons/environment/traps/spiked-wall.webp", LOCK = "sounds/lock.wav", MUSIC = "sounds/drums.wav";`;

export default {
  name: "loot — TRP-212: the effects of a trap, chosen in the creation window",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator effects");
    if ( !set ) return;
    const gm = async (what, code, extra) => { const r = await set.gm(LOCAL + code, extra); ctx.log(`${what}: ${JSON.stringify(r)}`); return r; };

    // 1. The screen.
    const first = await gm("first", `await open({ name: "DAS effects pit" }); await upTo("hits"); await press('[data-field="hits"][data-value="line"]'); await upTo("effects");
      const cards = [...TrapCreator.instance.element.querySelectorAll('[data-field="loop"]')].map(b => b.disabled); const start = { cards, places: places(), lasts: lasts(), on: !el('button[type="submit"]').disabled, notes: notes().length }; const visual = await pick("trapVisual", VIDEO), sound = await pick("trapSound", LOCK); return { start, visual, sound, places: places() };`);
    ctx.expect(first?.start.on && first.start.places.length === 2 && first.start.places.every(p => !p.media && !p.hear) && first.start.lasts === "false" && first.start.cards.join() === "true,true" && first.start.notes > 0, "two places, nothing chosen; « how long » waits for a file, and says so; nothing to choose to go on");
    ctx.expect(first?.visual.type === "imagevideo" && first.visual.files > 0 && first.sound.type === "audio" && first.sound.files > 0, "« Choose… » opens Foundry's file window on images and videos, or on sounds");
    ctx.expect(first?.places[0].media?.endsWith(".webm") && first.places[0].said.join().includes("lock.wav") && first.places[0].hear && !first.places[1].media && !first.places[1].hear, "chosen for the trap: shown and named there, « Listen » offered; nothing in the zone");

    const grid = await gm("grid", `await pick("zoneVisual", ART); await pick("zoneSound", MUSIC); const drawn = await onGrid(2), hits = [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-grid .dlo-hits")].length;
      await press('[data-value="true"][data-field="loop"]'); return { drawn, hits, lasts: lasts(), notes: notes(), where: places().map(p => p.where), said: el('[data-step="effects"]').textContent.replace(/\\s+/g, " ") };`);
    const onTrap = grid?.drawn.find(d => d.src.endsWith(".webm")), inZone = grid?.drawn.find(d => d.src.endsWith(".webp"));
    ctx.expect(onTrap?.seen && !onTrap.cut && inZone?.seen && inZone.cut && Math.abs((onTrap.x + (onTrap.w / 2)) - 50) <= 1 && Math.abs((onTrap.y + (onTrap.h / 2)) - 50) <= 1 && Math.abs(inZone.y + (inZone.h / 2) - 50) + Math.abs(inZone.x + (inZone.w / 2) - 50) > 10,
      "on the small grid: one on the trap, the other over its zone, cut to it");
    ctx.expect(grid?.lasts === "true", "« for as long as it has gone off » is the answer pressed");

    const heard = await gm("heard", `const h = () => TrapCreator.instance.listening, play = async field => { await press('[data-action="hear"][data-field="' + field + '"]'); await until(() => h().sound?.playing, 3000); };
      const shown = () => TrapCreator.instance.element.querySelectorAll(".dlo-heard").length; await play("zoneSound"); const a = h().sound, one = { playing: a?.playing, shown: shown(), locked: game.audio.locked };
      await press('[data-action="hear"][data-field="zoneSound"]'); await wait(300); const two = { playing: a?.playing, shown: shown() };
      await play("zoneSound"); const b = h().sound, three = b?.playing; await next(); await wait(300); return { one, at: TrapCreator.instance.at, two, three, left: b?.playing, field: h().field };`);
    ctx.expect(heard?.one.playing && heard.one.shown === 1 && !heard.two.playing && heard.two.shown === 0, "« Listen » plays it, and becomes « stop »; pressed again, silence");
    ctx.expect(heard?.three && !heard.left && heard.field === null && heard.at === "text", "the screen left, silence");

    // 2. Made, placed, gone off.
    const made = await gm("made", `await upTo("check"); const recap = el(".dlo-creator-recap").textContent.replace(/\\s+/g, " "); await save(); const a = await until(() => game.actors.getName("DAS effects pit")), { animation, sound, onTrap } = trapOf(a);
      const { token } = await drop("Actor", a.uuid, 650, 650); return { recap, uuid: a.uuid, animation, sound, onTrap, token: token?.id };`);
    ctx.expect(made && [made.animation, made.sound, made.onTrap.animation, made.onTrap.sound].every(f => f.mode === "pick" && f.loop === true), "made: the four files in its settings, to go on");
    const fired = await gm("fired", `const { fireTrap } = await import(S + "runtime/traps.mjs"); await fireTrap(trapHandle(trap()), scene.tokens.get(args.walker)); scene.tokens.get(args.hero).object.control({ releaseOthers: true });
      await until(() => lp.trapLoopsRunning().length === 4, 6000); return lp.trapLoopsRunning().map(({ src, visual, cut }) => ({ src: src.split("/").pop(), visual, cut }));`, { trap: made?.token });
    ctx.expect(fired?.length === 4 && fired.filter(f => f.visual).length === 2 && fired.some(f => f.cut && f.src.endsWith(".webp")), "placed and gone off: the scene shows and plays what was chosen");

    // 3. Changed.
    const edit = await gm("edit", `const a = fromUuidSync(args.uuid), time = a._stats.modifiedTime; await open({ actor: a }); await goTo("effects"); const pressed = lasts(), shown = places(); await save(); const still = a._stats.modifiedTime === time, before = foundry.utils.deepClone(trapOf(a));
      await open({ actor: a }); await goTo("effects"); await press('[data-action="choose"][data-field="zoneSound"]'); await press('[data-field="loop"][data-value="false"]'); await save();
      const { animation, sound, onTrap, ...rest } = trapOf(a), { animation: x, sound: y, onTrap: z, ...was } = before; return { pressed, shown, still, animation, sound, onTrap, rest: foundry.utils.objectsEqual(rest, was), img: a.img };`, { uuid: made?.uuid });
    ctx.expect(edit?.pressed === "true" && edit.shown.every(p => p.media && p.hear) && edit.still, "« Edit the trap »: its choices are shown; looked at, nothing is written");
    ctx.expect(edit?.rest && edit.sound.mode === "auto" && edit.sound.src === "" && [edit.animation, edit.onTrap.animation, edit.onTrap.sound].every(f => f.mode === "pick" && !f.loop) && !edit.sound.loop, "a sound removed, the rest « once »: only its effects change, and nothing loops");

    const rounds = await gm("rounds", `const a = fromUuidSync(args.uuid); await a.update({ "prototypeToken.flags.darsh-loot.trap": { eachRound: true, animation: { mode: "auto", src: "" }, onTrap: { animation: { mode: "auto", src: "" }, sound: { mode: "auto", src: "" } } } });
      await open({ actor: a }); await goTo("effects"); const r = { lasts: lasts(), places: places() }; await TrapCreator.instance.close(); return { ...r, closed: !TrapCreator.instance };`, { uuid: made?.uuid });
    ctx.expect(rounds?.lasts === "true" && rounds.places.every(p => !p.media) && rounds.closed, "one that acts each round, nothing chosen yet: it starts with « for as long »");

    // 4. Copied, then closed while listening.
    const copied = await gm("copied", `const a = fromUuidSync(args.uuid), loud = { mode: "pick", src: MUSIC, loop: true, volume: 0.5 }; await a.update({ "prototypeToken.flags.darsh-loot.trap.sound": loud });
      const known = new Set(game.actors.map(x => x.id)); await open(); await press('[data-field="from"][data-value="copy"]'); const list = el('[name="source"]'); list.value = a.uuid; list.dispatchEvent(new Event("input", { bubbles: true })); await until(() => TrapCreator.instance.draft.source === a.uuid); await wait(400);
      await goTo("effects"); const shown = places(); await pick("trapSound", LOCK); await save(); const b = await until(() => game.actors.find(x => !known.has(x.id))), t = trapOf(b), of = { sound: t.sound, onTrap: t.onTrap }; await b.delete(); return { shown, ...of };`, { uuid: made?.uuid });
    ctx.expect(copied?.shown[1].hear && copied.sound.src.endsWith("drums.wav") && copied.sound.loop && copied.sound.volume === 0.5 && copied.onTrap.sound.src.endsWith("lock.wav") && copied.onTrap.sound.loop, "a copy: the same effects, what was chosen here added, to go on as well");
    const closed = await gm("closed", `await open({ actor: fromUuidSync(args.uuid) }); await goTo("effects"); await press('[data-action="hear"][data-field="zoneSound"]'); const h = TrapCreator.instance.listening; await until(() => h.sound?.playing, 3000); const s = h.sound, on = s?.playing; await TrapCreator.instance.close({ force: true }); await wait(300); return { on, left: s?.playing };`, { uuid: made?.uuid });
    ctx.expect(closed?.on && !closed.left, "the window closed while a sound is heard: silence");
  }
};
