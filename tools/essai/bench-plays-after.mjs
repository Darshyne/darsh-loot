/** Bench only: the steps marked « après la dernière fusion du Core », played when `ESSAI_APRES=1` (a Core that holds that branch, `--moteur`). */
async function lockedPath({ gm, player, say, id, put, fr, shoot }) {
  await gm("await canvas.scene.walls.get(args.id).update({ ds: 2 }); return true;", { id: id("wall", "locked") });
  const wall = await gm("return canvas.scene.walls.get(args.id).c;", { id: id("wall", "locked") }), col = wall[0] / 100, row = Math.min(wall[1], wall[3]) / 100;
  await put("hero", col - 5, row);
  const r = await player(`return told(async () => { const m = await right(cell(args.col, args.row), args.hold); const c = await choose(args.label); await wait(5000); const t = token(args.hold); return { labels: m.labels, c, x: t._source.x / 100, y: t._source.y / 100 }; }, 500);`,
    { col, row, hold: id("token", "hero"), label: fr ? "Se déplacer ici" : "Move here" });
  await shoot("etape-12", "player");
  say("12 (après)", r.result?.c && (r.result.x === col - 1) && r.sounds.includes("test") && (!fr || r.said.some(s => s.includes("Cette porte est verrouillée."))), r);
}

/** The sphere cast by the Mage, three squares away; dnd5e's own windows answered as the caster would. */
const CAST = `const at = args.at, mage = token(args.mage);
Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: at.x, y: at.y, elevation: 0, rotation: 0 }]; });
const known = new Set(foundry.applications.instances.keys()), before = new Set(canvas.scene.tokens.keys());
const timer = setInterval(() => { for ( const [key, app] of foundry.applications.instances ) { if ( known.has(key) || !app.rendered ) continue;
  const use = app.element.querySelector("button[data-action='use']") ?? [...app.element.querySelectorAll("button[data-activity-id]")].find(b => app.item?.system.activities.get(b.dataset.activityId)?.type === "summon");
  if ( use ) { known.add(key); use.click(); } } }, 300);
const item = mage.actor.items.find(i => i.type === args.type && (i.type === "spell" ? (i.system.identifier === "flaming-sphere") && !i.getFlag("dnd5e", "cachedFor") : i.system.activities.some(a => a.type === "cast")));
const act = item.system.activities.find(a => a.type === (args.type === "spell" ? "summon" : "cast"));
(args.plain ? game.modules.get("dnd5e-combat").api.vanilla.use(act) : act.use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false })).catch(err => console.error(err));
const made = await until(() => canvas.scene.tokens.find(t => !before.has(t.id)), 14000); await wait(2000); clearInterval(timer);
return { id: made?.id ?? null, scrolls: mage.actor.items.filter(i => i.type === "consumable").length, x: made?._source.x };`;

async function sphere({ gm, say, id, shoot }) {
  const mage = id("token", "mage"), at = await gm("const t = token(args.mage); return { x: t._source.x + 300, y: t._source.y };", { mage });
  const FIGHT = "const c = game.combats.find(c => c.scene?.id === canvas.scene.id); ", bonus = () => gm("return game.modules.get('dnd5e-combat').api.mcp?.budget?.({ tokenId: args.mage })?.bonus ?? null;", { mage });
  const mages = async first => { const seen = []; for ( let i = 0; i < 24; i++ ) { if ( !first || i ) await gm(`${FIGHT} await c.nextTurn(); await wait(1500); return true;`); const now = await gm(`${FIGHT} return c.combatant?.tokenId;`); seen.push(now); if ( now === mage ) break; } return seen; };
  const go = async (token, by) => gm("const t = token(args.id), x = t._source.x; game.modules.get('dnd5e-combat').api.mcp.move({ tokenId: t.id, point: { x: x + (args.by * 100) + 50, y: t._source.y + 50 } }); await wait(4500); return { from: x, to: t._source.x };", { id: token, by });
  const menu = token => gm("const t = token(args.id); const r = await right(center(t), t.id); return r.labels;", { id: token });
  await mages(true);
  let made = await gm(CAST, { mage, at, type: "consumable" }); await shoot("etape-11"); say("11 (après)", made.id && (made.scrolls === 0), made);
  if ( !made.id ) return;
  const turns = await mages(false), labels = await menu(made.id); await shoot("etape-12"); const had = await bonus(), move = await go(made.id, 4), left = await bonus();
  say("12 (après)", !turns.includes(made.id) && labels.some(l => /^(Renvoyer|Dismiss)/.test(l)) && (move.to - move.from === 400) && (had === 1) && (left === 0), { sphere: made.id, turns, labels, move, had, left });
  await gm("await right(center(token(args.id)), args.id); await choose('Renvoyer'); await choose('Dismiss'); await press('yes'); await wait(2000); return true;", { id: made.id });
  const gone = await gm("return !token(args.id);", { id: made.id }); await mages(false);
  made = await gm(CAST, { mage, at, type: "spell", plain: true }); say("13 (après)", gone && !!made.id, { gone, ...made });
  if ( !made.id ) return;
  const plain = await menu(made.id), before = await bonus(), free = await go(made.id, 4), after = await bonus();
  say("14 (après)", !plain.some(l => /^(Renvoyer|Dismiss)/.test(l)) && (before === after) && (free.to !== free.from), { plain, free, before, after });
}

export const AFTER = { portes: lockedPath, combat: sphere };
