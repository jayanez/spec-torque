# Pre-registered hypothesis H366: C1.3 is not `supported` while a requirement has an unrecognized identifier (#366)

Tracking: [#366](https://github.com/jayanez/spec-torque/issues/366), follow-up to [H217a](precision-h217a.md) ([#217](https://github.com/jayanez/spec-torque/issues/217)).
Method: [precision replay](precision-replay.md) (#39). Results go to [precision decisions](precision-decisions.md).

**Status: frozen** on 2026-12-21, on baseline B366 below, before the candidate exists. Nothing above [Amendments](#amendments)
changes after the candidate is built; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Scope bounds: `develop` only. **No model call and no paid labelling is authorized for #366**, so no fresh set and no blind labels are run
(see [Why no fresh set](#why-no-fresh-set-and-no-blind-labels)).

## Baseline engine

**B366 = `develop` at `081fa79edf42ea0e91452638f834c178b9d8afd9`** (merge of #417, engine 0.1.37, rubric `epic-heuristic-2`). The candidate
takes the next patch version, 0.1.38, and keeps it only if every gate holds.

## The gap

H217a made C1.3 (*Traceable transition to implementation*) `supported` when every requirement the specification **defines** is reached by
a resolving reference on a tasks line. The engine defines a requirement only with an ID of the recognized families (FR, NFR, REQ, R, RF, RNF).
A requirement line with any other ID (`PERF-1`, `SEC-1`) is still a requirement line, but it is no unit of C1.3, so a feature whose recognized
IDs are all cited reads `supported` while those requirements are untraced. A SpecMine pilot (#366: 18 feature roots, one ambiguous case not
scored) found one such case on 0.4.0 (engine 0.1.37); renaming its two uncited IDs to recognized prefixes changed C1.3 to `partial`. This is a
feasibility finding, not an estimated false-positive rate.

The fixture of #366, which B366 reads as C1.3 `supported`:

```markdown
<!-- .kiro/specs/001-summary/requirements.md -->
## Functional Requirements
- [ ] REQ-1: The system MUST display the summary.

## Non-Functional Requirements
- [ ] PERF-1: The summary MUST render in less than two seconds.
- [ ] SEC-1: The system MUST enforce the existing access checks.

<!-- .kiro/specs/001-summary/tasks.md -->
- [ ] TASK-1: Display the summary (REQ-1).
```

An unrecognized requirement is not a recognized requirement that no task reaches: its trace cannot be established at all. The check
stays conservative there and says why.

## Policy

**H366.** Exactly:

- **R1, unrecognized requirement.** A line of an active specification document, outside fenced blocks and fence lines, that the engine reads
  for definitions (an admitted requirement line or a heading; the lines `definitionsOf` reads), that is not an indented continuation of the item
  or paragraph above it, and whose defining position (after an optional heading marker, list marker, checkbox and bold or code markup, as H3a
  reads it) starts with an ID-shaped token: an uppercase ASCII letter, then uppercase letters and digits, optional `-` groups of them, then `-` and
  digits, with optional `.digits` groups (`PERF-1`, `SEC-1`, `NF-1.2`), followed by optional closing bold or code markup and then `:` or a dash
  (`-`, `–`, `—`) followed by a space or tab; and whose family is none of FR, NFR, REQ, R, RF and RNF (in any case). Its ID, upper-cased, is an
  *unrecognized ID* of the feature. An unindented line that continues a paragraph is read (one requirement per line, as the engine reads a
  recognized ID there).
- **R2, status.** C1.3 is `supported` when H217a R5 holds **and** the feature has no unrecognized ID. Where B366 reads C1.3 `supported` and the
  feature has an unrecognized ID, the candidate reads it `partial`. Every other status is unchanged.
- **R3, reason.** Where C1.3 is not `supported`, B366 reads it `partial` or `supported` (a signal exists) and the feature has an unrecognized ID,
  its reason is the new public code `reason.unrecognized-requirements` with `count` (the number of distinct unrecognized IDs) and `ids` (the first
  five, sorted by code point, joined with `, `), rendered in English and Spanish. A `missing` C1.3 keeps `reason.no-evidence`; otherwise the
  reason is B366's (`reason.check-satisfied` for `supported`). Evidence, title and suggestion are unchanged.
- **R4, independence.** C2.3, I1.2, I2.3 and every other practice, every finding, traceability entry and decision are unchanged: a task can cite a
  recognized requirement correctly while other requirements stay unreached or unrecognized. The catalog does not change (C1.3 is already
  `supportable`), and neither does `summary.reachable`.

Out of scope (#366): a Kiro-native decimal reference syntax (`1.1`), and treating every uppercase token as a requirement.

Recorded limits: a line led by an unrecognized ID with no normative modal (and no FR, NFR or REQ ID) is no requirement line, so it does not
block; nor does a requirement line with no ID at all (I1.2 reports it); a token without the separator (`HTTP-2 MUST be used`), in lower case or
outside the defining position does not count; an unrecognized ID in a plan or tasks document does not count; the reason lists at most five IDs.

## Predictions

Judged per scope by `scripts/precision/h366-judge.ts` (harness `scripts/precision/h217.ts`, with the check's own judge), which reads the
unrecognized IDs with its own code from the documents and the B366 status:

1. **P1, nothing else moves.** Artifacts and hashes, the assessment ID, findings, traceability, decisions, dimension shape and every practice
   other than C1.3 are identical; for C1.3, evidence, title and suggestion are identical.
2. **P2, the target.** C1.3 is `partial` exactly where B366 reads it `supported` and the judge finds an unrecognized ID, and otherwise keeps the
   B366 status; the only move is `supported` → `partial`; the reason is as R3 says, with the judge's count and IDs.
3. **P3, scores follow.** The judge's own copy of the `epic-heuristic-2` formula over the candidate statuses gives each dimension score and the
   total; `summary.reachable` is the same formula with the eleven supportable practices (E1.2, E1.4, E2.1, I1.2, I2.2, C1.3, C2.3, C2.2, I1.1,
   C1.1, C2.1) at `supported`; the summary counts follow the statuses. **Unlike #217, a score may go down**: the C1 dimension and the total only,
   and only in a scope where C1.3 moved; every other dimension score is unchanged or higher (it cannot be higher: nothing else moves).
4. **P4, history.** The 716 historical line predictions are unchanged (`corpus:report`: 0 observations changed, 0 metric groups), and
   `precision:replay synthetic` changes no row.
5. **P5, evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Twins

`tests/precision-h366.test.ts` (22 constructs, each in English and Spanish, recognized notation REQ/NFR and RF/RNF): the #366 fixture in its Kiro
layout and in a Spec Kit layout; the fully covered control; the same requirements in a recognized family, uncited (`partial` with
`reason.signals-found`, not the new reason); an unrecognized ID cited by a task; bold markup; a dash separator; a heading; a dotted ID; one
requirement per unmarked line; six unrecognized IDs (five listed); and as controls an ID only mentioned, no separator, lower case, a fenced line,
an indented continuation, no modal, a Kiro decimal, a requirement with no ID, an ID in the plan only, a recognized dotted ID, and no citation
(`missing` with `reason.no-evidence`). Each twin pins C1.3's status and reason and C2.3's status. On B366 the target cases fail and the controls
pass (`SPECTORQUE_H366_BASELINE=1`); on the candidate all pass. The same file pins the judge's reader.

## Gates (all must hold to land)

| Gate | Holds when |
|---|---|
| 1. Twins and checks | the twins fail on B366 (targets) and pass on the candidate; the H217a twins still pass; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | `npm run corpus:report -- --baseline <B366>`: 0 observations and 0 metric groups changed; `precision:replay synthetic --baseline <B366>`: 0 rows changed |
| 3. Scopes | `h366-judge.ts --baseline <B366>`: **0 violations** of P1–P3 and P5 over every calibration root and feature, every golden set and the [earlier roots](precision-h217a.md#roots) (the same 30 public roots), and at least one scope judged |

The number of scopes in which C1.3 moves, and of totals lowered, is the check's power: a measurement, not a gate. Zero moves on the
earlier roots does not stop H366: the twins and the golden set carry the case of #366.

## Why no fresh set and no blind labels

The check reads positions and an ID's shape, not meaning, and its prediction is exact: the judge recomputes every unrecognized ID from the
text. A blind label would measure whether `PERF-1` names a requirement, which R1 fixes by position and modal. No model is authorized for #366.

## Candidate

An `unrecognizedDefiningId` reader in `src/core/line-start.ts`; in `src/core/analyze.ts`, the unrecognized IDs per feature beside
`definitionsOf`, read by the C1.3 branch of `traceHolds` and by the C1.3 reason; `reason.unrecognized-requirements` in `REASON_CODES` and both
locales; a golden set with the #366 fixture so the golden outputs reach the new reason. `ENGINE_VERSION` 0.1.37 → 0.1.38 only if H366 lands
(with the README engine badge, `npm run version:sync`, `docs/architecture.md`, `docs/rubric.md`, `docs/es.md` and `CHANGELOG.md`); the rubric
stays `epic-heuristic-2` (the formula does not change). Otherwise the candidate is reverted and the engine stays 0.1.37.

## Replay

```sh
SPECTORQUE_H366_BASELINE=1 npx tsx --test tests/precision-h366.test.ts          # on a B366 engine
npx tsx --test tests/precision-h366.test.ts tests/precision-h217a.test.ts
npm run corpus:report -- --baseline <B366>
npm run precision:replay -- synthetic --baseline <B366> --candidate <candidate>
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h366-judge.ts --baseline <B366> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H366: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.37 and a docs-only change carries the stop record.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs.

## Amendments

### Amendment H366-1 (2026-12-21): final run

**Status: recorded after the candidate and after every gate ran with the frozen harness.** It changes no rule, prediction or gate.

Frozen in `b93aba4` against B366 = `081fa79` (engine 0.1.37); candidate `3ec16c3` (engine 0.1.38).

| Gate | Result |
|---|---|
| 1. Twins and checks | twins hold; suite checks pending (Amendment H366-2): 44 twins (22 constructs × EN/ES): 18 fail on B366 (the nine target constructs, all read C1.3 `supported`) and all 44 pass on the candidate; the H217a twins pass; `npm run package:integrations` passes. `npm run check` and `claude plugin test integrations/claude` each fail the same tests on B366 and on the candidate, none of them about C1.3 (see below) |
| 2. History | holds: `corpus:report` 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,226 scopes (96 calibration and golden, 1,130 features of the 30 earlier roots, 0 over the limit, 0 unreadable), **0 violations** of P1–P3 and P5, 0 invalid evidence |

**Failures outside H366, in this container.** `npm run check`: `git plumbing: a deterministic commit and annotated tag…` (`tests/directory-artifacts.test.ts`; the
git here prints the commit date with `+00:00`, not `Z`) fails on B366 too. `claude plugin test integrations/claude` (Claude Code 2.1.353): 26 of 28 on B366 and on the
candidate; the two Spanish-language pane tests fail in both, on a stubbed report that has no C1.3. Both need a run on the owner's machine before the merge.

Power (a measurement, not a gate): C1.3 `supported` → `partial` in 47 scopes (the new golden set and 46 features of five earlier roots), 46 totals lowered, none raised;
distinct totals 132 → 130, maximum 22.2 → 22.2; `summary.reachable` unchanged. Every one of the 46 is decided by a requirement line, none by a heading alone: `TG-00n`
lines with a modal in the specifications of one root (40 features; `TG-001: Each user story MUST map to one or more functional requirements`), and Spec Kit success
criteria written with a modal, `SC-00n`, in five roots (6 features). No task in those features cites them. Whether a success criterion is a requirement that tasks must
reach is a product reading H366 does not settle; under R1 it is an explicit requirement whose trace cannot be established, so C1.3 stays `partial` and its reason names it.

**What else changed.** With the frozen judge, `scripts/precision/h217.ts` lets a check bring its own judge and counts lowered totals (no earlier judge uses either). The golden
set `unrecognized-requirements` (the fixture of #366) is pinned in `fixtures/golden/366.json` (`scripts/capture-golden-366.ts`); it is the only golden output that changed,
and it makes the golden sets reach `reason.unrecognized-requirements`. `tests/i18n.test.ts` pins its English text.


### Amendment H366-2 (2026-12-22): independent review

**Status: recorded after the independent review of `d97ebcd`.** It changes no rule, prediction or gate.

Reviewer: a different model from the one that wrote the change. Verdict: approve with changes, nothing blocking. The reviewer reran the twins on an exported B366 (the 18
targets read `supported` there) and on the head (all pass), and confirmed that the `tests/directory-artifacts.test.ts` failure also happens on B366 (git 2.43.0 prints the
commit date with `+00:00`). The reviewer did not rerun gates 2 and 3 or the plugin test.

**Gate 1 as frozen.** It requires `npm run check` and `claude plugin test integrations/claude` to pass. In the run's container they fail on tests that fail identically on B366,
none of them about C1.3, so the twins hold but **the gate's suite checks are pending a run on the owner's machine**. H366 does not merge until that run passes, and it is
recorded as a further dated amendment. The gate 1 rows and the decision heading say so (they said "holds" before this review).

**Changed after the review: the reason text only.** It said that requirement IDs were outside the recognized families and told the reader to use FR, NFR, REQ, R, RF or RNF IDs.
That is wrong advice for an open question, a risk or a standards name, all of which R1 also reads (below). It now reads "Identifiers outside the recognized families on lines read as
requirements: {{count}} (up to five shown: {{ids}}). Whether tasks reach them cannot be established; if they are requirements, use FR, NFR, REQ, R, RF or RNF IDs." The Spanish text says
the same ("No se puede establecer…", "si son requisitos"). The code, its params and every status are unchanged, and the judge does not read the text, so gates 2 and 3 are unaffected.
`tests/i18n.test.ts` and `fixtures/golden/366.json` are re-pinned; only the two reason strings in that golden set move.

**Limits the review found, now recorded** (none gives extra credit):
- *Hard-wrapped requirement.* `- [ ] PERF-1: The summary, once requested by a signed-in user,` followed by `  MUST render in less than two seconds.` still reads C1.3
  `supported`. The first line has no modal, so it is not admitted, and the indented continuation is not read. Both engine and judge agree, so gate 3 cannot see it.
  This is a follow-up (read the modal over the whole unit), not a change to this frozen rule. *Followed up by [H366a](precision-h366a.md), engine 0.1.39
  ([decision](precision-decisions.md#h366a-the-modal-of-a-requirement-with-an-unrecognized-identifier-is-read-over-its-whole-unit--gates-23-hold-gate-1-holds-for-the-twins-its-suite-checks-pending-a-run-on-the-owners-machine-engine-0139)).*
- *Lines that are not requirements block too.* Open-decision lines (R1 reads `admitted`, not `requirement`), assumptions and risks with a modal word (`A-1: Users may …`), standards
  names (`TLS-1.3: … MUST …`, `HTTP-2://…`) and headings with no modal (`### US-1: Login story`). Spec Kit success criteria written with *should* or *debe* block as well; with *can* they do not.
- *EN/ES asymmetry.* An FR, NFR or REQ mention admits a line led by an unrecognized ID (`- PERF-1: see REQ-1`), and an RF or RNF mention does not. That is H171b's admission rule.
- *Length.* An ID's length is not capped (a 200,000-character line gives a 199,999-character ID in `ids`). Time stays linear: 200,000-character adversarial lines take under 3 ms.
- *Shapes that neither define nor block:* `FR-2a:`, `FR-2A:`, `PERF-1a:`, `PERF-1 -- text`, `PERF-1. text`, `*PERF-1*:`, `PERF-1—text` (no space) and a full-width colon.

**On the judge.** Its comment says it admits "a modal or an FR, NFR or REQ ID anywhere on the line". The engine's admission is narrower: it strips a calendar *May*
(`Released in May 2026`) and month enumerations, and a scenario step (`WHEN-1: the REQ-1 thing happens`) needs a modal. On those lines the judge reports an ID the engine does not.
That would surface as a false violation, never hide an engine error, so the result of 0 violations stands, and the frozen file is not edited.

Its `position` and `token` patterns are textual copies of the engine's, written at the same time by the same author. So "its own code" checks the wiring: line set, continuation,
fences, roles, deduplication, order, reason precedence and scores. It does not independently check the regex design. The freeze is evidenced by commit order (`b93aba4` before `3ec16c3`).


### Amendment H366-3 (2026-12-22): second review, namespaced IDs and reason

**Status: recorded after a second review of `171901b`, with every changed gate rerun.** It corrects the candidate to R1 as written, and it changes no rule,
prediction or gate.

**The review.** Six independent finders checked the diff line by line, removed behavior, cross-file callers, language and regex pitfalls, the harness wiring and
the project conventions. Each finding was then verified, and a seventh reviewer swept for gaps. Five finders found the same defect independently.

**Candidate defect: namespaced recognized IDs.** R1 counts an ID as unrecognized when its *family* is none of FR, NFR, REQ, R, RF and RNF. The candidate
tested only the start of the token, so a recognized family behind a hyphen-joined namespace (`VPC-REQ-01`, `SRS-RF-01`, `SPEC-12-FR-3`) counted as
unrecognized. The engine itself reads these as their families everywhere else: references.ts resolves them (H9, H171a), and I1.2 calls them identified.
- **Effect:** a fully cited feature read C1.3 `partial`, with advice to use the very families its IDs already used. The frozen judge carried a copy of the
  same pattern, so gate 3 could not see it.
- **Correction:** `unrecognizedDefiningId` (`src/core/line-start.ts`) and the judge's `recognized` pattern now also accept a recognized family after a
  hyphen-joined namespace at the end of the token (`-(?:FR|NFR|REQ|R|RF|RNF)-\d+(?:\.\d+)*$`).
- **Twins:** in `tests/precision-h366b.test.ts`, the twins of `b93aba4` stay unchanged in `tests/precision-h366.test.ts`.
- **Earlier fixtures:** the H9, H52b and H171a precision fixtures read C1.3 as B366 does again.

**Recorded limit: an uncited namespaced requirement.** Under R1 a namespaced recognized ID is no unrecognized ID. Under H217a R5 it is no C1.3 unit either,
because `definitionsOf` defines only an ID in the defining position. So an uncited `VPC-REQ-02` reads C1.3 as on B366, and that is still the false credit
of #366 for that form. A twin pins it. Making such IDs C1.3 units would be a new rule, so it is a follow-up.

**Judge.** The judge now also judges the params and the English text of the C1.3 reason, as `judgeScope`'s P1 did. The H366 judge zeroed those fields and
checked only the code. Its separator comment now matches its pattern ("a dash followed by a space or tab"). `tests/precision-h366b.test.ts` pins
`judgeC13`, `predictC13`, `check.judge` and `summarize().totalsLowered`; no test exercised them before.

**Reason text.** It said "Identifiers outside the recognized families on lines read as requirements". That was wrong for a heading with no modal, and for
`FR-AUTH-001`, which starts with a recognized family. It now reads "Identifiers in no recognized form (FR, NFR, REQ, R, RF or RNF and a number) on requirement
lines or headings: {{count}} (up to five shown: {{ids}}). Whether tasks reach them cannot be established; if they are requirements, use those IDs." The
Spanish text says the same. The code, its params and every status are unchanged, and `fixtures/golden/366.json` and `tests/i18n.test.ts` are re-pinned.

**Gates rerun on `b66ac08`** against B366 `081fa79`:

| Gate | Result |
|---|---|
| 1. Twins and checks | twins hold: the 44 twins of `b93aba4` and the 6 twins and judge tests of H366-3 pass; suite checks still pending on the owner's machine (H366-2) |
| 2. History | holds: `corpus:report` 0 of 36 observations and 0 of 220 metric groups changed; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,226 scopes (96 calibration and golden, 1,130 features of the 30 earlier roots), **0 violations** with the stricter reason checks, 0 invalid evidence |

**Power** is the same as in H366-1: C1.3 `supported` → `partial` in 47 scopes, 46 totals lowered, distinct totals 132 → 130. None of the earlier roots uses a
namespaced ID. The replay counts status moves only. Measured separately, 35 features (in 7 roots) of the earlier roots that were already `partial` change only their
reason, from `reason.signals-found` to `reason.unrecognized-requirements`.

**Limits found by this review, recorded:**
- *Success criteria and the builder.* The builder writes `- SC-00n: …` success criteria while its tasks cite FR IDs, so a draft with success criteria reads
  C1.3 `partial`. The change report and the builder's `definedIds` count `SC-` as a recognized family; H366 does not. Whether success criteria are C1.3
  units is the open product question of H366-1.
- *Spanish `puede`.* Spanish *puede* and *pueden* are modals and English *can* is not. So `SC-001: Los usuarios pueden …` blocks, while `SC-001: Users can …`
  does not. The H366-2 sentence "with *can* they do not" holds for English only.
- *Reason precedence.* Where a recognized requirement is uncited and an unrecognized ID exists, the reason names only the unrecognized IDs (R3).
- *B366 pin.* The B366 pin of `tests/precision-h366.test.ts` cannot fail for a target twin. B366 never emits the new reason, so a target "fails on B366"
  whatever B366's status. That every target reads `supported` on B366 was checked by hand, by the first reviewer and in this review.


### Amendment H366-4 (2026-12-22): independent review of H366-3

**Status: recorded after the independent review of `8bbc403`.** It changes no status, code, params, rule or gate. The H366-3 record is corrected below rather than edited in place.

**Review.** A reviewer on a different model from the author's reviewed `171901b..8bbc403` and approved it. There were no blocking findings and seven nits.
- **Head run of gates 2 and 3.** The reviewer reran them on `8bbc403` against `081fa79`, because `8bbc403` changed the English text the stricter judge compares. The results were the same as on `b66ac08`:
  - `corpus:report`: 0 of 36 observations and 0 of 220 metric groups changed.
  - `precision:replay synthetic`: no changed rows.
  - Judge: 1,226 scopes, 0 violations, 0 invalid evidence, 47 moves, 46 totals lowered, distinct totals 132 → 130.
- **The 35 reason-only changes** were reproduced: 81 features carry the new reason, and 46 of them moved.
- **The freeze holds.** `tests/precision-h366.test.ts` and the pre-registration above "Amendments" are unchanged.

**Correction to H366-3's status line.** H366-3 says it "changes no rule, prediction or gate". The judge's `recognized` pattern is P2's operative prediction, and it changed together with the candidate. It could not have been tuned to pass the gate:
- the frozen judge's run on `3ec16c3` and the reviewer's run on the head give identical per-scope results for all 1,226 scopes;
- none of the 30 earlier roots has a namespaced defining token.

The other judge edits only tighten it.

**Nits and how each is resolved:**
1. **Reason text.** The reason ended "use those IDs", which reads as the listed IDs. It now ends "use one of those forms" ("usa una de esas formas"). `fixtures/golden/366.json`, `tests/i18n.test.ts` and the message-code design are re-pinned.
2. **`totalsLowered` test.** It could not tell lowered from raised. It now has two lowered rows and one raised row.
3. **`check.judge`.** A no-op judge passed. A violating case must now reach `judgeC13` through the check.
4. **Untested judge branches.** Each now has a test: the `supported` branch's code and text, the baseline-reason branch, the status against the prediction, and the five-ID cap.
   - Each of these mutations now fails `tests/precision-h366b.test.ts`, and so do the three below (nine in all):
     - removing the end anchor of the namespace pattern, in the engine or the judge;
     - inverting `totalsLowered`.
5. **The `$` anchor.** `VPC-REQ-01-A-2` (a suffix after the family number) is no recognized form, so it blocks, although `references.ts` reads `REQ-01` in it. A twin pins this reading, and it is a recorded shape.
6. **The uncited-credit limit is wider than `VPC-REQ-02`.**
   - Any token ending in a recognized family and number behind a hyphen-joined prefix earns the B366 credit when uncited. That includes the one-letter family R: `SEC-R-1`, `PERF-1-REQ-2`, `US-1-R-2`. At `171901b` these read `partial`.
   - This is consistent with `references.ts`.
   - The "Effect" in H366-3 holds only for a feature that mixes plain and namespaced IDs. A feature with only namespaced IDs has no definitions, so it reads `partial` with `reason.signals-found` on B366 and on the head.
7. **The builder.** It writes `SC-` criteria only when the repository already numbers them. No builder golden output changed. The CHANGELOG now says so.

**Gate 1 on the new head.** The twins and the focused tests pass (51 pass, 0 fail, 2 skipped on the baseline-only pins). The suite checks are still pending on the owner's machine, to be recorded as Amendment H366-5.


### Amendment H366-5 (2026-12-22): gate 1 suite checks on the owner's machine

**Status: recorded after the owner's run.** It only records results and corrects the wording of H366-4. It changes no status, code, params, rule or gate.

**Environment:** macOS 27.2.1 arm64, Node.js v22.20.0, git 2.54.0 (Apple Git-157), Claude Code 2.1.311.

**What was run.** The head `6fc2192` does not contain `develop` `2dea8a8` (which includes #418). So the owner merged it locally with `develop`, with no conflicts. That merge, `883a71f`, was not pushed. `develop` alone was run as the reference.

| Tree | `npm run check` | `claude plugin test integrations/claude` |
|---|---|---|
| `develop` `2dea8a8` | exit 0: 1,282 tests, 1,230 pass, 0 fail, 52 skipped | exit 0: 31 pass, 0 fail |
| `6fc2192` + `develop` (`883a71f`) | exit 0: 1,299 tests, 1,246 pass, 0 fail, 53 skipped | exit 0: 31 pass, 0 fail |

**Gate 1 holds.** The two failures of the run's container (H366-2) do not occur on this machine. Both were environment-only:
- the git date format in `tests/directory-artifacts.test.ts`;
- the two Spanish-pane tests.

**The `dist` precondition.** The first run of `claude plugin test` failed on every tree (exit 1, 0 of 31). The hooks module did not load because `integrations/claude/dist` was missing (on the PR's tree) or stale (on `develop`), and `npm run check` does not build it. After `npm run package:claude`, all 31 tests passed on each tree. This is a gap in the procedure, not in H366, and the same happens on `develop`.

**Limits of this record:**
- The results are for the local merge with `develop`, not for the tree of `6fc2192` alone. That merge is the tree a merge of the PR into `develop` `2dea8a8` produces.
- It does not cover interactive host acceptance.

**Corrections to H366-4** (after the independent review of `6fc2192`, which approved it):
- **The mutation count in item 4.** "Each of these mutations …, and so do the three below (nine in all)" counts eight. The nine are:
  - the five branches of item 4;
  - the no-op `check.judge` of item 3;
  - the end anchor of the namespace pattern, in the engine and in the judge;
  - inverted `totalsLowered`.
  The reviewer verified all nine on an exported copy of `6fc2192`. All 22 mutations of its own set fail a test.
- **The head run.** The reviewer also reran gates 2 and 3 on `6fc2192` against `081fa79`, because `6fc2192` changed the English text again. The results were the same:
  - judge: 1,226 scopes, 0 violations, 0 invalid evidence, 47 moves, 46 totals lowered;
  - `precision:replay synthetic`: no changed rows and no regressions;
  - `corpus:report`: 0 of 36 observations and 0 of 220 metric groups changed.

### Amendment H366-6 (2026-12-22): why the pane tests failed in the run's container

**Status: a correction of the record after the independent review of `6a338a7`, which did not approve that head because of the first point below.** It changes no status, code, params, rule, gate or result.

**Corrections to H366-5:**
- **"Both were environment-only" is wrong for the two Spanish-pane tests.** The two failures of the run's container (H366-2) have different causes:
  - The git date format in `tests/directory-artifacts.test.ts` depends on the environment: the container's git 2.43.0 prints `+00:00` where the test expects `Z`.
  - The two Spanish-pane tests failed because of a stale expectation. `35c3647`, an ancestor of B366, made the pane render the severity as `aviso`, but `integrations/claude/tests/pane.test.ts` still expected `warning`. #418 (`59cb505`) corrected
    the test. So `6fc2192` alone fails these two on any machine, and they passed on the owner's machine because the merged tree contains #418. The reviewer changed only that word on the code of `6fc2192`: 28 pass, 0 fail.
- **The merged tree.** `883a71f` is the tree that a merge of `6fc2192` into `develop` `2dea8a8` produces. The commits of this pull request after `6fc2192` change only this document and `docs/precision-decisions.md`.

**Gate 1 still holds.** It was measured on the merge with `develop`, where both suites pass. H366-2 and the gate table called the pane failures unrelated to H366, which is right: they also fail on B366.
