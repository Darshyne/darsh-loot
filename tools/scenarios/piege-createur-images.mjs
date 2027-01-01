/**
 * TRP-208, TRP-210: the screen « Its images » of the creation window, in the GM's client. Chosen in Foundry's real file window: an image or a
 * video for a state, a video for the trap itself; each card shows what the scene will, its video playing. Made: on the token's settings, and
 * the sheet keeps a still image. Changed and copied: the images follow, one removed is gone, and the rest is not written.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const next = () => press('button[type="submit"]');
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); };
  const open = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => el(".dlo-creator-footer")); await wait(400); };
  const goTo = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const save = async () => { await goTo("check"); await next(); await until(() => !TrapCreator.instance); await wait(300); };
  const upTo = async step => { for ( let k = 0; (k < 10) && (TrapCreator.instance.at !== step); k++ ) await next(); };
  const pick = async (sel, path) => {
    el(sel).click(); const app = await until(() => [...foundry.applications.instances.values()].find(a => (a instanceof FilePicker) && a.rendered && a.element.querySelector('[name="file"]'))); await wait(500);
    const seen = { type: app.type, files: app.element.querySelectorAll("[data-file], .file").length }; app.element.querySelector('[name="file"]').value = path; app.element.querySelector('button[type="submit"]').click();
    await until(() => !app.rendered); await wait(600); return seen; };
  const cards = () => [...TrapCreator.instance.element.querySelectorAll(".dlo-creator-picture")].map(c => ({ src: c.querySelector("img, video").getAttribute("src"), tag: c.querySelector("img, video").tagName, worn: c.querySelector(".dlo-creator-frame").className.includes("worn"), remove: !!c.querySelector(".dlo-creator-link") }));
  const plays = async sel => { const v = await until(() => { const q = el(sel); return q?.readyState > 1 && q; }); const at = v.currentTime; await wait(600); return v.currentTime !== at && v.muted && v.loop; };
  const trapOf = a => a.prototypeToken.flags[L].trap;
  const VIDEO = "toolclips/tools/token-select.webm", ART = "icons/environment/traps/";`;

export default {
  name: "loot — TRP-210: the images of a trap, chosen in the creation window",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "creator images");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);

    const first = await gm(`await open({ name: "DAS images pit" }); await upTo("images"); const start = cards(), on = !el('button[type="submit"]').disabled;
      const seen = await pick('[data-action="chooseFile"][data-field="sprung"]', VIDEO); return { start, on, seen, cards: cards(), plays: await plays(".dlo-creator-picture video") };`);
    ctx.log(`first: ${JSON.stringify(first)}`);
    ctx.expect(first?.on && first.start.length === 4 && first.start.slice(1).every(c => c.worn && !c.remove && c.src === first.start[0].src) && !first.start[0].worn,
      "four cards: the default image, then the same one as the scene wears it; nothing to choose to go on");
    ctx.expect(first?.seen.type === "imagevideo" && first.seen.files > 0 && first.cards[1].tag === "VIDEO" && first.cards[1].remove && !first.cards[1].worn && first.plays,
      "« Choose… » opens Foundry's file window on the traps' images, videos included; the video chosen plays in its card, without sound");

    const second = await gm(`await pick('[data-action="chooseFile"][data-field="disarmed"]', ART + "net.webp"); await pick('[data-action="chooseFile"][data-field="destroyed"]', ART + "spiked-wall.webp");
      await press('[data-action="choose"][data-field="destroyed"]'); const removed = cards()[3]; await pick('[data-action="chooseFile"][data-field="img"]', VIDEO);
      return { removed, cards: cards(), side: await plays(".dlo-creator-side video") };`);
    ctx.expect(second?.removed.worn && second.cards[2].src.endsWith("net.webp") && second.cards[0].tag === "VIDEO" && second.cards[3].tag === "VIDEO" && second.side,
      `« Remove » gives the default image back; a video as the default one plays too, on the small grid included (${JSON.stringify(second)})`);

    const made = await gm(`await goTo("look"); const own = await plays(".dlo-creator-cards video"); await goTo("images"); await upTo("check"); const recap = el(".dlo-creator-recap").textContent.replace(/\\s+/g, " "); await save();
      const a = await until(() => game.actors.getName("DAS images pit")); const t = (await scene.createEmbeddedDocuments("Token", [(await a.getTokenDocument({ x: 600, y: 600 }, { parent: scene })).toObject()]))[0];
      return { own, recap, uuid: a.uuid, img: a.img, item: a.items.contents[0].img, src: a.prototypeToken.texture.src, images: trapOf(a).images, token: t.flags[L].trap.images };`);
    ctx.log(`made: ${JSON.stringify(made)}`);
    ctx.expect(made?.own && made.src.endsWith(".webm") && made.img === "icons/svg/trap.svg" && made.item === made.img, "made: its token has the video, its sheet and its blow a still image");
    ctx.expect(made?.images.sprung.endsWith(".webm") && made.images.disarmed.endsWith("net.webp") && made.images.destroyed === "" && JSON.stringify(made.token) === JSON.stringify(made.images), "its images are in its settings, and on the token it places");

    const edit = await gm(`const a = fromUuidSync(args.uuid), time = a._stats.modifiedTime; await open({ actor: a }); await goTo("images"); await save(); const still = a._stats.modifiedTime === time, before = foundry.utils.deepClone(trapOf(a));
      await open({ actor: a }); await goTo("images"); await press('[data-action="choose"][data-field="sprung"]'); await save(); const { images, ...rest } = trapOf(a), { images: old, ...was } = before;
      return { still, images, rest: JSON.stringify(rest) === JSON.stringify(was), img: a.img, src: a.prototypeToken.texture.src };`, { uuid: made?.uuid });
    ctx.expect(edit?.still && edit.images.sprung === "" && edit.images.disarmed.endsWith("net.webp") && edit.rest && edit.src.endsWith(".webm"), `« Edit the trap »: looked at, nothing is written; one image removed, only the images change (${JSON.stringify(edit)})`);

    const copy = await gm(`await open({}); await press('[data-value="copy"]'); await type('[name="source"]', args.uuid); await until(() => TrapCreator.instance.draft.source); await wait(400); await goTo("images"); const shown = cards();
      await pick('[data-action="chooseFile"][data-field="img"]', ART + "pressure-plate.webp"); await goTo("look"); await type('[name="name"]', "DAS images copy"); await save(); const a = await until(() => game.actors.getName("DAS images copy"));
      return { shown, images: trapOf(a).images, img: a.img, item: a.items.contents[0].img, src: a.prototypeToken.texture.src, source: fromUuidSync(args.uuid).prototypeToken.texture.src };`, { uuid: made?.uuid });
    ctx.expect(copy?.shown[2].src.endsWith("net.webp") && copy.images.disarmed.endsWith("net.webp") && [copy.img, copy.item, copy.src].every(s => s.endsWith("pressure-plate.webp")) && copy.source.endsWith(".webm"),
      `a copy takes its images; an image in place of the video is the sheet's too, and the trap copied is untouched (${JSON.stringify(copy)})`);
  }
};
