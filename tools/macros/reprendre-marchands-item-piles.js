/**
 * GM macro (darsh-loot ≥ 0.13.0): takes over all the world's Item Piles merchants — step 9 of the SPEC.
 *
 * For each Item Piles merchant NPC: their settings become darsh-loot's (coefficients, restock tables,
 * presentation, finite till or not), the « caché » / « pas à vendre » flags of their objects are taken over, and their present
 * stock becomes the restock reference. The Item Piles flags stay in place: nothing is lost, and a merchant
 * already taken over is not redone. Two choices: « Rapport » (writes nothing, says what would be taken over) or « Reprendre ». The report
 * is whispered to the GM.
 *
 * To run once, with Item Piles still installed or not (its flags are enough). Then disable Item Piles: as long as
 * it is active, its own windows also open on these merchants.
 *
 * Texts: `DLO.Macro.ConvertItemPiles.*` keys of the module's language files (loaded as long as the module is active; without
 * it, only the message asking for it shows, in English).
 */
const L = (key, data) => data ? game.i18n.format(key, data) : game.i18n.localize(key);
const api = game.modules.get("darsh-loot")?.api;
if ( !api?.convertAllItemPiles ) {
  return ui.notifications.warn(game.i18n.has("DLO.Macro.ConvertItemPiles.NeedModule") ? L("DLO.Macro.ConvertItemPiles.NeedModule")
    : "DAS · Loot & Trade (darsh-loot) 0.13.0 or later is required (is the module active?).");
}
if ( !game.user.isGM ) return ui.notifications.warn(L("DLO.Macro.ConvertItemPiles.GMOnly"));

const mode = await foundry.applications.api.DialogV2.wait({
  window: { title: L("DLO.Macro.ConvertItemPiles.Title") },
  content: `<p>${L("DLO.Macro.ConvertItemPiles.Intro")}</p>`,
  buttons: [{ action: "report", label: L("DLO.Macro.ConvertItemPiles.Report"), default: true },
    { action: "convert", label: L("DLO.Macro.ConvertItemPiles.Convert") }],
  rejectClose: false
});
if ( !mode ) return;
const dry = mode !== "convert";
const report = await api.convertAllItemPiles({ dry });
if ( !report.length ) {
  ChatMessage.implementation.create({ whisper: [game.user.id], content: `<p>${L("DLO.Macro.ConvertItemPiles.NoneFound")}</p>` });
  return;
}

const abbr = k => game.i18n.localize(CONFIG.DND5E.currencies[k]?.abbreviation ?? k);
const coins = cp => {
  const gp = Math.floor(cp / 100);
  const rest = cp - (gp * 100);
  return `${gp} ${abbr("gp")}${rest ? ` ${Math.floor(rest / 10)} ${abbr("sp")} ${rest % 10} ${abbr("cp")}` : ""}`;
};
const status = r => L(r.done ? "DLO.Macro.ConvertItemPiles.StatusDone"
  : (r.todo ? "DLO.Macro.ConvertItemPiles.StatusTodo" : "DLO.Macro.ConvertItemPiles.StatusAlready"));
const rows = report.map(r => `<tr><td>${foundry.utils.escapeHTML(r.name)}</td><td>${status(r)}</td>
  <td>${r.goods}</td><td>${r.hidden}</td><td>${r.notForSale}</td><td>${r.tables}</td><td>${coins(r.till)}</td></tr>`).join("");
const counts = { count: report.filter(r => r.todo).length, total: report.length };
const columns = ["DLO.Macro.ConvertItemPiles.ColumnMerchant", "", "DLO.Macro.ConvertItemPiles.ColumnGoods",
  "DLO.Macro.ConvertItemPiles.ColumnHidden", "DLO.Macro.ConvertItemPiles.ColumnNotForSale",
  "DLO.Macro.ConvertItemPiles.ColumnTables", "DLO.Macro.ConvertItemPiles.ColumnTill"]
  .map(key => `<th>${key ? L(key) : ""}</th>`).join("");
ChatMessage.implementation.create({
  whisper: [game.user.id],
  content: `<p><strong>${L(dry ? "DLO.Macro.ConvertItemPiles.SummaryDry" : "DLO.Macro.ConvertItemPiles.Summary", counts)}</strong></p>
    <table><tr>${columns}</tr>${rows}</table>`
});
ui.notifications.info(L(dry ? "DLO.Macro.ConvertItemPiles.NotifyDry" : "DLO.Macro.ConvertItemPiles.Notify", { count: counts.count }));
