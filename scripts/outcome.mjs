import { MODULE_ID, HOOKS } from "./constants.mjs";
import { getPuzzleType } from "./registry.mjs";
import { getInstance, updateInstance, getPlayerState, setPlayerState } from "./puzzle-instance.mjs";

// Attempts, solves, failures, hint releases, aborts. Everything that mutates
// instance state and fanouts to hooks / chat cards / macros goes through here
// so side-effects live in one place and stay easy to reason about.

const ATTEMPT_LOG_MAX = 50;

export async function recordAttempt({ instanceId, userId, attempt }) {
  const found = await getInstance(instanceId);
  if (!found) return { error: "notFound" };
  const type = getPuzzleType(found.instance.typeId);
  if (!type) return { error: "unknownType" };
  if (isTerminal(found.instance, userId)) return { error: "alreadyResolved" };

  const state = getPlayerState(found.instance, userId);
  const result = await type.validate({ config: found.instance.config, attempt, state, instance: found.instance, userId });

  const logEntry = {
    userId,
    userName: game.users.get(userId)?.name ?? userId,
    at: Date.now(),
    attempt: type.describeAttempt ? type.describeAttempt(attempt) : String(attempt).slice(0, 120),
    solved: !!result.solved,
    feedback: result.feedback ?? null
  };

  const updated = await updateInstance(instanceId, (inst) => {
    const s = getPlayerState(inst, userId);
    const attempts = (s.attempts ?? 0) + 1;
    const log = [...(s.attemptLog ?? []), logEntry].slice(-ATTEMPT_LOG_MAX);
    setPlayerState(inst, userId, { ...s, attempts, attemptLog: log, lastAttempt: logEntry });

    if (result.stateUpdate) setPlayerState(inst, userId, { ...getPlayerState(inst, userId), ...result.stateUpdate });

    if (result.solved) {
      setPlayerState(inst, userId, { ...getPlayerState(inst, userId), solved: true });
      if (!inst.solvedAt) inst.solvedAt = Date.now();
    } else if (inst.maxAttempts && attempts >= inst.maxAttempts) {
      setPlayerState(inst, userId, { ...getPlayerState(inst, userId), failed: true });
      if (!inst.failedAt) inst.failedAt = Date.now();
    }
    return inst;
  });

  Hooks.callAll(HOOKS.ATTEMPTED, { instance: updated, userId, attempt: logEntry, result });

  const newState = getPlayerState(updated, userId);
  if (newState.solved) await onSolve({ instance: updated, userId, attempt: logEntry });
  else if (newState.failed) await onFail({ instance: updated, userId, attempt: logEntry });

  return { solved: !!newState.solved, failed: !!newState.failed, feedback: result.feedback ?? null };
}

function isTerminal(instance, userId) {
  const state = getPlayerState(instance, userId);
  return !!(state.solved || state.failed || instance.abortedAt);
}

async function onSolve({ instance, userId, attempt }) {
  Hooks.callAll(HOOKS.SOLVED, { instance, userId, attempt });
  await postOutcomeChat(instance, userId, true);
  await runAttachedMacro(instance.onSolveMacroId, { instance, userId, attempt });
}

async function onFail({ instance, userId, attempt }) {
  Hooks.callAll(HOOKS.FAILED, { instance, userId, attempt });
  await postOutcomeChat(instance, userId, false);
  await runAttachedMacro(instance.onFailMacroId, { instance, userId, attempt });
}

async function postOutcomeChat(instance, userId, solved) {
  const user = game.users.get(userId);
  const content = await renderTemplate(`modules/${MODULE_ID}/templates/chat-card-outcome.hbs`, {
    instance,
    userName: user?.name ?? userId,
    solved,
    label: solved ? game.i18n.localize("PUZZLE_FORGE.outcome.solved") : game.i18n.localize("PUZZLE_FORGE.outcome.failed")
  });
  await ChatMessage.create({
    content,
    speaker: { alias: game.i18n.localize("PUZZLE_FORGE.moduleTitle") },
    flags: { [MODULE_ID]: { instanceId: instance.id, kind: "outcome", solved } }
  });
}

async function runAttachedMacro(macroId, context) {
  if (!macroId) return;
  const macro = game.macros.get(macroId);
  if (!macro) return;
  try {
    await macro.execute({ puzzleForge: context });
  } catch (e) {
    console.error(`${MODULE_ID} | attached macro "${macro.name}" threw`, e);
  }
}

export async function grantHint({ instanceId, userId = null }) {
  const found = await getInstance(instanceId);
  if (!found) return false;
  const updated = await updateInstance(instanceId, (inst) => {
    const target = userId ?? "__shared__";
    if (inst.solveMode === "collaborative") {
      const s = inst.sharedState ?? {};
      inst.sharedState = { ...s, hintsRevealed: Math.min((s.hintsRevealed ?? 0) + 1, inst.hints?.length ?? 0) };
    } else if (userId) {
      const s = inst.perPlayerState?.[userId] ?? {};
      inst.perPlayerState = { ...(inst.perPlayerState ?? {}) };
      inst.perPlayerState[userId] = { ...s, hintsRevealed: Math.min((s.hintsRevealed ?? 0) + 1, inst.hints?.length ?? 0) };
    } else {
      // bulk: everyone participating gets a hint tick
      inst.perPlayerState = { ...(inst.perPlayerState ?? {}) };
      for (const uid of inst.participants ?? []) {
        const s = inst.perPlayerState[uid] ?? {};
        inst.perPlayerState[uid] = { ...s, hintsRevealed: Math.min((s.hintsRevealed ?? 0) + 1, inst.hints?.length ?? 0) };
      }
    }
    return inst;
  });
  Hooks.callAll(HOOKS.HINT_GRANTED, { instance: updated, userId });
  return true;
}

export async function forceSolve({ instanceId, userId = null }) {
  const found = await getInstance(instanceId);
  if (!found) return false;
  const updated = await updateInstance(instanceId, (inst) => {
    if (inst.solveMode === "collaborative" || !userId) {
      inst.sharedState = { ...(inst.sharedState ?? {}), solved: true };
      for (const uid of inst.participants ?? []) {
        inst.perPlayerState ??= {};
        inst.perPlayerState[uid] = { ...(inst.perPlayerState[uid] ?? {}), solved: true };
      }
    } else {
      inst.perPlayerState ??= {};
      inst.perPlayerState[userId] = { ...(inst.perPlayerState[userId] ?? {}), solved: true };
    }
    inst.solvedAt = inst.solvedAt ?? Date.now();
    return inst;
  });
  Hooks.callAll(HOOKS.SOLVED, { instance: updated, userId, attempt: { forced: true } });
  await runAttachedMacro(updated.onSolveMacroId, { instance: updated, userId, forced: true });
  return true;
}

export async function abort({ instanceId, reason = null }) {
  const updated = await updateInstance(instanceId, (inst) => {
    inst.abortedAt = Date.now();
    inst.abortReason = reason;
    return inst;
  });
  Hooks.callAll(HOOKS.ABORTED, { instance: updated, reason });
  return true;
}

export async function markDeployed(instanceId, participants) {
  const updated = await updateInstance(instanceId, (inst) => {
    inst.participants = Array.from(new Set([...(inst.participants ?? []), ...participants]));
    inst.deployedAt = inst.deployedAt ?? Date.now();
    return inst;
  });
  Hooks.callAll(HOOKS.DEPLOYED, { instance: updated, participants });
  return updated;
}
