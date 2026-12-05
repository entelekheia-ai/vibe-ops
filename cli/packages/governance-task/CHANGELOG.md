# @entelekheia/governance-task

## 0.1.3

### Patch Changes

- Updated dependencies [6fa7014]
- Updated dependencies [1e961e8]
- Updated dependencies [b542c32]
- Updated dependencies [f63f349]
  - @entelekheia/vibe-ops-core@0.3.0
  - @entelekheia/governance-base@0.3.0

## 0.1.2

### Patch Changes

- 0b2aeb1: Six packages declared paths their tarballs did not carry, so an npm install received a manifest pointing
  at files that were not there.

  `governance-base` omitted `scaffold/` — the fifteen files `setup scaffold` writes, and the two prose
  fragments both governance documents are framed by. From a published install the verb wrote a fraction of
  a repository, and neither `GOVERNANCE.md` nor `.agents/rules/governance.md` was written at all.

  Five type packages omitted `lifecycle-notes.md`, the prose half of every rendered lifecycle section. Each
  section rendered as its heading plus the sentence saying the fragment was missing.

  Found by `facet-completeness@3` running from the global install — the artifact this repository never
  checks, because here every declared path resolves from the workspace whether or not it is published.

- Updated dependencies [0b2aeb1]
  - @entelekheia/governance-base@0.2.1

## 0.1.1

### Patch Changes

- Updated dependencies [54a6052]
- Updated dependencies [adb3c7a]
- Updated dependencies [c7d4e3c]
- Updated dependencies [e259e4a]
- Updated dependencies [47f5a8e]
- Updated dependencies [cd42823]
- Updated dependencies [c3741f0]
  - @entelekheia/governance-base@0.2.0
  - @entelekheia/vibe-ops-core@0.2.0

## 0.1.0

### Minor Changes

- 346137f: The first published version of every `vibe-ops` package.

  Until now the CLI reached its consumers as a git clone of the plugin, which meant `vibe-ops check` ran
  from whatever tree the clone happened to be pinned to. These packages make the deterministic half
  installable on its own: a repository's commit gate resolves `vibe-ops` from `PATH` and composes the ops
  its `vibeops.config` activates, with no copy of anything checked into it.

  The layout the version numbers describe: `vibe-ops-core` is the module contract every other package
  implements, `governance-*` carries one artifact type each (activated per repository, and writable by
  anyone — which is why these packages are versioned independently rather than as a locked group),
  `vibe-ops-gates` and the `ops-*` packages hold the checks, and `vibe-ops-cli` is the binary.

  Also in this release: `vibe-ops-harness` no longer declares `@entelekheia/vibe-ops-module-records` as a
  dependency. It only ever reached that package through a dynamic load by name, and declaring it closed a
  dependency cycle that npm workspaces resolve by symlink and a registry cannot. The edge now sits on
  `vibe-ops-cli`, which is what assembles an install.

  Two defects found while preparing this release, both in code that only a real install exercises:

  `vibe-ops-core` resolved gates, ops and governance packages from its own location. Node resolution walks
  up, so an executable carrying its own copies — a bundled install, a pnpm store, a consumer pinning two
  versions — was invisible to it, and a governance package reported that way is indistinguishable from a
  type nobody activated. The CLI now hands core its resolver; with none installed the previous behaviour
  is unchanged.

  `config.ops` accepts a package name or a path to a repository's own gate collection, and only the first
  was ever loaded as a module. An `ops.json` is not importable without an import attribute and a `.mjs`
  collection exports the definition rather than the plugin, so `check --self-test` answered "self-test
  could not run" and `harness catalog` skipped the ops entirely — reporting its gates as uncomposed while
  the commit gate ran them. Both now load through `loadOpsPlugin`.

### Patch Changes

- Updated dependencies [346137f]
  - @entelekheia/vibe-ops-core@0.1.0
  - @entelekheia/governance-base@0.1.0
