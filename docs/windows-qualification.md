# Windows qualification (#34)

Spanish: [Calificación en Windows](windows-qualification.es.md).

This page records how SpecTorque is qualified on Windows x64 and Windows 11 ARM64 for the packaged hosts, what is automated in GitHub Actions, what only an owner on a real machine can observe, and which combinations nobody can observe yet. It adds no result by itself: results are appended to [qualification](qualification.md) and [compatibility](compatibility.md) from real runs.

**Two evidence classes, never mixed.** `ci-hosted` is an installed package driven by its real client on a GitHub-hosted runner (`windows-latest`, `windows-11-arm`). `installed-desktop` is an installed Desktop application observed by its owner. A hosted run says nothing about a Desktop, a signed-in account or a model turn, and the owner's record never counts for a hosted row. The tooling refuses to mix them.

## The evidence record

Every Windows job turns its client script's own evidence into one record (`scripts/qualification-evidence.mjs`), as JSON and Markdown. The Markdown goes into the job summary and both files into the uploaded artifact (`.spec-torque/evidence/<host>-<variant>.json|md`).

| Field | Meaning |
|---|---|
| `evidenceClass` | Always `ci-hosted` for a job. |
| `os` | Windows version (`os.release`, `os.version`), architecture, runner label and image, and `emulated` when Node.js is not the runner's architecture. |
| `client` | Client name and version as the client reports it. |
| `package` | SHA-256 of the installed artifact (ZIP, VSIX or the built runtime). A digest that the client script and the installed file disagree on stops the record. |
| `trust`, `profile` | Trust mode exercised (`trusted`, `untrusted-and-trusted`, `restricted`, `not-exercised`) and profile (`isolated`). |
| `fixtures` | The exact fixtures, each with a SHA-256 over its sorted paths and file hashes. |
| `cases` | Each case `passed`, `skipped` or `failed`; skipped and failed cases carry a reason. |
| `scenarios` | The thirteen scenarios below, each `passed`, `failed`, `not-covered` or `not-applicable`, with the reason. A scenario is `passed` only when the script asserts it **and** its overall result is passed. |
| `result`, `modelPrompts`, `network` | Overall result, model turns observed, and the network boundary with the requests seen. |

A job whose client script left no evidence file still writes a record, with result `failed` and the reason. A record is never dropped to hide a failure.

## What each qualifier asserts

`✓` means the script asserts it; the note says where the route stops. Gaps are not hidden: they appear as `not-covered` in the record.

| Scenario | Claude Code | OpenCode | Pi | Codex CLI app-server | Codex CLI install | VS Code | VS Code restricted |
|---|---|---|---|---|---|---|---|
| `install` | ✓ marketplace and ZIP | ✓ | ✓ | project config only | ✓ local marketplace | ✓ VSIX | ✓ |
| `scopes` (EN/ES) | ✓ | ✓ | ✓ | ✓ whole tree | in app-server | ✓ EN only in the extension host | n/a |
| `evidence` | ✓ | ✓ | ✓ | ✓ | in app-server | ✓ | n/a |
| `rejection` | ✓ | ✓ | ✓ | ✓ | in app-server | ✓ | n/a |
| `guarded-approval` | ✓ | ✓ | ✓ | ✓ | in app-server | ✓ | n/a |
| `stale-source` | ✓ | ✓ | ✓ | ✓ (added for #34) | in app-server | ✓ (added for #34) | n/a |
| `same-scope-refresh` | ✓ | ✓ | ✓ | ✓ | in app-server | gap | n/a |
| `exports` (JSON/ZIP) | ✓ | ✓ | ✓ | ✓ (added for #34) | in app-server | ✓ ZIP added for #34 | n/a |
| `uninstall` | ✓ | ✓ | ✓ | in install job | ✓ | ✓ (added for #34) | n/a |
| `restart` | ✓ | ✓ | ✓ | in install job | ✓ | gap | n/a |
| `workspace-isolation` | ✓ | ✓ | ✓ | in install job | ✓ | gap | n/a |
| `lifecycle-cleanup` | ✓ | ✓ | gap | gap | ✓ cache and processes, not ports | ✓ | n/a |
| `trust-denial` | gap (trust pre-accepted) | n/a | ✓ | gap | gap | in restricted | ✓ |

`scripts/qualification-data.mjs` holds the same table as data, with a note for every cell; `tests/qualification-evidence.test.ts` requires an entry and a reason for each.

## Workflows and triggers

| Workflow | Jobs | Runs on |
|---|---|---|
| `qualify-claude.yml` | Claude Code 2.1.311, `win32-x64`, `win32-arm64` | existing; now also records the evidence |
| `qualify-opencode.yml` | OpenCode 2.1.4, `windows-x64`, `windows-arm64`, `windows-x64-baseline` | existing; now also records the evidence |
| `qualify-pi.yml` | Pi 1.5.2 on `windows-latest`, and now `windows-11-arm` | existing plus the arm64 leg |
| `qualify-windows.yml` | `codex-cli` (Codex CLI 0.170.0: app-server walkthrough and local-marketplace install) and `vscode` (VS Code 1.149.0 archive: trusted run and `--restricted`) on `windows-latest` and `windows-11-arm` | new |

All of them start on `workflow_dispatch` and on pull requests that touch their own files, the packaging scripts, the fixtures, `src/**`, `skills/**` and the package manifests. Nothing runs on a schedule or on every push.

**Cost.** These jobs use Windows runners, `windows-11-arm` among them. For a public repository such as this one, standard GitHub-hosted runners are free and unlimited ([GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). In a private fork or an organization on a private repository the same jobs draw from included minutes and are then billed, with Windows runners costing more than Linux ones. Each job has a timeout (20 to 40 minutes). A change to a client script therefore also re-runs the macOS and Linux legs of that client's existing workflow.

Documentation for the routes: [Codex plugins](https://learn.chatgpt.com/docs/plugins) (the page describes the `/plugins` browser; the `codex plugin marketplace add`, `plugin add` and `plugin remove` commands the install job uses are documented in the [Codex package guide](../integrations/codex/README.md) and by `codex plugin --help` of 0.170.0, and the app-server calls follow the existing `qualify:codex` script), the [Claude Code plugin guide](https://code.claude.com/docs/en/plugins), the [OpenCode plugin documentation](https://opencode.ai/docs/plugins/), Pi through its own `pi install`/`pi remove` commands as the existing qualifier uses them, and [`@vscode/test-electron`](https://code.visualstudio.com/api/working-with-extensions/testing-extension) with [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust).

## Row matrix

Generated from `scripts/qualification-data.mjs` (`node scripts/qualification-evidence.mjs matrix`). Unsupported and inaccessible rows are listed on purpose: an absent row would read as untested rather than as impossible.

| Row | Status | Evidence class | Where | Why |
|---|---|---|---|---|
| `claude-code-win32-x64` | CI-automated | ci-hosted | qualify-claude.yml, job qualify, windows-latest | Claude Code 2.1.311 native package, terminal client in a pseudo-terminal |
| `opencode-win32-x64` | CI-automated | ci-hosted | qualify-opencode.yml, job qualify, windows-latest | OpenCode 2.1.4 TUI in a pseudo-terminal |
| `pi-win32-x64` | CI-automated | ci-hosted | qualify-pi.yml, job qualify, windows-latest | Pi 1.5.2 CLI, RPC and pseudo-terminal |
| `codex-cli-win32-x64` | CI-automated | ci-hosted | qualify-windows.yml, job codex-cli, windows-latest | Codex CLI app-server over stdio plus the common workbench in Chromium |
| `codex-cli-install-win32-x64` | CI-automated | ci-hosted | qualify-windows.yml, job codex-cli, windows-latest | Codex CLI local marketplace install, binding and removal of the Codex ZIP |
| `vscode-win32-x64` | CI-automated | ci-hosted | qualify-windows.yml, job vscode, windows-latest | VS Code archive build, installed VSIX in an isolated extension host |
| `vscode-restricted-win32-x64` | CI-automated | ci-hosted | qualify-windows.yml, job vscode, windows-latest | VS Code archive build with Workspace Trust retained |
| `claude-code-win32-arm64` | CI-automated | ci-hosted | qualify-claude.yml, job qualify, windows-11-arm | Claude Code 2.1.311 native package, terminal client in a pseudo-terminal |
| `opencode-win32-arm64` | CI-automated | ci-hosted | qualify-opencode.yml, job qualify, windows-11-arm | OpenCode 2.1.4 TUI in a pseudo-terminal |
| `pi-win32-arm64` | CI-automated | ci-hosted | qualify-pi.yml, job qualify, windows-11-arm | Pi 1.5.2 CLI, RPC and pseudo-terminal |
| `codex-cli-win32-arm64` | CI-automated | ci-hosted | qualify-windows.yml, job codex-cli, windows-11-arm | Codex CLI app-server over stdio plus the common workbench in Chromium |
| `codex-cli-install-win32-arm64` | CI-automated | ci-hosted | qualify-windows.yml, job codex-cli, windows-11-arm | Codex CLI local marketplace install, binding and removal of the Codex ZIP |
| `vscode-win32-arm64` | CI-automated | ci-hosted | qualify-windows.yml, job vscode, windows-11-arm | VS Code archive build, installed VSIX in an isolated extension host |
| `vscode-restricted-win32-arm64` | CI-automated | ci-hosted | qualify-windows.yml, job vscode, windows-11-arm | VS Code archive build with Workspace Trust retained |
| `opencode-win32-x64-baseline` | CI-automated | ci-hosted | qualify-opencode.yml, job qualify, windows-latest | OpenCode 2.1.4 baseline (no AVX2) x64 build |
| `opencode-win32-arm64-baseline` | Unsupported | none | none | OpenCode publishes no windows-arm64-baseline build (`@opencode/cli-windows-arm64-baseline@2.1.4` is E404). Baseline exists only to avoid AVX2 on x64. |
| `codex-desktop-win32-x64` | Owner-run (installed Desktop) | installed-desktop | none | An installed Codex Desktop needs an interactive, signed-in session and one model turn per native opening; no pinned headless download exists and hosted runners hold no such credentials. |
| `claude-desktop-win32-x64` | Owner-run (installed Desktop) | installed-desktop | none | The Claude Desktop Code tab needs an interactive, signed-in session, and Desktop sends a session's first prompt to the model. The runner cannot drive Desktop. |
| `cursor-win32-x64` | Inaccessible | none | none | Cursor is outside the committed four-host scope and publishes no pinned, unauthenticated headless build; its extension host is a VS Code fork the VS Code rows do not establish. |
| `vscode-installer-win32-x64` | Inaccessible | none | none | CI runs the stable ZIP archive of VS Code; the per-user and system installers are not exercised on a hosted runner. |
| `codex-desktop-win32-arm64` | Owner-run (installed Desktop) | installed-desktop | none | As `codex-desktop-win32-x64`, on Windows ARM64. |
| `claude-desktop-win32-arm64` | Owner-run (installed Desktop) | installed-desktop | none | As `claude-desktop-win32-x64`, on Windows ARM64. |
| `cursor-win32-arm64` | Inaccessible | none | none | As `cursor-win32-x64`. |
| `vscode-installer-win32-arm64` | Inaccessible | none | none | As `vscode-installer-win32-x64`. |

Known limits that are not rows: the Windows firewall rule used for Claude Code and OpenCode blocks the client executable, not the Node.js children it starts; the Codex and VS Code jobs observe egress through a loopback model-provider trap and do not enforce it at the OS layer; terminal clients run in a pseudo-terminal, not in a human-operated Windows Terminal; no screen-reader or other assistive-technology check is made; the record states `emulated` when Node.js does not match the runner architecture but does not refuse it; the fixture list of a record is passed by the workflow, not read back from what the script copied; and the hash chain of the owner record detects an edited, deleted or reordered line, not the removal of its newest lines, so review the appended lines in the pull request.

## Owner-run rows

A hosted runner cannot drive an installed Codex Desktop or the Claude Desktop Code tab. The owner runs a generated checklist on a real Windows machine of the right architecture and pastes the observations back.

```sh
node scripts/qualification-owner.mjs list
node scripts/qualification-owner.mjs checklist --row codex-desktop-win32-x64        # steps, PowerShell facts, one question per scenario
node scripts/qualification-owner.mjs checklist --row codex-desktop-win32-x64 --template > evidence.json
node scripts/qualification-owner.mjs file evidence.json --dry-run                   # validate only
node scripts/qualification-owner.mjs file evidence.json                             # append to qualification/installed-desktop.jsonl
node scripts/qualification-owner.mjs verify
```

The script refuses `ci-hosted` evidence, CI provenance (run, runner, workflow), a row that is not owner-run, another architecture, any scenario left undecided, a skipped or failed scenario without a reason, and anything that looks like a credential. The record is append-only: each line carries the digest of the previous one and its own, so an edited line is detected. It posts nothing; the owner commits the appended line.

## Results

Hosted results are recorded from real runs only. No Windows run of the new jobs existed when this page was written; the first results are appended to [qualification](qualification.md) and [compatibility](compatibility.md) with the run links. Narrow successor issues for rows that stay unqualified are drafted from the matrix above, one per client that still needs an installed Windows run.
