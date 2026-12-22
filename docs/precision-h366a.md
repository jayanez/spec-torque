# Pre-registered hypothesis H366a: the modal of a requirement with an unrecognized identifier is read over its whole unit (#366)

Tracking: [#366](https://github.com/jayanez/spec-torque/issues/366), follow-up to [H366](precision-h366.md), whose independent review found the gap (finding S2,
[Amendment H366-2](precision-h366.md#amendment-h366-2-2026-12-22-independent-review)).
Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).

**Status: frozen** on 2026-12-22, on baseline B366a below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, after H366. **No model call and no paid labelling is authorized for #366**, so no fresh set and no blind labels are run
(see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B366a = `171901b8365404aaa4ef360bdb8282825701a6fe`** (the head of pull request [#425](https://github.com/jayanez/spec-torque/pull/425), engine 0.1.38, rubric
`epic-heuristic-2`). H366 is not merged when this is frozen: H366a is stacked on it and cannot merge before it. If the engine sources of #425 change before
it merges, the replay is run again on the new head and reported in an amendment. The candidate takes the next patch version, 0.1.39, and keeps it only if every
gate holds.

## The gap

H366 keeps C1.3 (*Traceable transition to implementation*) from reading `supported` while a requirement line carries an ID outside FR, NFR, REQ, R, RF and RNF. A line counts
only when the engine already admits it, and admission reads one physical line. When a requirement is hard-wrapped, its modal can sit only on an indented continuation:

```markdown
PERF-1: Page load under 2s for the
  dashboard MUST hold at p95.
```

The first line has the ID and no modal, so it is not admitted; the second has the modal and no ID in a defining position. B366a reads neither as a requirement with an
unrecognized ID, and C1.3 stays `supported` when every recognized ID is cited: the false credit of #366, decided by where a line is wrapped.

## Policy

**H366a.** Exactly:

- **R1, unit.** A *leading line* is a line H366 R1 can read for an ID: a line of an active specification document, outside fenced blocks and fence lines, that is not an
  indented continuation of the item or paragraph above it. Its *unit* is the line and the indented continuation lines directly after it. A continuation is what the
  engine already calls one (H5a): a line with text, after a list item or a line of text, that starts no block (heading, list item, table row, quote, HTML, fence, thematic break).
  The unit ends at the first line that is not an indented continuation: a blank line, a nested list item, any other block start, or an unindented line.
- **R2, admission.** The ID in the defining position of a leading line, with the shape, separator and families of H366 R1, is an *unrecognized ID* of the feature when H366 reads it
  (the leading line is admitted or is a heading), **or** when the document's lines count for requirements and the text of the unit has a normative modal. The text of the unit is its
  lines, each trimmed, joined with one space, and its modal is read as on one line: whole words, with the month of May left out (`Released in` / `May 2026` is a date).
  Only the modal is read over the unit: an FR, NFR or REQ ID on a continuation does not admit it, so the asymmetry of H171b does not widen.
- **R3, status and reason.** H366 R2 and R3 apply to the larger set of unrecognized IDs. Against B366a, three things can happen, and nothing else:
  C1.3 `supported` → `partial`; a `partial` C1.3 whose reason goes from `reason.signals-found` to `reason.unrecognized-requirements`; a longer `count` and `ids`.
  The public code, its params and its text are unchanged.
- **R4, independence.** What the engine admits as a requirement line does not change, for these lines or any other. Definitions, references, findings, decisions, evidence,
  every other practice and `summary.reachable` are unchanged.

Recorded limits: an unindented (lazy) continuation is not in the unit, because H366 reads an unindented line as its own requirement; a modal after a blank line, in a nested
list item or in a table is not read; an ID on a continuation line is not read. The lines H366 blocks on without their being requirements (success criteria, assumptions,
risks, open decisions and standards names led by such an ID) now also block when their modal, in any case (`may`, `should`), is on a continuation: always towards
`partial`, never towards credit. The other limits of H366 are unchanged.

## Predictions

Judged per scope by `scripts/precision/h366a-judge.ts` (harness `scripts/precision/h217.ts`, with the check's own judge):

0. **J0, the reader.** Without the unit rule, the judge's reader names exactly what B366a names in its reason, in every scope where C1.3 has a signal.
   The review of H366 noted that its judge copied the engine's patterns; this reader does not (it splits units first, scans the ID by hand and looks modals up word by word).
1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every practice other than C1.3 are identical; for C1.3,
   evidence, title and suggestion are identical.
2. **P2, the target.** C1.3 is `partial` exactly where B366a reads it `supported` and the judge finds an unrecognized ID, and otherwise keeps the B366a status; the reason is as R3
   says, with the judge's count and IDs.
3. **P3, scores follow.** The judge's copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and the total. Only C1 and the total may move, only
   down, and only in a scope where C1.3 moved; `summary.reachable` is unchanged; the summary counts follow the statuses.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h366a.test.ts` (21 constructs, each in English and Spanish, recognized notation REQ/NFR and RF/RNF). Seven targets: a wrapped item in a Kiro and in a Spec Kit layout; a
wrapped unmarked paragraph (the example above); the modal on the third line; a bold ID; a C1.3 already `partial`, whose reason alone moves; and a wrapped requirement that joins one
H366 already names. Fourteen controls: no modal in the unit; an FR, NFR or REQ (RF in Spanish) mention on the continuation; a date split between the lines; the modal in a nested item, after
a blank line, on an unindented line, after an unindented line, or in the next item; a fenced unit; the ID on the continuation; no separator; a plan only; a wrapped recognized requirement,
cited; and no citation (`missing` with `reason.no-evidence`). Each twin pins C1.3's status and reason and C2.3's status. On B366a the targets fail and the controls pass
(`SPECTORQUE_H366A_BASELINE=1`); on the candidate all pass. The same file pins the judge's reader.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B366a (targets) and pass on the candidate; the H366 and H217a twins still pass; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B366a>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B366a>`: 0 rows changed |
| 3. Scopes | `h366a-judge.ts --baseline <B366a>`: **0 violations** of J0, P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

Where a suite check of gate 1 fails in the run's container on a test that fails identically on B366a, the gate does not hold yet: it is recorded as *pending a run on the owner's
machine*, as for H366, and H366a does not merge until that run passes.

Power is a measurement, not a gate: the scopes where C1.3 moves, where only its reason moves and where its list grows, the totals lowered, and the families of the newly read IDs. Zero moves
on the earlier roots does not stop H366a: the twins and the golden set carry the case. No count was measured on the earlier roots before this freeze.

## Why no fresh set and no blind labels

As for H366: the check reads positions, an ID's shape and a closed list of modal words, not meaning, and its prediction is exact, because the judge recomputes every unrecognized ID from the
text. No model is authorized for #366.

## Candidate

`unrecognizedOf` in `src/core/analyze.ts` reads the modal over the unit; `unrecognizedDefiningId` in `src/core/line-start.ts`, the reason code and both locales are unchanged. Each
continuation is read for one leading line only, so the time stays linear, and `tests/analyze-growth.test.ts` gets a shape for it. A golden set with a wrapped requirement is pinned in
`fixtures/golden/366a.json`; no earlier golden output changes. `ENGINE_VERSION` 0.1.38 → 0.1.39 only if H366a lands (with the README engine badge, `docs/architecture.md`,
`docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); the rubric stays `epic-heuristic-2`. Otherwise the candidate is reverted and the engine stays 0.1.38.

## Replay

```sh
SPECTORQUE_H366A_BASELINE=1 npx tsx --test tests/precision-h366a.test.ts          # on a B366a engine
npx tsx --test tests/precision-h366a.test.ts tests/precision-h366.test.ts tests/precision-h217a.test.ts
npm run corpus:report -- --baseline <B366a>
npm run precision:replay -- synthetic --baseline <B366a> --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h366a-judge.ts --baseline <B366a> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H366a: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.38 and a docs-only change carries the stop record.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H366a-1 (2026-12-22): final run

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen in `bca9d7b` against B366a = `171901b` (engine 0.1.38); candidate `c13f7b9` (engine 0.1.39). The head of #425 was still `171901b` when this was recorded.

| Gate | Result |
|---|---|
| 1. Twins and checks | twins hold; **suite checks pending a run on the owner's machine**: 42 twins (21 constructs × EN/ES): 14 fail on B366a (the seven target constructs) and all 42 pass on the candidate; the H366 and H217a twins pass; `npm run package:integrations` passes. `npm run check` and `claude plugin test integrations/claude` fail on tests that fail on B366a too (see below) |
| 2. History | holds: `corpus:report` 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,227 scopes (97 calibration and golden, 1,130 features of the 30 earlier roots, 0 over the limit, 0 unreadable), **0 violations** of J0, P1–P3 and P5, 0 invalid evidence. J0 checked the reader against B366a in the 387 scopes where C1.3 has a signal |

**Failures outside H366a, in this container.** `npm run check`: 1 of 1,293 tests fails, `git plumbing: a deterministic commit and annotated tag…` (`tests/directory-artifacts.test.ts`; the git here prints the
commit date with `+00:00`, not `Z`), and that file fails the same test on B366a. The command stops there, so its build step did not run; `package:integrations` runs the same build and passes.
`claude plugin test integrations/claude` (Claude Code 2.1.355): 26 of 28 on B366a and on the candidate; the same two Spanish-language pane tests fail in both. They are the failures H366 recorded.

**Power** (a measurement, not a gate). C1.3 changes in 12 scopes, each with one newly read ID:

| Change | Scopes |
|---|---|
| `supported` → `partial` | 4: the new golden set and 3 features of two earlier roots |
| reason only (`reason.signals-found` → `reason.unrecognized-requirements`) | 2 |
| a longer list of IDs | 6 |

The new IDs are eight `SC-`, three `TG-` and the `PERF-1` of the golden set. Three totals are lowered, by 0.3 each, and none raised; distinct totals 130 → 130, maximum 22.2 → 22.2; `summary.reachable` unchanged.

The three public features that lose credit are all decided by a Spec Kit success criterion whose `MUST` is in a wrapped side note: `SC-005: … Because enforcement is by guidance, this MUST be tested`,
and `SC-004` twice (`… regression coverage …, which this feature MUST NOT modify`). None is a requirement in a family such as `PERF-`. So the earlier roots show that the rule is safe and rarely moves
anything, and give no example of the false credit it was written for; the twins and the golden set carry that case. Whether a success criterion is a requirement that tasks must reach is the product
reading H366 left open.

**The judge's reader.** Besides J0, it was compared with the engine's own C1.3 reason on 40,000 generated documents: over the leading line alone on B366a, before the freeze, and over the unit on the
candidate. Both gave 0 differences. The generator is not kept in the repository.

**Not done.** The independent review of the exact head commit that AGENTS.md asks for before a merge.

### Amendment H366a-2 (2026-12-22): replay on the updated head of #425

**Status: recorded after every gate ran again.** It changes no rule, prediction or gate. H366a-1 stands as the record of the first run.

#425 moved from `171901b` to `8bbc403` before it merged. Its Amendment H366-3 changes the engine sources: a recognized family behind a hyphen-joined namespace (`VPC-REQ-01`, `SRS-RF-01`) is recognized, and
the reason text is reworded. As registered above, the replay runs again on that head: B366a is now `8bbc403ddaa7ee17f3bd9e91575892e60712f651` (engine 0.1.38), and the candidate is `e682fbf` (engine 0.1.39), the
merge of that head into this branch. H366a's change to `src/core/analyze.ts` is the same; it takes the correction through `unrecognizedDefiningId`.

**Changed in the harness, before this run.** The judge's reader treats a recognized family directly before the number as recognized, behind a namespace too; otherwise it would have reported the baseline's own
correction as a violation. P2 now also judges the English text of the reason, which the first version did not. `tests/precision-h366a-sync.test.ts` pins both, with four new twins (a wrapped namespaced ID, alone
and beside a wrapped `PERF-1`, EN/ES) and the changes the judge must reject. The 42 frozen twins are unchanged. `fixtures/golden/366a.json` is captured again; only the reason text differs.

| Gate | Result |
|---|---|
| 1. Twins and checks | twins hold; **suite checks still pending**: on B366a the frozen twins read as before (14 fail, the seven target constructs) and, of the four new ones, the two with a wrapped `PERF-1` fail; all 46 pass on the candidate, with the H366, H366-3 and H217a twins and `npm run package:integrations`. `npm run check`: 1,308 tests, 1,251 pass, 56 skipped, 1 fails. `claude plugin test integrations/claude` (Claude Code 2.1.355): 26 of 28 |
| 2. History | holds: 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,227 scopes, 30 of 30 roots read, **0 violations** of J0, P1–P3 and P5, 0 invalid evidence; J0 checked in 387 scopes |

**Power** is the same as in H366a-1: 4 scopes `supported` → `partial`, 2 with only the reason changed, 6 with a longer list; the same families of new IDs (eight `SC-`, three `TG-`, one `PERF-`); 3 totals lowered, none raised.
The judge's reader and the engine again agree on 40,000 generated documents, now with namespaced IDs among them.

**Correction to H366a-1: the two plugin test failures do not come from the container.** The Spanish-pane tests expect the severity `warning`, and since `35c3647` the pane renders `aviso`, so they fail on any machine.
#418 corrects those tests. With #418 merged onto this candidate in a throwaway worktree, `claude plugin test` passes 30 of 30. That is early evidence, not the gate: `claude plugin test` cannot pass here until
#418 is merged. The `npm run check` failure does belong to the container (the git date format above): the same command passes in CI on Linux, macOS and Windows for `8bbc403`.

**Not done.** The suite checks on the owner's machine, and the independent review of the exact head commit.

### Amendment H366a-3 (2026-12-22): independent review, and replay on the later heads of #425

**Status: recorded after the independent review of `c704a1c` and after every gate ran again.** It changes no rule, prediction or gate, and the engine change is the one of `c13f7b9`.

**Replays.** #425 moved twice more. `6fc2192` (Amendment H366-4) changes the end of the reason text; `6a338a7` (Amendment H366-5) changes records only. The gates ran on both:

| Run | B366a | Candidate | Result |
|---|---|---|---|
| 1 (H366a-1) | `171901b` | `c13f7b9` | gates 2 and 3 hold |
| 2 (H366a-2) | `8bbc403` | `e682fbf` | the same |
| 3 | `6fc2192` | `cd0bacc` | the same |
| 4 | `6a338a7` | `c9b28d5` | the same, with the stricter judge below |

In runs 3 and 4: 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions; 1,227 scopes, 30 of 30 roots read, 0 violations, 0 invalid evidence, J0
checked in 387 scopes. The power is the one of H366a-1. `fixtures/golden/366a.json` was captured again for the reason text only. All 46 twins pass.

**Review.** A reviewer on a different model from the author's reviewed `c704a1c` against `8bbc403`: approve with changes, no blocking finding and no defect in the engine change. It reran gates 2 and 3 with the results of H366a-2, and
its own 60,000 generated documents gave 0 differences between the engine and the judge's reader. Findings and their resolution:

1. **"Hard-wrapped" claimed too much.** Only an *indented* continuation is read. `PERF-1: Page load under 2s for the` / `dashboard MUST hold at p95.` with no indent, a common way to wrap a paragraph, still reads `supported`. That is a
   limit of the frozen rule, but two sentences read as if the gap were closed. `CHANGELOG.md`, `docs/rubric.md` and `docs/es.md` now say "indented" and name the gap.
2. **The lines that newly block were listed incompletely.** Any modal counts, not only *may* and *should*. Besides the frozen list, these now block when the modal is on an indented continuation: a user story with its
   acceptance text (`- US-1: Login` / `  WHEN opened THEN it SHOULD load.`), and text in an HTML comment, whether the whole block is a comment or a trailing comment wraps. H366 already blocked the one-line forms. All move towards `partial`.
3. **When the candidate was written.** Git shows the order of the commits (`bca9d7b`, then `c13f7b9` 69 seconds later), not when the code was written. The working log shows this order: the design, with the function to change and the
   helpers to reuse, was settled in the plan approved before the freeze; the judge and the twins were written and run on B366a; the freeze was committed; and the engine change was written to a file about 30 seconds after that commit. No count was
   measured on the earlier roots before the freeze. So "before the candidate exists" holds for the code, not for its design, and rests on that log, which is not in the repository.
4. **Further shapes that are not read.** The unit also ends at an indented line that starts a block by its first characters: `>=` (quote), `<` (HTML), `|` (table) or `2027.` (ordered list). `- PERF-1: availability` / `  >= 99.9% MUST hold.`
   stays `supported`. This follows R1.
5. **The judge is less independent than its description says.** Its block starts, scenario steps and FR, NFR or REQ mentions follow the engine's closely, so it cannot show a line that both misread (points 2 and 4). It also did not compare
   the rubric version or `summary.notApplicable`. P1 now judges the schema and rubric versions and P3 that count, with a test for each; run 4 used this judge.

**Suite checks in the container**, on `c9b28d5` and on its merge with `develop` `2dea8a8`, which contains #418:

| Tree | `npm run check` | `claude plugin test integrations/claude` |
|---|---|---|
| `c9b28d5` | 1,311 tests, 1,254 pass, 56 skipped, 1 fails (the git date format of H366a-1) | not run: the two stale tests of H366a-2 are still in this tree |
| merged with `develop` | the same | 31 of 31 |

**Not done.** The run of both suite checks on the owner's machine, which gate 1 still needs.

### Amendment H366a-4 (2026-12-22): the branch on `develop`, after #425

**Status: recorded after the merge of #425 into `develop` (`5dff684`).** It changes no rule, prediction, gate, code or result.

`c1b8714` merges `develop` `5dff684`, with #418, #425 and #428, into this branch, with no conflicts. `src/core`, `fixtures` and `scripts/precision` are byte for byte those of `c9b28d5`, the candidate of run 4 (H366a-3), and #425 added only
records after `6a338a7`, the baseline of that run. So the replay is not run again. The other changes of `develop` are in the workbench, its texts, the Claude pane and CI.

| Suite check in the container, on `c1b8714` | Result |
|---|---|
| `npm run check` | 1,311 tests, 1,254 pass, 56 skipped, 1 fails: the git date format of H366a-1 |
| `claude plugin test integrations/claude`, after `npm run package:claude` | 31 of 31 |
| `npm run package:integrations` | passes |

**Not done.** The run of both suite checks on the owner's machine, which gate 1 still needs.

### Amendment H366a-5 (2026-12-22): independent review of `44b2d50`

**Status: recorded after the independent review of `44b2d50` against `develop` `5dff684`.** It changes no rule, prediction, gate or engine code.

**Review.** A second reviewer, also on a different model from the author's, approved `44b2d50` with changes: no blocking finding and no defect in the engine change. It reran gates 2 and 3 on `5dff684` and `44b2d50`, with the results of
H366a-3: 0 of 36 observations, 0 of 220 metric groups and 0 synthetic rows changed; 1,227 scopes, 30 roots, 0 violations, 0 invalid evidence, 4 status moves, 2 reason-only moves, 6 longer lists and 3 totals lowered. In the container it got
the suite results of H366a-4. Findings and their resolution:

1. **The CHANGELOG still claimed too much.** Its 0.1.38 entry said that a modal on an indented continuation line is read, without the shapes of H366a-3, point 4. `- PERF-1: availability` / `  >= 99.9% MUST hold.` and `- PERF-1: Page load` /
   `under 2s` / `  MUST hold.` (indented, but after an unindented line) still read `supported`. The CHANGELOG and the limits of the decision entry now name them.
2. **H366a-3, point 5, said "with a test for each", but the schema version had none.** `tests/precision-h366a-sync.test.ts` now has that case.
3. **"The rule is safe" (H366a-1) claims more than the gates show.** They show that the candidate moves only what the rule predicts, and rarely. All three public moves are on success criteria, and whether those should block is open.
   The decision entry says so now.
4. **The history carries a stray gitlink.** `4e2bb80` added a reviewer's worktree by mistake and `cd0bacc` removed it. No tree after `cd0bacc` has it. It stays in the history, because rewriting or squashing the branch would lose the commit order
   that shows the freeze.

**Not done.** The run of both suite checks on the owner's machine, which gate 1 still needs.

### Amendment H366a-6 (2026-12-22): gate 1 suite checks on the owner's machine

**Status: recorded after the owner's run.** It only records results. It changes no rule, prediction, gate or code.

**Environment:** macOS 27.2.1 (26B131) arm64, Node.js v22.20.0, git 2.54.0 (Apple Git-157), Claude Code 2.1.311.

**What was run.** `553baa8` (tree `0872e1a`), the head of #427 at the time, on a detached checkout. It contains `develop` `5dff684`, with #418, #425 and #428.

| Command | Result |
|---|---|
| `npm run check` | 1,311 tests, 1,257 pass, 0 fail, 54 skipped; type check and build without errors |
| `npm run package:claude` | passes: `spectorque-claude-0.6.0.zip`, SHA-256 `ec26dcd9999da789d79c03183b8c806a95949fd9f1f0e315d14ac97bc20e9eb7` |
| `claude plugin test integrations/claude`, after `npm run package:claude` | 31 pass, 0 fail |

**Gate 1 holds**, and with it the three gates. The git date test that fails in the run's container (H366a-1) passes here, and so do the two Spanish-pane tests that #418 corrected (H366a-2).

**Limits of this record:**
- The results were read from the terminal. The exit codes were not printed, so "passes" rests on the totals and on the absence of errors. The start of `npm run check` was outside the captured lines; the run is identified by its totals and
  by the build that follows it.
- The revision was identified from the checkout and its reflog, not from the output of the commands.
- The results are for `553baa8`. The commit that adds this amendment changes only this document, `docs/precision-decisions.md` and a link in `docs/precision-h366.md`.
- They do not cover interactive host acceptance.
