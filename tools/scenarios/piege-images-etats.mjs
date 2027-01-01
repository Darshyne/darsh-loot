/**
 * TRP-210, TRP-211: a trap token's image by state, at the GM and on the real client of « claude player »:
 *  1. on tokens of half a square, 2 × 2 and 1 × 3: each state with an image of its own shows it as it is, neither greyed nor cracked, its
 *     icon kept, fitted to the token, which keeps its size and its own image; back to spotted, its own image again. A video too;
 *  2. a state with none, and a file that does not exist: the token's image with today's look;
 *  3. a trap that rearms at once: « gone off » while it strikes, then its own image, on both sides;
 *  4. « No image for the players »: none of them for the player;
 *  5. the default image a video: the zones shown before they are laid and the trap's window show its sheet's picture; a state's video has no sound.
 */
import { trapTokenScene, PREVIEW } from "../lib/trap-token-scene.mjs";

const IMAGES = { sprung: "icons/environment/traps/trap-jaw-steel.webp", disarmed: "icons/environment/traps/pressure-plate.webp", destroyed: "toolclips/tools/token-select.webm" };
const SIZES = { half: [0.5, 0.5], big: [2, 2], long: [1, 3] };
const GREY = 0x8c8c8c, GONE = 0xb0b0b0, WHITE = 0xffffff;

const LOOK = `
  const look = await import("/modules/darsh-loot/scripts/runtime/trap-token-look.mjs");
  const { objectScale } = await import("/modules/darsh-loot/scripts/core/drop.mjs");
  /** What each of these tokens shows; \`fit\`: the whole image, neither stretched nor cut, in the part of its squares that the world's setting gives placed objects. */
  const shown = ids => ids.map(id => { const d = scene.tokens.get(id), t = d.object, m = t.mesh, s = d.getSize(), c = t.center;
    return { ...look.trapLookState(t), src: d.texture.src, size: [d.width, d.height].join("x"), centred: (Math.abs(m.x - c.x) < 1) && (Math.abs(m.y - c.y) < 1),
      fit: (Math.abs(Math.max(m.width / s.width, m.height / s.height) - objectScale(s.width, s.height, scene.grid.size, game.settings.get("darsh-loot", "objectSize") / 100)) < 0.01)
        && (Math.abs((m.width / m.height) - (m.texture.width / m.texture.height)) < 0.01) }; });`;

export default {
  name: "loot — TRP-210/211: the image of each state of a trap token, small, large and long",
  players: true,
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, images");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOOK + code, extra), player = (code, extra) => set.player(LOOK + code, extra);
    const made = await gm(`
      const actor = await fromUuid(args.darts);
      await actor.update({ "prototypeToken.flags.darsh-loot.trap": { images: args.IMAGES, effectOn: "cells", hidden: { enabled: true, dc: 30, passive: 0 } } });
      const out = {}; let x = 400;
      for ( const [name, [width, height]] of Object.entries(args.SIZES) ) {
        const data = (await actor.getTokenDocument({ x, y: 400, width, height, name, ...(args.level ? { level: args.level } : {}) }, { parent: scene })).toObject();
        out[name] = (await scene.createEmbeddedDocuments("Token", [data]))[0].id; x += 400;
      }
      await wait(1500); return out;`, { IMAGES, SIZES });
    if ( !ctx.expect(made?.half && made.big && made.long, `three traps placed (${JSON.stringify(made)})`) ) return;
    const ids = Object.values(made), sizes = Object.values(SIZES).map(v => v.join("x")).join();
    const put = (id, list=ids) => gm(`const m = await import(S + "runtime/trap-token-state.mjs");
      for ( const t of args.list ) await m.setTrapState(m.tokenTrap(scene.tokens.get(t)), args.id); await wait(1500); return shown(args.list);`, { id, list });
    const see = (list=ids) => player(`await wait(1200); return shown(args.list);`, { list });
    const both = async (id, test, what) => {
      const sides = { GM: await put(id), player: await see() };
      for ( const [side, all] of Object.entries(sides) ) {
        ctx.log(`${what} — ${side}: ${JSON.stringify(all)}`);
        ctx.expect(all?.length === 3 && all.every(t => test(t) && t.fit && t.centred && t.image && (t.icon === id)), `${what}, ${side}: on the three sizes`);
        ctx.expect(all?.map(t => t.size).join() === sizes && all.every(t => t.src === "icons/svg/trap.svg"), `${what}, ${side}: the tokens keep their size and their own image`);
      }
    };

    // 1. Each state.
    await both("spotted", t => (t.own === null) && (t.tint === WHITE), "spotted: the token's own image");
    for ( const [id, src] of Object.entries(IMAGES) ) await both(id, t => (t.own === src) && (t.tint === WHITE) && !t.cracks, `${id}: its image as it is`);
    await both("spotted", t => (t.own === null) && (t.tint === WHITE), "spotted again: the token's own image is back");

    // 2. None, then a file that is not there.
    await gm(`for ( const t of args.ids ) await scene.tokens.get(t).update({ "flags.darsh-loot.trap.images": { disarmed: "", sprung: "nowhere/das-missing.webp" } }); return true;`, { ids });
    await both("disarmed", t => (t.own === null) && (t.tint === GREY), "disarmed without an image: greyed as before");
    await both("sprung", t => (t.own === null) && (t.tint === GONE), "a file that is not there: the token's own image, greyed as before");

    const said = (await ctx.clientErrors()).map(e => JSON.stringify(e));
    ctx.expect(said.length > 0 && said.every(e => e.includes("das-missing.webp")), `the console names the missing file, and nothing else (${said.length})`);

    // 3. Rearms at once: what each side shows, moment by moment, while the walker steps on it.
    await gm(`await scene.tokens.get(args.big).update({ "flags.darsh-loot.trap": { rearm: "time", delay: 0, "images": { sprung: args.src } } }); return true;`, { big: made.big, src: IMAGES.sprung });
    await put("hidden", [made.big]);
    await gm(`await scene.tokens.get(args.walker).update({ x: 500, y: 500 }, { teleport: true }); await wait(500); return true;`);
    const WATCH = `const seen = []; for ( const end = Date.now() + 7500; Date.now() < end; await wait(100) ) {
      const t = scene.tokens.get(args.big).object, now = t.visible ? look.trapLookState(t).own : "unseen"; if ( seen.at(-1) !== now ) seen.push(now); } return seen;`;
    const watching = player(WATCH, { big: made.big });
    await new Promise(r => setTimeout(r, 2500));
    const mine = await gm(`scene.tokens.get(args.walker).update({ x: 800, y: 500 }); ${WATCH}`, { big: made.big }), theirs = await watching;
    const armed = await gm(`await wait(1500); return { look: shown([args.big])[0], armed: scene.tokens.get(args.big).getFlag(L, "trap").triggeredAt !== null };`, { big: made.big });
    ctx.log(`rearms at once: ${JSON.stringify({ mine, theirs, armed })}`);
    ctx.expect(mine?.includes(IMAGES.sprung) && theirs?.includes(IMAGES.sprung), "it strikes: « gone off » on both sides");
    ctx.expect(armed?.armed && (armed.look.own === null) && (armed.look.icon === "spotted") && (mine?.at(-1) === null), "then its own image, spotted and armed");

    // 4. No image for the players.
    await gm(`await scene.tokens.get(args.half).update({ "flags.darsh-loot.trap": { noImage: true, images: { sprung: args.src } } }); return true;`, { half: made.half, src: IMAGES.sprung });
    const gone = { gm: await put("sprung", [made.half]), player: await see([made.half]) };
    ctx.log(`no image: ${JSON.stringify(gone)}`);
    ctx.expect(gone.gm?.[0].own === IMAGES.sprung && gone.gm[0].image, "« No image for the players »: the GM sees it");
    ctx.expect(gone.player && !gone.player[0].image && !gone.player[0].own, "the player has none of it");

    // 5. The default image a video: a still picture where a video cannot be.
    const still = await set.gm(PREVIEW + `
      const actor = await fromUuid(args.darts), { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
      await actor.update({ "prototypeToken.texture.src": args.video, "prototypeToken.flags.darsh-loot.trap.zones": { version: 1, pieces: [{ role: "effect", layout: { id: "line", rotation: 0, length: 5 } }] } });
      announce(args.darts, 250, 1050); await opened(); await wait(800);
      const sprites = canvas.interface.children.flatMap(c => c.children ?? []).filter(s => (s instanceof PIXI.Sprite) && (s.alpha === 0.85));
      const preview = sprites.map(s => !game.video.getVideoSource(s.texture) && s.texture.valid); pressBar("cancel"); await closed();
      const t = scene.tokens.get(args.big); await t.update({ "texture.src": args.video, "flags.darsh-loot.trap.images.sprung": args.video });
      const app = openTrapEditor(t), img = await until(() => app.element?.querySelector(".dlo-trap-ident img")); await until(() => img?.complete, 3000);
      const head = img && { src: img.getAttribute("src"), drawn: img.naturalWidth > 0 }; await app.close();
      return { preview, head };`, { big: made.half, video: IMAGES.destroyed });
    ctx.log(`default a video: ${JSON.stringify(still)}`);
    ctx.expect(still?.preview?.join() === "true", "the zones shown before they are laid: a still picture on the square");
    ctx.expect(still?.head?.drawn && still.head.src.endsWith("trap.svg"), "its window: its sheet's picture");
    await put("sprung", [made.half]);
    const sound = await gm(`const v = game.video.getVideoSource(scene.tokens.get(args.big).object.mesh.texture); return v && { muted: v.muted, playing: !v.paused };`, { big: made.half });
    ctx.expect(sound?.muted && sound.playing, `a state's video plays without its sound (${JSON.stringify(sound)})`);
  }
};
