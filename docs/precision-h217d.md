# Pre-registered hypothesis H217d: C1.1 is `supported` when every specification document states required behavior from a user's perspective (#217)

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of [#172](https://github.com/jayanez/spec-torque/issues/172),
check 4 of 5. Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).
Series and shared rules: [H217a](precision-h217a.md#the-series). Serial engine chain: #216 (merged) → **#217 (this is check 4)** → #218 → #52 → H188a → 0.4.0.

**Status: frozen** on 2026-12-09, on baseline B217d below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0. **No model call and no paid labelling is authorized for #217**, so no fresh set and no blind
labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B217d = `develop` at `59125aff830a0414d83dd40233a0abd658c99842`** (merge of #242, engine 0.1.34, rubric `epic-heuristic-2`). The
candidate takes the next patch version, 0.1.35, and keeps it only if every gate holds.

## The gap

In B217d, C1.1 (*Behavioral product specification*: state required behavior from the user or system perspective) is `partial` when the
specification documents hold an admitted requirement line and some other specification line outside headings names an actor (a generic actor
word, a user story or a role noun in actor position); else `missing` (`unknown` without a specification). It is not `supportable`. One
requirement and one line naming a user anywhere show the signal, but a specification document that states obligations and never says who wants
the behavior, or what happens, is not behavioral: the check is whether **every specification document has both a required behavior and a user
story or scenario**.

## Policy

**H217d.** Exactly:

- **R1, units.** A *specification document* is a document with role `spec` that is not archived. Plans, tasks, instructions and context
  documents are not units. The units of C1.1 are the specification documents of the scope.
- **R2, lines.** Only lines outside fenced blocks and fence lines are read.
- **R3, story.** A line is a *user story* when it contains `as a <role>, I want|need|can|would like|should|must` or `como <rol>,
  quiero|necesito|puedo|deseo|me gustaría` (an article optional, a role of one to four words), in any case.
- **R4, scenario.** A line is a *scenario step* when it starts, after indentation and an optional `-` or `*` marker, with the word GIVEN,
  WHEN, THEN, DADO, CUANDO or ENTONCES, in any case.
- **R5, required.** A line is *required behavior* when it contains, as a whole word, MUST, SHALL, SHOULD, DEBE, DEBEN, DEBERÁ, DEBERÁN,
  DEBERÍA or DEBERÍAN, in any case. MAY and PUEDE grant permission and are not required behavior.
- **R6, behavioral.** A document is *behavioral* when it has a required line and a user story or a scenario step.
- **R7, status.** C1.1 is `supported` when B217d reports it `partial` (a signal exists), at least one specification document exists and **every
  specification document is behavioral**. Otherwise it keeps the B217d status. Evidence, title and suggestion are unchanged; a `supported`
  status carries `reason.check-satisfied`.
- **R8, catalog.** `supportable: true` for C1.1; `summary.reachable` for a full scope is whatever the judge's own copy of the formula gives with C1.1
  at `supported` (recorded in the amendment that reports the run).
- **Not changed.** Discovery, roles, lines, units of other checks, every finding, traceability entry and decision, and every other practice.

Recorded limits: the check reads words, not meaning: a story or a scenario step says the behavior is told from a user's side, not that the
behavior is correct, complete or testable; a specification written without user stories or Given/When/Then steps (for example a purely
technical one) stays `partial`; a story or scenario step, or a modal word, only inside a fenced block does not count; permission (MAY, PUEDE)
is not required behavior; a hard-wrapped story whose halves are on two lines does not match; every specification document of a feature
must qualify, so one plain `spec-*.md` keeps the practice `partial`.

## Predictions

Judged per scope by `scripts/precision/h217d-judge.ts` (harness `scripts/precision/h217.ts`), which reads the lines with its own code
from the documents and the B217d status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than C1.1 are identical; for C1.1, evidence, title and suggestion are identical.
2. **P2, the target.** C1.1 is `supported` exactly when R7 holds on the B217d status, and otherwise unchanged; the only move is
   `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217d reason.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and
   the total; `summary.reachable` is the same formula with the ten supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2, I1.1,
   C1.1) at `supported` and every other applicable practice at `partial`; summary counts follow the statuses; no score goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217d.test.ts` (constructs, each in English and Spanish): a story and a required line; a scenario step and a required line; a
nested scenario step; SHOULD / DEBERÍA as required; a lowercase required word; plan and tasks documents beside a behavioral specification; a
required line with no story or scenario; permission only (MAY / PUEDE); a story only inside a fence; a second specification document that is
plain; a second one that is behavioral; a story with no required line (`missing`). On B217d the target cases fail and the controls pass
(`SPECTORQUE_H217D_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217d (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217d>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217d>`: 0 rows changed |
| 3. Scopes | `h217d-judge.ts --baseline <B217d>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

## Why no fresh set and no blind labels

The check reads words and positions (a story pattern, a step keyword, a modal word, fences), not meaning, and its prediction is exact: the judge
recomputes every unit from the text. No model is authorized for #217.

## Candidate

A `behavioralSpecification` verifier next to `tasksOrganized` and `structureStandard` in `src/core/analyze.ts`, registered by practice ID in
`VERIFIERS`; `supportable: true` for C1.1 in the catalog. `ENGINE_VERSION` 0.1.34 → 0.1.35 only if H217d lands (with the README engine badge,
`npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted and the
engine stays 0.1.34.

## Replay

```sh
SPECTORQUE_H217D_BASELINE=1 npx tsx --test tests/precision-h217d.test.ts          # on a B217d engine
npx tsx --test tests/precision-h217d.test.ts
npm run corpus:report -- --baseline <B217d>
npm run precision:replay -- synthetic --baseline <B217d> --candidate <candidate>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h217d-judge.ts --baseline <B217d> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H217d: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.34, a docs-only change carries the stop record, and the series moves to H217e.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H217d-1 (2026-12-09): final run, and the earlier tests that read this checkout

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217d = `59125af` (engine 0.1.34); candidate engine 0.1.35.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 24 twins (12 constructs × EN/ES): 14 fail on B217d and all 24 pass on the candidate |
| 2. History | holds: `corpus:report` 0 of 36 observations (716 units) and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 unreadable, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): C1.1 `partial` → `supported` in 174 scopes, 83 totals raised, none lowered; distinct totals 132 → 134, maximum 21.5 → 21.9; the full-scope `reachable` is 22.8.

**What else changed with the candidate.** `scripts/precision/rubric.ts` reads C1.1 back as `partial` in `asBefore217a`, `asBefore217b` and `asBefore217c` and gains `SUPPORTABLE_0_1_34` and `asBefore217d`
(this checkout as engine 0.1.34); the H217c test and the H104 actor twins (`tests/actors.test.ts`, which pin the actor signal) judge through it; the golden outputs that the new reachable maximum changes
are pinned in `fixtures/golden/217d.json` (`scripts/capture-golden-217d.ts`). In the engine, `structureStandard` and `behavioralSpecification` share one `documentsOf` grouping and both are registered in `VERIFIERS`.
