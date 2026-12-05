---
vibe-ops-template: plan@3
---

<!--
 Copyright (c) 2026 Danilo Borges (https://github.com/daniloborges)

 Licensed under the Apache License, Version 2.0 (the "License");
 you may not use this file except in compliance with the License.
 You may obtain a copy of the License at

 https://www.apache.org/licenses/LICENSE-2.0
-->

# Plan-018: Every skill declares whether running it twice is correct

| Field | Value |
|---|---|
| Status | Backlog |
| Created | 2026-08-13 |
| Author | Danilo Borges |
| Related | [ADR-0001](../adr/0001-skill-taxonomy-target-state-vs-event.md) |

---

## Summary

Every skill this plugin ships is one of two kinds. A target-state skill is convergent: there is a correct
shape, the work is making the disk match it, and running it again is safe and sometimes the point. An
event skill is append-only: it records that something happened, running it twice correctly produces two
records, and it has no update mode. Which kind a skill is decides whether re-running it is a repair or a
duplicate, and the accepted decision record on the subject requires that the answer be visible without
opening the file — it is supposed to be in the skill's own description, so that the listing carries it.
Measured on 2026-08-13: **no skill's description states it**, and three of the eleven do not state it in
their body either. The criterion has been unmet since the day it was written, and nothing checks it.

## Goals

1. The kind of every skill is stated in its body, without exception.
2. Whether the kind also belongs in the description is decided against its real cost rather than
   inherited from a criterion nobody has met, and the decision record is brought into line with whichever
   answer wins.
3. A skill added later cannot omit its kind without something saying so.

## Scope

### In scope

The eleven skills under `plugin/skills/`. The accepted decision record that requires the declaration. A
check that the declaration is present, and its fixture.

### Out of scope

**Reclassifying any skill.** Every skill's kind is already settled and stated in the decision record and
in the convergence reference; this plan makes the statement visible and enforced, and changes no
classification.

**The description text in general.** Descriptions are also where trigger phrasing lives, and rewriting
them for triggering quality is a separate concern with a separate failure mode.

## Design

The interesting part is that the unmet criterion may itself be the thing that is wrong.

A skill's description is not free. The listing every installed skill contributes to is capped per skill
and shares a small fraction of the context window with every other installed plugin, and this repository
has already paid down that budget once on purpose — four record-creating skills were collapsed into one
precisely to reclaim listing space. Adding a clause about convergence to eleven descriptions spends part
of that back, and it spends it on a fact the model reading the listing cannot act on: the listing is used
to *choose* a skill, and the kind matters once the skill is already running.

The body is the opposite. A reader who has opened the file is about to run it, is deciding whether a
second run repairs or duplicates, and the eight skills that already say it say it in the first few lines
with a link to the policy. That is where the fact is load-bearing.

```mermaid
flowchart TD
  A[Where does the kind belong?] --> B{Who needs it?}
  B -->|the model choosing\nfrom the listing| C[Description — costs shared\nlisting budget, and the choice\ndoes not turn on the kind]
  B -->|the agent about to run it| D[Body — free, and it is\nread at the moment the\nanswer changes behaviour]
  D --> E[Make the body the contract]
  E --> F[Amend the decision record\nso the criterion matches\nwhat is actually required]
  F --> G[Check the body declaration\nmechanically]
```

The check is a small one and belongs beside the existing skill-frontmatter sensor rather than as a new
gate of its own: it reads each skill file, looks for the declaration near the top, and reports the ones
without it. It must not accept the words appearing anywhere in the file — a skill that mentions the
convergence policy in passing halfway down has not declared its own kind, and a check that counts that as
a pass is the kind of guard that reports a clean tree because it stopped looking.

## Tracks

- [ ] **Track 1 — Decide where the declaration belongs, and amend the record.** Weigh the listing budget
      against the criterion as written, settle on the body, and update the accepted decision record and
      any reference that repeats the description requirement so that the written rule and the practice
      agree. At the end no document requires something the codebase deliberately does not do. Acceptance:
      grepping for the description requirement finds only the amended statement.
- [ ] **Track 2 — Declare the three that do not.** ~~Three skills state their kind nowhere: the migration
      skill, the log-entry skill and the migration-note skill.~~ Re-measured 2026-09-22: the migration
      skill (`migrate`) and the migration-note skill (`new-migration`) already carry a "**Kind:**"
      declaration — added by other work, not by this track — leaving only the log-entry skill
      (`new-log`) genuinely undeclared. That one gained "**This is an event skill.**", the phrasing the
      majority of skills already use. Left unchecked: **the two divergent phrasings this track was
      supposed to settle on one of (Track 1) still coexist**, and this track's own acceptance criterion —
      "the check from Track 3 reports nothing" — cannot be evaluated, because Track 3 does not exist in
      this repository. See the Decision Log entry below for what was and was not done, and why.
- [ ] **Track 3 — Check it, and prove the check fails.** A sensor that requires the declaration near the
      top of each skill, plus a fixture asserting it fires on a skill that omits it. At the end adding a
      skill without a declaration fails the gate. Acceptance: removing the declaration from any one skill
      fails the run, and removing the detection fails the self-test.
- [ ] Run `/vibe-ops:close-plan` — retrospective against the goals, the demotion check, and specifically
      the check for whether this sensor now makes a written instruction about declaring the kind
      redundant. The plan file itself is kept.

## Success criteria

Run from the repository root:

- The new sensor reports eleven skills examined and zero missing a declaration.
- The self-test shows the new fixture case running and passing.
- Deleting the declaration line from any skill makes the check fail, naming that skill.
- No document in the repository requires the kind to appear in a skill's description, unless Track 1
  decided the opposite — in which case all eleven descriptions carry it and the listing budget cost is
  recorded in this plan.

---

## Decision Log

- Decision: the plan starts from a measurement, not from the earlier plan's criterion.
  Rationale: the criterion asserted that every description states the kind, and it was recorded as met.
  Measured on 2026-08-13, no description states it and three bodies do not either. Planning the work from
  the criterion would have produced a plan to fix five skills that an audit had named without checking,
  when the real shape is eleven descriptions and three bodies.
  Date / Author: 2026-08-13 / Danilo Borges

- Decision: the check requires the declaration near the top of the file, not anywhere in it.
  Rationale: a skill that mentions the convergence policy in passing has not told its reader which kind
  it is. A check satisfied by an incidental mention passes on files it should fail, and produces output
  indistinguishable from a compliant tree.
  Date / Author: 2026-08-13 / Danilo Borges

- Decision: discovery and mechanical edits under a contract that fits in a paragraph may be handed to a
  subagent; any judgement that has to agree with this plan's intent may not.
  Rationale: inventorying which skills declare their kind, and adding an agreed line to three of them,
  are closed contracts. Weighing listing budget against a written criterion and amending an accepted
  decision record is the judgement, and it stays here.
  Date / Author: 2026-08-13 / Danilo Borges

- Decision: re-measured 2026-09-22 rather than closed, after a closure pass found the tree does not match
  what a quick survey of `vibe-ops check`'s output suggested.
  Rationale: `vibe-ops check` run from inside this repository, in this workspace, reports a `kind-undeclared`
  warning that looks exactly like this plan's own Track 3 sensor — but it is not one. It comes from
  `@entelekheia/vo-plugin-skill`, a package that lives in `vibe-ops-lab/` at the *entelekheia workspace
  root*, activated only because that root's own `vibeops.config.mjs` declares a `skill-governance` ops and
  this repository's config cascade reads upward past its own boundary into that file — documented behaviour
  (`cli/AGENTS.md`, "Configuration"), not a bug, but it means the warning is a workspace convenience, not
  something this repository ships or a clone outside this workspace would ever see. Grepping this
  repository's own tree (`cli/packages/gates/`, `cli/packages/ops-agents-md/ops.json`) for `kind-undeclared`,
  `skill-kind-declared`, `target-state` or `event skill` finds nothing — Track 3's sensor, "beside the
  existing skill-frontmatter sensor," was never built here. Track 1's decision (body vs. description) was
  never recorded in this plan's own Decision Log, and [ADR-0001](../adr/0001-skill-taxonomy-target-state-vs-event.md)
  still says the kind belongs in the `description`, unamended and unsuperseded — the literal criterion this
  plan opened by measuring as unmet.
  Re-measured Track 2 directly (not through the external gate): 10 of 11 skills already declare their kind
  in the body, in two divergent phrasings — eight use "**This is a/an `<kind>` skill**"
  (`authoring-agents-md`, `authoring-readme`, `close-plan`, `close-task`, `license-setup`, `new-signal`,
  `new`, `setup`), and two use "**Kind:** `<kind>` — …" (`migrate:21`, `new-migration:18`). Only `new-log`
  had neither. The external gate's own regex (`vibe-ops-lab/vo-plugin-skill/src/gates/skill-kind-declared/index.ts:26`)
  does not recognise the "**Kind:**" form for an event skill at all — it matches `target-state` literally,
  but requires `event` immediately followed by `skill` (or "skill is an event"), which "**Kind:** event —"
  never satisfies. `new-migration` was not warned about only because line 133 of its own body coincidentally
  contains the unrelated phrase "target state" (the target state of the migration note being checked, not a
  declaration of the skill's own kind) — the same class of vacuous-match defect Plan-038 found and fixed in
  `fragment-parity` three times over, here in a package this plan does not own and cannot fix.
  Given this, only Track 2's one genuine gap was mechanical and closed-contract enough to fix without
  deciding anything: `new-log/SKILL.md` gained "**This is an event skill.**" (the majority phrasing, which
  the external gate's own regex does recognise — verified live: the warning disappeared after the edit).
  Track 1 (weigh the listing budget, decide body vs. description, amend ADR-0001 with a new superseding
  ADR since accepted ADRs are immutable) and Track 3 (write a gate inside `cli/packages/gates/`, wire it
  into `ops-agents-md/ops.json` beside `skill-frontmatter`, write its fixture) are real, unstarted design
  and implementation work — not something a closure pass does under its own authority. The plan stays
  `Backlog`.
  Date / Author: 2026-09-22 / Claude Opus 5.5

## Outcomes & Retrospective

*Not yet started — Tracks 1 and 3 remain undone; see the Decision Log entry above.*

---

## Open questions

- Whether the same declaration should be required of skills a consumer repository writes for itself, or
  whether it is a property of this plugin's own product only. The convergence policy is shipped as a
  reference, so the question is really whether the scaffolding installs the sensor too.

## Related

- [ADR-0001](../adr/0001-skill-taxonomy-target-state-vs-event.md) — the two kinds, and the requirement
  this plan brings into line with practice.
