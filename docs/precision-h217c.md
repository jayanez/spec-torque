# Pre-registered hypothesis H217c: I1.1 is `supported` when every work document opens with a title and keeps its headings in order (#217)

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of [#172](https://github.com/jayanez/spec-torque/issues/172),
check 3 of 5. Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).
Series and shared rules: [H217a](precision-h217a.md#the-series). Serial engine chain: #216 (merged) → **#217 (this is check 3)** → #218 → #52 → H188a → 0.4.0.

**Status: frozen** on 2026-12-09, on baseline B217c below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0. **No model call and no paid labelling is authorized for #217**, so no fresh set and no blind
labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B217c = `develop` at `590282c03dea84b3846ef57e2c62c429c72d587b`** (merge of #241, engine 0.1.33, rubric `epic-heuristic-2`). The
candidate takes the next patch version, 0.1.34, and keeps it only if every gate holds.

## The gap

In B217c, I1.1 (*Standardized document structure*: organize documents by purpose using recognizable headings) is `partial` when any line
of any document is a heading of level 1 to 3 with text, else `missing`; it is not `supportable`. One heading anywhere shows the signal, but
a document set whose files have no title, no sections or jump from a title to a level-three heading is not standardized: the check is
whether **every work document has the same recognizable shape**.

## Policy

**H217c.** Exactly:

- **R1, units.** A *work document* is a document with role `spec`, `plan` or `tasks` that is not archived. Instructions and context
  documents (`AGENTS.md`, `README.md`, `research.md`, checklists) are not units. The units of I1.1 are the work documents of the scope.
- **R2, headings.** A *heading* is a line outside fenced blocks and fence lines that starts, after optional whitespace, with one to six `#`
  and a space or a tab (the engine's heading rule). Its level is the number of `#`.
- **R3, title.** A document has a *title* when its first non-blank line is a heading of level 1 with text after the `#`.
- **R4, sections.** A document has *sections* when it has at least one heading of level 2 or 3.
- **R5, order.** A document's headings are *in order* when no heading is more than one level deeper than the heading before it (the first
  heading is the title of R3, so it counts from level 1).
- **R6, status.** I1.1 is `supported` when B217c reports it `partial` (a signal exists), at least one work document exists and **every
  work document has a title, has sections and keeps its headings in order**. Otherwise it keeps the B217c status. Evidence, title and suggestion are
  unchanged; a `supported` status carries `reason.check-satisfied`.
- **R7, catalog.** `supportable: true` for I1.1; `summary.reachable` for a full scope is whatever the judge's own copy of the formula gives with I1.1
  at `supported` (recorded in the amendment that reports the run).
- **Not changed.** Discovery, roles, lines, units of other checks, every finding, traceability entry and decision, and every other practice.

Recorded limits: a document that starts with front matter or a comment before its title has no title; a Setext heading (underlined) is not a
heading; an empty work document has no title and blocks credit; a document whose headings are all level 1 has no sections; a heading's
wording is not read, so the check says the shape is regular, not that the sections are the right ones.

## Predictions

Judged per scope by `scripts/precision/h217c-judge.ts` (harness `scripts/precision/h217.ts`), which reads the headings with its own code
from the documents and the B217c status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than I1.1 are identical; for I1.1, evidence, title and suggestion are identical.
2. **P2, the target.** I1.1 is `supported` exactly when R6 holds on the B217c status, and otherwise unchanged; the only move is
   `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217c reason.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and
   the total; `summary.reachable` is the same formula with the nine supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2, I1.1)
   at `supported` and every other applicable practice at `partial`; summary counts follow the statuses; no score goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217c.test.ts` (constructs, each in English and Spanish): every document regular; no title; no sections; a level skipped; a
level-three section; a return to a higher level; a plan without headings; a heading inside a fence; a title only inside a fence; blank
lines before the title; front matter before the title; an instructions document without headings; an empty title; a deeper skip to level
four. On B217c the target cases fail and the controls pass (`SPECTORQUE_H217C_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217c (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217c>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217c>`: 0 rows changed |
| 3. Scopes | `h217c-judge.ts --baseline <B217c>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

## Why no fresh set and no blind labels

The check reads positions (the first line, heading markers, their levels), not meaning, and its prediction is exact: the judge recomputes every
unit from the text. No model is authorized for #217.

## Candidate

A `structureStandard` verifier next to `tasksOrganized` in `src/core/analyze.ts`, both registered by practice ID so the practice loop holds one
`verified` rule; `supportable: true` for I1.1 in the catalog. `ENGINE_VERSION` 0.1.33 → 0.1.34 only if H217c lands (with the README engine badge,
`npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted and the
engine stays 0.1.33.

## Replay

```sh
SPECTORQUE_H217C_BASELINE=1 npx tsx --test tests/precision-h217c.test.ts          # on a B217c engine
npx tsx --test tests/precision-h217c.test.ts
npm run corpus:report -- --baseline <B217c>
npm run precision:replay -- synthetic --baseline <B217c> --candidate <candidate>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h217c-judge.ts --baseline <B217c> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H217c: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.33, a docs-only change carries the stop record, and the series moves to H217d.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H217c-1 (2026-12-09): final run, and the earlier tests that read this checkout

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217c = `590282c` (engine 0.1.33); candidate engine 0.1.34.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 28 twins (14 constructs × EN/ES): 12 fail on B217c and all 28 pass on the candidate |
| 2. History | holds: `corpus:report` 0 of 36 observations (716 units) and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 unreadable, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): I1.1 `partial` → `supported` in 629 scopes, 152 totals raised, none lowered; distinct totals 131 → 132, maximum 21.2 → 21.5; the full-scope `reachable` is 22.4.

**What else changed with the candidate.** `scripts/precision/rubric.ts` reads I1.1 back as `partial` in `asBefore217a` and `asBefore217b` and gains `SUPPORTABLE_0_1_33` and `asBefore217c`
(this checkout as engine 0.1.33); the H217b test judges through it; the golden outputs that the new reachable maximum changes are pinned in `fixtures/golden/217c.json`
(`scripts/capture-golden-217c.ts`). In the engine, the practice loop reads the checks of C2.2 and I1.1 from one table (`VERIFIERS`).

### Amendment H217c-2 (2026-12-09): one twin added by the review, before the merge

**Status: recorded after the final run, from the quality review's mutation check.** It changes no rule, prediction or gate, and no engine code.

Removing the `documents.size > 0` guard of `structureStandard` (a scope whose only headings are in an instructions or context document still carries B217c's `partial` signal, but has no work
document, so it would be vacuously `supported`) left every twin green. The construct `no-work-document` (EN/ES, expected `partial`, a control on B217c) now pins it: 30 twins (15 constructs), 12 of
them fail on B217c, all pass on the candidate. The judge needs no change: it also requires at least one unit. Two other mutants are equivalent under R5, not gaps: counting a level-4 heading as a
section (a level-4 heading needs a level-3 one before it, which already is a section) and dropping the heading test on the first line (its `#` test already excludes fenced and indented-code starts).

### Amendment H217c-3 (2026-12-09): linear grouping, found by the review, before the merge

**Status: recorded after the final run, from the code review.** It changes no rule, prediction or gate.

`structureStandard` grouped a document's lines by copying the array for each line (quadratic in the length of a document); it now pushes onto it. The behavior is the same. **Both runs** of gate 3 on the 1,225 scopes,
baseline B217c: the first candidate (`715a9fd`) and the fixed one (`102719f`) report the same counts (629 I1.1 moves, 152 totals raised, 0 violations, 0 invalid evidence); `npm run check` 888 pass, 0 fail.

