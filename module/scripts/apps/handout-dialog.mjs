/**
 * « Show the ambience image » (lot 2): the GM picks how (on screen, in the chat) and to whom. Decides nothing and sends nothing: it
 * returns the choice, runtime/handout.mjs does the rest.
 */
import { loc } from "../shared.mjs";
import { HANDOUT_MODES } from "../core/handout.mjs";

const isVideo = src => foundry.helpers.media.VideoHelper.hasVideoExtension(src);

/** The picture itself, as HTML (the dialog's preview, the chat card). `attributes` : for a video. */
export function handoutMedia({ src, caption }, attributes="") {
  const esc = foundry.utils.escapeHTML;
  const label = esc(caption || loc("Handout.Untitled"));
  return isVideo(src) ? `<video src="${esc(src)}" aria-label="${label}" ${attributes}></video>` : `<img src="${esc(src)}" alt="${label}">`;
}

/**
 * @param {{ handout: { src: string, caption: string }, mode: string, players: { id: string, name: string }[] }} options
 *   mode: the one ticked at opening ; players: the connected ones.
 * @returns {Promise<{ mode: string, users: string[]|null, self: boolean }|null>}  users: null for everyone ; null when given up.
 */
export async function askHandout({ handout, mode, players }) {
  const esc = foundry.utils.escapeHTML;
  const modes = HANDOUT_MODES.map(m => `<label><input type="radio" name="mode" value="${m}" ${(m === mode) ? "checked" : ""}>
    ${esc(loc((m === "chat") ? "Handout.Chat" : "Handout.Screen"))}</label>`).join("");
  const people = players.map(p => `<label><input type="checkbox" name="player" value="${esc(p.id)}" checked disabled> ${esc(p.name)}</label>`).join("");
  const content = `
    <figure class="dlo-handout-preview">${handoutMedia(handout, "autoplay loop muted")}
      <figcaption>${esc(handout.caption || loc("Handout.Untitled"))}</figcaption></figure>
    <div class="form-group"><label>${esc(loc("Handout.How"))}</label><div class="form-fields">${modes}</div></div>
    <div class="form-group"><label>${esc(loc("Handout.Who"))}</label><div class="form-fields dlo-handout-people">
      <label><input type="checkbox" name="all" checked> ${esc(loc("Handout.Everyone"))}</label>${people}</div></div>
    ${players.length ? "" : `<p class="hint">${esc(loc("Handout.NoPlayers"))}</p>`}
    <div class="form-group" data-screen><label>${esc(loc("Handout.Self"))}</label><input type="checkbox" name="self"></div>`;
  return foundry.applications.api.DialogV2.prompt({
    classes: ["dlo-loot", "das-themed", "dlo-handout-dialog"],
    window: { title: loc("Handout.Title"), icon: "fa-solid fa-image" },
    position: { width: 440 },
    content,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const sync = () => {
        for ( const box of form.querySelectorAll("[name=player]") ) box.disabled = form.elements.all.checked;
        // The GM reads the chat card anyway: « show it to me too » only makes sense on screen.
        form.querySelector("[data-screen]").hidden = form.elements.mode.value === "chat";
      };
      form.addEventListener("change", sync);
      sync();
    },
    ok: {
      label: loc("Handout.Show"),
      icon: "fa-solid fa-eye",
      callback: (event, button) => {
        const form = button.form;
        return { mode: form.elements.mode.value, self: form.elements.self.checked,
          users: form.elements.all.checked ? null : [...form.querySelectorAll("[name=player]:checked")].map(box => box.value) };
      }
    },
    rejectClose: false
  });
}
