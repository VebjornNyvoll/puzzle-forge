export const MODULE_ID = "puzzle-forge";
export const MODULE_TITLE = "Puzzle Forge";

// Public API version. Consumers pass `apiVersion` on register calls; we accept
// the same MAJOR and warn on MINOR/PATCH mismatch so older integrations keep
// working across Phase-N releases without breaking silently.
export const API_VERSION = "1.0.0";

// Stable identifier used for the dedicated JournalEntry that stores all
// puzzle pages in a world. Looked up by flag, not by name, so a GM can
// rename it freely.
export const ROOT_JOURNAL_FLAG = "rootJournal";

export const FLAG_SCOPE = MODULE_ID;

export const SETTINGS = {
  DEFAULT_COLLABORATIVE: "defaultCollaborative",
  DEBUG: "debug",
  ROOT_JOURNAL_ID: "rootJournalId",
  RUNTIME_STATE: "runtimeState",
  CREDENTIALS_PREFIX: "credentials."
};

export const HOOKS = {
  READY: "puzzleForge.ready",
  DEPLOYED: "puzzleForge.deployed",
  ATTEMPTED: "puzzleForge.attempted",
  SOLVED: "puzzleForge.solved",
  FAILED: "puzzleForge.failed",
  ABORTED: "puzzleForge.aborted",
  HINT_GRANTED: "puzzleForge.hintGranted"
};

export const SOCKET_ACTIONS = {
  ATTEMPT: "attempt",
  STATE_SYNC: "stateSync",
  SOLVED: "solved",
  FAILED: "failed",
  HINT: "hint",
  ABORT: "abort"
};

// Mode flags for per-player vs collaborative solving.
export const SOLVE_MODE = {
  PER_PLAYER: "perPlayer",
  COLLABORATIVE: "collaborative"
};
