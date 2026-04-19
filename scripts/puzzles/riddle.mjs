import { MODULE_ID, API_VERSION } from "../constants.mjs";
import { fuzzyMatch } from "../fuzzy.mjs";

// Freeform text prompt with a list of accepted answers and a hint ladder.
// Hints are authored at the *instance* level (not on the type config) so the
// GM can release them at pace from the Dock.

const SAMPLE_RIDDLES = [
  { prompt: "I speak without a mouth and hear without ears. I have no body, but I come alive with the wind. What am I?", answers: ["echo", "an echo"] },
  { prompt: "The more of me you take, the more you leave behind. What am I?", answers: ["footsteps", "footprints", "steps"] },
  { prompt: "What has keys but can't open locks?", answers: ["keyboard", "a keyboard", "piano", "a piano"] },
  { prompt: "I'm tall when I'm young and short when I'm old. What am I?", answers: ["candle", "a candle"] }
];

export const riddleType = {
  id: "riddle",
  label: "Riddle",
  apiVersion: API_VERSION,

  defaults() {
    return {
      prompt: "I speak without a mouth and hear without ears. What am I?",
      answers: ["echo", "an echo"],
      tolerance: 1,
      hint: ""
    };
  },

  async randomize({ current = {} } = {}) {
    const r = SAMPLE_RIDDLES[Math.floor(Math.random() * SAMPLE_RIDDLES.length)];
    return { ...current, prompt: r.prompt, answers: [...r.answers] };
  },

  validate({ config, attempt }) {
    const answers = Array.isArray(config.answers) && config.answers.length ? config.answers : [];
    if (!answers.length) return { solved: false, feedback: "notConfigured" };
    const tolerance = Number.isFinite(config.tolerance) ? config.tolerance : 1;
    const res = fuzzyMatch(attempt, answers, tolerance);
    return {
      solved: res.match,
      feedback: res.match ? null : (res.distance <= tolerance + 2 ? "close" : "wrong")
    };
  },

  describeAttempt(attempt) { return `"${String(attempt).slice(0, 80)}"`; },

  playerContext(instance) {
    return { prompt: instance.config.prompt ?? "", hint: instance.config.hint ?? "" };
  },

  gmForm: {
    template: `modules/${MODULE_ID}/templates/puzzles/riddle-gm.hbs`,
    toConfig(formData) {
      const answers = String(formData.answers ?? "")
        .split(/\r?\n|,/)
        .map(s => s.trim())
        .filter(Boolean);
      return {
        prompt: formData.prompt ?? "",
        answers,
        tolerance: Number(formData.tolerance) || 0,
        hint: formData.hint ?? ""
      };
    }
  },

  playerView: {
    template: `modules/${MODULE_ID}/templates/puzzles/riddle-player.hbs`,
    readAttempt(form) {
      return form.elements.answer?.value ?? "";
    }
  }
};
