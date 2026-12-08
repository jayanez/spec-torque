# Pre-registered hypothesis H188: project decision markers count as open decisions (#188)

Tracking: [#188](https://github.com/jayanez/spec-torque/issues/188). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot after #173 and #189). Found in the #8 pilot (sessions F
and G, then I, 0.3.1). Part 1 of #188 (PR #215) relabelled the count as recognized markers on every surface, with no engine
change; this hypothesis is part 2.

**Status: frozen on 2026-12-08, on baseline B188 and before the candidate exists** (the candidate's files are not in the
repository at this commit; the twins, the root builder and the judge are). Measured on 2026-12-08: **fails gate 4 under the
frozen judge; the candidate is reverted and H188 stops** ([decision](precision-decisions.md#h188-project-decision-markers-and-headings--fails-gate-4-reverted-and-stopped-owner-decides)). Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps the
result of the frozen harness.

Scope bounds: `develop` only. No model call is authorized for H188, so no blind labeling is run; every change must be
predicted below (or the gate fails).

## Baseline engine

**B188 = `develop` at `a4e68ac`** (merge of #231, H173b; #199, #173 and #189 are in it; engine 0.1.30). The candidate takes
the next patch version, 0.1.31, and keeps it only if every gate holds.

## The gap

Only `NEEDS CLARIFICATION` and `PENDIENTE DE ACLARAR` lines become open decisions (`analyze.ts`, `decisions`; E1.1 and P2.5
patterns). Repositories record open decisions in their own conventions. Two pilot shapes, both reported as **0 open
decisions** while the owner still had a decision to make:

```md
## Decisions
- D-01: CSV is the only format.
- **Open for the owner:** whether the export MUST include archived accounts.   <- I1.2 missing identifier (B188)
- OD-01: Should exports be limited to 10,000 rows?                              <- I1.2 missing identifier (B188)
- OD-02: The owner MUST choose the retention period quickly.                    <- I1.2, E1.2 unbounded wording (B188)
```

(Reconstructed from the session reports: the participants' specifications were not shared.) Each such line has a modal
(`MUST`, `Should`), so it is a requirement line; it has no requirement ID, so I1.2 reports it, and the line rules (E1.2, E1.3,
E2.1, opposite obligations) run on it.

## How decisions feed the engine (B188)

Read from `analyze.ts` and `catalog.ts`, not assumed:
- `decisions` lists every line of line scope `all` (specs, plans, tasks; never instruction files, `research.md`, checklists or
  quickstarts) that contains `NEEDS CLARIFICATION` or `PENDIENTE DE ACLARAR`, case-insensitive, fenced lines included.
- A marked line can still be a requirement line: the line rules run on it (E1.2 strips the marker first), and I1.2 reports it
  when it has no ID. It is never a pattern hit except for E1.1 and P2.5, whose patterns name the markers.
- `.spectorque.json` is read in work-tree mode only (`src/node/scope.ts`); `specs` rejects unknown keys (H176), so a
  configuration with `specs.decisions` is an error at B188. GitHub mode reads no configuration.

## Policy

**H188.** Exactly:

- **R1, configuration.** `.spectorque.json` accepts `specs.decisions`, an object with two optional lists: `markers` and
  `headings`, each at most 20 strings of 1 to 100 characters without line breaks. Any other key inside `specs.decisions`, or
  another shape, is a `config` error that names the field (key names are counted, not repeated, as for `specs`). An empty or
  absent object is no configuration. GitHub mode still reads none.
- **R2, marker lines.** In a document of line scope `all`, an unfenced line that is not a heading is a *decision line* when its
  text, after leading whitespace, an optional list marker (`-`, `*`, `+`, `1.`, `1)`) and optional emphasis (`**`, `__`, `*`,
  `_`), starts with a configured marker, compared case-insensitively. When the marker ends in a letter or digit, the next
  character must not be one (`Open for the owner` does not match `Open for the ownership`; `OD-` matches `OD-01`).
- **R3, heading sections.** A Markdown heading (`#` to `######`) whose text, without emphasis and a trailing colon, equals a
  configured heading case-insensitively opens a section; every non-blank, unfenced, non-heading line until the next heading of
  the same or a higher level is a decision line (a deeper heading stays inside the section). Same line scope as R2.
- **R4, what a decision line is.** A decision line is listed in `decisions` (in document and line order, with the marker lines
  of B188; a line is listed once) and is no requirement line: no line rule runs on it, and it leaves every spec ratio (E1.2,
  E1.4, E2.1, I1.2, I2.2) and the opposite-obligation pairing. Like a marked line, it is a pattern hit only for E1.1 and P2.5,
  and for those two it is a hit whatever its wording; it is no context for P2.1 and C1.1 and no C1.2 evidence. The identifier
  machinery is unchanged: an ID defined on a decision line is still a definition (duplicates, resolution, the namespaces of
  the feature's own spec), so no reference becomes undefined, and none is resolved, because a line is a decision.
- **R5, where the configuration travels.** The index reads it with `specs.folders`; the artifact set carries it to the
  engine, so every host and the CLI apply it through the shared scope reader, and an archived engine replays it from the set.
  The assessment revision covers it when it is non-empty; without it the revision is unchanged.
- **R6, presentation.** The empty states of part 1 name the configured markers as recognized too (EN/ES). Clarification
  (`clarify.ts`) declines a decision line as it declines a marked one (`unsupported`).
- **Not changed.** Without `specs.decisions` every output is byte-identical to B188 apart from `engineVersion`. Marker
  detection of `NEEDS CLARIFICATION` / `PENDIENTE DE ACLARAR`, the change report and discovery are unchanged.

## Predictions

1. **History and controls.** The 716 historical predictions are unchanged and `replay.ts synthetic` changes 0 rows (no corpus
   set carries a decision configuration). Every earlier twin and test is unchanged.
2. **Twins.** `tests/precision-h188.test.ts` (EN/ES, both pilot shapes) fails on B188 and passes on the candidate, apart from
   its B188 controls. Its cases: configured markers and a heading section count as decisions; those lines get no I1.2 or other
   requirement finding while a near-miss line still does; without configuration the same lines are requirements and no
   decision; E1.1 and P2.5 go `missing`→`partial` with evidence on decision lines only; markers do not match headings, fenced
   lines, `research.md` or `AGENTS.md`; a section ends at the next heading of the same or a higher level; `NEEDS
   CLARIFICATION` lines stay decisions; the CLI applies the configuration (JSON and summary); an empty configuration keeps
   the revision; invalid configuration names the field.
3. **Earlier roots, no configuration.** Per feature, the candidate's assessment equals B188's except `engineVersion`.
4. **Earlier roots, synthetic configuration** (`markers: ["OD-", "Open for the owner", "DP-", "Pendiente del responsable"]`,
   `headings: ["Open questions", "Open for the owner", "Preguntas abiertas", "Decisiones pendientes"]`, attached to each
   feature's set). The judge computes the decision lines with its own reading of R2 and R3, then per feature:
   a. Added decisions are exactly the decision lines that B188 did not list; no decision is removed.
   b. A removed finding lies on a decision line, or is an `I2.3.opposite-obligations` error whose cited earlier line is a
      decision line. An added finding is only an `I2.3.opposite-obligations` error on a line whose B188 finding cited a
      decision line. No `I2.3.undefined-reference` is added.
   c. E1.1 and P2.5: no status goes down; every new evidence item lies on a decision line; evidence leaves only from a full
      list (the lists keep 4 items). The spec ratios (E1.2, E1.4, E2.1, I1.2, I2.2) and the actor practices (P2.1, C1.1) change
      only in a feature that has a decision line. Every other practice: evidence items leave only from decision lines, evidence
      is added only to fill the places they leave (a list keeps 4 items), and a status changes only when an item leaves a
      decision line. Status changes are listed with their direction.
   d. Traceability is unchanged.
   e. A dimension score changes only in a dimension with a changed practice; changes are listed.
   f. A feature with no decision line is identical to B188 in every output (it is a case of a).
5. **Evidence.** Every evidence item of the candidate cites a line that exists at its path and starts with the cited text.

## Gates (all must hold to land)

1. **Twins.** The candidate meets every case of prediction 2 and B188 fails the target cases; `npm run check`,
   `npm run package:integrations` and `claude plugin test integrations/claude` pass.
2. **History.** `npm run corpus:report -- --baseline <B188>`: 0 observations and 0 metric groups changed. `replay.ts synthetic
   --baseline <B188>`: 0 rows changed.
3. **Roots without configuration.** 0 differences (prediction 3).
4. **Roots with the synthetic configuration.** 0 violations of predictions 4 and 5. The count of decision lines per root is
   listed for the owner; a root with none is listed, not dropped.

## Roots

The distinct repositories of the earlier Spec Kit sets `h6`, `h6a`, `h6a-2`, `h7` and `h7-2`
(`fixtures/precision/*-sources.json`, 30 of them), each at its pinned commit, fetched shallow by
`scripts/precision/h188-roots.ts` into the git-ignored `.spec-torque/precision/roots-h188/` (the same set as H176 and H187, built
anew because the earlier checkout is not kept). They were chosen for H6/H7, not for this change. A root that cannot be fetched is
listed, never substituted; the run reports the roots it read. The synthetic configuration is the judge's `SYNTHETIC` constant
(`scripts/precision/h188-judge.ts`), the one of prediction 4.

## Candidate

Linear per line: one pass for heading sections and one prefix test per configured marker (at most 20) on each line, no
backtracking pattern built from repository text (markers are compared as strings, never compiled to regular expressions).
`ENGINE_VERSION` patch bump only if H188 lands (with the README engine badge, `docs/architecture.md`, `docs/es.md` and
`CHANGELOG.md`); otherwise the candidate is reverted.

## Replay

```sh
npx tsx --test tests/precision-h188.test.ts
node --import tsx scripts/precision/replay.ts synthetic --baseline <B188> --candidate <candidate>
npm run corpus:report -- --baseline <B188>
node --import tsx scripts/precision/h188-roots.ts
node --import tsx scripts/precision/h188-judge.ts --baseline <B188> --candidate <candidate> --roots .spec-torque/precision/h188-roots.json [--out <file>]
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H188: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays, a docs-only change carries the stop record and #188 stays open for the owner. Part 1 (PR #215) stands
  on its own.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a
  dated amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H188-1 (2026-12-08): the harness before gate 3, the run, and the stop

**Status: recorded after gates 1 to 4 ran.** It changes no rule, prediction or gate.

**Before the replay ran** (candidate `a9dfe4d`, reviewed before any root was read), three independent reviews of the candidate and
the harness found, and `31362f1` fixed:
- *Candidate.* A configured marker or heading written with the markup the reader strips (`**Decision:**`, `- OD-`, `## Open
  questions`, `Open questions:`) could never match and said nothing; such entries are now a `config` error that names the field
  (R1, stricter, no rule of R2/R3 moves). `analyze <file>` on a file that is not an indexed document dropped the work tree's
  configuration. The marker's word boundary read UTF-16 units, so an astral letter or a combining mark did not continue a word.
- *Judge.* Its entry guard compared an encoded URL with a raw path and could exit 0 without running; a run that compared nothing
  passed; and its boundary reading had the candidate's UTF-16 limits.

**The run** (judge as of `31362f1`, candidate `31362f1`, B188 `a4e68ac`, the 30 roots of `h188-roots.json`):

| Check | Result |
|---|---|
| Gate 1, twins | when written, 16 of the first 18 twins were red on B188 and the 2 controls green (the 2 identifier twins added at freezing were not run on B188); on the candidate 28/28 twins (8 of them added by the reviews) and 8 matcher and parser unit tests pass; `npm run check`, `package:integrations` and the plugin test pass |
| Gate 2, history | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed (`corpus:report`); `replay.ts synthetic` 0 rows changed (`regressions` and `changedRows` empty); measured at `e225aaf` and again at `31362f1` |
| Gate 3, roots without configuration | holds: 1,130 features, 0 differences from B188 apart from `engineVersion` |
| Gate 4, roots with the synthetic configuration | **fails: 40 violations**, all of one kind |

On the synthetic configuration the judge read 284 decision lines in 26 of the 1,130 features (4 roots). The candidate lists exactly
those 284 as new decisions and removes none (4a); it removes 30 findings, every one on a decision line (4b); no practice status,
no traceability entry and no dimension score changes (4c to 4e); 0 invalid evidence. The 40 violations are all `4c: E1.1 (or P2.5)
evidence dropped from a list that was not full`, 20 features × 2 practices, in 2 roots.

**Why it fails.** Two defects, one in the judge's reading of the prediction and one in the candidate:
1. *Judge.* Prediction 4c says E1.1 and P2.5 evidence leaves only from a full list (4 items). The judge tested fullness on the
   baseline's list; the engine keeps `hits.slice(0, 4)` of the *candidate's* hits, so decision lines that fill the list push
   baseline items out of a list that was not full before. This is a truncation, not a loss, and the prediction's own words allow
   it (the lists keep 4 items), but the frozen judge does not.
2. *Candidate.* With the fullness test moved to the candidate's list, **22 of the 40 remain** (11 features × 2 practices), and
   they are real: the heading rule of the hits filter (the `!next.decision` mirror of the marked-line exclusion) stops counting a
   heading that matches the E1.1/P2.5 pattern (`## Open questions`) when the lines under it are decision lines. The heading was
   evidence before and is dropped, which prediction 4c does not allow. That diagnostic was run with a scratch copy of the judge
   and is not a gate.

**Decision.** Stop, per the stop rules: the candidate is reverted, `ENGINE_VERSION` stays 0.1.30, and part 1 (#215) stands. The
candidate, with its unit tests and the review fixes, is kept at `claude/188-decision-markers-engine` (`31362f1`). Not changed here:
the rules of R1 to R6, the predictions and the gates. A follow-up **H188a**, if the owner wants it, would: (a) state 4c's cap rule on
the candidate's list; (b) keep a heading hit for E1.1 and P2.5 when the lines under it are decision lines (drop `!next.decision`
for those two practices), and say so in R4; (c) record as limits what the reviews found and the frozen rules keep: a decision section
lists every non-blank line, table rules and bare list markers included; an empty ATX heading (`##` with no text) and setext
headings do not end a section; a checklist item (`- [ ] OD-01`) does not start with the marker; a heading preceded by a no-break
space does not open a section; a requirement heading above decision lines still counts as an identified unit in I1.2 and I2.2; and R6's clause on clarification holds vacuously, because a decision line carries no E1.2 finding to
anchor a question on.
