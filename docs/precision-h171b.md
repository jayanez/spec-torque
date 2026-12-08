# Pre-registered hypothesis H171b: admission of `RF-`/`RNF-` definitions in defining position (#171)

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154) (owner decision 2026-12-03: H171b before #172, because rubric
`epic-heuristic-2` depends on notation not deciding credit). Follows [H171a](precision-h171a.md), which landed the
identification of `RF-`/`RNF-` IDs in engine 0.1.25 and left admission unchanged.

**Status: frozen on 2026-12-03, on baseline B171b and before the candidate exists.** Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps
the result of the frozen harness.

Owner decisions that bound this page (2026-12-03): H171b is a `develop`-only engine change (engine merges are serial: it
takes slot 3, after #187 and #176); closing #171 with a recorded limit is an accepted outcome. The only model calls this
page plans are the two gate-4 labelers fixed below; their authorization was requested from the owner on 2026-12-03 and is
recorded in an amendment before they start. Without it, gate 4 cannot hold and H171b stops as inconclusive.

## Baseline engine

**B171b = `develop` at the merge of PR #185. SHA: `ef275c8059881a1e7c70d1738f5ff9f4a52f11e6`** (engine 0.1.25, H171a
landed). The candidate takes the next patch version, 0.1.26, and keeps it only if every gate holds.

**Rebase before the slot.** #187 and #176 are ordered before H171b. When they merge, the candidate is rebased on the new
`develop` head (B171b′), and gates 1, 2, 3 and the judge half of gate 4 are re-run against B171b′ with the same judge, roots
and seed; both runs are recorded in an amendment. The labels of gate 4 are not redrawn: if the rebased candidate admits a
different set of lines in the fresh set than the labeled run, H171b stops (inconclusive) and the owner decides.

## What motivated H171b, and why it is not evidence

H171 and H171a measured the modal-less limit: of the spec lines that carry an `RF`/`RNF` token outside fences, 91% (7,034
of 7,712) on the 226 earlier roots, 89% on H171a's fresh set and 73% on the 17 H2c development roots have no recognized
modal, and 4,680, 197 and 442 of them are in defining position. A Spanish `- RF-001: El sistema guarda registros.` is not a
requirement line while its twin `- FR-001: The system saves records.` is (admitted by its `FR-` mention), so I1.2 is mostly
`partial` or `unknown` in Spanish features and the per-line practices never read those requirements. These counts, the H2c
numbers and the H2d adjudication **motivated** the design; they are **not evidence for H171b** and no gate counts them. The
H2b–H2e sources are development sets only; H171's and H171a's fresh sets were scanned, so they are earlier roots here.

## The history this hypothesis must not repeat

- **H2c** added `RF`/`RNF` to the *mention* rule of `analyze.ts:43`: every line containing an ID was admitted. It admitted 975
  lines on its fresh set, about 496 of them only cross-references (task checkboxes, traceability tables, `Ver RF-99`), and
  E1.4 moved `supported`→`partial` in 60 features because those references have no modal.
- **H2d** anchored admission of *every* family to the defining position and so **stopped** admitting lines that the mention
  rule admitted (edge-case bullets that cite an `FR`, scenarios, `SC-` rows, prefixed IDs). The independent adjudication of
  those exclusions failed.
- **H2e** extended H2d to constraint IDs and stopped.

H171b differs from both by construction:
1. **It removes no admission.** The mention rule for `FR`/`NFR`/`REQ` and the modal rule are untouched; the new rule only adds
   lines. Nothing H2d stopped admitting can be lost.
2. **It anchors only the Spanish families.** A line is added only when an `RF`/`RNF` ID is in defining position *and* a word
   follows it. A cross-reference is not in defining position (`Ver RF-99`, `(RF-183, RF-184)`, `| 016-CHK-13 | 016-RF-11 |`);
   a task checkbox is in a tasks document; a list of IDs or a `RF-001 → T003` trace has no word after the ID.

## The gap

```md
- FR-001: The system saves records.   <- requirement line (0.1.25): identified, E1.4 reads no modal
- RF-001: El sistema guarda registros. <- not a requirement line (0.1.25): I1.2 `unknown` if it is the only one
```

## Policy

**H171b.** A line is a requirement line (admitted at `analyze.ts:43`) when the existing rule admits it, **or** when all of
the following hold (rule **A1**):
- it is a line of a document with role `spec`, in full scope (`lineScope` `all`: not a checklist or validation file), not
  fenced, not a heading, quote or fence line (as the existing rule), and not a scenario step;
- its defining-position ID (`definingId`, `line-start.ts`: after an optional list marker, task checkbox and bold or code
  markup) is an `RF-<n>` or `RNF-<n>` ID;
- after that ID, with every requirement ID removed, the rest of the line contains a word of at least three letters
  (`\p{L}{3,}`).

Exactly:
- **A1 is additive.** No line the existing rule admits stops being admitted. `FR`/`NFR`/`REQ` admission by mention and
  admission by modal are unchanged; scenario steps keep needing a modal (H52c-a).
- **Only the Spanish families.** `FR-`, `NFR-`, `REQ-` and `R-` gain no defining-position rule (H2d is not reopened).
- **Spec documents only.** A plan or tasks line that starts with `RF-001:` is not admitted by A1 (it restates or implements a
  requirement; under the mention rule an `FR-` tasks line is admitted, a recorded difference).
- **Table rows are not a defining position** (H3a; `definingId` does not read past `|`). `| RF-01 | El sistema permite … |` is not
  admitted, while its `FR-` twin is admitted by mention: a recorded limit.
- **Nothing else changes.** Identification, definitions, references, resolution, the family gate, namespaces, ranges,
  clarification and P2.3 read as in 0.1.25 (H171a). They see more requirement lines only through the existing uses of
  `requirement`.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Stated, not silent:
- **Mentions stay English-only.** A prose line that cites `FR-001` is admitted; one that cites `RF-001` is not (this is the H2c
  trap, avoided on purpose). A table row with `FR-01` is admitted; with `RF-01` it is not.
- **A label alone is not admitted.** `- **RF-001**` with the text on the next line is not a requirement line, nor is its
  modal-less continuation; `- **FR-001**` is admitted by mention.
- **A radio code in defining position is admitted.** `- RF-433: antena externa de 2 dBi.` reads as a requirement line, as the
  engine cannot tell it from a requirement label; prose such as `usa la banda RF-433` is not admitted.
- **A Spanish tasks line in defining position is not admitted**, while an `FR-` one is admitted by mention.
- As in H171a: a spec-number prefix (`009-RF-01`), a suffix (`RF-01a`) and a dotted sub-ID (`RF-2.1`) are no defining ID.

## Derivation

Admission feeds `requirements` and the line's `requirement` flag. Their uses on 0.1.25, traced:
- **E1.2, E1.4, E2.1** are ratios over spec requirement lines. An A1 line has no modal, so it never hits E1.4: E1.4 moves
  `supported`→`partial` when a feature with modal requirement lines gains an A1 line, and `unknown`→`missing` when the A1 lines
  are its first requirement lines. **This is the E1.4 drift of H2c, by construction**; it is correct exactly when the admitted
  lines are requirements, which is what gate 4 adjudicates. E1.2 and E2.1 can move only as adding lines to a ratio allows.
- **I1.2 and I2.2.** An A1 line is identified by its own ID, so no `missing-identifier` finding is added or removed; units and
  identified units both grow. A1 lines are definitions (`definitionsOf` reads admitted spec lines that are not continuations),
  so `duplicate-identifier` errors can appear where an ID is defined twice (two lines, or a heading and a line).
- **Findings on requirement lines**: E1.2 `unbounded-wording`, E1.3 `pronoun-subject` and E2.1 `compound-obligation` can be added on
  A1 lines. `I2.3.opposite-obligations` reads `MUST`/`SHALL`/`DEBE…` on requirement lines; an A1 line has no modal, so it is
  unchanged.
- **Resolution and namespaces.** Every requirement ID on an admitted spec line resolves a reference (0.1.25 resolves `RF`/`RNF`
  from any spec line already). So an undefined reference to another family's ID named on an A1 line (`R-3`) is resolved, and a
  traceability entry can turn `resolved`. Own namespaces are collected from admitted spec lines: a namespace an A1 line joins
  to an ID (`SRS-RF-09`) becomes an own namespace, so a citation `SRS-RF-02` that names no spec ID becomes an undefined
  reference, as for `FR-` (this closes the namespace limit H171a recorded).
- **P2.1 and C1.1** read spec requirement lines (their evidence) and *non*-requirement lines that name an actor (their context):
  an A1 line can move them `missing`→`partial` (first requirement lines) or `partial`→`missing` (it was the only line that named an
  actor). **C1.2** needs some spec requirement line: `missing`→`partial` only when the feature had none.
- Nothing else reads admission: references and the family gate read plan and tasks lines; the pattern practices read lines
  whatever their admission; decisions and the artifacts are unchanged.

**The owner's risk.** Modal-less `RF-001:` lines cited by tasks gain no `I2.3.undefined-reference` error: the ID was already
resolvable on 0.1.25 (H171a, rule R3), and admitting the line only adds resolvable IDs. The only added undefined references are
the namespaced citations above, predicted and counted.

## Predictions

Judged per feature by `scripts/precision/h171b-judge.ts`, which reads the documents itself and finds the A1 lines by its own
copy of the rule (`admittedLines`: defining position, a word of three letters after the IDs, no modal with the engine's
calendar-`May` exceptions, no `FR`/`NFR`/`REQ` ID, spec role, full scope, outside fences, not a heading, quote or scenario).

1. **Historical and earlier controls.**
   a. The 716 historical predictions do not change (they contain no `RF`/`RNF` ID).
   b. The minimal pairs (`replay.ts synthetic`) change **exactly 3 rows**, each toward its expected label: `id-position-es` line 3
      (`- RF-3: El servicio registrará cada acceso.`), line 8 (`**RF-5:** Los tokens caducan tras una hora.`) and
      `spanish-requirement-id-es` line 4 (`- RNF-3: Los datos se cifrarán en reposo.`) become admitted requirement lines with
      E1.4 and E1.2 `negative`; 0 regressions; Spanish admission errors fall by 3. `id-position-es` line 5 (`| RF-4 | … |`, expected
      admitted) stays unadmitted (the table limit).
   c. Earlier twin suites: in `fixtures/precision/h171-pairs.json` and `h171a-pairs.json`, the cases `modal-less-cited-es` and
      `modal-less-defined-only-es` change I1.2 `unknown`→`supported` (their only spec line is an A1 line); `wrapped-es` keeps its
      expectation. Their tests (`tests/precision-h171.test.ts`, `tests/precision-h171a.test.ts`) take these two versioned
      expectations from engine 0.1.26 on, and their judge-against-baseline tests compare with the H171a engine (B171b) instead
      of this checkout (the H171 and H171a judges forbid E1.4 changes by design). Every other earlier twin and test is unchanged
      (`npm run check`); no other earlier fixture has an A1 line.
   d. Spike-58 controls: row L58-44 (`RF-1: El servicio guardará registros.`, expected `unknown`, "unadmitted without recognized
      modal") reads `supported`: the limit it recorded is the one H171b removes. Every other row keeps its 0.1.25 outcome. The
      spike's `context-rules.test.ts` assertion that this line reads `unknown` is updated to `supported`.
2. **Isolation.** A feature with no A1 line is identical in both engines.
3. **Features with an A1 line.** Only these differences, and nothing else:
   a. `I1.2.missing-identifier` and `I2.3.opposite-obligations` findings are identical.
   b. `E1.2.unbounded-wording`, `E1.3.pronoun-subject` and `E2.1.compound-obligation` findings are added only on A1 lines; none is
      removed.
   c. `I1.2.duplicate-identifier`: the set of IDs with a duplicate only grows; a finding is added (or its evidence moves) only for
      an ID that an A1 line defines.
   d. `I2.3.undefined-reference`: removed only for an ID that an A1 line names; added only for a citation whose namespace an A1
      line joins to an ID.
   e. `traceability`: the same entries in the same order; `resolved` turns `false`→`true` only for an ID an A1 line names, never
      back.
   f. I1.2 and I2.2 are `supported` when the candidate has no `missing-identifier` and no `duplicate-identifier` finding, `partial`
      otherwise; new evidence items are A1 lines.
   g. **E1.4**: `supported`→`partial`, `unknown`→`missing`, otherwise unchanged; evidence unchanged.
   h. E1.2 and E2.1 move only as adding lines to a ratio allows (`unknown`→any, `supported`→`partial`, `missing`→`partial`,
      `partial` stays); new evidence items are A1 lines.
   i. P2.1 and C1.1 stay within `missing`/`partial` (`unknown` stays); their evidence is spec lines. C1.2 moves only
      `missing`→`partial`, only in a feature that had no spec requirement line (E1.4 was `unknown`), with its evidence unchanged.
   j. Every other practice, finding, decision and field is identical; dimension scores, the summary counts and the total follow
      the practices; reasons follow the statuses.
4. **The E1.4 drift is measured and reported**, per set: the features that move `supported`→`partial` and `unknown`→`missing`,
   next to H2c's 60. It is a predicted consequence (3g), not a separate gate: it is correct exactly when the A1 lines are
   requirements (gate 4).
5. **Pilot** (development data, counts only): not run if the pilot repository is not in the environment; recorded.

## Twins

`fixtures/precision/h171b-pairs.json`, 38 cases (19 EN/ES pairs; English uses `FR-`/`NFR-`, Spanish `RF-`/`RNF-`). Each pins the
status of the listed practices and the complete findings. `baseline` records whether B171b meets the case.

| Pair | Construct | What it pins |
|---|---|---|
| `modal-less-defined`, `bold-numbered`, `lowercase` | target | a modal-less definition (list, bold, numbered, any case) is an identified requirement line; E1.4 `missing` |
| **`modal-less-cited`** | target | **the owner's risk:** the definition cited by a task resolves, no undefined-reference error |
| **`mixed-modal`** | target | **the E1.4 drift:** a modal and a modal-less definition give E1.4 `partial`, as for `FR-` |
| `unbounded`, `pronoun` | target | an admitted line is read for unbounded wording and a pronoun subject |
| `duplicate`, `heading-and-line` | target | two definitions of one ID (two lines; a heading and a line) are a duplicate |
| `namespace`, `r-family-resolved` | target | a namespace an admitted line joins is own; an `R-` ID named on it resolves |
| **`radio-prose`** | control | **the owner's control:** `usa la banda RF-433` in prose is no requirement line |
| `prose-reference`, `id-list` | control | `Ver RF-001`, `RF-001, RF-002`, `RF-004 → T003` are not admitted (English admits them by mention) |
| `tasks-line`, `quote` | control | a tasks line and a quoted line are not admitted |
| `radio-label`, `table-row`, `label-only` | limit | `- RF-433: antena …` is admitted; a table row and a bare label are not |

B171b meets 25 of the 38 cases (every English case except `radio-label-en`, every Spanish control and limit except
`radio-label-es`) and fails 13. `tests/precision-h171b.test.ts` also pins the judge's readers (`spanishDefinition`,
`admittedLines`), its checks, and the packet builder's refusals.

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 38 twins; B171b meets exactly the 25 recorded; the judge on the twins finds 0
   violations; `replay.ts synthetic` changes exactly the 3 rows of prediction 1b and nothing else; the spike-58 rows are as
   prediction 1d says; every other suite and test is unchanged except as prediction 1c lists (`npm run check`,
   `npm run package:integrations`).
2. **History.** The 716 historical predictions are unchanged (`npm run corpus:report -- --baseline <B171b>`: 0 observations,
   0 metric groups).
3. **Earlier roots.** On the 236 roots of the earlier gates (H171a's 226 and H171a's 10 fresh roots; reconstructed from the
   committed sources files as in Amendments H94-3, H171-1 and H171a-1, and recorded in an amendment before this gate is run) and
   the 17 H2c development roots (reported separately), the frozen judge finds **0 violations**, per feature. Features over the
   500-document limit and Markdown files over 1 MB are listed, not dropped.
4. **Fresh set and adjudication.** The same judge finds 0 violations on the [H171b fresh set](#fresh-sources). Then the
   distinct texts of the A1 lines of the changed features of the fresh set, up to **100** drawn with **seed 71174**, are
   labeled blind by the two [labelers](#labelers). **Threshold:** an item passes only when both label it `positive`; a
   `negative`, an `unknown` or a disagreement fails it. At most 5% of the items (rounded down) may fail, and at most 2 when
   there are 40 or fewer.
5. **Evidence.** Every added finding and every new evidence item cites a line the judge found, at its path and line
   (predictions 3b to 3i).
6. **Power.** At least 40 items are drawn and at least 30 of them are labeled Spanish by both labelers; otherwise the result is
   low-power: H171b does not land (inconclusive), is reverted, and the owner decides. A draw shorter than 100 is taken whole
   (`--allow-short`) and reported.

The report also states, per set: the A1 lines admitted, the E1.4 drift (prediction 4), the I1.2 transitions, and the added
and removed duplicate-identifier and undefined-reference findings.

## Fresh sources

**Unseen:** every repository and every owner in any `fixtures/precision/*-sources.json` (the H2b to H2e sets, the H52*, H94,
H152, H152a, H171 and H171a sets included) and the maintainer are excluded; one repository per owner. None of H2c's, H2d's or
H171a's sets can enter. Selected **before the candidate and before any candidate output**, from repository metadata and
code-search hits only (no file content read), by `scripts/precision/h171b-sources.ts` as frozen here (H171a's script with
these queries):
- GitHub REST code search, in search order, up to **5** eligible repositories per query: public, non-fork, not archived, MIT or
  Apache-2.0; pinned to the default-branch head SHA; incomplete pages fetched again at most three times and recorded; a
  repository that fails a call is skipped and recorded;
- queries, in order: `"RF-001" "El sistema permite" filename:spec.md`, `"RF-05" "El sistema" filename:spec.md`,
  `"RNF-001" "El sistema" filename:spec.md`, `"RF-006" "El usuario" extension:md`;
- reserve queries, used only by the power check, in order: `"RF-01" "permite" filename:requirements.md`, `"RNF-04" "El sistema"
  extension:md`, `"RF-010" "El sistema" path:docs`.

A short query is recorded and not replaced. The Portuguese `RF` also exists; the set is not filtered by language and the
labelers record each line's language (gate 6). The result is committed as `fixtures/precision/h171b-sources.json`.

**Power check, before the candidate.** The roots are fetched (shallow, pinned, git-ignored; a root that cannot be fetched is
listed, never substituted) and `h171b-judge.ts power --baseline <B171b> --roots <fresh-roots.json>` counts, with the
baseline's classification only, the distinct A1 line texts (counts only). If they are fewer than **100**, reserve query 1 is
appended (`--reserve 1`), its roots fetched and the check repeated, then reserves 2 and 3. The set is frozen when the count is
reached or the reserves run out, before the candidate is built. Counts and appended queries are recorded in an amendment.

## Labelers

Two **new** Sonnet agent sessions, started for H171b, one packet each, with no other model call. They did not write the rule and
are instructed to read neither the twins, the predictions, engine output, the key, this page, nor each other's labels. Each
reads every item in full, quotes each target line, and gives one label, the line's language (`es`, `pt`, `en` or `other`) and a
one-line reason grounded in the supplied text. Neither is a session of H171 or H171a.

**Packet.** `h171b-packet.ts --detail <h171b-scan.json> --roots <fresh-roots.json> --out <dir> --items 100 --seed 71174
--context 4 [--allow-short]`. `key.json` is never shown.

### Labeling guide

**Proposition:** "This line states a requirement of this project's specification under its `RF-nnn` or `RNF-nnn` identifier:
it says what the system or product does, must do, or must be. It is not something else that happens to start with such a
token (a cross-reference or traceability entry, a list of IDs, a status or change-log entry, a template placeholder or an
example of notation, a radio-frequency or hardware code)."

- `positive`: the line states a requirement (functional or non-functional, *requisito funcional/no funcional*, or the
  Portuguese equivalent) labeled by the token, in any wording or tense, with or without a modal verb.
- `negative`: the line is something else (as listed), or it states nothing a system must do or be.
- `unknown`: the line and its context do not settle it.

Every item is the line's own judgment; whether the requirement is well written, testable or complete does not matter.

## Candidate

`analyze.ts` `linesOf`: the non-scenario admission adds `artifact.role === 'spec' && spanishDefinition(text)`, a helper in
`line-start.ts` beside `definingId` (sticky matching after the defining prefix, then one linear scan of the rest). No other
site changes. Timing cases for long lines are in the candidate's tests. `ENGINE_VERSION` 0.1.25 → 0.1.26 only if H171b lands
(with the README and `docs/rubric.md` engine badges, `docs/architecture.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the
candidate is reverted and the engine stays 0.1.25.

## Replay

```sh
npx tsx --test tests/precision-h171b.test.ts
SPECTORQUE_H171B_TESTS=1 npx tsx --test tests/precision-h171b.test.ts
node --import tsx scripts/spike-58/controls.ts
node --import tsx scripts/precision/h171b-judge.ts synthetic --baseline <B171b> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B171b> --candidate <candidate>
npm run corpus:report -- --baseline <B171b>
node --import tsx scripts/precision/h171b-judge.ts scan --baseline <B171b> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
```

## Stop rules

- A gate that fails stops H171b: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays 0.1.25, and a docs-only record is proposed (as the H94 stop). The owner has accepted closing #171
  with the modal-less limit documented.
- Gate 6 below its minimum: inconclusive, handled as a failure.
- No rule, threshold, query, seed or label is changed after the candidate exists. A harness defect found after a gate has run is
  fixed in a dated amendment that reports both runs; the gate row keeps the frozen harness's result (as in H152-3 and H171-2).

## Amendments

### Amendment H171b-1 (2026-12-03): labeler authorization, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule, prediction, gate, threshold,
query, seed or label.

The owner authorized, on 2026-12-03 (asked in the orchestrating session of the post-pilot wave), the two gate-4 labelers of
[Labelers](#labelers): two new blind Sonnet agent sessions, one packet each, no other model call, on the same terms as H171a.
Nothing beyond those two calls is authorized.

### Amendment H171b-2 (2026-12-03): fresh set, power check and gate 3 roots, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule, prediction, gate, threshold,
query, seed or label.

**Fresh set** (`fixtures/precision/h171b-sources.json`, selected with the script frozen in `5c564b6`): 14 repositories.
`"RF-001" "El sistema permite" filename:spec.md` **0** (short: 11 code results, none eligible after the exclusions), `"RF-05"
"El sistema" filename:spec.md` 5, `"RNF-001" "El sistema" filename:spec.md` **4** (short: 159 code results), `"RF-006" "El usuario"
extension:md` 5. Page 1 of the last query was flagged `incomplete_results` three times and used as returned (recorded in the
file). No repository failed a call; 481 earlier repositories and 495 owners were excluded. Short queries are recorded, not
replaced. All 14 roots were shallow-fetched at their pinned commits into `.spec-torque/precision/roots-h94/` (git-ignored); none
failed.

**Power check** (`h171b-judge.ts power --baseline ef275c8`, counts only): **436** distinct A1 line texts (per root: 21, 383, 1,
0, 15, 0, 7, 0, 5, 0, 0, 0, 0, 4). That exceeds the frozen margin of 100, so no reserve query is appended and the set is frozen
as selected. One root holds 383 of the 436 lines, so the seeded draw of gate 4 will come mostly from it; this is recorded, not
corrected (the draw rule is frozen). Gate 4's size is known only after the candidate; gate 6 still applies.

**Gate 3 roots.** The repositories and commits of the sources files of H171a's gate 3 (`h3a`, `h5a`, `h6`, `h6a`, `h6a-2`, `h8`,
`h85`, `h9`, `h9-2`, `h104`, `h104a`, `h106`, `h92`, `h92a`, `h52c`, `h52ca`, `h94`, `h152`, `h152a`, `h171`) and H171a's fresh
set (`h171a`): 237 distinct repository commits, **236 fetched** into the same git-ignored folder. Not fetched:
`github.com/umyunsang/UMMAYA` at `72ed9b5` (the repository no longer exists, as recorded in Amendment H94-3). The 17 H2c development
roots (`h2c`) are in `.spec-torque/precision/roots-h171-dev/`, all 17 fetched, and are reported separately. No other commit is
substituted; the sets are reconstructions and are not guaranteed identical to the original measurements.

### Amendment H171b-3 (2026-12-03): the run

**Status: recorded after the gates ran on the candidate `9bcf989`.** It changes no rule, prediction, gate, threshold, query, seed or
label. Results and the decision are in [precision decisions](precision-decisions.md#h171b-admission-of-rf-rnf--definitions-in-defining-position--holds-lands-in-engine-0128).

- Every gate holds; the judge found 0 violations in every set.
- Two edits to the frozen test file, neither a change of expectation: the baseline flag compares `ENGINE_VERSION` through a `string` cast
  (TypeScript rejects comparing the literal `'0.1.26'` with `'0.1.25'`), and the judge check that expects `E1.4 supported->partial` now
  sets its baseline E1.4 to `supported` itself, since on the candidate the documents already read `partial`.
- Labeling deviation: both labelers' reasons are templated (2 and 5 distinct texts); labeler B filled its quotes by script. Recorded in the
  decision, not corrected.
- Gate 3 lists 3 features over the 500-document limit (`raphaelmansuy/edgequake` `specs/001-benchmark`, `phenobarbital/ai-parrot`
  `sdd/tasks/completed`, `gonzalezpazmonica/savia` `.claude/commands`) and 6 Markdown files over 1 MB, not judged.

### Amendment H171b-4 (2026-12-07): rebase on B171b′ before the slot

**Status: recorded after the rebase and the re-run, as [Baseline engine](#baseline-engine) states.** It changes no rule, prediction,
gate, threshold, query, seed or label.

**B171b′ = `develop` at the merge of PR #212 (#176). SHA: `7c5c7fe6d2ac05461789eb296bdd02df03a522d1`** (engine 0.1.27; #187 landed 0.1.26
and #176 0.1.27 after B171b). The candidate is rebased on it and takes engine 0.1.28. The only engine conflict was `ENGINE_VERSION`; the
admission rule is unchanged. `tests/precision-h171b.test.ts` pins B171b′ for the judge-against-baseline test and the baseline flag reads
engine 0.1.27.

**Re-run** (same judge, roots, seed; baseline `7c5c7fe`, candidate `717b88a`): twins 38/38, B171b′ meets the same 25 (13 unmet); judge on
the twins 0 violations; `replay.ts synthetic` changes the same 3 rows (Spanish admission errors 31 → 28, 0 regressions); `corpus:report`
0 of 36 observations and 0 of 220 metric groups changed; gate 3 roots 0 violations (236 roots, 17,770 features, 170 with an A1 line, 169
changed; 3 features over the limit and 6 files over 1 MB listed); development roots 0 violations (422 features, 39 with an A1 line, 38
changed); fresh set 0 violations (193 features, 36 with an A1 line, 36 changed, 436 admitted lines).

**Gate 4 labels.** The fresh set's admitted lines are the same 436 as in the labeled run (ef275c8 against `9bcf989`), and `h171b-packet.ts`
with seed 71174 builds a packet and key byte-identical to the labeled ones, so the stop rule of [Baseline engine](#baseline-engine) does not
apply and the labels stand. No model call was made.

