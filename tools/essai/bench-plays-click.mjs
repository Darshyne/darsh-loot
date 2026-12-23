/** Bench only: scene 6, steps 9 to 12: the player's left click on a dead enemy, then on a living one standing on a corpse. The Core's click attack is on. */
import { word } from "./words.mjs";

/** Hover, read the cursor, click, wait, and say what came of it. */
const CLICK = `const t = token(args.hero); await closeAll(); t.object.control({ releaseOthers: true }); const from = [t._source.x, t._source.y], uses = [], p = center(token(args.on));
const hook = Hooks.on("dnd5e.preUseActivity", a => { uses.push([a.item.name, [...game.user.targets].map(t => t.document.name)]); }), life = hp(args.on);
await look(p); const cursor = document.body.dataset.darshLootCursor ?? null; send("pointerdown", p, { button: 0, buttons: 1 }); await wait(80); send("pointerup", p, { button: 0 });
if ( args.wait ) await until(() => windows().length || uses.length, 9000); await wait(4000); Hooks.off("dnd5e.preUseActivity", hook);
return { cursor, uses, lost: life - hp(args.on), moved: (t._source.x !== from[0]) || (t._source.y !== from[1]), windows: windows().map(a => a.title), targets: [...game.user.targets].map(t => t.document.name) };`;

export async function corpseClick({ player, say, id, put, fr, shoot }) {
  const hero = id("token", "hero"), dead = id("token", "dead foe"), foe = id("token", "foe");
  const set = (module, key, value) => player("const was = game.settings.get(args.module, args.key); await game.settings.set(args.module, args.key, args.value); return was;", { module, key, value });
  const was = await set("dnd5e-combat", "clickToAttack", "always");
  try {
    await put("hero", 12, 3); await set("darsh-loot", "clickToLoot", "off");
    let r = await player(CLICK, { hero, on: dead }); await shoot("etape-9", "player");
    say(9, (r.cursor === "loot") && !r.uses.length && !r.targets.length && !r.moved && !r.windows.length, r);
    r = await player("return right(center(token(args.on)), args.hero);", { hero, on: dead }); say(10, r.labels.some(l => /^(Fouiller|Search)/.test(l)), r.labels);
    await player("closeMenu(); return true;"); await set("darsh-loot", "clickToLoot", "walk");
    r = await player(CLICK, { hero, on: dead, wait: true }); await shoot("etape-11", "player");
    say(11, !r.uses.length && !r.targets.length && (r.windows.length === 1) && (!fr || (r.windows[0] === word("Window.Title", { name: "Ennemi mort" }))), r);
    r = await player(CLICK, { hero, on: foe, wait: true }); await shoot("etape-12", "player");
    say(12, (r.cursor === null) && (r.uses[0]?.[0] === "Épée (essai)") && !r.windows.some(w => w.includes("Mort sous")) && r.moved, r);
  } finally { await set("dnd5e-combat", "clickToAttack", was); }
}
