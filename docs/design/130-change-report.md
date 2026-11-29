# Design: change report (`spectorque changes`, MCP `verify_changes`)

Status: draft for [#130](https://github.com/jayanez/spec-torque/issues/130), part of [#127](https://github.com/jayanez/spec-torque/issues/127). The spike [#128](https://github.com/jayanez/spec-torque/issues/128) passed (20 of 21 pairs at or below 50%). Implementation starts after the stable release on 2026-12-11. The tests for this design are in [`tests/changes.test.ts`](../../tests/changes.test.ts). They are skipped until the module exists (see [Running the tests](#running-the-tests)).

This page does not reopen anything #127 decided: the ID families are fixed, citations are direct only, there is no configuration, `analyze` gets no new findings, and nothing calls a model.

## What it does

The command takes a base git revision and a scope. It reads the scope twice: once at the base commit and once from the work tree on disk. It then returns four things:

1. the ID definitions that changed;
2. the unchanged lines that cite one of those IDs, each as a yes/no check for a person or the host model;
3. the findings that appeared or disappeared;
4. the identity of both sides, plus a statement of what was not verified.

The report is computed text. It is not a judgment. SpecTorque still stores nothing, writes nothing and calls no model.

## Module boundaries

| Module | Owns | Must not |
|---|---|---|
| `src/core/changes.ts` (new, pure) | ID grammar, definition ownership, citation forms, line matching, finding matching, `compareChanges(base, head, context)` and the `CHANGE_LIMIT` sentence | Read files, run git, look at the clock |
| `src/core/types.ts` | `ChangeReport` and its parts, as a public contract beside `Assessment` | — |
| `src/node/scope.ts` | `resolveBase`, `indexRevision`, `readRevision`: reading the base commit through the existing `git()` wrapper | Interpret Markdown |
| `src/node/workspace.ts` | `readChanges(index, request)`: picks the scope, reads both sides under the same limits, works out `uncommitted` and the changed features outside the scope, and calls `compareChanges` | Repeat the comparison logic |
| `src/cli.ts`, `src/mcp.ts` | Argument parsing and output: text, or `JSON.stringify` of the same object | Compute anything themselves |

`src/core/changes.ts` runs in Node and in the browser, like the rest of `src/core`. It calls `analyze()` on each side to get the findings and `Assessment.id`. `analyze.ts`, the rules and the scores are not changed. Everything git knows reaches the core as plain data:

```ts
interface ChangeContext {
  base: { requested: string; commit: string };
  uncommitted: boolean;
  scope: { features: string[]; paths: string[] | null };
  changedOutside: string[];   // features outside the scope with a changed document since the base (path-only, from changedPaths)
}
compareChanges(base: ArtifactSet, head: ArtifactSet, context: ChangeContext): Promise<ChangeReport>
```

Given the same two sets and context, `compareChanges` returns the same report that `readChanges` returns for the repository; a test checks this without git.

### Reading the base revision (`src/node/scope.ts`)

The base is read with the existing hardening: git runs without a shell, with `core.fsmonitor=false` and `diff.external=`, with the repository overrides removed from the environment, and with the revision validated against `/^[\w./@^~-]+$/` (no leading `-`). The three new functions:

- **`resolveBase(root, base)`** validates `base` and runs `git merge-base HEAD <base>`, as `changedPaths` does, then `git rev-parse --verify --quiet <commit>^{commit}`. It returns `{ requested, commit }`, with `commit` as the full SHA.
  - An invalid revision raises `ScopeError('base', 'Invalid base revision.')`.
  - An unknown or unrelated revision (for example an orphan branch, or a commit lost to an amend or rebase) raises `ScopeError('base', 'Cannot find a merge-base with <base>. Name another base branch.')`.
  - Outside a work tree it raises `ScopeError('git', …)`.
  - The messages name only the revision, never a path.
- **`indexRevision(root, commit)`** runs `git ls-tree -r -z -l <commit> -- .` from the root, so paths come back relative to it.
  - It keeps blobs only: a gitlink (`160000`) is never crossed, and a symbolic link (`120000`) is never followed, as on the work-tree side.
  - It applies the same candidate filters as `indexWorkspace`: `isSpecCandidate`, `excludedPath`, framework templates and `MAX_DEPTH`.
  - It returns a `WorkspaceIndex` with `mode: 'git'`, so `listFeatures`, `inFeatureScope` and `inPathScope` work unchanged.
  - The blob size from `-l` is kept, so the 1 MB check happens before any read.
- **`readRevision(root, commit, entries)`** reads each selected blob with `git cat-file blob <commit>:<path>`, then `classifyArtifact`.
  - `cat-file` applies no textconv, smudge or external filter, so a hostile repository cannot run anything during the read.
  - One process per document is enough at 500 documents. `cat-file --batch` is an optimization to consider only if it is measured as needed.

`.spectorque.json` is read from the work tree only. Its `include` globs can add ignored paths on the work-tree side, but ignored files are not in commits. A path that only `include` adds therefore shows up as added, and the report says so in its limit.

## Scope

Exactly one of these applies, and the same resolved scope is read on both sides:

- **`feature`**: one feature ID. It must exist on at least one side (`hasFeature`). A feature that exists only at the base was deleted, and every one of its definitions is `removed`.
- **`paths`**: workspace-relative prefixes, with the same validation as `readScope` (no absolute paths or `..`, no template folders).
- **Neither**: every feature with a changed non-instruction artifact between the base commit and the work tree, on either side. The changed paths come from `changedPaths(root, base)`, which already includes uncommitted and untracked files. If no feature changed, the report is empty. That is not an error, unlike `readScope({ changed: true })`, because "nothing changed" is a valid answer to "what changed?".

Ancestor instruction files come with every scope, as in `readScope`. The index focus (a subfolder working directory) does not narrow the scope, just as it does not narrow `changed`.

**Limits per side.** Each side must fit in one read: at most 500 documents (`READ_LIMIT`), each at most 1 MB (`1_000_000` bytes, as `discoverWorkspace` and `documentSchema` check).
- At the base, the limit check uses the sizes from `ls-tree -l` before anything is read.
- An error names the side, so a host can tell the user which revision to narrow: `ScopeError('limit', 'More than 500 artifacts in this scope at base <short sha> (<n>). Select a feature with --feature, or narrow with --path.')`, and `ScopeError('size', 'Artifact exceeds 1 MB at base <short sha>: <file name>')`.
- The work-tree side keeps its current messages.
- Neither limit is raised.

## The comparison (`src/core/changes.ts`)

### ID grammar (fixed, #127)

```text
FAMILY = (?:FR|NFR|REQ|SC)-\d+ | T\d{3}
ID     = (?<![A-Za-z0-9-]) FAMILY (?![A-Za-z0-9-]|\.\d)
```

IDs are upper case, and a dotted sub-ID such as `FR-001.1` is not `FR-001`. This grammar is deliberately not `analyze.ts`'s `requirementId`, which also has `R-`, has no `SC-` or `T`, and is case-insensitive. Changing either grammar is a separate decision; the two are not merged here.

### Definitions and what they own

These mirror the spike's method, which the go decision measured.

- **Where definitions come from.** `FR-`, `NFR-`, `REQ-` and `SC-` are defined in documents with the `spec` role, and `T` IDs in documents with the `tasks` role. An ID in a defining position in any other document (a plan, a validation plan, a checklist) is a citation, not a definition.
- **What counts as a defining position.** It is `analyze.ts` `definingId`: the first token after an optional heading marker, list marker, checkbox and opening bold or code mark. Fenced lines never define.
- **What a heading definition owns.** Its lines up to the next heading of the same or a higher level.
- **What a list or line definition owns.** Its own line plus the indented continuation lines that follow, sub-bullets included.
- **Namespace.** IDs belong to the feature (`featureId`) of the document that defines them. If an ID is defined twice in one feature on one side, the first definition counts. `analyze` already reports the duplicate as `I1.2`.
- **How a definition is compared.** By ID within each feature, using its owned text: the list of owned lines with trailing whitespace removed.
  - `added`: the ID is defined only in the work tree.
  - `removed`: the ID is defined only at the base.
  - `modified`: the owned text differs.
  - Moving a definition to another line or file with the same owned text is not a change.

### Unchanged and changed lines

A line in the work tree is **unchanged** if the same text exists at the base in a document of the same feature (`featureId`). The match is a multiset per feature: each base line can match one work-tree line. Every other line in the work tree is **changed**. Matching per feature rather than per path keeps a renamed or split document from turning every line it holds into a changed line, which would silently drop the checks it contains.

This is intentionally not a line diff. Lines that only moved, within a document or between documents of one feature, are unchanged, so moving a block produces no checks and no definition changes. The spike measured changed lines with `difflib.SequenceMatcher`, which counts a moved block as changed, so this method can only give fewer changed lines. How far the two differ on the spike's histories has not been measured (see [open question 3](#open-questions-for-the-owner)).

### Checks

A check is an unchanged work-tree line that cites at least one changed ID: one that is `added`, `removed` or `modified`. Lines are read in all documents in scope, including the unchanged defining line of a changed definition (for example a heading whose body changed). Each check carries its path, line and text, plus every changed ID it cites and how it cites it:

- **`direct`**: the ID appears on the line and resolves in the line's own feature.
- **`range`**: the ID lies inside a written range.
  - The forms are `X-001 to X-003`, its Spanish twin `X-001 a X-003`, `X-001..X-003`, `X-001–X-003`, `X-001-X-003`, and the bare second number `X-001..003` or `X-001–003`, which needs the same digit width. The word forms need the family prefix on both ends. The spike read only `to`; without `a`, a Spanish specification would get fewer checks than its English twin (constitution §9).
  - The endpoints count as direct.
  - A range spans at most 200 IDs. `SC-002 to 95%` is not a range.
- **`qualified`**: the ID is qualified by another specification (`SPEC-<n>` before it, as `references.ts` `qualifierOf` reads it). It resolves to the feature in scope whose folder number is `n` (`isOwnSpec`). When `n` is the line's own feature, the citation is `direct`. When several features in scope share the number (for example two spec roots in one repository), the line cites each of them that has the ID changed, one citation per feature. That is deterministic and errs toward one more question rather than a missed one.

A qualified citation whose target feature is **not in scope** cannot be verified. When that feature has a changed document since the base (`changedOutside`, from the path-only `changedPaths`, nothing read), the unchanged citing line is listed in `outOfScope`, with `feature` set to that feature's ID and `form: 'qualified'`, not in `checks`. The gap is then visible rather than silent, and a report with no change anywhere stays empty. A citation of an unchanged feature outside the scope is not listed. A hyphen namespace such as `VPC-REQ-01` names no feature folder, so it is neither a check nor out of scope.

Checks and `outOfScope` entries are sorted by path (code-point order) and then by line. The citations within each entry, and the `definitions`, are sorted by feature, then family (`FR`, `NFR`, `REQ`, `SC`, `T`), then number. `Dependencies:` fields and validation-plan table rows need no special rule: they are lines, and they cite IDs.

### Finding delta

`analyze()` runs on each side, with the same `AnalyzeOptions` (none). Two findings are **the same** when they have the same `practiceId`, evidence path, `message` and evidence text. The finding ID is never compared, because it contains a line number and a running index (`analyze.ts:273`).

The match is a multiset: if the work tree has three findings with one key and the base has two, one is `added`. Findings that only moved produce no delta.

`added` lists work-tree findings and `removed` lists base findings, each as the complete `Finding`, in `analyze` order. Both sides are analyzed by the **current** engine, so the delta reflects text changes, never rule changes.

Renaming a file changes the evidence path, so its findings show as both removed and added. Its lines and definitions are unaffected (they are matched per feature). Renames are rare in specifications (none in the spike's 21 pairs), and the limit statement mentions them.

### Line counts

These are work-tree lines in scope, the same numbers the spike reported. A document's lines are its content split on `\n`, without the empty string after a final newline:

- `total`: all lines;
- `changed`: changed lines;
- `impacted`: unchanged lines that are checks.

The share left to check is `(changed + impacted) / total`.

## Report shape

The report lives in `src/core/types.ts` and is listed under [public contracts](../architecture.md#public-contracts) when it ships.

```ts
export type DefinitionChangeKind = 'added' | 'removed' | 'modified';
export interface DefinitionSide { path: string; line: number; text: string[] }         // owned lines, first = defining line
export interface DefinitionChange { id: string; feature: string; kind: DefinitionChangeKind; base: DefinitionSide | null; head: DefinitionSide | null }
export type CitationForm = 'direct' | 'range' | 'qualified';
export interface Citation { id: string; feature: string; form: CitationForm }
export interface ChangeCheck { path: string; line: number; text: string; cites: Citation[] }
export interface ChangeReport {
  schemaVersion: '1.0';
  base: { requested: string; commit: string; assessment: string };               // assessment = Assessment.id at the base
  head: { assessment: string; uncommitted: boolean };                             // uncommitted: scope differs from HEAD or has untracked documents
  engineVersion: string; rubricVersion: string;                                   // the engine that analyzed both sides
  scope: { features: string[]; paths: string[] | null };                          // features read (sorted); paths: the requested prefixes, or null
  definitions: DefinitionChange[];                                                // sorted by feature, then family and number
  checks: ChangeCheck[];
  outOfScope: ChangeCheck[];                                                      // unchanged lines citing a changed feature that was not read
  findings: { added: Finding[]; removed: Finding[] };
  lines: { total: number; changed: number; impacted: number };
  limit: string;                                                                  // CHANGE_LIMIT, below
}
```

- There is **no timestamp** and no absolute path. The same input gives byte-identical JSON, which is what makes CLI and MCP equality testable, and lets a host show or store the report.
- **Assessment IDs.** `Assessment.id` hashes the artifact paths and contents (`analyze.ts:330`), so with no change at all `base.assessment === head.assessment`.
- **One engine, both sides.** `engineVersion` and `rubricVersion` appear once, because both sides are analyzed by the running engine. The issue asked for "engine and rubric versions" of both sides; they cannot differ. That is the point: the delta shows text changes only.
- **`uncommitted`** is `true` when a tracked document in scope differs from `HEAD`, or when an untracked document in scope exists (`git diff --name-only HEAD -- <scope>` plus `ls-files --others --exclude-standard`). It tells a reviewer that the work-tree side cannot be named by a commit.
- **The limit statement** is one fixed English sentence, in the output every time:

  > Textual dependencies only: unchanged text that cites no changed ID is not verified. Only FR-, NFR-, REQ-, SC- and T IDs are read; other families (for example OD-, NC-, US) produce no checks, and a specification whose tasks cite no requirement IDs gets no checks beyond its changed lines. Findings of a renamed file show as removed and added.

  It is in English for now, like findings. When engine message codes land ([#98](https://github.com/jayanez/spec-torque/issues/98), part b), it gets a code like any other engine message.

## Surfaces

### CLI

```text
spectorque changes [folder] --base <rev> [--feature id | --path prefix…] [--json] [--output file]
```

- `--base` is required. `--changed` is rejected, because a change report is already scoped by the base.
- `--feature` and `--path` exclude each other (`checkScopeRequest`).
- The folder is the explicit root, as for `analyze`. Without one, the root is the git toplevel of the current directory. A file, a GitHub source or a folder outside git is an error: a change report needs a work tree.
- Text output follows the example in #130: counts, then one line per definition change, check and finding. The text is computed only from the report object.
- `--json` prints `JSON.stringify(report, null, 2)`. `--output` writes with `{ flag: 'wx' }`, as `analyze` does.
- The exit code is 0 whenever the report is produced, even when it has checks or new findings, and 1 on error. #130 excludes any gating exit code.

### MCP `verify_changes`

```ts
register('verify_changes', 'Compare a scope of the current work tree with a base revision: changed ID definitions, unchanged lines that cite them (yes/no checks), and findings that appeared or disappeared. Does not judge the changes.',
  z.object({ base: z.string().min(1).max(200), feature: scope.feature, paths: scope.paths }),
  async input => readChanges(await indexWorkspace(root, focus), input));
```

The tool is read-only, with the same annotations as the others (`readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`). Errors come back as `isError` text, with the path-free `ScopeError` message. It is a new tool rather than a flag on `analyze_specs`, because the return shape of `analyze_specs` is a public contract (`docs/architecture.md`, public contracts).

### Why CLI JSON and MCP are equal

Both call `readChanges(index, { base, feature, paths })`, which returns one plain object. The CLI serializes it with `JSON.stringify`; MCP returns `JSON.stringify(value)` as text and `{ result: value }` as structured content. Neither adds a field. The object has no time, no absolute root and no random part, so `JSON.parse(cli) ⇔ JSON.parse(mcp.content[0].text)` is an exact deep equality. A test checks it on the same repository and base.

## Release impact

**`ENGINE_VERSION` stays as it is (0.1.21 today).** Evidence from [releases](../releases.md#versioning-and-releases):

- The policy bumps it "for every rule change that can alter findings or scores", and records each bump in [precision decisions](../precision-decisions.md) with a replay. `verify_changes` adds no rule and changes no finding, practice status or score. `analyze` output is byte-identical apart from `createdAt`.
- The project has already shipped new output with the engine version held, whenever findings and scores did not move:
  - `summary.reachable` (#125) added a field to `Assessment` itself;
  - #126 changed report whitespace;
  - #138, #142 and #146 changed scope behaviour.

  Each CHANGELOG entry says "Engine and product versions unchanged (0.1.21, 0.3.0)" or the equivalent.
- So #130's constraint "`analyze` output is unchanged on every existing fixture apart from the engine version" can be tightened to "unchanged, engine version included".

One consequence needs the owner (open question 1). After release, editing `changes.ts`'s own rules (ID grammar, ownership, citation forms) changes what reports say without touching findings or scores. Under today's wording, such an edit would bump nothing.

**`RUBRIC_VERSION`** (`epic-heuristic-1`) is unchanged, because the catalog and the scoring are untouched.

**Product version.** By the same page, "before 1.0, a minor version marks a new public surface", so the first release with this work is the next minor (0.4.0 if 0.3.x is stable by then), not a patch.

**`Assessment` `schemaVersion`** is unchanged. `ChangeReport` starts at its own `schemaVersion: '1.0'`.

**Requalification and documentation (#130 "Done when").** These are new rows, never edits of old ones:
- `tests/protocol.test.ts` expects seven read-only tools.
- `scripts/qualify-claude.mjs`, `scripts/qualify-codex.mjs` and `scripts/verify-codex-package.mjs` call `verify_changes`.
- New rows in `docs/host-common-qualification.md` and `docs/compatibility.md`.
- The "six read-only tools" text in `README.md` and `docs/es.md` (`seis herramientas`), plus `docs/integrations.md`, `docs/architecture.md` (public contracts, and the engine pipeline sentence on `ENGINE_VERSION` if question 1 changes it), `CHANGELOG.md`, and `skills/spec-review/SKILL.md` step 4, which should name `spectorque changes --base <commit>`.

**Packaging.** Each host package bundles `src/mcp.ts`, so the Claude Code and Codex MCP routes gain the tool when they are rebuilt. No host panel changes; host panels are out of scope.

## Running the tests

`tests/changes.test.ts` covers every case in #130's "Done when". It also covers heading definitions, continuation lines, added definitions, the NFR- and REQ- families, the range and qualifier forms, renamed documents, the per-side limits, the MCP error path and CLI/MCP equality.

The suite is **skipped by default**, so `npm run check` stays green on this branch and on `develop`. It loads the module under test with a dynamic import of a computed path, so `tsc --noEmit` does not resolve the missing file. The API it expects is declared at the top of the file, from this page.

Run it red:

```sh
SPECTORQUE_CHANGES_TESTS=1 npx tsx --test tests/changes.test.ts
```

Today every engine case fails with `ERR_MODULE_NOT_FOUND` for `src/core/changes.ts`. The CLI/MCP case fails earlier, with `Unknown command: changes`; after the CLI lands it fails on the missing `verify_changes` tool. When the module lands, replace the dynamic loader with static imports from `src/core/changes.ts` and `src/node/workspace.ts`, delete the local type declarations and the flag, and the suite becomes part of `npm test`.

## Open questions for the owner

1. **Version for change-report rules.** Should a later change to `changes.ts`'s grammar or ownership rules bump `ENGINE_VERSION`? That would mean amending releases.md to "findings, scores or change reports", which keeps "one engine" (constitution §5) and lets a report name the rules that produced it. The alternative is to leave it unversioned and record such changes in the CHANGELOG only. This page recommends the bump, with no bump at introduction, since there is no earlier report to differ from.
2. **Default scope and cross-feature dependents.** With neither `feature` nor `paths`, only the changed features are read, as #130 says. An unchanged feature that cites a changed one through `SPEC-<n>` is then never seen, even though `spec-review` step 4 says to "search the work tree". One option: when the whole work tree fits one read (500 documents a side), read it all and still report `scope.features` as the changed ones. This page follows #130 as written until the owner decides.
3. **Multiset matching versus a line diff.** Multiset matching makes moved lines unchanged, which is what the "lines that only moved" case asks for. It differs from the spike's `SequenceMatcher` counts on moves, so the 35% measurement on the three #128 histories (a "Done when" item) will be reported with the real tool, and the method named.
4. **Spec Kit `checklists/`.** Checklist lines cite IDs and are included as possible checks. The spike excluded `checklists/` and `evidence/` from its counts. Keep them, or leave them out of checks as review context, the way H7a treats them in `analyze`?
5. **Merge-base versus literal base.** The base is resolved through `merge-base HEAD <base>`, like `--changed`. For the `spec-review` loop the base is an ancestor commit, so the two are the same. For a branch name that has moved ahead, merge-base avoids reporting the other branch's work in reverse. The report shows both `requested` and `commit`.
6. **Location of this page.** `docs/` is in the npm `files` list, so `docs/design/` would ship in the package. Move it out of the package (for example to the issue, or exclude `docs/design`) when the feature ships, or keep it as shipped design documentation?
