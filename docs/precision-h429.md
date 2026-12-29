# Pre-registered hypothesis H429: a success criterion with a normative modal is a requirement that tasks must cite (#429)

Tracking: [#429](https://github.com/jayanez/spec-torque/issues/429), follow-up to [H366](precision-h366.md) and [H366a](precision-h366a.md), which left open whether a success criterion is a requirement.
Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).

**Status: frozen** on 2026-12-22, on the baselines below, before the candidate exists. Nothing above [Amendments](#amendments) changes after the candidate is built; later facts go in dated
amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only. **No paid labelling is authorized for #429**, so no fresh set and no blind labels are run (see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engines

| Name | Commit | Engine | What it bounds |
|---|---|---|---|
| **B429** | `d4eafb359e2146395c8072bcfe75972735144e61` (`develop`, with #425 and #427) | 0.1.39 | the baseline of every gate, and the lower bound: nothing `supported` today is lost |
| **B366** | `081fa79edf42ea0e91452638f834c178b9d8afd9` (`develop` before H366) | 0.1.37 | the upper bound: no scope has more credit than before H366 |

Both have rubric `epic-heuristic-2`. The candidate takes the next patch version, 0.1.40, and keeps it only if every gate holds.

## The gap

Since H366, C1.3 (*Traceable transition to implementation*) cannot read `supported` while a requirement line carries an ID outside FR, NFR, REQ, R, RF and RNF. A Spec Kit success criterion is such a line
when it has a modal or names an FR, NFR or REQ, or when it is a heading:

```markdown
- FR-001: The system MUST show the summary.
- SC-001: 95% of responses MUST arrive in under 2 seconds.
- SC-002: Users complete sign-up in under 2 minutes.
```

On B429 this feature stays `partial` whatever its tasks cite, and the reason advises renaming `SC-001` to a recognized family. The owner decided on 2026-12-22 (decision D of #429) that a success
criterion with a normative modal is a requirement that tasks must cite, and that one without a modal is neither a requirement nor a blocker. In the example, a task citing `FR-001` alone leaves C1.3
`partial`, because `SC-001` is not cited; with a second task citing `SC-001` it is `supported`. `SC-002` does not count.

## Policy

**H429.** Exactly:

- **R1, unit.** A *success criterion* is a leading line (H366a R1) of an active specification document whose lines count for requirements, with an ID of the exact shape `SC-<digits>`, upper case, in the
  defining position and with the separator of H366 R1 (optional closing bold or code, then `:`, or a dash and a space or tab). It is a *unit* of C1.3 when the text of its unit (H366a R2: the line and its
  indented continuations) has a normative modal, from the same closed list that admits a requirement. A heading has no continuation, so it is a unit only with the modal on its own line.
  An ID written on several such lines is a unit when any of them has a modal.
- **R2, no modal.** An `SC-<digits>` line without a modal in its unit is not a unit and does not block, also when it is a heading or names an FR, NFR or REQ. Both block on B429.
- **R3, citation.** A unit is *cited* when a line of an active tasks document of the feature names its ID, read as an FR ID is read: at word boundaries, in any case, with ranges expanded by the
  grammar of H173a (`SC-001..SC-003`), and digits compared exactly (`SC-1` is not `SC-001`). The budget of H173a, 200 IDs a line, applies to the `SC-` ranges of the line on their own: its requirement
  ranges take nothing from it. Any line counts, a heading or a fenced line too, as for an FR. A citation in the plan, in an archived document or in another feature's tasks does not count.
- **R4, status.** With a signal (C1.3 `partial` or `supported` on B429), C1.3 is `supported` exactly when (a) at least one requirement of a recognized family is defined and every one is reached
  (H217a R5, unchanged), (b) no unrecognized ID remains, and (c) every unit is cited. Otherwise it is `partial`. Without a signal the status and the reason are unchanged: a success
  criterion or its citation never creates a signal: where no plan or tasks line names a requirement ID, C1.3 stays `missing` even if every criterion is cited, and where the specification defines only
  criteria, C1.3 is at most `partial`.
- **R5, reason.** `supported` keeps `reason.check-satisfied`. For `partial` the first that applies: `reason.unrecognized-requirements`, when an unrecognized ID remains (`SC-<digits>` is no longer listed);
  the new public code `reason.uncited-success-criteria`, when a unit is not cited, with `count` and `ids` (up to five, sorted by code point); `reason.signals-found`. The English text of the new code is
  `Success criteria with a normative modal that no task cites: {{count}} (up to five shown: {{ids}}). Cite them in the tasks that meet or verify them.`
- **R6, independence.** No other practice changes, C2.3, I1.2 and I2.3 included, nor do requirement admission, findings, traceability entries, decisions, evidence, `summary.reachable` or the documents
  the builder writes.

By construction `supported(B429) ⊆ supported(candidate) ⊆ supported(B366)`: a feature that is `supported` on B429 has no unit, and R4 (a) is the whole condition of B366.

Still unrecognized, and still blocking: `SC-1.2`, `SC-AUTH-001`, `APP-SC-001`.

Recorded limits:

- A heading whose modal is only in the text below it (`### SC-001: Speed`) is not a unit and no longer blocks. This is an owner decision, and the one place where a criterion with a modal gives no signal.
- A modal anywhere in the unit makes the criterion a requirement, also in a side note, in lower case (`may`), or in a negation. The Spanish `puede` and `pueden` are in the list and the English `can` is not.
  This errs towards `partial`.
- A citation qualified by another specification (`SPEC-9/SC-001`) or behind a namespace (`APP-SC-001`) counts, and so does `SC-1.2` for `SC-1`, as the ID token is read for an FR. An FR has the same reading.
- A task that cites only a criterion leaves C2.3 `partial`, and a draft of the builder with a modal in a criterion leaves C1.3 `partial` with the new reason. Both are owner decisions.
- The lines H366a does not read (a modal after a blank line, in a nested item, in a table or on an unindented continuation) are not read here. A criterion decided only there no longer blocks through an FR mention.
- A criterion inside an HTML comment or an indented code block is read as a line of text, so it is a unit, as it blocks on B429.
- Naming an ID is all a citation shows: not that the task meets or verifies the criterion.

## Predictions

Judged per scope by `scripts/precision/h429-judge.ts` (harness `scripts/precision/h217.ts`), once against each baseline:

0. **J0, the reader.** Against B429, the judge's reading names exactly the IDs, or their absence, that B429 gives in its reason, in every scope where C1.3 has a signal.
1. **P1, nothing else moves.** The candidate is engine 0.1.40. Schema and rubric versions, artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every practice other than C1.3 are identical; for
   C1.3, evidence, title and suggestion are identical.
2. **P2, the target.** The status of C1.3, and its reason code, params and English text, are exactly what R4 and R5 give from the judge's own reading.
3. **P3, the bounds.** Against B429, C1.3 only goes `partial` → `supported`, and C1 and the total only rise. Against B366, C1.3 only goes `supported` → `partial`, and C1 and the total only fall.
   Neither score moves in a scope where C1.3 does not.
4. **P4, scores follow.** The judge's copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and the total; the summary counts follow the statuses; `summary.maximum`,
   `assessedDimensions`, `reachable` and `notApplicable` are unchanged.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.
6. **P6, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations and 0 metric groups changed), and `precision:replay synthetic` changes no row.

**What the judge shares with the engine.** Units, modals and unrecognized IDs come from the reader of the H366a judge, which copies no engine pattern (three of its helpers are exported for this; its
behavior is unchanged). Citations and their ranges are scanned by hand. R4 (a) comes from the baseline engine's definitions and traceability, through the H217a judge. Which documents count, their
roles, features and archived state, comes from the baseline engine (`classifyArtifact`, `selectFeature`, `lineScope`), and the three older reason texts from this checkout's `render`. The judge cannot show an error in these.

## Twins

`tests/precision-h429.test.ts`: 42 constructs, each in English (FR) and Spanish (RF). Each pins the status and reason of C1.3 and the status of C2.3, on the candidate and on B429.

- Thirty-two targets: the example above before and after the second task; one task citing both; a lower-case citation; ranges (`..`, `–` with a gap, `to` or `a`, a bare second number, and one beside a long
  requirement range); a citation in a heading and in a fence; six uncited criteria (five shown); three uncited criteria out of order; `SC-1` cited for `SC-001`; bold; code with a dash and a lower-case modal; a
  wrapped criterion, cited, not cited, and with CRLF; a heading with a modal, cited and not; a heading without one; a heading with the modal below; a criterion without a modal that names a requirement; an ID
  written twice; a citation only in the plan, only in another feature's tasks and only in archived tasks; a `PERF-1` beside an uncited criterion; an uncited requirement beside an uncited criterion, and
  beside a cited one; a specification with criteria only.
- Ten controls: no modal; the month of May; a fenced criterion; no separator; a criterion in the plan; one in an archived specification; `SC-1.2`; `SC-AUTH-001`; `APP-SC-001`; tasks that cite only a
  criterion (`missing`).

On B429, 63 of the 84 cases differ from the candidate's reading: every target except the Spanish case that names a requirement (an RF mention does not admit a line, H171b). The B429 pin runs with
`SPECTORQUE_H429_BASELINE=1`. The same file pins the judge's reader and shows that the judge rejects a reading that breaks a prediction or a bound.

No H366, H366a or H217a twin and no golden set pins a success criterion as an unrecognized ID, so none of them changes.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | on B429 the 63 cases above fail and the other 21 pass; on the candidate all 84 pass; the H366, H366a and H217a twins pass; `npm run check`, `npm run package:integrations` and, after `npm run package:claude`, `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline d4eafb3`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline d4eafb3`: 0 rows changed |
| 3. Scopes | `h429-judge.ts` against B429 **and** against B366: **0 violations** of J0 and P1–P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots), with 30 of 30 roots read |

Power is a measurement, not a gate: the scopes where C1.3 moves against each baseline, where only its reason moves, and the totals changed.

## Known before the freeze

Measured on B429 and B366 over the 1,130 features of the 30 earlier roots with a disposable script (line patterns, not the judge), so these numbers are exploratory and not evidence for the rule:

| Features | Count |
|---|---|
| define an `SC-` ID | 601 |
| of those, tasks cite every one / at least one | 102 / 236 |
| have a criterion with a modal / and a C1.3 signal | 29 / 19 |
| B429 names an `SC-` ID in the reason of C1.3 | 48 |
| C1.3 `supported` on B366 / on B429 | 112 / 63 |

The judge also ran before the freeze, with 0.1.39 in the candidate's place, to test the judge itself: J0 held in every scope, and it predicts C1.3 `supported` in 10 scopes that B429 reads `partial` and a changed
reason in 48, those 10 included. About 30 of the 48 are blocked by a criterion without a modal that names an FR, NFR or REQ. About 10 features are expected to return to `supported`: about half through R2, half with every unit cited. The rule was
decided by the owner as a product reading, not chosen to fit these counts, but the roots are not blind for it.

## Why no fresh set and no blind labels

The check reads positions, an ID's shape, a closed list of modal words and citations, not meaning, and its prediction is exact. Whether a success criterion with a modal *is* a requirement is the owner's product
decision; the gates show that the engine does what was decided, not that the decision is right or that the tasks meet the criteria.

## Candidate

`src/core/line-start.ts` reads the criterion's ID and stops reporting it as unrecognized; `idFamilies` does not change, because admission, references and I2.3 read it. `src/core/analyze.ts` keeps the units and their
citations apart from the requirement references, adds condition (c) to C1.3 and chooses the reason; both locales get the new text. Each line is read a bounded number of times, and `tests/analyze-growth.test.ts` gets
shapes for units and for citations. A golden set is pinned in `fixtures/golden/429.json`; no earlier golden output changes. `ENGINE_VERSION` 0.1.39 → 0.1.40 only if H429 lands (with the
README engine badge, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md`, `docs/design/98b-message-codes.md` and `CHANGELOG.md`); the rubric stays `epic-heuristic-2`.

## Replay

```sh
SPECTORQUE_H429_BASELINE=1 npx tsx --test tests/precision-h429.test.ts          # on a B429 engine: the pins
SPECTORQUE_H429_TESTS=1 npx tsx --test tests/precision-h429.test.ts             # on a B429 engine: the targets fail
npx tsx --test tests/precision-h429.test.ts tests/precision-h366*.test.ts tests/precision-h217a.test.ts
npm run corpus:report -- --baseline d4eafb3
npm run precision:replay -- synthetic --baseline d4eafb3 --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h429-judge.ts --baseline d4eafb3 --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npx tsx scripts/precision/h429-judge.ts --baseline 081fa79 --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
npm run package:claude && claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H429: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION` stays 0.1.39 and a docs-only change carries the stop record.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated amendment that reports both runs. It is a
  defect only if it contradicts the text of R1–R6 or of a prediction above, and the independent reviewer must agree that it is one.

## Review before the freeze

A model other than the author (Fable 5.2) criticized the rule, the twins and the judge before this freeze. It found no blocker. Its findings are resolved above: the judge read the tasks of another feature against
R3; the range budget was not decided; thirteen constructs were added; J0 was restored; the permission to edit earlier twins was removed; and what counts as a harness defect is stated.

## Amendments

### Amendment H429-1 (2026-12-22): final run

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen in `6d8f618` against B429 = `d4eafb3` (engine 0.1.39) and B366 = `081fa79` (engine 0.1.37); candidate `b7cd1f9` (engine 0.1.40). Run on the owner's machine (macOS, Node 22.20.0, Claude Code 2.1.311).

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: on B429 63 of the 84 cases fail and the pin of what B429 reads passes; on the candidate all 84 pass, with the H366, H366a and H217a twins. `npm run check`: 1,316 tests, 1,261 pass, 0 fail, 55 skipped, and the build passes. `npm run package:integrations` passes. `claude plugin test integrations/claude`, after `npm run package:claude`: 31 of 31 |
| 2. History | holds: 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,228 scopes against each baseline (98 calibration and golden, 1,130 features of the 30 earlier roots, all 30 read, 0 over the limit), **0 violations** of J0 and P1–P5, 0 invalid evidence. J0 checked the reader in the 388 scopes where C1.3 has a signal |

**Power** (a measurement, not a gate).

| Against | C1.3 moved | Totals | Only the reason changed |
|---|---|---|---|
| B429 (0.1.39) | 10 scopes `partial` → `supported`, all public features: 5 whose every unit is cited, 5 with no unit | 10 raised, 0 lowered | 25 |
| B366 (0.1.37) | 42 scopes `supported` → `partial`: 39 features of one root (`alonf/specrew`) and 3 golden sets | 0 raised, 39 lowered | 16 |

Twenty scopes with a signal have a unit (19 public features and the new golden set). The new reason is given in 4 of them, 3 public. Distinct totals 130 and maximum 22.2 are as on B429.

The 3 public features with the new reason are too few to say how often a missing citation of a criterion is a real gap, and nobody judged the 10 features that rose. The built CLI on the example of #429 gives `partial` naming `SC-001`
with one task and `supported` with the second; `SC-002` never appears.

**Not done when this was recorded.** The independent review of the exact head commit that AGENTS.md asks for before a merge.

### Amendment H429-2 (2026-12-22): independent review

**Status: recorded after the review of `dc77a1c`.** It changes no rule, prediction, gate, engine source or judge.

A model other than the author (Fable 5.2) reviewed `dc77a1cf2d117176216330d3c5949fcd25053192` and approved it with changes, with no blocker. It reran the twins on both engines, `npm run check`, gate 2 and gate 3 against both
baselines, and got the figures of H429-1. On 12,300 generated document sets (36,900 scopes) the frozen judge found 0 violations against either baseline, and the inclusion of the Policy section held in every one.
The generator is not kept in the repository.

| Finding | Resolution |
|---|---|
| 1. The history shows the freeze commit two minutes before the candidate commit, so it cannot show that no candidate existed | What can be checked: `6d8f618` changes no engine source, and it precedes the candidate commit and every gate run. The implementation was already planned, as the Candidate section says; the engine files were edited after the freeze. Only the first part can be verified from the repository |
| 2. `scripts/precision/rubric.ts`, shared by older judges, changed in the candidate and was not listed | `asBefore` also lifts the new reason code, as it does for that of H366, so that the twins and judges of earlier hypotheses still compare with this engine. The H429 judge does not use it |
| 3. No twin pins that an ID on an indented continuation is not read (R1), nor the word boundaries of a citation (R3) | Pinned in `tests/precision-h429b.test.ts`; each engine mutant the review reported now fails there. The engine was already right |
| 4. The reason repeats a very long ID in full, as 0.1.39 does for unrecognized IDs | Not changed here: it is not new, it holds only `SC-` and digits, and a cap belongs to both codes at once |
| 5. A criterion under a configured open-decision heading is a unit, and the limits did not say so | A recorded limit from now on, pinned in the same file. H366 reads such a line the same way |
| 6. `npm run check` failed once on an older growth shape (`newlines`) while other heavy runs shared the machine; four of the six new citation shapes fall under the 5 ms floor, so their ratio is not judged | It passes when the machine is idle. The review's own timings of hostile input up to 128 KB grow linearly |

**Correction to the recorded limits.** They say that a builder draft with a modal in a criterion leaves C1.3 `partial`. That holds only where the draft follows a repository that already numbers its success criteria. Elsewhere the
builder writes the criterion without an ID, so it is no unit and C1.3 is `supported`. Writing the case for finding 3 showed it; both readings are pinned.
