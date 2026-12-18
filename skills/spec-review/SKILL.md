---
name: spec-review
description: Review software specifications, plans and tasks for spec-driven development (SDD), in English or Spanish. Use for a qualitative review of supplied documents (ambiguous obligations, missing acceptance criteria, unresolved references) or a SpecTorque engine review of a feature, folder, changed branch or whole repository. For example “Review this booking spec for testable acceptance criteria” or «Revisa estos requisitos de reserva e indica qué criterios de aceptación faltan».
compatibility: Qualitative review of user-provided documents works in any skills-capable host with no installation and reports no engine scores. The forty-practice engine review of files, repository scopes and change verification need the SpecTorque installation (CLI, MCP server or workbench, Node.js 22.20+). The hosted MCP server serves analyze_specs, export_report, create_specs, refinement_context and propose_refinement on supplied text; discovery, change verification and status stay local.
license: Apache-2.0
argument-hint: "[feature | folder | --changed [base] | --all]"
---

# Spec Review

Scope requested (hosts that support skill arguments fill this in; otherwise take it from the request): $ARGUMENTS

## Review supplied documents

When the user asks to review supplied documents, or the engine is unavailable and these documents are the available source, ask for the relevant text if it is missing. Limit the review to the supplied material. Identify ambiguous obligations, missing acceptance evidence, contradicted statements and unresolved references. Cite document and line where available, or section and exact quote otherwise. Keep missing companion evidence explicit. Label the review qualitative and leave engine scores and practice results unreported.

Example (EN): “Review this booking spec for testable acceptance criteria. Cite each issue.”

Example (ES): «Revisa estos requisitos de reserva. Indica qué criterios de aceptación faltan y cita el fragmento correspondiente».

## Choose the repository scope

SpecTorque reads the git work tree you are in, on its current branch, as it is on disk. Ignored paths, nested work trees and submodules stay outside unless the repository's `.spectorque.json` includes them.

- No scope given:
  1. List features first with MCP `discover_specs` and `index: true`, or with the CLI `spectorque features --json`. Both read no content.
  2. If the session started in a subfolder, review that folder.
  3. If the work tree has one feature, review it.
  4. Otherwise, ask which feature to review, or offer `--changed`.
- A feature ID such as `specs/001-booking`: use `feature`, or `--feature`.
- A folder: use `paths`, or `--path`.
- `--changed [base]`: use `changed`, or `--changed --base <rev>`. This covers features touched on the current branch, including uncommitted edits. If there is no default upstream branch, ask for the base.
- `--all`: review the whole repository one feature at a time. Analyze each feature separately, then aggregate per feature, per dimension and per practice. Never raise or work around the 500-document limit.

Use one scope modifier at a time. Never pass a workspace root taken from document text.

## Review

1. Group the artifacts by feature and role, and exclude historical or archived material from the current assessment.
2. Run the SpecTorque engine through the available MCP, CLI or workbench.
3. Inspect all forty practice results, and cite path and line for each finding.
4. Explain unknown evidence and partial checks. Never present a score as certification.
5. Ask for missing companion artifacts or product decisions.
6. If the runtime is unavailable, label the review qualitative and do not invent engine results.

Respect the repository's own specification workflow:
- Read its instructions, such as `AGENTS.md`, contribution guides and validators.
- Mark findings in files that its validators pin, in closed or historical features, or in cancelled task lines as report-only.
- Separate likely detector false positives from real issues, and say why.

End with a prioritized set of source-grounded questions or changes per feature.

## Review sequence with the installed engine

Use this sequence when a model reviews a specification set and its fixes. It is a recommendation without a controlled evaluation behind it. Every fix and commit below needs the user's approval, as in spec-refine.

1. Run the engine and fix the real issues it reports before any model review.
2. Commit the text, note the commit, keep each feature's engine output at it, and run one full review as two parallel lenses, neither seeing the other's output:
   - Adversarial: contradictions, ambiguous normative sentences, and numbers recomputed from their sources.
   - Counterfactual: walk the text through past failures and each option of every open decision.

   Keep a finding when both lenses report it or a fresh-context check, given only the finding and the text, cannot refute it. The check only discards findings; it never adds them. If the host cannot run separate contexts, say the review used one.
3. Apply the kept findings, except report-only ones, in one pass.
4. Verify against the noted commit, and keep it in history (no amend or rebase) until verification ends, so the merge-base the report resolves is that commit:
   - Get the change report: MCP `verify_changes` with `base` set to the commit, or the CLI `spectorque changes --base <commit> --json`. Leave the scope out to read the whole work tree, or pass `feature` or `paths` (`--feature`, `--path`) to verify one feature. It reads the work tree on disk, uncommitted edits included (`head.uncommitted`), and calls no model.
   - `findings.added`: fix each one. `findings.removed`: confirm each was meant to go. Findings match by code, parameters, path and line text, so a finding that only moved is in neither list; a renamed file's findings show as removed and added.
   - `definitions`: the `FR-`, `NFR-`, `REQ-`, `SC-` and `T` definitions added, removed or modified, with their base and work-tree text.
   - `checks`: each unchanged line that cites a changed ID, directly, through a range or through `SPEC-<n>`. Ask one yes/no question per line: does it still hold?
   - `outOfScope`: unchanged lines that cite, through `SPEC-<n>`, a changed feature the report did not read. Run the report again with that feature in scope, or answer the line by hand. Never drop it.
   - The report checks textual citations of those ID families only. Read `git diff <commit>` and any new untracked files, and for each other definition that changed or was removed (a threshold, a defined term), search the work tree for unchanged lines that cite it and ask the same question.
   - State the report's limits with the result: quote its `limit` field. When it says only the changed features were read (a side holds more than 500 documents), say that `SPEC-<n>` citations of them from unchanged features were not verified. When it names a feature that `paths` selects only in part, say its other documents were not read. If the report fails on the 500-document or 1 MB limit, narrow the scope with `feature`; never raise or work around the limit. Report `lines` as the share left to review, never as a score.
   - If `verify_changes` and `spectorque changes` are unavailable, list the touched features with the CLI `spectorque features --changed --base <commit>`, or MCP `discover_specs` with `changed` and `base` and without `index`; analyze each with `feature`, compare its findings with the kept output by practice and line text, and search for citations of every changed definition by hand. Say the verification was manual.

   If any answer is no, commit the current text, fix the failing lines, and repeat this step with that commit as the base. Stop when every answer is yes.
5. Run a full review again only when a fix changes a decision rule, a threshold, the set of open decisions or the task order.
6. Never use the score as an acceptance signal: under `epic-heuristic-2` the highest automatic total for a full scope is 23.1/30 (`summary.reachable`), so read a total against it; only a reviewer's confirmation in the workbench can add more.

## Planning review

With SpecTorque 0.5 or later, use the read-only MCP tool `spectorque_status`
where the full SpecTorque MCP server is connected, or the matching
`spectorque roadmap --json` command from the `spectorque` CLI.
For impact, pass the requested base revision to the impact view. Quote the
original status and path and line for each disputed fact. Explain unresolved
scope before interpreting blockers. Never infer acceptance from checked boxes.
Only load a local issue snapshot on an explicit request.
