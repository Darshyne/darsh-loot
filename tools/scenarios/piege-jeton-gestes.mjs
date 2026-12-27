/**
 * TRP-149, TRP-160: what a player does with a spotted trap token, on the real client of « claude player » (and what the GM has there):
 *  1. hidden: no cursor, no entry; spotted: the disarm cursor and « Disarm the trap » alone; nothing else of the token is given;
 *  2. a left click on it opens the menu and disarms nothing;
 *  3. « Disarm »: the walk stops at the trap's edge, then asks; given up, nothing happened; done, the trap is disarmed;
 *  4. a creature standing on it: « Disarm the trap » is still reached, its own click is not taken; the GM has every entry of the trap;
 *  5. « No image for the players », the trigger drawn elsewhere: disarmed from the trigger, the token's square says nothing.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const HAND = `
  const ui5 = game.modules.get("dnd5e-combat").api.ui;
  const hero = () => scene.tokens.get(args.hero);
  await canvas.animatePan({ x: 1000, y: 800, scale: 0.6, duration: 0 }); await wait(200);
  const fire = (type, x, y, button, buttons) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const cursorAt = async (x, y) => { fire("pointermove", x - 5, y, -1, 0); await wait(120); fire("pointermove", x, y, -1, 0); await wait(300); return document.body.dataset.darshLootCursor ?? null; };
  const click = async (x, y, button=0) => { await cursorAt(x, y); fire("pointerdown", x, y, button, button ? 2 : 1); await wait(60); fire("pointerup", x, y, button, 0); await wait(500); };
  const menu = () => document.querySelector(".dnd5e-combat-menu");
  const lines = () => [...(menu()?.querySelectorAll(":scope > button") ?? [])].map(b => b.textContent.trim());
  const shut = async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); menu()?.remove(); await wait(150); };
  const square = (x, y) => (ui5.groundMenu({ x, y }) ?? []).filter(e => e.group === "trap");
  const portraits = (x, y) => { const list = []; Hooks.callAll("dnd5e-combat.pointTargets", list, { token: hero(), point: { x, y } });
    return list.filter(t => t.id.endsWith("#trap")).map(t => ({ name: t.name, area: !!t.area, entries: t.entries().map(e => e.label) })); };
  const dialog = () => [...foundry.applications.instances.values()].find(a => a.options.window?.title === text("TrapZone.ConfirmTitle"));
  const place = () => [hero()._source.x, hero()._source.y].join();
`;

export default {
  name: "loot — TRP-149/160: a player and a spotted trap token",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, player");
    if ( !set ) return;
    const { s } = set, gm = set.gm, player = (code, extra) => set.player(HAND + code, extra);
    s.trap = (await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const { token } = await drop("Actor", args.darts, 850, 850); return token?.id ?? null;`));
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;
    const before = await player(`const was = { click: game.settings.get(L, "clickToLoot"), stack: game.settings.get("dnd5e-combat", "stackUnfold") };
      await game.settings.set(L, "clickToLoot", "walk"); return was;`);
    // Given back here: the player's client is closed before the runner's own restoring.
    try { await this.steps(ctx, { s, gm, player }); }
    finally {
      if ( before ) await player(`await game.settings.set(L, "clickToLoot", args.was.click); await game.settings.set("dnd5e-combat", "stackUnfold", args.was.stack); return true;`, { was: before });
    }
  },

  async steps(ctx, { s, gm, player }) {
    const write = path => gm(`await trapHandle(trap()).update(args.path); await wait(700); return true;`, { path });

    // 1. Hidden, then spotted.
    const LOOK = `const t = trap()?.object; return { cursor: await cursorAt(850, 850), menu: square(850, 850).map(e => e.label), portraits: portraits(850, 850), visible: !!t?.visible,
      secret: !!trap()?.isSecret, takes: !!t?.interactive, name: !!t?.nameplate?.visible, bars: !!t?.bars?.visible, want: text("TrappedTrap.Disarm") };`;
    const hidden = await player(LOOK);
    ctx.expect(hidden && !hidden.cursor && !hidden.menu.length && !hidden.portraits.length && !hidden.visible, `hidden: no cursor, no entry (${JSON.stringify(hidden)})`);
    await write({ "hidden.found": true, "source.hidden.found": true });
    const spotted = await player(LOOK);
    ctx.log(`spotted: ${JSON.stringify(spotted)}`);
    ctx.expect(["go", "disarm", "disarm-far"].includes(spotted?.cursor), `spotted: a cursor over it (${spotted?.cursor})`);
    ctx.expect(spotted?.menu.join() === spotted?.want, "« Disarm the trap », and nothing else of the trap's");
    ctx.expect(spotted?.visible && spotted.secret && !spotted.takes && !spotted.name && !spotted.bars, "the token is seen; still secret: neither taken in hand, named, nor measured");

    // 2. The left click.
    const left = await player(`const from = place(); await click(850, 850); await wait(800);
      const out = { lines: lines(), dialog: !!dialog(), still: from === place(), want: text("TrappedTrap.Disarm") }; await shut(); return out;`);
    ctx.log(`left click: ${JSON.stringify(left)}`);
    ctx.expect(left?.lines.includes(left.want), "a left click opens the menu, with « Disarm the trap »");
    ctx.expect(left && !left.dialog && left.still, "nothing rolled, nobody walked");

    // 3. The walk, and the disarming.
    const walk = await player(`const from = place(); square(850, 850)[0].run();
      for ( let i = 0; i < 120 && !dialog(); i++ ) await wait(100);
      const out = { from, to: place(), asked: !!dialog() };
      dialog()?.element.querySelector('button[data-action="no"]')?.click(); await wait(500);
      out.near = await cursorAt(850, 850); return out;`);
    ctx.log(`walk: ${JSON.stringify(walk)}`);
    const [x, y] = (walk?.to ?? "0,0").split(",").map(Number);
    ctx.expect(walk?.asked && walk.from !== walk.to && Math.max(Math.abs(x - 800), Math.abs(y - 800)) === 100, `the walk stops at the trap's edge, then the roll is asked for (${walk?.to})`);
    ctx.expect(walk?.near === "disarm", "within reach: the disarm cursor");
    const still = await gm(`const t = settings(); return { armed: t.armed !== false, disarmed: !!t.disarmed, last: t.triggeredAt ?? null };`);
    ctx.expect(still?.armed && !still.disarmed && still.last === null, "given up: the trap neither went off nor is disarmed");

    // 4. A creature standing on it, once it has gone off under its feet.
    const stands = await gm(`await trapHandle(trap()).update({ armed: false, triggeredAt: game.time.worldTime }); await wait(500);
      const walker = scene.tokens.get(args.walker); await walker.update({ x: 800, y: 800 }, { teleport: true }); await wait(900);
      canvas.tokens.releaseAll();
      const own = entries().filter(e => e.group === "trap").map(e => e.label);
      const list = []; Hooks.callAll("dnd5e-combat.pointTargets", list, { token: null, point: { x: 850, y: 850 } });
      return { own, twice: list.filter(t => t.id.endsWith("#trap")).length, under: trap().sort < walker.sort, want: text("TrapMenu.Reset") };`);
    ctx.log(`GM, a creature on it: ${JSON.stringify(stands)}`);
    ctx.expect(stands?.own.includes(stands.want) && stands.under, "the GM: the trap keeps all its entries, under the creature");
    ctx.expect(stands?.twice === 0, "the GM: no second portrait beside the token's own");
    const covered = await player(`const out = { portraits: portraits(850, 850), cursor: await cursorAt(850, 850), want: text("TrappedTrap.Disarm") };
      // The pile's chips are the Core's own scenarios: here, the same element in the menu's portraits.
      await game.settings.set("dnd5e-combat", "stackUnfold", false); await wait(500);
      await click(850, 850, 2); out.lines = lines();
      const strip = [...(menu()?.querySelectorAll(".dnd5e-combat-menu-portraits > button") ?? [])]; out.strip = strip.length;
      strip.at(-1)?.click(); await wait(500); out.trap = lines(); await shut(); return out;`);
    ctx.log(`player, a creature on it: ${JSON.stringify(covered)}`);
    ctx.expect(covered?.portraits.length === 1 && covered.portraits[0].entries.join() === covered.want && !covered.portraits[0].area, "the player: the trap is offered under the creature, with « Disarm the trap » alone");
    ctx.expect(covered?.strip === 2 && !covered.lines.includes(covered.want) && covered.trap.join() === covered.want, "the player: a right click opens the creature's menu; the trap's portrait, its own");
    ctx.expect(covered && !["go", "disarm"].includes(covered.cursor), "the creature keeps its own hover and click");
    const done = await player(`const r = await game.users.activeGM.query("darsh-loot.disarm", { behavior: trap().uuid, looter: hero().uuid, total: 30 }); await wait(900);
      return { ok: r?.ok, portraits: portraits(850, 850).length, menu: square(850, 850).length };`);
    ctx.expect(done?.ok && !done.portraits && !done.menu, `disarmed: nothing more is offered (${JSON.stringify(done)})`);

    // 5. A glyph whose trigger is elsewhere.
    await gm(`const walker = scene.tokens.get(args.walker); await walker.update({ x: 100, y: 1300 }, { teleport: true });
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test trigger", levels: args.level ? [args.level] : [], shapes: [{ type: "rectangle", x: 800, y: 300, width: 200, height: 100 }] }]);
      await trapHandle(trap()).update({ triggerRegion: r.uuid, noImage: true, armed: true, disarmed: false, triggeredAt: null, "hidden.found": true }); await wait(900); return true;`);
    const glyph = await player(`const there = { menu: square(850, 350).map(e => e.label), portraits: portraits(850, 350).length }, token = { menu: square(850, 850).length, portraits: portraits(850, 850).length };
      square(850, 350)[0]?.run(); for ( let i = 0; i < 150 && !dialog(); i++ ) await wait(100);
      const out = { there, token, to: place(), asked: !!dialog(), want: text("TrappedTrap.Disarm") };
      dialog()?.element.querySelector('button[data-action="no"]')?.click(); return out;`);
    ctx.log(`glyph: ${JSON.stringify(glyph)}`);
    ctx.expect(glyph?.there.menu.join() === glyph?.want && !glyph.token.menu && !glyph.token.portraits, "no image: the trigger's squares offer « Disarm », the token's square nothing");
    const [gx, gy] = (glyph?.to ?? "0,0").split(",").map(Number);
    ctx.expect(glyph?.asked && !((gx < 1000) && (gx + 100 > 800) && (gy < 400) && (gy + 100 > 300)), `the walk stops outside the trigger (${glyph?.to})`);
    const after = await gm(`return { armed: settings().armed !== false, last: settings().triggeredAt ?? null };`);
    ctx.expect(after?.armed && after.last === null, "and never set it off");
  }
};
