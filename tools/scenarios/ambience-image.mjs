/**
 * Lot 2 (2026-12-20) — the ambience image of an object, with a REAL player client. On a temporary ACTIVE scene with a container, a trap
 * zone, a door and a trap token:
 *  1. the « Ambience image » section: in the container's window, and in the single trap window for the trap zone, the door and the
 *     trap token (lot 4: their core windows no longer carry it — one writer per image); filled in and saved, the flag holds the image
 *     and the caption; emptied, nothing is left to show;
 *  2. the Core's right-click menus: one entry at the GM with an image, none without, none at the player; the listeners accept a menu
 *     built with no token in hand (Core #470);
 *  3. the menu's entry opens the dialog (mode of the world setting ticked); « Show »: the image window opens at the player, titled with the
 *     caption, with nothing else of the object in it, and not at the GM;
 *  4. no caption: « Illustration »; a video shows as a video;
 *  5. in the chat: a public card, a click on it enlarges it at the player; whispered to the player: the player reads it;
 *     a card already in the chat when the page is loaded enlarges too (Foundry draws the chat before "ready");
 *  6. crafted: a player can neither show an image (API) nor open a window at somebody else's.
 * Without the bench's player client: not applicable. Restored: the active and viewed scenes, the setting, the test actor, the cards.
 *
 * Run with the Core's runner: `node tools/scenario.mjs "../Foundry dnd5e butin et commerce/tools/scenarios/ambience-image.mjs"`
 * (on the bench: `npm run banc:passe -- "<that path>"`).
 */
const IMAGE = "icons/svg/chest.svg";
const CAPTION = "A door of black oak <b>&";
/** Helpers of both pages: wait for something, the image windows open here. */
const TOOLS = `
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 100; i++ ) { const r = test(); if ( r ) return r; await new Promise(r => setTimeout(r, 100)); } return null; };
  const popouts = () => [...foundry.applications.instances.values()].filter(a => a instanceof foundry.applications.apps.ImagePopout);
  const closeAll = async () => { for ( const a of popouts() ) await a.close(); };
  const read = a => ({ title: a.element.querySelector(".window-title")?.innerText ?? null, src: (a.element.querySelector("figure img, figure video"))?.getAttribute("src") ?? null,
    tag: a.element.querySelector("figure img, figure video")?.tagName ?? null, caption: !!a.element.querySelector("figcaption"), uuid: a.options.uuid ?? null });
  const shown = async () => { await until(() => popouts().some(a => a.rendered && a.element?.querySelector("figure"))); const out = popouts().map(read); await closeAll(); return out; };`;

export default {
  name: "loot — lot 2: the GM shows an object's ambience image to a real player (menu, screen, chat)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code: TOOLS + code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const player = (code, args) => ctx.asPlayer(TOOLS + code, args);

    const setup = await gm(`
      const user = game.users.find(u => u.name === "claude player");
      const actor = game.actors.find(a => (a.type === "character") && user && a.testUserPermission(user, "OWNER"));
      if ( !user?.active || !actor ) return { missing: true };
      const previous = { scene: canvas.scene?.id ?? null, level: canvas.level?.id ?? null, active: game.scenes.active?.id ?? null,
        mode: game.settings.get("darsh-loot", "handoutMode") };
      const TEST = { "darsh-loot": { test: true } };
      const scene = await Scene.create({ name: "DAS Loot — ambience image (test)", width: 2000, height: 2000, padding: 0,
        grid: { size: 100, distance: 5 }, tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } },
        ownership: { default: 2 }, flags: TEST });
      const square = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      // Foundry does not always give documents created in one call back in the order asked: found back by name.
      const named = (list, ...names) => names.map(n => list.find(d => d.name === n));
      const [chest, zone] = named(await scene.createEmbeddedDocuments("Region", [
        { name: "DAS test chest", shapes: square(500, 300), behaviors: [{ type: "darsh-loot.container" }] },
        { name: "DAS test trap", shapes: square(700, 300), behaviors: [{ type: "darsh-loot.trap" }] }]),
        "DAS test chest", "DAS test trap");
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [300, 600, 400, 600], door: 1 }]);
      const npc = await Actor.implementation.create({ name: "DAS test trap actor", type: "npc", img: "icons/svg/trap.svg", flags: TEST });
      const byActor = (list, ...actors) => actors.map(a => list.find(t => t.actorId === a.id));
      const tokens = byActor(await scene.createEmbeddedDocuments("Token", [
        { name: actor.name, actorId: actor.id, actorLink: true, x: 300, y: 300 },
        { name: npc.name, actorId: npc.id, x: 900, y: 300 }]),
        actor, npc);
      await game.settings.set("darsh-loot", "handoutMode", "screen");
      await scene.activate();
      await scene.view();
      await until(() => (canvas.scene?.id === scene.id) && canvas.ready, 10000);
      await new Promise(r => setTimeout(r, 1000));
      return { previous, scene: scene.id, viewed: canvas.scene?.id === scene.id, user: user.id, npc: npc.id, since: Date.now() - 1,
        chest: chest.behaviors.contents[0].uuid, zone: zone.behaviors.contents[0].uuid, door: door.uuid, looter: tokens[0].uuid, trap: tokens[1].uuid };`);
    if ( setup?.missing ) { ctx.log("« claude player » not connected or without a character: not applicable"); return; }
    ctx.restore(() => gm(`
      await closeAll();
      for ( const a of [...foundry.applications.instances.values()] ) {
        if ( a.options?.classes?.includes("dlo-handout-dialog") || ["WallConfig", "TokenConfig"].includes(a.constructor.name) || a.options?.classes?.includes("dlo-trap-config") || a.options?.classes?.includes("dlo-trap-editor") ) await a.close();
      }
      const p = args.previous;
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.scene ) await game.scenes.get(p.scene)?.view(p.level ? { level: p.level } : {});
      await game.scenes.get(args.scene)?.delete();
      const left = game.actors.filter(a => a.getFlag("darsh-loot", "test") || (a.getFlag("darsh-loot", "containerOf") ?? "").includes(args.scene));
      if ( left.length ) await Actor.implementation.deleteDocuments(left.map(a => a.id));
      const cards = game.messages.filter(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "handout")).map(m => m.id);
      if ( cards.length ) await ChatMessage.implementation.deleteDocuments(cards);
      await game.settings.set("darsh-loot", "handoutMode", p.mode);
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    if ( !ctx.expect(setup?.viewed, `scene ready, active and viewed by the GM (${JSON.stringify(setup)})`) ) return;
    const ready = await player(`await until(() => (canvas.scene?.id === args.scene) && canvas.ready, 15000);
      return { gm: game.user.isGM, scene: canvas.scene?.id === args.scene, query: typeof CONFIG.queries["darsh-loot.handoutShow"] };`, setup);
    if ( !ctx.expect(ready && !ready.gm && ready.scene && (ready.query === "function"), `a player client viewing the test scene (${JSON.stringify(ready)})`) ) return;

    /** The GM's menu entries about the ambience image, for the four objects, with the looter in hand. */
    const MENUS = `
      const ui = game.modules.get("dnd5e-combat").api.ui;
      fromUuidSync(args.looter).object?.control({ releaseOthers: true });
      await new Promise(r => setTimeout(r, 300));
      const label = game.i18n.localize("DLO.Handout.Menu");
      const mine = async list => (await list ?? []).filter(e => e.label === label);
      const menus = { chest: await mine(ui.groundMenu({ x: 550, y: 350 })), zone: await mine(ui.groundMenu({ x: 750, y: 350 })),
        door: await mine(ui.doorMenu(fromUuidSync(args.door))), trap: await mine(ui.tokenMenu(fromUuidSync(args.trap).object)) };
      const counts = Object.fromEntries(Object.entries(menus).map(([k, v]) => [k, v.length]));`;

    // 1. The settings windows. The trap token is made a trap in its trap window (« Trap… » with the box just ticked).
    const bare = await gm(`${MENUS} return counts;`, setup);
    ctx.expect(Object.values(bare ?? { x: 1 }).every(n => n === 0), `no image yet: no entry on any object (${JSON.stringify(bare)})`);
    const FORM = `
      const fill = async (doc, src, caption, { tick=false }={}) => {
        if ( doc.documentName !== "RegionBehavior" || doc.type === "darsh-loot.trap" ) return fillTrapWindow(doc, src, caption, { enabled: tick });
        const app = doc.sheet;
        await app.render({ force: true });
        const field = n => app.element?.querySelector('[name="flags.darsh-loot.handout.' + n + '"]');
        await until(() => field("caption"));
        if ( !field("src") || !field("caption") ) { await app.close(); return { found: false }; }
        const box = field("src").closest("fieldset");
        const out = { found: true, legend: box.querySelector("legend").innerText.trim(), icon: !!box.querySelector("legend i"), hint: !!box.querySelector(".dlo-trap-hint"),
          labels: [...box.querySelectorAll("label")].map(l => l.innerText.trim()), folded: box.hidden };
        if ( tick ) { const t = app.element.querySelector('[name="flags.darsh-loot.trap.enabled"]'); t.checked = true; t.dispatchEvent(new Event("change")); out.unfolded = !box.hidden; }
        field("src").value = src;
        field("caption").value = caption;
        await app.submit();
        await new Promise(r => setTimeout(r, 500));
        if ( app.rendered ) await app.close();
        out.flag = fromUuidSync(doc.uuid).getFlag("darsh-loot", "handout") ?? null;
        return out;
      };`;
    // Lot 4: a trap zone's settings are the single trap window (apps/trap-editor.mjs), its image fields named by the draft.
    const TRAP_WINDOW = `
      const fillTrapWindow = async (doc, src, caption, { enabled=false }={}) => {
        const core = doc.documentName === "RegionBehavior" ? null : doc.sheet;
        let coreFields = null;
        if ( core ) {
          await core.render({ force: true });
          await until(() => core.element?.querySelector(".dlo-wall-trap, .dlo-token-trap"));
          coreFields = core.element?.querySelectorAll('[name^="flags.darsh-loot.handout"]').length ?? null;
          await core.close();
        }
        const { openTrapEditor } = await import("/modules/darsh-loot/scripts/runtime/trap-editor.mjs");
        const app = openTrapEditor(doc, { enabled });
        const field = n => app?.element?.querySelector('[data-draft="handout.' + n + '"]');
        await until(() => app?.rendered && field("caption"));
        if ( !field("src") || !field("caption") ) { await app?.close(); return { found: false }; }
        const box = field("src").closest("fieldset");
        const out = { found: true, legend: box.querySelector("legend").innerText.trim(), icon: !!box.querySelector("legend i"), hint: !!box.querySelector(".hint"),
          labels: [...box.querySelectorAll("label")].map(l => l.innerText.trim()), folded: box.hidden, coreFields };
        for ( const [n, v] of [["src", src], ["caption", caption]] ) { field(n).value = v; field(n).dispatchEvent(new Event("change", { bubbles: true })); await new Promise(r => setTimeout(r, 200)); }
        // No trap is chosen on these (TRP-111): « Save anyway ».
        const L = key => game.i18n.localize("DLO.TrapEditor.NoTrap." + key);
        const asked = until(() => [...foundry.applications.instances.values()].find(a => a.rendered && (a.title === L("Title"))), 3000)
          .then(d => [...(d?.element.querySelectorAll("button") ?? [])].find(b => b.textContent.trim() === L("Save"))?.click());
        await Promise.all([app.submit(), asked]);
        await until(() => !app.rendered, 4000);
        out.flag = fromUuidSync(doc.uuid).getFlag("darsh-loot", "handout") ?? null;
        return out;
      };`;
    const forms = await gm(`${FORM}${TRAP_WINDOW}
      const out = {};
      for ( const k of ["chest", "zone", "door", "trap"] ) out[k] = await fill(fromUuidSync(args[k]), args.image, args.caption, { tick: k === "trap" });
      return out;`, { ...setup, image: IMAGE, caption: CAPTION });
    for ( const [k, f] of Object.entries(forms ?? {}) ) {
      ctx.expect(f.found && f.icon && f.hint && !`${f.legend}${f.labels}`.includes("DLO."), `${k}: the section, its icon, hint and translated labels (${JSON.stringify(f)})`);
      ctx.expect(f.flag?.src === IMAGE && f.flag?.caption === CAPTION, `${k}: image and caption saved (${JSON.stringify(f.flag)})`);
    }
    ctx.expect(forms?.door?.coreFields === 0 && forms?.trap?.coreFields === 0,
      `the door's and the token's own windows no longer carry the image (${forms?.door?.coreFields}, ${forms?.trap?.coreFields})`);

    // 2. The menus.
    const atGM = await gm(`${MENUS}
      const hook = (name, context) => { const entries = []; Hooks.callAll("dnd5e-combat." + name, entries, { token: null, ...context }); return entries.filter(e => e.label === label).length; };
      const bare = { chest: hook("groundMenu", { point: { x: 550, y: 350 } }), door: hook("doorMenu", { wall: fromUuidSync(args.door) }), trap: hook("tokenMenu", { target: fromUuidSync(args.trap) }) };
      return { counts, bare };`, setup);
    ctx.expect(Object.values(atGM?.counts ?? { x: 0 }).every(n => n === 1), `at the GM: one entry on the chest, the trap zone, the door, the trap token (${JSON.stringify(atGM?.counts)})`);
    ctx.expect(Object.values(atGM?.bare ?? { x: 0 }).every(n => n === 1), `a menu built with no token in hand gets them too (${JSON.stringify(atGM?.bare)})`);
    const atPlayer = await player(`${MENUS} return { counts, all: (await ui.groundMenu({ x: 550, y: 350 })).length };`, setup);
    ctx.expect(atPlayer?.all > 0 && Object.values(atPlayer.counts).every(n => n === 0), `at the player: the menus open, without the entry (${JSON.stringify(atPlayer)})`);

    // 3. From the menu to the player's screen.
    const dialog = await gm(`${MENUS}
      menus.chest[0].run();
      const form = await until(() => document.querySelector(".dlo-handout-dialog form") ?? null);
      if ( !form ) return { found: false };
      const out = { found: true, mode: form.elements.mode.value, all: form.elements.all.checked, preview: form.querySelector(".dlo-handout-preview img")?.getAttribute("src"),
        people: [...form.querySelectorAll(".dlo-handout-people label")].map(l => l.innerText.trim()), raw: form.innerText.includes("DLO.") };
      form.querySelector('button[data-action="ok"]').click();
      await new Promise(r => setTimeout(r, 1500));
      out.here = popouts().length;
      return out;`, setup);
    ctx.expect(dialog?.found && dialog.mode === "screen" && dialog.all && dialog.preview === IMAGE && !dialog.raw && dialog.people.length >= 2,
      `the dialog: « on screen » ticked, everyone, the preview, the players (${JSON.stringify(dialog)})`);
    ctx.expect(dialog?.here === 0, "nothing opens at the GM, who did not ask for it");
    const seen = await player("return shown();");
    ctx.expect(seen?.length === 1 && seen[0].src === IMAGE && seen[0].title === CAPTION && !seen[0].caption && !seen[0].uuid,
      `at the player: one image window, titled with the caption, nothing of the object (${JSON.stringify(seen)})`);

    // 4. No caption, then a video.
    const VIDEO = await gm(`return (await fetch("modules/JB2A_DnD5e/Library/Generic/Butterflies/ButterfliesInward01_01_Regular_BluePurple_600x600.webm", { method: "HEAD" })).ok
      ? "modules/JB2A_DnD5e/Library/Generic/Butterflies/ButterfliesInward01_01_Regular_BluePurple_600x600.webm" : null;`).catch(() => null);
    const show = (key, options, flag) => gm(`
      const d = fromUuidSync(args.uuid);
      if ( args.flag ) await d.update({ "flags.darsh-loot.handout": args.flag });
      return game.modules.get("darsh-loot").api.showHandout(d, args.options);`, { uuid: setup[key], options, flag });
    ctx.expect(await show("door", { users: [setup.user] }, { caption: "" }) === 1, "shown to one player by name: one answer");
    const plain = await player(`const out = await shown(); return { out, untitled: game.i18n.localize("DLO.Handout.Untitled") };`);
    ctx.expect(plain?.out?.length === 1 && plain.out[0].title === plain.untitled, `no caption: « ${plain?.untitled} » (${JSON.stringify(plain?.out)})`);
    if ( VIDEO ) {
      await show("zone", {}, { src: VIDEO });
      const video = await player("return shown();");
      ctx.expect(video?.length === 1 && video[0].tag === "VIDEO", `a video shows as a video (${JSON.stringify(video)})`);
    } else ctx.log("no video of JB2A here: the video is not checked");

    // 5. In the chat.
    const CARD = `
      const cards = () => game.messages.filter(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "handout"));
      await until(() => cards().length >= args.wanted);
      const m = cards().at(-1);
      if ( !m ) return { found: false };
      const html = await m.renderHTML();
      document.body.append(html);
      const img = html.querySelector(".darsh-loot-handout img");
      const out = { found: true, count: cards().length, visible: m.visible, whisper: m.whisper.length, src: img?.getAttribute("src") ?? null, text: html.querySelector("figcaption")?.textContent ?? null,
        video: !!html.querySelector(".darsh-loot-handout video[src]") };
      img?.click();
      out.enlarged = img ? await shown() : [];
      html.remove();
      return out;`;
    await show("chest", { mode: "chat" });
    const card = await player(CARD, { ...setup, wanted: 1 });
    ctx.expect(card?.found && card.whisper === 0 && card.src === IMAGE && card.text === CAPTION, `a public card with the image and the caption, as typed (${JSON.stringify(card)})`);
    ctx.expect(card?.enlarged?.length === 1 && card.enlarged[0].src === IMAGE && card.enlarged[0].title === CAPTION, "a click on the card's image enlarges it at the player");
    await show("chest", { mode: "chat", users: [setup.user] });
    const whispered = await player(CARD, { ...setup, wanted: 2 });
    ctx.expect(whispered?.count === 2 && whispered.whisper === 1 && whispered.visible, `whispered to the player, who reads it (${JSON.stringify(whispered)})`);
    if ( VIDEO ) {
      await show("zone", { mode: "chat" });
      const film = await player(CARD, { ...setup, wanted: 3 });
      ctx.expect(film?.video, `a video in the chat card survives the server's cleaning (${JSON.stringify(film)})`);
    }

    // 6. Crafted by a player.
    const crafted = await player(`
      const api = game.modules.get("darsh-loot").api;
      const before = game.messages.size;
      const screen = await api.showHandout(fromUuidSync(args.chest), {});
      const chat = await api.showHandout(fromUuidSync(args.chest), { mode: "chat" });
      const raw = await game.users.activeGM.query("darsh-loot.handoutShow", { src: args.image, caption: "x" }, { timeout: 10000 }).catch(err => String(err.message));
      return { screen, chat, raw, cards: game.messages.size - before, here: popouts().length };`, { ...setup, image: IMAGE });
    const atGMs = await gm("return popouts().length;");
    ctx.expect(crafted?.screen === 0 && crafted.chat === 0 && crafted.cards === 0 && crafted.here === 0 && crafted.raw === false && atGMs === 0,
      `a player can show nothing, to anyone (${JSON.stringify(crafted)}, GM windows: ${atGMs})`);

    // 1 again: the image emptied.
    const emptied = await gm(`${FORM} ${MENUS}
      const form = await fill(fromUuidSync(args.chest), "", "");
      return { flag: form.flag, entries: (await mine(ui.groundMenu({ x: 550, y: 350 }))).length, shown: await game.modules.get("darsh-loot").api.showHandout(fromUuidSync(args.chest)) };`, setup);
    ctx.expect(emptied && !emptied.flag?.src && emptied.entries === 0 && emptied.shown === 0, `the image emptied: no entry, nothing to show (${JSON.stringify(emptied)})`);

    // 5 again: the GM's page reloaded, the card as the chat itself drew it.
    const booted = (await ctx.engine("status")).bootedAt;
    await ctx.engine("reload").catch(() => {});
    let back = null;
    for ( const end = Date.now() + 120000; (Date.now() < end) && !back; ) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== booted) ) back = now;
    }
    const old = await gm(`await closeAll();
      const m = game.messages.contents.find(m => (m.timestamp >= args.since) && m.getFlag("darsh-loot", "handout") && !m.whisper.length);
      const img = await until(() => document.querySelector('#chat [data-message-id="' + m?.id + '"] .darsh-loot-handout img'), 4000);
      img?.click();
      const opened = await until(() => popouts().some(a => a.rendered), 2000);
      return { drawn: !!img, enlarged: opened ? await shown() : [] };`, setup);
    ctx.expect(back && old?.drawn && old.enlarged.length === 1 && old.enlarged[0].src === IMAGE, `after a reload, a click on that older card enlarges it too (${JSON.stringify(old)})`);
  }
};
