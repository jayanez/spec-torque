# Pre-registered hypothesis H189: a reference defined outside the analyzed scope says where (#189)

Tracking: [#189](https://github.com/jayanez/spec-torque/issues/189). Method: [precision replay](precision-replay.md) (#39). Results go
to [precision decisions](precision-decisions.md). Wave plan: [#154](https://github.com/jayanez/spec-torque/issues/154) (the engine slot after H171b; H173 stopped at its gate 1 and its
re-frozen H173a comes after this one, before #188). Requested by #8 participants (sessions F and G, 0.3.1).

**Status: frozen on 2026-12-08, on baseline B189 and before the candidate exists.** Nothing in the sections
before [Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps the
result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0 (not part of the 0.3.2 pilot candidate). No model call is planned: every change is a
mechanical replacement that the judge checks against the documents, so no blind labeling is run.

## Baseline engine

**B189 = `develop` at the merge of PR #213 (#177; engine 0.1.28 since H171b, PR #199). SHA:
`7729904db24d0036597481dff495ca9f80d2a895`.** #213 changed only workbench strings since H171b's `8c5fc8a`, no engine code. A
docs-only H173 stop record that merges before the candidate changes no engine code either; it is recorded, and the comparator
stays B189. The candidate takes the next patch version, 0.1.29, and keeps it only if every gate holds.

## The gap

In a repository whose requirement IDs are global across features, a plan cites an ID that a sibling feature defines:

```text
specs/001-checkout/plan.md   - Reuse the rate limiter of FR-032.          <- analyzed (--feature specs/001-checkout)
specs/002-platform/spec.md   - FR-032: The system MUST limit requests.    <- not in the scope
```

B189 reports `I2.3.undefined-reference` ("Reference FR-032 has no definition in the supplied specs."), as for an ID that no
document defines. The reader cannot tell a mistyped reference from one that is defined elsewhere, and widening the scope to the
sibling changes the score of the feature under review.

## Policy

**H189.** Exactly:

- **R1, the out-of-scope definitions.** For an analysis of a *scope* of a work tree (one feature, the changed features, or requested
  paths, as the CLI, MCP, the workbench, Codex and the library hosts read it), the definitions outside the scope are the defining
  positions of the work tree's **active specification documents that the scope does not read**: the same definitions the analysis
  reads in a scope (`definitionsOf`: an admitted spec line or a spec heading, not a continuation, with an ID in defining position),
  computed by the same core function from the documents' text. The node layer lists them from the work-tree index (#176 discovery)
  and reads only those documents, under the read limits per document (1 MB; a larger document, or one that resolves outside the
  work tree, gives no definition). The core selection of a feature from a supplied set (`selectFeature`: GitHub mode and the
  in-browser workbench) computes the same from the set's other documents. An analysis of a whole set, or of a set supplied as
  text (MCP `set`, `/api/analyze`), has none.
- **R2, the finding.** Where B189 reports `I2.3.undefined-reference` for an ID, the candidate reports instead
  **`I2.3.defined-outside-scope`** (severity `warning`, params `id`, `path`, `line`) when that ID has an out-of-scope definition:
  "Reference `{{id}}` has no definition in this scope; it is defined outside it, at `{{path}}:{{line}}`." The location is the first
  out-of-scope definition by path (code-point order), then line. The finding stands on the same line, at the same position in the
  findings list, with the same evidence. An ID with no out-of-scope definition keeps `I2.3.undefined-reference`. The suggestion
  says what to do when the definition found is not the one meant (a feature that numbers its IDs on its own can share a number
  with a sibling): "If that is the requirement meant, include its specification in the scope or qualify the reference; otherwise
  correct the reference."
- **R3, no widening.** The scope read, scored and reported is B189's: artifacts, practices, dimensions, scores, decisions and
  traceability (an entry keeps `resolved: false`) are unchanged. Only the finding of R2 changes. The assessment ID also covers the
  out-of-scope definitions when there are any, so a workbench review goes stale when a sibling's definitions change.
- **R4, parity.** Every host that reads a work-tree scope gives the same findings for the same scope (CLI `analyze --feature`,
  MCP `analyze_specs`, the workbench's scoped assessment and the library hosts); EN and ES render the new code from
  `src/locales`.
- **Not changed.** What resolves a reference (the feature's own definitions and admitted spec lines), the qualifier exemption (H9),
  the change report (`readChanges` compares the two sides of one scope and reads no out-of-scope definition), every
  other practice, finding and limit.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** Both languages read the same definitions and render the same code. A whole-tree
read that holds the sibling still reports `I2.3.undefined-reference` (the sibling is in the scope, not outside it; I2.3 asks for one
feature there). When several features define the ID, only the first location is named. A definition in an archived document, a
fenced block, a plan or a task list is no definition, as in a scope.

## Predictions

Judged per feature by `scripts/precision/h189-judge.ts`, which reads the documents itself and checks each new location by its own
copy of the defining-position grammar.

1. **Historical and earlier controls.**
   a. The 716 historical predictions do not change (`npm run corpus:report -- --baseline <B189>`: 0 observations, 0 metric groups;
      each corpus case is read as a whole root, so it has no out-of-scope definition).
   b. The minimal pairs (`replay.ts synthetic`) change 0 rows (they are whole sets).
   c. Every earlier twin and test is unchanged (`npm run check`), except assertions on an assessment ID of a scoped read (listed in
      the decision).
2. **Isolation.** A feature whose B189 assessment has no `I2.3.undefined-reference` is identical in both engines (the assessment ID
   and creation time aside).
3. **Features with an undefined reference.** Only these differences:
   a. Artifacts, practices, dimensions, summary, decisions and traceability are identical.
   b. The findings lists have the same length; each candidate finding equals the B189 finding at its position, except that an
      `I2.3.undefined-reference` may become `I2.3.defined-outside-scope` with the same `id`, line and evidence.
   c. Each such location (`params.path`, `params.line`) is a line of an active specification document of the root that the
      feature's scope does not read, and that line defines `params.id` by the judge's grammar.
4. **Counts reported per set:** features with an undefined reference, features changed, findings replaced, IDs kept as undefined
   although the judge sees a defining line outside the scope (with their class), and locations that are not the first the judge
   sees.

## Twins

`fixtures/precision/h189-pairs.json`, 24 cases (12 EN/ES pairs; English `FR-`, Spanish `RF-`), each a small work tree with several features and a
scope. Each pins the complete findings (`code|path|line|params`) of the scope, read two ways: by the node layer (a temporary work
tree, `discoverWorkspace` with the scope) and by the core (`selectFeature` on the whole set). `baseline` records whether B189 meets
the case: every target is unmet, every control and limit met.

| Pair | Construct | What it pins |
|---|---|---|
| `sibling`, `heading`, `tasks`, `first-location` | target | an ID that a sibling defines (list item, heading, cited from tasks, defined by two siblings) is reported as defined outside, at the first location |
| `nowhere`, `mention-only`, `archived`, `fenced`, `plan-only` | control | an ID that no active spec defines outside the scope (only mentioned, archived, fenced, in a plan) stays undefined |
| `own`, `qualified` | control | an own definition resolves; a reference qualified by another `SPEC-<n>` reports nothing |
| `whole-tree` | limit | a read of the whole tree keeps `I2.3.undefined-reference` for a sibling's definition |

`tests/precision-h189.test.ts` also pins the judge's grammar and its checks, and `tests/parity.test.ts` checks that the CLI, MCP,
the workbench and the library hosts report the same findings for a feature scope with an out-of-scope definition.

## Gates (all must hold to land)

1. **Twins.** The candidate meets every twin both ways; B189 meets exactly the controls and limits; the judge on the twins finds 0
   violations; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass.
2. **History.** Predictions 1a and 1b: `npm run corpus:report -- --baseline <B189>` and `replay.ts synthetic --baseline <B189>` with
   zero changes.
3. **Roots.** On the [root set](#roots) the frozen judge finds **0 violations** of predictions 2 and 3, per feature. Features over the
   500-document limit and Markdown files over 1 MB are listed, not dropped. A root that cannot be read fails the gate.
4. **Evidence.** Every candidate evidence item (findings, practices, decisions, traceability) cites a line that exists at its path and
   starts with the cited text.

## Roots

The roots of H171b's gates, as H173 drew them: the 236 roots of its gate 3 and the 14 of its fresh set (250 roots,
`.spec-torque/precision/roots-h94/`, git-ignored, at their pinned commits; the folder of `umyunsang/UMMAYA`, which was never
fetched (Amendment H171b-2), is not a root), and the 17 H2c development roots
(`.spec-torque/precision/roots-h171-dev/`), reported separately. They were chosen for earlier hypotheses, not for this one. None is
substituted.

**Power check, before the candidate.** `h189-judge.ts power --baseline <B189> --roots <roots.json>` counts, with B189 only, the
features with an undefined reference and the references whose ID the judge sees defined outside the scope (counts only). It is
recorded in an amendment and decides nothing.

## Candidate

`src/core/types.ts`: `ArtifactSet` gains an optional `outside` list of definitions (`id`, `path`, `line`). `src/core/analyze.ts`
exports the function that lists a set's definitions (the `definitionsOf` reading), reports R2, and hashes `outside` into the
assessment ID when it is not empty. `src/core/artifacts.ts` `selectFeature` keeps a set's `outside` and adds the definitions of the
documents it leaves out. `src/node/workspace.ts` `discoverWorkspace` reads the active specification documents its scope leaves out
(R1). `src/locales/en.json` and `es.json` gain the code. `ENGINE_VERSION` 0.1.28 → 0.1.29 only if H189 lands (with the README
and `docs/rubric.md` engine badges, `docs/architecture.md`, `docs/es.md` and `CHANGELOG.md`); otherwise the candidate is reverted.

## Replay

```sh
npx tsx --test tests/precision-h189.test.ts
SPECTORQUE_H189_BASELINE=1 npx tsx --test tests/precision-h189.test.ts   # on B189
node --import tsx scripts/precision/replay.ts synthetic --baseline <B189> --candidate <candidate>
npm run corpus:report -- --baseline <B189>
node --import tsx scripts/precision/h189-judge.ts scan --baseline <B189> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
claude plugin test integrations/claude
```

## Stop rules

- A gate that fails stops H189: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted, `ENGINE_VERSION`
  stays 0.1.28, and a docs-only record is proposed.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a dated
  amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H189-1 (2026-12-08): power check, the run and two candidate deviations

**Status: recorded after the gates ran on the candidate `288ca4f`.** It changes no rule, prediction or gate.

**Freeze.** Frozen in `769d265` on B189 = `7729904`. H173 stopped at its gate 1, so the draft's range twins (which needed H173) were
dropped before the freeze; 24 twins remain. The folder of `umyunsang/UMMAYA` in `roots-h94/` holds no fetched commit (Amendment H171b-2)
and is not a root, so the root set is 250 roots.

**Power check** (`h189-judge.ts power --baseline 7729904`, B189 only; started at the freeze, while the candidate was being written; its
counts depend on B189 alone): 250 roots, 11,750 features, 273 features with an `I2.3.undefined-reference`, 3,268 such references, **1,203**
of them with an ID the judge sees defined outside the scope. Development roots: 210 features, 11 with one, 26 references, 15 defined
outside.

**Candidate.** `bc6a0ab` (engine 0.1.29), then the review fixes `b29583b` and `288ca4f`, which the gates below ran on:
- `b29583b` (independent engine review, silent-failure review): the node layer classified outside documents without the work tree's
  discovery options, so a definition under a folder declared in `.spectorque.json` (`specs.folders`) was missed by the CLI, MCP and the
  workbench but found by `selectFeature`. Fixed (`classifyArtifact(…, workspace)`), with a test; a document gone at any step of its read
  is skipped like one gone since indexing; outside IDs are compared upper-cased; the Spanish text says `alcance`, as the catalog does.
- `288ca4f` (`/simplify`): one bounded read (`boundedRead`, `SIZE_LIMIT`) for scope and outside documents; outside documents keep only
  their definitions as they are read; CLI and MCP discovery do not read outside documents (`outside: false`); `analyze` alone orders
  outside lists.

**Deviations from the frozen [Candidate](#candidate) section** (no rule, prediction or gate changes): `selectFeature` moved from
`src/core/artifacts.ts` to `src/core/analyze.ts`, because the definitions it lists are read by `analyze.ts`, which imports
`artifacts.ts` (an import cycle otherwise); `core.ts` and `integration.ts` still export it. `DiscoveryScope` and `ScopeRequest` gain an
optional `outside` (default on) so that discovery reads no outside document.

**Gates.**

| Gate | Result |
|---|---|
| 1. Twins | holds: the candidate meets 24 of 24 both ways (node layer and core); B189 meets exactly the 16 controls and limits and fails the 8 targets (`SPECTORQUE_H189_BASELINE=1` on a `7729904` worktree); the judge's own tests pass; the parity case (CLI, MCP, the bound workspace, `selectFeature` on a whole set, the workbench's `/api/workspace`) agrees; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` (25 pass) pass |
| 2. History | holds: `corpus:report -- --baseline 7729904` 0 of 36 observations and 0 of 220 metric groups changed; `replay.ts synthetic` 0 changed rows, 0 regressions (the two `fence-indented-four` oracle disagreements are B189's, as recorded in H176) |
| 3. Roots | holds: 250 roots, 11,750 features (none over the limits), **0 violations**; 273 features with an undefined reference, 196 changed, **870** references replaced by `I2.3.defined-outside-scope` in 39 roots (277, 226 and 116 in the three largest). Development roots: 210 features, 10 changed, 15 replaced, 0 violations |
| 4. Evidence | holds: 0 invalid evidence items in the candidate |

**Counts of prediction 4.** 333 undefined references stay undefined although the judge's grammar sees a defining line outside (3 roots:
266, 40, 27): every one is an `R-` ID on a modal-less spec line (`- **R-09 (the cold-stage mutant)**: tested at…`), which the engine does
not admit as a requirement line and so does not read as a definition in a scope either. 9 locations are not the first the judge sees: 8
whose first judge line is an `R-` risk item without a modal (`- **R-2 (MEDIUM)**: …`) and 1 whose first judge line is an indented
continuation (`     FR-021 specifies …`); in each the engine names its first admitted definition.

**Cost.** On a synthetic work tree of 3,000 features, `analyze --feature` takes 0.86 s instead of 0.53 s (the outside read is linear in
the number of active specifications outside the scope).

**Rebase before the PR.** `develop` moved to `1cd9797` after the run: the H173 stop record and the revert of its candidate (#219), and the
#188 recognized-markers label (#215, presentation only). Between B189 and `1cd9797` no engine file changed (`src/core/analyze.ts`,
`src/core/artifacts.ts`, `src/node/` are identical), so the comparator stays B189, as the frozen [Baseline engine](#baseline-engine) section
states for a docs-only H173 record. The stopped H173's twin expectations were gated on engine 0.1.28 and would run (and fail) on any
other version; they now run only with `SPECTORQUE_H173_TESTS=1`. Its B173 pin (`SPECTORQUE_H173_BASELINE=1`) passes on the H189 engine.
On the rebased branch `npm run check` (632 tests: 622 pass, 10 skipped, 0 fail), `npm run package:integrations` and
`claude plugin test integrations/claude` pass. The rebase rewrote the commit IDs this page cites before it: freeze `769d265` → `21b0f8f`, candidate `bc6a0ab` →
`a0aff32`, review fixes `b29583b` → `71fbf23` and `288ca4f` → `c0a2c2e` (same changes, on the merged `develop` above). The gates ran on
`288ca4f`.
