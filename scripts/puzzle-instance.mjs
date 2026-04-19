import { MODULE_ID, MODULE_TITLE, FLAG_SCOPE, SETTINGS, SOLVE_MODE } from "./constants.mjs";
import { getPuzzleType } from "./registry.mjs";

// A puzzle instance is a JournalEntryPage under a single "Puzzle Forge"
// JournalEntry created per world. This makes puzzles shareable, exportable,
// compendium-friendly, and world-persistent without adding a new document
// class. Page flags carry the structured state.

// Flag layout on the page:
//   flags.puzzle-forge.instance = {
//     id, typeId, name, config, solveMode,
//     participants: [userId],
//     perPlayerState: { [userId]: { attempts, hintsRevealed, solved, failed } },
//     sharedState:   { attempts, hintsRevealed, solved, failed } (collaborative mode)
//     hints: [{label, text}],             // authored by GM, released progressively
//     maxAttempts: number | null,
//     onSolveMacroId, onFailMacroId,
//     deployedAt, solvedAt, failedAt, abortedAt
//   }

async function getOrCreateRootJournal() {
  const cachedId = game.settings.get(MODULE_ID, SETTINGS.ROOT_JOURNAL_ID);
  if (cachedId) {
    const cached = game.journal.get(cachedId);
    if (cached) return cached;
  }
  const existing = game.journal.find(j => j.getFlag(FLAG_SCOPE, "rootJournal") === true);
  if (existing) {
    await game.settings.set(MODULE_ID, SETTINGS.ROOT_JOURNAL_ID, existing.id);
    return existing;
  }
  if (!game.user.isGM) {
    throw new Error(`${MODULE_ID}: root journal is missing and only a GM can create it.`);
  }
  const journal = await JournalEntry.create({
    name: MODULE_TITLE,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [FLAG_SCOPE]: { rootJournal: true } }
  });
  await game.settings.set(MODULE_ID, SETTINGS.ROOT_JOURNAL_ID, journal.id);
  return journal;
}

function makeEmptyState() {
  return { attempts: 0, hintsRevealed: 0, solved: false, failed: false, lastAttempt: null, attemptLog: [] };
}

export async function createInstance({ typeId, name, config, solveMode, maxAttempts = null, hints = [], onSolveMacroId = null, onFailMacroId = null } = {}) {
  const type = getPuzzleType(typeId);
  if (!type) throw new Error(`${MODULE_ID}: unknown puzzle type "${typeId}"`);
  const journal = await getOrCreateRootJournal();
  const id = foundry.utils.randomID();
  const resolvedMode = solveMode ?? (game.settings.get(MODULE_ID, SETTINGS.DEFAULT_COLLABORATIVE) ? SOLVE_MODE.COLLABORATIVE : SOLVE_MODE.PER_PLAYER);

  const instance = {
    id,
    typeId,
    name: name?.trim() || `${type.label ?? typeId} ${new Date().toISOString().slice(0, 10)}`,
    config: config ?? type.defaults?.() ?? {},
    solveMode: resolvedMode,
    participants: [],
    perPlayerState: {},
    sharedState: makeEmptyState(),
    hints: Array.isArray(hints) ? hints : [],
    maxAttempts,
    onSolveMacroId,
    onFailMacroId,
    deployedAt: null,
    solvedAt: null,
    failedAt: null,
    abortedAt: null,
    createdAt: Date.now()
  };

  const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [{
    name: instance.name,
    type: "text",
    text: { content: `<p><em>Puzzle Forge instance — ${type.label ?? typeId}.</em></p>` },
    flags: { [FLAG_SCOPE]: { instance } }
  }]);
  return { instance, pageId: page.id, journalId: journal.id };
}

export async function getInstance(instanceId) {
  const journal = await getOrCreateRootJournal().catch(() => null);
  if (!journal) return null;
  for (const page of journal.pages) {
    const inst = page.getFlag(FLAG_SCOPE, "instance");
    if (inst?.id === instanceId) return { instance: inst, pageId: page.id, journalId: journal.id, page };
  }
  return null;
}

export async function listInstances() {
  const journal = await getOrCreateRootJournal().catch(() => null);
  if (!journal) return [];
  return journal.pages
    .map(p => p.getFlag(FLAG_SCOPE, "instance"))
    .filter(Boolean)
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export async function updateInstance(instanceId, updater) {
  const found = await getInstance(instanceId);
  if (!found) throw new Error(`${MODULE_ID}: instance "${instanceId}" not found`);
  const next = typeof updater === "function" ? updater(foundry.utils.deepClone(found.instance)) : { ...found.instance, ...updater };
  await found.page.setFlag(FLAG_SCOPE, "instance", next);
  return next;
}

export async function deleteInstance(instanceId) {
  const found = await getInstance(instanceId);
  if (!found) return false;
  await found.page.delete();
  return true;
}

export function getPlayerState(instance, userId) {
  if (instance.solveMode === SOLVE_MODE.COLLABORATIVE) return instance.sharedState ?? makeEmptyState();
  return instance.perPlayerState?.[userId] ?? makeEmptyState();
}

export function setPlayerState(instance, userId, patch) {
  if (instance.solveMode === SOLVE_MODE.COLLABORATIVE) {
    instance.sharedState = { ...(instance.sharedState ?? makeEmptyState()), ...patch };
  } else {
    instance.perPlayerState = { ...(instance.perPlayerState ?? {}) };
    instance.perPlayerState[userId] = { ...(instance.perPlayerState[userId] ?? makeEmptyState()), ...patch };
  }
  return instance;
}

export { makeEmptyState };
