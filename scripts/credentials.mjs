import { MODULE_ID, SETTINGS } from "./constants.mjs";

// Credentials are stored CLIENT-scope so they stay on the GM's machine and
// are never synced to the world db. Dependent modules should call
// requestCredential(providerId) instead of rolling their own storage.

function settingKey(providerId) {
  return `${SETTINGS.CREDENTIALS_PREFIX}${providerId}`;
}

export function registerCredentialSetting(providerId) {
  const key = settingKey(providerId);
  if (game.settings.settings.has(`${MODULE_ID}.${key}`)) return;
  game.settings.register(MODULE_ID, key, {
    scope: "client",
    config: false,
    type: String,
    default: ""
  });
}

export function getCredential(providerId) {
  const key = settingKey(providerId);
  if (!game.settings.settings.has(`${MODULE_ID}.${key}`)) registerCredentialSetting(providerId);
  return game.settings.get(MODULE_ID, key) || null;
}

export async function setCredential(providerId, value) {
  registerCredentialSetting(providerId);
  await game.settings.set(MODULE_ID, settingKey(providerId), value ?? "");
}

// Prompts the GM for a missing credential. Returns the credential string or
// null if dismissed. GM-only — other clients get a warning and null.
export async function requestCredential(providerId, { label } = {}) {
  if (!game.user.isGM) {
    ui.notifications?.warn(game.i18n.localize("PUZZLE_FORGE.credentials.gmOnly"));
    return null;
  }
  const existing = getCredential(providerId);
  if (existing) return existing;

  const { CredentialPrompt } = await import("./apps/credential-prompt.mjs");
  return CredentialPrompt.prompt({ providerId, label });
}
