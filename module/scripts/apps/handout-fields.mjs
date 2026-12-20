/**
 * The « Ambience image » section of an object's settings window (lot 2): the image and its caption, written into
 * `flags.darsh-loot.handout`. As nodes for the core's behavior window (apps/trap-config.mjs), as a ready fieldset for the windows of
 * a door and of a trap token. No « show » button here: showing goes through the right-click menu (runtime/handout.mjs).
 */
import { loc } from "../shared.mjs";
import { HANDOUT_PATH } from "../adapter/handout.mjs";

/** The section, as apps/trap-config.mjs describes its own. */
export const HANDOUT_SECTION = Object.freeze({ key: "Handout", icon: "fa-solid fa-image", paths: [] });

/** The two fields and their present values. They are in no schema: their name is the path of the flag. */
export function handoutFields(raw) {
  const { FilePathField, StringField } = foundry.data.fields;
  return [
    { field: new FilePathField({ categories: ["IMAGE", "VIDEO"], label: loc("Handout.Field.Image"),
      hint: loc("Handout.Field.ImageHint") }, { name: `${HANDOUT_PATH}.src` }), value: raw?.src ?? "" },
    { field: new StringField({ label: loc("Handout.Field.Caption"), hint: loc("Handout.Field.CaptionHint") },
      { name: `${HANDOUT_PATH}.caption` }), value: raw?.caption ?? "" }
  ];
}

/** The section as a fieldset, for a window that is not a region behavior's. */
export function handoutFieldset(raw) {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "dlo-handout-fields";
  const legend = document.createElement("legend");
  legend.textContent = loc("TrapSections.Handout.Legend");
  fieldset.append(legend, ...handoutFields(raw).map(({ field, value }) => field.toFormGroup({}, { value })));
  return fieldset;
}
