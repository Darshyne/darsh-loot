/**
 * TRP-09, TRP-68, TRP-140, TRP-156: nothing of a deleted trap outlives it, in the GM's client nor on the real client of « claude player ».
 * Each deletion is `token.delete()` answered « yes » in the confirmation, as the Delete key and the menu do:
 *  1. its window open, a template chosen and not saved (its squares are drawn): the window closes, the drawing goes, no region stays;
 *  2. its window open in the middle of « Edit the region »: the window and the bar on the scene go;
 *  3. the zone of its effect awaited from the menu (« draw the zone on the scene »): the bar goes, the GM is back on the tokens;
 *  4. the contrary: « no » in the confirmation, or another trap deleted, leaves the window open; its own trash still closes it.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const PAGE = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const { areaPreviewState } = await import(S + "runtime/trap-area.mjs");
  const zones = await import(S + "runtime/trap-zones.mjs");
  const app = token => TrapEditor.open.get(token.uuid);
  const place = async (x, y) => { const { token } = await drop("Actor", args.darts, x, y); await app(token)?.close(); await wait(300); return token; };
  const open = async token => { openTrapEditor(token); await until(() => app(token)?.rendered && app(token).element.querySelector('[data-draft="disarmDc"]')); await wait(400); return app(token); };
  const press = async (token, selector) => { app(token).element.querySelector(selector).click(); await wait(700); };
  const answer = async yes => {
    const button = await until(() => document.querySelector('.dlo-trap-delete button[data-action="' + (yes ? "yes" : "no") + '"]'), 5000);
    button?.click(); await wait(1800); return !!button;
  };
  const remove = async (token, yes=true) => { token.delete().catch(() => {}); return answer(yes); };
  const bar = () => !!document.querySelector(".dlo-scene-edit-bar");
  const left = () => ({ windows: TrapEditor.open.size, bar: bar(), awaited: !!zones.awaitedZone(), preview: !!areaPreviewState(), regions: scene.regions.size,
    meshes: canvas.regions._highlights.children.length, traps: scene.tokens.filter(t => t.getFlag(L, "trap")).length, tokens: canvas.activeLayer === canvas.tokens });
`;
const NOTHING = { windows: 0, bar: false, awaited: false, preview: false, regions: 0, meshes: 0, traps: 0, tokens: true };

export default {
  name: "loot — a deleted trap leaves neither window, bar, preview nor region",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "deleted trap, what is left");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(PAGE + code, extra), show = v => JSON.stringify(v);
    const clean = (r, label) => ctx.expect(r && show(r.after) === show(NOTHING), `${label}: nothing is left (${show(r?.after)})`);

    // 1. A template chosen, not saved.
    const template = await gm(`const t = await place(450, 450); await open(t);
      await press(t, '.dlo-trap-sizes [data-part="effect"][data-layout="area3"]'); const before = left();
      const asked = await remove(t); return { before, asked, after: left() };`);
    ctx.log(`template: ${show(template)}`);
    ctx.expect(template?.asked && template.before.windows === 1 && template.before.preview, "a template chosen in the window: its squares are drawn, not saved");
    clean(template, "1. window with a template not saved");
    const seen = await set.player(`return { meshes: canvas.regions._highlights.children.length, regions: scene.regions.size, traps: scene.tokens.filter(t => t.getFlag(L, "trap")).length };`);
    ctx.expect(seen && !seen.meshes && !seen.regions && !seen.traps, `1. on the player's client: nothing either (${show(seen)})`);

    // 2. In the middle of an edit on the scene.
    const edit = await gm(`const t = await place(450, 450);
      const [zone] = await scene.createEmbeddedDocuments("Region", [{ name: "effect", shapes: [{ type: "rectangle", x: 700, y: 400, width: 100, height: 100 }], levels: args.level ? [args.level] : [], flags: { [L]: { trapZone: t.id } } }]);
      await trapHandle(t).update({ effectRegion: zone.uuid }); await wait(600); await open(t);
      await press(t, '[data-action="zoneByHand"][data-part="effect"]'); await until(bar); const before = left();
      const asked = await remove(t); return { before, asked, after: left() };`);
    ctx.log(`edit: ${show(edit)}`);
    ctx.expect(edit?.asked && edit.before.windows === 1 && edit.before.bar, "« Edit the region »: the bar is on the scene");
    clean(edit, "2. window in the middle of an edit");

    // 3. The drawing of a zone awaited.
    const draw = await gm(`const t = await place(450, 450); canvas.tokens.activate(); zones.drawTrapZone(trapHandle(t), "effect"); await until(bar); await wait(300);
      const before = left(); const asked = await remove(t); return { before, asked, after: left() };`);
    ctx.log(`draw: ${show(draw)}`);
    ctx.expect(draw?.asked && draw.before.bar && draw.before.awaited, "« draw the zone on the scene » is awaited");
    clean(draw, "3. zone awaited");

    // 4. The contrary, then the trash.
    const kept = await gm(`const t = await place(450, 450), other = await place(1050, 450); await open(t);
      await remove(t, false); const refused = !!app(t)?.rendered && scene.tokens.has(t.id);
      await remove(other); const elsewhere = !!app(t)?.rendered && !scene.tokens.has(other.id);
      app(t).element.querySelector('[data-action="deleteTrap"]').click(); const asked = await answer(true);
      return { refused, elsewhere, asked, after: left() };`);
    ctx.log(`kept: ${show(kept)}`);
    ctx.expect(kept?.refused, "4. « no »: the trap and its window stay");
    ctx.expect(kept?.elsewhere, "4. another trap deleted: this window stays open");
    clean(kept, "4. its own trash");
  }
};
