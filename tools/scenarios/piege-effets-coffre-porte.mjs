/**
 * TRP-212: the effects of a trap carried by a chest or a door, with no trap token, in the GM's client: what the window says of them
 * (apps/trap-creator-effects.mjs). Dropped on each with its four files chosen, then gone off: those of the zone are
 * played, the image on the creature struck, once; nothing on the trap, nothing that goes on.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const fx = await import(S + "runtime/trap-effects.mjs"), lp = await import(S + "runtime/trap-loops.mjs"), { fireTrap } = await import(S + "runtime/traps.mjs");
  const question = () => until(() => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && a.element.classList.contains("dlo-loot")), 4000);
  const trapIt = async (doc, x, y) => {
    Hooks.call("dropCanvasData", canvas, { type: "Actor", uuid: args.darts, x, y }, { shiftKey: false }); (await question())?.element.querySelector('button[data-action="trap"]')?.click();
    const app = await until(() => { const a = TrapEditor.open.get(doc.uuid); return a?.rendered ? a : null; }, 6000); await wait(600); await app?.submit(); await until(() => !app?.rendered); await wait(900); return !!app; };
  const fire = async doc => { const h = trapHandle(doc), before = fx.trapSoundsHeard().length; let told = 0; const hook = Hooks.on("darsh-loot.trapFired", () => { told++; }); fireTrap(h, scene.tokens.get(args.walker)); await until(() => told, 7000); const shown = await until(() => fx.trapEffectsShown().length && fx.trapEffectsShown(), 1500); Hooks.off("darsh-loot.trapFired", hook);
    return { told, shown: (shown || []).map(s => s.src), heard: fx.trapSoundsHeard().slice(before), loops: lp.trapLoopsRunning().length }; };`;

export default {
  name: "loot — TRP-212: the effects of a trapped chest and of a trapped door",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "effects of a chest");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);
    const made = await gm(`const levels = args.level ? [args.level] : [], fxOf = src => ({ mode: "pick", src, loop: true });
      await fromUuidSync(args.darts).update({ "prototypeToken.flags.darsh-loot.trap": { animation: fxOf("icons/environment/traps/spiked-wall.webp"), sound: fxOf("sounds/drums.wav"), onTrap: { animation: fxOf("toolclips/tools/token-select.webm"), sound: fxOf("sounds/lock.wav") } } });
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "chest", levels, shapes: [{ type: "rectangle", x: 1100, y: 800, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "chest", system: { label: "Old chest" } }] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [1500, 1000, 1600, 1000], door: 1, levels }]); await wait(1000);
      return { chest: region.behaviors.contents[0].uuid, door: door.uuid };`);
    for ( const [what, x, y] of [["chest", 1150, 850], ["door", 1550, 1020]] ) {
      const trapped = await gm("return trapIt(fromUuidSync(args.doc), args.x, args.y);", { doc: made?.[what], x, y });
      const fired = await gm("return fire(fromUuidSync(args.doc));", { doc: made?.[what] });
      ctx.log(`${what}: ${JSON.stringify({ trapped, fired })}`);
      ctx.expect(trapped && fired?.told && fired.shown.length === 1 && fired.shown[0].endsWith("spiked-wall.webp") && fired.heard.join() === "sounds/drums.wav" && !fired.loops, `a ${what}: it goes off, the zone's image and sound are played once; nothing on the trap, nothing that goes on`);
      await gm("await until(() => !fx.trapEffectsShown().length, 5000); return true;");
    }
  }
};
