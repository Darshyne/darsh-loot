/**
 * TRP-176: a trap with no DC to disarm it, for a trap token, a chest and a zone trap. At the GM's, and on the real client of « claude
 * player »:
 *  1. emptied in the window: stored empty, shown empty, still empty after a second « Save »;
 *  2. the player disarms it with the worst roll there is: a success; the same roll against a DC fails; a 1 stored by an older version stays a
 *     1 and succeeds too;
 *  3. the player's own gesture, rolled for real: the check is rolled, its card tells no DC, the trap is disarmed.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const h = uuid => trapHandle(fromUuidSync(uuid));
  const stored = uuid => h(uuid).trap.disarmDc;
  const empty = async uuid => {   // its window opened by a call before: the first one of a client reads the premium packs
    const app = await until(() => { const a = TrapEditor.open.get(uuid); return (a?.rendered && a.element.querySelector('[data-draft="disarmDc"]')) ? a : null; });
    const i = app.element.querySelector('[data-draft="disarmDc"]'), was = i.value;
    i.value = ""; i.dispatchEvent(new Event("change", { bubbles: true })); await wait(400);
    const shown = app.element.querySelector('[data-draft="disarmDc"]').value;
    app.submit(); for ( let n = 0; n < 40 && app.rendered; n++ ) { document.querySelector('dialog [data-action="one"], .dialog [data-action="one"]')?.click(); await wait(100); }   // the kind's question
    await wait(800);   // its closing over before it is opened again
    return { was, shown, closed: !app.rendered, stored: stored(uuid) };
  };`;

export default {
  name: "loot — TRP-176: a trap with no DC to disarm it, stored empty, disarmed whatever the roll",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "no disarm DC");
    if ( !set ) return;
    const { s, player } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(WINDOW + code, extra);
    const made = await gm(`
      const { token } = await drop("Actor", args.darts, 1250, 750);
      const rect = (x, y) => [{ type: "rectangle", x, y, width: 100, height: 100 }];
      const spotted = { enabled: true, found: true };
      const list = await scene.createEmbeddedDocuments("Region", [
        { name: "Test chest", shapes: rect(1100, 900), behaviors: [{ type: "darsh-loot.container", name: "Test chest", system: { label: "Test chest", trap: { enabled: true, actor: args.darts, disarmDc: 19, hidden: spotted } } }] },
        { name: "Test zone", shapes: rect(1300, 900), behaviors: [{ type: "darsh-loot.trap", name: "Test zone", system: { label: "Test zone", actor: args.darts, disarmDc: 19, hidden: spotted } }] }]);
      await trapHandle(token).update({ "hidden.found": true, failure: "nothing" }); await wait(1200);
      const of = name => list.find(r => r.name === name).behaviors.contents[0];
      for ( const b of [of("Test chest"), of("Test zone")] ) await trapHandle(b).update({ failure: "nothing" });
      return { token: token.uuid, trap: token.id, chest: of("Test chest").uuid, zone: of("Test zone").uuid };`);
    if ( !ctx.expect(made?.token && made.chest && made.zone, "a trap token, a chest and a zone, spotted") ) return;
    s.trap = made.trap;
    ctx.restore(() => set.gm(`const stores = game.actors.filter(a => (a.getFlag(L, "containerOf") ?? "").startsWith("Scene." + args.scene + "."));
      if ( stores.length ) await Actor.implementation.deleteDocuments(stores.map(a => a.id)); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const ask = (uuid, total) => player(`try { return await game.users.activeGM.query("darsh-loot.disarm", { behavior: args.uuid, looter: scene.tokens.get(args.hero).uuid, total: args.total }); }
      catch(err) { return { error: err.message }; }`, { uuid, total });

    for ( const kind of ["token", "chest", "zone"] ) {
      const uuid = made[kind];
      const against = await ask(uuid, -4);
      const twice = [];
      for ( let n = 0; n < 2; n++ ) {
        await gm(`openTrapEditor(fromUuidSync(args.uuid)); await wait(4000); return true;`, { uuid });
        twice.push(await gm(`return empty(args.uuid);`, { uuid }));
      }
      const [emptied, again] = twice;
      const without = await ask(uuid, -4);
      const old = await gm(`await h(args.uuid).update({ disarmDc: 1, disarmed: false, armed: true }); await wait(500); return stored(args.uuid);`, { uuid });
      const one = await ask(uuid, -4);
      const kept = await gm(`return { dc: stored(args.uuid), disarmed: h(args.uuid).trap.disarmed };`, { uuid });
      ctx.log(`${kind}: ${show({ against, emptied, again, without, old, one, kept })}`);
      ctx.expect(emptied?.was === "19" && [emptied, again].every(e => e?.closed && e.shown === "" && e.stored === null), `${kind}: emptied, stored empty, twice`);
      ctx.expect(against?.ok === false && without?.ok === true, `${kind}: the player's worst roll fails against 19, succeeds with no DC`);
      ctx.expect(old === 1 && one?.ok === true && kept?.dc === 1 && kept.disarmed, `${kind}: an older version's 1 stays a 1, and succeeds too`);
    }

    await gm(`await h(args.uuid).update({ disarmDc: null, disarmed: false, armed: true, "hidden.found": true }); await wait(800); return true;`, { uuid: made.token });
    const real = await player(`
      const { requestDisarm } = await import(S + "runtime/traps.mjs");
      const known = new Set(game.messages.keys());
      const r = await requestDisarm(trap(), scene.tokens.get(args.hero), { confirm: false }); await wait(1500);
      const fresh = game.messages.filter(m => !known.has(m.id));
      return { gm: game.user.isGM, r, rolls: fresh.filter(m => m.rolls?.length).map(m => ({ target: m.rolls[0].options.target ?? null })), texts: fresh.map(m => document.querySelector('[data-message-id="' + m.id + '"]')?.innerText.replace(/\\s+/g, " ") ?? "") };`);
    ctx.log(`real: ${show(real)}`);
    ctx.expect(real && !real.gm && real.r?.ok === true && real.rolls.length === 1 && real.rolls[0].target === null, "the player's own gesture: a check rolled, judged against nothing, the trap disarmed");
  }
};
