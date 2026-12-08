# Pre-registered change H172: rubric `epic-heuristic-2`, levels plus verification (#172, increment 1)

Tracking: [#172](https://github.com/jayanez/spec-torque/issues/172). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot after #173, #189 and #188). Depends on #171 (notation
must not decide credit, landed as H171b, engine 0.1.28) and #166 (host locale, presentation in every host).

**Status: frozen** on 2026-12-08, when the orchestrator opened the slot, against B172 below. The formula, presentation,
tests and judge are on branch `claude/172-epic-heuristic-2`. Nothing above [Amendments](#amendments) changes after this;
the final run is recorded in an amendment.

## What changes, and what does not

H172 is a rubric change, not a detector change. No rule that decides a status, a finding, a reference or a decision
changes. Only the arithmetic from statuses to scores changes:

- `epic-heuristic-1`: a dimension scores `round(3 × mean)` over its applicable practices, supported = 1, partial = 0.5,
  missing = 0. Every dimension stops at 2; the reachable total for a full scope is 20/30.
- `epic-heuristic-2`: with `n` applicable practices, `s` with a signal (partial or supported) and `v` verified
  (supported: a deterministic check for every unit), a dimension scores `2 × s / n` while `s < n` and `2 + v / n` once
  `s = n`, kept to one decimal (`round(20 × s / n) / 10` and `(20 + round(10 × v / n)) / 10`). The total is the sum of the
  ten scores, kept in tenths. A dimension with an unknown practice has no score and the assessment no total, as before.

Out of scope (the issue's decision): raising the credit for presence so that signal alone reaches 3. Human confirmation
(increment 2, [#216](https://github.com/jayanez/spec-torque/issues/216)), further automatic checks (increment 3,
[#217](https://github.com/jayanez/spec-torque/issues/217)) and E3.1 with an observability predicate (increment 4,
[#218](https://github.com/jayanez/spec-torque/issues/218)) have their own issues.

## Baseline engine

**B172 = `develop` at `a4e68ac44a6693d8219205a46beeaa03fd4e0db3` (H173b, #231; engine 0.1.30), the head when the slot
opened after #173, #189 and #188.** The candidate is engine 0.1.31 with rubric `epic-heuristic-2`.

## Predictions

For every scope judged:

1. **P1, nothing unscored changes.** Artifacts and their hashes, the assessment ID, practices (status, evidence, reason,
   suggestion), findings, traceability, decisions, dimension IDs, titles, categories, `evaluated` and `applicable`, and the
   summary counts are identical between B172 and the candidate. Only `engineVersion`, `rubricVersion`, `createdAt`,
   dimension scores, `summary.score` and `summary.reachable` may differ.
2. **P2, each dimension follows the formula.** Each candidate dimension score equals the judge's own copy of the
   `epic-heuristic-2` formula applied to the B172 statuses of that dimension (null with an unknown or no applicable practice).
3. **P3, the total and the reachable maximum follow.** `summary.score` is the sum of the predicted dimension tenths, or
   null when a dimension has none; `summary.reachable` is the same formula with each applicable practice at its best catalog
   status (supported for E1.2, E1.4, E2.1, I1.2 and I2.2, partial otherwise). For a full scope that is 21.2.
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed), and
   `precision:replay synthetic` changes no row: neither tool reads scores.

## Scopes

The judge (`scripts/precision/h172-judge.ts`, frozen with this page) reads, with each arm's own discovery and
classification:

- every root of `fixtures/calibration` (36) and each of its features (39);
- every golden set built by `tests/golden-support.ts` (20).

That is 95 scopes (75 calibration + 20 golden) at the time of drafting; the count at freeze goes in the amendment.

**Why not 84.** The issue's "84 fixture scopes" was its author's count when #172 was written, not a defined set: no
script, fixture list or document in the repository yields 84 (the orchestrator confirmed this on 2026-12-08). This page
pre-registers the set the judge actually reads, above, so the gate is reproducible; the done-when criterion "the fixture
scopes show only the predicted score changes" is judged on these 95.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Formula | `tests/rubric-172.test.ts` pins `s < n`, `s = n` with `v = 0`, `0 < v < n`, `v = n`, unknown and not applicable; the engine and the judge agree on every status combination up to five practices |
| 2. Scopes | `h172-judge.ts --baseline <B172>`: 0 violations of P1–P3 over every scope, and at least one scope judged |
| 3. History | `npm run corpus:report -- --baseline <B172>`: 0 observations changed; `npm run precision:replay -- synthetic --baseline <B172>`: 0 rows changed |
| 4. Hosts | the parity tests show the same segmented bar in the CLI, OpenCode and Pi (terminal summary and widget), the Claude Code pane, the Markdown report and MCP `export_report`, the workbench (also in VS Code) and the Codex viewer, in English and Spanish |
| 5. Earlier judges | every earlier judge and its tests hold; a judge pre-registered under `epic-heuristic-1` recomputes a dimension under the rubric its assessment names, and its cross-version tests re-score this checkout under `epic-heuristic-1` (`scripts/precision/rubric.ts`) |

## Draft measurement (not a gate)

Against `develop` at `8c5fc8a` (engine 0.1.28), before the slot: 95 scopes, 0 violations, 59 with a total on both sides,
24 totals changed (8 raised, 16 lowered), 446 dimension scores changed, distinct totals 4 → 5, median 7 → 7, maximum
20 → 20.4. Both directions are expected: `epic-heuristic-1` rounded `3 × mean`, so 1 of 3 practices partial scored
`round(0.5) = 1` and now scores `2 × 1 / 3 = 0.7`, while 4 of 5 partial scored `round(1.2) = 1` and now scores 1.6.

## Stop rules

A violation of P1 stops H172: a rubric change must not move a status. A violation of P2 or P3 is a defect of the formula or
the judge; it is fixed and every gate re-run, and the defect is recorded in an amendment.

## Amendments

### Amendment H172-1: final run, 2026-12-08

Frozen against B172 = `a4e68ac` (engine 0.1.30); candidate engine 0.1.31, rubric `epic-heuristic-2`. The slot opened after
#173 (H173b, #231) and #188; `develop` carried both, so the golden outputs were recaptured over them (172.json pins, per set,
only the outputs #172 changes on top of 188.json) and the Spanish `summaryLine` pattern accepts a decimal reachable.

| Gate | Result |
|---|---|
| 1. Formula | holds: `tests/rubric-172.test.ts` |
| 2. Scopes | holds: 95 scopes (75 calibration + 20 golden), 0 violations of P1–P3; 59 scored on each side, 24 totals changed (8 raised, 16 lowered), 446 dimension scores changed, distinct totals 4 → 5, median 7 → 7, maximum 20 → 20.4 |
| 3. History | holds: `corpus:report` 0 of 36 observations and 0 of 220 metric groups changed, 0 disagreements; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 4. Hosts | holds: parity tests for CLI, workbench, MCP export, Claude pane, Pi, OpenCode and the Codex viewer, EN and ES (browser suite: chromium and webkit green locally; firefox does not launch on this machine and runs in CI) |
| 5. Earlier judges | holds: `npm test` 662 pass, 13 skipped, 0 fail |

