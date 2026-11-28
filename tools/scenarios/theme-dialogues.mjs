/**
 * Design lot 3 (2026-11-28): Loot & Trade's small dialogs (quantity, give coins, « impossible », price, restock…) and its windows
 * follow the DAS suite's interface theme (Core, `uiTheme`). On the GM client, for dnd5e light then BG3:
 *  1. the quantity and coins dialogs get `das-themed dnd5e2 theme-<scheme> das-theme-<id>` and `dlo-loot`;
 *  2. their title stays visible (dnd5e2 hides a DialogV2's title; the Core shows it again for a themed dialog);
 *  3. their text reads the theme: dark ink in dnd5e light, BG3's leather ink in BG3.
 * Restored: the table's theme, the GM's own choice, the dialogs.
 *
 * Run with the Core's runner (on the bench: `npm run banc:passe -- "<path of this file>"`).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("dnd5e-combat").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const { askQuantity } = await import("/modules/darsh-loot/scripts/apps/quantity-dialog.mjs");
  const { askCoins } = await import("/modules/darsh-loot/scripts/apps/coins-dialog.mjs");
  const read = title => {
    const app = [...foundry.applications.instances.values()].find(a => a.options?.window?.title === title);
    const el = app?.element;
    if ( !el ) return null;
    const t = el.querySelector(".window-title"), body = el.querySelector(".window-content");
    const out = { classes: [...el.classList], titleShown: !!t && getComputedStyle(t).visibility !== "hidden" && t.getBoundingClientRect().width > 0,
      ink: body ? getComputedStyle(body).color : null };
    app.close();
    return out;
  };
  askQuantity({ title: "DAS theme quantity", label: "How many?", max: 5, ok: "OK" });
  await wait(1000);
  const quantity = read("DAS theme quantity");
  askCoins({ title: "DAS theme coins", have: { gp: 12, sp: 5 }, ok: "Give" });
  await wait(1000);
  const coins = read("DAS theme coins");
  return { quantity, coins };`;

const rgb = c => (String(c).match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const mean = c => rgb(c).reduce((a, b) => a + b, 0) / 3;

export default {
  name: "loot — the small dialogs follow the DAS suite's theme (light, BG3), title visible",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now;
    if ( !ctx.expect(table0 !== undefined, "the Core publishes the suite's theme (uiTheme)") ) return;
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    const own0 = await gm(`const v = game.settings.get("dnd5e-combat", "uiThemeUser"); if ( v ) await game.settings.set("dnd5e-combat", "uiThemeUser", ""); return v;`);
    if ( own0 ) ctx.restore(() => gm(`await game.settings.set("dnd5e-combat", "uiThemeUser", args.v); return true;`, { v: own0 }));
    const has = (l, ...c) => c.every(x => l?.classes?.includes(x));

    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    await pause(500);
    let r = await gm(PROBE, { expected: "dnd5e-light" });
    ctx.log(`dnd5e light: ${JSON.stringify(r)}`);
    for ( const [name, d] of [["quantity", r?.quantity], ["coins", r?.coins]] ) {
      ctx.expect(has(d, "dlo-loot", "das-themed", "dnd5e2", "theme-light", "das-theme-dnd5e-light"), `the ${name} dialog wears the light theme`);
      ctx.expect(d?.titleShown, `the ${name} dialog keeps its title`);
      ctx.expect(d?.ink && mean(d.ink) < 110, `the ${name} dialog's text is dark ink (${d?.ink})`);
    }

    await ctx.engine("setting", { key: "uiTheme", value: "bg3" });
    await pause(500);
    r = await gm(PROBE, { expected: "bg3" });
    ctx.log(`bg3: ${JSON.stringify(r)}`);
    ctx.expect(has(r?.quantity, "das-theme-bg3", "theme-dark"), "the quantity dialog takes BG3");
    ctx.expect(/242,\s*232,\s*213/.test(r?.quantity?.ink ?? ""), `with BG3's leather ink (${r?.quantity?.ink})`);
  }
};
