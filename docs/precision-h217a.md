# Pre-registered hypothesis H217a: C2.3 and C1.3 trace directions are `supported` when every unit holds (#217)

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of [#172](https://github.com/jayanez/spec-torque/issues/172),
check 1 of 5. Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).
Serial engine chain: #216 (merged) → **#217 (this)** → #218 → #52 → H188a → 0.4.0.

**Status: frozen** on 2026-12-09, on baseline B217a below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0. **No model call and no paid labelling is authorized for #217**, so no fresh set and no
blind labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## The series

#217 adds five automatic checks, one at a time, in this order, each a separate pre-registered hypothesis, a separate pull request and
a separate engine patch version, each starting from `develop` after the previous one merged: **H217a** C2.3 and C1.3 trace directions
(this page), H217b C2.2 task organization, H217c I1.1 standardized document structure, H217d C1.1 behavioral product specification,
H217e C2.1 technical context and foundations. The rules that bind every check (from #172):

- `supported` means **every unit**: no threshold (at 90 % six more features passed the trace check and no total changed).
- **Notation must not decide credit** (#171): FR, NFR, REQ and R read like RF and RNF.
- A practice becomes `supportable` in `src/core/catalog.ts` **only with its check**, and the check bumps `ENGINE_VERSION`.
- A check only ever moves a practice **`partial` → `supported`**: a `missing`, `unknown` or `not_applicable` status never changes, no
  finding, reference, decision or evidence item changes, and no dimension score or total goes down. The score effect is the levels
  formula of #172 applied to the new statuses; `summary.reachable` rises with each practice that becomes supportable.
- Heuristic checks are not human judgment (CONSTITUTION §4): `supported` says a deterministic check holds for every unit it reads,
  never that the work is correct. The shared harness is `scripts/precision/h217.ts`; each check has its own judge.

## Baseline engine

**B217a = `develop` at `10e4a6c27524cf134a0bcf753ae300bb4495a90d`** (merge of #236, engine 0.1.31, rubric `epic-heuristic-2`). The
candidate takes the next patch version, 0.1.32, and keeps it only if every gate holds.

## The gap

In B217a, C2.3 (*Requirements-to-implementation traceability*) and C1.3 (*Traceable transition to implementation*) are the same rule:
`partial` when a plan or tasks line cites a requirement ID (read from the line, ranges expanded), else `missing`. They are not
`supportable`, so no scope can be verified by them. #172 measured 63 of 101 real features passing both directions under a stricter
reading; the practices are two directions of one trace:

- **C2.3, tasks cite requirements.** Every task names the requirement it serves.
- **C1.3, requirements are reached by tasks.** Every requirement is named by some task.

Plain reference coverage elsewhere (a plan line citing an ID, I2.3's references) stays the `partial` signal it is: it is shown as a
coverage signal and earns no verification.

## Policy

**H217a.** Exactly:

- **R1, C2.3 units.** A *task* is a Markdown list item (`-`, `*`, `+` or `1.`/`1)`) whose first text is a checkbox, `[ ]`, `[x]` or
  `[X]`, in a document with role `tasks`, outside fenced blocks, together with its hard-wrapped continuation lines (the unit rule the
  engine uses for I1.2). A heading, a nested sub-bullet or a plain list item without a checkbox is not a task and is not part of one.
  The units of C2.3 are the tasks of the feature's tasks documents.
- **R2, covered.** A task is covered when a reference on one of its lines **resolves**: it names an ID that the feature's specification
  documents define or state on an admitted requirement line (the resolution I2.3 uses, so `traceability[].resolved`), and is not
  qualified by another specification. An undefined or other-specification citation does not cover a task. A range covers every ID it
  expands to (H173a). A citation on a heading above, or on a nested line below, covers nothing.
- **R3, C1.3 units.** The units of C1.3 are the requirement IDs **defined** in the feature's specification documents, each once, in the
  defining positions the engine reads for I1.2 (`definitionsIn`): any family (FR, NFR, REQ, R, RF, RNF) alike.
- **R4, reached.** A requirement is reached when a reference that resolves, on a line of a `tasks` document (any line, a heading
  included), names it. A plan document or a specification line reaches nothing for C1.3.
- **R5, status.** C2.3 is `supported` when the feature has at least one task and every task is covered; C1.3 is `supported` when the
  feature defines at least one requirement and every one is reached. Otherwise the practice keeps the status it has in B217a
  (`partial` with a reference, `missing` without, `unknown` outside a single feature or without the roles). Evidence, the reason
  text of a non-`supported` status and the suggestion are unchanged; a `supported` status carries `reason.check-satisfied`.
- **R6, catalog.** `supportable: true` for C1.3 and C2.3. `summary.reachable` for a full scope rises from 21.2 to 21.8.
- **Not changed.** Discovery, roles, lines, units of other checks, I2.3 and every finding, traceability entry and decision.

Recorded limits: a task without a checkbox (a table row, a plain list) has no unit, so a tasks document that only has them cannot make
C2.3 `supported`; citations on a phase heading do not cover the tasks under it, and a citation under a task (a sub-bullet) does not cover
it; every defined requirement is a unit, including non-functional ones and a requirement a later line calls removed; a citation shows
that a task names a requirement, not that it implements it (the rubric's own caveat).

## Predictions

Judged per scope by `scripts/precision/h217a-judge.ts` (harness `scripts/precision/h217.ts`), which reads the units with its own code
from the B217a engine's output (task items from the document text, resolving citations from B217a `traceability`, defined IDs from
B217a `definitionsIn`):

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than C1.3 and C2.3 are identical. For the two targets, evidence, title and suggestion are identical.
2. **P2, the targets.** C2.3 and C1.3 are `supported` exactly when R5 holds on the B217a statuses, and otherwise unchanged; the only move
   is `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217a reason.
3. **P3, scores follow.** Each dimension score is the judge's own copy of the `epic-heuristic-2` formula applied to the candidate
   statuses; the total is their sum; `summary.reachable` is the same formula with the seven supportable practices (E1.2, E1.4, E2.1,
   I1.2, I2.2, C1.3, C2.3) at `supported` and every other applicable practice at `partial`; the summary counts follow the statuses; no
   dimension score and no total goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row: neither tool reads these statuses.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217a.test.ts` (15 constructs, each in English and Spanish, notation FR/NFR and RF/RNF): every unit covered; a task
uncited; a requirement unreached; a range; a non-functional requirement reached and unreached; an undefined citation; a plan-only
citation; a list without checkboxes; a wrapped task; a checkbox inside a fence; a phase-heading citation; a sub-bullet citation; no
citation; a checked task. On B217a the target cases fail and the controls pass (`SPECTORQUE_H217A_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217a (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217a>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217a>`: 0 rows changed |
| 3. Scopes | `h217a-judge.ts --baseline <B217a>`: **0 violations** of P1–P3 and P5 over every calibration root and feature (36 roots), every golden set (20) and the [earlier roots](#roots), and at least one scope judged |

## Roots

The 30 distinct public repositories of the earlier Spec Kit sets `h6`, `h6a`, `h6a-2`, `h7` and `h7-2`
(`fixtures/precision/*-sources.json`), each at its pinned commit, shallow-fetched by `scripts/precision/h188-roots.ts` into the
git-ignored `.spec-torque/precision/roots-h188/`. They were chosen for earlier hypotheses, not for this check, so they are earlier
roots, not a fresh set. A root that cannot be fetched is listed, never substituted; an unreadable root fails the run. A feature over
the 500-document limit is listed, not dropped. The counts of scopes in which each target moves are recorded as the check's power; they
are a measurement, not a gate.

## Why no fresh set and no blind labels

The check reads positions (a checkbox item, an ID that resolves, an ID in a defining position), not meaning, and its prediction is
exact: the judge recomputes every unit from the text. A blind label would measure whether a citation means "implements", which the
rubric already says a link does not prove; that is outside what `supported` claims. No model is authorized for #217.

## Candidate

`resolveReferences` (the resolution I2.3 reports, moved ahead of the practices so they can read it) and one branch in `evaluateSpecial`
for C1.3 and C2.3; `supportable: true` for both in the catalog. `ENGINE_VERSION` 0.1.31 → 0.1.32 only if H217a lands (with the README
engine badge, `npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate
is reverted and the engine stays 0.1.31.

## Replay

```sh
SPECTORQUE_H217A_BASELINE=1 npx tsx --test tests/precision-h217a.test.ts          # on a B217a engine
npx tsx --test tests/precision-h217a.test.ts
npm run corpus:report -- --baseline <B217a>
npm run precision:replay -- synthetic --baseline <B217a> --candidate <candidate>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h217a-judge.ts --baseline <B217a> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H217a: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.31, a docs-only change carries the stop record, and the series moves to H217b.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H217a-1 (2026-12-09): harness smoke run, before the candidate

**Status: recorded before the candidate exists.** It changes no rule, prediction or gate. The judge was run once with an earlier commit of
the same engine (`261eb40`, engine 0.1.31) as baseline and B217a as "candidate", only to prove the harness reads every scope: 1,225 scopes
(95 calibration and golden, 1,130 features of the 30 roots), 0 unreadable roots, 0 over the limit. The two arms are the same engine, so the
only violations are the expected ones: `reachable` (the judge already predicts 21.8) in every scope, and the judge's prediction of a
`supported` C1.3 or C2.3 where the engine, unchanged, still says `partial` (267 practice results).

### Amendment H217a-2 (2026-12-09): final run, and the earlier tests that read this checkout

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217a = `10e4a6c` (engine 0.1.31); candidate engine 0.1.32 (`6d0549c`).

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: the 30 twins (15 constructs × EN/ES): 28 fail on B217a (the two no-citation controls pass) and all 30 pass on the candidate; `npm run check` 810 pass, 0 fail, 42 skipped; `npm run package:integrations` and `claude plugin test integrations/claude` (28/28) pass |
| 2. History | holds: `corpus:report` 0 of 36 observations (716 units) and 0 of 220 metric groups changed, 0 disagreements; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 unreadable, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): C1.3 `partial` → `supported` in 176 scopes and C2.3 in 91 (184 scopes changed, 110 totals raised, none lowered,
none from unscored); distinct totals 126 → 131, maximum total 20.4 → 21.0 (reachable 21.2 → 21.8).

**What else changed with the candidate.** Tests of earlier hypotheses pinned statuses that the trace checks now lift, or compared an older engine
with this checkout; each keeps judging its own hypothesis: the H171, H171a and H171b twins list C1.3 and C2.3 `supported` for the cases whose tasks
cover every unit (an override map like H171b's for I1.2); the H171b cross-version judge reads this checkout through `asBefore217a`
(`scripts/precision/rubric.ts`, C1.3 and C2.3 `partial` again and the scores recomputed); `asRubric1` takes the five practices that
`epic-heuristic-1` was defined with; the H172 judge's `judge` accepts the supportable set as a third argument (its default is the frozen five); the golden
outputs that the new reachable maximum changes are pinned in `fixtures/golden/217a.json` (`scripts/capture-golden-217a.ts`).

### Amendment H217a-3 (2026-12-09): one twin added by the review, before the merge

**Status: recorded after the final run, from the quality review's mutation check.** It changes no rule, prediction or gate, and no engine code.

Removing the `definitions.size > 0` guard of C1.3 (a specification that only mentions an ID, never defines it, would make C1.3 vacuously `supported`)
left every twin green. The construct `mentioned-only` (EN/ES: the ID appears on a requirement line but not in a defining position, and a task cites it:
C1.3 stays `partial`, C2.3 `supported`) now pins it: 32 twins (16 constructs), 30 of them fail on B217a (both `no-citation` controls pass), all pass on the
candidate. The judge needs no change: its C1.3 unit set is the same `definitionsIn` and an empty set predicts no lift (checked by the judge run, which is unchanged).

The review also made the harness's P3 stricter (`summary.assessedDimensions` and `summary.maximum` are now compared) and the guard of `evaluateSpecial` simpler
(same behavior). **Both runs** of gate 3 on the 1,225 scopes, baseline B217a: the first harness (`6d0549c`) and the stricter one (`2e0d304`) report the same
counts (176 C1.3 and 91 C2.3 moves, 184 scopes changed, 110 totals raised, 0 violations, 0 invalid evidence).
