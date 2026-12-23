<h1 align="center">vibe-ops</h1>

<p align="center">
  <b>Context engineering for repositories.</b><br>
  A Claude Code plugin. One command lays down the governance, docs, licensing and agent config a project
  needs; the rest of the skills keep them true as the work moves.
</p>

<p align="center">
  <a href="https://github.com/entelekheia-ai/vibe-ops/actions/workflows/check.yml"><img src="https://github.com/entelekheia-ai/vibe-ops/actions/workflows/check.yml/badge.svg" alt="check"></a>
  <img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="License">
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-000?logo=anthropic&logoColor=white" alt="Claude Code plugin">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-setup-repo-produces">What it produces</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#it-checks-its-own-work">Self-checking</a> ·
  <a href="GOVERNANCE.md">Governance</a>
</p>

---

<p align="center">
  <img src="docs/images/slash-commands.png" alt="The vibe-ops slash commands listed in Claude Code" width="820">
</p>

## Why

A repository's `AGENTS.md`, its rules and its skills are not documentation *about* the project — they are
the context an agent is handed before it does anything. So the question is not only what they say, but
when each one loads: the map at session start, a rule scoped to the folder it governs, a skill only when
it is asked for. That much is scaffolding, and most tools stop there.

The cost arrives three months later. The conventions live in one person's head, `AGENTS.md` describes a
folder that was renamed, and whatever the last piece of work *taught* was deleted along with its notes.
An agent working through a task learns a great deal inside a single run and forgets it at the end.

This plugin is aimed at that second half. Closing a task writes back to the document that started it, so a
plan cannot quietly claim work that never shipped. Each learning is routed to a surface where the next
agent will actually read it — or, when it is mechanically checkable, turned into a guard instead of a
sentence, because a sentence is only followed by whoever read it. The repository becomes the thing that
remembers.

## Install

**Both halves, and the order does not matter — but neither half works alone.** The plugin's MCP server
starts as `vibe-ops mcp` and all nine of its hook registrations invoke `vibe-ops` by name, so a machine
with only the plugin gets loud failures rather than a quiet degradation.

```bash
npm i -g @entelekheia/vibe-ops-cli          # the CLI: `vibe-ops` on PATH, and the gate

claude plugin marketplace add entelekheia-ai/skills
claude plugin install vibe-ops@entelekheia  # the skills, agents and hooks
```

Verify the CLI answered, and from where:

```bash
readlink -f "$(command -v vibe-ops)" && vibe-ops --version
```

Or try the plugin from a local checkout with `claude --plugin-dir ./vibe-ops`.

## What `setup repo` produces

```
/vibe-ops:setup repo
```

An empty directory becomes:

```
my-lib/
├── AGENTS.md                       the map an AI collaborator reads first
├── CLAUDE.md                       one line: @AGENTS.md
├── GOVERNANCE.md                   which artifact answers which question
├── README.md · LICENSE
├── .agents/
│   └── rules/
│       ├── governance.md           path-scoped — loads only inside project/
│       └── repo-guardrails.md
├── .claude/rules/                  relative symlinks back into .agents/ — one copy, two frameworks
├── project/
│   ├── adr/ rfc/ tasks/ plans/ research/ log/
│   └── templates/{adr,rfc,plan,task}.md
├── docs/                           Diátaxis: tutorials · how-to · reference · explanation
├── src/ · test/
└── package.json · tsconfig.json · tsconfig.build.json
```

Point it at a repository that already exists and it does the same job: it reports what is missing, what
diverged and what it will leave alone, then asks before writing. Pass `audit` to get that report and no
changes at all. An empty directory is just the maximum-gap case.

## Skills

`setup` is the entry point. The rest are invoked directly, or picked up by Claude when the task fits.

| | |
|---|---|
| `/vibe-ops:setup <repo\|harness>` | Set up **or reconcile** a repo or npm-workspaces monorepo (`repo`), or the guide-and-sensor apparatus that checks it (`harness`). `audit` reports without writing. |
| `/vibe-ops:new <adr\|rfc\|plan\|task>` | Open one governance record, using the *target repo's* own template and numbering. |
| `/vibe-ops:close-task` | Close a dossier — write back, route what the work taught, distil into the issue, then delete it leaving a git breadcrumb. |
| `/vibe-ops:close-plan` | Close a plan — retrospective against its own goals, demotion check, issue closed, then the file moves to `shipped/` with its number. Never deleted. |
| `/vibe-ops:authoring-agents-md` · `authoring-readme` | Write or repair the two files a newcomer — human or agent — reads first. |
| `/vibe-ops:license-setup` | `LICENSE`, fork attribution, and optional header enforcement. |

Each skill reads the **target repository's own** templates and conventions, so one installed plugin adapts
to every repo instead of being copied into each and drifting. Everything it writes into your repository is
in English, whatever language you are working in.

## It checks its own work

Every skill that touches a file an agent reads at session start runs a validator against your repository
afterwards: the `AGENTS.md` line budget, every relative link still resolving, the `.agents`/`.claude`
symlinks intact — including the case where git checked one out as plain text, which reads as a working
rule file containing one line of nonsense — and every rule carrying a `description:`.

It runs from the plugin, reads your repository and **writes nothing into it**, so there is no per-repo copy
to keep up to date. If you want the same check on every push, `setup` offers to copy it in as a CI
job, and tells you that copy is a snapshot.

The same check can guard your commits: `setup harness` installs a `pre-commit` that runs `vibe-ops check`.
**That gate needs the `vibe-ops` CLI on your `PATH`** — it is what composes the checks, so a machine
without it gets a refusal rather than a commit that was never checked. Nothing is copied into your
repository to make this work, and nothing goes stale.

In a repository with a `vibeops.config` of its own, the gate also runs once at the end of every turn, so
the agent sees what it broke before you do. The result stays on screen: a `vibe-ops` pane groups the
findings by check, failures first, the status line reads `vibe-ops: ok · 5 warnings` or
`vibe-ops: 2 failed checks`, and a failing check puts a row above the prompt. `/vibe-ops-status` opens the pane and runs the gate again.

<p align="center">
  <img src="docs/images/status-pane.gif" width="522" alt="The vibe-ops pane during a simulated session: a click runs the gate, one check fails above two warnings, a click opens every example of a warning, and a second run keeps the previous findings until nothing fails.">
</p>
<p align="center"><sub>A simulated session with sample data, drawn from the mod's own code outside Claude Code; the app's fonts and colours differ a little.</sub></p>

## Requirements

Claude Code with plugin support, and the `vibe-ops` CLI on `PATH` — the plugin's MCP server, its hooks and
the commit gate all run it by name. Scaffolded repos default to Node ≥ 22 and TypeScript (ESM) — adjust to
taste.

## License

Apache-2.0 — see [LICENSE](LICENSE). How this repository is organized and governed:
[GOVERNANCE.md](GOVERNANCE.md) · [AGENTS.md](AGENTS.md) · [CHANGELOG.md](CHANGELOG.md) ·
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).
