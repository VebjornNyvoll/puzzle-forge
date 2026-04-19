import { MODULE_ID } from "../constants.mjs";
import { setCredential } from "../credentials.mjs";

// Small GM-only dialog for collecting an API key etc. Kept deliberately
// simple; consuming generator modules should document their provider id
// and ideally label in README.

export class CredentialPrompt {
  static async prompt({ providerId, label = null }) {
    const { DialogV2 } = foundry.applications.api;
    const title = game.i18n.format("PUZZLE_FORGE.credentials.promptTitle", { provider: label ?? providerId });
    const body = `
      <p>${game.i18n.format("PUZZLE_FORGE.credentials.promptBody", { provider: label ?? providerId })}</p>
      <input type="password" name="credential" style="width:100%" autocomplete="off" />
      <p class="notes">${game.i18n.localize("PUZZLE_FORGE.credentials.storageNote")}</p>
    `;
    if (DialogV2?.prompt) {
      const val = await DialogV2.prompt({
        window: { title },
        content: body,
        ok: {
          label: game.i18n.localize("PUZZLE_FORGE.common.save"),
          callback: (_ev, button) => button.form.elements.credential?.value?.trim() ?? ""
        },
        rejectClose: false, modal: true
      });
      if (!val) return null;
      await setCredential(providerId, val);
      return val;
    }
    return new Promise((resolve) => {
      new Dialog({
        title,
        content: body,
        buttons: {
          ok: {
            label: "Save",
            callback: async html => {
              const val = html[0].querySelector("input[name=credential]")?.value?.trim() ?? "";
              if (!val) return resolve(null);
              await setCredential(providerId, val);
              resolve(val);
            }
          },
          cancel: { label: "Cancel", callback: () => resolve(null) }
        },
        default: "ok"
      }).render(true);
    });
  }
}
