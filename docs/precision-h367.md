# Pre-registered hypothesis H367: Kiro-native criteria and their citations are read by C1.3 and C2.3 (#367)

Tracking: [#367](https://github.com/jayanez/spec-torque/issues/367), follow-up to [H217a](precision-h217a.md) and [H366](precision-h366.md).
Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).

**Status: frozen** in the commit that adds this file, with the judge, the twins and the source selection, before the candidate exists. Nothing above [Amendments](#amendments) changes after the
candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only. The owner decided on 2026-12-30 to verify with new public Kiro repositories and an automatic judge, without labels, and that native criteria always count, cited or not; and on 2026-12-31 to
take the stricter reading where the rule cannot read or resolve something, even if a score falls (R7, R8).
No model call and no paid labelling is authorized.

## Baseline engine

**B367** = `230667b8852142192d896a7bf2b6a4c7180fdcb5` (`develop` after the 0.6.1 forward-port): engine 0.1.40, rubric `epic-heuristic-2`. The candidate takes 0.1.41 and keeps it only if every gate holds.

## The gap

Kiro numbers the acceptance criteria of each requirement and cites them from the tasks:

```markdown
### Requirement 1: Summary
#### Acceptance Criteria
1. WHEN the page opens THEN the system SHALL show the summary.
2. WHEN there is no data THEN the system SHALL say so.
```

```markdown
- [ ] 1. Implement summary
  - _Requirements: 1.1–1.2_
```

B367 reads neither side. C1.3 (*Traceable transition to implementation*) and C2.3 (*Requirements-to-implementation traceability*) are `missing` in this feature, although every criterion is cited and
every task cites. When the feature also uses IDs such as `FR-001`, both can read `supported` while the native criteria are ignored.

## Policy

**H367.** Exactly:

- **R1, documents.** Only a feature under `.kiro/specs/` (framework `kiro`) is read, and in it only two active documents: `requirements.md` and `tasks.md`, directly in the feature folder (names in any
  case). Lines in a fence are not read. Every other document and framework is as on B367.
- **R2, criterion.** In `requirements.md`, a *requirement heading* is a heading whose text is `Requirement`, `Requisito` or `Requerimiento` (any case), spaces, and a number, followed by the end of the line, a space or
  tab, `:`, `–`, `—`, `-`, or a `.` that no digit follows. It holds until the next heading of the same or a higher level. Inside it, a *criteria heading* is a deeper heading whose text is
  `Acceptance Criteria`, `Acceptance Criterion`, `Criterios de aceptación` or `Criterio de aceptación` (any case, with or without the accent, optional final `:`). It holds until the next heading of the
  same or a higher level, and its *own lines* end at the next heading of any level. Among its own lines, a *criterion* is an ordered list item (`k.` or `k)`, a space or tab, and text) at the least indentation (a tab counts four) of the list items of those lines.
  Its ID is `N.k`, from the numbers as written, without leading zeros. An ID that two items have is *ambiguous*. No modal is needed.
  Closing `#` marks are no part of a heading's text. A criteria heading, its criteria and a definition belong to the nearest requirement heading that holds them, so an outer requirement heading that holds them only through
  an inner one holds none.
  A requirement heading is *unread* when some of its criteria may not have been read: it holds neither a criterion nor a recognized definition (R3); or a criteria heading in it holds, among its own lines at the
  least indentation of its list items or anywhere below a deeper heading, a list item that is neither a criterion nor a recognized definition. It is named `Requirement N`.
- **R3, one criterion, one unit.** A criterion whose line is a defining position on B367 (`definitionsOf`: `1. FR-001: … MUST …`) is the unit of that ID, not a second one; it has two names, and a citation of
  either reaches it. When several lines define the ID, native citations reach it only if each of those lines is a criterion and every one is cited; its own ID reaches it as on B367. Every other criterion is a *native unit*. An ambiguous ID with at least one item that is not a recognized definition is one native unit that nothing reaches;
  a recognized definition with a repeated number is no native unit, and only its own ID reaches it. No criterion inherits an ID from a heading, because the criteria heading comes between them.
  Criteria, citations and tasks match only within one `featureId`.
- **R4, annotation.** In `tasks.md`, an *annotation* is a line that, after its indentation and at most one unordered list marker, is exactly `_Requirements: …_`, `_Requisitos: …_` or `_Requerimientos: …_` (any case; the
  space after `:` is optional; spaces allowed at the end) with no other `_` in its text. Its text is split at commas. Each part, trimmed, is:
  - `N.k`: a citation of that criterion;
  - a range, `N.k` and `N.j` joined by `–`, `-` or `..` with optional spaces, or by `to` or `a`, in any case, between spaces. It cites every criterion from `N.k` to `N.j`. It resolves only when both have the same `N`,
    `j > k`, they are fewer than 200 apart, and every criterion from first to last exists and is not ambiguous. Otherwise the whole range is unresolved. A range that would take the ranges of its line over 200 criteria is unresolved as a whole; a range that does not resolve takes nothing from the 200;
  - empty: ignored;
  - only recognized requirement IDs and their ranges: read here from the part, because B367 misses an ID directly before the closing `_`. For C1.3 and C2.3 alone, each ID that resolves (as B367 resolves it) is a
    citation of the item of R5, beside what B367 reads. The part is unresolved when it holds an ID that does not resolve and that B367 does not read as a reference;
  - only `SC-<digits>`, unrecognized (H366) or externally qualified IDs: ignored, as on B367;
  - anything else (`2`, `All`, `1.1 and 1.2`): unresolved.
  A single `N.k` resolves when that criterion exists and is not ambiguous. A number anywhere else is never a reference: not a task number, a version, a decimal in prose or a trailing `(1.1)`.
- **R5, the task.** An annotation belongs to one checkbox item. The H5a unit decides first: a wrapped line of a checkbox item belongs to it. Otherwise it is the nearest ancestor by indentation that is a checkbox item. Ancestors are list items above it with less indentation than the line below
  them in the chain; the chain ends at a heading and at an unindented line of text that is neither a list item, an H5a continuation nor fenced; fenced lines and thematic breaks are skipped. A checkbox item here is a list item whose text starts with `[`, one character and `]` (Kiro also writes `[-]`, `[~]` and `[ ]*`). The citation covers no parent,
  child or sibling task. An annotation without a checkbox item cites nothing, and its parts that are not ignored are unresolved.
- **R6, signal.** A line with a citation that resolves is a hit of C1.3 and C2.3, beside the lines B367 counts, in the order of the lines. An unresolved part gives no hit.
- **R7, C1.3.** With a hit, `supported` exactly when at least one unit exists (a recognized definition or a native unit), every recognized requirement and native unit is reached, no unrecognized ID (H366)
  or uncited success criterion (H429) remains, no part is unresolved and no requirement heading is unread. Otherwise `partial`. Without a hit, `missing`.
- **R8, C2.3.** With a hit, `supported` exactly when there is a task, every task (H217a: a checkbox item with `[ ]`, `[x]` or `[X]`) holds a citation that resolves, recognized or native, and no
  part is unresolved. Otherwise `partial`. Without a hit, `missing`. Items with `[-]`, `[~]` and `[ ]*` can cite, but are not tasks here, as on B367.
- **R9, reasons.** Three new public codes, each with `count` (unique values, whole) and `ids` (the first five; then each cut to 40 code points, with every character other than a letter, a digit, a space and `.-–_`
  shown as `?`, because this text is the author's and reports print it):
  - `reason.unresolved-kiro-references`, for C1.3 and C2.3 when the status is `partial` or `missing` and a part is unresolved. The IDs are the parts, trimmed, in line order. English
    text: `Kiro requirement references that resolve to no single criterion, or belong to no task: {{count}} (up to five shown: {{ids}}). Correct them in tasks.md.`
  - `reason.uncited-kiro-criteria`, for C1.3 when it is `partial` and a native unit is not reached. The IDs are in numeric order. English text:
    `Acceptance criteria that no task cites: {{count}} (up to five shown: {{ids}}). Cite them in the tasks that implement them.`
  - `reason.unread-kiro-criteria`, for C1.3 when it is `partial` and a requirement heading is unread. The IDs are `Requirement N`, unique, in numeric order. English text:
    `Requirements whose acceptance criteria could not be read in full: {{count}} (up to five shown: {{ids}}). Number them under one Acceptance Criteria heading.`
  C1.3 `partial`, the first that applies: unrecognized requirements, uncited success criteria, unresolved references, unread criteria, uncited criteria, signals found. C2.3 `partial`: unresolved references,
  signals found. `missing`, both: unresolved references, no evidence.
- **R10, independence.** Every other practice, I1.2 and I2.3 included, and findings, traceability entries, decisions, requirement admission, `summary.reachable`, and every feature outside `.kiro/specs/`
  are unchanged. A scope where companion practices are `unknown` stays `unknown`.

An unresolved part holds both practices below `supported`, and an unread requirement holds C1.3, by owner decision: no finding reports them, so the reason is the only place where they can be seen, and credit
is not given for what was not read or does not resolve.

Recorded limits:

- C1.3 and C2.3 can fall from `supported`: when native criteria are not cited (owner decision), when a part does not resolve, or when criteria are unread.
- An annotation in another form is not read: bold, without underscores, on the checkbox line, or `**Validates: Requirements 1.1**`. Nor are criteria that are bullets, bold text or a table, or that
  stand under a requirement heading without a criteria heading; citations to them are unresolved. Prose or a table beside numbered criteria does not make the requirement unread.
- Kiro's grouping task (`- [ ] 1. Group` above `- [ ] 1.1 …`) is a task that cites nothing, so C2.3 stays `partial` there. This is H217a's unit, not changed here.
- A criterion led by `SC-001:` or by an unrecognized ID counts both as a native unit and in the rule of H429 or H366. This errs towards `partial`.
- `traceability` does not list native citations. Naming a criterion does not show that the task implements it.

## Predictions

Judged per scope by `scripts/precision/h367-judge.ts` (harness `scripts/precision/h217.ts`), with its own reading of R1–R5 that copies no engine pattern:

1. **P1, nothing else moves.** Candidate engine 0.1.41. Schema and rubric versions, artifacts and hashes, assessment ID, findings, traceability, decisions, dimension shape and every practice other than C1.3 and
   C2.3 are identical; for these two, title and suggestion are identical.
2. **P2, the target.** Status, reason code, params, English text and evidence of C1.3 and C2.3 are exactly what R6–R9 give. In a scope without a Kiro feature all are those of B367.
3. **P3, scores follow.** The judge's copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and the total; only C1, C2 and the total may move, and only where one of the
   two practices moved; the summary counts follow the statuses; `maximum`, `assessedDimensions`, `reachable` and `notApplicable` are unchanged.
4. **P4, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.
5. **P5, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations and 0 metric groups changed), and `precision:replay synthetic` changes no row.

## Twins

`tests/precision-h367.test.ts`, each construct in English and Spanish, pins status and reason of C1.3 and C2.3 on the candidate and, with `SPECTORQUE_H367_BASELINE=1`, on B367.

- Targets: the example of #367 with a range and with a list; one criterion uncited with every task citing; every criterion cited with one task that cites nothing; six uncited criteria (five shown, numeric
  order across 1.2 and 1.10); a range with a hole, with a missing endpoint, reversed, across requirements, and with each joiner; a repeated number; a whole-requirement part (`2`); `All`; an unresolved part beside a
  complete trace; nested tasks (parent, child and sibling get nothing); an annotation under a plain bullet of a task; under no task; after a heading; `[-]` and `[ ]*` items; a criterion with its own `FR-001`,
  cited by either name, with the ID last and not last in the annotation, under a sub-bullet, and beside an `SC-` ID; `FR` requirements all cited beside uncited native criteria; `FR` and native parts in one annotation; a wrapped criterion; CRLF; an annotation that is a wrapped line of a nested task; a fence and an unindented wrapped line inside a chain; an uncited `[ ]*` item; `1.` repeated throughout, with and without IDs of their own; one ID on two criteria, one of them cited; nested requirement headings; two
  headings `Requirement 1`; bulleted criteria, criteria below a subheading and a requirement without criteria, each cited and not; two annotations on one line; a range over the budget; fenced criteria that are cited;
  criteria of another feature with the same numbers; a feature with only `tasks.md` beside another; a `missing` trace with `PERF-1` and an unresolved part; a part with markup and a very long part.
- Controls, unchanged from B367: checkbox numbers, a version and a decimal in prose; a fenced annotation; the same documents under `specs/`; an annotation in `design.md`; an archived `requirements.md`; no `tasks.md`.

On B367, 138 of the 154 cases (77 constructs in two languages) fail the candidate expectations. The 16 that pass are the six controls and two listed targets that the rule reads as B367 does: two annotations on one
line (R4: not an annotation) and criteria of another feature with the same numbers (two specification features: `unknown`).

## Fresh Kiro set

`scripts/precision/h367-sources.ts` selects it with the rule of [H218](precision-h218.md): GitHub REST code search, search order, repository metadata and hits only, no file content; public, not a fork, not
archived, MIT or Apache-2.0; no repository or owner of an earlier `fixtures/precision/*-sources.json`, nor the maintainer; one repository per owner; pinned to the head of the default branch. Queries, in order,
with the most kept from each: `"_Requirements:" path:.kiro/specs filename:tasks.md` (30) and `"Criterios de aceptación" path:.kiro/specs filename:requirements.md` (10). A short query is recorded, not replaced. The
selection runs after this freeze and before the candidate, and is committed as `fixtures/precision/h367-sources.json`. The files are read at the pinned commit; nothing is run.
A repository that cannot be fetched is listed and left out of the roots file, never replaced; every root in that file must be read.

The set shows the rule on real files and that the judge and the engine agree on them. It is not labelled, so it does not show that a trace is good, or how often the rule misses a citation in another form.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | on B367 the targets fail and the controls pass; on the candidate all pass; the H217a, H366, H366a and H429 twins pass; `npm run check`, `npm run package:integrations` and, after `npm run package:claude`, `claude plugin test integrations/claude` pass |
| 2. History | `corpus:report --baseline <B367>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B367>`: 0 rows changed |
| 3. Earlier scopes | the judge: **0 violations** of P1–P4 over every calibration root and feature, every golden set and the 30 [earlier roots](precision-h217a.md#roots), all read; 0 changes outside `.kiro/specs/` |
| 4. Fresh Kiro scopes | the judge: **0 violations** over every feature of the fresh set, at least 15 repositories read, and at least 30 features with a native criterion and an annotation |

Power is a measurement, not a gate: how the statuses and reasons move, totals raised and lowered, unresolved parts by form, annotation-like lines that R4 does not read, and unread requirement headings by form.

## Candidate

A module `src/core/kiro-trace.ts` reads criteria, annotations and their tasks from the engine's lines in linear time (one indentation stack whose entries keep their nearest checkbox item; trimming without backtracking patterns); `src/core/analyze.ts` adds the hits, the conditions of R7 and R8 and the reasons; both
locales get the texts; `tests/analyze-growth.test.ts` gets shapes for criteria, annotations and deep nesting. A golden set is pinned in `fixtures/golden/367.json`; no earlier golden output changes.
`ENGINE_VERSION` 0.1.40 → 0.1.41 only if H367 lands (with the README engine badge, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md`, `docs/design/98b-message-codes.md` and `CHANGELOG.md`); the
rubric stays `epic-heuristic-2`.

## Replay

```sh
git fetch origin develop   # B367 = 230667b8
SPECTORQUE_H367_BASELINE=1 npx tsx --test tests/precision-h367.test.ts     # pins, on a B367 engine
SPECTORQUE_H367_TESTS=1 npx tsx --test tests/precision-h367.test.ts        # targets fail on B367, pass on the candidate
npx tsx --test tests/precision-h217a.test.ts tests/precision-h366.test.ts tests/precision-h366a.test.ts tests/precision-h429.test.ts tests/precision-h367.test.ts
npm run corpus:report -- --baseline 230667b8
npm run precision:replay -- synthetic --baseline 230667b8 --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h367-judge.ts --baseline 230667b8 --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npx tsx scripts/precision/h367-sources.ts --out fixtures/precision/h367-sources.json    # once, after the freeze and before the candidate
npx tsx scripts/precision/h188-roots.ts --sets h367
npx tsx scripts/precision/h367-judge.ts --baseline 230667b8 --candidate <candidate> --roots .spec-torque/precision/h367-roots.json [--out <file>]
npm run check
npm run package:integrations
npm run package:claude && claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H367: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION` stays 0.1.40 and a docs-only change carries the stop record.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated amendment that reports both runs. It is a defect only if it contradicts
  the text of R1–R10 or of a prediction above, and the independent reviewer must agree that it is one.

## Review before the freeze

A reviewer other than the author criticized this draft on 2026-12-31, running B367 on synthetic inputs. It asked for changes: B367 does not read an ID directly before the closing `_`; two controls were targets; the wrapped-line and
ancestor readings disagreed; the reason order contradicted B367 on `missing`; and credit was possible for criteria that were not read. All are resolved above; the owner decided the two that lower scores. The author of the judge, before writing it, found R3 contradictory on repeated numbers and R2 silent on nested requirement headings, with six smaller gaps; the text
above settles them.

## Amendments

### A1, 2026-12-31, before the candidate and before any fresh content was read

A reviewer other than the author read the freeze (`48906992`, sources `563e989c`), asked to amend it and read no content of the fresh set. The judge, the twins and the harness carry these changes. The source
selection does not change. Each replaced sentence and its new text:

**R2.** Replaced: "A requirement heading is *unread* when some of its criteria may not have been read: it holds neither a criterion nor a recognized definition (R3); or a criteria heading in it holds, among its own
lines at the least indentation of its list items or anywhere below a deeper heading, a list item that is neither a criterion nor a recognized definition. It is named `Requirement N`." New:

> A requirement heading is *unread* when some of its criteria may not have been read: it holds neither a criterion nor a recognized definition (R3); or a criteria heading in it holds, among its own lines at the
> least indentation of its list items or anywhere below a deeper heading, a list item that is neither a criterion nor a recognized definition; or an ordered list item in its section, outside every criteria
> heading, is not a recognized definition. A list item above the least indentation is also unread, unless it is indented at least to the text column of an earlier item of the same own lines. It is named
> `Requirement N`. A criteria heading that no requirement heading holds is also *unread* when it holds, among its own lines or below a deeper heading, a list item that is not a recognized definition. It is named
> by the nearest heading above it of a higher level, or by its own text.

"Its section" is what the heading holds and no inner requirement heading holds. The text column of an item is where its text starts, a tab counting four.

**R4.** Replaced: "`N.k`: a citation of that criterion;". New: "`N.k`: a citation of that criterion, its numbers read without leading zeros, as in R2 (the ends of a range too);".
Replaced: "The part is unresolved when it holds an ID that does not resolve and that B367 does not read as a reference;". New: "The part is unresolved when it holds an ID that does not resolve;" (in any position of the
annotation). Replaced: "anything else (`2`, `All`, `1.1 and 1.2`): unresolved." New: "anything else (`2`, `All`, `1.1 and 1.2`, or `FR-001 SC-001` without a comma): unresolved."

**R5.** Replaced: "A checkbox item here is a list item whose text starts with `[`, one character and `]` (Kiro also writes `[-]`, `[~]` and `[ ]*`)." New: "A checkbox item here is a list item whose text starts with `[`,
one character and `]`, followed by the end of the line, a space, a tab or `*` (Kiro also writes `[-]`, `[~]` and `[ ]*`)."

**R7.** Replaced: "no part is unresolved and no requirement heading is unread." New: "no part is unresolved and nothing is unread (R2)."

**R9.** Replaced: "`reason.unread-kiro-criteria`, for C1.3 when it is `partial` and a requirement heading is unread. The IDs are `Requirement N`, unique, in numeric order." New: "`reason.unread-kiro-criteria`, for C1.3
when it is `partial` and a requirement heading, or a criteria heading that no requirement heading holds, is unread. The IDs are `Requirement N` in numeric order and then the names of those criteria headings in line
order, each once." The English text and the reason order do not change.

**Recorded limits, added:**

- C2.3 can rise: a task that cites a recognized ID through a sub-bullet annotation now holds that citation. Only an annotation in a Kiro `tasks.md` does this.
- These forms are still not read, and can leave C1.3 `supported`: a numbered line without a space (`2.WHEN`); bullets, bold text or a table under a bold `**Acceptance Criteria**` or under another heading that is not a criteria
  heading, in a requirement that has a criterion or a recognized definition; criteria outside every requirement heading and every criteria heading; `_Requirements: 9.9_.` or another line that is no annotation,
  beside a valid one; a nonexistent `SC-999` or `PERF-9`, which R4 ignores; and an annotation inside an HTML comment, which is read as any other line.

**Gate 3, added:** it hardly exercises Kiro. The 30 earlier roots have no `.kiro/specs/` path, and the four Kiro features it judges are calibration fixtures.

**Gate 4.** Replaced: "the judge: **0 violations** over every feature of the fresh set, at least 15 repositories read, and at least 30 features with a native criterion and an annotation". New: "the judge: **0 violations**
over every feature of the fresh set, at least 15 repositories read, at least 30 features with a native criterion and an annotation, of which at least 20 have a native citation that resolves, and no Kiro feature
skipped for size". The judge prints the counts of a run over the fresh set and exits with an error when a minimum is not met.

**The fresh set, added:** agreement between the judge and the engine cannot reveal a blind spot that they share.

**Power.** Replaced: "unresolved parts by form, annotation-like lines that R4 does not read, and unread requirement headings by form." New: "unresolved parts by form, annotation-like lines that R4 does not read,
unread requirement and criteria headings by form, and numbered lists under headings the rule does not recognize, by heading form."

**Harness.** P1 does not change, but the judge now compares every field of the assessment and of its summary except the engine version, the time of the run, the practices, the dimension scores and the known
summary keys. `scripts/precision/h217.ts` returns its report, so that the judge can read the roots read and the scopes over the limit.

**Twins.** The count above is that of the freeze. With this amendment `tests/precision-h367.test.ts` has 115 constructs in two languages; on B367, 214 of the 230 cases fail the candidate expectations, and the 16
that pass are the same eight constructs as before.

### A2, 2026-12-31, before the candidate and before any fresh content was read

The same reviewer read A1 (`b9650614`) and asked for these changes, again before any candidate and any content of the fresh set. The source selection does not change. Each replaced sentence, all of A1, and its new
text:

**R2.** Replaced: "or an ordered list item in its section, outside every criteria heading, is not a recognized definition." New: "or an ordered list item in its section, outside every criteria heading and nested under
no other list item, is not a recognized definition. An item is nested under another when it is indented at least to the text column of an earlier list item under the same heading."
Replaced: "A list item above the least indentation is also unread, unless it is indented at least to the text column of an earlier item of the same own lines." New: "An ordered list item above the least indentation also
makes it unread, unless it is indented at least to the text column of an earlier item of the same own lines."
Added, for requirement headings and for criteria headings that no requirement heading holds: "An item among the own lines of an inner criteria heading is judged only there, by that heading's own rule, and never
makes an outer requirement heading or criteria heading unread by itself. An item below a deeper heading that is not a criteria heading counts as before: anywhere below a deeper heading."

**Recorded limits, added:**

- A numbered list at the top level of a requirement's section, for example under `#### Notes`, makes the requirement unread although it may hold no criteria.
- A bulleted line indented above the numbered criteria is accepted as a detail, even when it is meant as a criterion.

**Gate 3.** Replaced: "it hardly exercises Kiro. The 30 earlier roots have no `.kiro/specs/` path, and the four Kiro features it judges are calibration fixtures." New: "it has no positive power over Kiro and is only a
regression check: the 30 earlier roots have no `.kiro/specs/` path, the four Kiro features it judges are calibration fixtures, and the baseline with only its version changed passes it."

**Gate 4, added:** the harness leaves out a file over 1 MB before any scope exists. An active `requirements.md` or `tasks.md` directly in a feature folder under `.kiro/specs/`, the only documents R1 reads, counts
then as a feature skipped for size; any other such file under `.kiro/specs/` is printed and does not fail the gate. Only repositories of
`fixtures/precision/h367-sources.json` count, for the 15 and for the features, and the selected ones that were not read are printed.

**Harness.** `scripts/precision/sources.ts` names the files over 1 MB to a caller that asks; what it returns otherwise, and what the other harnesses do and print, do not change.

**Twins.** With this amendment `tests/precision-h367.test.ts` has 137 constructs in two languages; on B367, 258 of the 274 cases fail the candidate expectations, and the 16 that pass are the same eight constructs as before.
