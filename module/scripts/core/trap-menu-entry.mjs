/**
 * TRP-238: an entry of the right-click menu that is about a trap. Its category (TRP-115), and its icon in orange: a class of this module on
 * the icon, coloured by its own stylesheet. The text stays the Core's: its public API has no colour for it.
 * @template {{ icon: string, label: string }} E
 * @param {E} entry
 */
export const trapMenuEntry = entry => ({ ...entry, group: "trap", icon: `${entry.icon} dlo-trap-entry` });
