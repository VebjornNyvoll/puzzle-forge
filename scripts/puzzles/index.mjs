import { cipherType } from "./cipher.mjs";
import { keypadType } from "./keypad.mjs";
import { riddleType } from "./riddle.mjs";

// Built-ins self-register through the public API — proves the API surface
// is real and not a private back-channel.
export function registerBuiltinPuzzleTypes(api) {
  api.registerPuzzleType(cipherType);
  api.registerPuzzleType(keypadType);
  api.registerPuzzleType(riddleType);
}
