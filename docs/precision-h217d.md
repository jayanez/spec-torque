# Pre-registered hypothesis H217d: C1.1 is `supported` when every normative specification line names who acts (#217)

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
specification has a requirement and some non-requirement line names an actor, else `missing`; it is not `supportable`. One actor sentence
in the context shows the signal, but a specification whose obligations never say who acts ("Passwords MUST be hashed") does not state
behavior from a perspective. The check is whether **every normative line of the specification names who or what acts**.

## Policy

**H217d.** Exactly:

- **R1, units.** A *unit* is a line of an active document with role `spec` that is outside fenced blocks and fence lines, does not start
  (after optional whitespace) with `#` or `>`, and carries a *normative modal*: one of `MUST`, `SHALL`, `SHOULD`, `MAY`, `DEBE`, `DEBEN`,
  `DEBERÁ`, `DEBERÁN`, `DEBERÍA`, `DEBERÍAN`, `PUEDE`, `PUEDEN`, as a whole word, in any letter case, after removing the calendar uses of `May`
  that the engine's modal rule removes (E1.4). A requirement line without a modal (an ID-only line, a scenario step without a modal) is not a unit.
- **R2, actor.** A line *names an actor* when it contains, as a whole word and in any letter case, a word of the closed list:
  - English: user, visitor, customer, actor, admin, administrator, operator, developer, reviewer, maintainer, author, owner, member, reader,
    client, system, application, app, service, server, API, CLI, tool, platform, engine, agent (singular or plural);
  - Spanish: usuario, usuaria, visitante, cliente, actor, administrador, operador, desarrollador, revisor, mantenedor, autor, propietario,
    propietaria, miembro, lector, sistema, aplicación, servicio, servidor, herramienta, plataforma, motor, agente (with their gender and
    number forms).
- **R3, status.** C1.1 is `supported` when B217d reports it `partial` (a signal exists), at least one unit exists and **every unit names
  an actor**. Otherwise it keeps the B217d status. Evidence, title and suggestion are unchanged; a `supported` status carries
  `reason.check-satisfied`.
- **R4, catalog.** `supportable: true` for C1.1; `summary.reachable` for a full scope is whatever the judge's own copy of the formula gives
  with C1.1 at `supported` (recorded in the amendment that reports the run).
- **Not changed.** Discovery, roles, lines, units of other checks, every finding, traceability entry and decision, and every other practice.

Recorded limits: a unit is one physical line, so a wrapped requirement whose actor sits on another line has no actor; the word list is read
anywhere in the line, not in subject position, so "Errors MUST be shown to the user" counts and a passive line without a listed word
("Passwords MUST be hashed") does not; a role noun outside the list (a "buyer", a "moderator") does not count; the check says every
obligation mentions an actor, not that the behavior is observable, complete or correct.

## Predictions

Judged per scope by `scripts/precision/h217d-judge.ts` (harness `scripts/precision/h217.ts`), which reads the units with its own code from
the documents and the B217d status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every
   practice other than C1.1 are identical; for C1.1, evidence, title and suggestion are identical.
2. **P2, the target.** C1.1 is `supported` exactly when R3 holds on the B217d status, and otherwise unchanged; the only move is
   `partial` → `supported`; a `supported` practice carries `reason.check-satisfied`, an unchanged one its B217d reason.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and
   the total; `summary.reachable` is the same formula with the ten supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2, I1.1, C1.1)
   at `supported` and every other applicable practice at `partial`; summary counts follow the statuses; no score goes down.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h217d.test.ts` (constructs, each in English and Spanish): every obligation names an actor; one obligation without an actor;
an actor only in the context sentence; a passive obligation with an actor word; a role noun outside the list; a modal inside a fence; a
heading and a quote that carry a modal; a requirement ID line without a modal; a calendar `May`; a lowercase modal; a plural actor; an actor
word inside a longer word; a scope with no obligation; an obligation only in a plan document. On B217d the target cases fail and the controls
pass (`SPECTORQUE_H217D_BASELINE=1`); on the candidate all pass.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B217d (targets) and pass on the candidate; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B217d>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B217d>`: 0 rows changed |
| 3. Scopes | `h217d-judge.ts --baseline <B217d>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

## Why no fresh set and no blind labels

The check reads words and positions (a modal, a fence, a listed noun), not meaning, and its prediction is exact: the judge recomputes every
unit from the text. No model is authorized for #217.

## Candidate

A `behaviorSpecified` verifier next to `tasksOrganized` and `structureStandard` in `src/core/analyze.ts`, registered by practice ID in
`VERIFIERS`; `supportable: true` for C1.1 in the catalog. `ENGINE_VERSION` 0.1.34 → 0.1.35 only if H217d lands (with the README engine badge,
`npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted and the
engine stays 0.1.34.

## Replay

```sh
SPECTORQUE_H217D_BASELINE=1 npx tsx --test tests/precision-h217d.test.ts          # on a B217d engine
npx tsx --test tests/precision-h217d.test.ts
npm run corpus:report -- --baseline <B217d>
npm run precision:replay -- synthetic --baseline <B217d> --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h217d-judge.ts --baseline <B217d> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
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

### Amendment H217d-1 (2026-12-09): final run

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen against B217d = `59125af` (engine 0.1.34); candidate engine 0.1.35.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 36 twins (18 constructs × EN/ES, two added by Amendment H217d-2): 20 fail on B217d (the ten target constructs) and all 36 pass on the candidate; `npm run check` 900 pass, 0 fail; `package:integrations` and the Claude plugin test (28/28) pass |
| 2. History | holds: `corpus:report` 0 of 36 observations (716 units) and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows (165), 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots, 0 over the limit), **0 violations**, 0 invalid evidence |

Power (a measurement, not a gate): C1.1 `partial` → `supported` in 35 scopes, 7 totals raised, none lowered; distinct totals 132 → 132, maximum 21.5 → 21.9; the full-scope `reachable` is 22.8.
Few specifications state every obligation with a listed actor, which is the point of a check that holds for every unit.

**What else changed with the candidate.** `scripts/precision/rubric.ts` reads C1.1 back as `partial` in `asBefore217a`, `asBefore217b` and `asBefore217c` and gains `SUPPORTABLE_0_1_34` and `asBefore217d`
(this checkout as engine 0.1.34); the H217c test judges through it; the golden outputs that the new reachable maximum changes are pinned in `fixtures/golden/217d.json`
(`scripts/capture-golden-217d.ts`). In the engine, `behaviorSpecified` is registered in `VERIFIERS` next to the checks of C2.2 and I1.1.

### Amendment H217d-2 (2026-12-09): two twins added by the review, before the merge

**Status: recorded after the final run, from the quality review's mutation check.** It changes no rule, prediction or gate, and no engine code.

Six mutants of `behaviorSpecified` were run against the twins (drop the at-least-one-unit guard, drop the NFC normalization, read fenced lines, read headings and quotes, read any document role, accept
`some` unit instead of `every`). Two stayed green with the first fifteen constructs: the guard (a scope whose only requirement is an identifier line without a modal has B217d's `partial` signal but no unit, so it
would be vacuously `supported`) and the normalization (a Spanish actor word spelled with a combining accent). The constructs `identifier-only` (EN/ES, expected `partial`, a control on B217d) and `decomposed-accent`
(EN/ES, expected `supported`, a target on B217d) pin them: all six mutants now fail a twin.

### Amendment H217d-3 (2026-12-10): same-behaviour judge edit for CodeQL, before the merge

**Status: recorded after the merge, from the reviews of commit `c45009d`.** It changes no rule, prediction, gate or result, and no engine code.

CodeQL flagged `scripts/precision/h217d-judge.ts` (incomplete string escaping): the whole-word template held one `%` and was filled with
`word.replace('%', …)`, which replaces only the first occurrence. Commit `c45009d` (on PR #245, after the final run of Amendment H217d-1)
builds the same pattern with a function, `word(alternatives)`, at its two call sites (the modal and the actor lists).

The judge's behaviour is unchanged. Built both ways with `npx tsx`, the modal and actor patterns have identical `.source` (126 and 630 characters)
and identical flags (`iu`). Neither alternatives list contains `$`, so the old `replace` interpreted no replacement pattern. The gates of
Amendment H217d-1 therefore stand as run with the frozen judge; re-running gate 3 with the edited judge is not required.

A later hypothesis on C1.1 may tighten fence tracking, which today toggles on any ```` ``` ```` or `~~~` line without matching the opening
marker or length. That is a recorded limit, not a defect of this judge.
