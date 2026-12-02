# Pre-registered hypothesis H171a: the Spanish requirement IDs `RF-` and `RNF-`, retry of H171 (#171)

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154). Retry of [H171](precision-h171.md), which stopped at gates 3 and
4 under its frozen judge ([record](precision-decisions.md#h171-spanish-requirement-ids-rf--and-rnf---fails-gate-4-under-the-frozen-judge-reverted-owner-decides));
the owner chose this retry on 2026-12-02. Ranges (`REQ-001–004`) are #173 and are not part of it.

**Status: frozen on 2026-12-02, on baseline B171a and before the candidate exists.** Measured on 2026-12-02: **holds; lands in engine 0.1.25** ([decision](precision-decisions.md#h171a-spanish-requirement-ids-rf--and-rnf---holds-lands-in-engine-0125)). Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps
the result of the frozen harness.

Owner decisions that bound this page (2026-12-02): run H171a as a pre-registered retry; `develop` only, for 0.4.0 (no 0.3.2
backport, nothing on `release/v0.3.2`); the model calls authorized are the two gate-4 labelers fixed below, and no others;
#171 stays open until the owner decides.

## Baseline engine

**B171a = `develop` at the merge of PR #179 (the H171 record). SHA: `0a7f4724624345d9bb450847694e54b6347625b2`** (engine
0.1.24; its engine sources are those of `269aa7a`, H171's baseline, because the H171 candidate was reverted). The candidate
takes the next patch version, 0.1.25, and keeps it only if every gate holds.

## What motivated H171a, and why it is not evidence

H171's measurements (with its hardened judge: 0 violations on 210 earlier roots, 17 development roots and 16 fresh roots;
701 and 312 `missing-identifier` warnings removed; 82 and 9 undefined references added) and the reviews of its branch
**motivated** this retry. They are **not evidence for H171a** and no gate counts them. H171's fresh set was scanned, so its
16 roots are earlier roots here (gate 3), never gate 4 roots. The counts quoted in #171, the H2c numbers and the pilot
conversation's two real participant sessions are context only and are not cited as evidence. The H2b–H2e sources are
development sets only.

**The modal-less limit is recorded and is not part of this hypothesis.** 73% to 92% of the spec lines that carry an `RF`/`RNF`
token have no recognized modal, so admission leaves them out and I1.2 is mostly `partial` rather than `supported` in
Spanish features that move. H171a does not change admission; a defining-position admission for `RF`/`RNF` would be a
separate hypothesis.

## What H171a changes relative to H171

Same rule (R1 to R5 below, byte for byte in intent) plus three engine points the H171 reviews found, and a harness settled
before any candidate output:
- **R6, P2.3 word boundary.** P2.3 reads `RNF-<n>` only as a whole ID (`\bRNF-\d+\b`); `NFR-\d+` keeps its unbounded pattern.
  H171's `(?:NFR|RNF)-\d+` could move P2.3 on `RNF-01a` in a feature the judge counts as token-free.
- **R7, same-family range start.** `references.ts` `rangeStart` keeps the earlier families; a Spanish ID ends a range
  (`RF-001-RF-003`) only before another Spanish ID. H171's single list made `RNF-433-FR-002` read `FR-002` as undefined,
  while B171a reads `RNF-433` as an external namespace.
- **R8, own namespaces by family class.** A namespace that a spec line joins to an `RF`/`RNF` ID (`SRS-RF-01`) is an own
  namespace of `RF`/`RNF` citations only; the earlier families keep their own set.
- **The judge** is H171's hardened judge (the 300-character evidence cut fixed, with its regression test) plus: a
  removed `missing-identifier` finding must be on a line that an `RF`/`RNF` ID identifies (the line, its item or paragraph start,
  or its nearest heading), not merely below some token; family gate, names and duplicates are per feature; with fewer heading
  units the statuses must be coherent with the counts; a chain of opposite-obligation lines that an `RF` line retargets is
  accepted; every feature with an active document is judged (not only features with a spec); files over 1 MB that
  `snapshot` does not read are listed; a scan with no token feature fails. It is the same judge for every gate.
- **The packet builder** fails on a stratum shorter than asked unless `--allow-short`, and rejects negative numbers.
  **The sources script** retries an incomplete or failed call, reads past short pages, skips and records a repository that
  fails, and writes after each query.

## The gap

Engine 0.1.24 reads `FR-`, `NFR-`, `REQ-` and `R-` as requirement IDs, so a Spanish specification written with `RF-001` and
`RNF-001` has no identified requirement: I1.2 and I2.2 are `missing`, tasks that cite `RF-001` are no references and the
traceability practices lose their evidence.

```md
- FR-001: The service MUST save records.        <- identified (0.1.24)
- RF-001: El servicio DEBE guardar registros.   <- I1.2 `missing-identifier` warning (0.1.24)
```

## The two traps, and how H171a avoids them

1. **Admission.** Adding `RF`/`RNF` to `analyze.ts:43` (H2c) admitted every task checkbox, traceability row and `Ver RF-99`
   sentence; anchoring admission to the defining position (H2d) stopped admitting edge-case bullets, scenarios, `SC-` rows
   and prefixed IDs. **Admission is left as it is**: a line with a modal is admitted as before, a line with an `RF`/`RNF` ID
   and no modal is still not a requirement line.
2. **Identification without admission creates errors.** A task citing a modal-less `RF-001:` definition would be an undefined
   reference (an H52b-like failure). **A reference to an `RF`/`RNF` ID resolves from any line of the feature's spec documents
   that names it**, admitted or not; no undefined-reference error can be raised for an ID the spec text names.

## Policy

**H171a.** The analysis reads `RF-<n>` and `RNF-<n>` wherever it reads `FR-`, `NFR-`, `REQ-` and `R-`, except admission and
except R3, R4 and R6 to R8 as stated. Exactly:

- **R1, the grammar.** One list of ID families, `FR|NFR|REQ|R|RF|RNF`, shared by the analysis sites, with the existing flags,
  boundaries and ASCII digits: `requirementId` (`analyze.ts:10`: heading ID count, references, the observable-cue strip,
  namespaces), `requirementIdIn` (`:87`, whether a line is identified), the I1.2/I2.2 evidence hits (`:205`), the
  opposite-obligation ID strip (`:324`), the defining position `leadingId` (`line-start.ts:15`, which also feeds units,
  inherited IDs, requirement headings and definitions), `definition` (`clarify.ts:23`) and the range-start test
  (`references.ts:11`, as R7 says). `id.startsWith('R-')` (`:64`) and the H8 gate (`:109`) stay about `R-`: `RF-001` does not
  start with `R-`.
- **R2, admission unchanged.** `analyze.ts:43` is not edited.
- **R3, resolution.** An `RF`/`RNF` ID that appears on any line of an active spec document of the feature resolves references
  to it, whatever the line (requirement or not, fenced, quoted, table row, scenario). The other families resolve as before.
- **R4, the family gate.** An `RF`/`RNF` ID on a plan or tasks line is a reference only when the feature's spec documents
  contain some `RF`/`RNF` ID on any line (as H8 does for `R-n`), per feature. `RF-433` (radio) in a task of a specification
  that uses no `RF`/`RNF` ID is no reference.
- **R5, P2.3.** P2.3 reads `RNF-<n>` as it reads `NFR-<n>` (`catalog.ts:56`), as R6 states.
- **R6, R7, R8** as above.
- **Not changed.** No other family. `src/core/changes.ts` keeps its own fixed grammar (`FR`, `NFR`, `REQ`, `SC`, `T`) and calls
  `qualifierOf` without the new argument, so its reading is unchanged; ranges and the change report follow with #173. The
  frozen harness copies of earlier families (`heading-judge.ts`, `scenario-judge.ts`, `e21-policy.ts`,
  `verification-packet.ts`, `definitions-packet.ts`) are not edited: they are the frozen references of earlier hypotheses
  and no H171a gate runs them. `tests/line-start.test.ts` gains `RF-1` and `RNF-1` in its corpus and its reference.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Stated, not silent:
- **A modal-less `RF-001: El servicio guardará…` line is not a requirement line** while its `FR-001` twin is (above).
- **An `RF-nnn` token on a requirement line identifies it**, as any ID does: `The radio module MUST use the RF-433 band.` is
  identified.
- **Resolution is wider for `RF`/`RNF`**: an ID named only inside a fenced block resolves a reference, while for `FR-` it
  does not (the engine reads some inline backtick runs as fences).
- As for `FR-`: a spec-number prefix (`009-RF-01`) does not qualify an ID; a citation of another feature's ID is undefined in
  this feature; two documents of one scope defining `RF-001` are a duplicate; an ID with a suffix (`RF-01a`) is no ID.
- Ranges (`RF-001 a RF-004`) are not expanded; their two ends are read as separate IDs (#173).

## Derivation

Every use of the changed predicates, as in [H171](precision-h171.md#derivation), plus: `namespaceOf` and `qualifierOf` gain an
optional `following` ID argument, read only by `analyze.ts`; `changes.ts` and `definitions-packet.ts` call them without it
and keep their results. The own-namespace set is keyed by family class, so no earlier-family citation gains or loses a
namespace. The P2.3 pattern changes only for `RNF-<n>` as a whole ID.

## Predictions

Judged per feature by `scripts/precision/h171a-judge.ts`, which reads the documents itself. A *token* is `\b(?:RF|RNF)-\d+\b` in
any case on any line of an active document.

1. **Historical and earlier controls.** The 716 historical predictions do not change (they contain no `RF`/`RNF` ID, so this
   says nothing about the change). The minimal pairs (`replay.ts synthetic`) change 0 rows. Every earlier twin suite and test is
   unchanged except the corpus of `tests/line-start.test.ts`; the H171 twins (40) are met by the candidate.
2. **Isolation.** A feature none of whose active documents has a token is identical in both engines.
3. **Features with a token.** Only these differences, and nothing else:
   a. `I1.2.missing-identifier` findings are removed, none added; each is on a spec line that an `RF`/`RNF` ID identifies: its own
      text has a token, or the item or paragraph it continues starts with one in defining position, or the nearest heading
      above it does.
   b. `I1.2.duplicate-identifier` errors are added for an `RF`/`RNF` ID that two or more lines of the feature's spec documents
      define in defining position outside fences; none is removed.
   c. `I2.3.undefined-reference` errors are added, none removed, only for an `RF`/`RNF` ID on a plan or tasks line, in a feature
      whose spec documents contain a token (R4), and **only when no line of that feature's spec documents names that ID** (R3).
   d. `I2.3.opposite-obligations` errors may be added or removed only where a token is on one of the two lines or between them
      in their document.
   e. `traceability` keeps every baseline entry; added entries are `RF`/`RNF` references on plan or tasks lines inside the family
      gate, `resolved` exactly when a spec line of the feature names the ID.
   f. I1.2 and I2.2 take the status the finding counts and the `RF`/`RNF` heading units imply (full identification and
      uniqueness: `supported`; some identified: `partial`; none: `missing`; no units: `unknown`), equal to each other, with the
      engine's reason; new evidence items carry a token on their line (read in full, not from the cut evidence text).
   g. P2.3 moves only `missing`→`partial`, with an `RNF-<n>` line in its new evidence.
   h. I2.3, C1.3 and C2.3 move only `missing`→`partial`, exactly when an added reference sits in a document of the practice's
      roles (plan or tasks for I2.3; tasks for C1.3 and C2.3) outside validation scope; new evidence items are those lines.
   i. Dimension scores, the summary counts and the total follow the practices; every other practice, finding, decision and
      field is identical. No finding, reference or namespace of a non-`RF`/`RNF` ID changes (R7 and R8).
4. **Spike-58 controls** (`scripts/spike-58/controls.ts`): on B171a the rows L58-41, L58-43 and L58-47 miss their expected status;
   on the candidate they meet it, L58-44 is unchanged, and L58-48 to L58-50 keep their B171a outcome.
5. **The modal-less limit is measured, not decided.** The scan reports the spec lines with a token outside fences, how many
   carry no modal, how many of those are in defining position and how many are table rows. No gate depends on the numbers.
6. **Pilot** (development data, counts only): not run if the pilot repository is not in the environment; recorded.

## Twins

`fixtures/precision/h171a-pairs.json`, 50 cases (25 EN/ES pairs; English uses `FR-`/`NFR-`, Spanish `RF-`/`RNF-`): H171's 40
(identified, non-functional, references resolved and undefined, **the modal-less definition cited by a task**, table row,
headings, wrapped item, duplicate, opposite obligations, lowercase, range end, the recorded limits, **the `RF-433` radio
controls** and the plan-local `R-1` label) plus 10 for the new points:

| Pair | Construct | What it pins |
|---|---|---|
| `rnf-suffix` | limit | `RNF-01a` is no ID and moves no practice (P2.3 boundary); `NFR-01a` keeps its unbounded P2.3 reading |
| `range-cross-family` | control | `RNF-433-FR-002`: the prefix stays an external namespace, as on B171a |
| `own-namespace` | target | `SRS-RF-01` makes `SRS` an own namespace of an `SRS-RF-02` citation (undefined), as `SRS-FR-` does |
| `namespace-cross-family` | control | `SRS-RF-01` does not make `SRS` an own namespace of an `SRS-FR-02` citation |
| `two-features-gate` | target | the family gate is per feature: `RF-433` in a feature without `RF` IDs is no reference, though another feature uses them |

B171a meets 29 of the 50 cases and fails 21. `tests/precision-h171a.test.ts` also pins the clarification parity (`RF-008` with a plan
line `- RF-008 Evento disparador: …` abstains `already-specified`, as `FR-008` does), the judge's readers and checks, and the
packet builder's refusals.

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 50 twins and the spike-58 rows of prediction 4; B171a meets exactly the 29 recorded;
   `replay.ts synthetic` changes 0 rows; every other suite and test is unchanged (`npm run check`); the judge on the twins
   finds 0 violations.
2. **History.** The 716 historical predictions are unchanged (`npm run corpus:report -- --baseline <B171a>`: 0 observations,
   0 metric groups).
3. **Earlier roots.** On the 226 roots of the earlier gates (H171's 210 and H171's 16 fresh roots; reconstructed as in
   Amendments H94-3 and H171-1 and recorded in an amendment before this gate is run) and the 17 H2c development roots
   (reported separately), the frozen judge finds **0 violations**, per feature. A feature over the 500-document limit is
   listed, not dropped; files over 1 MB are listed.
4. **Fresh set and adjudication.** The same judge finds 0 violations on the [H171a fresh set](#fresh-sources). Then the
   distinct token lines of the changed features, up to 50 per stratum (spec; plan and tasks) drawn with **seed 71173**, are
   labeled blind by the two [labelers](#labelers). **Threshold:** an item passes only when both label it `positive`; a
   `negative`, an `unknown` or a disagreement fails it. At most 2 may fail, or at most 5% of the items (rounded down) when
   there are more than 40.
5. **Evidence.** Every added finding and every new evidence item cites a line the judge found, at its path and line (the
   judge's checks of predictions 3a to 3h).
6. **Power.** At least 40 items are drawn and at least 30 of them are labeled Spanish by both labelers; otherwise the result
   is low-power: H171a does not land (inconclusive), is reverted, and the owner decides. A stratum shorter than 50 is taken
   whole (`--allow-short`) and reported.

The report also states, for the fresh set, the number of added undefined-reference and duplicate-identifier errors by class
(prefixed ID, citation of another feature, absent), and the prediction 5 counts.

## Fresh sources

**Never used before:** every repository and every owner in any `fixtures/precision/*-sources.json` (the 137 earlier roots, H2b
to H2e, H52*, H94, H152, H152a and H171 included) and the maintainer are excluded; one repository per owner. Selected
**before the candidate and before any candidate output**, from repository metadata and code-search hits only (no file
content read), by `scripts/precision/h171a-sources.ts` as frozen here:
- GitHub REST code search, in search order, up to **5** eligible repositories per query: public, non-fork, not archived, MIT
  or Apache-2.0; pinned to the default-branch head SHA; a page flagged `incomplete_results` is fetched again, at most three
  times, and recorded; a repository that fails a call is skipped and recorded;
- queries, in order: `"RF-002" "El sistema" path:specs`, `"RNF-002" "El sistema" path:specs`, `"RF-03" "El sistema"
  filename:spec.md`, `"RNF-02" "El sistema" filename:spec.md`;
- reserve queries, used only by the power check, in order: `"RF-004" "El sistema" path:specs`, `"RF-002" "El sistema"
  filename:requirements.md`, `"RNF-003" "El sistema" extension:md`.

A short query is recorded and not replaced. The Portuguese form `RF` also exists; the set is not filtered by language and the
labelers record each line's language (gate 6). The result is committed as `fixtures/precision/h171a-sources.json`.

**Power check, before the candidate.** The roots are fetched (shallow, pinned, into the git-ignored
`.spec-torque/precision/roots-h94/`; a root that cannot be fetched is listed, never substituted) and `h171a-judge.ts power
--baseline <B171a> --roots <fresh-roots.json>` counts, with the baseline's classification only, the distinct token line
texts outside fences in features with a spec, per stratum (counts only). If the spec stratum is below 60 or the plan and
tasks stratum below 20, reserve query 1 is appended (`--reserve 1`), its roots fetched and the check repeated, then reserve 2
and 3. The set is frozen when both counts are reached or the reserves run out, before the candidate is built. Counts and
appended queries are recorded in an amendment.

## Labelers

Two **new** Sonnet agent sessions, started for H171a, one packet each, with no other model call. They did not write the rule and
are instructed to read neither the twins, the predictions, engine output, the key, this page, nor each other's labels. Each
reads every item in full, quotes each target line, and gives one label, the line's language (`es`, `pt`, `en` or `other`) and a
one-line reason grounded in the supplied text. The maintainer authorized these two calls and no others. Neither is a session
of H171 (which started none).

**Packet.** `h171a-packet.ts --detail <h171a-scan.json> --roots <fresh-roots.json> --out <dir> --per-stratum 50 --seed 71173
--context 4 [--allow-short]`. `key.json` is never shown.

### Labeling guide

**Proposition:** "In this line, the token `RF-nnn` or `RNF-nnn` is used as a requirement identifier of this project's
specification: the line defines a requirement under it, or cites a requirement by it. It is not something else (a
radio-frequency or hardware code, a standard or part number, a placeholder or template field, an example of notation)."

- `positive`: the token names a requirement of the project (*requisito funcional/no funcional*, or the Portuguese equivalent),
  as a label of the requirement the line states or as a citation of one, in any wording.
- `negative`: the token is something else, or the line only shows how an ID is written.
- `unknown`: the line and its context do not settle it.

Every item is the line's own judgment; whether the line is a good requirement, or the ID is defined elsewhere, does not matter.

## Candidate

Linear: the families are one alternation matched with the existing anchors and no nested quantifier; `referencesOf` computes its
two family sets once per analysis, resolution adds one pass over spec lines, and the two reference helpers take one more
argument. Timing cases for long lines with many tokens are in the candidate's tests. `ENGINE_VERSION` 0.1.24 → 0.1.25 only if
H171a lands (with the README and `docs/rubric.md` engine badges, `docs/architecture.md` and `docs/es.md`); otherwise the
candidate is reverted and the engine stays 0.1.24.

## Replay

```sh
npx tsx --test tests/precision-h171a.test.ts
SPECTORQUE_H171A_TESTS=1 npx tsx --test tests/precision-h171a.test.ts
node --import tsx scripts/spike-58/controls.ts
node --import tsx scripts/precision/h171a-judge.ts synthetic --baseline <B171a> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B171a> --candidate <candidate>
npm run corpus:report -- --baseline <B171a>
node --import tsx scripts/precision/h171a-judge.ts scan --baseline <B171a> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
```

## Stop rules

- A gate that fails stops H171a: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays 0.1.24 and #171 stays open for the owner.
- Gate 6 below its minimum: inconclusive, handled as a failure.
- No rule, threshold, query, seed or label is changed after the candidate exists. A harness defect found after a gate has run is
  fixed in a dated amendment that reports both runs; the gate row keeps the frozen harness's result (as in
  [H152-3](precision-h152.md#amendment-h152-3-2026-12-01-judge-defect-found-after-the-gates) and
  [H171-2](precision-h171.md#amendment-h171-2-2026-12-02-judge-defect-found-after-the-gates)).
- #171 stays open whether H171a lands or stops; the owner decides what follows. Ranges are #173.

## Amendments

### Amendment H171a-1 (2026-12-02): fresh set, power check and gate 3 roots, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule, prediction, gate, threshold,
query, seed or label.

**Fresh set** (`fixtures/precision/h171a-sources.json`, commit `96a5e84`, selected with the script frozen in `9367a06`): 10
repositories. `"RF-002" "El sistema" path:specs` **0** (short: 234 code results, none eligible after the exclusions: 250
ineligible by licence, fork or archive across the run, 34 earlier sources or owners), `"RNF-002" "El sistema" path:specs`
**0** (short: 93 code results), `"RF-03" "El sistema" filename:spec.md` 5, `"RNF-02" "El sistema" filename:spec.md` 5. No page was
flagged `incomplete_results` and no repository failed a call. Short queries are recorded, not replaced. All 10 roots were
shallow-fetched at their pinned commits into `.spec-torque/precision/roots-h94/` (git-ignored); none failed.

**Power check** (`h171a-judge.ts power --baseline 0a7f472`, counts only): **605** distinct spec-side and **226** distinct
plan-and-tasks-side token line texts outside fences, in features with a spec (per root: 28, 2, 61, 319, 65, 7, 32, 243, 45,
29). Both exceed the frozen margins (60 and 20), so no reserve query is appended and the set is frozen as selected. Gate 4's
size is known only after the candidate; gate 6 still applies.

**Gate 3 roots.** H171's 210 gate 3 roots (H152's 187 and 13, H152a's 10) and H171's 16 fresh roots: **226 roots**, every one present
at its pinned commit in the same git-ignored folder. The 17 H2c development roots are in
`.spec-torque/precision/roots-h171-dev/` and are reported separately. No other commit is substituted. The sets are
reconstructions and are not guaranteed identical to the original measurements.
