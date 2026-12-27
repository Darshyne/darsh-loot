/**
 * TRP-143, TRP-157, TRP-165: a trap dropped on the scene whose attack has an area of its own. At the GM and on the real client of
 * « claude player »:
 *  1. dropped: its effect is the attack's own area, its trigger its own squares; no region the GM did not ask for; the menu says so and
 *     its small choice offers that area first;
 *  2. the player's character steps on the token's squares: everyone in the line is hit, them included, nobody beside it;
 *  3. « Orient the shot… » from the token's menu: given up, nothing changes; a point clicked, the direction is stored; the GM sees the
 *     arrow, the player does not, the trap spotted and hovered; set off again, the line goes that way (TRP-183 to TRP-187: the gesture's
 *     own banner, no « left click to launch » nor height aimed at; the arrow turns with the mouse; the area's name in the area, clear of the
 *     trap; the trap's icon at the arrow's tail while the hero stands on it);
 *  4. another effect chosen in the settings: no arrow and no « Orient the shot… » any more; the attack's area again, a zone drawn for it and
 *     then deleted from the scene does not take its place.
 * The hero's hit points are put back.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene, POINT } from "../lib/trap-token-scene.mjs";

const HERE = POINT + `
  const shot = await import(S + "runtime/trap-shot.mjs");
  const entry = key => entries().find(e => e.label.startsWith(text(key).split("{")[0]));
  const labels = () => entries().filter(e => e.group === "trap").map(e => e.label);
  /** Another answer under « Hits » in the settings, then « Save ». */
  const effect = async layout => {
    const app = (await import(S + "runtime/trap-editor.mjs")).openTrapEditor(trap());
    const button = await until(() => app.rendered && app.element.querySelector('.dlo-trap-answers button[data-part="effect"][data-layout="' + layout + '"]'));
    button.click(); await wait(500);
    app.element.querySelector('button[type="submit"]').click();
    await until(() => !app.rendered, 5000); await wait(500);
  };
`;

export default {
  name: "loot — TRP-143/157/165: a trap dropped strikes with its attack's own area, oriented from its menu",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap token, attack area");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(HERE + code, extra);
    const show = v => JSON.stringify(v);

    // 1. The drop: a statue three squares wide, a line of 60 ft.
    const made = await gm(`
      const statue = await Actor.implementation.create({ name: "DAS test statue", type: "npc", img: "icons/svg/statue.svg", flags: { [L]: { test: true } },
        system: { details: { type: { value: "custom", custom: "Trap" } } }, prototypeToken: { width: 3, height: 1, flags: { [L]: { trap: { enabled: true, rearm: "gm" } } } },
        items: [{ name: "Bolt", type: "feat", system: { activities: { dasBolt000000000: { _id: "dasBolt000000000", type: "damage", range: { units: "self", override: true },
          target: { template: { count: "1", type: "line", size: "60", width: "5", units: "ft" }, affects: {}, override: true, prompt: false },
          damage: { parts: [{ custom: { enabled: true, formula: "1" }, types: ["lightning"] }] } } } } }] });
      const plain = fromUuidSync(args.plain).id, at = args.level ? { level: args.level } : {};
      const people = await scene.createEmbeddedDocuments("Token", [["east", 900, 400], ["beside", 900, 700], ["south", 400, 900]]
        .map(([name, x, y]) => ({ name, actorId: plain, actorLink: false, x, y, ...at })));
      const before = count(), { vetoed, token } = await drop("Actor", statue.uuid, 450, 450);
      const hero = scene.tokens.get(args.hero).actor;
      return { vetoed, trap: token?.id, box: token && [token.x, token.y, token.width, token.height], trapNow: token?.getFlag(L, "trap"), regions: scene.regions.filter(r => !r.getFlag(L, "trapToken")).length,
        before, effect: token ? trapHandle(token).effectRegion?.id ?? null : null, windows: TrapEditor.open.size, hp: { value: hero.system.attributes.hp.value, temp: hero.system.attributes.hp.temp ?? null }, people: people.map(t => t.id) };`);
    ctx.log(`dropped: ${show(made)}`);
    if ( !ctx.expect(made?.vetoed && made.trap, "the statue dropped") ) return;
    s.trap = made.trap; s.hp = made.hp;
    ctx.restore(() => set.gm(`await scene?.tokens.get(args.hero)?.actor.update({ "system.attributes.hp": args.hp }); return true;`).catch(err => ctx.log(`hit points: ${err.message}`)));
    ctx.expect(show(made.box) === show([300, 400, 3, 1]), `on three squares (${show(made.box)})`);
    ctx.expect(made.trapNow.effectOn === "attack" && made.regions === 0 && made.effect === null && made.windows === 0, "its effect is the attack's own area: no region, no window");
    const menu = await gm(`
      const out = { labels: labels(), want: [text("TrapAttack.Aim.Orient"), text("TrapAttack.Aim.Release")], drawn: shot.shotDrawn() };
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
      const app = openTrapEditor(trap());
      const answers = await until(() => { const b = app.rendered && app.element.querySelectorAll('.dlo-trap-answers button[data-part="effect"]'); return b?.length && [...b]; });
      out.answers = answers?.map(b => b.dataset.layout + (b.classList.contains("active") ? "*" : "")).join(); await app.close(); await wait(400);
      return { ...out, on: settings().effectOn };`);
    ctx.log(`menu: ${show(menu)}`);
    ctx.expect(menu.labels.includes(menu.want[0]) && !menu.labels.includes(menu.want[1]), "the menu offers « Orient the shot… », nothing to release");
    ctx.expect(menu.answers === "opener,single,custom,attack*" && menu.on === "attack" && !menu.drawn.arrows, `the window's « Hits » says the attack's own area; no arrow yet (${menu.answers})`);

    /** The player walks their character onto the statue's east square; who was hit. */
    const step = async () => {
      await gm(`
        globalThis.dasFired = []; globalThis.dasHook = Hooks.on("darsh-loot.trapFired", d => globalThis.dasFired.push(d.targets.map(t => t.id)));
        await scene.tokens.get(args.hero).move({ x: 500, y: 700, action: "displace" }); await wait(800); return true;`);
      await player(`await canvas.tokens.get(args.hero).document.move({ x: 500, y: 400, action: "walk" }); return true;`);
      const seen = await gm(`
        await until(() => globalThis.dasFired.length, 15000); await wait(4000);
        Hooks.off("darsh-loot.trapFired", globalThis.dasHook);
        const name = id => (id === args.hero) ? "hero" : scene.tokens.get(id).name;
        const hurt = scene.tokens.filter(t => (t.name !== "DAS test walker") && t.actor?.system.attributes?.hp?.max === 50 && t.actor.system.attributes.hp.value < 50).map(t => t.name).sort();
        return { hit: globalThis.dasFired.map(list => list.map(name).sort()), hurt, regions: scene.regions.filter(r => !r.getFlag(L, "trapToken")).length };`);
      ctx.log(`step: ${show(seen)}`);
      return seen;
    };

    // 2. Set off by a step on its own squares.
    const first = await step();
    ctx.expect(show(first.hit) === show([["east", "hero"]]) && show(first.hurt) === show(["east"]) && first.regions === 0,
      `once, on everyone in the line, whoever set it off included; not on who stands beside; no region made (${show(first)})`);

    // 3. « Orient the shot… ».
    const orient = await gm(`
      const out = {};
      await entry("TrapMenu.Reset").run(); await wait(500);
      for ( const t of scene.tokens ) if ( t.actor?.system.attributes?.hp?.max === 50 ) await t.actor.update({ "system.attributes.hp.value": 50 });
      let run = entry("TrapAttack.Aim.Orient").run(); out.opened = await point(450, 1000, false); await run;
      out.givenUp = [settings().direction ?? null, shot.shotDrawn().arrows];
      run = entry("TrapAttack.Aim.Orient").run();
      await until(() => canvas.regions._placementContext); await wait(300);
      const hint = document.querySelector(".dlo-orient-bar")?.textContent ?? "", core = document.querySelector(".dnd5e-combat-banner");
      out.hint = hint === game.i18n.format("DLO.TrapAttack.Aim.Banner", { name: trap().name });
      out.core = { aim: game.modules.get("dnd5e-combat").api.ui.targeting() ?? null, banner: !!core && !core.hidden };
      out.labels = canvas.interface.children.filter(c => c.visible && (typeof c.text === "string")).map(c => c.text);
      await point(450, 1000, true, () => { out.live = shot.shotMarks().arrows[0]?.direction === 90; }); await run; await wait(500);
      out.over = !!document.querySelector(".dlo-orient-bar");
      await canvas.animatePan({ x: 450, y: 700, scale: 0.6, duration: 0 }); await wait(300);
      Hooks.callAll("hoverToken", trap().object, true); await wait(200);
      out.area = { drawn: shot.shotDrawn().area, name: shot.shotMarks().name }; Hooks.callAll("hoverToken", trap().object, false);
      out.stored = settings().direction; out.arrow = shot.shotDrawn().arrows; out.release = labels().includes(text("TrapAttack.Aim.Release"));
      out.hidden = trap().hidden; out.armed = settings().armed;
      await entry("TrapToken.Show").run(); await wait(1500); out.spotted = !trap().hidden; out.still = shot.shotDrawn().arrows;
      return out;`);
    ctx.log(`orient: ${show(orient)}`);
    ctx.expect(orient.opened && show(orient.givenUp) === show([null, false]), "« Orient the shot… » opens the aim; given up, nothing changes");
    ctx.expect(orient.hint && !orient.core.aim && !orient.core.banner && !orient.labels.length && !orient.over,
      `its own banner says what the click does, the Core's aim is not open, no height written; gone afterwards (${show([orient.hint, orient.core, orient.labels, orient.over])})`);
    ctx.expect(orient.live, "the arrow turns with the mouse");
    const at = orient.area.name;
    ctx.expect(orient.area.drawn && at && (at.y >= 500) && (at.x >= 400) && (at.x + at.width <= 500), `hovered, the area's name is written in the line, under the statue's squares (${show(at)})`);
    ctx.expect(orient.stored === 90 && orient.release && orient.armed, `a point clicked: the direction is stored, « Aim at whoever sets it off » offered (${orient.stored})`);
    ctx.expect(orient.arrow && orient.hidden && orient.spotted && orient.still, "the GM sees the arrow, the trap hidden then spotted");
    const theirs = await player(`
      const shot = await import(S + "runtime/trap-shot.mjs");
      const out = { gm: game.user.isGM, there: !!trap()?.object?.visible, before: shot.shotDrawn() };
      Hooks.callAll("hoverToken", trap().object, true); await wait(200); out.over = shot.shotDrawn(); Hooks.callAll("hoverToken", trap().object, false);
      out.entries = (game.modules.get("dnd5e-combat").api.ui.tokenMenu(trap().object) ?? []).map(e => e.label).filter(l => [text("TrapAttack.Aim.Orient"), text("TrapAttack.Aim.Release")].includes(l));
      return out;`);
    ctx.expect(!theirs.gm && theirs.there && [theirs.before, theirs.over].every(d => !d.arrows && !d.area) && !theirs.entries.length,
      `the player sees the spotted statue, neither arrow nor area, no entry (${show(theirs)})`);
    const second = await step();
    ctx.expect(show(second.hit) === show([["hero", "south"]]) && show(second.hurt) === show(["south"]), `set off again: the line goes the stored way (${show(second)})`);

    const covered = await gm(`
      const chip = () => !!shot.shotMarks().arrows[0]?.chip, hero = scene.tokens.get(args.hero), out = { on: [hero.x, hero.y], with: chip() };
      await hero.move({ x: 500, y: 700, action: "displace" }); await wait(1000); out.without = chip();
      return out;`);
    ctx.expect(covered.with && !covered.without, `the hero on the statue: the trap's icon at the arrow's tail; gone with them (${show(covered)})`);

    // 4. Another effect, and back.
    const others = await gm(`
      const out = {}, orient = () => labels().includes(text("TrapAttack.Aim.Orient"));
      await effect("opener"); out.opener = [settings().effectOn, orient(), shot.shotDrawn().arrows];
      await effect("attack"); out.back = [settings().effectOn, orient(), shot.shotDrawn().arrows];
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS test zone", shapes: [{ type: "rectangle", x: 100, y: 100, width: 100, height: 100 }], levels: args.level ? [args.level] : [] }]);
      await trapHandle(trap()).update({ effectRegion: zone.uuid }); await wait(500);
      out.zone = [trapHandle(trap()).effectRegion?.id === zone.id, orient(), shot.shotDrawn().arrows];
      await zone.delete({ dloTrapAsk: false }); await wait(800);
      out.deleted = [trapHandle(trap()).effectRegion?.id ?? null, orient()];
      return out;`);
    ctx.log(`others: ${show(others)}`);
    ctx.expect(show(others.opener) === show(["opener", false, false]), "« whoever sets it off »: nothing to orient, no arrow");
    ctx.expect(show(others.back) === show(["attack", true, true]), "the attack's area again: its direction is still there");
    ctx.expect(show(others.zone) === show([true, false, false]) && show(others.deleted) === show([null, true]), `a zone wins over it, until it is deleted from the scene (${show(others)})`);
  }
};
