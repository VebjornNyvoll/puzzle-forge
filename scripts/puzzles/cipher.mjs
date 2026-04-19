import { MODULE_ID, API_VERSION } from "../constants.mjs";
import { fuzzyMatch, normalise } from "../fuzzy.mjs";

// Simple classical ciphers. The *config* stores the plaintext (the answer)
// and the encoding used; the player sees the ciphertext and types the
// decrypted plaintext.

const ALPHA = "abcdefghijklmnopqrstuvwxyz";

function caesar(text, shift) {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const upper = ch >= "A" && ch <= "Z";
    const i = ALPHA.indexOf(ch.toLowerCase());
    const out = ALPHA[(i + s) % 26];
    return upper ? out.toUpperCase() : out;
  });
}

function atbash(text) {
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const upper = ch >= "A" && ch <= "Z";
    const i = ALPHA.indexOf(ch.toLowerCase());
    const out = ALPHA[25 - i];
    return upper ? out.toUpperCase() : out;
  });
}

function substitution(text, keyAlphabet) {
  const key = keyAlphabet.toLowerCase();
  if (key.length !== 26 || new Set(key).size !== 26) {
    throw new Error(`${MODULE_ID}: substitution cipher requires a 26-char unique key alphabet`);
  }
  return text.replace(/[a-zA-Z]/g, (ch) => {
    const upper = ch >= "A" && ch <= "Z";
    const i = ALPHA.indexOf(ch.toLowerCase());
    const out = key[i];
    return upper ? out.toUpperCase() : out;
  });
}

function encodeFor(config) {
  const { mode = "caesar", shift = 3, keyAlphabet, plaintext = "" } = config;
  if (mode === "atbash") return atbash(plaintext);
  if (mode === "substitution") return substitution(plaintext, keyAlphabet || shuffledAlphabet(42));
  return caesar(plaintext, shift);
}

function shuffledAlphabet(seed) {
  const arr = ALPHA.split("");
  // xorshift for deterministic reroll given the seed
  let x = seed || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0;
    const j = x % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}

const SAMPLE_PHRASES = [
  "meet at the neon gate",
  "trust no one in night city",
  "the key is hidden in plain sight",
  "beware the ghost in the machine",
  "follow the trail of broken chrome",
  "the password is firewall",
  "the door opens at midnight",
  "she walks among the dead"
];

export const cipherType = {
  id: "cipher",
  label: "Cipher",
  apiVersion: API_VERSION,

  defaults() {
    return {
      plaintext: "meet me at the neon bar",
      mode: "caesar",
      shift: 3,
      keyAlphabet: "",
      hint: "",
      caseSensitive: false,
      tolerance: 1
    };
  },

  async randomize({ difficulty = "normal", current = {} } = {}) {
    const phrase = SAMPLE_PHRASES[Math.floor(Math.random() * SAMPLE_PHRASES.length)];
    const mode = difficulty === "hard" ? "substitution" : (difficulty === "easy" ? "caesar" : (Math.random() < 0.5 ? "caesar" : "atbash"));
    const shift = 1 + Math.floor(Math.random() * 25);
    const keyAlphabet = mode === "substitution" ? shuffledAlphabet(Math.floor(Math.random() * 1e9) + 1) : "";
    return {
      ...current,
      plaintext: phrase,
      mode,
      shift,
      keyAlphabet,
      hint: mode === "caesar" ? `A Caesar cipher (shift ${shift}).` : mode === "atbash" ? "An Atbash cipher (A↔Z, B↔Y, …)." : "A monoalphabetic substitution cipher."
    };
  },

  validate({ config, attempt }) {
    const tolerance = Number.isFinite(config.tolerance) ? config.tolerance : 1;
    const result = fuzzyMatch(attempt, [config.plaintext], tolerance);
    return {
      solved: result.match,
      feedback: result.match ? null : (result.distance <= tolerance + 2 ? "close" : "wrong")
    };
  },

  describeAttempt(attempt) {
    return `"${String(attempt).slice(0, 80)}"`;
  },

  // Derived view-model for templates. Keeps the template simple.
  playerContext(instance) {
    try {
      return {
        ciphertext: encodeFor(instance.config),
        hint: instance.config.hint ?? "",
        mode: instance.config.mode ?? "caesar"
      };
    } catch (e) {
      return { ciphertext: "", hint: instance.config.hint ?? "", error: e.message };
    }
  },

  gmForm: {
    template: `modules/${MODULE_ID}/templates/puzzles/cipher-gm.hbs`,
    // Convert a flat FormData object into a config object. Called by the
    // GM Forge app's generic save pipeline.
    toConfig(formData) {
      return {
        plaintext: formData.plaintext ?? "",
        mode: formData.mode ?? "caesar",
        shift: Number(formData.shift) || 0,
        keyAlphabet: (formData.keyAlphabet ?? "").toLowerCase(),
        hint: formData.hint ?? "",
        tolerance: Number(formData.tolerance) || 0
      };
    }
  },

  playerView: {
    template: `modules/${MODULE_ID}/templates/puzzles/cipher-player.hbs`,
    readAttempt(form) {
      return form.elements.answer?.value ?? "";
    }
  }
};

export function _preview(config) { return encodeFor(config); }
export { normalise };
