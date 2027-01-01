/**
 * TRP-153: a destructible trap, on the real client of « claude player » (needs a Core that reads `flags.dnd5e-combat.attackable`):
 *  1. three traps side by side: ticked and spotted, not ticked and spotted, ticked and hidden. Only the first can be hovered, targeted, offered
 *     by the click attack and counted by an area being aimed; nothing of the hidden one reaches the player;
 *  2. an area hurts the first one alone;
 *  3. the player's left click attacks it: HP lost; at 0 it is « destroyed », neither dead nor a target any more, and no longer goes off;
 *  4. « Rearm » gives its HP back, and it can be attacked again; the GM breaks the hidden one by hand; no healing.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const HAND = `
  const hero = () => scene.tokens.get(args.hero);
  await canvas.animatePan({ x: 1000, y: 900, scale: 0.6, duration: 0 }); await wait(200);
  const fire = (type, x, y, button, buttons) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const cursorAt = async (x, y) => { fire("pointermove", x - 5, y, -1, 0); await wait(120); fire("pointermove", x, y, -1, 0); await wait(300); return document.body.dataset.darshLootCursor ?? null; };
  const click = async (x, y) => { await cursorAt(x, y); fire("pointerdown", x, y, 0, 1); await wait(60); fire("pointerup", x, y, 0, 0); await wait(500); };
  const menuText = () => [...document.querySelectorAll(".dnd5e-combat-menu button")].map(b => b.textContent.trim());
`;

export default {
  name: "loot — TRP-153: a destructible trap, attacked by a player",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "destructible trap");
    if ( !set ) return;
    if ( !(await set.gm("return !!(await import('/modules/dnd5e-combat/scripts/adapter/movement/bodies.mjs')).isAttackableObject;")) ) {
      return ctx.log("⚠ this Core does not read « flags.dnd5e-combat.attackable »: no trap can be attacked, nothing is verified here");
    }
    const { s, gm } = set, player = (code, extra) => set.player(HAND + code, extra);
    Object.assign(s, await gm(`if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await fromUuidSync(args.darts).update({ "system.attributes.ac.override": 12, "system.attributes.hp.max": 20, "system.attributes.hp.value": 20 });
      await scene.tokens.get(args.hero).update({ disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY });   // a token made bare is hostile, as the trap; the hidden one (DC 40) is not noticed on the way
      const actor = scene.tokens.get(args.hero).actor, flags = { [L]: { test: true } };
      const part = n => ({ custom: { enabled: true, formula: String(n) }, types: ["force"] });
      const made = await actor.createEmbeddedDocuments("Item", [
        { name: "DAS test bow", type: "weapon", flags, system: { type: { value: "simpleR" }, equipped: true, proficient: 1, range: { value: 80, long: 320, units: "ft" },
          damage: { base: part(8) }, activities: { dasBow0000000000: { _id: "dasBow0000000000", type: "attack", attack: { bonus: "40", flat: true, ability: "none", type: { value: "ranged", classification: "weapon" } } } } } },
        { name: "DAS test blast", type: "feat", flags, system: { activities: { dasBlast00000000: { _id: "dasBlast00000000", type: "save", save: { ability: ["dex"], dc: { calculation: "", formula: "40" } },
          range: { value: 120, units: "ft" }, target: { template: { type: "sphere", size: 20, units: "ft" }, affects: { type: "creature" } }, damage: { onSave: "half", parts: [part(4)] } } } } }]);
      const [bow, blast] = ["DAS test bow", "DAS test blast"].map(n => made.find(i => i.name === n));   // never by place: the order may change
      const traps = {};
      for ( const [key, y, extra] of [["trap", 650, { destructible: true, "hidden.found": true, "source.hidden.found": true }], ["plain", 850, { "hidden.found": true, "source.hidden.found": true }], ["dark", 1050, { destructible: true, "hidden.dc": 40, "source.hidden.dc": 40 }]] ) {
        const { token } = await drop("Actor", args.darts, 850, y);
        if ( token ) { await trapHandle(token).update(extra); traps[key] = token.id; }
      }
      await wait(1000);
      return { ...traps, bow: bow.id, blast: blast.id };`));
    ctx.restore(() => gm(`const actor = game.scenes.get(args.scene)?.tokens.get(args.hero)?.actor;
      if ( actor ) await actor.deleteEmbeddedDocuments("Item", [args.bow, args.blast].filter(id => actor.items.has(id))); return true;`));
    if ( !ctx.expect(s.trap && s.plain && s.dark, "three traps dropped") ) return;
    const was = await player(`const C = "dnd5e-combat", keys = ["clickToAttack", "stackUnfold"], was = keys.map(k => [C, k, game.settings.get(C, k)]);
      await game.settings.set(C, "clickToAttack", "always"); return was;`);
    try { await this.steps(ctx, { s, gm, player }); }
    finally { if ( was ) await player(`for ( const [ns, k, v] of args.was ) await game.settings.set(ns, k, v); return true;`, { was }); }
  },

  async steps(ctx, { s, gm, player }) {
    const STATE = `const of = id => { const t = scene.tokens.get(id), h = trapHandle(t); return { hp: t.actor.system.attributes.hp.value, destroyed: !!h.trap.destroyed, armed: h.trap.armed !== false,
      disposition: t.disposition, mark: !!t.flags["dnd5e-combat"]?.attackable, dead: ["dead", "unconscious"].some(i => t.actor.statuses.has(i)) }; };
      return { trap: of(args.trap), plain: of(args.plain), dark: of(args.dark) };`;
    // 1. Who can be aimed at.
    const LOOK = `
      const { wouldTake } = await import("/modules/dnd5e-combat/scripts/adapter/areas/area-preview.mjs");
      const blast = hero().actor.items.get(args.blast).system.activities.contents[0], out = {};
      const taken = wouldTake(blast, { shapes: [{ type: "circle", x: 850, y: 850, radius: 400 }], ...(args.level ? { levels: [args.level] } : {}) }, scene).map(t => t.id);
      const list = await import("/modules/dnd5e-combat/scripts/ui/click-attack.mjs");
      for ( const [key, y] of [["trap", 650], ["plain", 850], ["dark", 1050]] ) {
        const t = canvas.tokens.get(args[key]);
        await cursorAt(850, y);
        const struck = list.clickAttackAt({ x: 850, y })?.id ?? null, hover = !!t?.hover;
        let targeted = false;
        if ( t?.interactive && t.visible ) { t.setTarget(true, { releaseOthers: true }); targeted = t.isTargeted; t.setTarget(false, { releaseOthers: false }); }
        out[key] = { visible: !!t?.visible, hover, struck: struck === args[key], targeted, area: taken.includes(args[key]) };
      }
      return out;`;
    const look = await player(LOOK);
    ctx.log(`player: ${JSON.stringify(look)}`);
    ctx.log(`GM: ${JSON.stringify(await gm(STATE))}`);
    const all = v => v && ["hover", "struck", "targeted", "area"].every(k => v[k]), none = v => v && ["hover", "struck", "targeted", "area"].every(k => !v[k]);
    ctx.expect(look?.trap.visible && all(look.trap), "ticked and spotted: hovered, targeted, struck by the click, counted by an area");
    ctx.expect(look?.plain.visible && none(look.plain), "not ticked: seen, and nothing aims at it");
    ctx.expect(look && !look.dark.visible && none(look.dark), "ticked but hidden: nothing on the player's client");

    // 2. The area.
    const used = await ctx.use({ tokenId: s.hero, itemId: s.blast, activityType: "save", area: { shape: "circle", x: 850, y: 850, radius: 400 } });
    const r = used.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
    ctx.log(`area: ${r?.step}, ${(r?.targets ?? []).map(t => `${t.name} ${t.damage?.applied}`).join(", ")}`);
    await pause(1500);
    const hit = await gm(STATE);
    ctx.log(`after the area: ${JSON.stringify(hit)}`);
    ctx.expect(hit?.trap.hp < 20 && hit.trap.hp >= 16, `the area hurts the ticked and spotted trap (${hit?.trap.hp}/20)`);
    ctx.expect(hit?.plain.hp === 20 && hit.dark.hp === 20, "neither the one not ticked nor the hidden one");

    // 3. The player's click, until it breaks (a natural 1 misses).
    const seen = [];
    let state = hit;
    for ( let i = 0; (i < 8) && !state?.trap.destroyed; i++ ) {
      const since = await ctx.lastMessageId(), hp = state.trap.hp;
      const done = await player(`
        const actor = hero().actor;
        const { basicAttack } = await import("/modules/dnd5e-combat/scripts/runtime/engine/actions.mjs");
        await click(850, 650);
        const out = { basic: basicAttack(actor)?.activity?.item?.name ?? null, menu: menuText(), windows: [] };
        for ( let i = 0; i < 60; i++ ) {
          await wait(200);
          for ( const app of [...foundry.applications.instances.values()] ) {
            const b = app.rendered && app.element?.querySelector?.('dialog button[data-action="go"], .dialog-form button[data-action="go"], button[data-action="normal"]');
            if ( b ) { out.windows.push(app.title); b.click(); await wait(400); }
          }
        }
        return out;`);
      const at = await gm("const t = scene.tokens.get(args.hero); return [t.x, t.y, trapHandle(scene.tokens.get(args.plain)).trap.triggeredAt ?? null];");
      state = await gm(STATE);
      seen.push(state.trap.hp);
      ctx.log(`click ${i + 1}: ${hp} → ${state.trap.hp} ${JSON.stringify(done)}, hero ${JSON.stringify(at)}, ${(await ctx.messagesSince(since)).map(m => (m.type === "base") ? `base « ${m.text ?? ""} »` : m.type).join(" | ")}`);
      if ( i === 0 ) ctx.expect((await ctx.messagesSince(since)).some(m => m.type === "attack"), "the first click is an attack");
    }
    ctx.expect(state?.trap.destroyed && state.trap.hp === 0, `at 0 HP: destroyed (${seen.join(" → ")})`);
    ctx.expect(state && !state.trap.dead && !state.trap.mark && state.trap.disposition === -2, `neither dead nor a target any more (${JSON.stringify(state?.trap)})`);
    const gone = await player(LOOK);
    ctx.expect(gone?.trap.visible && none(gone.trap), `the player: still seen, no longer aimed at (${JSON.stringify(gone?.trap)})`);
    const walked = await gm(`const walker = scene.tokens.get(args.walker), before = walker.actor.system.attributes.hp.value, since = game.messages.size;
      await walker.update({ x: 800, y: 600 }, { teleport: true }); await wait(2500);
      const out = { lost: before - walker.actor.system.attributes.hp.value, cards: game.messages.size - since, last: trapHandle(scene.tokens.get(args.trap)).trap.triggeredAt ?? null };
      await walker.update({ x: 100, y: 1300 }, { teleport: true }); await wait(500); return out;`);
    ctx.expect(walked && !walked.lost && !walked.cards && walked.last === null, `a creature walks on it: nothing goes off (${JSON.stringify(walked)})`);

    // 4. Rearmed; the hidden one broken by the GM's hand; no healing.
    const back = await gm(`const { resetTrap } = await import(S + "runtime/traps.mjs");
      await resetTrap(trapHandle(scene.tokens.get(args.trap))); await wait(800);
      const again = scene.tokens.get(args.trap), full = { hp: again.actor.system.attributes.hp.value, destroyed: !!trapHandle(again).trap.destroyed, found: trapHandle(again).trap.hidden?.found };
      await trapHandle(again).update({ "hidden.found": true, "source.hidden.found": true }); await wait(800);
      await again.actor.applyDamage(5); await wait(300); const five = again.actor.system.attributes.hp.value;
      await again.actor.applyDamage(-5); await wait(300);
      return { full, five, healed: again.actor.system.attributes.hp.value, mark: !!again.flags["dnd5e-combat"]?.attackable };`);
    ctx.log(`rearmed: ${JSON.stringify(back)}`);
    ctx.expect(back?.full.hp === 20 && !back.full.destroyed, "« Rearm »: its HP are back");
    ctx.expect(back?.mark && back.five === 15 && back.healed === 15, "spotted again: attackable again; healing refused");
    const dark = await gm(`await scene.tokens.get(args.dark).actor.applyDamage(50); await wait(1200); ${STATE}`);
    ctx.expect(dark?.dark.destroyed && !dark.dark.dead, "the hidden one, hurt by the GM's hand: destroyed");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
