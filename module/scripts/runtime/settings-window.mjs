/**
 * The DAS · Loot & Trade settings window (2026-10-30): the same as DAS · Core's, declared through its public API
 * `api.settings.registerWindow` (engine ≥ 0.241.0). Four tabs; the « Créer les tables » button becomes a GM tool there. At
 * `setup`, when all modules have set their API: with an older engine, nothing changes — the settings stay in Foundry's
 * list, with the tables button.
 */
import { MODULE_ID } from "../shared.mjs";
import { route } from "./router.mjs";
import { engineSettingsWindow } from "../adapter/engine.mjs";
import { TABS, IMPOSABLE } from "../core/settings-tabs.mjs";
import { createTablesNow } from "./settings.mjs";
import { LootRulesWindow } from "../apps/loot-rules-window.mjs";
import { ObjectColorsWindow } from "../apps/object-colors.mjs";

const OPEN = Object.freeze({ tables: () => createTablesNow(), lootRules: () => LootRulesWindow.show(),
  objectColors: () => ObjectColorsWindow.show() });

export function registerSettingsWindow() {
  route("setup", "settings window", () => {
    const register = engineSettingsWindow();
    if ( !register ) return;
    register({
      namespace: MODULE_ID, title: "DLO.SettingsWindow.Title", imposable: [...IMPOSABLE],
      menu: { name: "DLO.SettingsWindow.Menu.Name", label: "DLO.SettingsWindow.Menu.Label", hint: "DLO.SettingsWindow.Menu.Hint" },
      tabs: TABS.map(t => ({ ...t, label: `DLO.SettingsWindow.Tab.${t.id}`,
        tools: (t.tools ?? []).map(tool => ({ ...tool, name: `DLO.SettingsWindow.Tool.${tool.id}.Name`,
          hint: `DLO.SettingsWindow.Tool.${tool.id}.Hint`, button: `DLO.SettingsWindow.Tool.${tool.id}.Button`, open: OPEN[tool.id] })) }))
    });
    // The tables button moves into the window (Containers tab): it leaves Foundry's list.
    game.settings.menus.delete(`${MODULE_ID}.createTables`);
    game.settings.menus.delete(`${MODULE_ID}.objectColors`);
  });
}
