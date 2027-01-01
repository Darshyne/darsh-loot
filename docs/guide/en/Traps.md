# Traps

*[Version française](Pieges)*

A DAS trap is **an actor that "casts" an activity** — a saving throw against darts, an attack roll from a blade — at the creatures
standing in the wrong place. The combat engine resolves everything: rolls, damage, conditions. The module decides when the trap goes off,
on whom, and how the characters find and disarm it.

![A spotted trap as a player sees it: one red outline around the squares to avoid](images/en/piege-repere.webp)

## The three parts of a trap

| Part | The question | Example |
|---|---|---|
| **Trigger** | What sets it off? | The flagstone you step on, the lid you lift. |
| **Area** | Who is hit? | The corridor swept by the flames. Often the flagstone itself. |
| **Source** | Where does it strike from? | The holes in the wall, the fire-breathing statue. |

- All three can be in the same place (a hidden pit: you step on it, you fall in) or in different places.
- For a trap placed on the scene, the source is **the trap's token**: the token in the wall, the trigger on the flagstone.
- For a chest or a door, a source of its own (the holes in the wall) can be **found separately**, with its own DC.

## The trap actor and its activity

A trap needs an **actor** carrying the activity to cast:

- one of the **eight traps of the 2024 Dungeon Master's Guide** (official module, actor compendium): ready to place, with one activity per
  level tier (1–4, 5–10, 11–16, 17–20). Their DCs (detection, disarming) are read automatically from their description;
- or **any home-made NPC**: a creature of type "Trap", or any NPC marked with a right-click in the actors
  sidebar, **"Mark as trap (DAS)"**;
- or, with no premium content at all, the **"Simple trap"** actor the module makes in the "DAS · Traps" folder: each drop on the scene makes
  a new trap of your own ("Simple trap 2", "3"…) and opens its settings. To start with: a DC 12 Dexterity save, 1d10 piercing damage, half
  on a success, DC 12 to spot it and to disarm it.

A simple trap's settings window also sets what it does: attack roll or saving throw, damage, condition. For any other trap, the roll and the
damage are set on its sheet (**"Open the sheet"**). When other traps are of the same kind, saving asks **"This trap only"** or **"Every trap of
this kind"**; what belongs to the place (state, zones, direction) always stays each trap's own.

Duplicated in the sidebar (Foundry's **"Duplicate"**), a trap actor becomes a trap of its own, free to edit.

> **No disarm DC?** That is on purpose. A Dungeon Master's Guide trap whose text calls for a Sleight of Hand check (the poisoned
> needle, DC 15) gets that DC, and a failure sets it off. The ones you neutralize without a roll once spotted (an iron spike wedged
> under a pit's lid, a trip wire to cut, holes to plug) have no DC: the field is empty, the check is rolled but disarming always
> succeeds. Change these values in the trap's settings if your table rules otherwise; a DC you clear does the same.

For a trap with one effect per level tier, **"Power"** starts on **"Automatic: adapts to the party"**: the module takes the tier of the
highest character on the scene (with no character: the highest CR among the targets). You can also pick one tier.

## Making a trap

Two gestures, and nothing else: **drop a trap actor on the scene**, or use **a door or a chest**.

### 1. On the scene: a trap token

Drop a trap actor **on the scene**, where the trap is. **The placed token is the trap**, one single object:

- it is **hidden from the players** and **locked** in place; **"Unlock (to move it)"**, in its menu, lets you move it;
- it goes off when a creature **enters its squares**;
- it hits **whoever sets it off** or, when its attack has an area of its own (a cone, a line, a sphere), every creature in that area;
- no region is placed until you ask for one;
- for the engine it is an **object**, not a creature: it doesn't block the way, stays under the creatures, never joins a combat as a
  combatant, has no "Pickpocket", and gets the **immunities of an object** (Poison and Psychic damage, and the conditions an object can't
  have);
- players see it once it has been spotted or has gone off.

To set it up: right-click the token, **"Trap settings"**.

**Somewhere other than its squares.** In the basic settings, **"Goes off"** and **"Hits"** are set separately:

- **"In the drawn zone"**: the trap goes off, or strikes, in a region of the scene;
- **Templates**: a ready-made shape in one click (square, cross, line, corridor, cone… and **"A single tile"** for the trigger);
  **"Rotate"** turns it, or moves the tile from one square to the next around the token;
- **"Draw the region"**, then **"Edit the region"**: drawing by hand, with the scene's own tools. **"Done"**, on the banner, brings the
  window back;
- **"Group"**: moving or turning the token takes its regions along; a region moved goes alone. **"Ungroup"**: each element moves alone.

**An attack with an area of its own** (a cone, a line) leaves the token towards whoever sets it off. **"Orient the shot…"**, in the trap's
menu or its window, gives it a fixed direction: click a point of the scene. An arrow at the edge of the token shows it, to the GM only.

**Copy and paste.** A pasted or duplicated trap is a fresh one: hidden, armed, never spotted, with the same settings. On the same scene it
gets its own copies of the drawn zones. Pasted on another scene it has no drawn zone any more: a message says so, and you draw new ones in
its settings.

**Setting the actor once and for all**: the **prototype token**'s window, **Identity** tab, **"DAS · Trap"** section, **"Trap…"** button.
Every token placed afterwards starts with these settings, then keeps its own state.

### 2. A trapped chest

Drop a trap actor **on the chest** and answer **"Trap this chest"**: the chest carries the trap itself, with no token on the scene, and its
settings open (**"Cancel"** leaves it without a trap). A right-click on the chest offers the same, and so does the **"Trap…"** button of the
container's settings.

- **Goes off**: when someone opens it, when a lockpicking fails, or both.
- **Effect area**: with none, only whoever opens it is hit; otherwise a region, even far from the chest (the dart wall opposite).
- Once spotted, the chest glows red, and opening it first asks: **Disarm**, **Open anyway** or give up.

### 3. A trapped door

The same gesture: a trap actor dropped **on the door**, then **"Trap this door"**, or a right-click on the door. The wall's window also has a
**"DAS · Trapped door"** section, with the **"Trap…"** button.

- The trap goes off when the door **opens** (click on the door, or the engine menu's "Open" / "Force"), and/or on a **failed pick** of the
  DAS · Core lock.
- With no effect area, it hits whoever opens the door (the token closest to it).
- Once spotted, the door is drawn in red along the wall.

### Zone traps from earlier versions

"DAS · Trap" regions already placed work as before and open the same settings window, but they are no longer the way to make a trap.
**"Convert into a trap token…"**, in their menu, turns one into a token with the same settings; **"Back to the zone trap…"** stays possible
afterwards.

## A trap's settings

One window for every trap, in two tabs.

**Basic settings**

| Setting | What it does |
|---|---|
| **Which trap?** | What strikes: the form of a simple trap, otherwise a summary of its sheet and **"Open the sheet"**. |
| **DC to spot it** | The score to reach, in passing or by searching. |
| **DC to disarm it** | The thieves' tools check. Empty: always a success. |
| **Rearms** | **Never**, **When the GM rearms it** or **By itself, after a delay** (in minutes of world time). |
| **Acts each round** | In combat, the trap has its own line in the tracker, at the initiative you choose, and strikes the creatures in its area on its turn, until it is disarmed, destroyed or the combat ends. While it is hidden, only the GM sees that line. |
| **Destructible** | Trap tokens only. Once spotted, it can be attacked and takes area damage; at 0 Hit Points it is destroyed and no longer goes off. A simple trap starts with AC 15 and 10 HP; the others keep those of their sheet. |
| **Goes off**, **Hits** | Where it goes off and whom it strikes (see above). |
| **Sound** | A sound when it goes off, heard by everyone viewing that scene, on that level. |
| **State right now** | The trap's state, changed at once, and **"Rearm the trap"**. |

**Advanced options**

| Setting | What it does |
|---|---|
| **Smallest creature that sets it off** | **Small** by default: a rat or a Tiny familiar walks over it. |
| **Does not go off above** | A creature flying higher passes. 0: only creatures on the ground set it off. |
| **To discover** | Skill (Perception or Investigation), DC, passive distance, reach of a search, what is seen. |
| **No image for the players** | For a trap with no visible object (a glyph): once spotted, the players only see the squares to avoid. |
| **Disarm check** | Thieves' tools, or Arcana for a magical trap. |
| **If the disarm fails** | Nothing, or **The trap goes off** (default). |
| **Ambience image** | An image to show the players from the trap's menu. |

Detection distances are in feet, converted automatically on a metric scene. **"Export"** and **"Import"** carry a trap's settings in a file.

> **Destructible and linked tokens.** A token linked to its actor ("Link Actor Data") can't be destroyed by damage: its Hit Points are the
> actor's. Traps dropped on the scene are never linked.

## Finding a trap

- **In passing** (passive Perception): a character who comes within the **passive distance**, **in line of sight**, finds the hidden part
  if their passive score reaches the DC. The whole table sees a card "X notices something", a text over the token, and hears a sound; the
  details are whispered to the player.
- **By searching**: right-click your own token → **"Search the surroundings"**. Out of combat, the search takes **10 s** (a gauge over the
  token, seen by all; moving interrupts it), then the GM rolls the dice in secret. **There is always a roll, even with nothing to find**:
  players can't tell. In combat, it costs the action. One minute separates two searches by the same character.
- **Spotted**: the trap's token appears, and the players see **one single red outline** around all the squares to avoid, at all times (in
  combat too). The GM keeps one colour per part (trigger in red, effect area in orange). The engine's path **avoids** a spotted trigger. A
  spotted trap is only drawn when it is in the player's view.

> The same system finds **secret doors** — in a wall's window, **"DAS · Hidden"** section (a secret door becomes an ordinary door once
> found; a hidden wall stops blocking sight) — and containers' **hiding places**.

## Disarming

- Right-click the spotted trap (its token, its square, the chest, the door) → **"Disarm the trap"**. The character first walks up to it if
  too far.
- The player confirms, then disarming takes **5 s** (gauge over the token, tool sounds; moving interrupts it), then their thieves' tools
  check is rolled.
- The result waits for the 3D dice: success, failure, or **set off** if the failure makes the trap go off. The whole table sees it (card,
  text over the token) and hears it.

![The disarm gauge over the token](images/en/desamorcage.webp)

## When it goes off

The trap strikes **at once**, in a combat as out of one, and the engine resolves the save or the attack against each creature in the
area. No combat starts, the game is not paused, the turn order is not touched.

**The chat card**: the GM reads the whole trap in it. The players only see the door's or the chest's name (else "Trap"), or the trap's
real name if they had already spotted it, the roll asked of them and the damage, never the description nor the DCs.

**Set off by hand** ("Set off the trap", in the GM menu below), it strikes at once too, with no window:

- a zone: the creatures **in the area at that moment**. Nobody? The trap goes off all the same, and the chat says so;
- its attack's own area (a cone, a line): the GM **aims**, unless the shot already has a direction;
- only whoever sets it off: the creatures the GM has **targeted**, else the creature the GM **clicks** (right click or Escape: give up, the
  trap stays armed).

**Alt + click** on "Set off the trap" gives the trap's attack roll Advantage, **Ctrl + click** Disadvantage.

## The GM menu

Right-click (GM) a trap — its token, its square, its door, its chest — even hidden:

- **Set off the trap** — fire it by hand;
- **Rearm the trap** — armed, no longer disarmed, repaired, hidden again;
- **Disarm without a roll**;
- **Destroy the trap**;
- **Show to the players** / **Hide from the players**;
- **Put out of play** / **Put back in play** — the whole trap is gone for the players and never goes off;
- **Unlock (to move it)** / **Lock in place**;
- **Orient the shot…** — only when the trap's attack has an area of its own;
- **Trap settings**;
- **Delete the trap** — a private message lets you restore it for 10 minutes.

Destroying, locking and orienting are for trap tokens only.

A **trap token** has one state at a time, with its icon: hidden, spotted, gone off, disarmed, destroyed or out of play. It is changed in this
menu, among the states of the token's HUD, or in the basic settings of its window. On the GM's side, stripes cross a trap out of play, a
closed eye goes with the icon of a trap disarmed before anyone saw it, and a crossed-out picture marks "No image for the players".
A damaged destructible trap cracks in front of everyone; only the GM reads the Hit Points it has left.

## Good to know

- A trap only goes off with a **character**: the GM opening a chest with no token selected sets nothing off.
- "After a delay" re-arming counts in **world time**: you need a running clock (a calendar module, or DAS · Core's real-time clock).
- Trap tokens are drawn at 80 % of their square ("Size of placed objects" setting); the trigger still covers the whole squares.
