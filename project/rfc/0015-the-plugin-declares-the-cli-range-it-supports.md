---
vibe-ops-template: rfc@2
---

<!--
 Copyright (c) 2026 Danilo Borges (https://github.com/daniloborges)

 Licensed under the Apache License, Version 2.0 (the "License");
 you may not use this file except in compliance with the License.
 You may obtain a copy of the License at

 https://www.apache.org/licenses/LICENSE-2.0
-->

# RFC-0015: The plugin declares the CLI range it supports and installs the CLI it runs

| Field | Value |
|---|---|
| Status | Draft |
| Created | 2026-12-05 |
| Author | Danilo Borges |
| Related | RFC-0005 (the plugin binds the CLI), RFC-0013 (the gate's CI entrypoint) |

---

## Summary

The plugin stops resolving `vibe-ops` from `PATH`. It declares which releases of `@entelekheia/vibe-ops-cli`
it supports — one major, from a minimum minor — and ships a committed shim, `plugin/scripts/vibe-ops`, that every
hook and the MCP server call through `${CLAUDE_PLUGIN_ROOT}`. The shim runs a release installed into the
plugin's data directory by an explicit install command, and it refuses, in one line naming that command,
when none is installed. The CLI keeps releasing on its own schedule: a new minor inside the declared range
reaches every install without a plugin release. Every running CLI states its own identity as a `ref:`
identifier carrying the commit it was built from, which is what lets the shim notice a build older than its
own source — the failure that motivated this RFC and that a version range alone cannot see.

## Motivation

The plugin and the CLI depend on each other, and nothing states at which versions.

`plugin/.claude-plugin/plugin.json` starts the MCP server as `command: "vibe-ops"`, and all nine command
registrations in `plugin/hooks/hooks.json` name `vibe-ops` the same way. Each resolves through `PATH`, so a
session runs whatever binary the machine happens to carry. `plugin/AGENTS.md` names the install as
`npm i -g @entelekheia/vibe-ops-cli`, with no version. The repository's own `AGENTS.md` says the two halves
release separately and *neither number moves the other*, which is true of the numbers and leaves the
compatibility between them undeclared.

**The measured case.** On a maintainer's machine, the `vibe-ops` on `PATH` was an `npm link` into a working
checkout whose build was two months old. Every hook and the MCP server ran it, and a false `FAIL` stood in
the gate for weeks. Nothing warned, and two facts explain why:

- **The version could not tell.** The stale build answered `--version` with `0.2.0`, the same string as the
  release on npm. A range check — even an exact-version check — passes it.
- **No surface compares.** Neither the plugin nor the CLI knows which build the other expects, so a binary
  older than its source runs exactly like a current one.

**What an unpinned install leaves open, beside that case.** A floating `npm i -g` changes the CLI under every
session on the day a release lands, and pinning `0.2.0` alone pins one package of a tree: all 26 of the CLI's
dependencies are declared with `^`, so the same top-level version installs a different tree on a different
day.

## Specification

### 1. The surface the plugin calls is the CLI's public API

For semantic versioning, the CLI's public API **includes** everything the plugin invokes: every
`vibe-ops hook <name>` subcommand and its flags, `vibe-ops mcp`, and the name and input schema of every MCP
tool the plugin's skills call. Removing or changing the meaning of any of them **MUST** be a major release.
Adding one is a minor.

This sentence is what gives "same major" its meaning. Without it, a range declares compatibility that
nothing checks.

While the CLI is below `1.0.0`, the rule follows npm's caret semantics: in `0.y.z` the `y` plays the role of
the major. `^0.2` accepts `0.2.0` through `0.2.x` and refuses `0.3.0`.

### 2. The plugin declares the range it supports

A file inside the plugin, `plugin/cli.json`:

```json
{
  "package": "@entelekheia/vibe-ops-cli",
  "supports": "^0.2"
}
```

`supports` is one caret range: one major, from the minimum minor the plugin's hooks and skills need. It
lives inside `plugin/` because an install copies only that directory (`source: "./plugin"`); a file at the
repository root never reaches a session.

The plugin's version moves when `supports` moves — when a hook or skill starts needing a newer minor, or the
CLI cuts a major. A CLI release inside the range moves nothing in the plugin. Plugin `1.1` with
`"supports": "^1.2"` runs CLI `1.2`, `1.3` and so on through every `1.x`.

### 3. The shim

`plugin/scripts/vibe-ops` is committed, never built. Every hook and the MCP server name it:

```json
"command": "${CLAUDE_PLUGIN_ROOT}/scripts/vibe-ops"
```

Claude Code's documentation states that `${CLAUDE_PLUGIN_ROOT}` is substituted in both `command` and `args`,
in hooks and in MCP server entries. For an MCP server's `command` this is measured: `explosive-sandbox`
starts its server that way. For a hook's `command` in exec form it is documented and not yet measured, and
the implementation **MUST** measure it before the manifest moves.

**Not `bin/`.** A file under a plugin's `bin/` is placed on the Bash tool's `PATH` while the plugin is
enabled, which would make a `vibe-ops` typed in a session's Bash reach the same shim. The same directory
keeps the plugin out of claude.ai and Cowork, which do not install a plugin that has one. This RFC keeps the
plugin installable there and leaves the Bash `vibe-ops` to `PATH` (section 4); the trade is an open question.

```mermaid
flowchart TD
  C[Hook or MCP start calls the shim] --> O{VIBE_OPS_CLI set?}
  O -->|yes| D[The override binary]
  O -->|no| I{A release installed in the data directory?}
  I -->|no| R[Refuse in one line naming the install command]
  I -->|yes| V{Its version satisfies supports?}
  V -->|no| R2[Refuse naming both versions and the update command]
  V -->|yes| E[exec the installed release]
  D --> S{Identity check: is it a moment that checks?}
  S -->|SessionStart or mcp| K{state=git equals the HEAD of its own source?}
  S -->|any other hook| E2[exec the override]
  K -->|yes| E2
  K -->|no| W[Warn in one line naming both commits, then exec]
  W --> E2
```

`built-from` (section 5) is what the check compares, not `state`, so a build from a tree with uncommitted
changes is checked too.

- **A hook never installs.** Hook timeouts are 10 to 30 seconds and two hooks run in parallel on the same
  Bash call. When no release is installed, the shim exits at once.
- **A refusal never blocks the session.** Exit code `2` from a `PreToolUse` hook blocks the tool call, so a
  shim refusing with it would stop every Bash call until someone installed the CLI. The shim never exits `2`
  of its own accord. At SessionStart it prints the refusal in full — one line naming the install command —
  where it reaches the session's context; in every other hook it exits `0` silently, so the line is said once
  per session rather than once per Bash call. A hook whose job is to guard, such as `task-guard`, therefore
  does not guard while no CLI is installed, and the SessionStart line says so. Started as `mcp`, the shim
  exits non-zero with the same line, and the server does not come up.
- **The override, `VIBE_OPS_CLI`,** names another binary — a linked working checkout, while changing the CLI
  itself. It skips the range check, because a working build is by definition ahead of every release, and it
  keeps the identity check in section 5.
- **The identity check runs at two moments only**, SessionStart and `mcp`, so the cost of a `git` call is paid
  once per session rather than on every Bash call.

### 4. The install command

A command of the plugin installs and updates the CLI it runs. It is not named `setup`, which is the existing
skill that scaffolds repositories.

`install`:

1. Resolves the newest published version that satisfies `supports`.
2. Writes a one-dependency `package.json` naming that exact version and generates its lockfile, so every
   package in the tree carries an `integrity`.
3. Runs `npm ci --ignore-scripts` into a staging directory under
   `${CLAUDE_PLUGIN_DATA}/cli/`, then `npm audit signatures`, and refuses the tree if either fails.
4. Publishes the tree by an atomic rename of a `current` link. A failed install leaves a half-extracted
   `node_modules` behind, so nothing is ever installed in place, and two installs racing each other leave one
   winner and one discarded staging directory.
5. Records the resolved identity (section 5) beside the tree.

`update` repeats it against the newest version in range. Between the two, the installed tree does not move.

**Tracking mode.** A machine that wants every release in range as it lands declares it — the maintainer's
development machine does. In that mode the shim, started as `mcp`, checks for a newer release in range and
installs it before it execs. MCP startup is the one moment with room for it: the default startup timeout is
30 seconds, and a cold `npm ci` of the current tree measured about 1.2 seconds on a fast link. Offline, the
shim keeps the installed release and says so in one line.

**`PATH`, for what runs outside a session.** A repository's `pre-commit` still resolves `vibe-ops` from
`PATH`. The install command offers to link the installed release into a directory on `PATH`, and asks before
it does. When `PATH` already carries a different `vibe-ops` — a global npm install, or a link — it reports
that binary's identity beside the installed one instead of replacing it.

### 5. Identity: the CLI names itself with a `ref:` identifier

The CLI stamps, at build, the commit it was built from, and prints its identity on request:

```text
$ vibe-ops --version --ref
ref:pkg:npm/%40entelekheia/vibe-ops-cli@0.2.0;state=git:<commit>
```

- **A release built in CI** stamps the commit CI checked out. npm's SLSA provenance for the same tarball
  names that same commit, so the two can be checked against each other.
- **A build from a tree with uncommitted changes** declares `state=none`, which is the scheme's form for a
  state nobody captured, rather than a commit that does not describe it.
- **Every build also prints `built-from: <commit>`**, the full 40-character commit its tree started from,
  dirty or not, on a line of its own outside the identifier. It is not identity — a dirty tree is not that
  commit — but it is what the staleness check compares with `git rev-parse HEAD` of the build's own source.
  The commit is always full length, because the `git:` form admits 7 to 40 characters and a string
  comparison needs one.
- **The installed tree** is named as a population: the install record carries
  `over=sha256:<digest>`, the digest of every package in the lockfile written as
  `ref:pkg:npm/<name>@<version>`, in lockfile order. The record is an envelope in the scheme's sense, so it
  also carries that member list under `sets.over`, and the digest of `sets.over` equals the qualifier. Two
  machines with equal identifiers run the same tree.

The shim compares identities as strings in canonical form, which the scheme defines as identity. It needs no
library. The CLI, which emits them, depends on `@entelekheia/ref-id`.

This is the check that would have caught the measured case: the build's `built-from` named a commit two
months behind the `HEAD` of the checkout it was built from.

### 6. One source of truth with the CI entrypoint

RFC-0013's action installs the CLI in a target's CI. Its `version` input defaults to the newest release that
satisfies `plugin/cli.json`'s `supports` at the action's tag, read from the same file. A caller that pins a
version outside that range gets a warning annotation naming both: the CI gate and the sessions of the people
working on that repository then run different majors, which the caller may intend but should see.

### 7. A gate in this repository

A check run on every change to `plugin/` asserts two things:

- `supports` resolves to at least one published version, and that version carries provenance.
- Every `vibe-ops hook <name>` named in `plugin/hooks/hooks.json` and every subcommand the manifest names
  exists in the **minimum** version `supports` admits — the oldest CLI an install may run.

## Rationale

**The CLI owns its version; the plugin owns a range.** The CLI releases far more often than the plugin, and
a CLI release that only fixes a gate should reach every install the day it lands. An exact pin in the plugin
would turn each of those into a plugin release, and the repository's rule that neither number moves the other
would stop being true. A range keeps it true and states the one relation that matters.

**Claude Code's own dependency install, rejected.** When a plugin carries a `package.json` and a lockfile at
its root, Claude Code installs them into the plugin's cache copy, with `--ignore-scripts`, at the exact
versions of the lock. It needs no shim, but it needs the exact lock inside the plugin, which binds every CLI
release to a plugin release — the coupling the range exists to avoid. It also never runs for a plugin loaded
in place from a local marketplace, the development loop, and a failed install only leaves a note in
`/plugin` while the plugin loads anyway.

**A git commit as the pin, rejected.** Every machine would build the monorepo — TypeScript, workspaces and
native tree-sitter modules — on first run.

**What transfers from `explosive-sandbox`, and what does not.** The shape transfers: a committed shim, an
install into the plugin's data directory, an explicit setup command, a refusal rather than a fallback, and
an install published by an atomic link. Three things do not:

| `explosive-sandbox` | `vibe-ops` |
|---|---|
| One signed binary, pinned by a checksum committed with the plugin | A Node tree of about 130 packages, pinned by a range and resolved at install |
| Trust rooted in `codesign` and notarization | Trust rooted in the npm registry: lockfile `integrity` at install, registry signatures and SLSA provenance checked by `npm audit signatures` after it |
| Nothing compiled on the user's machine | Native modules loaded from prebuilt binaries, compiled only where none matches the platform |

Because the CLI is not pinned by a checksum in the plugin, the plugin cannot vouch for the bytes. It vouches
for the range; the registry and the provenance vouch for each release.

**The identity check at two moments, not every call.** Each hook call is latency on a Bash call or a prompt.
SessionStart and MCP start happen once per session and already pay for heavier work.

## Implementation Notes

The order matters because the shim refuses what the CLI cannot yet state:

1. The CLI: the build stamp and `--version --ref`, with `@entelekheia/ref-id` as a dependency.
2. The CLI: the semantic-versioning sentence of section 1 in `cli/AGENTS.md`, and the gate of section 7.
3. The plugin: `plugin/cli.json`, the shim and the install command; `hooks.json` and `plugin.json` move to
   `${CLAUDE_PLUGIN_ROOT}/scripts/vibe-ops`, once the hook substitution is measured; `plugin/AGENTS.md` loses the unversioned `npm i -g` line.
4. RFC-0013's action reads `plugin/cli.json`.

## Open Questions

- **The shim's language.** A hook in exec form needs a real executable, and on Windows an `sh` script is not
  one. A Node script started as `node ${CLAUDE_PLUGIN_ROOT}/scripts/vibe-ops.mjs` runs wherever the CLI can,
  because the CLI already requires Node, and it can parse a caret range without a hand-written semver in
  `sh`. The cost is a Node start on every hook call before the CLI's own.
- **linux-arm64.** `tree-sitter-markdown@0.3.2` and its peer `tree-sitter@0.21.1` ship no prebuilt binary for
  linux-arm64. Under `--ignore-scripts` those two have no binary there; with scripts on, they compile and need
  a C++ toolchain. Either the install runs scripts on that platform only, or the CLI loads those modules
  lazily and the gate states what it skipped.
- **The default mode on a machine that does not declare tracking.** Frozen until `update` is the proposal.
  The alternative is a check at MCP start that only reports a newer release in range, never installs it.
- **The install command's name and surface**: a skill, or a command file like `explosive-sandbox`'s
  `setup`.
- **A CLI already on `PATH`.** On the day this lands, every machine with a valid global install sees its
  hooks go quiet until the install command runs, and a first run offline with an empty npm cache cannot
  install at all (`ENOTCACHED`). Both ask the same question: whether the shim falls back to a `vibe-ops` on
  `PATH` whose identity satisfies the range, saying so at SessionStart, or refuses.
- **`bin/` or not.** Placing the shim under `plugin/bin/` would give a session's Bash the same CLI as the
  hooks, and would keep the plugin out of claude.ai and Cowork. Whether the plugin is meant to reach those
  surfaces decides it.
- **Uninstall deletes the data directory**, and with it the installed CLI, unless `--keep-data` is given. A
  reinstall then needs a network.

## Decisions Closed

- **The plugin owns the range, the CLI owns its version.** The CLI is updated more often than the plugin, so
  the CLI must be free to release; the plugin declares the minors it supports within one major.
- **`0.y` counts as the major below `1.0.0`**, as npm's caret already reads it, so the rule holds without
  forcing a `1.0`.
- **The maintainer's development machine runs the newest released CLI.**

## Related

- [RFC-0005](implemented/0005-every-shipped-file-belongs-to-a-governance-and-the-plugin-binds-the-cli.md) —
  the plugin binds the CLI; this RFC adds at which versions.
- [RFC-0013](0013-the-gates-ci-entrypoint.md) — the CI half; section 6 gives both one source for the version.
- [`plugin/AGENTS.md`](../../plugin/AGENTS.md) — the co-dependency and the install line this RFC replaces.
