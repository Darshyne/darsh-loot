/**
 * The GM's messages about a deleted trap, after a real reload of the page (review of 0.28.0). Foundry draws the chat before "ready".
 * 1. A converted trap is deleted, then restored from the chat: no message says it is gone. Another is deleted; two other conversions are left cut short. The page is reloaded.
 * 2. As the chat drew them by itself: the kept copy is named, with its two buttons; the deletion is named, said to be past restoring.
 * 3. The two repairs hold in one notice.
 * 4. « Back to the trap token », clicked in the chat, puts the token back.
 * 5. The player's client received no name.
 *
 * Run on the bench: `npm run banc:passe -- --module darsh-loot "<worktree>" "<this path>"`.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { const end = Date.now() + ms; while ( Date.now() < end ) { const r = await test(); if ( r ) return r; await wait(100); } return null; };
  const { trapBackups, markTrapBackup } = await import("/modules/darsh-loot/scripts/adapter/trap-backup.mjs");
  const { convertToken } = await import("/modules/darsh-loot/scripts/runtime/trap-convert.mjs");
  const { planTrapDeletion, deleteTrapPlan } = await import("/modules/darsh-loot/scripts/runtime/trap-delete.mjs");
  const { trapHandle } = await import("/modules/darsh-loot/scripts/adapter/trapped.mjs");
  const scene = game.scenes.get(args.scene);
  /** The messages of this run: this scene's kept copy, and the deletion's. */
  const mine = key => game.messages.contents.filter(m => m.getFlag("darsh-loot", key) && (m.timestamp >= args.since));
  /** A message as the chat itself drew it. */
  const drawn = id => document.querySelector('#chat [data-message-id="' + id + '"] .message-content');`;

export default {
  name: "loot — a deleted trap's messages after a reload: names and buttons for the GM, nothing for the others",
  players: true,

  async run(ctx) {
    const gm = async (code, args={ scene: null, since: 0 }) => (await ctx.call("run-script", { code: TOOLS + code, args, waitMs: 30000 }))?.result;
    const tell = r => JSON.stringify(r);
    const s = await gm(`
      const TEST = { "darsh-loot": { test: true } };
      const made = await Scene.create({ name: "DAS Loot — trap messages (test)", width: 1600, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: TEST });
      const npc = await Actor.create({ name: "DAS test darts", type: "npc", flags: TEST });
      const names = ["SECRET deleted", "SECRET cut one", "SECRET cut two", "SECRET restored"];
      const tokens = await made.createEmbeddedDocuments("Token", names.map((name, i) => ({ name, actorId: npc.id, actorLink: false, x: 300 + (300 * i), y: 400,
        level: made.levels.contents[0].id, flags: { "darsh-loot": { trap: { enabled: true, rearm: "never" } } } })));
      return { scene: made.id, npc: npc.id, since: Date.now() - 1000, tokens: Object.fromEntries(tokens.map(t => [t.name, t.id])) };`);
    if ( !ctx.expect(Object.keys(s?.tokens ?? {}).length === 4, `four trap tokens (${tell(s)})`) ) return;
    ctx.restore(() => gm(`for ( const m of [...mine("keptCopy"), ...mine("deletion")] ) await m.delete();
      document.querySelectorAll("#notifications .notification.permanent").forEach(n => n.click());
      await scene?.delete(); await game.actors.get(args.npc)?.delete(); return true;`, s));

    // 1. Deleted; cut short; reloaded.
    const before = await gm(`
      await wait(500);
      const token = name => scene.tokens.get(args.tokens[name]);
      const again = await convertToken(token("SECRET restored")); await wait(500);
      await deleteTrapPlan(scene, planTrapDeletion(scene, { whole: [trapHandle(again).uuid] })); await wait(500);
      const first = [...mine("keptCopy"), ...mine("deletion")].map(m => m.id);
      const button = first.map(id => drawn(id)?.querySelector("button.dlo-trap-restore")).find(Boolean);
      button?.click();
      const alive = () => scene.regions.some(r => r.behaviors.has(again.id));
      const restored = { sent: first.length, clicked: !!button, alive: !!(await until(alive)) }; await wait(1500);
      const b = await convertToken(token("SECRET deleted")); await wait(500);
      await deleteTrapPlan(scene, planTrapDeletion(scene, { whole: [trapHandle(b).uuid] })); await wait(500);
      for ( const name of ["SECRET cut one", "SECRET cut two"] ) {
        const cut = await convertToken(token(name));
        await cut.update({ disabled: true }); await markTrapBackup(scene, cut.id, game.user.id);
      }
      const [copy] = mine("keptCopy").filter(m => !first.includes(m.id)), [gone] = mine("deletion").filter(m => !first.includes(m.id));
      return { restored, first, copy: copy?.id, gone: gone?.id, live: !!drawn(gone?.id)?.querySelector("button.dlo-trap-restore"), tokens: scene.tokens.size, pending: trapBackups(scene).filter(b => b.pending).length };`, s);
    ctx.expect(before?.copy && before.gone && before.live && before.pending === 2 && !before.tokens, `the two messages are sent, « Restore the trap » offered; two conversions cut short (${tell(before)})`);
    ctx.expect(before?.restored.sent === 2 && before.restored.clicked && before.restored.alive, `« Restore the trap », clicked in the chat, brings the first one back (${tell(before?.restored)})`);
    const booted = (await ctx.engine("status")).bootedAt;
    await ctx.engine("reload").catch(() => {});
    let back = null;
    for ( const end = Date.now() + 120000; (Date.now() < end) && !back; ) {
      await new Promise(r => setTimeout(r, 2000));
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== booted) ) back = now;
    }
    if ( !ctx.expect(!!back, "the GM's page is reloaded") ) return;

    // 2 and 3. As drawn by the chat itself, nothing rendered again.
    const after = await gm(`
      await until(() => scene.tokens.size === 2, 15000); await wait(1000);
      const copy = drawn(args.copy), gone = drawn(args.gone);
      const notes = [...document.querySelectorAll("#notifications .notification")].map(n => n.textContent).filter(t => t.includes("SECRET"));
      return { lies: args.first.map(id => drawn(id)?.textContent.trim()).filter(Boolean), copy: copy?.textContent.trim(), buttons: [...(copy?.querySelectorAll("button.dlo-trap-copy") ?? [])].map(b => [b.dataset.do, b.disabled]),
        gone: gone?.textContent.trim(), dead: gone?.querySelectorAll("button").length, expired: !!gone?.textContent.includes(game.i18n.localize("DLO.TrapDelete.Expired")),
        notes: notes.map(t => ["SECRET cut one", "SECRET cut two"].filter(n => t.includes(n)).length) };`, { ...s, ...before, tokens: s.tokens });
    ctx.expect(after?.lies.length === 0, `the restored trap: no message left that says it was deleted (${tell(after?.lies)})`);
    ctx.expect(after?.copy?.includes("SECRET deleted") && tell(after.buttons) === tell([["back", false], ["forget", false]]), `after the reload, the kept copy is named, with its two buttons (${tell([after?.copy, after?.buttons])})`);
    ctx.expect(after?.gone?.includes("SECRET deleted") && after.expired && after.dead === 0, `the deletion is named, said to be past restoring, no dead button (${tell([after?.gone, after?.dead])})`);
    ctx.expect(tell(after?.notes) === "[2]", `the two repairs: one notice, which names both (${tell(after?.notes)})`);

    // 4. The button works.
    const put = await gm(`
      const dialog = () => [...foundry.applications.instances.values()].find(a => (a instanceof foundry.applications.api.DialogV2) && a.rendered && (a.title === game.i18n.localize("DLO.TrapConvert.BackTitle")));
      drawn(args.copy)?.querySelector('button[data-do="back"]')?.click();
      const d = await until(dialog); d?.element.querySelector('button[data-action="yes"]')?.click();
      const token = await until(() => scene.tokens.has(args.tokens["SECRET deleted"]), 8000);
      return { asked: !!d, token: !!token };`, { ...s, copy: before.copy });
    ctx.expect(put?.asked && put.token, `« Back to the trap token », clicked in the chat, puts it back (${tell(put)})`);

    // 5. Everything the player's client holds about them.
    const read = await ctx.asPlayer(`const list = args.ids.map(id => game.messages.get(id)).filter(Boolean);
      return { gm: game.user.isGM, received: list.length, tells: /SECRET|trap/i.test(JSON.stringify(list.map(m => [m.content, m.flags, m.speaker]))), visible: list.filter(m => m.visible).length };`, { ids: [before.copy, before.gone] });
    ctx.expect(read && !read.gm && !read.tells && !read.visible, `the player's client holds neither a name nor that it was a trap (${tell(read)})`);
  }
};
