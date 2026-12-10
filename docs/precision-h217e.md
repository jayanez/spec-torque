# Pre-registered hypothesis H217e: C2.1 is `supported` when every plan document has a technical-context section (#217)

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of [#172](https://github.com/jayanez/spec-torque/issues/172),
check 5 of 5. Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).
Series and shared rules: [H217a](precision-h217a.md#the-series). Serial engine chain: #216 (merged) → **#217 (this is check 5, the last)** → #218 → #52 → H188a → 0.4.0.

**Status: frozen** on 2026-12-10, on baseline B217e below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0. **No model call and no paid labelling is authorized for #217**, so no fresh set and no blind
labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B217e = `develop` at `52fb15915da1ee2bfbc846da77b8cac19e27f4cc`** (merge of #245, engine 0.1.35, rubric `epic-heuristic-2`). The
candidate takes the next patch version, 0.1.36, and keeps it only if every gate holds.

## The gap

In B217e, C2.1 (*Technical context and foundations*: document the technical context and required compatibility in the plan) is `partial`
when some line of a plan document names the topic (`technical context`, `architecture`, `tech stack` and their Spanish forms), and a heading
counts only when content follows it; it is not `supportable`. One plan that has the section and a second plan that never mentions it read the
same as two plans that both have it. The check is whether **every plan document has a technical-context section with content**.

## Policy

**H217e.** Exactly:

- **R1, units.** A *unit* is an active (not archived) document with role `plan`. A scope with no plan document has no unit.
- **R2, section.** A plan document *has a technical-context section* when it has a heading line (a line that starts, after optional whitespace,
  with one to six `#` and a space or tab, outside fenced blocks and fence lines) whose text contains, as a whole word and in any letter case, one
  of `technical context`, `architecture`, `tech stack`, `contexto técnico`, `arquitectura`, `tecnologías`, and whose next non-blank line in the
  document is not a heading line (it has content). Text is read in Unicode normalization form C.
- **R3, status.** C2.1 is `supported` when B217e reports it `partial` (a signal exists), at least one unit exists and **every unit has a
  technical-context section**. Otherwise it keeps the B217e status. Evidence, title and suggestion are unchanged; a `supported` status carries
  `reason.check-satisfied`.
- **R4, catalog.** `supportable: true` for C2.1; `summary.reachable` for a full scope is whatever the judge's own copy of the formula gives
  with C2.1 at `supported` (recorded in the amendment that reports the run).
- **Not changed.** Discovery, roles, lines, units of other checks, every finding, traceability entry and decision, and every other practice.

Recorded limits: the section is found by its heading, so a plan that states its architecture only in prose, or under a heading with another
name ("Stack", "Foundations", "Compatibility"), has no section; a heading that merely contains the word ("Architecture decisions that were
rejected") counts; a section whose first line is a fence or a table counts as content; the check says every plan has a titled section with
something under it, not that its content is accurate, complete or states compatibility.

## Predictions

Judged per scope by `scripts/precision/h217e-judge.ts` (harness `scripts/precision/h217.ts`), which reads the plan documents with its own
code and the B217e status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than C2.1 are identical; for C2.1, evidence, title and suggestion are identical.
2. **P2, the target.** C2.1 is `supported` exactly when R3 holds on the B217e status, and otherwise unchanged; the only move is
   `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217e reason.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and
   the total; `summary.reachable` is the same formula with the eleven supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2, I1.1, C1.1, C2.1)
   at `supported` and every other applicable practice at `partial`; summary counts follow the statuses; no score goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217e.test.ts` (constructs, each in English and Spanish): every plan has the section; one of two plans lacks it; the term only
in prose; a heading followed by another heading; a heading inside a fence; the section only in the specification; an archived plan without the
section; a heading with the term inside a longer word; an unrelated heading; a heading of each level; a lowercase and an uppercase heading;
a heading whose content is a fence; a decomposed accent; a scope with no plan. On B217e the target cases fail and the controls pass
(`SPECTORQUE_H217E_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217e (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217e>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217e>`: 0 rows changed |
| 3. Scopes | `h217e-judge.ts --baseline <B217e>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

## Why no fresh set and no blind labels

The check reads headings and positions, not meaning, and its prediction is exact: the judge recomputes every unit from the text. No model
is authorized for #217.

## Candidate

A `contextStated` verifier next to `behaviorSpecified` in `src/core/analyze.ts`, registered by practice ID in `VERIFIERS`; `supportable: true` for
C2.1 in the catalog. `ENGINE_VERSION` 0.1.35 → 0.1.36 only if H217e lands (with the README engine badge, `npm run version:sync`,
`docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted and the engine stays 0.1.35.

## Replay

```sh
SPECTORQUE_H217E_BASELINE=1 npx tsx --test tests/precision-h217e.test.ts          # on a B217e engine
npx tsx --test tests/precision-h217e.test.ts
npm run corpus:report -- --baseline <B217e>
npm run precision:replay -- synthetic --baseline <B217e> --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h217e-judge.ts --baseline <B217e> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H217e: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.35, a docs-only change carries the stop record, and the series ends.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H217e-1 (2026-12-10): final run

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217e = `52fb159` (engine 0.1.35); candidate engine 0.1.36.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 34 twins (17 constructs × EN/ES): 16 fail on B217e (the eight target constructs) and all 34 pass on the candidate; `npm run check` 906 pass, 0 fail; `package:integrations` and the Claude plugin test (28/28) pass |
| 2. History | holds: `corpus:report` 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows (165), 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): C2.1 `partial` → `supported` in 173 scopes, 27 totals raised, none lowered; distinct totals 132 → 132, maximum 21.9 → 22.2; the full-scope `reachable` is 23.1
(C2 reaches 2.8: three of its four practices verified).

**What else changed with the candidate.** `scripts/precision/rubric.ts` reads C2.1 back as `partial` in every earlier `asBefore217*` and gains `SUPPORTABLE_0_1_35` and `asBefore217e`; the H217d test judges through it;
the golden outputs that the new reachable maximum changes are pinned in `fixtures/golden/217e.json` (`scripts/capture-golden-217e.ts`). In the engine, `contextStated` is registered in `VERIFIERS`.
A scope with no plan document reads C2.1 `unknown`, so the "no plan" twin expects `unknown`, not `missing` (a fix to the twin made before any gate ran).

A mutation check of `contextStated` (drop the content guard, drop NFC, `some` instead of `every`, the immediate line instead of the next non-blank one, allow a heading below, read any line) leaves no mutant alive.
