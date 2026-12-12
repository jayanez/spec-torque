# Planning reports in SpecTorque 0.5

The development build reads the project's own files. No conversion, network access, model or persistent planning database is required. The published 0.4 CLI predates these commands.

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

`impact --base <revision>` reuses `changes` to seed a traversal from changed requirement and task definitions and changed planning files in scope. The JSON includes the source change report. Follow `affected[].via` back to the first changed unit. Changes to implementation code or external trackers alone do not seed this report.

All three accept a local folder, `--feature` or repeated `--path`, `--language en|es`, and `--json`. Status and roadmap also accept `--changed [--base <revision>]`. Select one scope at a time. Paths outside the scope stay unresolved. The JSON envelope has `schemaVersion` 1.0, `view`, `units`, `groups`, `affected` and the selected scope. The same read-only MCP tool `spectorque_status` takes `view`, `feature`, `paths`, `changed`, `base` and `issues`. Use the host export `readPlanning(root, view, options)` for an in-process read.

In the workbench, open **Status and planning**. Saved projects read from disk on demand. Impact defaults to HEAD if the server has no comparison base. Browser-only imports operate on loaded Markdown and have no Git comparison. The source buttons open documents already available in the active set.

## Evidence and limits

- Status strings are declarations. A checked box shows only its document state. Scores and human confirmations are separate.
- Markdown recognizes explicit `Status:`, `Depends on:`, `Milestone:`, `Supersedes:`, `Upstream:` and `Downstream:` lines. Use exact project-relative unit IDs. Inside a roadmap, use local item IDs. In a WP, use WP identifiers. An explicit `none` differs from an absent dependency field.
- Roadmap items use headings such as `### 001 — Booking [status: planned]` with optional `Spec dir: specs/001-booking`. Table layouts are reported as unsupported. No roadmap is required.
- Spec Kitty uses the latest dated lane event with event ID as the tie-breaker. Annotation deltas do not move a WP. A snapshot is compared with the log. This is a read-only projection of lane events, without all native transition guards.
- BMAD focuses on ticket trees in 7.2.0 and 7.2.1. The index supplies ordering, IDs and explicit prerequisites. Leaf front matter supplies status and refinement. Sibling dependencies and explicit cross-epic IDs resolve within the initiative. Unsupported cross-epic references remain unresolved. Legacy sprint state is flagged and older Markdown remains readable.
- OpenSpec checks the standard spec-driven artifact set when the change declares it. Project-local version 1 schemas under `openspec/schemas/<name>/schema.yaml` support explicit Markdown filenames and final `*.md` or `**/*.md` patterns. The reader matches paths in scope and checks `requires` without executing instructions. It may read the selected schema outside a narrowed change folder. Missing, cyclic or unsupported schemas require review. One document can match multiple rules, which triggers a shared-evidence warning. The artifact status means file presence, independent of implementation. Kiro's private IDE state is unavailable. Generic prose never establishes global priorities or dates.
- The workspace index applies its ordinary exclusion, symlink, depth, scope and size rules. Planning also limits document text to 16 million characters, a Markdown line to 16,384 characters, units to 5,000 and combined tasks and links to 30,000.
- For optional tracker comparison, place an indexed local `issues.json` in the workspace root with a single project's export, e.g. `[{"number":42,"state":"OPEN"}]`. Use `Issues: #42` in the relevant document. Request `--issues` explicitly. It reports discrepancies without contacting or modifying a tracker. A missing row means unknown coverage. Keep private exports out of commits.

## Compatibility and adoption

Run `node --import tsx scripts/check-planning-upstream.mjs` for pinned public examples. Add `--current` to check upstream default branches. These developer checks require network access. The weekly workflow reports changes without repinning data. It samples BMAD checkout, a Spec Kitty migration history, Spec Status supersession, OpenSpec tasks and the ZeeSpec layout. Kiro coverage uses original examples. No upstream implementation is bundled.

For a voluntary pilot, use the same booking scenario in three groups. Compare the stable build with its current guide, the stable build with the improved guide, and this planning build with the improved guide. Record time to first correct finding, false blockers, unresolved items and whether the participant can locate the source. Keep synthetic runs separate. Use the existing [listing measurement log](listing-search-measurements.md) at publication and days 7, 30 and 90. Report search visibility, downloads and voluntary repeat use separately. Do not equate downloads with active users. No telemetry is collected.
