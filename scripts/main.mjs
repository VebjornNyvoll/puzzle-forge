/**
 * Puzzle Forge — entry point.
 *
 * Wires settings, the public API, built-in puzzle types, sockets, scene
 * controls, and chat-card buttons. Everything user-visible funnels through
 * the apps in scripts/apps/; the API in scripts/api.mjs is the only surface
 * dependent modules should reach for.
 */

import { MODULE_ID, SETTINGS, HOOKS, SOCKET_ACTIONS } from "./constants.mjs";
import { buildApi } from "./api.mjs";
import { registerBuiltinPuzzleTypes } from "./puzzles/index.mjs";
import { injectAllSkinStyles } from "./registry.mjs";
import { initSockets, registerSocketHandler } from "./sockets.mjs";
import { recordAttempt } from "./outcome.mjs";

Hooks.once("init", () => {
  // ── Settings ─────────────────────────────────────────────────────────
  game.settings.register(MODULE_ID, SETTINGS.DEFAULT_COLLABORATIVE, {
    name: "PUZZLE_FORGE.settings.defaultCollaborative.name",
    hint: "PUZZLE_FORGE.settings.defaultCollaborative.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, SETTINGS.DEBUG, {
    name: "PUZZLE_FORGE.settings.debug.name",
    hint: "PUZZLE_FORGE.settings.debug.hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  // Internal: cached id of the world's Puzzle Forge JournalEntry.
  game.settings.register(MODULE_ID, SETTINGS.ROOT_JOURNAL_ID, {
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  // Internal: live-session runtime state keyed by instance id for fast reads.
  game.settings.register(MODULE_ID, SETTINGS.RUNTIME_STATE, {
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });

  // ── Public API ───────────────────────────────────────────────────────
  const api = buildApi();
  const module = game.modules.get(MODULE_ID);
  module.api = api;

  registerBuiltinPuzzleTypes(api);

  // Socket handlers — GM validates attempts, everyone reacts to state.
  registerSocketHandler(SOCKET_ACTIONS.ATTEMPT, async (payload) => {
    if (!game.user.isGM) return null;
    const result = await recordAttempt({
      instanceId: payload.instanceId,
      userId: payload.userId,
      attempt: payload.attempt
    });
    if (payload.requestId) {
      game.socket.emit(`module.${MODULE_ID}`, {
        action: "attemptResponse",
        requestId: payload.requestId,
        senderId: game.user.id,
        result
      });
    }
    return result;
  });

  registerSocketHandler(SOCKET_ACTIONS.STATE_SYNC, async ({ instanceId, open } = {}) => {
    if (!instanceId) return;
    if (open && !game.user.isGM) {
      const { PlayerSolver } = await import("./apps/player-solver.mjs");
      new PlayerSolver({ instanceId }).render(true);
    }
  });

  Hooks.callAll(HOOKS.READY, api);
});

Hooks.once("setup", () => {
  injectAllSkinStyles();
});

Hooks.once("ready", () => {
  initSockets();
  if (game.settings.get(MODULE_ID, SETTINGS.DEBUG)) {
    console.log(`${MODULE_ID} | ready`, game.modules.get(MODULE_ID).api._debug());
  }
});

// ── Scene controls ──────────────────────────────────────────────────────
// Drop a "Puzzle Forge" tool into the token controls group. Using the
// existing group rather than creating a new one keeps the control bar tidy
// and matches the dominant convention in the Foundry module ecosystem.
Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user?.isGM) return;
  const tokenControls = Array.isArray(controls)
    ? controls.find(c => c.name === "token")
    : controls?.token;
  if (!tokenControls) return;
  const tool = {
    name: "puzzle-forge",
    title: "PUZZLE_FORGE.sceneControls.openForge",
    icon: "fas fa-puzzle-piece",
    button: true,
    visible: game.user.isGM,
    onClick: async () => {
      const api = game.modules.get(MODULE_ID).api;
      await api.openForge();
    }
  };
  if (Array.isArray(tokenControls.tools)) tokenControls.tools.push(tool);
  else if (tokenControls.tools && typeof tokenControls.tools === "object") tokenControls.tools[tool.name] = tool;
});

// ── Chat card button wiring ─────────────────────────────────────────────
// html may be a jQuery object (v12) or HTMLElement (v13+). Both hook names
// fire depending on Foundry version, so we listen to both and idempotently
// bind only once per button.
function wireSolverButtons(_msg, html) {
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  for (const btn of root.querySelectorAll("[data-pf-open-solver]")) {
    if (btn.dataset.pfBound === "1") continue;
    btn.dataset.pfBound = "1";
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const instanceId = btn.dataset.pfOpenSolver;
      const api = game.modules.get(MODULE_ID).api;
      await api.openSolver(instanceId);
    });
  }
}
Hooks.on("renderChatMessage", wireSolverButtons);
Hooks.on("renderChatMessageHTML", wireSolverButtons);
