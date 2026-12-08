# Pre-registered hypothesis H188a: project decision markers count as open decisions, second attempt (#188)

Tracking: [#188](https://github.com/jayanez/spec-torque/issues/188). Method: [precision replay](precision-replay.md) (#39). First attempt:
[H188](precision-h188.md), stopped at gate 4 (Amendment H188-1, [decision](precision-decisions.md#h188-project-decision-markers-and-headings--fails-gate-4-reverted-and-stopped-owner-decides)).
Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154).

**Status: DRAFT, not frozen.** It is frozen, with its date and B188a, when the orchestrator opens the engine slot (after #172 and #52)
and before the candidate exists. Until then any section may change. After freezing, nothing before [Amendments](#amendments) changes.

Scope bounds: `develop` only. No model call is authorized, so no blind labeling; every change must be predicted below.

## Baseline engine

**B188a = `develop` at `<sha>`** (the head when the slot opens). The candidate takes the next patch version and keeps it only if every
gate holds.

## What H188a keeps, and what it changes

The policy is that of [H188](precision-h188.md#policy), R1 to R6, unchanged: `specs.decisions` with `markers` and `headings`, decision
lines, heading sections, identifiers unchanged, the configuration on `ArtifactSet.decisions`, the presentation text. The candidate
of H188 (`claude/188-decision-markers-engine`, `31362f1`, with its 28 twins, 8 unit tests and the review fixes) is the starting
point. Three things differ, each from the gate-4 diagnosis:

- **R4, heading hits.** A heading that matches the E1.1 or P2.5 pattern (`## Open questions`) stays a hit when the lines under it are
  decision lines: the `!next.decision` test of the hits filter applies to no practice that a decision line can supply evidence for
  (E1.1, P2.5). For every other practice it is unchanged from H188 (a heading above only decision lines is not content).
- **Prediction 4c, the cap.** The evidence lists keep 4 items. Evidence leaves an E1.1 or P2.5 list only when the candidate's list
  is full (4 items): decision lines may displace baseline items by truncation, never otherwise. The judge tests the candidate's list.
- **Recorded limits** (the frozen rules keep them; each is a decision for a later hypothesis, not a defect): a decision section lists
  every non-blank line, table rules and bare list markers included; an empty ATX heading (`##`) and setext headings do not end a
  section; a checklist item (`- [ ] OD-01`) does not start with the marker; a heading preceded by a no-break space does not open a
  section; a requirement heading above decision lines still counts as an identified unit in I1.2 and I2.2; R6's clause on
  clarification holds vacuously (a decision line carries no E1.2 finding to anchor a question on).

## Predictions

As H188, with 4c restated:
- **4c.** E1.1 and P2.5: no status goes down; every new evidence item lies on a decision line; evidence items leave a list only when
  the candidate's list has 4 items; a heading hit that matches the pattern is kept. The spec ratios (E1.2, E1.4, E2.1, I1.2, I2.2) and
  the actor practices (P2.1, C1.1) change only in a feature that has a decision line. Every other practice: evidence leaves only from
  decision lines, is added only to fill the places it leaves, and a status changes only when an item leaves a decision line.
- **New twin** (EN/ES, fails on B188a): a heading `## Open questions` (and `## Preguntas abiertas`) followed by decision lines is still
  E1.1 and P2.5 evidence, together with the decision lines.
- The judge, roots and twins of H188 are reused with the corrected 4c, and the guards of Amendment H188-1 (entry guard, a run that
  compares nothing fails, code-point boundary).

## Gates (all must hold to land)

1. **Twins.** Every case passes on the candidate; B188a fails the target cases; `npm run check`, `npm run package:integrations` and
   `claude plugin test integrations/claude` pass.
2. **History.** `npm run corpus:report -- --baseline <B188a>`: 0 observations and 0 metric groups changed; `replay.ts synthetic`: 0 rows.
3. **Roots, no configuration.** 0 differences from B188a on the 30 roots of H188 (`scripts/precision/h188-roots.ts`).
4. **Roots, synthetic configuration.** 0 violations of predictions 4 and 5. In H188 this run read 284 decision lines in 26 features;
   the count is listed.

## Candidate

H188's candidate plus the R4 change (one condition in the hits filter). Linear per line, as H188. `ENGINE_VERSION` patch bump only if
H188a lands, with the README badge, `docs/architecture.md`, `docs/es.md`, `docs/rubric.md` and `CHANGELOG.md`; otherwise reverted.

## Replay

```sh
npx tsx --test tests/precision-h188.test.ts tests/decisions.test.ts
node --import tsx scripts/precision/replay.ts synthetic --baseline <B188a> --candidate <candidate>
npm run corpus:report -- --baseline <B188a>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h188-judge.ts --baseline <B188a> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H188a: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays and a docs-only change carries the stop record. Part 1 (#215) stands on its own.
- No rule, prediction or gate is changed after the candidate exists.

## Amendments

None yet.
