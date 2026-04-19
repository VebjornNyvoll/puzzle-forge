import { MODULE_ID, SOLVE_MODE } from "../constants.mjs";
import { getApplicationV2 } from "../compat/index.mjs";
import { listPuzzleTypes, getPuzzleType, generatorsFor } from "../registry.mjs";
import { createInstance, updateInstance, getInstance } from "../puzzle-instance.mjs";
import { deploy } from "../deploy.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = getApplicationV2();

// The GM's main creation dialog. Type picker + config form on the left,
// live player-view preview on the right, plus deploy controls.

export class GmForge extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "puzzle-forge-gm",
    tag: "div",
    classes: ["puzzle-forge", "puzzle-forge-gm"],
    window: {
      title: "PUZZLE_FORGE.forge.title",
      icon: "fas fa-puzzle-piece",
      resizable: true
    },
    position: { width: 860, height: 640 },
    actions: {
      pickType: GmForge._onPickType,
      randomize: GmForge._onRandomize,
      runGenerator: GmForge._onRunGenerator,
      saveConfig: GmForge._onSaveConfig,
      deployAll: GmForge._onDeployAll,
      deployPlayers: GmForge._onDeployPlayers,
      deployToken: GmForge._onDeployToken,
      deployChatOnly: GmForge._onDeployChatOnly,
      pickOnSolve: GmForge._onPickOnSolve,
      pickOnFail: GmForge._onPickOnFail,
      addHint: GmForge._onAddHint,
      removeHint: GmForge._onRemoveHint,
      toggleCollab: GmForge._onToggleCollab
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/gm-forge.hbs` }
  };

  constructor({ preset = null, instanceId = null } = {}) {
    super();
    this.selectedTypeId = preset?.typeId ?? listPuzzleTypes()[0]?.id ?? null;
    this.currentConfig = preset?.config ?? (this.selectedTypeId ? getPuzzleType(this.selectedTypeId).defaults?.() ?? {} : {});
    this.currentName = preset?.name ?? "";
    this.maxAttempts = preset?.maxAttempts ?? null;
    this.solveMode = preset?.solveMode ?? SOLVE_MODE.PER_PLAYER;
    this.hints = Array.isArray(preset?.hints) ? [...preset.hints] : [];
    this.onSolveMacroId = preset?.onSolveMacroId ?? null;
    this.onFailMacroId = preset?.onFailMacroId ?? null;
    this.pendingGeneration = false;
    this.difficulty = "normal";
    this.savedInstanceId = instanceId;
    this._hydrated = !instanceId;
  }

  async _hydrateFromSaved() {
    if (this._hydrated || !this.savedInstanceId) return;
    const found = await getInstance(this.savedInstanceId);
    if (found) {
      const inst = found.instance;
      this.selectedTypeId = inst.typeId;
      this.currentConfig = foundry.utils.deepClone(inst.config ?? {});
      this.currentName = inst.name ?? "";
      this.maxAttempts = inst.maxAttempts ?? null;
      this.solveMode = inst.solveMode ?? SOLVE_MODE.PER_PLAYER;
      this.hints = [...(inst.hints ?? [])];
      this.onSolveMacroId = inst.onSolveMacroId ?? null;
      this.onFailMacroId = inst.onFailMacroId ?? null;
    }
    this._hydrated = true;
  }

  async _prepareContext() {
    await this._hydrateFromSaved();
    const type = this.selectedTypeId ? getPuzzleType(this.selectedTypeId) : null;
    const playerCtx = type?.playerContext?.({ config: this.currentConfig, solveMode: this.solveMode, hints: this.hints }) ?? { hint: this.currentConfig?.hint ?? "" };
    const generators = type ? generatorsFor(type.id) : [];

    // Pre-render the type-specific form and player preview so the parent
    // template can drop them in via {{{formHtml}}} / {{{previewHtml}}} —
    // sidesteps having to register every sub-template as a Handlebars
    // partial.
    const renderFn = globalThis.renderTemplate ?? foundry.applications.handlebars?.renderTemplate;
    let formHtml = "";
    let previewHtml = "";
    if (type) {
      const previewCtx = { instance: { id: "__preview__", config: this.currentConfig, hints: this.hints, perPlayerState: {}, sharedState: {} }, state: {}, playerContext: playerCtx, visibleHints: [], preview: true, terminal: false };
      try {
        if (type.gmForm?.template) formHtml = await renderFn(type.gmForm.template, { config: this.currentConfig, difficulty: this.difficulty });
        if (type.playerView?.template) previewHtml = await renderFn(type.playerView.template, previewCtx);
      } catch (e) {
        console.error(`${MODULE_ID} | forge preview render failed`, e);
      }
    }

    return {
      types: listPuzzleTypes().map(t => ({ id: t.id, label: t.label, selected: t.id === this.selectedTypeId })),
      selectedType: type ? { id: type.id, label: type.label } : null,
      formHtml,
      previewHtml,
      config: this.currentConfig,
      name: this.currentName,
      maxAttempts: this.maxAttempts ?? "",
      solveMode: this.solveMode,
      collaborative: this.solveMode === SOLVE_MODE.COLLABORATIVE,
      hints: this.hints,
      macros: game.macros.contents.map(m => ({ id: m.id, name: m.name, selectedOnSolve: m.id === this.onSolveMacroId, selectedOnFail: m.id === this.onFailMacroId })),
      onSolveMacroId: this.onSolveMacroId,
      onSolveMacroName: this.onSolveMacroId ? game.macros.get(this.onSolveMacroId)?.name : null,
      onFailMacroId: this.onFailMacroId,
      onFailMacroName: this.onFailMacroId ? game.macros.get(this.onFailMacroId)?.name : null,
      difficulty: this.difficulty,
      pendingGeneration: this.pendingGeneration,
      generators: generators.map(g => ({ id: g.id, label: g.label ?? g.id, estimatedCost: g.estimatedCost?.({ config: this.currentConfig }) ?? null })),
      playerContext: playerCtx,
      savedInstanceId: this.savedInstanceId
    };
  }

  _onRender(_ctx, _opts) {
    this.element.querySelectorAll("[data-field]")?.forEach(el => {
      el.addEventListener("change", this._onFieldChange.bind(this));
      el.addEventListener("input", this._onFieldChange.bind(this));
    });
    // Live preview re-renders the whole form; restore focus + caret so
    // typing stays uninterrupted.
    if (this._focusRestore) {
      const el = this.element.querySelector(`[data-field="${this._focusRestore.field}"]`);
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === "function" && this._focusRestore.selectionStart != null) {
          try { el.setSelectionRange(this._focusRestore.selectionStart, this._focusRestore.selectionEnd ?? this._focusRestore.selectionStart); } catch { /* not a text input */ }
        }
      }
      this._focusRestore = null;
    }
  }

  _onFieldChange(event) {
    const el = event.currentTarget;
    const field = el.dataset.field;
    if (!field) return;
    const value = el.type === "checkbox" ? el.checked : el.value;
    if (field === "name") { this.currentName = value; return; }
    if (field === "maxAttempts") { this.maxAttempts = value === "" ? null : Number(value) || null; return; }
    if (field === "difficulty") { this.difficulty = value; return; }
    if (field === "onSolveMacroId") { this.onSolveMacroId = value || null; return; }
    if (field === "onFailMacroId") { this.onFailMacroId = value || null; return; }
    if (field.startsWith("config.")) {
      const key = field.slice("config.".length);
      this.currentConfig = { ...this.currentConfig, [key]: value };
      this._debouncedPreview();
      return;
    }
    if (field.startsWith("hint.")) {
      const [, indexStr, subkey] = field.split(".");
      const i = Number(indexStr);
      if (!this.hints[i]) this.hints[i] = { label: "", text: "" };
      this.hints[i][subkey] = value;
      return;
    }
  }

  _debouncedPreview() {
    clearTimeout(this._previewTimer);
    this._previewTimer = setTimeout(() => {
      const active = document.activeElement;
      if (active?.dataset?.field) {
        this._focusRestore = {
          field: active.dataset.field,
          selectionStart: active.selectionStart ?? null,
          selectionEnd: active.selectionEnd ?? null
        };
      }
      this.render(false);
    }, 220);
  }

  static async _onPickType(_ev, target) {
    const typeId = target.dataset.typeId;
    if (!typeId || typeId === this.selectedTypeId) return;
    const type = getPuzzleType(typeId);
    this.selectedTypeId = typeId;
    this.currentConfig = type?.defaults?.() ?? {};
    this.render(false);
  }

  static async _onRandomize() {
    const type = getPuzzleType(this.selectedTypeId);
    if (!type?.randomize) return;
    this.pendingGeneration = true;
    this.render(false);
    try {
      const next = await type.randomize({ difficulty: this.difficulty, current: this.currentConfig });
      this.currentConfig = { ...this.currentConfig, ...next };
    } catch (e) {
      ui.notifications?.error(`${MODULE_ID}: ${e.message}`);
    } finally {
      this.pendingGeneration = false;
      this.render(false);
    }
  }

  static async _onRunGenerator(_ev, target) {
    const genId = target.dataset.generatorId;
    const type = getPuzzleType(this.selectedTypeId);
    const gen = generatorsFor(type?.id ?? "").find(g => g.id === genId);
    if (!gen) return;
    this.pendingGeneration = true;
    this.render(false);
    try {
      const partial = await gen.generate({ config: this.currentConfig, difficulty: this.difficulty, type });
      this.currentConfig = { ...this.currentConfig, ...(partial ?? {}) };
    } catch (e) {
      console.error(`${MODULE_ID} | generator "${genId}" failed`, e);
      ui.notifications?.error(`${MODULE_ID}: ${e.message}`);
    } finally {
      this.pendingGeneration = false;
      this.render(false);
    }
  }

  static async _onAddHint() {
    this.hints.push({ label: `Hint ${this.hints.length + 1}`, text: "" });
    this.render(false);
  }

  static async _onRemoveHint(_ev, target) {
    const i = Number(target.dataset.index);
    if (!Number.isInteger(i)) return;
    this.hints.splice(i, 1);
    this.render(false);
  }

  static async _onToggleCollab(_ev, target) {
    this.solveMode = target.checked ? SOLVE_MODE.COLLABORATIVE : SOLVE_MODE.PER_PLAYER;
  }

  static async _onPickOnSolve() {
    this.onSolveMacroId = await pickMacro(this.onSolveMacroId);
    this.render(false);
  }

  static async _onPickOnFail() {
    this.onFailMacroId = await pickMacro(this.onFailMacroId);
    this.render(false);
  }

  _processedConfig() {
    const type = getPuzzleType(this.selectedTypeId);
    const raw = this.currentConfig;
    if (type?.gmForm?.toConfig) {
      try { return type.gmForm.toConfig(raw); } catch (e) { console.error(`${MODULE_ID} | toConfig threw`, e); }
    }
    return raw;
  }

  async _ensureSaved() {
    const config = this._processedConfig();
    if (this.savedInstanceId) {
      const found = await getInstance(this.savedInstanceId);
      if (found) {
        await updateInstance(this.savedInstanceId, (inst) => {
          inst.name = this.currentName || inst.name;
          inst.config = config;
          inst.solveMode = this.solveMode;
          inst.maxAttempts = this.maxAttempts;
          inst.hints = this.hints;
          inst.onSolveMacroId = this.onSolveMacroId;
          inst.onFailMacroId = this.onFailMacroId;
          return inst;
        });
        return this.savedInstanceId;
      }
    }
    const { instance } = await createInstance({
      typeId: this.selectedTypeId,
      name: this.currentName,
      config,
      solveMode: this.solveMode,
      maxAttempts: this.maxAttempts,
      hints: this.hints,
      onSolveMacroId: this.onSolveMacroId,
      onFailMacroId: this.onFailMacroId
    });
    this.savedInstanceId = instance.id;
    return instance.id;
  }

  static async _onSaveConfig() {
    try {
      await this._ensureSaved();
      ui.notifications?.info(game.i18n.localize("PUZZLE_FORGE.forge.saved"));
      this.render(false);
    } catch (e) {
      ui.notifications?.error(`${MODULE_ID}: ${e.message}`);
    }
  }

  async _deployHelper(targets) {
    try {
      const id = await this._ensureSaved();
      await deploy(id, { targets, chatCard: true });
      ui.notifications?.info(game.i18n.localize("PUZZLE_FORGE.forge.deployed"));
      const { GmDock } = await import("./gm-dock.mjs");
      new GmDock({ instanceId: id }).render(true);
    } catch (e) {
      ui.notifications?.error(`${MODULE_ID}: ${e.message}`);
    }
  }

  static async _onDeployAll() { return this._deployHelper("all"); }
  static async _onDeployToken() { return this._deployHelper("token"); }
  static async _onDeployChatOnly() { return this._deployHelper([]); }
  static async _onDeployPlayers() {
    const chosen = await pickPlayers();
    if (!chosen || chosen.length === 0) return;
    return this._deployHelper(chosen);
  }
}

async function pickMacro(currentId) {
  const { DialogV2 } = foundry.applications.api;
  const options = game.macros.contents
    .map(m => `<option value="${m.id}" ${m.id === currentId ? "selected" : ""}>${m.name}</option>`)
    .join("");
  if (DialogV2?.prompt) {
    return DialogV2.prompt({
      window: { title: game.i18n.localize("PUZZLE_FORGE.forge.pickMacro") },
      content: `<p>${game.i18n.localize("PUZZLE_FORGE.forge.pickMacroHint")}</p>
                <select name="macroId" style="width:100%"><option value="">—</option>${options}</select>`,
      ok: {
        label: game.i18n.localize("PUZZLE_FORGE.common.ok"),
        callback: (_ev, button) => button.form.elements.macroId.value || null
      },
      rejectClose: false
    });
  }
  // Fallback for pre-v13
  return new Promise((resolve) => {
    new Dialog({
      title: game.i18n.localize("PUZZLE_FORGE.forge.pickMacro"),
      content: `<select name="macroId" style="width:100%"><option value="">—</option>${options}</select>`,
      buttons: {
        ok: { label: "OK", callback: html => resolve(html.find("[name=macroId]").val() || null) },
        cancel: { label: "Cancel", callback: () => resolve(currentId) }
      },
      default: "ok"
    }).render(true);
  });
}

async function pickPlayers() {
  const { DialogV2 } = foundry.applications.api;
  const rows = game.users
    .filter(u => u.active && !u.isGM)
    .map(u => `<label style="display:block;"><input type="checkbox" name="user" value="${u.id}"> ${u.name}</label>`)
    .join("");
  if (!rows) {
    ui.notifications?.warn(game.i18n.localize("PUZZLE_FORGE.deploy.noActivePlayers"));
    return [];
  }
  if (DialogV2?.prompt) {
    return DialogV2.prompt({
      window: { title: game.i18n.localize("PUZZLE_FORGE.forge.pickPlayers") },
      content: `<div>${rows}</div>`,
      ok: {
        label: game.i18n.localize("PUZZLE_FORGE.common.deploy"),
        callback: (_ev, button) => Array.from(button.form.elements).filter(e => e.name === "user" && e.checked).map(e => e.value)
      },
      rejectClose: false
    });
  }
  return new Promise((resolve) => {
    new Dialog({
      title: game.i18n.localize("PUZZLE_FORGE.forge.pickPlayers"),
      content: `<div>${rows}</div>`,
      buttons: {
        ok: { label: "Deploy", callback: html => resolve(Array.from(html[0].querySelectorAll("input[name=user]:checked")).map(e => e.value)) },
        cancel: { label: "Cancel", callback: () => resolve([]) }
      },
      default: "ok"
    }).render(true);
  });
}
