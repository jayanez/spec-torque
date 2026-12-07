# Pre-registered hypothesis H176: generic Markdown specifications, instruction files and requested paths (#176)

Tracking: [#176](https://github.com/jayanez/spec-torque/issues/176). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot 2, after #187 and before H171b). Found in the #8 pilot
(0.3.1, sessions C to E and the earlier report): a repository of nested Markdown specifications without a Spec Kit layout.

**Status: frozen on 2026-12-03, on baseline B176 and before the candidate exists.** Measured on 2026-12-03: **holds; lands in engine 0.1.27** ([decision](precision-decisions.md#h176-generic-markdown-specifications-instruction-files-and-requested-paths--holds-lands-in-engine-0127)). Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps the
result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0 (no 0.3.2 backport). No model call is authorized for H176, so no blind labeling is
run; every change must be predicted below (or the gate fails).

## Baseline engine

**B176 = `develop` at `7b56a6649f2551afb26fed90a47db64c6382197e`** (merge of #198, engine 0.1.26). The candidate takes the
next patch version, 0.1.27, and keeps it only if every gate holds.

## The gap

Engine 0.1.26 makes a Markdown file a work-tree candidate only by its **file name** (`spec`, `plan`, `task`, `agents`, …) or by
a known layout path. The issue's reproductions:

```text
AGENTS.md                         The agent must run tests before committing.
docs/specs/identity/alpha.md      - El sistema debe registrar cada acceso en menos de 2 segundos.   <- not a candidate
docs/specs/platform/limits.md     (any requirement)                                                  <- not a candidate
docs/specs/search/spec.md         - El sistema debe buscar.                                          <- feature, labelled spec-kit
```

- `features` lists one feature, `docs/specs/search`, labelled `spec-kit` although no Spec Kit layout exists.
- `analyze --feature docs/specs/search` reads `AGENTS.md`, and its modal line gets findings (E2.1, E1.2) that are about the
  agent's own rules, not about the specification.
- `analyze --path docs/specs/platform/limits.md` reads only `AGENTS.md` (the H187 notice now refuses the path, without saying why).
- `analyze docs/specs/platform` reads nothing, and `analyze docs/specs/platform/limits.md` reports the bare path `limits.md`
  with role `context`: a folder argument and a file argument become their own root, so the `specs/` ancestor is lost.
- In GitHub mode the **full path** is matched by name, so `docs/specs/platform/limits.md` is already read there (role `context`).

Related (#153 follow-up): H153 excludes Spec Kit command prompts by their `speckit.<command>.md` name. A Spec Kit preset or
extension also ships command files under `.specify/{presets,extensions}/<name>/commands/`; one named by a name word
(`plan.md`, `tasks.md`) is still admitted, listed and scored.

## Policy

**H176.** Exactly:

- **R1, generic specification folders (path only).** For a Markdown path whose framework is `generic` (after R2), a
  *specification folder* is (a) a path segment named `specs` (any case), or (b) a folder declared in `.spectorque.json` under
  `specs.folders` (work tree, git and walk mode; relative folder paths, no globs, validated like `include`). Every Markdown file
  at any depth below a specification folder is a discovery candidate; framework templates, command prompts (H92a, H153, R4)
  and the fixed exclusions still apply. Classification reads no content.
  - **Role.** The name rules run first, unchanged (`AGENTS.md` is an instruction file, `tasks.md` a task list, `design.md` a plan,
    `requirements.md` a spec…). Then `README.md` and `index.md` are `context` (a folder guide). Any other file is `spec`
    (B176's fallback is `context`, and B176 does not admit the file at all in the work tree).
  - **Feature naming.** The first entry below the specification folder, folder or file, names the feature, as B176 already does
    for `specs/`: `docs/specs/platform/limits.md` belongs to `docs/specs/platform`, `docs/specs/a/b/c.md` to `docs/specs/a`, and
    a file directly in the folder is its own feature (`docs/specs/limits.md`). For a declared folder the same rule runs from that
    folder; the longest declared folder that contains the path wins over a `specs` segment.
  - **Configuration key.** `.spectorque.json` takes a `specs` object; this hypothesis defines `specs.folders` (at most 50
    folders). Other keys inside `specs` are rejected, as unknown top-level keys are; #188 extends the same object with project
    decision markers. GitHub mode reads no configuration (a recorded limit).
- **R2, a lone `spec.md` is not Spec Kit.** The `spec-kit` framework label requires a Spec Kit layout: a path under `.specify/`,
  or a feature folder `specs/<NNN-name>/` (three or more digits, then `-`). Any other `specs/<name>/` path is `generic`. Feature
  IDs do not change; only the label and the list order (known layouts first, then generic groups) can.
- **R3, instruction files are context.** `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and `copilot-instructions.md` keep the role
  `instructions` and the scope rule (a feature or path scope reads the active ones in its ancestor folders, the root included),
  but their lines are context-only, as Spec Kit checklists (H7a) and research (H187): never requirement lines, open decisions or
  change-report lines and checks. They therefore never receive findings and never enter a ratio or an opposite-obligation pair;
  their lines still count for the practices that read every role. An instruction file inside a feature folder is treated the
  same. Not taken: findings in a separate group (a schema change for every host, and the findings are about the agent's rules,
  not the specification).
- **R4, preset and extension command folders are scaffolding.** Every file under `.specify/presets/<name>/commands/` or
  `.specify/extensions/<name>/commands/` is framework scaffolding (`isFrameworkTemplate`), whatever its name, in both modes; an
  explicit scope naming that folder fails with the command-file reason. A `commands/` folder anywhere else is unchanged
  (H153's name rule still applies there).
- **R5, requested paths.**
  - *Notice.* A requested path (CLI `--path` and folder argument, MCP `paths`, a host folder scope, a change report's paths, a
    GitHub folder URL) under which no document is indexed fails with `<path> holds no analyzed document.` followed by why: it
    does not exist; or discovery lists no Markdown file there (ignored or excluded); or its Markdown files are not
    specification candidates, with the rule (a candidate is named like a specification document, or lies below a `specs/` folder
    or a folder declared in `.spectorque.json` `specs.folders`). Template folders and command prompts keep their own reason. The
    implicit focus folder (a subfolder working directory) keeps its reading.
  - *Repository-relative paths.* `analyze`/`report`/`badge`/`discover`/`features <target>` with a local folder or file inside a
    git work tree index the work tree at its toplevel. A folder target is the scope (`features <folder>` focuses the list on
    it, as running in that folder does; the other commands read it as a requested path, so an empty folder gets the notice). A
    file target is read with its repository-relative path and classification plus its ancestor instruction files; a file that
    is not a candidate is still read (explicit input, as before) and the CLI prints the notice on standard error. Outside git a
    folder target is the root as given, and a file target is read relative to the current folder when it lies below it.
  - *Parity.* `listFeatures` and `hasFeature` are the same function for every host (CLI, MCP, workbench, Codex and the library
    hosts), on generic and declared folders too.
- **Not changed.** Spec Kit numbered features and their companions (H187), every other framework layout, ID and reference
  rules, scoring, and the 500-document and 1 MB limits.

## Predictions

1. **History and controls.** `npm run corpus:report -- --baseline <B176>`: 0 observations and 0 metric groups changed, unless
   the change is on a line of an instruction file (R3); each such change is listed. `replay.ts synthetic`: 0 rows changed. Every
   earlier twin and test is unchanged, except the assertions this policy changes (listed in the decision).
2. **Twins.** `tests/precision-h176.test.ts` (EN/ES, the issue's reproductions among them) fails on B176 and passes on the
   candidate. Cases: nested generic specs are candidates with role `spec` and features named by the first folder below `specs/`;
   `README.md` below `specs/` is context and makes no feature; a lone `specs/<name>/spec.md` is `generic` and a `specs/<NNN-name>/`
   feature stays `spec-kit`; a declared folder makes its Markdown candidates and names features from it, and an invalid
   declaration is a configuration error; `AGENTS.md`/`CLAUDE.md` at the root and inside a feature get no finding and no
   decision, while the same lines in a spec still do; a preset `commands/plan.md` is not a candidate and a project
   `commands/plan.md` is; a requested path with no document names why (missing, not listed, not a candidate); `analyze <folder>`
   and `analyze <file>` report repository-relative paths and the same artifacts as `--path`; work-tree and GitHub modes agree on
   the generic candidates. A new case in `tests/parity.test.ts` checks that `listFeatures` and `hasFeature` agree across the
   CLI, MCP, the workbench, Codex and the library hosts on generic and declared folders.
3. **Feature list.** On the root set, a feature leaves the list only if all its active spec documents are R4 scaffolding. A
   feature is added only if its ID lies below a generic `specs` folder. A common feature's label changes only from `spec-kit` to
   `generic`, and only when its ID is not `specs/<NNN-name>` and not under `.specify/`. A common feature's document count changes
   only by R1 documents added and R4 documents removed.
4. **Artifacts.** Per common feature: a document is removed only if it is R4 scaffolding; a document is added only if it is an
   R1 candidate (below a generic `specs` folder); a kept document's role changes only for an R1 path (`context` → `spec`, never
   for a name-ruled file); every other document is identical.
5. **Features without R1 or R4 documents** (the common case: a Spec Kit feature with ancestor instruction files):
   a. Every practice whose roles are `spec` only is identical, except P2.1 and C1.1 (below).
   b. Only P2.1 and C1.1 change (status, evidence or reason), and only `missing`→`partial`, when an instruction file is read
      with the feature: an instruction line that names an actor is no longer a requirement line, so it becomes actor context.
      Every other practice is identical.
   c. No finding is added, except an `I2.3.opposite-obligations` error re-paired because an instruction line left the pairing.
      A finding is removed only if it is on an instruction-file line, or is an `I2.3.opposite-obligations` error whose earlier
      line (`params.path`) is an instruction file.
   d. A decision is removed only if it is on an instruction-file line; none is added.
   e. Traceability is identical.
   f. No dimension score and no total goes down.
6. **Features with R1 or R4 documents.** Every change is listed by class; a finding, decision or traceability entry added or
   removed lies on an R1/R4 document or an instruction file, or is an `I2.3` finding of a feature that gained or lost an R1/R4
   document. No gate depends on practice direction here.
7. **Evidence.** Every evidence item of the candidate (findings, practices, decisions, traceability) cites a line that exists at
   its path and starts with the cited text.

## Gates (all must hold to land)

1. **Twins.** The candidate meets every case of prediction 2 and B176 fails the target cases; `npm run check`,
   `npm run package:integrations` and `claude plugin test integrations/claude` pass.
2. **History.** Prediction 1: `npm run corpus:report -- --baseline <B176>` and `replay.ts synthetic --baseline <B176>` with
   zero unexplained changes.
3. **Earlier Spec Kit roots.** On the [root set](#roots) the judge `scripts/precision/h176-judge.ts` finds **0 violations** of
   predictions 3 to 7. A feature over the 500-document limit is listed, not dropped.

## Roots

The 30 repositories of the H187 root set (the earlier Spec Kit sets `h6`, `h6a`, `h6a-2`, `h7` and `h7-2`), each at its pinned
commit in `.spec-torque/precision/roots-h187/` (git-ignored). They were chosen for H6/H7, not for this change. Counted from paths
only before the candidate (no content read): 18,678 Markdown files, 66 instruction files, 35 files under a preset or extension
`commands/` folder, about 15 Markdown files below a generic `specs` folder (mostly `specs/README.md`), and 1 lone
`specs/<name>/spec.md` outside a Spec Kit or other layout. The root set says little about R1 (few generic specification folders);
the twins carry R1. A root that cannot be read fails the gate; none is substituted.

## Candidate

Linear and path-only: one specification-folder test and one more role branch in `classifyPath`, the `spec-kit` label anchor, one
line-scope branch, one scaffolding pattern, a `specs.folders` configuration key passed to classification, and the notice and
target handling at the CLI and scope boundaries. `ENGINE_VERSION` 0.1.26 → 0.1.27 only if H176 lands (with the README and
`docs/rubric.md` engine badges, `docs/architecture.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted
and the engine stays 0.1.26.

## Replay

```sh
npx tsx --test tests/precision-h176.test.ts
node --import tsx scripts/precision/replay.ts synthetic --baseline <B176> --candidate <candidate>
npm run corpus:report -- --baseline <B176>
node --import tsx scripts/precision/h176-judge.ts --baseline <B176> --candidate <candidate> --roots .spec-torque/precision/h187-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H176: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays 0.1.26, a docs-only change carries the stop record and #176 stays open for the owner.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a
  dated amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H176-1 (2026-12-03): judge self-run, twin harness fixes and the one corpus label change

**Status: recorded after the gates ran.** It changes no rule, prediction or gate.

**Judge** (`scripts/precision/h176-judge.ts`, frozen in `6d53d54`). Run with B176 on both arms: 30 roots, 1,126 features, 0
changed, 0 violations, 0 invalid evidence.

**Twins** (`tests/precision-h176.test.ts`, 13 cases: 5 per language and 3 shared). On B176 all 13 fail. Three harness defects
were fixed after the freeze, none of which changes what a case asserts about the policy:
- two assertions expected artifacts in the wrong order; artifacts are listed in code-point order (`deep/paging.md` before
  `limits.md`), as everywhere else;
- an E2.1 control assertion was removed: its fixture line is not a compound obligation on B176 either, so it controlled nothing;
- the temporary-folder cleanup retries (`maxRetries: 5`): a background `git update-server-info` could still be writing
  `.git/info/refs` when the folder was removed (`ENOTEMPTY`).

**Corpus label change** (gate 2). `corpus:report` changes 0 of 220 metric groups and 1 of 36 observations: in the control case
`nested-projects` (framework `generic` in the corpus), the six documents below `apps/*/specs/intake/` change their framework label
from `spec-kit` to `generic`, and nothing else (no prediction, finding or metric). Prediction 1 named only instruction-file
lines; this is the R2 label rule, which prediction 3 states for the roots, applied to a corpus case that B176 mislabelled. It is
listed here as an explained change, not a new prediction.

**Replay** (`replay.ts synthetic`): 0 changed rows, 0 regressions. Its oracle check lists `fence-indented-four-en:4` and
`fence-indented-four-es:4`; the oracle check compares the fixtures with the oracle and does not depend on either engine.

### Amendment H176-2 (2026-12-07): `develop` moved; rebase, reruns and review fixes

**Status: recorded after the gates ran.** It changes no rule, prediction or gate.

While H176 waited, `develop` gained #190 (`a4ba9e3`, native panels), #175 (`ffc0bfd`, preservation guard) and the docs PR #210,
all engine 0.1.26 and none touching discovery or classification. The branch was rebased onto **B176' = `develop` at
`ffc0bfd852352da2ff75a2c98c7ca804a912fc3e`** (pre-registration `d310436`, candidate `08fce03`, the same source as `75e8f6d`), and
every gate was rerun with B176' as the comparator:

| Gate | B176 (`7b56a66`) → `75e8f6d` | B176' (`ffc0bfd`) → `08fce03` |
|---|---|---|
| 1. Twins | 13/13 fail on B176, pass on the candidate; parity case likewise | 13/13 fail on B176', pass on the candidate; parity case likewise |
| 2. History | 0/220 metric groups; 1/36 observations (the R2 label in `nested-projects`, H176-1); 0 synthetic rows | identical |
| 3. Roots | 30 roots, 1,126 common features, 595 changed, 1,411 findings removed (instruction lines), 4 added, 1 relabelled, 0 violations, 0 invalid evidence | identical |

**Review fixes** (`52e414b`, `35b936e`; see the decision). Judged against the frozen candidate on the same 30 roots
(`--baseline 08fce03 --candidate 35b936e`): 1,130 features, **0 changed**, 0 violations, 0 invalid evidence. Against B176',
`corpus:report` and `replay.ts synthetic` give the same result as the candidate (0/220 metric groups, the one `nested-projects`
label change, 0 rows).
