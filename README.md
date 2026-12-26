# DAS · Loot & Trade (`darsh-loot`)

**[Website](https://darshyne.github.io)** · **[Discord](https://discord.gg/PDSq8dYdTP)** (questions, bugs, ideas)

> **Beta.** Darshyne's Automation Suite is still in beta: not every spell and feature is covered yet, and things may change
> between versions. If something doesn't behave as it should, tell us on [Discord](https://discord.gg/PDSq8dYdTP) or
> [open an issue](https://github.com/Darshyne/darsh-loot/issues).

Part of **Darshyne's Automation Suite (DAS)**. Loot and trade for **Foundry VTT V14** and **dnd5e 6.x**. Its windows wear the dnd5e system's own look and follow
each user's light or dark theme. It brings:

- **lootable corpses**, in combat too (taking from a body or a chest costs the Utilize action by default, a world setting), with treasure rolled on the first search according to the creature's CR
  and treasure theme;
- **containers**: a "Container" region behavior, contents rolled from a table or from a treasure hoard by CR
  band, locks (key, thieves' tools or GM), hover cursor;
- **traps**: a "DAS · Trap" region behavior set on the trap's **effect area**, which names its **trigger** (a pressure
  plate elsewhere, or the area itself) and its **source** (a region or a tile: the holes in the wall), both picked on
  the map; and **trapped containers and doors** (set in the container's behavior or the door's wall configuration)
  that go off when opened and / or when picking the lock fails, on whoever opens them or on a remote effect area. The
  trap actor's activity (DMG 2024 traps work as they are) is resolved by the engine. Trigger and source are each
  hidden until found (passive Perception, in line of sight, or "Search the surroundings"), with their own DC; a found
  trigger is drawn in red and avoided by the engine's pathfinding, a found source in red with the effect area in
  orange; either can be disarmed with thieves' tools. A trap can also be an **actor**: the DMG 2024 traps (NPCs of
  creature type "Trap") or any NPC ticked as a trap on its token. Its placed token is the trap, hidden until found and
  ignored by the engine as a creature; it goes off when a creature walks onto its squares (or onto a trigger picked
  elsewhere), so traps can be kept in a compendium, listed next to monsters and treasure, and dropped from a journal. A minimum creature size sets them off (Small by default: a rat
  walks over the plate). **Advanced trap mode** (world setting, on by default): out of combat, a trap stops movement
  and starts a combat (player characters Surprised if nobody had spotted it), acting at its own initiative (20 by
  default) through the engine's initiative events; in combat, nothing is rerolled. The game also pauses when the setting
  « Pause when a trap goes off » is on (off by default). When it strikes, the GM gives each
  creature in the area Advantage or Disadvantage according to how it was played, then launches it. Traps rearm never,
  by hand or after a delay in world time. A "DAS · Trap" can also go off **on click** instead of (or as well as) when a
  token steps in: a trapped lever or button, which stays visible while its trap is hidden;
- **mechanisms**: a "DAS · Mechanism" region behavior for levers, buttons and pressure plates — on click (hand cursor,
  within reach) or when a token steps in, the active GM performs its actions: open, close, lock or unlock a door, turn a
  light on or off, show or hide a tile, play a sound, set off a trap, run a macro. As a toggle, each use reverses the
  previous one, and the lever's tile can change image with its position. Hovering over anything you can interact with
  lightly highlights it, and every action is heard by the whole table;
- **items dropped on the ground** (drag an item from a sheet onto the map), with a throw animation and sounds;
- **sharing and giving**: "Share" splits the coins of a corpse, a container or a ground pile between the party's
  characters (the dnd5e primary party, or the player characters on the scene; a setting leaves absent characters out,
  another decides who keeps the coins that do not divide); a click on a stack in the search window takes only part of
  it; an item or coins dragged onto another character's token are handed over at once (a setting asks the receiver
  first, or turns giving off); coins dragged from the sheet onto the map are dropped on the ground. When a character is too far away, the player is
  told why and may do it anyway: the GM is then informed;
- **pickpocketing** (right-click an NPC → "Pickpocket", with your character selected; Sleight of Hand against passive Perception),
  stolen items are flagged; a setting turns it off or asks for the GM's approval, and the GM's NPCs can steal from characters too
  (hidden roll, secret success, failure seen by the whole table);
- **necromancy**: a dead humanoid becomes a controlled skeleton or zombie;
- **merchants**: barter window, restocking, shops without a token; a macro converts Item Piles merchants;
- **XP** (off by default: a setting switches it on): at the end of a combat the GM's "XP" window lists the hostile creatures overcome and the characters who
  fought, and gives the XP through dnd5e's own award (equal shares as in the DMG, or the same progression for everyone, or a
  coefficient per character; what does not divide goes to the primary party's XP pool). A setting gives it automatically, at
  each creature defeated, or only when the GM opens the window (tokens toolbar — a setting hides it —, Group sheet, right-click on a
  character, macro).
  A bonus for a noncombat challenge or a milestone uses the DMG's encounter budgets. Everyone sees "+XP" over the characters.
  Silent when dnd5e levels up without XP.

It **requires the [`dnd5e-combat`](https://github.com/Darshyne/dnd5e-combat) engine**, called only through its
public API, and replaces Item Piles (declared as a conflict). Treasure data comes from the dnd5e system and the
installed compendiums: no book text is shipped.

## Reporting a bug

DAS · Core has a built-in bug report. Right after the problem, before reloading: *Game Settings* tab → **DAS Settings** →
*General* → **DAS bug report** → *Open the report* (or right-click a token → **Bug report…**). It gathers your Foundry,
dnd5e and DAS versions, your active modules, the errors DAS recorded (on the active GM, the players' too) and the engine's
latest actions. Player names become roles and the world name is hidden; nothing leaves your computer until you click.

Then [open a bug report](https://github.com/Darshyne/darsh-loot/issues/new?template=bug-report.yml): say what happens, what you
expected and how to make it happen again, and paste the report (**Copy** in its window). The window's **Open on GitHub**
button also opens a new issue with the report already in it. Never paste text from a book: this tracker is public.

Questions are welcome on [Discord](https://discord.gg/PDSq8dYdTP); a bug reported there is copied here, so GitHub stays the
one list to follow.

## Installation

In Foundry (or on The Forge), *Install Module* → paste the manifest URL:

```
https://github.com/Darshyne/darsh-loot/releases/latest/download/module.json
```

From source: the Foundry module is the `module/` subfolder, to copy or link into `Data/modules/darsh-loot`.
Compendiums are not versioned: run `npm install` then `npm run packs`, with Foundry closed. Tests: `npm test`.

Under active development.

## Translations

The module ships in **English**, **French**, **Brazilian Portuguese** (pt-BR translation by Henrique, [@henriquebot](https://github.com/henriquebot)), **Italian**, and **Simplified Chinese** (cn). Any key missing from a translation falls back to English. To add a language:

1. copy `module/lang/en.json` to `module/lang/<code>.json` (e.g. `de.json`) and translate the values — keep the keys
   and the `{placeholders}` as they are;
2. add an entry to `languages` in `module/module.json`, e.g.
   `{ "lang": "de", "name": "Deutsch", "path": "lang/de.json" }`.

Missing keys fall back to English. `npm test` checks that the English and French files have the same keys and that
every key used by the code exists.

## License

Code under the MIT license (see `LICENSE`).

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. This module is not
affiliated with, nor endorsed by, Wizards of the Coast.
