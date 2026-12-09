# Compatibility and observed qualification

The current release is the [0.3.2 prerelease](releases.md); earlier releases are [0.3.1](https://github.com/jayanez/spec-torque/releases/tag/v0.3.1) and [0.3.0](https://github.com/jayanez/spec-torque/releases/tag/v0.3.0), and earlier previews are [0.2.0](https://github.com/jayanez/spec-torque/releases/tag/v0.2.0) and [0.1.0](https://github.com/jayanez/spec-torque/releases/tag/v0.1.0). Each row records observed host behavior for the version it names, primarily from the November 18 to 20 qualification; a marketplace listing is not a qualification. Rows for 0.3.0 are added as the installed packages are observed. Model turns for MCP/skill use and Desktop opening are documented in the host runbooks.

| Surface | Version observed | Observed evidence | Remaining qualification |
|---|---|---|---|
| Node core / CLI | Node 22.20.0; qualification commands now verify their effective executable | Contract, bilingual, filesystem, HTTP, CLI and real MCP stdio tests pass; TypeScript and production build pass. | Clean-install macOS/Linux/Windows release matrix. |
| Common browser workbench | macOS 27.2.1 arm64, Node 22.20.0, Playwright 1.65.1 | Clean local tarball install. Chromium and WebKit passed 60 cases and the installed Chrome channel passed 30 cases at 375, 768 and 1280 px. Native Safari 27.2 exercised EN/ES keyboard decisions, focus, undo and downloads at its desktop viewport. | Firefox startup blocked on this Mac. Exact-width Safari and manual VoiceOver acceptance remain open. See [common workbench qualification](common-workbench-qualification.md). |
| Claude Code Mod | 2.1.311 | Terminal matrix on GitHub-hosted runners ([run 44298839122](https://github.com/jayanez/spec-torque/actions/runs/44298839122)) with an isolated profile and OS-enforced egress: the same ZIP passed on darwin-arm64, darwin-x64, linux-x64 and linux-arm64 (21 cases) and win32-x64 and win32-arm64 (20; the unreadable-file case is POSIX-only), with no inference request observed. Installed ZIP `spectorque-claude-0.1.0.zip` driven in the real terminal client on macOS 27.2.1 arm64 by `npm run qualify:claude`: EN/ES scope selection, nested evidence, reject without writes, explicit application, stale-source rejection and recovery, common-workbench JSON/ZIP handoff with server shutdown, empty/unreadable/missing-Node errors, and a project-scoped marketplace install and removal, plus host MCP/skill discovery and all six MCP tools over the protocol without writes. One headless model turn per language then used the `spec-review` skill and the MCP tools without writing files. The native harness (`plugin test`) separately covers terminal and desktop render paths with stubs. | Desktop on Windows or Linux, musl builds, automated Desktop runs. See [Claude Code installed package](host-common-qualification.md#claude-code-installed-package). |
| Claude Code in Claude Desktop | Desktop app with bundled Claude Code 2.1.325, macOS 27.2.1 arm64 | Project-scoped install from a local marketplace of the same ZIP. The operator typed `/spectorque` in a Desktop Code-tab session: the native pane rendered the EN and ES fixtures with the same findings and evidence as the terminal; in EN, reject, explicit application (pending decision), stale-source rejection with the external edit preserved, refresh, common-workbench JSON/ZIP handoff and server shutdown on pane close were observed. | ES beyond pane rendering (covered in the terminal), Windows Desktop, automated Desktop runs. See [Claude Desktop](host-common-qualification.md#claude-desktop). |
| Codex MCP | 0.169.0-alpha.11.1 | Real Codex app-server discovers three project skills and six tools; EN/ES source → proposal → common-panel reject/apply → reanalysis/export passed without inference. | Conversational/desktop UI and other OS remain pending. See [qualification and limits](qualification.md). |
| Shared VS Code workbench | VS Code 1.146.0, bundled Node 24.22.1 | Installed VSIX in isolated real extension host: iframe, source/evidence, reject/apply, JSON export, singleton and shutdown passed. Actual Restricted Mode blocks its command. | Codex IDE 26.51111.21308 sidebar coexists in an isolated profile without a submitted turn. Authenticated agent interaction, ES native walkthrough and other OS remain pending. |
| OpenCode TUI | 2.1.4 | The installed ZIP passed EN/ES native session scope, reviewed writes, stale-source recovery and scoped browser export across twelve macOS, Linux and Windows executable variants. | The observed route is the TUI with a local session. See [#6](https://github.com/jayanez/spec-torque/issues/6#issuecomment-6964485668). |
| ThinkRail desktop with Pi package | ThinkRail 0.4.0; `pi-spectorque` 0.2.0 (released ZIP `b475c885…`); macOS 27.2.1 arm64 | Project-local install of the 0.2.0 ZIP. An untrusted project hides `/spectorque` and the project skills; after trust, `/spectorque` and all three skills are discovered. EN/ES: All documents matches the engine; reviewed writes change exactly one line; rejection writes nothing (EN); an external edit during review causes stale-proposal rejection and is preserved; browser handoff JSON and ZIP exports pass with no external requests. No model prompt was submitted. | The 0.2.0 package offers only All documents in ThinkRail, because the scope picker was limited to Pi's TUI mode; the unreleased fix was observed in ThinkRail with both feature scopes matching the engine in EN. The host editor shows the previously submitted text after the first proposal in a chat (the before/after confirmation shows the true original). Pi dialog text is English in ES projects. Other ThinkRail/Pi versions and operating systems, model-backed skill invocation and human accessibility. See [ThinkRail/Pi qualification](host-common-qualification.md#thinkrail-desktop-with-pi-package). |
| Pi CLI | 1.5.2 with `pi-spectorque` 0.1.0 | Clean project-local install, trust and removal controls, extension and skill discovery, EN/ES text and JSON reports, and real terminal refinement with JSON/ZIP workbench handoff passed on [GitHub-hosted macOS, Linux and Windows](https://github.com/jayanez/spec-torque/actions/runs/44178615320). | Other Pi versions and model-backed skill invocation remain unqualified. |
| Codex Desktop viewer | Desktop 26.1117.31558 build 29513, macOS 27.2.1 arm64 | Installed ZIP EN/ES native walkthrough at `4a62ed9`; focused feedback fix at `54a57c2` verified in Desktop in EN and the prior fix in ES. The merged tree `959271f` reproduced the final ZIP digest. Existing profile and bounded model turns were used. See [Desktop qualification](codex-desktop-probe.md#020-candidate-qualification-on-macos-arm64). | Clean OS profile, final fix in Desktop ES, VoiceOver, other macOS architectures and Windows Desktop remain unqualified. Network and exact turn payload were not measured. |
| Cursor / Copilot / Gemini CLI | Not qualified | Connection guidance only. | Real host qualification after the committed four-host scope. |

## 0.2.0 candidate checks

The [post-merge run for PR #40](https://github.com/jayanez/spec-torque/actions/runs/44684548830) passed installed CLI smoke tests on Ubuntu, macOS and Windows, and installed workbench browser checks on Ubuntu. The PR also ran the installed-terminal matrices for [Claude Code](https://github.com/jayanez/spec-torque/actions/runs/44639162600), [OpenCode](https://github.com/jayanez/spec-torque/actions/runs/44639162540) and [Pi](https://github.com/jayanez/spec-torque/actions/runs/44639162654). These results apply to the commits and artifacts in those runs. Check the exact release artifact before extending the results to another build.

The [pilot runbook](pilot-operations.md) tracks participant and release acceptance. Safari with VoiceOver, the wider VS Code workflow and Windows Desktop variants retain the limits in the table.

## 0.3.0 package checks (local, macOS 27.2 arm64, Node 22.20.0)

Observed on 2026-11-26 against the uncommitted 0.3.0 working tree, before publication. They exercise package shape and catalog parsing, not installation from the public registries, and do not extend the qualification rows above.

| Check | Result |
|---|---|
| `npm run pack:hosts` | Five npm tarballs packed and their entry points verified from a clean extraction. The root tarball no longer bundles host integrations. |
| Claude Code 2.1.311 | `SPECTORQUE_CLAUDE_ISOLATED=1 npm run qualify:claude` on `spectorque-claude-0.3.0.zip`: 21 of 21 cases pass in EN/ES, including install and removal through the committed catalog (source rewritten to the archive) at project scope. In the operator's own profile the removal case fails only because a separately installed SpecTorque plugin still answers `/spectorque`. `claude plugin validate .` and `claude plugin validate --profile directory integrations/claude` pass (the second reports advisory notes on two gating hooks without `.catch`). `claude plugin test integrations/claude`: 12 of 12 pass. The pane rendered 0.3.0 with `--plugin-dir integrations/claude`. |
| Codex CLI 0.170.0 | With an isolated `CODEX_HOME`, the committed catalog with its source pointed at the extracted `spectorque-codex` tarball installed `spectorque@spectorque` 0.3.0. The unchanged catalog parsed its `npm` source and failed to install only because the package is not yet published. `npm run verify:codex-package` passed. |
| OpenCode 2.1.4 | `npm run qualify:opencode` on `spectorque-opencode-0.3.0.zip` (darwin-arm64) passes in EN/ES. The extracted `opencode-spectorque` tarball, listed in `cli.json`, opened the native panel in an active session. `opencode plugin add` accepts only registry or git specifiers, so the published package cannot be tried before release. |
| Pi 1.5.2 | `npm run qualify:pi -- <pi 1.5.2> --installed-archive spectorque-pi-0.3.0.zip --terminal-driver <node-pty>` passes: discovery, trust controls, text and JSON reports, RPC scopes and the EN/ES terminal walkthrough with JSON/ZIP handoff. |
| Pi 1.6.1 | The same qualifier stops at the headless text report: with no model configured, Pi 1.6.1 writes a "No models available" warning to stderr, which the check requires to be empty. The SpecTorque report itself is unchanged. `pi install` of the extracted `pi-spectorque` tarball (`--local`) loaded the extension and the three skills; `/spectorque` showed the widget and finding picker offline. |
| VS Code 1.147.0 | The VSIX built by `@vscode/vsce` 4.1.1 installed in an isolated extension host and passed `npm run test:vscode`. |

## 0.3.0 installs from the public registries (macOS 27.2 arm64, Node 22.20.0)

Observed on 2026-11-26 after release [v0.3.0](https://github.com/jayanez/spec-torque/releases/tag/v0.3.0), each in an isolated profile. They confirm that the published packages and catalogs install; they do not repeat the qualification runs above.

| Route | Result |
|---|---|
| Claude Code 2.1.311 | With an isolated `CLAUDE_CONFIG_DIR`, `claude plugin marketplace add jayanez/spec-torque` and `claude plugin install spectorque@spectorque` installed `spectorque@spectorque` 0.3.0, enabled. |
| Codex CLI 0.170.0 | With an isolated `CODEX_HOME`, `codex plugin marketplace add jayanez/spec-torque` and `codex plugin add spectorque@spectorque` installed 0.3.0 from npm with its runtime (`server.mjs`, `viewer.html`, `workbench.mjs`), skills and web assets. |
| Pi 1.5.2 | `pi install npm:pi-spectorque@0.3.0 --local` in a scratch git project installed the package and recorded it in `.pi/settings.json`. |
| npm CLI and MCP | `npx -y spectorque@0.3.0 --help` reports SpecTorque 0.3.0; `npx -y spectorque@0.3.0 mcp` answers `initialize` as server `spectorque` 0.3.0. |
| Listings | npm: five packages at 0.3.0 (`next`, and `latest` as first versions). VS Code Marketplace: `jayanez.spectorque` 0.3.0 pre-release. MCP Registry: `io.github.jayanez/spectorque` 0.3.0. Open VSX: not published, namespace claim pending. |

OpenCode was not reinstalled from npm in this pass.

## OpenCode 0.3.2 package (macOS 27.2 arm64, Node 22.20.0)

Observed on 2026-12-08 for [#204](https://github.com/jayanez/spec-torque/issues/204), from the #204 branch (`develop` at `b8c4533` plus the metadata and README changes, which the ZIP carries). `npm run qualify:opencode` on the rebuilt `spectorque-opencode-0.3.2.zip` (SHA-256 `ffbe8e47626e8d052a1791d99fa6d8eace70c52caf4d1010955772dd9ef54e62`) with OpenCode 2.1.4, darwin-arm64, passed in EN and ES, and `npm run pack:hosts` and `npm run check` passed. The npm registry route was not exercised. Pi was not installed on this Mac, so the Pi package was not re-qualified; its package was packed only.

## Host language (#166)

Observed on 2026-12-03 (macOS 27.2 arm64, Node 22.20.0, Claude Code 2.1.311) from the working tree of #166, before merge. These are automated checks with simulated hosts, not real-client acceptance, and do not extend the qualification rows above. Interactive acceptance in each host is pending.

| Host | Observed | Pending |
|---|---|---|
| Claude Code pane | `claude plugin test integrations/claude`: 25 of 25 pass. With stubbed signals, the `language` setting `spanish` and, with no setting, `LANG=es_ES.UTF-8` render the summary, finding card, scope selector, current line and closing note in Spanish; `language` set to `english` keeps English under a Spanish `LANG`; `SPECTORQUE_LANGUAGE=es` overrides the setting; refused reads leave the pane in English with a dimmed note. `claude plugin validate integrations/claude` passes and lists the variables the pane reads. | The pane in a real terminal and in Claude Desktop with a Spanish `language` setting or locale. |
| Pi | `tests/pi-panel.test.ts` with a scripted Pi UI: under `LC_ALL=es_ES.UTF-8` the scope picker, finding list, widget summary and closing note are Spanish; under `en_US.UTF-8` they are English. | Pi CLI and ThinkRail with a Spanish locale. |
| OpenCode | The shared functions the panel calls (`systemLanguage`, `terminalSummary`, `scopeChoices`, `presentation`) are tested in `tests/host-locale.test.ts`; the TUI itself has no harness in this repository. | The TUI under a Spanish `LANG`. |
| VS Code | `scopeItems` with `languageFor(vscode.env.language)` is tested in `tests/host-locale.test.ts`; the served workbench opened at `/?lang=es` renders Spanish and its toggle switches to English in Playwright (Chromium 1280 px, WebKit 375 px). `npm run test:vscode` was not run. | The extension host with `--locale es`. |

## Detected layout hints

| Family | Main hint | Caveat |
|---|---|---|
| Spec Kit | `.specify/`, `specs/<feature>/` | A generic `specs/` directory is not proof of framework ownership. Installed templates (`.specify/templates/`, preset and extension `templates/`) are not discovered. |
| Spec Kitty | `kitty-specs/<mission>/`, `.kittify/` or explicit header marker | Markdown work packages are grouped by mission. YAML manifests are outside this input path. Installed templates (`.kittify/templates/`, mission and override `templates/` and `command-templates/`) are not discovered. |
| OpenSpec | `openspec/` and change folders | Change proposals are discovered as context. Dated archives have distinct feature IDs and stay outside active analysis. |
| Kiro | `.kiro/specs/<feature>/` | Requirement, design and task basenames determine roles. |
| BMAD | `_bmad/`, `_bmad-output/` | Complex cross-folder story grouping needs explicit selection. |
| ZeeSpec | `.spec/` and question-named Markdown | Direct `what.md` and `how.md` are the spec and plan. Other documented question and dependency files provide context. |
| Generic Markdown / PRD | Candidate basename and content | Arbitrary document semantics are not inferred reliably. |

All detections and all heuristic statuses remain visible in exported assessments. Unsupported context must not become a passing result.

The [format and linguistic corpus](format-corpus.md) records the original
fourteen probes, 28 format-based project sets, focused controls and a
published OpenSpec example. The resulting compatibility evidence is scoped
to the supplied Markdown variants. The lexical comparison uses blind agent
labels. Human calibration remains pending.

## Editor and host matrix (#5)

Observed on 2026-12-08. Each row names its evidence class; the routes, steps and limits are in the [editor and host matrix](editor-matrix.md). The hosted runs below are of commit `1a971d9` on PR #227; later commits only tightened the qualifiers and their tests (strict flags, evidence on early failure) and were re-run locally on macOS arm64. Runs of the final commit are linked from the pull request. Hosted macOS arm64 jobs were still queued when the earlier runs were superseded and are not claimed.

| Surface | Version observed | Class | Observed | Remaining |
|---|---|---|---|---|
| VS Code extension host, Linux | VS Code 1.149.0, linux-x64, xvfb, Node 22 harness | CI-hosted ([run 48125552031](https://github.com/jayanez/spec-torque/actions/runs/48125552031/job/147687445618)) | Packaged VSIX in an isolated extension host: English walkthrough, Spanish display language (Spanish language pack, `vscode.env.language` asserted), Restricted Mode block, and the Codex extension sidebar opened beside the workbench with no turn. | Windows (#34); Linux arm64; human accessibility. |
| VS Code extension host, macOS x64 | VS Code 1.149.0, darwin-x64 | CI-hosted ([run 48125552031](https://github.com/jayanez/spec-torque/actions/runs/48125552031/job/147687445343)) | The same English, Spanish, Restricted Mode and Codex coexistence checks passed. | As above. |
| VS Code extension host, macOS arm64 | VS Code 1.149.0, macOS 27.2 arm64 | Local, installed editor binary in an isolated profile | The same four runs passed on the revised qualifier, including `outcome.json` and the on-disk Restricted Mode install check. Codex extension 26.1201.41126 was the one beside the panel. | Hosted darwin-arm64 job not yet recorded. |
| Claude Code MCP route | 2.1.311, linux-x64 | CI-hosted ([job](https://github.com/jayanez/spec-torque/actions/runs/48125551788/job/147687445855)) | `claude mcp add` (local scope) lists Connected from the packed tarball; the same server in `.mcp.json` lists Pending approval; seven read-only tools over stdio; specifications unchanged; no model turn. Also passed locally on macOS arm64. | Plugin routes stay with qualify-claude. VS Code extension handoff is owner-run. |
| Codex CLI MCP route and app-server | 0.170.0, linux-x64 | CI-hosted ([job](https://github.com/jayanez/spec-torque/actions/runs/48125551788/job/147687445765)) | `codex mcp add` and `codex mcp list --json` name the packed server; `npm run qualify:codex` connected through the app-server, found three skills and seven tools, rejected and applied through the workbench and made zero inference requests. Also passed locally on macOS arm64. | `codex mcp list` is configuration, not a connection. IDE authenticated handoff is owner-run. |
| Gemini CLI MCP and skills route | 0.72.1, linux-x64 | CI-hosted ([job](https://github.com/jayanez/spec-torque/actions/runs/48125551788/job/147687445915)) | `gemini mcp add --scope user` then `gemini mcp list`: Disabled in an untrusted folder, Connected when trusted with `GEMINI_CLI_TRUST_WORKSPACE=true`; three skills listed; a project-scope add is refused in an untrusted folder. No credentials, no model turn. Also passed locally on macOS arm64. | Interactive session and tool call need a key; consumer sign-in ended 2026-06-18. |
| OpenCode MCP route | 2.1.4, linux-x64 | CI-hosted ([job](https://github.com/jayanez/spec-torque/actions/runs/48125551788/job/147687445153)) | `opencode mcp add` wrote `opencode.json`; `opencode mcp list` printed connected with a private service port. Also passed locally on macOS arm64. | Plugin route stays with qualify-opencode. IDE extension is owner-run. |
| Pi | Not changed | Existing [qualify-pi](../.github/workflows/qualify-pi.yml) | Pi documents no MCP route; its package and skills route is the existing workflow. | Real session in the VS Code terminal is owner-run. |
| Cursor, GitHub Copilot in VS Code | Not qualified | Installed editor, owner-run | Checklists and an append-only evidence log are ready; no record is filed. | See the [successor drafts](editor-matrix.md#successor-issues). |

## Codex root binding spike (#117)

Observed on 2026-12-08 (macOS 27.2.1 arm64, Node 22.20.0) with Codex CLI 0.174.0 (current npm release, scratch install) and 0.170.0, from the working tree of #117 before merge. These are headless app-server and `codex exec` runs against a scripted loopback model provider with a probe server and an isolated `CODEX_HOME` per scenario: no inference, no credentials, 81 runs per version. They are not Codex Desktop observations and do not extend the Codex Desktop viewer row.

| Surface | Observed | Pending |
|---|---|---|
| Codex CLI 0.174.0 and 0.170.0, server registered without `cwd` | The legacy plugin `.mcp.json` and the project config server got the chat's directory as process cwd in 108 of 108 calls (subdirectory, linked worktree, symbolic link, non-git folder, two threads, a turn that overrides `cwd`); the portable `mcp.json` got the plugin directory. MCP roots were not advertised. Turn-metadata `workspaces` was empty on 63 of 75 (0.170.0) and 30 of 75 (0.174.0) model-turn calls. `codex/sandbox-state` `sandboxCwd` reached a server that advertised it on 18 of 18 model-turn calls on both versions and on direct app-server calls on 0.174.0 only. A project-scoped server did not start in an untrusted or unlisted project; a plugin server did. Decision and sources: [Codex root binding](codex-binding.md). | The same measurements in the installed Desktop app and its bundled Codex. |
| Binding guard, shipped `runtime/server.mjs` under the same Codex versions | With the committed config of the main checkout checked out in a linked worktree, `open_spectorque` answered with the `$spec-setup` warning on model-driven calls (both versions) and on direct calls (0.174.0); the bound worktree answered without it. | Desktop (step 9 of the owner-run list). |
| Codex Desktop update and repair of a stale binding | Not observed. Packaged-CLI control only (2026-12-04, issue #117). | Owner-run checklist and record format in [Codex root binding](codex-binding.md#owner-run-codex-desktop-update-and-repair-observation). |
