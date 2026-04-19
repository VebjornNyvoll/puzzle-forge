import { MODULE_ID, API_VERSION } from "../constants.mjs";

// Classic "enter the code" lock. Player sees a keypad; each attempt is a full
// code submission; the lock hard-fails after maxAttempts.

export const keypadType = {
  id: "keypad",
  label: "Keypad Lock",
  apiVersion: API_VERSION,

  defaults() {
    return {
      code: "2451",
      digitCount: 4,
      hint: "",
      showMismatchFeedback: true
    };
  },

  async randomize({ difficulty = "normal", current = {} } = {}) {
    const digits = difficulty === "easy" ? 3 : difficulty === "hard" ? 6 : (current.digitCount || 4);
    let code = "";
    for (let i = 0; i < digits; i++) code += Math.floor(Math.random() * 10).toString();
    return { ...current, code, digitCount: digits };
  },

  validate({ config, attempt }) {
    const expected = String(config.code ?? "").trim();
    const got = String(attempt ?? "").trim();
    if (got === expected) return { solved: true };
    if (!config.showMismatchFeedback) {
      return { solved: false, feedback: "wrong" };
    }
    // Cluebox: how many digits are in the right position.
    let correctPositions = 0;
    for (let i = 0; i < Math.min(got.length, expected.length); i++) {
      if (got[i] === expected[i]) correctPositions++;
    }
    return {
      solved: false,
      feedback: `${correctPositions}/${expected.length} digits in the right position`
    };
  },

  describeAttempt(attempt) {
    return String(attempt).slice(0, 12);
  },

  playerContext(instance) {
    return {
      digitCount: instance.config.digitCount ?? String(instance.config.code ?? "").length,
      hint: instance.config.hint ?? ""
    };
  },

  gmForm: {
    template: `modules/${MODULE_ID}/templates/puzzles/keypad-gm.hbs`,
    toConfig(formData) {
      const code = String(formData.code ?? "").replace(/\D/g, "");
      return {
        code,
        digitCount: Number(formData.digitCount) || code.length || 4,
        hint: formData.hint ?? "",
        showMismatchFeedback: !!formData.showMismatchFeedback
      };
    }
  },

  playerView: {
    template: `modules/${MODULE_ID}/templates/puzzles/keypad-player.hbs`,
    readAttempt(form) {
      return form.elements.code?.value ?? "";
    }
  }
};
