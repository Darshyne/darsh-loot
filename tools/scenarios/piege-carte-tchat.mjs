/**
 * TRP-171: the chat card of a trap that goes off, on both pages — the GM's, and the real client of « claude player »:
 *  1. a trap token with a save: one message; the GM reads the whole card; nowhere in the player's page is there its description, its
 *     flavour, its activity's name or its own name, and the header does not open; the title is « Trap », the save's button is there;
 *  2. a trapped chest with an attack: the same, under the chest's name; the attack and the damage folded into the card keep their result and lose the name;
 *  3. spotted before it goes off: the player's card has the token's real name, a chest's trap its label; still nothing of the actor's or the
 *     item's; the card made before keeps « Trap » (TRP-177);
 *  4. the log drawn again (a reload's drawing) stays reduced; an ordinary card of the same actor, not a trap going off, is left alone.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

/** What a page shows of the messages made since `args.since`: the secrets found anywhere in it, and each card. */
const PAGE = `
  const wait2 = ms => new Promise(r => setTimeout(r, ms));
  const page = async (id, secrets) => {
    for ( let i = 0; i < 60 && !document.querySelector(\`[data-message-id="\${id}"]\`); i++ ) await wait2(100);
    await wait2(500);
    const all = [...document.querySelectorAll(\`[data-message-id="\${id}"]\`)], html = document.documentElement.innerHTML;
    const card = all[0];
    return { copies: all.length, leaks: secrets.filter(s => html.includes(s)), title: card?.querySelector(".card-header .title")?.textContent.trim() ?? null,
      sender: card?.querySelector(".message-sender")?.textContent.trim() ?? null, description: !!card?.querySelector(".card-description"),
      opens: !!card?.querySelector('[data-action="toggleDescription"], [data-action="showDocument"]'), text: card?.innerText.replace(/\\s+/g, " ") ?? "",
      buttons: [...(card?.querySelectorAll("button[data-action], button[data-forward-action]") ?? [])].map(b => b.dataset.action ?? b.dataset.forwardAction) };
  };
`;

const SECRETS = ["DASSECRETTEXT", "DASSECRETFLAVOR", "DASSECRETPOWER", "DASSECRETITEM", "DASSECRETACTOR"];

export default {
  name: "loot — TRP-171: a trap's chat card, whole for the GM, reduced for the players",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "trap card");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(PAGE + code, extra), player = (code, extra) => set.player(PAGE + code, extra);
    const show = v => JSON.stringify(v);
    const made = await gm(`
      const item = (id, activity) => ({ name: "DASSECRETITEM", type: "feat", system: { description: { value: "<p>DASSECRETTEXT DC 15</p>" },
        activities: { [id]: { _id: id, name: "DASSECRETPOWER", description: { chatFlavor: "DASSECRETFLAVOR" }, ...activity } } } });
      const actor = async (item) => Actor.implementation.create({ name: "DASSECRETACTOR", type: "npc", img: "icons/svg/trap.svg", flags: { [L]: { test: true } },
        system: { details: { type: { value: "custom", custom: "Trap" } } }, prototypeToken: { flags: { [L]: { trap: { enabled: true, rearm: "gm" } } } }, items: [item] });
      const damage = { parts: [{ custom: { enabled: true, formula: "1" }, types: ["piercing"] }] };
      const save = await actor(item("dasSave000000000", { type: "save", save: { ability: ["dex"], dc: { calculation: "", formula: "13" } }, damage: { ...damage, onSave: "half" } }));
      const attack = await actor(item("dasAttack0000000", { type: "attack", attack: { ability: "none", bonus: "50", flat: true, type: { value: "ranged", classification: "weapon" } }, damage }));
      const hero = scene.tokens.get(args.hero).actor;
      const hp = { value: hero.system.attributes.hp.value, temp: hero.system.attributes.hp.temp ?? null };
      const { token } = await drop("Actor", save.uuid, 450, 450);
      const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "Test chest", shapes: [{ type: "rectangle", x: 700, y: 400, width: 100, height: 100 }],
        behaviors: [{ type: "darsh-loot.container", name: "Test chest", system: { label: "Test chest" } }] }]);
      await wait(800);
      const chest = region.behaviors.contents[0];
      await chest.update({ "system.trap": { enabled: true, actor: attack.uuid, trigger: "open", rearm: "gm", armed: true, disarmed: false, hidden: { enabled: true, found: false, passive: 0 } } });
      return { trap: token?.id, chest: chest.uuid, attack: attack.uuid, hp };`);
    if ( !ctx.expect(made?.trap && made.chest, "a trap token and a trapped chest") ) return;
    Object.assign(s, made);
    ctx.restore(() => set.gm(`
      await scene?.tokens.get(args.hero)?.actor.update({ "system.attributes.hp": args.hp });
      const stores = game.actors.filter(a => (a.getFlag(L, "containerOf") ?? "").startsWith("Scene." + args.scene + "."));
      if ( stores.length ) await Actor.implementation.deleteDocuments(stores.map(a => a.id)); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** Set off by hand on the hero, targeted: its usage message. */
    const fire = which => gm(`
      const { gmFire } = await import(S + "runtime/traps.mjs");
      const before = new Set(game.messages.map(m => m.id));
      canvas.tokens.setTargets([args.hero], { mode: "replace" });
      const fired = await gmFire(args.which === "chest" ? fromUuidSync(args.chest) : trap()); await wait(4000);
      canvas.tokens.setTargets([], { mode: "replace" });
      const fresh = game.messages.filter(m => !before.has(m.id));
      return { fired, usage: fresh.filter(m => m.getFlag(L, "trapCard")).map(m => m.id), all: fresh.length };`, { which });
    const both = async id => [await gm(`return page(args.id, args.secrets);`, { id, secrets: SECRETS }), await player(`return page(args.id, args.secrets);`, { id, secrets: SECRETS })];

    // 1. A trap token, a save.
    const save = await fire("token");
    ctx.log(`save: ${show(save)}`);
    if ( !ctx.expect(save?.fired && save.usage.length === 1, `one card for both (${show(save)})`) ) return;
    const [mine, theirs] = await both(save.usage[0]);
    ctx.log(`GM: ${show(mine)}\nplayer: ${show(theirs)}`);
    const words = await player(`return { trap: text("PointTargets.Trap") };`);
    ctx.expect(mine.description && mine.opens && ["DASSECRETTEXT", "DASSECRETITEM", "DASSECRETACTOR"].every(x => mine.leaks.includes(x)), "the GM reads the whole card");
    ctx.expect(theirs.copies > 0 && !theirs.leaks.length && !theirs.description && !theirs.opens, `the player's page holds none of it (${show(theirs.leaks)})`);
    ctx.expect(theirs.title === words.trap && theirs.sender?.includes(words.trap), `its title is « ${words.trap} » (${theirs.title}, ${theirs.sender})`);
    ctx.expect(theirs.buttons.length > 0 && !/13/.test(theirs.text), `the save asked is there, without its DC (${show(theirs.buttons)})`);

    // The save rolled by the player: its result is a message of its own, made from the card.
    const result = await player(`
      const known = new Set(game.messages.keys()); let button = null;
      for ( let i = 0; i < 50 && !button; i++ ) { button = document.querySelector('.roll-configuration [data-action="normal"], dialog [data-action="normal"]'); await wait2(100); }
      button?.click(); let made = null;
      for ( let i = 0; i < 80 && !made; i++ ) { made = game.messages.find(m => !known.has(m.id) && m.rolls?.length && (m.rolls[0].dice?.[0]?.faces === 20)); await wait2(100); }
      return { asked: !!button, id: made?.id ?? null, page: made ? await page(made.id, args.secrets) : null };`, { secrets: SECRETS });
    ctx.log(`save rolled: ${show(result)}`);
    ctx.expect(result?.asked && result.id, "the player rolls the save asked");
    ctx.expect(result?.page && !result.page.leaks.length, `its result does not name the trap (${show(result?.page?.leaks)})`);

    // 2. A trapped chest, an attack.
    const attack = await fire("chest");
    ctx.log(`attack: ${show(attack)}`);
    if ( !ctx.expect(attack?.fired && attack.usage.length === 1, `the chest's trap: one card (${show(attack)})`) ) return;
    const [, chest] = await both(attack.usage[0]);
    ctx.log(`player, chest: ${show(chest)}`);
    ctx.expect(!chest.leaks.length && !chest.description && !chest.opens && chest.title === "Test chest", `the chest's name, nothing of its trap's (${show([chest.title, chest.leaks])})`);

    // 3. Spotted before.
    const reset = known => gm(`
      await trap().update({ name: "Pit of the old mill" });
      const c = fromUuidSync(args.chest); await c.update({ "system.trap.label": "Poisoned needle" });
      for ( const doc of [trap(), c] ) await trapHandle(doc).update({ armed: true, disarmed: false, triggeredAt: null, "hidden.found": args.known, "source.hidden.found": args.known });
      await wait(900); return true;`, { known });
    await reset(false);
    const unknown = await fire("token");
    await reset(true);
    const spotted = [await fire("token"), await fire("chest")];
    const names = [];
    for ( const f of [unknown, ...spotted] ) names.push(f?.usage[0] ? (await both(f.usage[0]))[1] : null);
    ctx.log(`spotted: ${show(names)}`);
    ctx.expect(names[0]?.title === words.trap && !names[0].text.includes("old mill"), `never revealed, though named: « ${words.trap} » (${names[0]?.title})`);
    ctx.expect(names[1]?.title === "Pit of the old mill" && names[1].sender?.includes("Pit of the old mill"), `spotted before: its real name (${names[1]?.title}, ${names[1]?.sender})`);
    ctx.expect(names[2]?.title === "Poisoned needle", `a chest's trap spotted before: the trap's name (${names[2]?.title})`);
    ctx.expect(names.every(n => n && !n.leaks.length && !n.description && !n.opens), `still nothing else of the trap (${show(names.map(n => n?.leaks))})`);
    const first = await player(`return page(args.id, args.secrets);`, { id: save.usage[0], secrets: SECRETS });
    ctx.expect(first?.title === words.trap, "the card made before it was spotted keeps « Trap »");

    // 4. Drawn again; an ordinary card.
    const again = await player(`
      const html = await game.messages.get(args.id).renderHTML(); const out = { leaks: args.secrets.filter(x => html.outerHTML.includes(x)) };
      return out;`, { id: save.usage[0], secrets: SECRETS });
    ctx.expect(again && !again.leaks.length, "drawn again: still reduced");
    const plain = await gm(`
      const actor = await fromUuid(args.attack); const r = await actor.items.contents[0].system.activities.contents[0].use({}, { configure: false }, {}); return r?.message?.id ?? null;`);
    const left = plain && await player(`return page(args.id, args.secrets);`, { id: plain, secrets: SECRETS });
    ctx.expect(left?.description, "a card the GM launches from the sheet is dnd5e's own: left alone");
    await gm(`const m = game.messages.get(args.id); await m?.delete(); return true;`, { id: plain });
  }
};
