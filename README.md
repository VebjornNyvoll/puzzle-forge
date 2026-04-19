# Puzzle Forge

A system-agnostic puzzle framework for Foundry VTT. GMs create ciphers, keypad locks, riddles (and more, via extensions) on the fly, and deploy them to players with a clean solver UI.

**Puzzle Forge is designed as a foundation.** It ships three built-in puzzle types but its real purpose is to be a dependency for *other* modules — adventure content packs, system-specific skins (e.g. Cyberpunk Red styling), or generators that produce puzzles from external sources like AI image APIs.

## Compatibility

- Foundry VTT **v12 · v13 · v14**
- No system requirements — works with any game system.
- Optional: [socketlib](https://foundryvtt.com/packages/socketlib). Used for reliable per-user messaging if present, otherwise falls back to Foundry's native socket.

## Install

**Manifest URL** (when released):
```
https://github.com/VebjornNyvoll/puzzle-forge/releases/latest/download/module.json
```

In Foundry: *Add-on Modules → Install Module → paste manifest URL*.

## Using Puzzle Forge as a GM

1. Enable the module on your world.
2. Open the **Puzzle Forge** button in the scene controls (token layer).
3. Pick a puzzle type, tweak the form, hit **Randomize** for an instant variant, or configure it yourself.
4. Authoring tips:
   - Add **hints** in the sidebar — you release them from the Dock during play.
   - Set **max attempts** to impose a fail condition (leave blank for unlimited).
   - Toggle **collaborative** if a group should share one solve state.
   - Attach an **On solve** or **On fail** macro for narrative follow-through — your macro runs with `scope.puzzleForge = { instance, userId, attempt }`.
5. Deploy to all players, specific players, or just selected token owners. The puzzle is saved as a page under a **Puzzle Forge** journal entry so you can rerun or edit it later.
6. While a puzzle is active, the **Dock** shows live attempt logs per player. Grant hints, force-solve, or abort from there.

## Public API

Puzzle Forge exposes its full functionality through `game.modules.get("puzzle-forge").api`. The built-in puzzle types register themselves through this same API — there is no private back door.

```js
const PF = game.modules.get("puzzle-forge").api;
```

### Register a custom puzzle type

```js
PF.registerPuzzleType({
  id: "my-module.logic-grid",
  label: "Logic Grid",
  apiVersion: "1.0.0",
  defaults: () => ({ clues: [], answer: "" }),
  async randomize({ difficulty }) { /* return a partial config */ },
  validate({ config, attempt }) {
    return { solved: attempt.trim().toLowerCase() === config.answer.toLowerCase() };
  },
  gmForm: {
    template: "modules/my-module/templates/logic-grid-gm.hbs",
    toConfig(raw) { return { clues: JSON.parse(raw.clues || "[]"), answer: raw.answer }; }
  },
  playerView: {
    template: "modules/my-module/templates/logic-grid-player.hbs",
    readAttempt(form) { return form.elements.answer.value; }
  },
  playerContext(instance) { return { clues: instance.config.clues }; }
});
```

Your module must declare `puzzle-forge` as a dependency in its manifest and register from the `"init"` hook.

### Register a skin

Skins only theme visuals — they don't add puzzle types. Use them to reskin the built-ins to match your world or adventure.

```js
PF.registerSkin({
  id: "cpr-neon",
  apiVersion: "1.0.0",
  appliesTo: ["cipher", "keypad"],                   // or "*" for all types
  styles: "modules/cpr-puzzles/styles/neon.css",
  icons: { keypad: "modules/cpr-puzzles/icons/kp.svg" }
});
```

Your stylesheet should override the CSS custom properties scoped to `.puzzle-forge`:

```css
.puzzle-forge {
  --pf-bg: #0a0212;
  --pf-accent: #ff2d95;
  /* … */
}
```

### Ship pre-authored puzzles (content packs)

```js
PF.registerContentPack({
  id: "night-city-vol-1",
  apiVersion: "1.0.0",
  puzzles: [
    { typeId: "cipher",  name: "The Fixer's Dead Drop", config: { plaintext: "trauma team incoming", mode: "caesar", shift: 11 } },
    { typeId: "keypad",  name: "Corpo Safe",            config: { code: "0451", digitCount: 4 } }
  ]
});
```

### Register an async generator (AI image gen, LLM prompts, etc.)

Generators can contribute *partial configs* to a puzzle type. Shape is async-first so AI providers drop in naturally.

```js
PF.registerGenerator({
  id: "my-module.no-op",
  label: "No-op sample",
  apiVersion: "1.0.0",
  appliesTo: ["cipher"],
  estimatedCost: () => "free",
  async generate({ config, difficulty, type }) {
    // Return a partial config that will be merged into what the GM has.
    return { hint: `Generated hint (difficulty: ${difficulty})` };
  }
});
```

For a generator that needs an API key:

```js
async generate(opts) {
  const key = await PF.requestCredential("openai", { label: "OpenAI" });
  if (!key) return {};
  const res = await fetch("https://api.openai.com/v1/...", { headers: { Authorization: `Bearer ${key}` } });
  // …produce a partial config, e.g. { imagePath: "..." }
}
```

`requestCredential(providerId)` stores the credential as a **client-scope** Foundry setting — it lives on the GM's browser only and is never synced to the world database or shared with other players.

### Create and deploy puzzles programmatically

```js
const { instance } = await PF.createPuzzle({
  typeId: "riddle",
  name: "The Sphinx's Gate",
  config: { prompt: "What walks on four legs in the morning…?", answers: ["man"], tolerance: 1 },
  solveMode: "perPlayer",
  maxAttempts: 3,
  hints: [
    { label: "Hint 1", text: "Think of lifespans." },
    { label: "Hint 2", text: "You." }
  ]
});
await PF.deployPuzzle(instance.id, { targets: [someUserId] });
```

## Hooks

```js
Hooks.on("puzzleForge.ready",      (api) => { /* API available */ });
Hooks.on("puzzleForge.deployed",   ({ instance, participants }) => { });
Hooks.on("puzzleForge.attempted",  ({ instance, userId, attempt, result }) => { });
Hooks.on("puzzleForge.solved",     ({ instance, userId, attempt }) => { });
Hooks.on("puzzleForge.failed",     ({ instance, userId, attempt }) => { });
Hooks.on("puzzleForge.aborted",    ({ instance, reason }) => { });
Hooks.on("puzzleForge.hintGranted",({ instance, userId }) => { });
```

## Building a dependent module — quickstart

1. Create a Foundry module and add this to its `module.json`:
   ```json
   "relationships": {
     "requires": [{ "id": "puzzle-forge", "type": "module" }]
   }
   ```
2. In your `init` hook, wait for Puzzle Forge's API to be ready:
   ```js
   Hooks.once("puzzleForge.ready", (PF) => {
     PF.registerPuzzleType({ /* … */ });
     PF.registerContentPack({ /* … */ });
   });
   ```
3. Use the CSS custom properties exposed on `.puzzle-forge` if you ship a skin.
4. Always declare your `apiVersion` — Puzzle Forge warns if it doesn't match.

## Deprecation & semver policy

Puzzle Forge's public API follows semver:

- **Patch** bumps are bug fixes — safe to consume.
- **Minor** bumps are additive — existing registrations keep working.
- **Major** bumps mean a breaking change to the public API. Published in advance in the changelog, with migration notes. Old names are kept aliased for at least one minor version before removal.

If a feature is deprecated, it will be marked in this README and logged to the console on use for one full minor cycle before being removed.

## Roadmap

Phase 1 (this release): registry, three built-in types, GM Forge, Player Solver, GM Dock.

Phase 2: symbol-pairing / memory puzzle, wire connection puzzle, preset compendium, deeper generator integration examples.

Phase 3: sliding tile, sequence, ships a reference AI-image-generation generator module as a separate package.

Phase 4: logic grid, pressure plates.

## Licence

MIT. See `LICENSE`.
