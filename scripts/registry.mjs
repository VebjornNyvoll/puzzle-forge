import { MODULE_ID, API_VERSION } from "./constants.mjs";
import { checkApiVersion } from "./semver.mjs";

// All registries live here. Same maps are written by the built-in types
// and by dependent modules — there is no private back door.

const types = new Map();
const skins = new Map();
const contentPacks = new Map();
const generators = new Map();

function warn(msg, detail) {
  console.warn(`${MODULE_ID} | ${msg}`, detail ?? "");
}

function err(msg, detail) {
  console.error(`${MODULE_ID} | ${msg}`, detail ?? "");
  throw new Error(`${MODULE_ID}: ${msg}`);
}

function gate(registration, kind) {
  if (!registration?.id) err(`${kind} registration missing "id"`, registration);
  if (!registration.apiVersion) warn(`${kind} "${registration.id}" did not declare apiVersion — assuming ${API_VERSION}`);
  const check = checkApiVersion(registration.apiVersion ?? API_VERSION, API_VERSION);
  if (!check.ok) err(`${kind} "${registration.id}" targets API ${check.consumer}, module is ${check.current} (major mismatch — please upgrade the dependent module)`, check);
  if (check.warn === "consumerAhead") warn(`${kind} "${registration.id}" targets API ${check.consumer}, module is ${check.current}. Some features may not behave as expected.`);
}

// ── Puzzle types ──────────────────────────────────────────────────────────
// Shape: { id, label, defaults, randomize, validate, gmForm, playerView, apiVersion }
// - defaults: () => config   (starting config for a fresh instance)
// - randomize: async ({seed, difficulty, current}) => config  (GM "reroll")
// - validate: ({config, attempt, state}) => {solved, feedback, stateUpdate}
// - gmForm: { template, onRender?, toConfig?(formData)->config }
// - playerView: { template, onRender?, onSubmit?(form, state)->attempt }
export function registerPuzzleType(reg) {
  gate(reg, "puzzleType");
  if (typeof reg.validate !== "function") err(`puzzleType "${reg.id}" requires a validate() function`);
  types.set(reg.id, reg);
}

export function getPuzzleType(id) {
  return types.get(id);
}

export function listPuzzleTypes() {
  return [...types.values()];
}

// ── Skins ─────────────────────────────────────────────────────────────────
// Shape: { id, appliesTo: string[] | "*", styles: string (url), icons?: object, apiVersion }
export function registerSkin(reg) {
  gate(reg, "skin");
  skins.set(reg.id, reg);
  // Inject the skin stylesheet immediately if we're past 'setup'. Earlier
  // registrations are picked up by a link-injection loop during 'setup'.
  if (reg.styles && typeof document !== "undefined") ensureSkinStyle(reg);
}

export function getSkin(id) {
  return skins.get(id);
}

export function skinsFor(typeId) {
  return [...skins.values()].filter(s => s.appliesTo === "*" || (Array.isArray(s.appliesTo) && s.appliesTo.includes(typeId)));
}

function ensureSkinStyle(skin) {
  const attr = `data-puzzle-forge-skin`;
  const existing = document.querySelector(`link[${attr}="${skin.id}"]`);
  if (existing) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = skin.styles;
  link.setAttribute(attr, skin.id);
  document.head.appendChild(link);
}

export function injectAllSkinStyles() {
  for (const skin of skins.values()) if (skin.styles) ensureSkinStyle(skin);
}

// ── Content packs ─────────────────────────────────────────────────────────
// Shape: { id, puzzles: [{ typeId, name, config, tags? }], apiVersion }
export function registerContentPack(reg) {
  gate(reg, "contentPack");
  if (!Array.isArray(reg.puzzles)) err(`contentPack "${reg.id}" requires a puzzles array`);
  contentPacks.set(reg.id, reg);
}

export function getContentPack(id) {
  return contentPacks.get(id);
}

export function listContentPacks() {
  return [...contentPacks.values()];
}

// ── Generators ────────────────────────────────────────────────────────────
// Shape: { id, label, appliesTo: string[] | "*", generate: async (opts)=>partialConfig, estimatedCost?: ({config})=>string, requiresCredential?: string, apiVersion }
export function registerGenerator(reg) {
  gate(reg, "generator");
  if (typeof reg.generate !== "function") err(`generator "${reg.id}" requires a generate() function`);
  generators.set(reg.id, reg);
}

export function getGenerator(id) {
  return generators.get(id);
}

export function generatorsFor(typeId) {
  return [...generators.values()].filter(g => g.appliesTo === "*" || (Array.isArray(g.appliesTo) && g.appliesTo.includes(typeId)));
}

// ── Debug ────────────────────────────────────────────────────────────────
export function _debugDump() {
  return {
    types: [...types.keys()],
    skins: [...skins.keys()],
    contentPacks: [...contentPacks.keys()],
    generators: [...generators.keys()]
  };
}
