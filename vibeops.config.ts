// This repository's own vibe-ops configuration. The cascade continues upward from here to the home
// directory, so anything personal (an operator's preferred artifact location, for instance) belongs
// in ~/vibeops.config.ts rather than being committed into this file.

import type { VibeOpsConfig } from "@entelekheia/vibe-ops-core";

export default {
  // `modules` is deliberately absent: `vibe-ops mcp` then exposes every built-in, which is what this
  // repository wants — a hand-kept list here went stale five nouns behind (measured 2026-09-06 by the
  // modules-omits-builtin gate, the day it was written).

  // Absent would disable emission entirely. Pointed inside .git/ deliberately: these are observations
  // about a working tree, not a product of it, and committing them would make every run a diff.
  artifactDir: ".git/gate-artifacts",

  // There is no project/templates/ here: the canonical templates ARE the distributable — since
  // Plan-033 each lives in its artifact's own governance package. Pointing the resolver at them
  // (Plan-011 Track 2) is what makes this repository's own records get written from the very file it
  // ships to every other repository — the drift 35-dogfooding-drift.sh exists to catch, closed at the
  // source instead of caught after the fact. log is declarable since Plan-029 opened the type union.
  // The same fact is why `harness sync` is never run INTO this repository: it would copy the five record
  // templates to project/templates/, a third copy nothing here reads, and `harness status` answering
  // "never promulgated" for the norm's owner is the accurate answer (RFC-0004 §8, measured 2026-09-06).
  records: {
    templates: {
      adr: "cli/packages/governance-adr/templates/adr.md",
      rfc: "cli/packages/governance-rfc/templates/rfc.md",
      plan: "cli/packages/governance-plan/templates/plan.md",
      task: "cli/packages/governance-task/templates/task.md",
      log: "cli/packages/governance-knowledge/templates/log.md",
    },
  },

  // Two types this tooling governs that keep no records: the licence texts it hands out, and the policy
  // its classification rules enforce. Activation IS the binding (ADR-0019), and neither is discoverable
  // by the package-name scan, which looks for record types.
  types: {
    license: "@entelekheia/governance-license",
    classification: "@entelekheia/governance-classification",
  },

  // The two ops `vibe-ops check` composes here BEYOND the shipped defaults (Plan-038 track 6). The
  // defaults are the three that name nothing outside the repository being checked — governance,
  // agents-md, exposure. These two name this repository's own paths in every entry: mirror compares the
  // templates this repo ships against the copies it keeps, and for-vibe-ops reads the prose describing
  // this repository's own machinery. A consumer composing either would be checking claims about a
  // checkout it does not have.
  //
  // So they are declared HERE, through the same door any repository adds its own ops through — which is
  // what keeps that door honest. It is also the first thing that would have caught them: both packages
  // are in no other package's dependency list and resolved here only because this is their own
  // workspace, so nothing but this line says they are part of this repository's gate.
  ops: {
    mirror: "@entelekheia/vibe-ops-mirror",
    "for-vibe-ops": "@entelekheia/vibe-ops-for-vibe-ops",
    // A LOCAL OPS, in this repository and not shipped, through the same `.vibe-ops/ops.json` door
    // ref-id already uses. Its one entry answers a question no shipped gate asks: which publishable
    // package NAME has never reached the registry. Trusted publishing authenticates against a package
    // that exists and cannot create one, so a release carrying a new name publishes everything ahead of
    // it in dependency order and then 404s — measured 2026-09-09, six packages out and the seventh
    // stopped, with publication being the one act that does not undo.
    //
    // It is here rather than in CI because nothing automated clears it: somebody logs in and publishes
    // the name once. Reported while the work happens, it is arrangeable; reported by the release run, it
    // is discovered at the one moment nobody can act.
    publishing: "./.vibe-ops/ops.json",
  },
  settings: {
    // Empty on purpose: it re-arms every exposure check a config above this repository may have
    // disabled. This repository is public, so a machine path or a private name in a tracked file is a
    // leak here even where an enclosing private workspace declares itself exempt. A nearer layer wins
    // the key, so this ledger is what keeps the local run as strict as CI, which has no outer config.
    exposure: { disabled: {} },
    // A shipped template's content is written to resolve in the *target* repository, never this one —
    // a link, or a `[[memory-slug]]`-shaped placeholder, inside plugin/skills/*/templates/ is not this
    // repository's to judge. Declared once here rather than duplicated inside each gate that would
    // otherwise re-invent it; see the "POPULATION VS BEHAVIOUR" note in cli/packages/core/src/ops.ts.
    // `**/scaffold/**` joined this blanket in Plan-040 Track 3: `governance-license` ships its scaffold
    // contribution (NOTICE/AUTHORS templates, the header-check script, its two CI workflows, the two
    // rules documents) beside `templates/`, not inside it — same reason, same rule, same blanket.
    "agents-md": { ignore: { "*": ["**/templates/**", "**/scaffold/**"] } },
    governance: {
      // One line, and it is a SAFE DEFAULT: every entry composed here inherits it, including one added
      // by somebody who never read this file. A shipped template's content is written to resolve in the
      // *target* repository, never this one, so a link or a `[[memory-slug]]`-shaped placeholder inside
      // plugin/skills/*/templates/ is not this repository's to judge. The one gate for which those
      // copies are the SUBJECT rather than noise lives in the `mirror` ops below, precisely so this line
      // can stay a blanket — see the "POPULATION VS BEHAVIOUR" note in cli/packages/core/src/ops.ts.
      ignore: {
        "*": ["**/templates/**", "**/scaffold/**"],
        // A directory's index is not one of its records. `project/log/README.md` is generated from the
        // entries and carries no version of its own, so scoping it in would report a permanent finding
        // nobody can close — the shape of a check people learn to ignore.
        "template-version-log": ["project/log/README.md", "project/log/RETIRED.md"],
        // The same two files, for the same reason, against the entry that reads their frontmatter keys
        // rather than their version. Two entries over one directory need the exclusion each — `ignore`
        // is keyed by label and additive, never inherited from a sibling.
        "record-frontmatter-log": ["project/log/README.md", "project/log/RETIRED.md"],
        // The plans directory gained an index of its own (the roadmap, Plan-033's closure) — an index,
        // not a record, same reasoning as the log READMEs above, one exclusion per entry over the dir.
        "record-header-plan": ["project/plans/README.md"],
        // THE SHIPPED CORPUS KEEPS THE SHAPE IT WAS WRITTEN IN (maintainer decision, 2026-08-22,
        // Plan-017's open question answered against its own assumption): delivered records are never
        // migrated — that corpus only grows, so migrating it is a treadmill — and are therefore
        // exempt from version reporting. The archival directories leave this entry's population; a
        // LIVING record behind its template still warns, which is the honest reading of open work.
        "template-version-plan": ["project/plans/README.md", "project/plans/shipped/**"],
        // The same policy for the RFC lifecycle's archival halves — frozen on arrival by the
        // governance rule, so a version gap there is a fact about history, not a debt.
        "template-version-rfc": ["project/rfc/implemented/**", "project/rfc/rejected/**"],
        // Plan-040 Track 1 moved five files out of `plugin/references/` into the governance package
        // whose policy each is, served through `records norm --facet policy` instead of a path. A link
        // to the old path inside a record that may no longer be edited — an implemented or rejected RFC,
        // an archived plan, an accepted ADR (immutable by this repository's own governance rule),
        // CHANGELOG (what a past release actually shipped) — is a fact about what the tree looked like
        // when it was written, and repairing it would edit a frozen record.
        // Every OTHER record is repaired instead of exempted: the links in RFC-0001 and RFC-0003 were
        // repointed at the moved files in the same pass. A living surface — an `AGENTS.md`, a skill, an
        // open RFC or plan — stays a finding.
        //
        // ONLY THE FILES THAT ACTUALLY CARRY ONE ARE LISTED. The archival record directories were named
        // here first and suppressed nothing at all, which is worse than redundant: a glob that covers no
        // finding today silently covers whatever lands in it tomorrow. `CHANGELOG.md` carries two links
        // to the moved policy files; `shipped/007` one to a hook script Track 7 retired; `shipped/001`
        // and `shipped/002` each one to `knowledge-lifecycle.md`, now `governance-knowledge`'s own
        // `policy/lifecycle.md`; and `adr/0007` one to `instruction-surfaces.md`, now
        // `governance-instructions`'. Every one of those five is a record this repository's own
        // governance forbids editing — a shipped plan, an accepted ADR, the changelog — which is the
        // whole test for being listed here.
        "markdown-link": [
          "CHANGELOG.md",
          "project/plans/shipped/001-*.md",
          "project/plans/shipped/002-*.md",
          "project/plans/shipped/007-*.md",
          "project/adr/0007-license-enforcement-writes-no-git-config.md",
        ],
      },
      // Research needs no disablement any more: the per-type entries are derived from the activated
      // governances (Plan-034), and no governance package serves research — the type entered the old
      // hand-written list by mistake (Plan-030's Decision Log), so nothing derives an entry for it.
    },
    // MOVED FROM `for-vibe-ops` WITH THE ENTRY IT CONFIGURES (Plan-037). Every line below is
    // `template-heading-drift`'s, and it followed the entry into `mirror`. Leaving it behind would not
    // have failed loudly: `settings` is keyed by OPS ID, so an orphaned slice is simply never read, and
    // the entry runs unconfigured — which here means the whole path policy silently off. That is how
    // this was found, and it is the cost of moving an entry between compositions.
    mirror: {
      // THE PATH POLICY (Plan-014). What separates a record that HAS an old heading — legitimate, it was
      // written against an older template — from a document that SAYS records have it, which is the
      // defect. Declared here rather than inside the gate, so it is reviewable and wrong in a way a
      // reader can see. Note what is NOT excluded: `**/templates/**`, because the shipped copies are the
      // population `template-heading-drift` exists to read.
      ignore: {
        // A migration note is the SOURCE this gate reads, never a description to be corrected. Scoped to
        // the label rather than blanketed across the ops, because `unstated-destination` takes the same
        // notes as its SUBJECT — one path whose exclusion belongs to an entry, moved out of a default
        // that stays safe for everything else.
        "template-heading-drift": ["cli/packages/governance-*/migrations/**"],
        "*": [
          // A template is the authority on a shape, never a description of one. There is one copy since
          // Plan-040 Track 6: the scaffold reads each template from the package that owns the type, so
          // the second copy this line used to name no longer exists.
          "cli/packages/governance-*/templates/**",
          // A record's own structure. Written against the template of its day and correct as it stands;
          // migrating them is a separate job with its own per-entry decisions.
          "project/adr/**",
          "project/plans/**",
          "project/rfc/**",
          "project/tasks/**",
          // Write-once by this repository's own governance rule, and both legitimately narrate the old
          // shape — the trap that motivated Plan-014 lives in `project/log/` and describes the drop.
          "project/log/**",
          "project/research/**",
          // A historical record of what the shape once was.
          "CHANGELOG.md",
          // Keeps history deliberately, has its own template, and the mention attributes an EXTERNAL
          // contract rather than this repository's template — correcting it would falsify a credit.
          "ACKNOWLEDGEMENTS.md",
          // Relative symlinks into `.agents/`. The same bytes, reported twice, closed once.
          ".claude/**",
        ],
      },
      level: {
        // An occurrence the gate could not attribute to a record type ships as a warning, which is right
        // for a repository midway through a migration. This one has just finished a sweep and wants the
        // sentence read before it is committed, not after — the whole failure being prevented is a
        // partial sweep that looked complete.
        "template-heading-drift-unattributed": "fail",
      },
    },
  },
} satisfies VibeOpsConfig;
