# Pre-registered hypothesis H52d: block-level requirement admission (#52)

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). Method: [precision replay](precision-replay.md) (#39) and the
protocol of [requirement-line classification](requirement-classification.md). Results go to
[precision decisions](precision-decisions.md). Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154), W5. Follows
[H52c-a](precision-decisions.md) (scenario steps with a modal) and [H171b](precision-h171b.md) (modal-less `RF-`/`RNF-` definitions).

**Status: pre-registration, written on 2026-12-09 on the comparator below, before any candidate or any engine code exists.** The
spike runs only in its engine slot (see [Slot and re-pin](#slot-and-re-pin)). Until then this page may be amended only to fix
what it marks as open; it is frozen by a dated amendment that names the twins file, the draw seed and the label guide v3 text,
**before the candidate is built**. After that freeze nothing above [Amendments](#amendments) changes; later facts go in dated
amendments and a gate's row keeps the result of the frozen harness (as H171b).

Owner decisions that bound this page (#52, 2026-11-30): route 1, block-level deterministic admission, time-boxed, **one attempt**
on T2/T2b; same-model-family labelers are a declared limit; closing with known limits is an accepted outcome. The owner still fixes
the unit and approves label guide v3: this page proposes both and they become binding only through the freeze amendment.

## Comparator

**Comparator at registration: `develop` at `d6b072f`** (merge of PR #237), engine 0.1.31. It is **not** the comparator of the
run. Engine merges are serial (#217 → #218 → #52 → H188a → 0.4.0), so when the slot opens the candidate is rebased on the then
current `develop` head (B52d′) and this section is re-pinned by an amendment, as [H171b-4](precision-h171b.md#amendment-h171b-4-2026-12-07-rebase-on-b171b-before-the-slot)
did: gates 1 to 3 and the judge half of gate 4 are re-run against B52d′ with the same judge, roots and seed, both runs
recorded. Gate 4's labels are not redrawn; if the rebased candidate admits a different set of units in the fresh set than the
labeled run, the spike stops as inconclusive and the owner decides.

## Entry conditions of #52

| # | Condition | State on 2026-12-09 |
|---|---|---|
| 1 | Route chosen | Route 1, owner, 2026-11-30. Unit and label guide v3 proposed below; owner fixes them at the freeze. |
| 2 | Error budgets per consuming practice | [Written below](#error-budgets). |
| 3 | Blind labelers are not the rule's author | #65 has **not** calibrated a second-family reviewer. **The same-model-family limit is declared:** every labeler and the adjudicator are Claude-family agents, so correlated errors between labelers and the author's family are possible and unmeasured. A result is scoped to "agreement of two same-family reviewers", never to human agreement. If #65 calibrates a second family before the freeze amendment, one labeler is replaced by it and this row is amended. |
| 4 | Spanish lineages in the test set | Required: gate 4 has a Spanish power minimum (below). No result is scoped to English only. |
| 5 | Line-level definition rule under #122 | #122 is closed as not planned. This spike assumes the **line-level definition rule of 0.1.31 unchanged**: definitions are read per line at the defining position (`definedId`, H171a/H171b); a unit's definition, if any, is its first line. |
| 6 | No engine change before pilot #8 (2026-12-11) | Holds: nothing here changes the engine; the slot is after #218. |

## Hypothesis

**H52d.** Admitting a *requirement block* instead of a line, with nested items inheriting the identifier of their parent, adds
the requirement units that modal- and ID-mention-based line admission misses, with the precision and recall bounds of the
protocol (5% / 5% / 10%, lineage-counted, at least 100 lineages), and without making I1.2 noisier.

### Unit (proposed; the owner fixes it at the freeze)

A **block unit** (`scripts/precision/block-units.ts`, tested in `tests/precision-h52d.test.ts`) is, in a spec document of scope
`all`, outside fences, headings and blockquotes:
- a **list item** with its wrapped continuation lines (the H5a list unit), or a **paragraph**; a table row is counted by the census
  but never admitted (H3a: a table cell is no defining position; 75 of 100 added findings under H3 were traceability rows);
- **identity** of a unit: its own defining ID (`definedId` on its first line) or, when it has none, the ID of its nearest ancestor
  item, or, when there is none, the ID of the nearest heading above it. Nested items therefore inherit; the issue's 27% of nested
  sub-items among public candidate lines is why.

The census over the 24 Spanish-leaning roots of H171a and H171b (counts only, engine 0.1.31, full-scope spec documents, development data, **not evidence**):

| Count | Value |
|---|---|
| Lineages (distinct repository + feature) | 208 |
| Block units | 16,442 (items 7,827; paragraphs 2,701; table rows 5,914) |
| Nested units (depth > 0) | 548 (3.3%) |
| Units by ID source | own 714; parent 155; heading 481; none 15,092 |
| Units with a modal | 1,508 |
| Units under an `RF`/`RNF` ID | 1,281 |
| Modal-less units with no `FR`/`NFR`/`REQ` mention (the units a block rule could add) | 14,915 |

Reading it: the pool is dominated by table rows and by ID-less prose, so a rule that admitted "modal-less units" broadly would
repeat the H3/H4 failures; admission must be anchored to identity or to a requirement heading. The census is the evidence that
gate 4 has enough material: the roots hold 208 lineages (every one has modal-less units, so this bounds the pool, not the number of true requirements, which only the labels measure). The fresh set must reach at least 100 lineages on new roots.

### Rule A (proposed candidate; frozen at the freeze)

A unit is admitted as a requirement unit, additively to the 0.1.31 line rule (no admission is removed), when all hold:
1. it is an item or paragraph, not a table row, heading, quote or fence, in a `spec` document of full scope, not a scenario step
   (H52c-a keeps them);
2. its identity (above) is an ID of `FR`, `NFR`, `REQ`, `RF` or `RNF` (not `R-`: H52 excluded risk and release headings), or it sits
   under an OpenSpec `### Requirement:` heading;
3. after removing IDs it has a word of at least three letters, is not a question (`?`/`¿`), and does not start with a
   cross-reference lead (`See`, `Ver`, `Refer`, `Cf.`).

Evidence locators and definitions stay line-based: the unit's evidence is its first line; a nested unit that only inherits an ID is
admitted for E1.4/E1.2/E2.1 but **is not a definition** (no `duplicate-identifier`, no new resolvable ID) and does not raise
`missing-identifier`.

**Recorded limits (EN/ES parity, CONSTITUTION §9), stated now:** table rows stay unadmitted, so a `| RF-01 | … |` row and its
`| FR-01 | … |` twin are equal; `AND`/`BUT`/`Y` steps stay a limit (H52c-a); Portuguese modals are out of scope; a unit with neither an
own, an inherited nor a heading ID, such as `- No schema change`, is admitted only under an OpenSpec requirement heading.

## Error budgets

One budget per consuming practice. The classifier gate (precision ≤5%, at least 100 lineages, so at most 1 error lineage at 100)
covers every consumer of the admitted set; the rows below add the drift limit each practice has, checked by the judge per feature.

| Practice | Consumes admission as | Budget |
|---|---|---|
| E1.4, E1.2, E2.1, E1.3 | ratios and per-line findings over requirement lines | Only the transitions the judge predicts (`supported→partial`, `unknown→missing`, `missing→partial`); any other transition is a violation. Drift is reported per set next to H2c's 60 and H171b's counts. |
| I1.2, I2.2 | identified units | **0** new `missing-identifier` on a unit that inherits an ID; `duplicate-identifier` only for an ID a unit *defines*. |
| I2.3 | definitions and references | **0** new `undefined-reference` from admission, except a citation whose namespace an admitted line joins (as H171b); **0** new `opposite-obligations` (no modal is added). |
| P2.1, C1.1 | actor context from non-requirement lines | `partial→missing` flips ≤2% of the features of the earlier roots (chosen without measurement; a higher figure stops the spike). |
| C1.2 | any spec requirement line | `missing→partial` only in a feature that had none. |

## Predictions (for the judge, `scripts/precision/h52d-judge.ts`, written at the freeze with its own copy of the rules)

1. The 716 historical predictions change only in the transition classes of the budgets; **every changed observation is listed** and
   the owner reviews the list (no model call). Unlike H171b they may change, because modal-less units exist in them.
2. `replay.ts synthetic`: only the rows the twins predict.
3. Every added finding or evidence item cites a unit the judge found, at its path and first line.
4. Nested units never add a definition or an I1.2 `missing-identifier`.

## Twins

`fixtures/precision/h52d-pairs.json`, written at the freeze, at least 40 cases (20 EN/ES pairs), each pinning practice statuses and
the complete findings, with `baseline` recording whether B52d meets the case. Constructs (target, control, limit):

| Construct | Kind | Pins |
|---|---|---|
| modal-less item under an own `FR-`/`RF-` ID, with wrapped continuation | target | the unit is one identified requirement; E1.4 reads it |
| nested item under an ID parent | target | inherits the ID; no `missing-identifier`; not a definition |
| item under an ID heading (`### REQ-001 — …`) | target | heading ID inherited |
| item under an OpenSpec `### Requirement:` heading | target | admitted without an ID |
| imperative and negative constraint (`- No schema change …`, `- Reuse … exactly`) | target | admitted only under a requirement heading |
| future tense and capability wording (`guardará`, `can detect`) | target | admitted under an ID or requirement heading |
| question, cross-reference lead, change-log entry, quoted modal | control | not admitted |
| item under a `Notes` or `Changelog` heading | control | not admitted |
| table row under an ID heading | limit | not admitted |
| `AND`/`BUT`/`Y` step | limit | unchanged |

## Gates (all must hold to land; each set frozen before use)

1. **Twins.** The candidate meets all twins; B52d meets exactly the recorded subset; the judge finds 0 violations on them;
   `replay.ts synthetic` changes only the predicted rows; `npm run check` and `npm run package:integrations` are green.
2. **History.** The 716 historical predictions follow prediction 1 (`npm run corpus:report -- --baseline <B52d>`), changes listed.
3. **Earlier roots.** On the 236 roots of the earlier gates and the 17 H2c development roots (reconstructed from the committed
   sources files and recorded in an amendment before the gate runs; features over the 500-document limit and Markdown files over
   1 MB are listed, not dropped), the judge finds **0 violations**, per feature, and the P2.1/C1.1 budget holds.
4. **Fresh set and labels (T2/T2b).** T2 and T2b are sealed and opened **once**, by this candidate, after the freeze commit. Their
   line-level labels under guide v2 are **not reused**; the repurposing is recorded in [requirement-classification](requirement-classification.md#h52d-block-level-admission-pointer)
   before use. The fresh roots are unseen (no repository or owner of any `fixtures/precision/*-sources.json`, one repository per
   owner). The judge finds 0 violations there. Then units are labeled blind under guide v3 by two labelers and an adjudicator and the
   protocol bounds hold: precision ≤5% over at least 100 lineages (at most 1 error lineage at 100), recall ≤5% on a uniform prose
   sample, acceptance ≤10%, one-sided 95% Clopper-Pearson, adjudicated `unknown` counted as an error (`scripts/precision/score.ts`).
5. **Power (entry condition 4).** At least 100 lineages in total and at least 30 Spanish lineages (labelers record each unit's
   language); otherwise the result is inconclusive, the candidate is reverted and the owner decides.
6. **Evidence.** Every added finding or evidence item cites a unit the judge found (prediction 3).

The report also states, per set: units admitted, the E1.4 drift, I1.2 transitions, added and removed duplicate-identifier and
undefined-reference findings.

## Labelers and label guide v3

Two new agent sessions label blind, one packet each, and a third adjudicates disagreements and every `unknown`; none wrote the
rule, none reads the twins, predictions, engine output, key or this page, nor each other's labels. **Same-model-family limit:
declared (entry condition 3).** Label guide v3 extends v2 to the unit: the label applies to the whole block (first line plus
continuation and inherited identity), `requirement` when the block states what the product does, must do or must be in any wording
or tense; v2's rule for scenario steps with a modal is unchanged. The guide text is fixed in the freeze amendment.

> **Needs owner authorization.** The blind labels, the adjudication and any other model call of gate 4 are **not authorized and
> have not been run**. Authorization of the labelers (models, number of sessions, packet size) is requested from the owner before the
> freeze; without it gate 4 cannot hold and H52d stops as inconclusive. Phase A of #52 makes no model call.

## Follow-ups (H52c-a), each its own hypothesis, line level, not gated by entry conditions 1 to 4

Neither follow-up needs block units or guide v3. Both change findings, so they are engine slots, not part of Phase A of #52, and
each needs its own twins, judge and gates in the H52c-a shape (twins, 716 historical, earlier roots, a fresh set, 100 blind
lines). The owner orders them against the spike.

- **H52d-a, over-admission by permissive or descriptive modals.** A scenario step whose only modal is a lowercase permissive or
  descriptive use is not a requirement line. Hypothesis: excluding permissive (`may`, `puede`) and quoted-only modals from
  scenario steps removes the 9 permissive and 1 quoted-only public steps and keeps all 13 lowercase mandatory and 297 uppercase
  ones. It must not narrow by letter case: the pilot has 5 of 6 steps with a lowercase `must`.
- **H52d-b, inconsistency of IDs.** A scenario step with an ID and no modal is excluded while its bold or numbered form is
  admitted. Hypothesis: the same step is treated alike in every form.
- **Recorded as a limit, not a hypothesis:** `AND`/`BUT`/`Y`, numbered, `+` and bold step forms (0 public features and 1 pilot
  feature change).

## Stop rules and time box

- The stop rules of [requirement-classification](requirement-classification.md#stop-rules) apply: at most 3 DEV iterations; T2 and
  T2b opened once; a set viewed before the freeze is void.
- A gate that fails stops H52d: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays at the comparator's and #52 closes its spike part with known limits.
- **Time box (proposed; owner may amend before the freeze):** the freeze within 5 working days of the slot opening and the whole
  spike within 10. Past either, the spike stops and is recorded, as a failed gate.
- No rule, threshold, query, seed or label changes after the candidate exists. A harness defect found after a gate has run is fixed in
  a dated amendment that reports both runs.

## Slot and re-pin

Phase B (the candidate) starts only after #218's engine PR, or its stop record, has merged; engine merges are serial. At that time
the first amendment re-pins the comparator, records the twins file, seed and guide v3, and freezes this page.

## Reproducing the census

```bash
npx tsx --test tests/precision-h52d.test.ts
npx tsx scripts/precision/block-census.ts --roots <roots.json>
```

`block-census.ts` reads pinned public roots (shallow, git-ignored), classifies with the engine and prints counts only. It makes no
model call.

## Amendments

None yet.
