# Pre-registered hypothesis H173a: ID ranges resolve every ID they cover, second attempt (#173)

Tracking: [#173](https://github.com/jayanez/spec-torque/issues/173) (split from [#171](https://github.com/jayanez/spec-torque/issues/171),
owner decision 2026-12-01). Method: [precision replay](precision-replay.md) (#39). Results go to
[precision decisions](precision-decisions.md). Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot after
#189). Follows [H173](precision-h173.md), which failed gate 1 on its own twins and stopped (owner decision 2026-12-08: accept the
stop and run H173a).

**Status: frozen on 2026-12-08, on baseline B173a and before the candidate exists.** Measured on 2026-12-08: **fails gate 1; reverted and stopped** ([decision](precision-decisions.md#h173a-id-ranges-resolve-every-id-they-cover-second-attempt--fails-gate-1-reverted-and-stopped-owner-decision-h173b-follows)); H173b follows. Nothing in the sections before [Amendments](#amendments) is changed after the candidate is built. Later facts go in dated
amendments; a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0 (not part of the 0.3.2 pilot candidate). The only model calls this page plans are the two
gate-4 labelers fixed below, authorized by the owner (Amendment H173a-1).

## What changes from H173

H173's candidate met all its twins, but its judge found 2 violations on them: for `SPEC-002 FR-001-FR-003`, B173 reads `FR-003` as
unqualified (the text right before it is a range start) and reports it undefined, while the candidate, as H173's R4 states, reads the
whole range through `SPEC-002` and removes that error. H173's prediction 3c said no finding is removed. H173a keeps H173's policy and
changes, before any root output has been seen (H173's root scan and power check were stopped unseen, Amendment H173-3):
1. **Prediction 3c** allows removing that error, and only that one (below).
2. **R2 keeps H173's per-line budget** (Amendment H173-2): the expanded ranges of one line cover at most 200 IDs in all.
3. **R1 reads ranges at word boundaries in the analysis**: no underscore touches the range either, so a range always starts at an ID
   the analysis already reads (found by H173's code review: `my_FR-001-FR-003` was a range for the shared grammar while B173 reads no
   `FR-001` there).
4. **The harness** takes the review fixes of H173's record (#219): the judge compares every top-level field of both assessments,
   reads the budget and counts the lines it cuts; the packet takes only expanded ranges whose IDs the candidate added, refuses a scan
   that is not a passing H173a scan, and fails below gate 5's minimum. The twins add one control pair (`underscore`).

## Baseline engine

**B173a = `develop` at the merge of PR #220 (#189, engine 0.1.29). SHA: `9c9159176560fac87fc946a5ee0a61ec3f44a51b`.** The candidate
takes the next patch version, 0.1.30, and keeps it only if every gate holds. `tests/precision-h173a.test.ts` reads B173a's engine
version (`onBaseline`, 0.1.29).

## The gap

On B173a a plan or tasks line cites only the IDs written in full:

```md
- [ ] T001 Implement REQ-001–004.        <- cites REQ-001 only
- [ ] T002 Implement FR-001-FR-004.      <- cites FR-001 and FR-004
- [ ] T003 Implementar RF-001 a RF-004.  <- cites RF-001 and RF-004
```

Range expansion exists only in the change report (`src/core/changes.ts`: cap 200, reversed ranges skipped), with its own copy of
the grammar. A review found that no analysis score or finding uses the IDs inside a range, so this is an enhancement, not a score
defect: the analysis's traceability lists fewer task ↔ requirement links than the documents state, and an undefined ID inside a
cited range is not reported. On a private English Spec Kit repository (86 features), expanding ranges raised the features with a
complete task ↔ requirement trace from 63 to 66. That count **motivated** the change; it is not evidence for H173a and no gate
counts it.

## Policy

**H173a.** Exactly:

- **R1, one grammar.** A range is the change report's grammar (#127), unchanged: `X-1 to X-3`, `X-1 a X-3` (Spanish), `X-1..X-3`,
  `X-1–X-3` (en dash), `X-1-X-3` (hyphen), each with optional spaces or tabs around `..`, `–` and `-`, and a bare second number of the
  first one's digit width after `..` or an en dash (`X-001..003`, `X-001–003`). Both IDs have the same prefix (`FR-001 to NFR-003` is
  no range). Nothing letter, digit or hyphen stands right before the first ID (`VPC-FR-001 to VPC-FR-003` is no range), and
  nothing letter, digit, hyphen or `.digit` right after the last. **In the analysis**, no underscore either (`x_FR-001-FR-003` is no
  range), as the analysis reads IDs at word boundaries; the change report keeps its boundary.
- **R2, expansion bounds.** A range is *expandable* when its second number is greater than its first and fewer than 200 apart (the
  change report's cap). It then covers every ID from first to last; the IDs between them take the first number's digit width, the
  last is as written. **Budget:** the expandable ranges of one analysis line cover at most **200 IDs in all**, in line order; a range
  that would exceed what is left is not expanded. A reversed, equal, oversized, malformed or over-budget range is **not expanded**:
  the line cites exactly what B173a cites for it.
- **R3, one implementation.** The grammar and the bounds move into `src/core/references.ts`, beside the namespace rule they already
  share (`references.ts:11`, which keeps `FR-001-FR-003` from reading as a namespace; kept). The change report and the analysis call
  it; each keeps its own ID families (the report: upper-case `FR`, `NFR`, `REQ`, `SC` and `T`; the analysis: `FR`, `NFR`, `REQ`, `R`,
  `RF`, `RNF`, any case, as `requirementId`). The change report's output is unchanged.
- **R4, analysis citations.** A plan or tasks line (the analysis's references, `referencesOf`) cites, for each expandable range,
  every ID it covers, in place of the IDs `requirementId` found inside the range's text. The IDs outside any expandable range are
  read as on B173a. Each cited ID goes through the same gates as on B173a: the `R-`/`RF`/`RNF` family gate (a family the feature's
  spec does not use cites nothing), resolution against the feature's definitions, and the namespace or `SPEC-<n>` qualifier read in
  the text before the range's first ID. So:
  - **traceability** gains one entry per covered ID that B173a did not cite, at the range's position on the line, in ascending order;
  - **`I2.3.undefined-reference`** is reported for a gained ID that does not resolve, unless the range is qualified by another
    specification (as for any ID);
  - an ID written inside a range qualified by another specification (`SPEC-002 FR-001-FR-003`) is read through that qualifier, so
    B173a's `I2.3.undefined-reference` for it (B173a reads `FR-003` there as unqualified) is no longer reported.
- **Not changed.** Definitions and resolution read the spec as on B173a: a range on a spec line defines and resolves only the IDs
  written (a recorded limit). Admission, identification, I2.3's practice evidence (a line with a range already cites its first
  ID), every other practice, finding, decision and score.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Both languages read the same grammar; `a` is the Spanish `to`, and either
word joins IDs of either family. A namespaced range is not expanded, nor a range touched by an underscore, nor one past the line's
200-ID budget. A range on a spec line does not define the IDs inside it.
`FR-001 to FR-12` expands `FR-002`…`FR-011` in the first ID's width and cites `FR-12` as written.

## Predictions

Judged per feature by `scripts/precision/h173a-judge.ts`, which reads the documents itself and finds the range citations by its own
copy of the grammar and the budget (`rangeCitations`: the ranges of plan and tasks lines of active documents that the analysis
expands).

1. **Historical and earlier controls.**
   a. The 716 historical predictions do not change (`npm run corpus:report -- --baseline <B173a>`: 0 observations, 0 metric groups).
   b. The minimal pairs (`replay.ts synthetic`) change 0 rows (they score lines, not traceability).
   c. Every earlier twin and test is unchanged (`npm run check`); the change report's tests in `tests/changes.test.ts` pass
      unchanged.
2. **Isolation.** A feature with no range citation is identical in both engines.
3. **Features with a range citation.** Only these differences:
   a. Every practice, dimension, summary count, decision and artifact is identical.
   b. `traceability`: the B173a entries, unchanged and in order, are a subsequence of the candidate's; every added entry is an ID that
      a range on its line covers.
   c. The only findings added are `I2.3.undefined-reference` errors, each for an added entry that does not resolve, on its line and
      for its ID. The only findings removed are `I2.3.undefined-reference` errors on a line for an ID that an expanded range on that
      line covers, where the text right before the range's first ID is `SPEC-<n>` naming another specification than the feature's
      own folder number, at most once per such ID and range.
4. **Counts reported per set:** features with a range citation, features changed, added traceability entries (resolved and not),
   added and removed undefined-reference errors, the features that gain one, and the lines the budget cuts.

## Twins

`fixtures/precision/h173a-pairs.json`, 36 cases (18 EN/ES pairs: H173's 34 and `underscore`; English uses `FR-`/`NFR-`, Spanish `RF-`/`RNF-`; each feature has
a spec, a plan and a tasks document). Each pins I2.3, the complete findings and the complete traceability (`to|resolved`, in order).
`baseline` records whether B173a meets the case: every target is unmet, every control and limit met.

| Pair | Construct | What it pins |
|---|---|---|
| `bare-en-dash`, `hyphen-prefixed`, `word`, `dots`, `lowercase`, `nfr` | target | the issue's forms (`REQ-001–004`, `REQ-001-REQ-004`, `RF-001 a RF-004`, `X to Y`), two dots, any case, the non-functional family: every covered ID is cited and resolves |
| `undefined-inside` | target | an ID inside the range that the spec does not define is an undefined-reference error |
| `modal-less-definitions` | target | modal-less definitions (FR by mention; RF in defining position since H171b) resolve every ID of a cited range |
| `other-spec` | target | a range qualified by another `SPEC-<n>` adds unresolved entries and no error, and B173a's error for its last ID goes (prediction 3c) |
| `reversed`, `oversized`, `bare-width`, `number-after`, `mixed-family`, `list`, `underscore` | control | not expanded: a reversed range, 200 apart, a bare number of another width, `FR-001 to 3`, two families, `FR-001 and FR-003`, `x_FR-001-FR-003` |
| `namespaced`, `range-definition` | limit | a namespaced range is not expanded; a range on a spec line defines only its written IDs |

`tests/precision-h173a.test.ts` also pins the judge's readers (`rangesIn`, `budgeted`, `otherSpec`, `rangeCitations`), each allowance
and violation of its checks, and the packet's refusals. The budget is pinned by the candidate's unit tests (no twin line reaches it).

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 36 twins; B173a meets exactly the 18 controls and limits; the judge on the twins finds 0
   violations; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass.
2. **History.** Predictions 1a and 1b: `npm run corpus:report -- --baseline <B173a>` and `replay.ts synthetic --baseline <B173a>`
   with zero changes.
3. **Roots.** On the [root set](#roots) the frozen judge finds **0 violations**, per feature. Features over the 500-document limit
   and Markdown files over 1 MB are listed, not dropped.
4. **Adjudication.** The distinct range citations (range text and line) whose covered IDs the candidate added, in the changed
   features of the root set, up to **100** drawn with **seed 17317**, are labeled blind by the two [labelers](#labelers). **Threshold:** an item passes only when both
   label it `positive`; a `negative`, an `unknown` or a disagreement fails it. At most 5% of the items (rounded down) may fail, and
   at most 2 when there are 40 or fewer.
5. **Power.** At least 20 items are drawn; otherwise the result is low-power: H173a does not land (inconclusive), is reverted, and
   the owner decides. A draw shorter than 100 is taken whole (`--allow-short`) and reported. The packet exits non-zero below 20.

## Roots

H173's root set: the roots of H171b's gates, reconstructed from the committed sources files as recorded in Amendments H171b-2 and
H171b-4: the 236 roots of its gate 3 and the 14 roots of its fresh set (250 roots, `.spec-torque/precision/roots-h94/`, git-ignored,
at their pinned commits). They were chosen for earlier hypotheses, not for ranges, and no H173 output on them was read (Amendment
H173-3). The 17 H2c development roots
(`.spec-torque/precision/roots-h171-dev/`) are judged and reported separately and give no gate-4 item. A root that cannot be read
fails the gate; none is substituted.

**Power check, before the candidate.** `h173a-judge.ts power --baseline <B173a> --roots <roots.json>` counts, with the baseline's
classification only, the roots with a range citation and the distinct range lines (counts only, no text). The count is recorded
in an amendment. It decides nothing: gate 5 is judged on the draw.

## Labelers

Two **new** Sonnet agent sessions, started for H173a, one packet each, with no other model call. They did not write the rule and are
instructed to read neither the twins, the predictions, engine output, the key, this page, nor each other's labels. Each reads every
item in full, quotes each target line, and gives one label and a one-line reason grounded in the supplied text.

**Packet.** `h173a-packet.ts --detail <h173a-scan.json> --roots <roots.json> --out <dir> --items 100 --seed 17317 --context 4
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

`src/core/references.ts`: the range grammar and bounds (R1–R3) as a pattern builder (families, flags and the boundary characters)
and a reader that returns each range's span and covered IDs within a budget. `src/core/changes.ts` `occurrences` calls it with its
families, its boundary and no budget (output unchanged). `src/core/analyze.ts` `referencesOf` calls it with the analysis families,
the word boundary and the 200-ID budget, and replaces the IDs inside an expanded range by the covered IDs (R4). No other site
changes. Timing and budget cases for long lines are in the candidate's tests. `ENGINE_VERSION` takes the next patch version only if
H173a lands (with the README and `docs/rubric.md` engine badges, `docs/architecture.md`, `docs/es.md` and `CHANGELOG.md`); otherwise
the candidate is reverted.

## Replay

```sh
npx tsx --test tests/precision-h173a.test.ts
SPECTORQUE_H173A_BASELINE=1 npx tsx --test tests/precision-h173a.test.ts   # on B173a
node --import tsx scripts/precision/h173a-judge.ts synthetic --baseline <B173a> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B173a> --candidate <candidate>
npm run corpus:report -- --baseline <B173a>
node --import tsx scripts/precision/h173a-judge.ts scan --baseline <B173a> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H173a: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays at B173a's, and a docs-only record is proposed.
- Gate 5 below its minimum, or no labeler authorization: inconclusive, handled as a failure.
- No rule, threshold, seed or label is changed after the candidate exists. A harness defect found after a gate has run is fixed in a
  dated amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H173a-1 (2026-12-08): labeler authorization, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule,
prediction, gate, threshold, seed or label.

The owner's authorization of H173's gate-4 labelers (2026-12-08, Amendment H173-1) carries over to H173a, as the owner decided on
2026-12-08 (asked in the orchestrating session of the post-pilot wave): two new blind Sonnet agent sessions, one packet each, no
other model call, on the same terms as H171b. H173 made no labeler call. Nothing beyond those two calls is authorized.

### Amendment H173a-2 (2026-12-08): H189's finding for a reference defined outside the scope, before the candidate

**Status: recorded after the freeze, before the candidate exists and before any gate, power check or root output.** It changes no
rule, gate, threshold, seed or label; it reads predictions R4 and 3c on B173a as it is.

The page was drafted on engine 0.1.28 and frozen on B173a (engine 0.1.29), which carries H189 (#189): an unresolved, unqualified
reference whose ID a definition outside the scope names (a host lists those definitions in `ArtifactSet.outside`; the replay's
feature selection does) is reported as an `I2.3.defined-outside-scope` **warning** naming that definition, instead of an
`I2.3.undefined-reference` error. So, wherever R4 and prediction 3c say `I2.3.undefined-reference` error, they read "the finding
B173a gives an unresolved, unqualified reference": an `I2.3.undefined-reference` error or an `I2.3.defined-outside-scope` warning.
An added unresolved entry may bring either; the allowed removal (an ID inside a range qualified by another `SPEC-<n>`) covers
either. The twins have no definition outside their scope and are unchanged. The judge's check takes both codes
(`unresolvedFinding` in `h173a-judge.ts`) and `tests/precision-h173a.test.ts` adds the case; nothing else in the harness changes.

### Amendment H173a-3 (2026-12-08): the run, and the stop

**Status: recorded after gates 1 and 2 ran on the candidate `f6d0d5f` (engine 0.1.30).** It changes no rule, prediction, gate,
threshold, seed or label.

- **Gate 1 fails.** The candidate meets all 36 twins, B173a meets exactly the 18 controls and limits, and the judge on the twins finds
  **0 violations**; `npm run package:integrations` and `claude plugin test integrations/claude` (25 pass) pass. But `npm run check`
  fails 4 tests. One is the README engine badge, which a landing candidate updates. The other three are **earlier tests that encode
  the limit H173a removes**, and prediction 1c ("every earlier twin and test is unchanged") lists no exception:
  - `tests/definitions.test.ts`, H9: `Implements REQ-001-REQ-003.` now also reports `REQ-002` undefined;
  - `fixtures/precision/h171-pairs.json` and `h171a-pairs.json`, `range-end-undefined-en` and `-es`: `FR-001-FR-003` (`RF-001-RF-003`)
    now also reports `FR-002` (`RF-002`). Their notes say "the inside is not expanded (ranges: #173)".
- **Gate 2 holds:** `npm run corpus:report -- --baseline 9c91591`: 0 of 36 observations and 0 of 220 metric groups changed;
  `replay.ts synthetic`: 0 rows changed, 0 regressions.
- **Not run.** The power check and the gate 3 root scans were started and stopped before any output was read (the owner chose to stop
  before they finished), so the roots stay unseen for H173b. Gates 4 and 5: no packet was built and no model call was made.
- The candidate is reverted in `1ec0d7a`; `ENGINE_VERSION` stays 0.1.29. The H173a twin expectations run only on request from then on.
- **Owner decision (2026-12-08, asked in the orchestrating session):** stop (option A, strict) rather than amend prediction 1c after the
  candidate; H173b re-registers with prediction 1c listing exactly those three expectations as changing by design.

