import { MODULE_ID, API_VERSION, HOOKS } from "./constants.mjs";
import {
  registerPuzzleType,
  registerSkin,
  registerContentPack,
  registerGenerator,
  getPuzzleType,
  listPuzzleTypes,
  listContentPacks,
  skinsFor,
  generatorsFor,
  _debugDump
} from "./registry.mjs";
import {
  createInstance,
  getInstance,
  listInstances,
  deleteInstance
} from "./puzzle-instance.mjs";
import { markDeployed, grantHint, forceSolve, abort, recordAttempt } from "./outcome.mjs";
import { requestCredential, getCredential, setCredential } from "./credentials.mjs";

// Public API. This is the contract dependent modules rely on — add, never
// remove, within a major. If a signature must change, ship the new name and
// keep the old one aliased for one major cycle.

export function buildApi() {
  return {
    VERSION: API_VERSION,
    MODULE_ID,
    hooks: { ...HOOKS },

    // Registration
    registerPuzzleType,
    registerSkin,
    registerContentPack,
    registerGenerator,

    // Lookups
    getPuzzleType,
    listPuzzleTypes,
    listContentPacks,
    skinsFor,
    generatorsFor,

    // Instance lifecycle
    async createPuzzle(opts) {
      return createInstance(opts);
    },
    async getPuzzle(instanceId) {
      return getInstance(instanceId);
    },
    async listPuzzles() {
      return listInstances();
    },
    async deletePuzzle(instanceId) {
      return deleteInstance(instanceId);
    },
    async deployPuzzle(instanceId, { targets = "all", chatCard = true } = {}) {
      const { deploy } = await import("./deploy.mjs");
      return deploy(instanceId, { targets, chatCard });
    },
    async abortPuzzle(instanceId, reason = null) {
      return abort({ instanceId, reason });
    },

    // Runtime
    async recordAttempt(opts) {
      return recordAttempt(opts);
    },
    async grantHint(opts) {
      return grantHint(opts);
    },
    async forceSolve(opts) {
      return forceSolve(opts);
    },
    async markDeployed(instanceId, participants) {
      return markDeployed(instanceId, participants);
    },

    // GM UI openers — dependent modules can deep-link into these instead of
    // building their own.
    async openForge(preset = null) {
      const { GmForge } = await import("./apps/gm-forge.mjs");
      const app = new GmForge({ preset });
      app.render(true);
      return app;
    },
    async openSolver(instanceId) {
      const { PlayerSolver } = await import("./apps/player-solver.mjs");
      const app = new PlayerSolver({ instanceId });
      app.render(true);
      return app;
    },
    async openDock(instanceId) {
      const { GmDock } = await import("./apps/gm-dock.mjs");
      const app = new GmDock({ instanceId });
      app.render(true);
      return app;
    },

    // Credentials (for generator modules — AI image gen etc.)
    requestCredential,
    getCredential,
    setCredential,

    // Diagnostics
    _debug: _debugDump
  };
}
