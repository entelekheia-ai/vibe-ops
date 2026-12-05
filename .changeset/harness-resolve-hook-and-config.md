---
"@entelekheia/vibe-ops-harness": patch
"@entelekheia/vibe-ops-core": minor
---

`harness resolve` now finds the commit hook when `core.hooksPath` is absolute, and reports a configuration written as `vibeops.config.mjs` or `.js`.

- An absolute `core.hooksPath`, which Claude Code writes when it creates a worktree, was joined onto the repository root a second time, so `HOOK=(none)` was printed for a hook that runs on every commit ([#46](https://github.com/entelekheia-ai/vibe-ops/issues/46)). The path is now resolved and printed relative to the root, with `..` when the hook lives outside it.
- `CONFIG` and `CONFIG_LOCAL` checked only the `.ts` name while the loader also reads `.mjs` and `.js` ([#71](https://github.com/entelekheia-ai/vibe-ops/issues/71)). `resolve` now reads the loader's own candidate lists, which core exports as `DECLARED_CONFIG_FILENAMES` and `LOCAL_CONFIG_FILENAMES`.
