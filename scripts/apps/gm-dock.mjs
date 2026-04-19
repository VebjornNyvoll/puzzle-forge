import { MODULE_ID, HOOKS } from "../constants.mjs";
import { getApplicationV2 } from "../compat/index.mjs";
import { getInstance } from "../puzzle-instance.mjs";
import { grantHint, forceSolve, abort } from "../outcome.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = getApplicationV2();

// Small floating GM-side monitor for an active puzzle instance. Shows the
// attempt log per participant, lets the GM grant the next hint, force a
// solve, or abort the puzzle.

export class GmDock extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "puzzle-forge-dock",
    tag: "div",
    classes: ["puzzle-forge", "puzzle-forge-dock"],
    window: { title: "PUZZLE_FORGE.dock.title", icon: "fas fa-eye", resizable: true },
    position: { width: 420, height: "auto" },
    actions: {
      grantHint: GmDock._onGrantHint,
      grantHintAll: GmDock._onGrantHintAll,
      forceSolve: GmDock._onForceSolve,
      forceSolveUser: GmDock._onForceSolveUser,
      abort: GmDock._onAbort,
      reopenForge: GmDock._onReopenForge
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/gm-dock.hbs` }
  };

  constructor({ instanceId } = {}) {
    super();
    this.instanceId = instanceId;
    this._wireListeners();
  }

  _wireListeners() {
    const refresh = () => { if (this.rendered) this.render(false); };
    for (const hook of [HOOKS.ATTEMPTED, HOOKS.SOLVED, HOOKS.FAILED, HOOKS.ABORTED, HOOKS.HINT_GRANTED, HOOKS.DEPLOYED]) {
      const id = Hooks.on(hook, (data) => { if (data?.instance?.id === this.instanceId) refresh(); });
      this._hookIds ??= [];
      this._hookIds.push({ hook, id });
    }
  }

  async close(options) {
    for (const { hook, id } of this._hookIds ?? []) Hooks.off(hook, id);
    this._hookIds = [];
    return super.close(options);
  }

  async _prepareContext() {
    const found = await getInstance(this.instanceId);
    if (!found) return { error: "notFound" };
    const { instance } = found;
    const participantRows = (instance.participants ?? []).map(uid => {
      const user = game.users.get(uid);
      const state = instance.solveMode === "collaborative" ? (instance.sharedState ?? {}) : (instance.perPlayerState?.[uid] ?? {});
      return {
        userId: uid,
        name: user?.name ?? uid,
        solved: !!state.solved,
        failed: !!state.failed,
        attempts: state.attempts ?? 0,
        hintsRevealed: state.hintsRevealed ?? 0,
        lastAttempt: state.lastAttempt ?? null,
        log: state.attemptLog ?? []
      };
    });

    return {
      instance,
      participantRows,
      collaborative: instance.solveMode === "collaborative",
      totalHints: instance.hints?.length ?? 0,
      terminal: !!(instance.abortedAt || ((instance.solveMode === "collaborative" ? instance.sharedState?.solved : participantRows.every(r => r.solved || r.failed)) && participantRows.length > 0))
    };
  }

  static async _onGrantHint(_ev, target) {
    const userId = target.dataset.userId ?? null;
    await grantHint({ instanceId: this.instanceId, userId });
  }

  static async _onGrantHintAll() {
    await grantHint({ instanceId: this.instanceId, userId: null });
  }

  static async _onForceSolve() {
    await forceSolve({ instanceId: this.instanceId });
  }

  static async _onForceSolveUser(_ev, target) {
    await forceSolve({ instanceId: this.instanceId, userId: target.dataset.userId });
  }

  static async _onAbort() {
    const { DialogV2 } = foundry.applications.api;
    let confirmed = true;
    if (DialogV2?.confirm) {
      confirmed = await DialogV2.confirm({
        window: { title: game.i18n.localize("PUZZLE_FORGE.dock.abort") },
        content: `<p>${game.i18n.localize("PUZZLE_FORGE.dock.abortConfirm")}</p>`,
        rejectClose: false, modal: true
      });
    }
    if (confirmed) await abort({ instanceId: this.instanceId });
  }

  static async _onReopenForge() {
    const { GmForge } = await import("./gm-forge.mjs");
    new GmForge({ instanceId: this.instanceId }).render(true);
  }
}
