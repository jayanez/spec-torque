# Architecture

```mermaid
flowchart LR
  Inputs[Markdown / workspace / public GitHub] --> Discovery[Discovery and classification]
  Discovery --> Core[Shared deterministic engine]
  Builder[Guided builder] --> Discovery
  Core --> Report[Versioned assessment and evidence]
  Report --> CLI
  Report --> MCP[Read-only MCP]
  Report --> Web[React workbench]
  Report --> Present[Shared presentation helpers]
  Present --> Hosts[Claude Code / Codex / OpenCode / Pi and ThinkRail / VS Code]
  Web --> Proposal[Reviewed patch proposal]
  Hosts --> Proposal
  Model[Optional host or explicit provider] --> Proposal
  Proposal --> Guard[Preservation + SHA256 + path guards]
  Guard --> Files[Explicit local write]
```

`src/core` runs in Node and the browser without host services. `src/node` owns bounded filesystem/network access, the work-tree index, loopback sessions and optional providers. `src/integration.ts` exposes shared functions and types to adapters, and `src/core/presentation.ts` gives every host the same title, summary, dimensions, finding card, scope vocabulary and disclaimer (`tests/parity.test.ts` checks the hosts agree). The CLI and MCP share these boundaries. Each host package bundles these modules into its own runtime; see [distribution](#distribution).

## Engine pipeline

Discovery builds a path-only index, then reads the selected scope. Classification assigns roles from layout hints: spec, plan, tasks, instruction file, or context (`quickstart.md` counts only as validation evidence; Spec Kit `checklists/` are review context and never requirements or open decisions). Normative recognition finds whole EN/ES obligation, recommendation and permission words. A requirement ID (`FR-`, `NFR-`, `REQ-`, `R-` and, since engine 0.1.25, the Spanish `RF-` and `RNF-`) defines a requirement only in a defining position, and a hard-wrapped continuation belongs to its item. Which lines count as requirements is decided by a normative modal or an `FR-`/`NFR-`/`REQ-` ID, not by `RF-`/`RNF-`: an `RF-` line without a recognized modal is identified and resolved but is not a requirement line (a recorded EN/ES limit); an `RF-`/`RNF-` ID named on any spec line resolves references to it, and a plan or tasks citation counts only in a feature whose spec uses the family. References resolve in the selected feature's namespace; plan-local labels and IDs qualified by another specification are not undefined references. Line and document rules then evaluate the 40 practices, findings carry exact evidence, and scoring follows the policy below. Each rule change that can alter findings, scores or change reports bumps `ENGINE_VERSION` and is recorded with its replay in [precision decisions](precision-decisions.md).

## Public contracts

- `ArtifactSet`: named artifact collection; each artifact has a relative path, content, feature, role, framework hint and archive marker.
- `Finding`: practice, severity, `code` and `params`, message, suggestion and exact path/line/text evidence; provenance is `rule`.
- `PracticeResult`: status, evidence, `reasonCode` and `reasonParams`, reason and suggestion.
- `Assessment`: schema (`1.1`), engine and rubric versions, SHA256 revision identity, artifact hashes, forty practice results, dimensions, decisions and reference graph.
- `PatchProposal`: source path, line, original/replacement, base hash, reason and human/host/provider origin.
- `ChangeReport` (schema `1.0`, [#130](https://github.com/jayanez/spec-torque/issues/130)): a scope of the work tree compared with a base revision; see [change report](#change-report).

**Message codes** ([#98](https://github.com/jayanez/spec-torque/issues/98), schema 1.1). Every engine message carries a code and its parameters: a finding code is `<practiceId>.<slug>` (`I2.3.undefined-reference`), a practice reason is `reason.<slug>`, a practice suggestion is `fix.<practiceId>`. Codes are a public, versioned contract, like practice IDs: a released code keeps its meaning and parameter names, a rule that needs another meaning gets a new code, and a retired code is never reused. Adding, retiring or changing a code, or editing its English text, is an engine change (an `ENGINE_VERSION` patch and a precision-decisions entry); a Spanish-only edit is presentation. The English text lives in `src/locales/en.json`, and the engine renders `message`, `suggestion` and `reason` from it, so JSON consumers see the same canonical English. Hosts render a code in their language with `presentation(locale)` (`src/core/presentation.ts`); English always shows the stored text, and a record without a code, with one the build does not know or without the params one of its texts needs keeps its stored English in every locale, for all its texts together (a finding's message and suggestion, a practice's reason and suggestion), so a record is never half translated. The Markdown report takes a locale (`spectorque report --language es`); the JSON assessment stays the English canonical record, and the language is never an analysis option, so assessment IDs do not change.

Types live in `src/core/types.ts`; runtime boundary schemas in `src/node/schemas.ts`. Breaking changes require a schema-version change and migration notes. Discovery, creation, assessment, clarification context, proposal and export operations are exposed by CLI/MCP/UI as appropriate. MCP never writes files.

## Change report

`spectorque changes [folder] --base <rev> [--feature id | --path prefix…] [--json] [--output file]` and the read-only MCP tool `verify_changes` (`base`, optional `feature` or `paths`) return the same `ChangeReport` object: the CLI prints `JSON.stringify` of it, MCP returns it as text and as `structuredContent.result`. It has no time, absolute path or random part, so the same input gives byte-identical JSON. The report is computed text, not a judgment: nothing is stored or written, and no model is called. The exit code is 0 whenever a report is produced; there is no gating code.

**Modules.** `src/core/changes.ts` is pure (no files, git or clock): `compareChanges(base, head, context)` takes two `ArtifactSet`s and a `ChangeContext` (the requested and resolved base, `uncommitted`, the scope, and the changed features outside it). `src/node/scope.ts` reads the base side from git objects with the same hardening as discovery (no shell, `core.fsmonitor` off, repository overrides removed, the revision checked against `^[\w./@^~-]+$` without a leading `-`): `resolveBase` takes the merge-base of `HEAD` and the requested revision, `indexRevision` lists the commit's blobs with `ls-tree` and the work-tree filters (no gitlink is crossed and no symbolic link followed), and `readRevision` reads selected blobs with `cat-file`, which runs no textconv, smudge or external filter. Git never reaches the network: lazy fetching is off (`GIT_NO_LAZY_FETCH`) and no transport protocol is allowed, so a blob that a partial clone lacks is a `git` scope error that names the document and the base and says the report never fetches. `readChanges` in `src/node/workspace.ts` picks the scope and reads both sides.

**Scope.** One scope is read on both sides, with ancestor instruction files. `feature` must exist on either comparable side, after the filters below (a feature deleted since the base reports its definitions as removed; one seen only through `include` or only outside a sparse checkout is unknown); a folder named like a Spec Kit command file (`specs/speckit.plan.md/`) is a folder, not a command file; `paths` takes the same prefixes as other scopes. Without either, the whole work tree is read when each side fits one read (500 documents); otherwise only the features changed since the base are read, and the report's limit says that a `SPEC-<n>` citation of them from an unchanged feature was not verified. The scope's `features` are the features of the documents read, so a feature selected only through its plan or tasks is in scope and its changed IDs are checked. When `paths` selects only part of a feature, the limit names that feature, since its other documents are not read. The index focus does not narrow a change report. Both sides list the same kinds of paths: files that `.spectorque.json` adds (`include`, `submodules`) are in no commit and are left out, and tracked paths outside a sparse checkout are left out at the base, so neither reads as a change. Each side has the 500-document and 1 MB limits, and an error names the base side (`… at base <sha>`). A change report needs a git work tree; outside one, or without a git executable on `PATH`, it fails with a `git` scope error that says which. A base error names only the revision and says why: invalid, unknown, no shared history, or a shallow clone that lacks it. A failed git read names only the operation, never git's own text.

**Rules.** These rules decide what a report says, so changing them is an engine change, like a rule in `analyze`.

- *IDs.* `FR-`, `NFR-`, `REQ-` and `SC-` followed by digits, and `T` followed by three digits, upper case, not part of a longer token or a dotted sub-ID (`FR-001.1`). Numbers are compared and expanded exactly, at any length. This grammar is separate from the `analyze` reference rules.
- *Definitions.* Requirement families are defined in `spec` documents and `T` IDs in `tasks` documents, in the H3a defining position; fenced lines never define. A fence opens with three or more backticks or tildes and closes only on a run of the same character at least as long with nothing after it, as in the clarification scanner. A heading definition owns its lines up to the next heading of the same or a higher level; a list or line definition owns its line and the indented lines after it. IDs belong to the feature of the document that defines them, and the first definition in a feature counts. A definition is `added`, `removed` or `modified` when its owned text (trailing whitespace removed) differs; one that only moved is unchanged.
- *Lines.* A work-tree line is unchanged when the same text exists at the base in a document of the same feature, each base line matching one work-tree line. Moved lines and renamed or split documents therefore keep their checks; this is not a line diff. Spec Kit `checklists/` are review context (H7a): their lines are neither counted nor checked. `lines` counts `total`, `changed` and `impacted` (unchanged lines that are checks); the share to review is `(changed + impacted) / total`.
- *Checks.* An unchanged line that cites a changed ID, including the unchanged defining line of a changed definition, is a check. A citation is `direct`, `range` (`X-001 to X-003`, Spanish `X-001 a X-003`, `..`, en dash, hyphen, and a bare second number of the same width after `..` or an en dash; at most 200 IDs, and only when both endpoints are IDs; `SC-002 to 95%` is not a range) or `qualified` (`SPEC-<n>` before it names another feature in scope with that folder number, each one whose ID changed; when `n` is also the line's own number, the line's own feature is cited directly and the other features with that number are still checked). A qualified citation of a changed feature outside the scope is listed in `outOfScope` instead. Checks are sorted by path and line, and citations and definitions by feature, family and number.
- *Findings.* Both sides are analyzed by the running engine, so the delta reflects text changes only. Findings match as a multiset by `code`, `params` and evidence path and text, never by finding ID or position: a `params` pair `path` and `line` (the earlier obligation of `I2.3.opposite-obligations`) matches by that line's text (by path alone when that document is not read), so a conflict that only moved is unchanged, and the finding keeps its line for display. A renamed file's findings show as removed and added. Evidence text is the engine's, cut at 300 characters, so two findings with the same code and parameters whose lines differ only after that point match as unchanged; the definitions and line checks still report the edit.

The `limit` field states, every time, that only textual dependencies are checked, which ID families are read, and that checklists are not counted. It is English, like the JSON assessment.

## Scoring and limits

Signals map to supported=1, partial=0.5 and missing=0 within each dimension, then round to 0–3. Unknowns prevent that dimension receiving a score; explicit non-applicability removes the practice from the denominator. No total is produced while a dimension is unknown. Only catalog-marked practices can be supported, so the assessment also carries the highest total its scope can reach (`summary.reachable`, 20/30 for a full scope); see [the rubric](rubric.md#scoring-and-the-reachable-maximum). This is an original heuristic, not the paper's calibrated scoring method. Multi-feature ID/reference checks are scoped; companion completeness needs a single selected feature.

Layout classification is a hint, not proof of framework ownership. Regex signals do not establish semantic consistency, stakeholder coverage or complete traceability. Only explicit opposite obligations are flagged as contradictions. Code/test implementation checking is outside V1.

Feature scopes include active instruction files from ancestor directories,
including the workspace root. References remain scoped to the selected
feature's ID namespace. The local [corpus evaluator](format-corpus.md)
compares revisions through shared discovery and analysis and tests these
boundaries independently of the host adapters.

## Discovery criteria

Discovery analyzes the work tree you are in, on its checked-out branch, as it is on disk ([#68](https://github.com/jayanez/spec-torque/issues/68)). Configuration may only widen discovery, and only inside the work tree. Invocation modifiers only narrow it.

| Level | Rule |
|---|---|
| Boundary | The implicit root is the git toplevel of the current directory, or the directory itself outside git. An explicit root (`--root`, `SPECTORQUE_ROOT`, `analyze <folder>`) is used as given, with paths relative to it. Inside a work tree, files come from `git ls-files --cached --others --exclude-standard`: uncommitted edits and unadded drafts are included, ignored paths and files missing from disk are not. Nested work trees, submodules and repositories are never crossed. Without git, or for an explicit root that its repository ignores, a bounded walk runs instead and stops at nested `.git` folders. The fixed exclusions (`node_modules`, `.venv`, `dist`, `.env*`, symbolic links, a document whose parent folder resolves outside the root through one, and paths with a literal backslash, which no Windows checkout can hold…) apply in both modes. Git runs without a shell, with `core.fsmonitor` disabled and repository overrides removed from the environment. |
| Default scope | A path-only index classifies every candidate without reading content. Only the selected scope plus its ancestor instruction files is read, and the 500-artifact limit applies to that read. When the current directory is below the root, it is the default focus, while classification stays relative to the root. |
| Templates | Framework scaffolding is not a candidate ([#92](https://github.com/jayanez/spec-torque/issues/92), H92a; [#153](https://github.com/jayanez/spec-torque/issues/153), H153): Spec Kit agent command prompts named `speckit.<command>.md` (also `.prompt.md` and `.agent.md`) in any folder, and the installed template folders `.specify/templates/`, `.specify/{presets,extensions}/<name>/templates/`, `.kittify/templates/` and `.kittify/[overrides/]missions/<mission>/{templates,command-templates}/`, at any depth of the repository. No host lists, reads or scores those files, and the workbench folder import drops them too. A `templates` folder anywhere else, including inside a feature under `.specify/specs/` or `.kittify/specs/`, is project content. A `--path`, `--feature`, focus or GitHub tree URL that names a template folder or command prompt fails with a reason. Files selected in the workbench are explicit input. An explicit input is still read: a single file, a root chosen inside a template folder, or artifact text supplied by the caller. |
| Features | `listFeatures` returns non-archived feature IDs that contain a spec. Known layouts come first and generic groups last, each sorted by ID. Every adapter uses this list, and every feature scope (`--feature`, `serve --feature`, MCP `feature`, host commands, Codex) accepts exactly these IDs (`hasFeature`). A folder without a specification is read with `--path`. |
| Widen | An optional `.spectorque.json` at the root: `include` (relative globs that re-include ignored paths) and `submodules` (initialized submodules). Escapes, absolute paths and pathspec magic are rejected, and invalid configuration is an error. Configuration cannot change the root or raise the limit. |
| Narrow | `feature`, `paths` or `changed` (features with changes since the merge-base with the remote default branch or an explicit base, including uncommitted edits). They are available on the CLI, in MCP and in host adapters. Only one applies at a time. |

The index and `features` output state the mode (`git` or `walk`) and the root. `ArtifactSet` and `Assessment` are unchanged. A review across more features than the limit aggregates one feature at a time; the limit is not raised.

## Distribution

`scripts/package-integrations.mjs` bundles the engine into each host folder. Those folders are npm packages (`spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`) beside the root `spectorque` CLI; the Claude and Codex catalogs at the repository root install them from npm, and the VSIX goes to the VS Code Marketplace and Open VSX. All share the root product version. See [releases](releases.md#versioning-and-releases).

## Reversible implementation choices

Node 22 plus a single TypeScript motor minimizes adapter drift. React/esbuild serves a shared local workbench; adapters are thin views. Bounded in-memory session state avoids a database dependency. No ADR workflow or server deployment is required. Meaningful changes to these choices are recorded with their implementation issue/PR.
