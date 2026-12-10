# Pre-registered hypothesis H171: the Spanish requirement IDs `RF-` and `RNF-` (#171)

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154). Ranges (`REQ-001–004`) moved to #173 and are not part of this
hypothesis.

**Status: frozen on 2026-12-01, on baseline B171 and before the candidate exists.** Measured on 2026-12-01: **stopped; fails gate 4 under the frozen judge** ([decision](precision-decisions.md#h171-spanish-requirement-ids-rf--and-rnf---fails-gate-4-under-the-frozen-judge-reverted-owner-decides)). Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps
the result of the frozen harness.

Owner decisions that bound this page (2026-12-01): #171 is narrowed to `RF-`/`RNF-`; H171 is a `develop`-only change for
0.4.0 (there is no 0.3.2 backport and no checkpoint date); the model calls authorized are the two gate-4 labelers fixed
below, and no others. #171 stays open until the owner decides.

## Baseline engine

**B171 = `develop` at the merge of PR #170 (H152a). SHA: `269aa7ab856682b61f4294ddce5c830ebd9dfde7`** (engine 0.1.24). The
candidate takes the next patch version, 0.1.25, and keeps it only if every gate holds.

## What motivated H171, and why it is not evidence

The counts quoted in #171 (I1.2 `missing` in 14 of 15 features of one private Spanish repository, a counterfactual task
trace of 0 of 15), the H2c numbers (975 lines admitted, about 496 only cross-references, E1.4 `supported`→`partial` in 60
features, I1.2/I2.2 `missing`→`partial` in 57), the adjudication of H2d and the exploratory measurement below
**motivated** the design. They are **not evidence for H171** and no gate counts them. The H2b–H2e sources
(`h2b-spanish-sources*.json`, `h2c-sources.json`, `h2d-sources.json`) are development sets only.

**Exploratory measurement (development data, not evidence).** A scratch implementation of this design, never committed,
was run on the 17 H2c development roots before this page was frozen. In 159 features, 73 carry an `RF-`/`RNF-` token.
Their 1,437 spec lines with a token outside fences hold 392 lines with a modal and **1,045 without** (442 of those in
defining position, 126 table rows). I1.2 moved `missing`→`partial` in 46 features and `missing`→`supported` in 9; 542
`I1.2.missing-identifier` warnings left; the traceability practices gained evidence in 34 features; 2,242 references were
read, 26 of them undefined; 24 `I1.2.duplicate-identifier` errors appeared (one repository keeps several PRDs, each
numbering `RF-001`, in one scope). The 86 features without a token were identical. The first version of the design
resolved IDs only from admitted spec lines; it added 78 undefined-reference errors, 48 of them for IDs named inside what
the engine reads as a fence (an indented line starting with a run of backticks), so the design below resolves from any
spec line. These numbers fix no prediction here.

## The gap

Engine 0.1.24 reads `FR-`, `NFR-`, `REQ-` and `R-` as requirement IDs. `RF-001` and `RNF-001` are none of them, so a
Spanish specification written in that convention has no identified requirement: I1.2 and I2.2 are `missing`, tasks that
cite `RF-001` are no references, and the per-requirement and traceability practices lose their evidence.

```md
- FR-001: The service MUST save records.        <- identified (0.1.24)
- RF-001: El servicio DEBE guardar registros.   <- I1.2 `missing-identifier` warning (0.1.24)
```

## The two traps the earlier attempts fell into, and how H171 avoids them

1. **Admission.** `analyze.ts:43` admits a line when it contains an `FR`/`NFR`/`REQ` ID or a modal. Adding `RF`/`RNF` there
   (H2c) admitted every task checkbox, traceability row and `Ver RF-99` sentence; anchoring admission to the defining
   position (H2d) stopped admitting edge-case bullets, scenarios, `SC-` rows and prefixed IDs, and failed adjudication.
   **H171 leaves admission as it is.** A line with a modal is admitted as before; a line with an `RF`/`RNF` ID and no
   modal is still not a requirement line. The ID grammar changes only for identification, definition, resolution and
   the clarification and P2.3 reads listed below.
2. **Identification without admission creates errors.** Once `RF-001` is an ID, a task citing it is a reference; if the
   specification defines `RF-001` on a modal-less line, that line is not admitted, nothing resolves the reference and an
   `I2.3.undefined-reference` error appears (an H52b-like failure, seen in a scratch test as 2 new errors). **H171
   resolves a reference to an `RF`/`RNF` ID from any line of the feature's spec documents that names it**, admitted or
   not, in any shape. No undefined-reference error can be raised for an ID the spec text names.

## Policy

**H171.** The analysis reads `RF-<n>` and `RNF-<n>` wherever it reads `FR-`, `NFR-`, `REQ-` and `R-`, except for
admission and except that two uses are widened or gated as stated in R3 and R4. Exactly:

- **R1, the grammar.** One list of ID families, `FR|NFR|REQ|R|RF|RNF`, shared by the analysis sites, in every case with
  the existing flags, boundaries and ASCII digits: `requirementId` (`analyze.ts:10`, used for the heading ID count, the
  references, the observable-cue strip and the namespaces), `requirementIdIn` (`:87`, whether a line is identified), the
  I1.2/I2.2 evidence hits (`:205`), the opposite-obligation ID strip (`:324`), the defining position `leadingId`
  (`line-start.ts:15`, which also feeds units, inherited IDs, requirement headings and definitions), `definition`
  (`clarify.ts:23`), and the range-start test (`references.ts:11`). `id.startsWith('R-')` (`:64`) and the H8 gate (`:109`)
  stay about `R-` only: `RF-001` does not start with `R-`.
- **R2, admission unchanged.** `analyze.ts:43` is not edited.
- **R3, resolution.** An `RF`/`RNF` ID that appears on any line of an active spec document of the feature resolves
  references to it, whatever the line (requirement or not, fenced, quoted, table row, scenario). The existing resolution
  of the other families is unchanged.
- **R4, the family gate.** An `RF`/`RNF` ID on a plan or tasks line is a reference only when the feature's spec
  documents contain some `RF`/`RNF` ID on any line (as H8 does for `R-n`). A radio-frequency code such as `RF-433` in a
  task of a specification that uses no `RF`/`RNF` ID is no reference.
- **R5, P2.3.** The P2.3 pattern reads `RNF-<n>` as it reads `NFR-<n>` (`catalog.ts:56`).
- **Not changed.** No other family. `src/core/changes.ts` keeps its own fixed grammar (`FR`, `NFR`, `REQ`, `SC`, `T`);
  ranges and the change report follow with #173, and no test forces a change there (the frozen regex in
  `tests/changes.test.ts` is compared only on strings without `RF`/`RNF`).

**Frozen harness and hardcoded copies.** `scripts/precision/heading-judge.ts`, `scenario-judge.ts`, `e21-policy.ts`,
`verification-packet.ts` and `definitions-packet.ts` keep their own copies of the earlier families. They are the frozen
references of earlier hypotheses; editing them would change what those gates meant, and no H171 gate runs them. The
H171 judge reads the documents itself. `tests/line-start.test.ts` compares the matcher with the 0.1.21 regex over a
corpus without `RF`/`RNF`; the candidate adds `RF-1` and `RNF-1` to that corpus and to the reference. `probe.ts` already
lists `RF|RNF` among its candidate-line tokens.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Stated, not silent:
- **A modal-less `RF-001: El servicio guardará…` line is not a requirement line** while its `FR-001: The service saves…`
  twin is. I1.2 stays `unknown` for a feature whose only RF lines have no modal, and those lines do not enter E1.4,
  E1.2, E2.1 or P2.1. The size of this limit is measured and reported (prediction 5). Admission by defining position for
  `RF`/`RNF` only is a separate hypothesis, not this one.
- **An `RF-nnn` token on a requirement line identifies it**, as any ID does: `The radio module MUST use the RF-433
  band.` is identified (the same holds for `see FR-2`).
- **Resolution is wider for `RF`/`RNF`**: an ID named only inside a fenced block resolves a reference, while for `FR-` it
  does not. This is the price of avoiding errors from the engine's fence reading; it is the one place where Spanish is
  more lenient.
- As for `FR-`: a spec-number prefix (`009-RF-01`) does not qualify an ID; a citation of another feature's ID
  (`RNF-50 de la 018`) is undefined in this feature; two documents of one scope defining `RF-001` are a duplicate.
- Ranges (`RF-001 a RF-004`) are not expanded; their two ends are read as separate IDs (#173).

## Derivation

Every use of the changed predicates, traced on B171:
- `requirementIdIn` feeds `identifiedOnLine` (the `I1.2.missing-identifier` finding, the I1.2/I2.2 `identified` count,
  `inheritedLines`); `leadingId` feeds `unit.defined` (continuations), `definitionsOf` (duplicates, uniqueness),
  `inheritedLines` and `requirementHeadings` (H52 units). Identification only grows, so no unit becomes unidentified,
  except that a heading with a second ID (now also an `RF`/`RNF` ID) stops being a unit.
- `requirementId` feeds `referencesOf` (traceability, I2.3/C1.3/C2.3 hits, undefined references), `resolvable`,
  `ownNamespaces`, the heading ID count and the E1.2 cue strip (an ID cannot create or hide a bounded quantity; E1.2 is
  predicted unchanged and judged).
- The opposite-obligation key removes the ID prefix, so two lines that differ only in their `RF` ID now compare equal.
- Nothing else reads the changed predicates: admission, E1.2, E1.3, E1.4, E2.1, P2.1, C1.1 and the other practices read
  the same lines as before.

## Predictions

Judged per feature by `scripts/precision/h171-judge.ts`, which reads the documents itself. A *token* is
`\b(?:RF|RNF)-\d+\b` in any case on any line of an active document.

1. **Historical and earlier controls.** The 716 historical predictions do not change (they contain no `RF`/`RNF` ID, so
   this says nothing about the change). The minimal pairs (`replay.ts synthetic`) change 0 rows. Every earlier twin
   suite and test is unchanged except the corpus of `tests/line-start.test.ts`, which gains `RF-1` and `RNF-1`.
2. **Isolation.** A feature none of whose active documents has a token is identical in both engines.
3. **Features with a token.** Only these differences, and nothing else:
   a. `I1.2.missing-identifier` findings are removed, none added; each is on a spec line with a token at or above it in
      the same document (its own text, an `RF` heading above it, or the start of its item).
   b. `I1.2.duplicate-identifier` errors are added for an `RF`/`RNF` ID that two or more lines of the feature's spec
      documents define in defining position outside fences; none is removed.
   c. `I2.3.undefined-reference` errors are added, none removed, only for an `RF`/`RNF` ID on a plan or tasks line, in a
      feature whose spec documents contain a token (R4), and **only when no line of the feature's spec documents
      names that ID** (R3).
   d. `I2.3.opposite-obligations` errors may be added or removed only where one of the two lines carries a token.
   e. `traceability` keeps every baseline entry; added entries are `RF`/`RNF` references on plan or tasks lines inside the
      family gate, `resolved` exactly when a spec line names the ID.
   f. I1.2 and I2.2 take the status the finding counts and the `RF`/`RNF` heading units imply (full identification and
      uniqueness: `supported`; some identified: `partial`; none: `missing`; no units: `unknown`), always equal to each
      other, with the engine's reason; new evidence items carry a token.
   g. P2.3 moves only `missing`→`partial`, with an `RNF-<n>` line in its new evidence.
   h. I2.3, C1.3 and C2.3 move only `missing`→`partial`, exactly when an added reference sits in a document of the
      practice's roles (plan or tasks for I2.3; tasks for C1.3 and C2.3) outside validation scope; new evidence items are
      those lines.
   i. Dimension scores, the summary counts and the total follow the practices; every other practice, finding, decision and
      field is identical.
4. **Spike-58 controls** (`scripts/spike-58/controls.ts`, expectations written before H171): on B171 the rows L58-41,
   L58-43 and L58-47 miss their expected status (`missing` for I1.2 `RF-1`/`RNF-1` lines and for the task citing `RF-1`);
   on the candidate they meet it, and L58-44 (`RF-1: El servicio guardará registros.`, `unknown`) is unchanged. L58-48 to
   L58-50 are not H171's and keep their B171 outcome.
5. **The modal-less limit is measured, not decided.** The scan reports, per run, the spec lines with a token outside
   fences, how many carry no modal, how many of those are in defining position and how many are table rows (the lines
   a defining-position admission would add). No gate depends on the numbers.
6. **Pilot** (development data, counts only): not run if the pilot repository is not in the environment; recorded. The
   two real participant sessions of the pilot conversation are context, not evidence, and are not used here.

## Twins

`fixtures/precision/h171-pairs.json`, 40 cases (20 EN/ES pairs; English uses `FR-`/`NFR-`, Spanish `RF-`/`RNF-`). Each pins
the status of the listed practices and the complete findings. `baseline` records whether B171 meets the case.

| Pair | Construct | What it pins |
|---|---|---|
| `identified`, `non-functional`, `lowercase` | target | an identified requirement line, `RNF-` and P2.3, IDs in any case |
| `reference-resolved`, `reference-undefined`, `rnf-undefined` | target | a defined reference gives traceability evidence; an unnamed ID is an undefined reference |
| **`modal-less-cited`** | target | **owner pair 2:** a modal-less `RF-001` definition cited by a task resolves, no error; the line stays unadmitted (I1.2 `unknown`, EN `supported`) |
| `modal-less-defined-only` | limit | the same without a task: I1.2 `unknown` (B171 equal) |
| `table-row-cited` | target | a modal-less `RF-01` table row resolves a reference |
| `heading-unit`, `heading-inherit`, `wrapped` | target | an `RF` heading is an identified unit, is inherited, and owns a wrapped continuation |
| `duplicate`, `opposite` | target | duplicate IDs and opposite obligations read as for `FR-` |
| `range-end-undefined` | target | a prefix that ends in an `RF` ID is a range start, not a namespace |
| `qualified-digit`, `fenced-definition` | limit | the recorded limits (`009-RF-01`; an ID named only in a fence still resolves) |
| `radio-reference`, `radio-spec-line` | control, limit | **owner control:** `RF-433` in a task of a spec without `RF` IDs is no reference; on a requirement line it identifies it |
| `local-label` | control | a plan-local `R-1` is still no reference (H8) |

B171 meets 21 of the 40 cases (every English case but `radio-spec-line-en`, and the Spanish `modal-less-defined-only` and
`radio-reference`) and fails 19. `tests/precision-h171.test.ts` also pins the clarification parity: `RF-008` with a plan
line `- RF-008 Evento disparador: …` abstains `already-specified`, as `FR-008` does (B171 asks a redundant question).

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 40 twins and the spike-58 rows of prediction 4; B171 meets exactly the 21 recorded;
   `replay.ts synthetic` changes 0 rows; every other suite and test is unchanged (`npm run check`); the judge on the
   twins finds 0 violations.
2. **History.** The 716 historical predictions are unchanged (`npm run corpus:report -- --baseline <B171>`: 0
   observations, 0 metric groups).
3. **Earlier roots.** On the 210 roots of the earlier gates (H152's 187 gate 3 roots and 13 fresh roots, and H152a's 10
   fresh roots; reconstructed as in Amendments H94-3 and H152a-1 and recorded in an amendment before this gate is run)
   and the 17 H2c development roots (reported separately), the frozen judge finds **0 violations**, per feature. A
   feature over the 500-document limit is listed, not dropped.
4. **Fresh set and adjudication.** The same judge finds 0 violations on the [H171 fresh set](#fresh-sources). Then
   the distinct token lines of the changed features, up to 50 per stratum (spec; plan and tasks) drawn with **seed
   71171**, are labeled blind by the two [labelers](#labelers). **Threshold:** an item passes only when both label it
   `positive`; a `negative`, an `unknown` or a disagreement fails it. At most 2 may fail, or at most 5% of the items
   (rounded down) when there are more than 40.
5. **Evidence.** Every added finding and every new evidence item cites a line the judge found, at its path and line
   (the judge's checks of predictions 3a to 3h).
6. **Power.** At least 40 items are drawn and at least 30 of them are labeled Spanish by both labelers; otherwise the
   result is low-power: H171 does not land (inconclusive), is reverted, and the owner decides. The share of Spanish lines
   and the counts per stratum are reported.

The report also states, for the fresh set, the number of added undefined-reference and duplicate-identifier errors by
the classes of the limits above (prefixed ID, citation of another feature, absent), and the prediction 5 counts.

## Fresh sources

**Never used before:** every repository and every owner in any `fixtures/precision/*-sources.json` (the 137 earlier roots,
H2b to H2e, H52*, H94, H152 and H152a included) and the maintainer are excluded; one repository per owner. Selected
**before the candidate and before any candidate output**, from repository metadata and code-search hits only (no file
content read), by `scripts/precision/h171-sources.ts` as frozen here:
- GitHub REST code search, in search order, up to **5** eligible repositories per query: public, non-fork, not
  archived, MIT or Apache-2.0; pinned to the default-branch head SHA;
- queries, in order: `"RF-001" "El sistema" path:specs`, `"RNF-001" "El sistema" path:specs`, `"RF-01" "El sistema"
  filename:spec.md`, `"RNF-01" "El sistema" filename:spec.md`;
- reserve queries, used only by the power check, in order: `"RF-001" "El sistema" filename:requirements.md`, `"RF-001"
  "El sistema" filename:tasks.md`, `"RNF-001" "El sistema" extension:md`.

A short query is recorded and not replaced. Code search may fold the accent or the case; that is recorded, not worked
around. The Portuguese form `RF` also exists; the set is not filtered by language and the labelers record each line's
language (gate 6). The result is committed as `fixtures/precision/h171-sources.json`.

**Power check, before the candidate.** The roots are fetched (shallow, pinned, into the git-ignored
`.spec-torque/precision/roots-h94/`; a root that cannot be fetched is listed, never substituted) and
`h171-judge.ts power --baseline <B171> --roots <fresh-roots.json>` counts, with the baseline's classification only, the
distinct token line texts outside fences in features with a spec, per stratum. It prints counts, no text. If the spec
stratum is below 60 or the plan and tasks stratum below 20, reserve query 1 is appended (`--reserve 1`), its roots
fetched and the check repeated, then reserve 2 and 3. The set is frozen when both counts are reached or the reserves run
out, before the candidate is built. Counts and appended queries are recorded in an amendment.

## Labelers

Two **new** Sonnet agent sessions, started for H171, one packet each, with no other model call. They did not write the
rule and are instructed to read neither the twins, the predictions, engine output, the key, this page, nor each other's
labels. Each reads every item in full, quotes each target line, and gives one label, the line's language (`es`, `pt`,
`en` or `other`) and a one-line reason grounded in the supplied text. The maintainer authorized these two calls and no
others.

**Packet.** `h171-packet.ts --detail <h171-scan.json> --roots <fresh-roots.json> --out <dir> --per-stratum 50 --seed 71171
--context 4`. `key.json` is never shown.

### Labeling guide

**Proposition:** "In this line, the token `RF-nnn` or `RNF-nnn` is used as a requirement identifier of this project's
specification: the line defines a requirement under it, or cites a requirement by it. It is not something else (a
radio-frequency or hardware code, a standard or part number, a placeholder or template field, an example of notation)."

- `positive`: the token names a requirement of the project (*requisito funcional/no funcional*, or the Portuguese
  equivalent), as a label of the requirement the line states or as a citation of one, in any wording.
- `negative`: the token is something else, or the line only shows how an ID is written.
- `unknown`: the line and its context do not settle it.

Every item is the line's own judgment; whether the line is a good requirement, or the ID is defined elsewhere, does not
matter.

## Candidate

Linear: the families are one alternation, matched with the existing anchors and no nested quantifier; `referencesOf`
computes its two family sets once per analysis, and resolution adds one pass over spec lines. Timing cases for long lines
with many tokens are in the candidate's tests. `ENGINE_VERSION` 0.1.24 → 0.1.25 only if H171 lands; otherwise the
candidate is reverted and the engine stays 0.1.24.

## Replay

```sh
npx tsx --test tests/precision-h171.test.ts
SPECTORQUE_H171_TESTS=1 npx tsx --test tests/precision-h171.test.ts
node --import tsx scripts/spike-58/controls.ts
node --import tsx scripts/precision/h171-judge.ts synthetic --baseline <B171> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B171> --candidate <candidate>
npm run corpus:report -- --baseline <B171>
node --import tsx scripts/precision/h171-judge.ts scan --baseline <B171> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
```

## Stop rules

- A gate that fails stops H171: it is recorded in [precision decisions](precision-decisions.md), the candidate is
  reverted, `ENGINE_VERSION` stays 0.1.24 and #171 stays open for the owner.
- Gate 6 below its minimum: inconclusive, handled as a failure.
- No rule, threshold, query, seed or label is changed after the candidate exists. A harness defect found after a gate has
  run is fixed in a dated amendment that reports both runs; the gate row keeps the frozen harness's result (as in
  [H152-3](precision-h152.md#amendment-h152-3-2026-12-01-judge-defect-found-after-the-gates)).
- #171 stays open whether H171 lands or stops; the owner decides what follows. Ranges are #173.

## Amendments

### Amendment H171-1 (2026-12-01): fresh set, power check and gate 3 roots, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule, prediction, gate,
threshold, query, seed or label.

**Fresh set** (`fixtures/precision/h171-sources.json`, commit `92f13a9`, selected with the script frozen in `abf911b`):
16 repositories. `"RF-001" "El sistema" path:specs` 5, `"RNF-001" "El sistema" path:specs` **1** (short: 101 code results,
one eligible repository after the exclusions), `"RF-01" "El sistema" filename:spec.md` 5, `"RNF-01" "El sistema"
filename:spec.md` 5. The short query is recorded, not replaced. All 16 roots were shallow-fetched at their pinned commits
into `.spec-torque/precision/roots-h94/` (git-ignored); none failed.

**Power check** (`h171-judge.ts power --baseline 269aa7a`, counts only): **817** distinct spec-side and **1,055** distinct
plan-and-tasks-side token line texts outside fences, in features with a spec (per root: 32, 21, 34, 40, 12, 54, 27, 37, 429,
422, 137, 4, 409, 37, 78, 99). Both exceed the frozen margins (60 and 20), so no reserve query is appended and the set is
frozen as selected. Gate 4's size is known only after the candidate; gate 6 still applies.

**Gate 3 roots.** The 200 roots of H152a's gate 3 (H152's 187 gate 3 roots and 13 fresh roots, reconstructed in Amendments
H152-2 and H152a-1) and H152a's 10 fresh roots: **210 roots**, every one present at its pinned commit in the same
git-ignored folder. The 17 H2c development roots are fetched into a separate git-ignored folder
(`.spec-torque/precision/roots-h171-dev/`; the H2b second-set repositories that no longer exist are not part of it) and are
reported separately. No other commit is substituted. The sets are reconstructions and are not guaranteed identical to the
original measurements.

### Amendment H171-2 (2026-12-02): judge defect found after the gates

**Status: recorded after gates 1 to 4 ran on the candidate (`48ba47c`).** It changes no rule, prediction, gate, threshold,
query, seed or label of the candidate or of the gates.

**Defect.** The frozen judge decided whether a new I1.2, I2.2, P2.3, I2.3, C1.3 or C2.3 evidence item carries an `RF`/`RNF`
token from the item's `text`, which the engine cuts at 300 characters. For a line whose token sits past character 300
the judge saw no token and reported `evidence … is not predicted`. Prediction 3 speaks of the line, not of its cut text.
The hardened judge (this commit) reads the whole line from the document at the item's path and line; nothing else in it
changes. `tests/precision-h171.test.ts` has a case that fails on the frozen judge and passes on the hardened one.

**Both runs** (same candidate, same roots, identical totals):

| Gate scan | Frozen judge | Hardened judge |
|---|---|---|
| Gate 4 fresh set (16 roots, 102 features) | **7 violations**, all of the defect | 0 violations |
| Gate 3, 210 earlier roots (11,084 features; 2 over the limit, listed) | **15 violations**, all of the defect | 0 violations |
| Gate 3, 17 H2c development roots (159 features) | 0 violations | 0 violations |

Under the stop rules the gate rows keep the frozen result, so gates 3 and 4 do not hold, H171 stops and the candidate is
reverted (`a7dd81d`). No labeler was started: the judge half of gate 4 failed first (as in H52b, where no label was drawn).

**Reviews after the run (not applied; for a retry).** The branch review found the following, none of which changed a
recorded result:
- Engine candidate: (a) P2.3's `(?:NFR|RNF)-\d+` has no word boundary while the judge's token has one, so `RNF-01a` can move
  P2.3 in a feature the judge calls token-free (use `\bRNF-\d+\b`); (b) `rangeStart` now also covers an ID of another family
  that follows an `RF` or `RNF` ID (`RNF-433-FR-002` was an external namespace, now an undefined `FR-002`); limit it to the
  family or predict it; (c) `ownNamespaces` is built from the wider `requirementId`, so `SRS-RF-01` makes `SRS` an own
  namespace and a citation `SRS-FR-02` can gain an undefined-reference error; keep that collection on the earlier families
  or predict it. None of (b) and (c) occurred in any scan. The README and `docs/rubric.md` engine badges need the version
  bump when a candidate lands.
- Judge: a missing-identifier removal needs only some token above the line, not the line, its item or its heading (3a is
  weaker than stated); with fewer heading units the judge accepts any I1.2/I2.2 status and reports lost evidence; a scan
  with no token feature, or with a spec-less feature, passes without judging it; an opposite-obligation finding retargeted
  by an `RF` line in a chain is flagged; `snapshot` skips files over 1 MB silently.
- Packet and sources: the packet draws fewer items without failing when a stratum is short, and its path and repository
  reveal stratum and root; `h171-sources.ts` ignores `incomplete_results`, stops on a short page and loses all progress
  when one `gh` call fails.
- Tests: all twins are one feature, so a global (not per-feature) family gate would pass; the packet and sources scripts
  have no tests.
