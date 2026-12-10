# Pre-registered hypothesis H217b: C2.2 is `supported` when every top-level item of the tasks documents is a checkbox task (#217)

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of [#172](https://github.com/jayanez/spec-torque/issues/172),
check 2 of 5. Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).
Series and shared rules: [H217a](precision-h217a.md#the-series). Serial engine chain: #216 (merged) → **#217 (this is check 2)** → #218 → #52 → H188a → 0.4.0.

**Status: frozen** on 2026-12-09, on baseline B217b below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0. **No model call and no paid labelling is authorized for #217**, so no fresh set and no blind
labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B217b = `develop` at `958f6c4d819c021ed3fa5e38dd7f3380239ec5cb`** (merge of #238, engine 0.1.32, rubric `epic-heuristic-2`). The
candidate takes the next patch version, 0.1.33, and keeps it only if every gate holds.

## The gap

In B217b, C2.2 (*Task organization*: break delivery into individually checkable tasks) is `partial` when a tasks line is a `-` or `*`
checkbox item, else `missing`; it is not `supportable`. A tasks document that mixes checkbox tasks with plain bullets (notes, loose
steps, numbered prose) shows the signal but is not organized into checkable tasks: the check is whether **nothing in the list is
left outside the checkbox form**.

## Policy

**H217b.** Exactly:

- **R1, items.** A *list item* is a line of a document with role `tasks` (not archived) that starts, after its indentation, with `-`, `*`,
  `+` or `1.`/`1)` followed by a space, a tab or the end of the line; outside fenced blocks and fence lines; not a hard-wrapped continuation
  line of another item and not a thematic break. Indentation is the count of leading whitespace characters, a tab counting four.
- **R2, top level.** The *top-level items* of a document are the list items whose indentation equals the smallest indentation of any list
  item of that document. Nested items (indented deeper) are details of their task and are not units.
- **R3, task.** A list item is a *task* when its first text is a checkbox, `[ ]`, `[x]` or `[X]`, followed by text (the H217a task rule).
- **R4, status.** C2.2 is `supported` when B217b reports it `partial` (a signal exists), at least one top-level item exists and **every
  top-level item of every tasks document of the feature is a task**. Otherwise it keeps the B217b status (`partial`, `missing`, `unknown`).
  Evidence, title and suggestion are unchanged; a `supported` status carries `reason.check-satisfied`.
- **R5, catalog.** `supportable: true` for C2.2. `summary.reachable` for a full scope is whatever the judge's own copy of the formula gives with C2.2 at
  `supported` (recorded in the amendment that reports the run).
- **Not changed.** Discovery, roles, lines, units of other checks, every finding, traceability entry and decision, and every other practice.

Recorded limits: headings, prose paragraphs, tables and fenced blocks are not list items, so they never block credit; a plain bullet
anywhere at the top level of a tasks document (a "Notes" list) blocks it; a `+` or numbered task list alone leaves C2.2 `missing`
(B217b's signal reads `-` and `*` only) and a mixed list keeps `partial` unless its top level is all tasks; a task being a checkbox
says it is individually checkable, not that it is small, ordered or well-scoped.

## Predictions

Judged per scope by `scripts/precision/h217b-judge.ts` (harness `scripts/precision/h217.ts`), which reads the list items with its own code
from the documents and the B217b status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than C2.2 are identical; for C2.2, evidence, title and suggestion are identical.
2. **P2, the target.** C2.2 is `supported` exactly when R4 holds on the B217b status, and otherwise unchanged; the only move is
   `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217b reason.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and
   the total; `summary.reachable` is the same formula with the eight supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2)
   at `supported` and every other applicable practice at `partial`; summary counts follow the statuses; no score goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217b.test.ts` (constructs, each in English and Spanish): every item a task; a plain bullet among tasks; a numbered plain
item; a plain sub-bullet under a task; a nested checkbox; a `[x]` and `[ ]` mix; `+` and numbered checkbox tasks beside `-` tasks; a plain
list inside a fence; headings and prose around tasks; a table-only tasks document; a whole list indented two spaces; an indented list with
a plain item at its level; a wrapped task; a `+`-only list; a plain list without checkboxes. On B217b the target cases fail and the
controls pass (`SPECTORQUE_H217B_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217b (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217b>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217b>`: 0 rows changed |
| 3. Scopes | `h217b-judge.ts --baseline <B217b>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

## Why no fresh set and no blind labels

The check reads positions (list markers, indentation, a checkbox), not meaning, and its prediction is exact: the judge recomputes every
unit from the text. No model is authorized for #217.

## Candidate

One branch in the practice loop of `src/core/analyze.ts` (a `tasksOrganized` check over the tasks lines, applied to a B217b `partial`);
`supportable: true` for C2.2 in the catalog. `ENGINE_VERSION` 0.1.32 → 0.1.33 only if H217b lands (with the README engine badge,
`npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted and
the engine stays 0.1.32.

## Replay

```sh
SPECTORQUE_H217B_BASELINE=1 npx tsx --test tests/precision-h217b.test.ts          # on a B217b engine
npx tsx --test tests/precision-h217b.test.ts
npm run corpus:report -- --baseline <B217b>
npm run precision:replay -- synthetic --baseline <B217b> --candidate <candidate>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h217b-judge.ts --baseline <B217b> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H217b: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.32, a docs-only change carries the stop record, and the series moves to H217c.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H217b-1 (2026-12-09): final run, and the earlier tests that read this checkout

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217b = `958f6c4` (engine 0.1.32); candidate engine 0.1.33.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 34 twins (17 constructs × EN/ES): 20 fail on B217b and all 34 pass (36 after Amendment H217b-2) on the candidate |
| 2. History | holds: `corpus:report` 0 of 36 observations (716 units) and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 unreadable, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): C2.2 `partial` → `supported` in 509 scopes, 40 totals raised, none lowered; distinct totals 131 → 131, maximum 21.0 → 21.2; the full-scope `reachable` is 22.0.

**What else changed with the candidate.** The earlier judges read this checkout through `scripts/precision/rubric.ts`: `asBefore217a` now reads C2.2 back as `partial` too, and `asBefore217b` reads
this checkout as engine 0.1.32 (the H217a test judges it that way); the H52c cross-version judge and the H171b one read this checkout as 0.1.31 through `asBefore217a`; the golden outputs that the
new reachable maximum changes are pinned in `fixtures/golden/217b.json` (`scripts/capture-golden-217b.ts`).

### Amendment H217b-2 (2026-12-09): one twin added by the review, before the merge

**Status: recorded after the final run, from the quality review's mutation check.** It changes no rule, prediction or gate, and no engine code.

Removing the `top.length > 0` guard of `tasksOrganized` (a tasks document whose only checkbox lines are inside a fence still carries B217b's `partial` signal, but has no top-level item, so it
would be vacuously `supported`) left every twin green. The construct `fenced-only` (EN/ES, expected `partial`, a control on B217b) now pins it: 36 twins (18 constructs), 20 of them fail on B217b, all pass on
the candidate. The judge needs no change: it also requires at least one top-level item (checked by the judge run, which is unchanged).

