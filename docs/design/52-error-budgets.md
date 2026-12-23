# Error budgets for the #52 block-admission gate — draft

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52), entry conditions 2–4. Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154), W5. Labels:
[label guide v3](52-label-guide-v3.md).

**Status: draft, 2026-11-30. Nothing is built, labeled or measured.** These budgets are fixed by the
owner before the route-1 pre-registration, and they do not change after any T2/T2b item is read.
Open points are marked **[B-n]** and collected at the end. No engine change from #52 lands before
pilot #8 ends (2026-12-11, entry condition 6), and nothing merges before 2026-12-12 (#154).

**Note, 2026-12-23. Closed.** [#65](https://github.com/jayanez/spec-torque/issues/65) was closed as not
planned on 2026-12-09, so calibration run 3 did not run and `gpt-6-luna` does not count toward this
gate: the same-model-family limit under [Labelers](#labelers) applies.
[#52](https://github.com/jayanez/spec-torque/issues/52) was closed as stopped on 2026-12-10:
a candidate was built, T2/T2b were opened, and the power gate was inconclusive before any label round
([H52d](../precision-h52d.md)). The one attempt on T2/T2b is used. The text below is kept as written;
resuming needs a dated amendment and a wider fresh set.

## How a budget is counted

All budgets use the protocol of [requirement classification](../requirement-classification.md#gate-fixed-before-labeling):
one-sided 95% Clopper-Pearson upper bounds, counted by **lineage** (a lineage is an error when any of
its items is), at least 100 lineages per bound, and adjudicated `unknown` counted as an error. With
fewer than 100 lineages a bound fails.

The largest number of error lineages each limit allows, computed for this page:

| Lineages | 5% limit | 10% limit |
|---|---|---|
| 100 | 1 (upper bound 4.66%) | 4 (8.92%) |
| 150 | 2 (4.14%) | 8 (9.42%) |
| 200 | 4 (4.52%) | 12 (9.54%) |

## Budget 0: the admission gate (unchanged limits)

| Bound | Population (block level) | Error | Limit |
|---|---|---|---|
| Precision | Blocks the candidate admits as `requirement` | Adjudicated as anything else | ≤5% |
| Recall | Blocks adjudicated `requirement` or `unknown` in a uniform block sample | Not admitted | ≤5% |
| Acceptance | Blocks the candidate tags `acceptance` | Adjudicated as anything else | ≤10% |

**Rationale.** These are the limits #52 kept for any classifier (entry condition 2). The past
results show the distance to them:
- engine 0.1.4 on T1: precision bound 26.3%, recall 64.4%;
- H3 (line grammar) on T1, scored once: 28.8% (15 of 76 lineages) and 61.8% (59 of 110);
- H4 (local model) on DEV: best round 3 and 23 error lineages, against an early stop of 2 and 3.

What both arms missed (table rows, noun-phrase bullets under requirement headings, wrapped
continuations) is what a block unit targets. On DEV, lowercase prose modals accounted for H3's
remaining admission errors, and a block unit does not address them, so precision is the likeliest
bound to fail. The
owner accepted closing #52 with known limits as an outcome (#52, 2026-11-30). **[B-1]** The owner
confirms the limits stay at 5/5/10% rather than being relaxed for a block unit.

## Per-practice budgets

The admission gate measures admission only. Each practice that consumes the admitted set also gets
a budget, because a block that is rightly admitted can still produce a wrong finding or status.
"Changed findings" are labeled blind as in earlier hypotheses: a changed finding passes only when
both labelers agree with the candidate.

| Practice | How it reads the admitted set (`src/core/analyze.ts`) | Main risk from block admission | Budget | Precedent |
|---|---|---|---|---|
| **I2.3** (definitions, references) | definitions from defining positions on admitted spec lines and headings | a definition lost because its block is not admitted | **0** definitions lost; **0** I2.3 errors added through a lost definition. Deterministic: checked by the judge, not by labels | H52b: 52 group-infixed references became errors because their defining lines were not admitted; the #52 counterfactual: removing admitted lines removed their definitions |
| **I1.2, I2.2** (identifiers) | identified units over admitted spec lines and H52 headings | "no stable identifier" warnings on nested items | **0** added warnings on a nested item whose parent defines an ID (twins and judge); added warnings otherwise: at most 2 failures, or 5% above 40 items | the #52 counterfactual (changes dominated by I1.2; 27% nested sub-items); H5a (0 of 27 removed findings agreed positive, threshold 2); H52 (35/35 positive, threshold 2) |
| **E1.4** (normative wording) | ratio of admitted spec lines with a modal | admitted blocks without a modal move it `supported` → `partial` | **0** status moves outside the predictions; moved features: at most 2 failures, or 5% above 40 | H52c: gate 3 failed on **one** unpredicted E1.4 move (`missing` → `partial`) |
| **E1.2** (observable bounds) | vague-term findings on admitted lines; ratio of lines with an observable cue | findings on newly admitted text | added or removed findings: at most 2 failures, or 5% above 40 | H52c-a (4 of 100 failed, threshold 5) |
| **E1.3** (pronoun subjects) | findings on admitted lines | as E1.2 | as E1.2 | H85; H52c-a |
| **E2.1** (independent obligations) | findings and status on admitted lines | as E1.2; the rule itself changes first in #94 and #152 | as E1.2, measured on `develop` after #94 and #152 | [H94](https://github.com/jayanez/spec-torque/issues/94) (threshold 2 or 5%); [#152](../precision-h152.md) |
| **P2.1, C1.1** (actor context) | actor context read from lines that are **not** admitted | admitting more lines removes the context, so the status flips to `missing` | **0** flips outside the predictions; predicted flips: at most 2 failures, or 5% above 40 | H104 failed gate 4 (adjudication) and H104a held at the threshold |
| **C1.2** (technical context) | `partial` only when the spec has an admitted line | moves only `missing` → `partial`, in features that had no admitted spec line | **0** moves outside the predictions | — |

Common to every practice:
- **Historical predictions.** The 716 historical predictions: every change is adjudicated by an
  agent that did not write the rule; an unjustified change counts as a regression, and the budget
  for regressions is **0** (H3 gate).
- **Twins and earlier suites.** Every EN/ES twin of the spike is met; every earlier twin suite and
  test either does not change or changes exactly as an amendment lists **before** the candidate
  (the H52c lesson: an unlisted `tests/normative.test.ts` change). Budget **0** unlisted changes.
- **Evidence.** **0** invalid evidence items: every changed evidence item cites a line the judge
  found in an admitted block, at its path and line.
- **Scores.** Score and total changes are reported, not gated. The counterfactual expects them to
  move mostly downward.

**[B-2]** The "at most 2 failures, or 5% above 40" threshold is the one H94 and H52c-a used. The
owner confirms it applies to each practice separately, not pooled.

## Spanish

Entry condition 4: the test set includes Spanish lineages, or results are explicitly scoped to
English. Spanish modal lines are under 2% of the current samples, so the bounds will not reach 100
Spanish lineages on T2/T2b. The proposal: count and report Spanish lineages separately in every
bound; if Spanish has fewer than 100 lineages in a bound, the result for that bound is scoped to
English and Spanish is reported descriptively, as a limit (CONSTITUTION.md §9: Spanish must not
silently receive weaker controls, so the scoping is stated, not implied). **[B-3]** The owner
decides whether a Spanish supplement (a fresh Spanish-only set, frozen before the candidate) is
required instead.

## Spending T2/T2b (single use)

T2 (189 lineages, `fixtures/precision/r52-t2-sources.json`) and T2b (716 lineages, 28 repositories,
`fixtures/precision/r52-t2b-sources.json`) are sealed and have never been scored. They can be
opened once, by the first route that freezes a candidate (#52). Route 1 spends them as follows.

1. **Record the repurposing first.** Before the candidate is frozen and before any T2/T2b item is
   read, a dated section in [requirement classification](../requirement-classification.md) records:
   the block unit and label guide v3 (with its approval commit); that T2 and T2b are pooled; the
   sampling (a uniform block sample plus the blocks the candidate admits, with the seed); and what
   happens to the existing line-level packet (below).
2. **Existing line-level packet.** A blind prose packet of 900 lines over 655 lineages was built
   from T2/T2b and labeled by two Sonnet reviewers under guide v2. It was never adjudicated and
   stays local and unopened. Its labels are line labels under v2 and cannot score blocks. The
   proposal: it is not used for the route-1 gate and stays sealed **[B-4]**.
3. **DEV iterations.** At most 3 rounds, one commit each, on DEV only. DEV must be re-cut into
   blocks and labeled under v3 before round 1 **[B-5]**.
4. **Freeze.** A freeze commit names the candidate's engine commit. Its SHA is written in
   requirement classification. Any look at T2/T2b before that commit voids them.
5. **One attempt.** The block packet is built, labeled blind (two labelers and an adjudicator,
   below) and scored once. There is no retry on T2/T2b.
6. **Outcome.** If budget 0 or any per-practice budget fails, route 1 stops, the result is recorded
   in [precision decisions](../precision-decisions.md), and the spike part of #52 closes with known
   limits. T2/T2b are spent either way; route 2 would need a fresh set.

## Labelers

- **Only blind labelers who are not the rule's author count.** The author of the candidate never
  labels, never reads T2/T2b items, and never adjudicates. A labeler sees what
  [the guide](52-label-guide-v3.md#what-labelers-see-and-do-not-see) lists and nothing else.
- **Two labelers and one adjudicator**, as for DEV and T1. The adjudicator
  resolves every disagreement and every `unknown`; the owner audits a sample.
- **Second-family reviewer.** `gpt-6-luna` at effort `high` was selected by the exploratory
  screening in [#65](https://github.com/jayanez/spec-torque/issues/65) (recorded in
  [calibration run 3](../clarification-actionability-run3.md)): instability 0 in EN and ES, accuracy
  1 on every label. It **counts toward this gate only if run 3 passes.** Run 3 runs after the stable
  decision on 2026-12-11. If run 3 fails or ends with no decision, the same-model-family limit is
  declared: every labeler is a session of one model family, as in H52, H52c-a and H94, and the
  result says so.
- **Caveats on the second-family reviewer.** The screening is biased upward (its items had been
  labeled before and were used to choose it), and run 3 calibrates it on E1.2 clarification
  actionability, not on requirement admission. **[B-6]** The owner decides whether a run-3 pass is
  enough, or whether it also needs a short v3 calibration on DEV blocks before it labels T2/T2b.
  **[B-7]** The owner decides its role: one of the two labelers (proposed), or the adjudicator.

## Open points for the owner

- **[B-1]** Keep the 5/5/10% admission limits for blocks.
- **[B-2]** The per-practice threshold (at most 2, or 5% above 40) applies per practice.
- **[B-3]** Spanish: scope to English when under 100 Spanish lineages, or require a Spanish supplement.
- **[B-4]** The v2 line-level T2/T2b packet stays sealed and unused.
- **[B-5]** DEV is re-cut into blocks and relabeled under v3 before round 1.
- **[B-6]** Whether a run-3 pass alone qualifies `gpt-6-luna` at `high` for v3 labels.
- **[B-7]** Its role: labeler or adjudicator.
