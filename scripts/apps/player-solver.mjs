import { MODULE_ID } from "../constants.mjs";
import { getApplicationV2 } from "../compat/index.mjs";
import { getPuzzleType } from "../registry.mjs";
import { getInstance, getPlayerState } from "../puzzle-instance.mjs";
import { emitToGMs, SOCKET_ACTIONS } from "../sockets.mjs";
import { recordAttempt } from "../outcome.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = getApplicationV2();

// Player-facing solver. Renders the puzzle type's playerView template,
// reads the attempt via type.playerView.readAttempt, and routes via the
// GM client (so validation happens with full config visible).

export class PlayerSolver extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "puzzle-forge-solver",
    tag: "form",
    classes: ["puzzle-forge", "puzzle-forge-solver"],
    window: { title: "PUZZLE_FORGE.solver.title", icon: "fas fa-puzzle-piece", resizable: true },
    position: { width: 520, height: "auto" },
    actions: {
      submit: PlayerSolver._onSubmit,
      keypadDigit: PlayerSolver._onKeypadDigit,
      keypadClear: PlayerSolver._onKeypadClear,
      keypadBack: PlayerSolver._onKeypadBack
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/player-solver.hbs` }
  };

  constructor({ instanceId } = {}) {
    super();
    this.instanceId = instanceId;
    this.lastFeedback = null;
    this.submitting = false;
  }

  async _prepareContext() {
    const found = await getInstance(this.instanceId);
    if (!found) return { error: "notFound" };
    const { instance } = found;
    const type = getPuzzleType(instance.typeId);
    if (!type) return { error: "unknownType", instance };
    const state = getPlayerState(instance, game.user.id);
    const hintsRevealed = state.hintsRevealed ?? 0;
    const visibleHints = (instance.hints ?? []).slice(0, hintsRevealed);
    const playerCtx = type.playerContext?.(instance) ?? {};
    const attemptsLeft = instance.maxAttempts ? Math.max(0, instance.maxAttempts - (state.attempts ?? 0)) : null;

    const renderFn = globalThis.renderTemplate ?? foundry.applications.handlebars?.renderTemplate;
    let bodyHtml = "";
    const terminal = !!(state.solved || state.failed || instance.abortedAt);
    try {
      if (type.playerView?.template) {
        bodyHtml = await renderFn(type.playerView.template, {
          instance, state, playerContext: playerCtx, visibleHints, terminal, preview: false
        });
      }
    } catch (e) {
      console.error(`${MODULE_ID} | solver body render failed`, e);
    }

    return {
      error: null,
      moduleId: MODULE_ID,
      instance,
      type: { id: type.id, label: type.label },
      bodyHtml,
      state,
      visibleHints,
      attemptsLeft,
      playerContext: playerCtx,
      lastFeedback: this.lastFeedback,
      submitting: this.submitting,
      terminal,
      title: instance.name ?? type.label
    };
  }

  _onRender() {
    // Auto-focus the first input for fast typing.
    const first = this.element.querySelector("input[name], textarea[name]");
    first?.focus();
  }

  static async _onKeypadDigit(_ev, target) {
    const input = this.element.querySelector("input[name=code]");
    if (!input) return;
    input.value = (input.value + target.dataset.digit).slice(0, 16);
  }

  static async _onKeypadClear() {
    const input = this.element.querySelector("input[name=code]");
    if (input) input.value = "";
  }

  static async _onKeypadBack() {
    const input = this.element.querySelector("input[name=code]");
    if (input) input.value = input.value.slice(0, -1);
  }

  static async _onSubmit(event) {
    event.preventDefault?.();
    if (this.submitting) return;
    const found = await getInstance(this.instanceId);
    if (!found) return;
    const type = getPuzzleType(found.instance.typeId);
    const form = this.element.tagName === "FORM" ? this.element : this.element.querySelector("form") ?? this.element;
    const attempt = type.playerView?.readAttempt?.(form) ?? form.elements.answer?.value ?? "";

    this.submitting = true;
    this.render(false);

    try {
      let result;
      if (game.user.isGM) {
        result = await recordAttempt({ instanceId: this.instanceId, userId: game.user.id, attempt });
      } else {
        // Validate on a GM client so state writes happen with proper perms.
        result = await executeOnGM({ instanceId: this.instanceId, userId: game.user.id, attempt });
      }
      this.lastFeedback = result?.feedback ?? null;
    } catch (e) {
      console.error(`${MODULE_ID} | solver submit failed`, e);
      ui.notifications?.error(`${MODULE_ID}: ${e.message}`);
    } finally {
      this.submitting = false;
      this.render(false);
    }
  }
}

async function executeOnGM(payload) {
  // Prefer socketlib for request/response; fall back to a one-shot listener
  // over raw sockets.
  if (globalThis.socketlib) {
    const s = globalThis.socketlib.modules?.get?.(MODULE_ID) ?? globalThis.socketlib.registerModule(MODULE_ID);
    return s.executeAsGM(SOCKET_ACTIONS.ATTEMPT, payload);
  }
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      game.socket.off(`module.${MODULE_ID}`, handler);
      resolve({ error: "timeout" });
    }, 5000);
    function handler(msg) {
      if (msg?.action === "attemptResponse" && msg.requestId === requestId) {
        clearTimeout(timer);
        game.socket.off(`module.${MODULE_ID}`, handler);
        resolve(msg.result);
      }
    }
    game.socket.on(`module.${MODULE_ID}`, handler);
    emitToGMs(SOCKET_ACTIONS.ATTEMPT, { ...payload, requestId });
  });
}
