/**
 * TRP-170 (1): the chip of a trap token under a character, in the Core's unfolded stack, on both pages:
 *  1. hidden: the player's stack has no chip of it (nothing unfolds on the character alone); the GM's has one, « Hidden »;
 *  2. spotted: the player's chip is the trap token's own image, never an icon, with « Spotted »; the GM's too;
 *  3. disarmed in view: no longer declared to the player; the GM's chip says « Disarmed »;
 *  4. out of play: nothing for the player, the GM's chip « Out of play »;
 *  5. « No image for the players », spotted: a chip without the token's image nor a state.
 * Needs the Core with the hook `stackBadge`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

/** The pointer resting on the pile, then what this page's stack shows. */
const PILE = `
  const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
  const rest = async (x, y) => {
    const view = canvas.app.view;
    const send = p => view.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
    await canvas.animatePan({ x, y, scale: 1, duration: 0 }); await wait(400);
    send({ x: 5, y: 5 }); await wait(200);
    const at = canvas.clientCoordinatesFromCanvas({ x, y }); send(at); await wait(300); send({ x: at.x + 1, y: at.y }); await wait(1400);
  };
  const pile = async () => {
    const was = game.settings.get("dnd5e-combat", "stackUnfold"); if ( !was ) await game.settings.set("dnd5e-combat", "stackUnfold", true);
    await rest(850, 850);
    const u = unfold.unfoldedNow();
    const out = u ? { names: u.names, bodies: u.bodies, badges: u.badges.map(b => b && { label: b.label, img: b.img.split("/").pop(), drawn: b.drawn }) } : null;
    canvas.app.view.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 5, clientY: 5, pointerId: 1, pointerType: "mouse", isPrimary: true })); await wait(700);
    if ( !was ) await game.settings.set("dnd5e-combat", "stackUnfold", was);
    const i = out ? out.bodies.indexOf(args.trap) : -1;
    return { chips: out?.names.length ?? 0, trap: i >= 0, badge: out?.badges[i] ?? null, names: out?.names ?? [], badges: out?.badges.filter(Boolean).length ?? 0 };
  };
`;

export default {
  name: "loot — TRP-170: a trap token's chip in the unfolded stack, its image and its state",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, chip");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(PILE + code, extra), player = code => set.player(PILE + code), show = v => JSON.stringify(v);
    if ( !(await gm(`return !!game.modules.get("dnd5e-combat").api.ui.showGroundMenu;`)) ) { ctx.log("a Core without the state badge: not applicable"); return; }
    s.trap = await gm(`const { token } = await drop("Actor", args.darts, 850, 850);
      await scene.tokens.get(args.walker).update({ x: 800, y: 800 }, { teleport: true }); await wait(600); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped, a character over it") ) return;
    const put = async id => {
      await gm(`const m = await import(S + "runtime/trap-token-state.mjs"); await m.setTrapState(m.tokenTrap(trap()), args.id); await wait(900); return true;`, { id });
      const seen = [await gm(`canvas.tokens.releaseAll(); return pile();`), await player(`return pile();`)];
      ctx.log(`${id}: GM ${show(seen[0])} — player ${show(seen[1])}`);
      return seen;
    };
    const words = await gm(`return Object.fromEntries(["hidden", "spotted", "disarmed", "out"].map(id => [id, text("TrapToken.State." + id)]));`);
    const says = (side, id) => side?.trap && (side.badge?.label === words[id]) && (side.badge.img === `trap-${id}.png`) && side.badge.drawn;

    const hidden = await put("hidden");
    ctx.expect(says(hidden[0], "hidden"), "hidden: the GM's chip, « Hidden »");
    ctx.expect(!hidden[1]?.trap && hidden[1].chips < 2 && !hidden[1].badges, `hidden: no chip at all for the player (${show(hidden[1])})`);
    const spotted = await put("spotted");
    ctx.expect(says(spotted[0], "spotted") && (spotted[0].chips === 2), "spotted: the GM's chip, one for the trap");
    ctx.expect(says(spotted[1], "spotted") && (spotted[1].chips === 2), `spotted: the player's chip is the trap's own image, « ${words.spotted} » (${show(spotted[1])})`);
    const disarmed = await put("disarmed");
    ctx.expect(says(disarmed[0], "disarmed"), "disarmed: the GM's chip says so");
    const out = await put("out");
    ctx.expect(says(out[0], "out"), "out of play: the GM's chip says so");
    ctx.expect(!out[1]?.trap && !out[1].badges, "out of play: nothing for the player");
    await gm(`await trapHandle(trap()).update({ noImage: true }); return true;`);
    const glyph = await put("spotted");
    ctx.expect(!glyph[1]?.trap && !glyph[1].badges, `no image for the players: neither the token's image nor its state (${show(glyph[1])})`);
  }
};
