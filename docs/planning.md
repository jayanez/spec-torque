# Planning reports in SpecTorque 0.5

SpecTorque 0.5 reads the project's own files. No conversion, network access, model or persistent planning database is required. The 0.4 CLI predates these commands.

## Try a project

From a checkout, use Node 22.20+ on the Node 22 line. Run the following in the repository root.

```sh
npm ci
npm run build
node dist/cli.js status fixtures/en-complete
node dist/cli.js roadmap fixtures/es-draft --language es
node dist/cli.js impact --base HEAD --json
node --import tsx scripts/planning-demo.mjs
```

The last command builds seven temporary workspaces from original examples and removes them after use. Add `--es` for Spanish. Inspect the sources in [projects.json](../tests/fixtures/planning/projects.json). The examples are deliberately small and synthetic.

| Project | Question to try | What to check |
|---|---|---|
| Spec Kit | Why review a verified booking? | One of two tasks remains unchecked. The dependent billing item is held. |
| Spec Kitty | Which package comes next? | The latest dated WP01 transition is done. WP02 declares WP01. |
| OpenSpec | Which planning artifact is missing? | The spec-driven change has no observed design. |
| Kiro | How much task evidence is available? | Two checkboxes, one checked. The IDE's wave ordering is unknown. |
| BMAD | Who needs to intervene? | The second story depends on the first and requests human participation. |
| ZeeSpec | Does the input system block work? | The inventory reference is technical. It does not impose a work order. |
| Markdown | Can billing start first? | The explicit dependency puts booking first. The fenced example is excluded. |

## Interfaces

`status` lists units, recorded states, document evidence, checkboxes, contradictions and next review actions. `roadmap` shows document dependency levels from explicit prerequisites. A group is a topological layer, never a guarantee of safe parallel execution. No group means insufficient information or no eligible work.

`impact --base <revision>` reuses `changes` to seed a traversal from changed requirement and task definitions and changed planning files in scope. The JSON includes the source change report. Follow `affected[].via` back to the first changed unit. A changed planning file seeds the units that cite it, including OpenSpec `.openspec.yaml` metadata and Spec Kitty snapshots. Changes to implementation code or external trackers alone do not seed this report.

All three accept a local folder, `--feature`, repeated `--path` or `--changed`, plus `--language en|es` and `--json`. Select one scope at a time; every surface refuses a combination, impact with `--changed` included. A folder inside a git work tree is read from the toplevel, as `analyze <folder>` is: feature IDs, `.spectorque.json` and root-relative paths are the repository's, `--path` is relative to the folder, and `--feature` may be given relative to the folder or to the repository root. `--changed` counts the whole work tree's changes, so it is refused with a subfolder; run it on the work tree root. With `--changed`, status and roadmap read the features changed since an optional `--base <revision>`. Impact always needs `--base`; with `--changed` it reads the whole work tree, so that dependants in other features are found, and lists only the changed and affected units. Paths outside the scope stay unresolved. Each command exits 0 once the report is printed and 2 when no report can be produced (scope, base or input error).

The JSON envelope is `StatusReportV1`: `schemaVersion` 1.0, `view`, `units`, `groups`, `affected`, the selected scope and, for impact, the change report. Its types are in `src/core/types.ts` and its runtime schema, `statusReportSchema`, in `src/node/schemas.ts`. Every signal and problem cites a document and a line. The read-only MCP tool `spectorque_status` takes `view`, `feature`, `paths`, `changed`, `base` and `issues` and returns the same report. Use the host export `readPlanning(root, view, options)` for an in-process read. CLI, MCP and the workbench server all call it, so they accept the same scopes.

In the workbench, open **Planning**, the last tab of the review below the score. It opens by itself when an imported folder has only planning files. It reads your planning files and does not change the EPIC score or the downloaded report. **Status** shows what needs review. **Roadmap** shows the order from declared dependencies. Next steps cite their evidence. Source buttons open a cited line when the editor has the same document revision. Saved projects read from disk on demand. Impact uses the server's comparison base: the `--base` it started with, the remote default branch in a `serve --changed` session without one, and otherwise HEAD. Under **Import**, use **Import project folder** to keep project-relative paths and read recognized planning files, including Spec Kitty, BMAD and OpenSpec metadata. A folder with only planning metadata can still show Status and Roadmap. Planning-only files stay out of the EPIC assessment and its exports. **Import files** accepts individual Markdown documents. Planning metadata is cited by path and line.

[![Planning on the Roadmap view of a synthetic Spec Kit project, with dependency levels and the cited roadmap lines of each item](assets/workbench/planning.jpg)](assets/workbench/planning.jpg)

The browser accepts up to 25,000 files in the folder selection, including ignored files. Up to 500 recognized files can be read, with a limit of 1 MB per file and 16 MB in total. Folder imports use built-in recognition rules. Open the project from disk for Git comparisons, project settings in `.spectorque.json`, and hidden files the browser may omit, such as `.openspec.yaml`.

## Evidence and limits

- Status strings are declarations. A checked box shows only its document state. Scores and human confirmations are separate.
- One status vocabulary serves every check, in English and Spanish, and every English word has a Spanish counterpart: `done`, `verified`, `completed`, `hecho`, `verificado` and `completado` close an item; `planned`, `in progress`, `pending`, `backlog`, `planificado`, `en curso`, `en progreso`, `pendiente`, `por hacer` and the native lanes before done (Spec Kitty `claimed`, `doing`, `for_review`, `in_review`, `approved`; BMAD `ready-for-dev`, `review`) and their Spanish forms (`asignado`, `haciendo`, `para revisión`, `en revisión`, `aprobado`, `listo para desarrollo`, `revisión`) keep it open; `blocked`, `bloqueado` and `bloqueada` stop it; `dropped`, `deferred`, `parked`, `superseded`, `undecided`, `needs info`, `cancelado`, `aplazado`, `aparcado`, `sin decidir`, `necesita información` and similar retire it. Accented Spanish words are also accepted without the accent. Case, surrounding spaces and the separator (`in progress`, `in_progress`, `in-progress`) do not matter, and states conflict only across these classes: `done` in a roadmap and `hecho` in its spec agree. Other values are shown but never establish completion.
- Markdown recognizes explicit `Status:`, `Depends on:`, `Milestone:`, `Supersedes:`, `Superseded-by:`, `Upstream:` and `Downstream:` lines, and their Spanish forms `Estado:`, `Depende de:`, `Hito:`, `Sustituye a:` and `Sustituido por:`. Fenced blocks and HTML comment blocks (`<!--` to `-->`) are ignored. `Dependencies:` is read only from front matter, such as a Spec Kitty work package's, never from prose. Inside a roadmap, use local item IDs. In a WP, use WP identifiers. An explicit `none` differs from an absent dependency field.
- Every reference that contains a slash, `Spec dir` included, is relative to the workspace root; a roadmap in `app/.specify/memory/` links `Spec dir: app/specs/001-a`. When such a path resolves only from the folder of the citing document or roadmap, the item is reported as `ambiguous-path` and stays unresolved: write the root-relative path. `Spec dir` accepts any folder name, accented letters, spaces and parentheses included, `\` separators and surrounding quotes. An empty or absolute value, `.` or `..`, an empty or space-padded segment, or a control character marks the item invalid at that line, so it never counts as finished; a folder that names no feature is unresolved.
- Roadmap items use headings such as `### 001 — Booking [status: planned]` with optional `Spec dir: specs/001-booking`. Table layouts are reported as unsupported. No roadmap is required. A decision written under an item belongs to that item. An item with a `Spec dir` takes over that feature after every reader has run: its own checkboxes and the feature's add up, and the feature's states, problems and native metadata (OpenSpec readiness, BMAD refinement and checkpoints, Spec Kitty lanes) count for the item.
- Spec Kitty work packages are `tasks/WP01-name.md` files, in any letter case, as the classifier reads them. The reader uses the latest dated lane event with event ID as the tie-breaker. Annotation deltas do not move a WP. An unreadable event log leaves every work package of its feature with the problem at the failing line. A snapshot is compared with the log at the line of each work package. This is a read-only projection of lane events, without all native transition guards.
- BMAD focuses on ticket trees in 7.2.0 and 7.2.1. The index supplies ordering, IDs and explicit prerequisites. Leaf front matter supplies status and refinement; a second story for the same ticket is reported as a duplicate and not applied. Sibling dependencies and explicit cross-epic IDs resolve within the initiative. Unsupported cross-epic references remain unresolved. Legacy sprint state is flagged and older Markdown remains readable.
- OpenSpec checks the standard spec-driven artifact set when the change declares it. Project-local version 1 schemas under `openspec/schemas/<name>/schema.yaml` support explicit Markdown filenames and final `*.md` or `**/*.md` patterns. The reader matches paths in scope and checks `requires` without executing instructions. It may read the selected schema outside a narrowed change folder. Missing, cyclic or unsupported schemas require review. One document can match multiple rules, which triggers a shared-evidence warning. The artifact status means file presence, independent of implementation. Kiro's private IDE state is unavailable. Generic prose never establishes global priorities or dates.
- The workspace index applies its ordinary exclusion, symlink, depth, scope and size rules. Planning also limits document text to 16 million characters, units to 5,000 and combined tasks and links to 30,000; beyond these the report is refused. A Markdown line over 16,384 characters marks only that document invalid, at its line. A leading byte order mark is ignored. Malformed YAML, TOML or JSON is reported the same way, at the line the parser names, or line 1 when it names none. A work package or OpenSpec change whose metadata cannot be read carries the problem itself, so it never counts as finished.
- Titles, states and IDs are untrusted text: line breaks become spaces and control and format characters (bidirectional marks, zero-width characters) are removed before they are shown.
- For optional tracker comparison, place a local `issues.json` in the workspace root with a single project's export, e.g. `[{"number":42,"state":"OPEN"}]`. Use `Issues: #42` in the relevant document. Request `--issues` explicitly. It reports discrepancies without contacting or modifying a tracker. A missing row means unknown coverage. The file is read by name even when git ignores it, so keep private exports out of commits with `.gitignore`. It must be a regular file of at most 1 MB: links, pipes and folders are refused, and its contents are never repeated in an error.

## Compatibility and adoption

Run `node --import tsx scripts/check-planning-upstream.mjs` for pinned public examples. Add `--current` to check upstream default branches. These developer checks require network access. The weekly workflow runs both and fails when an example no longer reads as expected, which is how it reports format drift; it never repins data. It samples BMAD checkout, a Spec Kitty migration history, Spec Status supersession, OpenSpec tasks and the ZeeSpec layout. Kiro coverage uses original examples. No upstream implementation is bundled.

For a voluntary pilot, use the same booking scenario in three groups. Compare the stable build with its current guide, the stable build with the improved guide, and this planning build with the improved guide. Record time to first correct finding, false blockers, unresolved items and whether the participant can locate the source. Keep synthetic runs separate. Use the existing [listing measurement log](listing-search-measurements.md) at publication and days 7, 30 and 90. Report search visibility, downloads and voluntary repeat use separately. Do not equate downloads with active users. No telemetry is collected.

## Inspect an offline Lifecycle snapshot

The initial Lifecycle read path accepts a versioned snapshot JSON file explicitly selected by the user. Run `spectorque lifecycle-snapshot fixtures/lifecycle/jira-cloud-en.json` for the scope, capture revision, coverage and item identities. Add `--item 10042` to see the field fragments with their original line ranges and revisions. Use `--language es` for Spanish presentation or `--json` for the same selected data as JSON. An unknown item is rejected without widening scope.

In the Workbench, choose **Inspect a Lifecycle snapshot** under **Sources**, select the file and choose an item. The browser reads the file into memory. Clear the snapshot to discard it from the view. Original HTML and ADF fragments are displayed as text. Imported snapshots carry no live access or freshness guarantee and stay outside local Markdown assessment and planning. Treat snapshot files and any explicit exports as private when they contain provider data.

See the [synthetic booking fixtures](../fixtures/lifecycle/README.md) for all three provider formats. See the [provider matrix](lifecycle-provider-feasibility.md) for live operation prerequisites.

### Work with a provider from the CLI

Only `lifecycle-read`, `lifecycle-list` and `lifecycle-reconcile --apply` or `--recover` ask a provider, and only when you run them. Credentials come from the [environment variables of `lifecycle-read`](lifecycle-provider-feasibility.md#capture-selected-items-from-the-cli), never from an argument.

```sh
spectorque lifecycle-list azure-devops areas --tenant sandbox --project Lab
spectorque lifecycle-list azure-devops types --tenant sandbox --project Lab --area 'Lab\Booking'
spectorque lifecycle-list jira-cloud items --tenant sandbox --project LAB --scoped-token --json
spectorque lifecycle-setup capture.json > profile.json
```

| Provider | Lists |
|---|---|
| Azure DevOps | `areas` (with `--project`), `types` and `items` (with `--project` and `--area`) |
| Jira Cloud | `fields` (paragraph fields that can hold acceptance criteria), `types` and `items` (with `--project`) |
| GitHub Projects | None: `lifecycle-read` reads the whole Project and names what it did not read |

- A list is text in English or Spanish (`--language`), or data with `--json`. It says when it is incomplete; the counts of types are then lower bounds. It names the types that are not read, with their count. It holds private text.
- An unknown or invalid project or area is an error. The command never asks for a wider scope instead.
- `--scoped-token` is for a Jira API token with scopes, in `lifecycle-list` and `lifecycle-read`: the token goes only to `api.atlassian.com` for that site. Without the option it goes only to the site. The option only reads: `--account-id`, `--apply` and `--recover` refuse it.
- `lifecycle-read` names on standard error the item types and fields that it did not read, with their count.
- `lifecycle-setup` proposes a source profile from a capture. It reads that file only and writes nothing: the profile is on standard output, and what to review is on standard error. It proposes no `types` mappings: add the ones that you need.
- To check a saved capture, run `lifecycle-snapshot <file> --profile <profile>`. To refresh it, run `lifecycle-read` again and compare the two with `lifecycle-snapshot --base-snapshot`.
- To export a result, run `lifecycle-assess --output <file>`.

### Contract versions 1.0 and 1.1

A snapshot and a profile are version 1.0 or 1.1. Both are read, and a 1.0 file gives the same output as before. The live readers write 1.1; what each one records is in [the provider notes](lifecycle-provider-feasibility.md#what-a-live-capture-records). SpecTorque 0.6.x rejects a 1.1 file.

A 1.1 snapshot records more, and says when it does not know:

- Each item has `type` (the name the provider uses, with its `id` when two types share a name; `REDACTED` means the provider did not disclose the type), `parent`, `links`, `stateCategory` and `milestones`. `dependencies` is unchanged and stays the only record of "depends on".
- The capture has `unread`, the items left out with their reason. It names only items that are not in `items`, each one once, by the identifier that was requested; a redacted card stays in `items` with what was forbidden. Without `count` there are at least the listed items and the total is unknown.
- The capture has `milestones` with their own coverage (`observed`, `partial`, `unknown` or `forbidden`; the last two list none). `start` and `due` are ISO dates or date-times, and `state` is the provider's own word.
- A link `target` is untrusted data: only an `https:` destination may be made clickable.
- A field can also be `forbidden`, which needs an explicit answer from the provider, or `not-applicable`, when the type does not have it. A missing item or an omitted value is not proof of either.
- An item is `observed` when its text fields, parent and dependencies were read. Links and milestones have their own coverage. A capture is `complete` only if, in addition, `unread` is empty.
- In 1.0 everything above is unknown, except the parent that a GitHub capture recorded as `parent-project-item`. Comparing a 1.0 capture with a 1.1 one reports no change in the new members.

A 1.1 profile can also map provider types to kinds (`types`; two entries cannot have the same type `id`; `lifecycle-read --profile` [reads with them](lifecycle-provider-feasibility.md#how-a-type-becomes-a-kind)), record the items chosen as each feature and where its plan is (`features`), and name the milestone object (`milestone`). A plan can be a repository document or an item, also in external-only mode.

### Check mappings and compare revisions

Pass `--profile <file>` to check a portable source profile against the selected snapshot. A profile identifies exactly one provider, project, scope and storage mode. It maps fields by item type and stable field ID. In hybrid mode technical design and planning default to local authority. Other mapped fields default to the external source. Override authority in the profile when needed. A binding can record former display keys and, in hybrid mode, a relative local path. Lookup uses the stable item ID. Ambiguous associations and omitted rows remain visible. This check parses no credentials and establishes no provider consent. It opens no mapped path unless you pass `--root <folder>`: then it reports, without reading content, whether each mapped document and repository plan is a file of that folder (found, not found, for example on another branch, or not checkable, such as a folder or a link that leads outside). The association by item ID does not change with the file.

A profile with `features` also lists each chosen feature, its items and its plan. An item in more than one feature, an item absent from a complete, unfiltered GitHub Project capture and a plan document that does not exist are reported. In any other capture an absent item is unknown, as a binding, a feature member or a plan item: a partial or filtered capture may leave it out, and Jira and Azure DevOps read only the requested IDs. The text says `not in this capture; that does not prove it was removed`, and keeps `unknown` for an item that the capture holds without its content; `--json` gives the state `unknown` to both. The members of a feature without `items` are not inferred.

### Rebind a profile to another source

A profile and a capture must share provider, origin, project, mode and scope. When the source changes, `lifecycle-rebind` shows the previous and the new identity and prints a proposed profile. It writes nothing: review the proposal and save it yourself.

```sh
spectorque lifecycle-rebind current.json --profile profile.json
```

- Another scope keeps the bindings and features. So does another Azure DevOps or GitHub domain with the same project ID, and the field, type and milestone mappings are kept too. Check that a project with a new domain is the same one: an ID alone does not prove it.
- Another Jira site removes the bindings and features, even with the same project ID, because numeric IDs can repeat between sites. Field, type and milestone mappings are kept; check them.
- Another project removes the bindings and features, because item 42 of another project is another item. Field, type and milestone mappings are kept; check them.
- Another provider also removes those mappings.
- The storage mode is not changed: a capture of the other mode is rejected.

A converted draft keeps its card ID, so its binding stays. `--base-snapshot` shows the change of content.

Pass `--base-snapshot <file>` to compare two captures of the same provider, origin, project, scope, mode, language and observation type. The report records observed content, revision and explicit presence changes. Omitted or unreadable data stays unknown. Potential impact follows observed dependency edges and their positions in the snapshot. A dependency link cannot establish implemented behavior. Select an exact `--item` with `--json` to include before and after original fragments for changed fields on that item.

```sh
spectorque lifecycle-snapshot fixtures/lifecycle/jira-cloud-en.json \
  --profile fixtures/lifecycle/jira-profile.json \
  --base-snapshot fixtures/lifecycle/jira-cloud-base.json \
  --item 10042 --json
```

### Status and roadmap of a capture

Add `--view status` or `--view roadmap` to report on one capture. No credential or network access is used.

```sh
spectorque lifecycle-snapshot fixtures/lifecycle/github-projects-en-1.1.json --view roadmap
```

- Each item shows the state that the provider and the mapped `state` fields declare. A GitHub Issue that is closed while its Project `Status` says otherwise, or the reverse, is reported and counts as unknown. Without a state category the provider's state field is one more declaration, and GitHub's `OPEN` and `CLOSED` are compared too. In a capture, `Todo` counts as open work. An item that was not read in full says so.
- Progress gives closed items and the total, with unknown items apart and removed items outside the total. What the capture did not read counts as unknown; without a number for it, the total is a lower bound.
- A prerequisite blocks only when the capture proves it unfinished. A prerequisite that is missing from the capture, or whose state is unknown, is listed apart. So is one that is cancelled or declared done or closed without proof, and a closed item with an unfinished prerequisite, open tasks or a cycle, which also holds back the closed items that require it.
- Review and next step use the words of the planning `status` report. Cycles of parents or of dependencies are named.
- Links to commits, pull requests or tests are cited as recorded. They do not verify implementation.
- `roadmap` adds the dependency levels, without the items declared done or closed; `--item` keeps the level of the whole capture. A milestone that an item cites and the capture lacks is listed as not captured. It also groups the captured milestones. A profile `milestone` keeps only that provider object.

A 1.0 capture records no state category, type or links, so its items are reported as unknown. The live readers write 1.1, but some data stays unknown for now: the state category of an Azure item when Azure does not give the states of its type; and the milestones of every provider.

With `--base-snapshot`, the comparison also reports changes of parent and of links between two 1.1 captures (of links only where both captures read all of them, which Jira captures never do), and potential impact follows parents, child links and blocking links besides dependencies. A blocking link that is added or removed reaches the item that it blocks.

### Assess a capture

`lifecycle-assess` scores the items of a capture as it scores local specifications. It reads local files only: no credential and no network access is used.

```sh
spectorque lifecycle-assess capture.json
spectorque lifecycle-assess capture.json --feature 10093 --plan-file specs/001/plan.md
spectorque lifecycle-assess capture.json --feature BOOK-1 --plan-item BOOK-9 --output private-report.md
```

- Without `--profile`, the description of every item and the acceptance criteria that the capture holds are read, and the [default features](rubric.md#the-default-features-of-a-capture) are assessed. A profile gives the fields to read and, if it has `features`, the features to assess with their plans. A chosen feature without `items` is the default one. One with `items` keeps its certain gaps: what the capture names under or above its items and does not hold (also through a pull request, an archived card or an item outside the scope), and a chosen item that was not read. Unread items without a known place do not block its total: a note says how many and which (up to 12 of each kind in the terminal) and that the profile chose the items. An unknown parent is asked only of a feature without `items`. Items that were read and are in no feature of the profile are named (the first 12 in the terminal, all of them in the report and the data). A profile feature that cannot be assessed does not stop `--feature` of another one, and is said. A plan file that a profile names is not opened, so it counts as not read: pass it with `--plan-file`.
- There is one result per feature and no total of the capture. `--feature` takes the ID of the item that names the feature, or else its key; a key that names several items is refused with their IDs. It keeps all that leaves the default one incomplete, unread items without a known place included.
- `--plan-item` (an item, by ID or key) and `--plan-file` (a Markdown file) choose the plan of one feature: they need `--feature`, and only one of them is taken.
- Items are named by their key and title; the ID is written when an item has neither, or when you need it for `--feature`.
- A feature without a total names what is missing or was not read. An unread item is not taken to be absent. A capture with nothing to assess says why: what was not read, that a 1.0 or partial capture does not record it, and its pull requests, archived cards and cards without content.
- `--json` prints the results as data, in English. `--output <file>` writes the private Markdown report, or the data with `--json`, and is the only write; it does not replace an existing file, and only your user can read the new one (mode 600, where the system has file modes). Both hold the text of private items, and so does what the command prints: store it where only the right people can read it.
- `--language es` presents text in Spanish.
- `--min <0-30>`, `--require-complete` and `--fail-on-open` are the thresholds of `analyze`, applied to each feature. A threshold that fails exits 2, and standard error names the feature and why. A feature without a total fails `--min` and `--require-complete`, with what is missing. So does a capture without a feature to assess. A profile feature that cannot be assessed is an error with exit code 1, unless `--feature` chooses another one. `--fail-on-open` fails on an open decision, such as `NEEDS CLARIFICATION`, in the text of the feature. One failing feature fails the command. The result is still printed or written.

### Review wording in selected fields

Add `--review-fields` with an exact `--item` and a `--profile`. The review applies the engine's line-local diagnostics to mapped requirement and acceptance criteria prose. It reports vague wording, pronoun subjects, missing identifiers and compound obligations. It keeps generated metadata outside the reviewed text and does not calculate an external EPIC score.

Markdown and plain text citations use the original field line. HTML citations include the original source line range and UTF-16 offsets. ADF citations include a JSON Pointer to the relevant paragraph. Every citation records the provider field ID and its revision. Supported list and table contents are reviewed as separate prose blocks with their own locations. Unsupported or incomplete markup reduces the reported coverage.

This review gives no findings in quotes, code blocks and headings. Under each field the report says how many it left out, as in `Not evaluated by this review: 1 quote, 2 code blocks`, and says nothing when there are none. They do not make the coverage partial. In Markdown, an ID in a heading still identifies the requirement below it. The count is only about this review: the practices of a local specification do read that text.

With `--json`, each entry of `review.coverage` has an optional `notEvaluated` object with `quotes`, `codeBlocks` and `headings`. Zero means that nothing was left out. Without the object the count is unknown: the field could not be read, or the review comes from an earlier version. In a field with partial or unsupported coverage the count covers only the markup that could be read, so zero does not mean that nothing was left out.

- Only blocks with text count, and only the outermost: a quote with a heading, code or another quote inside is one quote.
- In HTML these are `<blockquote>`, `<pre>` and `<h1>` to `<h6>`; in ADF, `blockquote`, `codeBlock` and `heading`.
- In Markdown and plain text a quote is a run of lines that start with `>`, a heading is a line that starts with `#`, and a code block goes from a line of three backticks or tildes to the next one, or to the end of the text. Words on the backtick or tilde line itself are not counted as text, unless the block opens and closes on that line with backticks. A heading underlined with `===` or `---`, and code marked only by its indentation, are reviewed as prose, so they do not count.

### Reconcile mapped lifecycle fields

Use a hybrid source profile and three snapshots of the same provider, project and
scope. Pass the snapshot of current local field values, the current provider
snapshot and the last verified common snapshot. The local snapshot must use hybrid
mode. A capture from `lifecycle-read` can serve as the provider snapshot. Values
must use the same evidence
format. The report compares original field values and includes the three capture
revisions. It pairs items by stable ID even after their display keys change.

```sh
spectorque lifecycle-reconcile local.json provider.json --profile hybrid.json --base-snapshot common.json
```

For an explicit first binding, use `--first-binding` in place of
`--base-snapshot`. Missing observations remain unknown, and a field without
permission is `forbidden`, which only GitHub Projects captures record. For a
confirmed retirement, select the previously observed field with `--retire-item`
and `--retire-field`; the provider snapshot must record the field as empty, or be
a complete, unfiltered GitHub Project capture without the item. A Jira or Azure
DevOps item that is gone cannot be confirmed as retired, because the provider
does not distinguish deletion from lost access. Reconciliation prints a report.
A proposal destination indicates that an edit came from the side that does not
own the field.

Add `--plan-for <account-id>` to preview field updates against the common snapshot.
The plan includes the selected account, current workspace, source and mapping
revisions, original before and after evidence and a digest. The account identifies
the intended reviewer context. The preview records the execution mode as unknown
until the provider capability has been checked.

Use one `--select-operation <id>` argument per operation to preview a selection
from the plan. The selection includes its own digest and requires every
predecessor of a selected operation.

For a live acceptance-criteria update, obtain the stable actor ID with
`lifecycle-read --account-id` and the same provider arguments. Add `--apply`,
`--tenant`, `--project`, `--ids` and either `--area` or `--criteria-field` to the
reconciliation plan command. A Jira read works without `--criteria-field`, but a
write or `--recover` is refused without it. The terminal shows the exact checked plan and asks
for its batch digest. Azure validates the update and guards the write with the
work item revision. Jira checks field editability and waits for the operator's
manual edit. Both reread the target independently and record the outcome in
the private Lifecycle receipt directory. For a compensation, use a fresh
capture and approve a separate batch.

Use `--recover` in place of `--apply` to independently reread the target of an
interrupted batch. Supply the original local, provider and common captures,
account and operation selection. Their revisions reconstruct the original batch
digest, which must match the private receipt. Recovery reports each started
operation's observed outcome. Unstarted successors require a fresh reviewed plan.

Execution and recovery share an exclusive per-batch marker. A live executor
therefore prevents recovery from modifying its journal concurrently. A marker
left by a terminated process requires operator inspection of the original journal
and confirmation that the executor has stopped before removal and recovery.

Recovery reports `complete: false` until every selected operation is verified.
A torn final journal record is preserved in a private `.torn` sidecar and the
last complete prefix is used for independent readback. A journal without a
complete header remains unavailable for automatic recovery.

For a local destination, bind the item to a workspace Markdown path in the hybrid
profile. The local field evidence carries the hash of the complete file and the
first line and exact original excerpt. The reviewed update replaces that excerpt,
preserves surrounding bytes, checks the file hash under the workspace write lock
and independently rereads the complete result. Provider identity and field revision
are refreshed immediately before the local effect. Before a local effect, the private receipt records the expected whole-file hash.
Recovery after restart independently reads that file and compares the recorded
hash. Older receipts that lack this evidence remain uncertain.

Select one local field update per file in a batch. After each verified update,
capture the file again before planning the next field, so its whole-file hash
reflects the current content.
