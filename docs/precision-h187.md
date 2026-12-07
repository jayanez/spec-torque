# Pre-registered hypothesis H187: Spec Kit contracts and research are read with the feature (#187)

Tracking: [#187](https://github.com/jayanez/spec-torque/issues/187). Method: [precision replay](precision-replay.md)
(#39). Results go to [precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154) (engine slot 1, before #176). Found in the #8 pilot (sessions F and
G, 0.3.1). Generic Markdown discovery and the full "not analyzed" notice are #176 and are not part of it.

**Status: frozen on 2026-12-03, on baseline B187 and before the candidate exists.** Measured on 2026-12-03: **holds; lands in engine 0.1.26** ([decision](precision-decisions.md#h187-spec-kit-contracts-and-research-are-read-with-the-feature--holds-lands-in-engine-0126)). Nothing in the sections before
[Amendments](#amendments) is changed after the candidate is built. Later facts go in dated amendments; a gate's row keeps
the result of the frozen harness.

Scope bounds: `develop` only, for 0.4.0 (no 0.3.2 backport). No model call is authorized for H187, so no blind labeling is
run; every change must be predicted below (or the gate fails).

## Baseline engine

**B187 = `develop` at `ef275c8059881a1e7c70d1738f5ff9f4a52f11e6`** (merge of #185, engine 0.1.25). The candidate takes the
next patch version, 0.1.26, and keeps it only if every gate holds.

## The gap

Spec Kit's `/speckit.plan` writes, next to `plan.md`, a Phase 0 `research.md` and Phase 1 `data-model.md`, `quickstart.md` and
`contracts/` (one file per interface or record). Engine 0.1.25 indexes `data-model.md` and `quickstart.md` by path (role
`context`), but in a work tree a file under `contracts/` is indexed only when its **file name** contains a name word (`spec`,
`plan`, `task`, `design`, …), and then takes the role that word gives it (`contracts/api-spec.md` is a spec, `contracts/tasks-api.md`
a task list); `contracts/record.md` and `research.md` are not read at all. In GitHub mode the full path is matched, so every
Markdown file under `specs/` is already read there, with the same name-derived roles. The issue's reproduction:

```md
specs/001-x/spec.md               FR-001: The system MUST record event 1.
specs/001-x/plan.md               Use FR-001.
specs/001-x/contracts/record.md   The record MUST state the cost basis.   <- not read (0.1.25)
specs/001-x/research.md           The record MUST hold the basis.         <- not read (0.1.25)
```

`analyze --path specs/001-x/contracts` reads only the root instruction files and does not say that nothing there is analyzed.

## How the companion roles feed the practices (B187)

Read from `analyze.ts` and `catalog.ts`, not assumed:
- A practice reads the lines of documents whose role is in its `roles`. C2.4 (*Data models and evolution*) reads **plan**
  lines only; E1.2, E1.4, E2.1, I1.2 and I2.2 take their ratio over **spec** requirement lines only. A `context` document
  (`data-model.md`, `quickstart.md`, a checklist) therefore never supplies C2.4 or E1.2 evidence; it feeds only the practices
  whose roles include `context` (E1.1, I1.3, I2.1, I3.1 and the other all-role practices).
- Independently of role, a line with a normative modal or an `FR`/`NFR`/`REQ` ID in a document of line scope `all` is a
  requirement line: the line rules (E1.2 `unbounded-wording`, E1.3, E2.1, opposite obligations) run on it, and its
  `NEEDS CLARIFICATION` markers are open decisions. Line scope `validation` (quickstart, H6a) and `context` (checklists, H7a)
  remove a document from those rules.
- Evidence always cites a document and a line (CONSTITUTION §3): to supply C2.4 evidence a contract must have a role C2.4 reads.

## Policy

**H187.** Exactly:

- **R1, discovery.** In both modes, a Spec Kit feature's `specs/<NNN-name>/research.md` and every Markdown file at any depth
  under `specs/<NNN-name>/contracts/` are discovery candidates (the same `specs/\d{3}-…/` anchor as `data-model.md` and
  `quickstart.md`, so `.specify/specs/` features too). Template folders and command prompts stay excluded (H92a, H153). Nothing
  else is added; generic Markdown discovery is #176.
- **R2, contracts are plan documents.** Every document under `specs/<NNN-name>/contracts/` has role `plan`, whatever its file
  name, decided by path before the name rules (as checklists are). Spec Kit generates them in the plan's Phase 1 ("Design &
  Contracts"); the plan-role practices cite them: C2.4, C2.1, C1.2, I2.4, I3.2, and their ID references count for I2.3, C1.3,
  C2.3 and traceability as any plan line's do. Line scope `all`: their requirement lines get the line rules and their markers
  are open decisions, as in `plan.md`. **They count toward the score through the plan-role practices and never toward the spec
  ratios** (E1.2, E1.4, E2.1, I1.2, I2.2 stay a measure of the spec's own requirements; a bound stated only in a contract does
  not make E1.2 `supported`).
- **R3, research is context evidence only.** `specs/<NNN-name>/research.md` has role `context` by path and line scope `context`
  (as H7a checklists): its lines are never requirement lines or open decisions (it records decisions already taken and the
  clarifications it resolves), and they count like any context document's for the all-role practices. **It counts toward the
  score only through those practices.**
- **R4, a requested path that is not analyzed says so.** An explicit `--path` (CLI, MCP `paths`, a host folder scope, a change
  report's paths) under which no document is indexed fails with `<path> holds no analyzed document.` instead of reading the
  ancestor instruction files alone. Template folders and command prompts keep their own reason (H92a, H153). The implicit
  focus folder (a subfolder working directory) is not affected. The full notice, which names why a document is not analyzed,
  is #176.
- **Not changed.** `data-model.md` and `quickstart.md` keep their roles and scopes (`data-model.md` still supplies no C2.4
  evidence: a recorded limit and a separate hypothesis). Feature selection (`listFeatures`, `hasFeature`) is unchanged: a
  feature still needs a spec-role document; contracts and research only add to a feature's document count. The GitHub source's
  folder argument keeps its behaviour (no R4 notice there; #176).

## Predictions

Judged per feature by `scripts/precision/h187-judge.ts` (work-tree mode, both engines over the same committed Markdown). A
*companion* is a document R1 adds or R2/R3 reclassifies: a path under `specs/<NNN-name>/contracts/` or a
`specs/<NNN-name>/research.md`. A feature is **name-free** when no companion of it is a candidate in B187's work-tree mode
(every companion is new), and **renamed** otherwise.

1. **History and controls.** The 716 historical predictions are unchanged (the corpus has no `contracts/` or `research.md`
   file, so this says nothing about the change). `replay.ts synthetic` changes 0 rows. Every earlier twin and test is unchanged.
2. **Twins.** `tests/precision-h187.test.ts` (EN/ES, the issue's reproduction among them) fails on B187 and passes on the
   candidate. Its cases: the companions are read with the feature (`--feature`) and under `--path …/contracts`; a contract named
   `api-spec.md`/`especificacion-api.md` is a plan document, not a spec; a contract line with data-model vocabulary is C2.4
   evidence cited at its path and line, against a contract without it (C2.4 stays `missing`); a bound in a contract does not move
   E1.2; a modal line and a `NEEDS CLARIFICATION` marker in `research.md` are no requirement and no decision, against the same lines
   in `data-model.md` (finding and decision stay); `--path` naming a folder with no indexed document fails with the R4 reason,
   naming a template folder keeps the H92a reason; work-tree and GitHub modes discover the same companions; `listFeatures` and
   `hasFeature` are unchanged by companions.
3. **Feature list.** No feature is added. A feature leaves the list only if every active spec-role document it had in B187 is a
   companion. A remaining feature's document count grows by its new companions and by nothing else.
4. **Artifacts.** Per common feature: no document is removed; the added documents are exactly its new companions; a renamed
   companion's role becomes `plan` (contracts) or `context` (research); every other document is identical.
5. **Name-free features.** Spec-role lines are unchanged, so:
   a. Every practice whose roles are `spec` only is identical (status, evidence, reason).
   b. No practice status goes down. A status changes only `missing`→`partial`, or `unknown`→`missing`/`partial` for a plan-role or
      companion practice in a feature with no plan document in B187 (R2 adds the role); every new evidence item of a practice is
      on a companion line.
   c. Findings are compared by code, path, line and parameters (finding IDs carry an ordinal). An added finding is on a contract
      line, or is an `I2.3.opposite-obligations` error that cites a contract line. A finding is removed only if it is an
      `I2.3.opposite-obligations` error and an added one on the same line cites a contract line (a contract line stating the same
      obligation became the nearest earlier one).
   d. No decision is removed; an added decision is on a contract line.
   e. Every B187 traceability entry is kept; an added entry starts on a contract line.
   f. No dimension score and no total goes down (a score may go from not assessed to assessed).
6. **Renamed features.** Every change is listed by class. A finding, decision or traceability entry that is removed or added lies
   on a companion line, except `I2.3.opposite-obligations` and `I2.3.undefined-reference` findings and traceability entries whose
   resolution changes, which require a companion of the feature to hold an obligation modal or a requirement ID. Practice changes
   are listed; no gate depends on their direction.
7. **Evidence.** Every evidence item of the candidate (findings, practices, decisions) cites a line that exists at its path and
   starts with the cited text.

## Gates (all must hold to land)

1. **Twins.** The candidate meets every case of prediction 2 and B187 fails the target cases; `npm run check` and
   `npm run package:integrations` pass.
2. **History.** `npm run corpus:report -- --baseline <B187>`: 0 observations and 0 metric groups changed. `replay.ts synthetic
   --baseline <B187>`: 0 rows changed.
3. **Earlier Spec Kit roots.** On the [root set](#roots) the judge finds **0 violations** of predictions 3 to 7. A feature
   over the 500-document limit is listed, not dropped.

## Roots

The 30 distinct repositories of the earlier Spec Kit sets `h6`, `h6a`, `h6a-2`, `h7` and `h7-2` (`fixtures/precision/*-sources.json`),
each at its pinned commit, fetched shallow into the git-ignored `.spec-torque/precision/roots-h187/`. They were chosen for
H6/H7 (quickstarts and checklists), not for this change, and are earlier roots, not a fresh set. A root that cannot be fetched
is listed, never substituted. No fresh set and no blind labels are run (no model call authorized); the new C2.4 evidence is
counted and listed for the owner.

## Candidate

Linear: two anchored path patterns and one more role branch; R4 is one pass over the index per requested path.
`ENGINE_VERSION` 0.1.25 → 0.1.26 only if H187 lands (with the README engine badge, `docs/architecture.md`, `docs/es.md` and
`CHANGELOG.md`); otherwise the candidate is reverted and the engine stays 0.1.25.

## Replay

```sh
npx tsx --test tests/precision-h187.test.ts
node --import tsx scripts/precision/replay.ts synthetic --baseline <B187> --candidate <candidate>
npm run corpus:report -- --baseline <B187>
node --import tsx scripts/precision/h187-judge.ts --baseline <B187> --candidate <candidate> --roots <roots.json> [--out <file>]
npm run check
npm run package:integrations
```

## Stop rules

- A gate that fails stops H187: it is recorded in [precision decisions](precision-decisions.md), the candidate is reverted,
  `ENGINE_VERSION` stays 0.1.25, a docs-only change carries the stop record and #187 stays open for the owner.
- No rule, prediction or gate is changed after the candidate exists. A harness defect found after a gate has run is fixed in a
  dated amendment that reports both runs; the gate row keeps the frozen harness's result.

## Amendments

### Amendment H187-1 (2026-12-03): roots, judge and twins, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule, prediction or gate.

**Roots.** The 30 repositories were shallow-fetched at their pinned commits into `.spec-torque/precision/roots-h187/`; none
failed, none was substituted. Counted from paths only (no file content read): 743 Markdown files under a feature's `contracts/`
and 541 feature `research.md` files outside template folders, in 19 of the 30 roots.

**Judge** (`scripts/precision/h187-judge.ts`, committed with this amendment). Run with B187 on both arms: 30 roots, 1,126
features with a spec (1,098 name-free, 28 renamed), 0 changed, 0 violations, 0 invalid evidence.

**Twins** (`tests/precision-h187.test.ts`, 16 cases, 8 per language). On B187 all 16 fail, each at the assertion the policy
changes (roles, discovery, C2.4 evidence, research read, the R4 reason, feature counts); their opposite-outcome controls (C2.4
`missing` without vocabulary, E1.2 unmoved, the template reason, name rules outside feature folders) are assertions inside them.

### Amendment H187-2 (2026-12-03): judge defects found by the branch review, after gate 3

**Status: recorded after gate 3 ran with the frozen judge.** It changes no rule, prediction or gate; the gate row keeps the
frozen judge's result.

The silent-failure and independent reviews found harness defects that could hide a violation, none of which fired:
- an unreadable root was listed but did not fail the run, and an empty run passed;
- prediction 4 took a new companion's expected feature from the candidate's own classification instead of its path;
- practices and dimensions were compared one way only (a practice missing from the candidate would not be reported);
- prediction 7 did not check traceability evidence.

Fixed in `9818c3d`. **Both runs** on the 30 roots, baseline B187:

| Run | Candidate | Roots | Features | Changed | Violations | Invalid evidence |
|---|---|---|---|---|---|---|
| Frozen judge (`d2a682f`) | `11f9ffb` | 30 | 1,126 | 631 | 0 | 0 |
| Fixed judge (`9818c3d`) | `9818c3d` (with the review fixes) | 30 | 1,126 | 631 | 0 | 0 |

The totals are identical. The review fixes in `6dd213b` and `1c8a777` change path scopes, the change report and the Claude
pane, not any assessment; `1c8a777` against `9818c3d` analyzes every feature identically.
