# Pre-registered hypothesis H173: ID ranges resolve every ID they cover (#173)

Tracking: [#173](https://github.com/jayanez/spec-torque/issues/173) (split from [#171](https://github.com/jayanez/spec-torque/issues/171),
owner decision 2026-12-01). Method: [precision replay](precision-replay.md) (#39). Results go to
[precision decisions](precision-decisions.md). Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot 4,
after #187, #176 and H171b, before #189).

**Status: frozen on 2026-12-08, on baseline B173 and before the candidate exists.** Measured on 2026-12-08: **fails gate 1; reverted and stopped** ([decision](precision-decisions.md#h173-id-ranges-resolve-every-id-they-cover--fails-gate-1-reverted-and-stopped-owner-decision-h173a-follows)); H173a follows. Nothing in the sections before [Amendments](#amendments) is changed after the candidate is built. Later facts go in dated
amendments; a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0 (not part of the 0.3.2 pilot candidate). The only model calls this page plans are the two
gate-4 labelers fixed below; the owner authorized them on 2026-12-08 (Amendment H173-1).

## Baseline engine

**B173 = `develop` at the merge of PR #199 (H171b, engine 0.1.28). SHA: `8c5fc8a40cb181941568b6449fa57e52ac168fe6`.** The candidate takes the next patch
version, 0.1.29, and keeps it only if every gate holds.

## The gap

On B173 a plan or tasks line cites only the IDs written in full:

```md
- [ ] T001 Implement REQ-001–004.        <- cites REQ-001 only
- [ ] T002 Implement FR-001-FR-004.      <- cites FR-001 and FR-004
- [ ] T003 Implementar RF-001 a RF-004.  <- cites RF-001 and RF-004
```

Range expansion exists only in the change report (`src/core/changes.ts`: cap 200, reversed ranges skipped), with its own copy of
the grammar. A review found that no analysis score or finding uses the IDs inside a range, so this is an enhancement, not a score
defect: the analysis's traceability lists fewer task ↔ requirement links than the documents state, and an undefined ID inside a
cited range is not reported. On a private English Spec Kit repository (86 features), expanding ranges raised the features with a
complete task ↔ requirement trace from 63 to 66. That count **motivated** the change; it is not evidence for H173 and no gate
counts it.

## Policy

**H173.** Exactly:

- **R1, one grammar.** A range is the change report's grammar (#127), unchanged: `X-1 to X-3`, `X-1 a X-3` (Spanish), `X-1..X-3`,
  `X-1–X-3` (en dash), `X-1-X-3` (hyphen), each with optional spaces or tabs around `..`, `–` and `-`, and a bare second number of the
  first one's digit width after `..` or an en dash (`X-001..003`, `X-001–003`). Both IDs have the same prefix (`FR-001 to NFR-003` is
  no range). Nothing letter, digit or hyphen stands right before the first ID (`VPC-FR-001 to VPC-FR-003` is no range), and
  nothing letter, digit, hyphen or `.digit` right after the last.
- **R2, expansion bounds.** A range is *expandable* when its second number is greater than its first and fewer than 200 apart (the
  change report's cap). It then covers every ID from first to last; the IDs between them take the first number's digit width, the
  last is as written. A reversed, equal, oversized or malformed range (a bare number of another width) is **not expanded**: the line
  cites exactly what B173 cites.
- **R3, one implementation.** The grammar and the bounds move into `src/core/references.ts`, beside the namespace rule they already
  share (`references.ts:11`, which keeps `FR-001-FR-003` from reading as a namespace; kept). The change report and the analysis call
  it; each keeps its own ID families (the report: upper-case `FR`, `NFR`, `REQ`, `SC` and `T`; the analysis: `FR`, `NFR`, `REQ`, `R`,
  `RF`, `RNF`, any case, as `requirementId`). The change report's output is unchanged.
- **R4, analysis citations.** A plan or tasks line (the analysis's references, `referencesOf`) cites, for each expandable range,
  every ID it covers, in place of the IDs `requirementId` found inside the range's text. The IDs outside any expandable range are
  read as on B173. Each cited ID goes through the same gates as on B173: the `R-`/`RF`/`RNF` family gate (a family the feature's
  spec does not use cites nothing), resolution against the feature's definitions, and the namespace or `SPEC-<n>` qualifier read in
  the text before the range's first ID. So:
  - **traceability** gains one entry per covered ID that B173 did not cite, at the range's position on the line, in ascending order;
  - **`I2.3.undefined-reference`** is reported for a gained ID that does not resolve, unless the range is qualified by another
    specification (as for any ID).
- **Not changed.** Definitions and resolution read the spec as on B173: a range on a spec line defines and resolves only the IDs
  written (a recorded limit). Admission, identification, I2.3's practice evidence (a line with a range already cites its first
  ID), every other practice, finding, decision and score.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Both languages read the same grammar; `a` is the Spanish `to`, and either
word joins IDs of either family. A namespaced range is not expanded. A range on a spec line does not define the IDs inside it.
`FR-001 to FR-12` expands `FR-002`…`FR-011` in the first ID's width and cites `FR-12` as written.

## Predictions

Judged per feature by `scripts/precision/h173-judge.ts`, which reads the documents itself and finds the range citations by its own
copy of the grammar (`rangeCitations`: plan and tasks lines of active documents with an expandable range).

1. **Historical and earlier controls.**
   a. The 716 historical predictions do not change (`npm run corpus:report -- --baseline <B173>`: 0 observations, 0 metric groups).
   b. The minimal pairs (`replay.ts synthetic`) change 0 rows (they score lines, not traceability).
   c. Every earlier twin and test is unchanged (`npm run check`); the change report's tests in `tests/changes.test.ts` pass
      unchanged.
2. **Isolation.** A feature with no range citation is identical in both engines.
3. **Features with a range citation.** Only these differences:
   a. Every practice, dimension, summary count, decision and artifact is identical.
   b. `traceability`: the B173 entries, unchanged and in order, are a subsequence of the candidate's; every added entry is an ID that
      a range on its line covers.
   c. No finding is removed; the only findings added are `I2.3.undefined-reference` errors, each for an added entry that does not
      resolve, on its line and for its ID.
4. **Counts reported per set:** features with a range citation, features changed, added traceability entries (resolved and not),
   added undefined-reference errors and the features that gain one.

## Twins

`fixtures/precision/h173-pairs.json`, 34 cases (17 EN/ES pairs; English uses `FR-`/`NFR-`, Spanish `RF-`/`RNF-`; each feature has
a spec, a plan and a tasks document). Each pins I2.3, the complete findings and the complete traceability (`to|resolved`, in order).
`baseline` records whether B173 meets the case: every target is unmet, every control and limit met.

| Pair | Construct | What it pins |
|---|---|---|
| `bare-en-dash`, `hyphen-prefixed`, `word`, `dots`, `lowercase`, `nfr` | target | the issue's forms (`REQ-001–004`, `REQ-001-REQ-004`, `RF-001 a RF-004`, `X to Y`), two dots, any case, the non-functional family: every covered ID is cited and resolves |
| `undefined-inside` | target | an ID inside the range that the spec does not define is an undefined-reference error |
| `modal-less-definitions` | target | modal-less definitions (FR by mention; RF in defining position since H171b) resolve every ID of a cited range |
| `other-spec` | target | a range qualified by another `SPEC-<n>` adds unresolved entries and no error |
| `reversed`, `oversized`, `bare-width`, `number-after`, `mixed-family`, `list` | control | not expanded: a reversed range, 200 apart, a bare number of another width, `FR-001 to 3`, two families, `FR-001 and FR-003` |
| `namespaced`, `range-definition` | limit | a namespaced range is not expanded; a range on a spec line defines only its written IDs |

`tests/precision-h173.test.ts` also pins the judge's readers (`rangesIn`, `rangeCitations`) and its checks.

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 34 twins; B173 meets exactly the 16 controls and limits; the judge on the twins finds 0
   violations; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass.
2. **History.** Predictions 1a and 1b: `npm run corpus:report -- --baseline <B173>` and `replay.ts synthetic --baseline <B173>`
   with zero changes.
3. **Roots.** On the [root set](#roots) the frozen judge finds **0 violations**, per feature. Features over the 500-document limit
   and Markdown files over 1 MB are listed, not dropped.
4. **Adjudication.** The distinct range citations (range text and line) of the changed features of the root set, up to **100**
   drawn with **seed 17317**, are labeled blind by the two [labelers](#labelers). **Threshold:** an item passes only when both
   label it `positive`; a `negative`, an `unknown` or a disagreement fails it. At most 5% of the items (rounded down) may fail, and
   at most 2 when there are 40 or fewer.
5. **Power.** At least 20 items are drawn; otherwise the result is low-power: H173 does not land (inconclusive), is reverted, and
   the owner decides. A draw shorter than 100 is taken whole (`--allow-short`) and reported.

## Roots

The roots of H171b's gates, reconstructed from the committed sources files as recorded in Amendments H171b-2 and H171b-4: the 236
roots of its gate 3 and the 14 roots of its fresh set (250 roots, `.spec-torque/precision/roots-h94/`, git-ignored, at their pinned
commits). They were chosen for earlier hypotheses, not for ranges. The 17 H2c development roots
(`.spec-torque/precision/roots-h171-dev/`) are judged and reported separately and give no gate-4 item. A root that cannot be read
fails the gate; none is substituted.

**Power check, before the candidate.** `h173-judge.ts power --baseline <B173> --roots <roots.json>` counts, with the baseline's
classification only, the roots with a range citation and the distinct range lines (counts only, no text). The count is recorded
in an amendment. It decides nothing: gate 5 is judged on the draw.

## Labelers

Two **new** Sonnet agent sessions, started for H173, one packet each, with no other model call. They did not write the rule and are
instructed to read neither the twins, the predictions, engine output, the key, this page, nor each other's labels. Each reads every
item in full, quotes each target line, and gives one label and a one-line reason grounded in the supplied text.

**Packet.** `h173-packet.ts --detail <h173-scan.json> --roots <roots.json> --out <dir> --items 100 --seed 17317 --context 4
[--allow-short]`. `key.json` is never shown.

### Labeling guide

**Proposition** (per item, with its range text): "On the marked line, `<range>` cites every requirement identifier from its first
to its last (a range: for `FR-001 to FR-004`, also FR-002 and FR-003), not only the identifiers written."

- `positive`: the author means the whole span (a task, plan step or note that covers or implements every ID in it).
- `negative`: the text names only the IDs written (for example a pair, a before/after or a renumbering, a version or a code that
  is not a requirement identifier), or it is not about requirements.
- `unknown`: the line and its context do not settle it.

Whether the cited IDs exist, or the task is well written, does not matter.

## Candidate

`src/core/references.ts`: the range grammar and bounds (R1–R3) as a pattern builder and a reader that returns each range's span
and covered IDs. `src/core/changes.ts` `occurrences` calls it with its families (output unchanged). `src/core/analyze.ts`
`referencesOf` calls it with the analysis families and replaces the IDs inside an expandable range by the covered IDs (R4). No
other site changes. A timing case for long lines is in the candidate's tests. `ENGINE_VERSION` 0.1.28 → 0.1.29 only if H173 lands
(with the README and `docs/rubric.md` engine badges, `docs/architecture.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the
candidate is reverted and the engine stays 0.1.28.

## Replay

```sh
npx tsx --test tests/precision-h173.test.ts
SPECTORQUE_H173_BASELINE=1 npx tsx --test tests/precision-h173.test.ts   # on B173
node --import tsx scripts/precision/h173-judge.ts synthetic --baseline <B173> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B173> --candidate <candidate>
npm run corpus:report -- --baseline <B173>
node --import tsx scripts/precision/h173-judge.ts scan --baseline <B173> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H173: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays 0.1.28, and a docs-only record is proposed.
- Gate 5 below its minimum, or no labeler authorization: inconclusive, handled as a failure.
- No rule, threshold, seed or label is changed after the candidate exists. A harness defect found after a gate has run is fixed in a
  dated amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H173-1 (2026-12-08): labeler authorization, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule,
prediction, gate, threshold, seed or label.

The owner authorized, on 2026-12-08 (asked in the orchestrating session of the post-pilot wave), the two gate-4 labelers of
[Labelers](#labelers): two new blind Sonnet agent sessions, one packet each, no other model call, on the same terms as H171b.
Nothing beyond those two calls is authorized.

### Amendment H173-2 (2026-12-08): a per-line bound on expansion, found in the candidate before any gate ran

**Status: recorded after the candidate was built and before any gate, the power check's result or any root output was seen.**
It adds one bound to R2 and changes no prediction, gate, threshold, seed or label.

The candidate as R2 describes it ran out of memory on a 1 MB tasks line of 80,000 ranges (`FR-1-FR-199 ` repeated): each range is
within the 200-ID cap, so the line cited about 16 million IDs. The frozen policy bounds one range, not a line. **Added to R2:** the
expandable ranges of one line cover at most **200 IDs in all**, in line order; a range that would exceed what is left of that budget
is not expanded (its line cites what B173 cites for it). On that line the candidate now cites 160,197 IDs in about 0.5 s
(`tests/references.test.ts`). The change report keeps its output (R3): it reads the shared grammar without the budget, as before.

The judge is unchanged: it checks that every added entry is covered by a range on its line, so a range left unexpanded by the budget
cannot pass as a violation, and the twins (no line covers more than 5 IDs) do not reach the budget. A line that the budget cuts in
the root set is counted in the report.

### Amendment H173-3 (2026-12-08): the run, and the stop

**Status: recorded after gates 1 and 2 ran on the candidate `8736859`.** It changes no rule, prediction, gate, threshold, seed or label.

- **Gate 1 fails.** The candidate meets all 34 twins and B173 meets exactly the 16 controls and limits, but the frozen judge on the twins
  finds **2 violations**, `other-spec-en` and `other-spec-es`: "a finding was removed". B173 reads the last ID of
  `SPEC-002 FR-001-FR-003` as unqualified (the text right before it is `FR-001-`, a range start, so neither a namespace nor `SPEC-<n>`)
  and reports `I2.3.undefined-reference` for `FR-003`; the candidate, as R4 states, reads every ID of the range through the qualifier
  before its first ID, so `FR-003` is cited from `SPEC-002` and the error goes. Prediction 3c ("no finding is removed") did not foresee
  this consequence of R4: the prediction is wrong, not the harness, and the gate row keeps the failure.
- **Gate 2 holds:** `npm run corpus:report -- --baseline 8c5fc8a`: 0 of 36 observations and 0 of 220 metric groups changed;
  `replay.ts synthetic`: 0 rows changed, 0 regressions.
- **Not run.** The power check and the gate 3 root scan were started and stopped before any output was read, so that H173a can use the
  same roots unseen. Gates 4 and 5: no packet was built and no model call was made.
- The candidate is reverted in `96b8fa9`; `ENGINE_VERSION` stays 0.1.28.
