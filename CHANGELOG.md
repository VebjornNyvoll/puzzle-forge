# Changelog

## 0.1.0 — Phase 1 scaffold

- Public API: `registerPuzzleType`, `registerSkin`, `registerContentPack`, `registerGenerator`, `createPuzzle`, `deployPuzzle`, `abortPuzzle`, `requestCredential`.
- Three built-in puzzle types: Caesar/Atbash/substitution cipher, digit keypad lock, riddle with hint ladder.
- GM Forge app with live preview, randomize, deploy, and on-solve / on-fail macro attachment.
- Player Solver app with per-player or collaborative mode.
- GM Dock with attempt log, hint release, force-solve, abort.
- JournalEntryPage-backed puzzle persistence.
- Socket sync (socketlib if present, `game.socket` fallback).
- Scene controls button, settings, hooks for deployed/attempted/solved/failed/aborted.
- CSS custom-property theming surface for skin modules.
- Semver-checked registration and documented deprecation policy.
