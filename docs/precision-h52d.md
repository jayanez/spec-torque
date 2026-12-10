# Pre-registered hypothesis H52d: block-level requirement admission (#52)

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). Method: [precision replay](precision-replay.md) (#39) and the
protocol of [requirement-line classification](requirement-classification.md). Results go to
[precision decisions](precision-decisions.md). Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154), W5. Follows
[H52c-a](precision-decisions.md) (scenario steps with a modal) and [H171b](precision-h171b.md) (modal-less `RF-`/`RNF-` definitions).

**Outcome (2026-12-10): stopped at gate 5, power inconclusive, no engine change; see [Amendment H52d-4](#amendment-h52d-4-2026-12-10-the-run-and-the-stop) and [precision decisions](precision-decisions.md#h52d-block-level-requirement-admission--stopped-at-gate-5-power-inconclusive-no-engine-change).**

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
   before use. The fresh roots are unseen (no repository or owner of any `fixtures/precision/*-sources.json` other than T2 and T2b, one repository per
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

> **Authorized by the owner on 2026-12-09 (Amendment H52d-1).** The blind labels and the adjudication of gate 4 **have not been run**;
> they run in #52's engine slot on the built candidate. Phase A of #52 makes no model call.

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

### Amendment H52d-1 (approved by the owner, 2026-12-09): freeze values

**Status: approved by the owner on 2026-12-09 as proposed, with the adjudicator ([comment on #52](https://github.com/jayanez/spec-torque/issues/52#issuecomment-7567903575)). The values are binding once a freeze commit (this amendment's values, the twins file and the extended scoring harness) lands before the candidate is built; the comparator re-pin is a separate amendment, H52d-2, written when the slot opens.** Docs only: no engine file, no `ENGINE_VERSION`, no model call, no packet drawn. It changes no rule, gate or threshold above; every value that this page marks as open or owner-fixed gets a proposal and a one-line reason. Owner authorization of 2026-12-09: two blind Sonnet labelers on the same packet, a Sonnet adjudicator, and the sample sizes of rows 7 to 9 (about 650 units per labeler). The authorization note under Labelers above records it. The round runs in #52's engine slot, after the freeze commit and the candidate build.

Scope note: the freeze below is for the block-level spike (the Unit and Rule A above, gate 4). **H52d-a and H52d-b are line-level follow-ups with their own pre-registration** (see [Follow-ups](#follow-ups-h52c-a-each-its-own-hypothesis-line-level-not-gated-by-entry-conditions-1-to-4)); they need no guide v3 and are not frozen here.

#### Values for the owner to approve

| # | Parameter | Proposed value | Reason |
|---|---|---|---|
| 1 | Unit and Rule A | As written above (block unit; identity own, parent, heading; table rows never admitted; nested units inherit, are no definition) | Already proposed; the freeze makes it binding |
| 2 | Draw seed | **52052** | Issue number twice; fixed before any packet exists |
| 3 | Fresh set | T2 (15 repositories) and T2b (28), `fixtures/precision/r52-t2-sources.json` and `r52-t2b-sources.json`, opened once after the freeze commit | Fixed by this page (gate 4); the repurposing is recorded in requirement-classification before use |
| 4 | Twins file | `fixtures/precision/h52d-pairs.json`, **40 cases = 20 EN/ES pairs**, 2 pairs per row of the Twins table (10 rows; the control row with four constructs is covered by two of them per pair, the freeze may add pairs), content committed in the freeze commit | Matches "at least 40 cases (20 pairs)" |
| 5 | Labelers | **Two new Sonnet sessions** labeling the **same** packet (needed for agreement and κ), blind to each other, no other model call; neither wrote the rule or reads twins, predictions, engine output, key or this page | Authorized 2026-12-09 (two labelers; the sample volume of rows 7 to 9 still needs the owner's OK); same as #218 |
| 6 | Adjudicator | **A third new Sonnet session** for every disagreement and every `unknown`, as this page requires; it sees the two labels and the item, not the key | This page requires an adjudicator; authorized by the owner on 2026-12-09 |
| 7 | Precision sample | One distinct unit per lineage, drawn with seed 52052 from the units the candidate newly admits in T2 and T2b, **up to 150 lineages** (all if fewer; fewer than 100 lineages is inconclusive under gate 5) | The bound needs at least 100 lineages (1 error lineage tolerated at 100; `score.ts` computes the tolerance at any n); the margin covers duplicates and unlabelable units |
| 8 | Recall sample | A uniform sample of distinct prose units the candidate does not admit, **up to 400**, one per lineage, seed 52052 (all lineages if T2 and T2b hold fewer; fewer than 100 lineages adjudicated `requirement` or `unknown` in it is inconclusive) | The recall population is the sampled units adjudicated `requirement` or `unknown`, and it needs at least 100 lineages; at the 33% share of requirement lineages measured on T1 ([requirement-classification](requirement-classification.md#h3-freeze-2026-11-22)) about 300 sampled lineages supply them (T2 alone has 189 lineages, so T2 + T2b must supply the rest; the shortfall rule applies), 400 leaves margin. Smaller means a likely low-power result; owner may trade cost for power |
| 9 | Acceptance sample | The lines the candidate tags `acceptance` in the same fresh set (a line-level tag, shown with its enclosing block), up to 100 lineages, seed 52052 | The protocol's third bound; Rule A adds no acceptance admission |
| 10 | Context per item | Heading chain plus two lines of context on each side (guide v2 default); the block is shown whole, with its inherited ID named | Same as v2; the unit is the block. Showing the inherited ID is deliberate (it is part of the unit's identity); the guide says the identifier alone does not make a requirement |
| 11 | Per-item fields | Label, language (`es`, `pt`, `en`, `other`), one-line reason quoting the unit | Needed for the Spanish power minimum (gate 5) |
| 12 | Thresholds (copied, not changed) | Precision ≤5%, recall ≤5%, acceptance ≤10%, one-sided 95% Clopper-Pearson, lineage-counted, at least 100 lineages; adjudicated `unknown` is an error; at least 30 Spanish lineages, counted over all labeled samples by the adjudicated language, else by the language both labelers gave (gate 5; the draw is not stratified by language). The P2.1/C1.1 drift limit of the Error budgets (≤2%, chosen without measurement) is unchanged and is not a protocol threshold | Gates 4 and 5 and the Error budgets above |
| 13 | Scoring | `scripts/precision/score.ts`, extended to block units in the freeze commit with its own tests, before any label exists | The harness must exist before the draw; no threshold changes |
| 14 | Time box | Freeze within 5 working days of the slot opening, whole spike within 10 | Kept as proposed above |
| 15 | Same-family limit | Declared; scoped to "agreement of same-family reviewers" (entry condition 3) | #65 has not calibrated a second family |

#### Label guide v3 (proposed text)

> You label one **unit** of a specification: a list item with its wrapped continuation lines, or a paragraph, shown with its
> heading chain, two lines of context on each side and, when it has none of its own, the identifier it inherits from its parent
> item or heading. Judge the whole unit, not only its first line. Give exactly one label.
>
> - `requirement`: the unit states what the product or system does, must do or must be, **in any wording or tense**, with or
>   without a modal verb (`must`, `shall`, `debe`, `guardará`, `can detect`, `No schema change …`, `Reuse … exactly`). A unit that
>   states a rule of its own and also quotes an example is a `requirement`. A unit under a requirement heading or an
>   `FR`/`NFR`/`REQ`/`RF`/`RNF` identifier is a `requirement` only if its own text states such a rule; the heading alone does not
>   make it one.
> - `acceptance`: a scenario step or success criterion that imposes no obligation of its own (`THEN the account is locked`,
>   `GIVEN a user with 4 failed attempts`, `SC-001: 95% finish in under 2 minutes`). A step with a modal that imposes an obligation
>   (`THEN the system SHALL lock the account`) is a `requirement` (decided 2026-11-22; unchanged).
> - `other`: rationale, background, a question (`?`, `¿`), a change-log entry, a cross-reference (`See FR-003`, `Ver …`), a
>   mention or quote of a modal word or identifier, a note, a heading, a table row, a status or traceability entry, or a template
>   placeholder.
> - `unknown`: only when the unit and its context do not settle the label.
>
> Whether the requirement is well written, testable, complete or true does not matter. Record the unit's language
> (`es`, `pt`, `en`, `other`) and a one-line reason that quotes the unit. Do not guess what any rule or tool would decide.

The examples are v2's, not the twins'. Differences from v2: the label applies to the block (continuation and inherited identity), not the first line; a requirement
heading or identifier alone does not make a unit a requirement; table rows are `other`. v2's scenario rule is unchanged.

#### Owner decisions and slot

- **Authorized 2026-12-09:** the adjudicator (row 6) and the sample sizes (rows 7 to 9), about 650 units per labeler
  (150 + 400 + 100); a #218-sized packet (100) would not reach the power the bounds need.
- **Slot:** #218 has stopped (H218-2); the slot opens after #217's last engine PR or stop record, as the order #217 → #52 → H188a fixes. The re-pin (H52d-2) precedes the freeze commit, which carries the twins file, this amendment's values and the extended `score.ts`/packet builder.

### Amendment H52d-2 (2026-12-10): re-pin the comparator to B52d′

**Status: docs only, written when the slot opened and before the freeze commit and the candidate.** It changes no rule, prediction, gate, threshold, query, seed, label or value of H52d-1. No engine file, no `ENGINE_VERSION`, no model call, no packet drawn.

**B52d′ = `develop` at the merge of PR #247 (#217, H217e). SHA: `b597819cd0acf905f769b82d199c395343e2b581`** (engine 0.1.36; #218 stopped with H218-2 and #217 closed on this head). It replaces `d6b072f` (engine 0.1.31) as the comparator of the run, as [Comparator](#comparator) provides. The candidate is built on it and takes engine **0.1.37**. Gates 1 to 3 and the judge half of gate 4 are run against B52d′ only; no run against `d6b072f` exists, so the re-run clause of [Comparator](#comparator) (two recorded runs; inconclusive if the admitted set differs from a labeled run) has nothing to compare: gate 4's labels are drawn once, from the candidate built on B52d′.

Slot order as [Slot and re-pin](#slot-and-re-pin) fixes it: this amendment, then the freeze commit (twins file `fixtures/precision/h52d-pairs.json`, the values of H52d-1, seed 52052, guide v3 and the extended `scripts/precision/score.ts` and packet builder), then the candidate, then the gates in order. The time box of H52d-1 row 14 runs from 2026-12-10.

### Amendment H52d-3 (2026-12-10): freeze

**Status: this page is frozen by the freeze commit that carries this amendment, before the candidate is built.** Nothing above [Amendments](#amendments) changes; later facts go in dated amendments and a gate's row keeps the result of the frozen harness. Docs, fixtures and harness only: no engine file, no `ENGINE_VERSION`, no model call, no packet drawn, no fresh root fetched or opened. It changes no threshold, seed or label rule. The values of [Amendment H52d-1](#amendment-h52d-1-approved-by-the-owner-2026-12-09-freeze-values), approved by the owner on 2026-12-09, are binding from this commit.

**What the freeze commit holds.**

| Item | Where |
|---|---|
| Twins | `fixtures/precision/h52d-pairs.json`: **42 cases, 21 EN/ES pairs** (11 target pairs, 6 control pairs, 4 limit pairs; H52d-1 row 4 allowed the freeze to add pairs). B52d′ (engine 0.1.36) meets 22; the 20 it does not meet are the ten target pairs that add a unit (the eleventh, an item under its own ID, pins a unit the earlier rule already admits). A line the candidate newly admits carries a vague word, so the candidate reads it (an E1.2 finding) and the baseline does not |
| Seed | **52052** for every draw |
| Label guide v3 | `fixtures/precision/h52d-guide-v3.md`: the text of H52d-1 under "Label guide v3 (proposed text)", verbatim, the whole instruction of a labeler |
| Judge | `scripts/precision/h52d-judge.ts` (predictions 1 to 4, its own copy of Rule A and of the 0.1.36 line rule; reads the unit with `block-units.ts`) |
| Packet and scoring | `scripts/precision/h52d-packet.ts` (the three samples, one distinct unit per lineage, seed 52052) and `scripts/precision/score.ts` (`scoreBlocks`, `--blocks`: per-sample bounds and the Spanish power) |
| Tests | `tests/precision-h52d.test.ts`; on B52d′ the H52d expectations run only with `SPECTORQUE_H52D_TESTS=1` and fail there by design, and the B52d′ pin passes (`SPECTORQUE_H52D_BASELINE=1` after the candidate) |
| Fresh set | T2 and T2b stay sealed. They are fetched (shallow, pinned, git-ignored) after this commit and opened once, by the built candidate; the repurposing is recorded in [requirement-classification](requirement-classification.md#h52d-block-level-admission-pointer) |

**Readings fixed before the candidate** (each follows from the page, none changes a threshold):

1. **The unit is the engine's own.** The candidate admits a unit by its **first line** (evidence stays line-based); a unit is the first line plus the wrapped continuation lines the engine already joins. The question and cross-reference tests read the whole unit. Nesting, heading identity and the exclusion of table rows, headings, quotes and fences are as in [Unit](#unit-proposed-the-owner-fixes-it-at-the-freeze), and an item inherits the identity of its nearest ancestor item, a paragraph that of its heading.
2. **"Not a scenario step" includes the `AND`, `BUT` and `Y` leads.** A unit whose first line starts with `GIVEN`, `WHEN`, `THEN`, `AND`, `BUT`, `DADO`, `CUANDO`, `ENTONCES` or `Y` is not admitted by Rule A, so the limit "AND/BUT/Y steps stay a limit" holds. The earlier scenario rule of H52c-a is unchanged.
3. **A unit admitted only by Rule A is a requirement line for the practices that read the requirement set** (E1.2, E1.4, E2.1, I1.2, I2.2, C1.2 and the actor context of P2.1/C1.1), **and for nothing else:** it is identified (it raises no `missing-identifier`), defines no ID, resolves no reference, joins no namespace, and can add no `duplicate-identifier` or `undefined-reference`. The judge treats any change of those findings, and of every practice outside that list, as a violation.
4. **Prediction 1 and the actor-context budget.** `P2.1`/`C1.1` `partial→missing` is counted by the judge per feature (`actorContextLost`) and reported against the 2% limit of the [Error budgets](#error-budgets) on the earlier roots. Any other transition class than the ones of the budgets is a violation.
5. **Controls pin that the candidate adds nothing.** A quoted modal is already admitted by the modal rule of 0.1.36 (the twin `quoted-modal` pins that); it is not "not admitted", it is unchanged.
6. **Judge and engine must agree on the units.** The judge probes each unit it found (a vague word appended to its first line): the candidate must read every one as a requirement line (an E1.2 `unbounded-wording` finding there) and the baseline none. A unit the candidate does not read fails the run.
7. **Recall sample.** H52d-1 row 8 words the recall population as "distinct prose units the candidate does not admit". Its own arithmetic (the requirements of the sample are the recall population; about 33% of the sampled lineages are requirements) only holds for a **uniform sample of all prose units**, admitted or not: over unadmitted units alone every requirement found would be a miss and recall would read 100%. The sample is therefore uniform over every item and paragraph of the spec documents in full scope with a word of three letters, each predicted `requirement` (admitted by 0.1.36 or by Rule A), `acceptance` (a scenario step without a modal) or `other`. Size (up to 400 lineages), seed, one unit per lineage and the bound are those of row 8. The owner can overrule this reading before the candidate is built; it changes the draw, not the budget (about 650 units per labeler).
8. **Draw.** The three samples are drawn in the order precision (150), acceptance (100), recall (400); a text already drawn is left out of the later samples, so no unit is labeled twice. A sample with fewer lineages than asked is taken whole and recorded as short; gate 5 decides.

**Run order after the candidate** (as the page fixes it): `npm run corpus:report -- --baseline <B52d′>`; `precision:replay` (synthetic); `h52d-judge.ts synthetic`; gate 3 on the 236 earlier roots and 17 development roots (reconstructed from the committed sources files and recorded in an amendment before the gate runs); the judge on T2 and T2b with `--units`; `h52d-packet.ts`; the label round (two blind Sonnet labelers on the same packet, one Sonnet adjudicator, once); `score.ts --blocks`.

### Amendment H52d-4 (2026-12-10): the run, and the stop

**Status: recorded after the gates ran on the candidate `468cfbe` (engine 0.1.37, on B52d′ = `b597819`).** It changes no rule, prediction, gate, threshold, query, seed or label rule. The candidate stays on the branch `claude/52-h52d-candidate`; `develop` keeps engine 0.1.36 (see [precision decisions](precision-decisions.md#h52d-block-level-requirement-admission--stopped-at-gate-5-power-inconclusive-no-engine-change)).

**Gate 3 roots (reconstructed, recorded with the run, not before it).** `scripts/precision/h52d-roots.ts` (frozen in `7b3b18d` on the candidate branch, carried into this PR) lists the pinned repository commits of the sources files of H171b's gate 3 (`h3a`, `h5a`, `h6`, `h6a`, `h6a-2`, `h8`, `h85`, `h9`, `h9-2`, `h104`, `h104a`, `h106`, `h92`, `h92a`, `h52c`, `h52ca`, `h94`, `h152`, `h152a`, `h171`, `h171a`) and adds H171b's own fresh set (`h171b`, 14 repositories, now an earlier set): 251 distinct repository commits, **250 fetched** in the git-ignored `.spec-torque/precision/roots-h94/` of earlier rounds. Not fetched: `github.com/umyunsang/UMMAYA` at `72ed9b5` (the repository no longer exists, Amendment H94-3). The 17 H2c development roots (`h2c`) are reported separately. The list follows from the committed files alone; no choice depended on any result. Features over the 500-document limit are listed and not judged, and Markdown files over 1 MB are listed (`--allow-over-limit`, as H171b).

**Fresh set opened once.** T2 and T2b (`r52-t2-sources.json`, 15 repositories; `r52-t2b-sources.json`, 28) were fetched (shallow, pinned) after the freeze commit and read once, by `h52d-judge.ts scan --units` on the candidate. No repository failed.

**Why no label round ran.** The precision sample is one unit per lineage over the lineages that hold a newly admitted unit. T2 and T2b hold **76** such lineages (1,552 units in 79 features; 75 after the distinct-text rule of the draw), fewer than the 100 that [Gate 4](#gates-all-must-hold-to-land-each-set-frozen-before-use) and H52d-1 row 7 require ("fewer than 100 lineages is inconclusive under gate 5"); the acceptance sample is short as well (47 lineages). No draw, label or adjudication can raise either count, so the outcome is fixed by the frozen design before any label exists. The owner's authorization of the label round (H52d-1 rows 5 to 9) is **unspent**: no model call was made. The packet the frozen builder drew (522 items: 75 precision, 47 acceptance, 400 recall) is kept in the operator directory, not committed.

## Resumen en español

La enmienda H52d-1 (aprobada por la persona responsable el 2026-12-09, tal como se propuso) reúne los valores que deben congelarse antes de
construir el candidato de H52d: unidad y regla A, semilla 52052, conjunto nuevo T2/T2b, archivo de gemelos
(`h52d-pairs.json`, 40 casos = 20 pares EN/ES), dos etiquetadores Sonnet ciegos, un adjudicador Sonnet (autorizado),
tamaños de muestra (precisión hasta 150 linajes, recall hasta 400, aceptación hasta 100), el texto de la guía de etiquetado v3 y los
umbrales copiados sin cambios (5 % / 5 % / 10 %, al menos 100 linajes, al menos 30 en español). No cambia el motor, no sube
`ENGINE_VERSION` y no ejecuta ninguna llamada a modelo. H52d-a y H52d-b son seguimientos a nivel de línea con su propio
preregistro y no se congelan aquí.

La enmienda H52d-2 (2026-12-10) fija el comparador B52d′ en `develop` en `b597819cd0acf905f769b82d199c395343e2b581` (fusión del PR #247, motor 0.1.36). El candidato
usará el motor 0.1.37. Solo documentación: no cambia reglas, umbrales, semilla ni etiquetas, y no hace llamadas a modelo.

La enmienda H52d-3 (2026-12-10) congela la página: archivo de gemelos (42 casos, 21 pares EN/ES), semilla 52052, guía v3 (`fixtures/precision/h52d-guide-v3.md`),
juez, constructor de paquetes y puntuación por bloques. Fija además ocho lecturas previas al candidato (unidad del motor, pasos `AND`/`BUT`/`Y`, efectos de una unidad
admitida solo por la regla A, presupuesto de contexto de actor, controles, concordancia juez–motor, muestra de recall uniforme sobre toda la prosa y orden de sorteo). No cambia
umbrales, semilla ni reglas de etiquetado, y no hace llamadas a modelo.

La enmienda H52d-4 (2026-12-10) registra la ejecución sobre el candidato `468cfbe` (motor 0.1.37) y la parada: el conjunto nuevo (T2 y T2b) solo tiene 76 linajes con una unidad
recién admitida (menos de los 100 que exige la puerta 4), así que el resultado es inconcluyente por potencia (puerta 5) y no se ejecutó la ronda de etiquetado, que sigue autorizada
y sin gastar. El candidato queda en la rama `claude/52-h52d-candidate`; `develop` mantiene el motor 0.1.36.
