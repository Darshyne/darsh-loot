/**
 * TRP-172: « Set off » by hand on a trap that hits « whoever sets it off », no combat, no window at any time:
 *  1. the notice and the crosshair ask for the creature; a click beside changes nothing; right click, then Escape: given up, still armed;
 *  2. one click on a creature: struck, the choice is over;
 *  3. the GM's targets: struck with no question;
 *  4. a drawn zone: whoever is there at once; nobody there: spent, one chat line, no card;
 *  5. an attack: Alt + click rolls it with Advantage, Ctrl + click with Disadvantage, and the menu's entry says so;
 *  6. the player: no notice, no crosshair, nothing to click while the GM chooses.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const PICK = `
  const pick = await import(S + "runtime/pick.mjs");
  const zones = await import(S + "runtime/trap-zones.mjs");
  const h = () => trapHandle(trap());
  const hp = () => scene.tokens.get(args.walker).actor.system.attributes.hp.value;
  // Opened by what is played here: another module's dialog may already stand in this world.
  const dialogs = () => [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2));
  const windows = () => dialogs().filter(a => !(globalThis.dasDialogs ??= []).includes(a.id)).length;
  const notice = () => document.querySelector("#notifications")?.innerText ?? "";
  const send = (type, x, y, button=0) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const fire = (keys={}) => entries().find(e => e.label === text("TrapMenu.Fire")).run(new PointerEvent("click", keys));
  const asked = () => until(() => pick.pickOpen(), 4000);
  const rearm = async () => { await h().update({ armed: true, disarmed: false, triggeredAt: null }); await wait(400); };
`;

export default {
  name: "loot — TRP-172: set off by hand, the GM clicks the creature hit",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap by hand");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(PICK + code, extra);
    const show = v => JSON.stringify(v);
    s.trap = await set.gm(`const { token } = await drop("Actor", args.darts, 450, 450);
      await scene.tokens.get(args.walker).update({ x: 700, y: 400 }, { teleport: true }); await canvas.animatePan({ x: 700, y: 500, scale: 0.8, duration: 0 }); await wait(500); return token?.id ?? null;`);
    if ( !ctx.expect(s.trap, "a trap dropped") ) return;

    // 1. Asked, missed, given up; the player meanwhile.
    const start = await gm(`
      globalThis.dasDialogs = dialogs().map(a => a.id); globalThis.dasFire = fire(); await asked();
      const out = { already: dialogs().map(a => a.title), open: pick.pickOpen(), notice: notice().includes(text("Pick.PromptVictim")), cross: getComputedStyle(canvas.app.view).cursor, windows: windows() };
      send("pointerdown", 1500, 200); await wait(400); out.still = pick.pickOpen(); return out;`);
    const theirs = await player(`return { notice: document.querySelector("#notifications")?.innerText.includes(text("Pick.PromptVictim")) ?? false,
      cross: document.querySelector("#board").classList.contains("dlo-picking"), dialogs: document.querySelectorAll("dialog[open], .dialog.application").length };`);
    const given = await gm(`
      send("pointerdown", 1500, 200, 2); await globalThis.dasFire; const out = { armed: settings().armed !== false, open: pick.pickOpen(), notice: notice().includes(text("Pick.PromptVictim")) };
      const run = fire(); await asked(); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await run;
      out.after = settings().armed !== false; out.hidden = trap().hidden; out.hp = hp(); return out;`);
    ctx.log(`asked: ${show([start, theirs, given])}`);
    ctx.expect(start?.open && start.notice && start.cross === "crosshair" && !start.windows, `the notice and the crosshair, no window (${show(start)})`);
    ctx.expect(start?.still, "a click beside: the choice goes on");
    ctx.expect(theirs && !theirs.notice && !theirs.cross && !theirs.dialogs, `the player sees nothing of it (${show(theirs)})`);
    ctx.expect(given?.armed && given.after && given.hidden && given.hp === 50 && !given.open && !given.notice, `given up twice: armed, hidden, nobody hurt (${show(given)})`);

    // 2 and 3. Clicked; targeted.
    const hit = await gm(`
      const run = fire(); await asked(); send("pointerdown", 750, 450); await run; const out = {}; await until(() => hp() < 50); out.hp = hp(); out.armed = settings().armed; out.open = pick.pickOpen();
      await rearm(); const was = hp(); canvas.tokens.setTargets([args.walker], { mode: "replace" });
      await fire(); await until(() => hp() < was); out.lost = was - hp(); out.windows = windows(); canvas.tokens.setTargets([], { mode: "replace" }); return out;`);
    ctx.log(`hit: ${show(hit)}`);
    ctx.expect(hit && hit.hp < 50 && !hit.armed && !hit.open, `one click: struck (${show(hit)})`);
    ctx.expect(hit?.lost > 0 && !hit.windows, "the GM's targets: struck with no question");

    // 4. A zone.
    const zone = await gm(`
      await rearm();
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "zone", shapes: [{ type: "rectangle", x: 700, y: 400, width: 200, height: 100 }] }]);
      await h().update({ effectRegion: region.uuid }); await wait(500);
      const was = hp(), out = {}; await fire(); await until(() => hp() < was); out.lost = was - hp();
      await rearm(); await scene.tokens.get(args.walker).update({ x: 100, y: 1300 }, { teleport: true }); await wait(500);
      const before = new Set(game.messages.map(m => m.id)); await fire(); await wait(1500);
      const fresh = game.messages.filter(m => !before.has(m.id)); out.lines = fresh.length; out.said = !!fresh[0]?.getFlag(L, "trapNobody"); out.armed = settings().armed; out.windows = windows();
      await h().update({ effectRegion: null }); await region.delete(); return out;`);
    ctx.log(`zone: ${show(zone)}`);
    ctx.expect(zone?.lost > 0, "a zone: whoever is there, at once");
    ctx.expect(zone?.lines === 1 && zone.said && !zone.armed && !zone.windows, `nobody there: spent, one line in the chat (${show(zone)})`);

    // 5. Advantage and Disadvantage.
    const keys = await gm(`
      const actor = trap().actor, item = actor.items.contents[0];
      await item.update({ "system.activities.dasShot000000000": { _id: "dasShot000000000", type: "attack", attack: { ability: "none", bonus: "5", flat: true, type: { value: "ranged", classification: "weapon" } },
        damage: { parts: [{ custom: { enabled: true, formula: "1" }, types: ["piercing"] }] } } });
      await h().update({ activity: "dasShot000000000" });
      await scene.tokens.get(args.walker).update({ x: 700, y: 400 }, { teleport: true }); await wait(500);
      const modes = [];
      for ( const k of [{ altKey: true }, { ctrlKey: true }, {}] ) {
        await rearm(); canvas.tokens.setTargets([args.walker], { mode: "replace" });
        const before = new Set(game.messages.map(m => m.id)); await fire(k);
        const roll = await until(() => game.messages.filter(m => !before.has(m.id)).flatMap(m => m.rolls).find(r => r.dice?.[0]?.faces === 20), 8000);
        modes.push(roll?.dice[0].modifiers.join("") ?? null); await wait(1500);
      }
      canvas.tokens.setTargets([], { mode: "replace" });
      const { gmTrapEntries } = await import(S + "runtime/traps.mjs");
      return { modes, tip: gmTrapEntries(h()).find(e => e.label === text("TrapMenu.Fire"))?.title === text("TrapMenu.FireTip") };`);
    ctx.log(`keys: ${show(keys)}`);
    ctx.expect(keys?.modes[0]?.startsWith("adv") && keys.modes[1]?.startsWith("dis") && !keys.modes[2], `Alt: Advantage, Ctrl: Disadvantage, neither: a plain roll (${show(keys?.modes)})`);
    ctx.expect(keys?.tip, "the entry's tooltip says it");
  }
};
