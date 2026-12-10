# Editor and host matrix

Tracking: [#5](https://github.com/jayanez/spec-torque/issues/5), [wave plan #154](https://github.com/jayanez/spec-torque/issues/154). Spanish guide: [editor-matrix.es.md](editor-matrix.es.md). Routes checked against each host's current documentation on **2026-12-08**; the versions named are the ones the automated rows pin.

Owner decision (#154, 2026-11-30): #5 closes at the stable decision with the existing installed VS Code evidence from [#10](https://github.com/jayanez/spec-torque/pull/10) and its limits. This page records what is automated now, what stays owner-run, and which narrow successors take the rest ([drafts](editor-matrix.md#successor-issues)). Extension and workbench stay independent of any assistant; nothing here needs a model, an account or telemetry except the explicitly marked authenticated handoff checks.

## Evidence classes

Rows keep these classes apart; one never stands in for another.

| Class | Meaning | Where it is recorded |
|---|---|---|
| CI-hosted | A pinned client driven by a workflow on a GitHub-hosted runner, in a scratch profile. Headless, no sign-in. | Workflow run links below and [compatibility](compatibility.md) |
| Terminal / app-server | A real client driven through its terminal or app-server protocol on a developer machine or runner. | [host-common-qualification](host-common-qualification.md), [qualification](qualification.md) |
| Browser | The common workbench in Playwright browsers. | [common-workbench-qualification](common-workbench-qualification.md) |
| Installed editor | A person runs an installed desktop editor with its assistant. | Owner-run checklists below, filed with `scripts/editor-evidence.mjs` |

## Matrix

"Existing" rows were already covered by a workflow; they are mapped here, not duplicated. Windows jobs belong to [#34](https://github.com/jayanez/spec-torque/issues/34).

| Row | Documented route used | Automation (Linux and macOS) | Owner-run | Class | Limits |
|---|---|---|---|---|---|
| VS Code (stock) | VSIX installed into an isolated extension host by `@vscode/test-electron` | [qualify-vscode](../.github/workflows/qualify-vscode.yml): VS Code 1.149.0 on linux-x64 (xvfb), darwin-arm64 and darwin-x64; positive EN, positive ES (Spanish language pack, `--locale es`), Restricted Mode. Run: [48125552031](https://github.com/jayanez/spec-torque/actions/runs/48125552031) (commit `1a971d9`: linux-x64 and darwin-x64 passed; the darwin-arm64 job had not started when the run was superseded, and passed locally) | Install from the Marketplace in a normal profile; screen-reader use | CI-hosted; installed-editor evidence is #10 | No Windows (#34); the embedded Chromium is driven through the debugging port, not a human; no assistant installed |
| Codex CLI and IDE | `codex mcp add` (user `config.toml`) or trusted project `.codex/config.toml`; skills in `.agents/skills` | [qualify-mcp-routes](../.github/workflows/qualify-mcp-routes.yml): the `codex mcp add` route and `npm run qualify:codex` (app-server connects, three skills, seven tools, reject/apply through the workbench, zero inference requests). Run: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: the four linux-x64 jobs passed; the macOS jobs had not started when the run was superseded, and passed locally) | Codex extension in an installed VS Code with a signed-in account: coexistence, then a controlled handoff turn (`codex-ide` checklist) | Terminal / app-server in CI; IDE is installed-editor | `codex mcp list` reports configuration, not a connection; the connection is the app-server run. Authenticated interaction is not automated |
| Claude Code | Plugin: `claude plugin install`. MCP only: `claude mcp add` (local scope, or project `.mcp.json`) | Existing [qualify-claude](../.github/workflows/qualify-claude.yml) (plugin, 6 variants, terminal driver). New: MCP route, local scope connects, project scope waits for approval. Run: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: the four linux-x64 jobs passed; the macOS jobs had not started when the run was superseded, and passed locally) | Claude Code extension in VS Code: `/mcp` shows Connected; a handoff turn | CI-hosted terminal | `claude mcp list` health-checks without a model turn; VS Code extension needs an Anthropic account |
| OpenCode | Plugin in `cli.json`. MCP only: `opencode mcp add` writes `opencode.json` | Existing [qualify-opencode](../.github/workflows/qualify-opencode.yml) (12 variants). New: MCP route, connected. Run: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: the four linux-x64 jobs passed; the macOS jobs had not started when the run was superseded, and passed locally) | OpenCode VS Code extension plus `opencode` in the integrated terminal | CI-hosted terminal | The IDE page documents V1 behaviour; the installed client is 2.1.4 |
| Pi | `pi install npm:pi-spectorque`, project skills in `.agents/skills`; no MCP in Pi itself | Existing [qualify-pi](../.github/workflows/qualify-pi.yml) (ubuntu, macOS, Windows) | Real Pi session in the VS Code integrated terminal | CI-hosted terminal | Pi documents no MCP route; MCP adapters are third-party packages and are not qualified |
| Gemini CLI | `gemini mcp add --scope user`, then `gemini mcp list`; skills in `.agents/skills` or `.gemini/skills` | New: [qualify-mcp-routes](../.github/workflows/qualify-mcp-routes.yml) with Gemini CLI 0.72.1, from the packed tarball: untrusted folder lists the server Disabled, trusted lists it Connected, three skills listed, project-scope add refused when untrusted. No model turn, no credentials. Run: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: the four linux-x64 jobs passed; the macOS jobs had not started when the run was superseded, and passed locally) | An interactive session (sign-in or API key) and a handoff turn | CI-hosted terminal | See the Antigravity note below. Tool calls through Gemini are not exercised; the seven tools are read over stdio from the same command |
| GitHub Copilot in VS Code | `.vscode/mcp.json` or the native `.mcp.json`; skills in `.github/skills` | None | `copilot` checklist | Installed editor | Needs a Copilot entitlement; not automatable without credentials |
| Cursor | `.cursor/mcp.json`; skills in `.agents/skills` or `.cursor/skills`; VSIX | None | `cursor` checklist | Installed editor | Cursor's documentation is now served from `docs.grok.com` and describes an Agents Window and a Terminal UI beside the classic editor; record which surface was used |

### Gemini CLI and Antigravity

Google announced on 2026-05-19 that Gemini CLI moves into Antigravity CLI. Consumer access (Google AI Pro, Ultra, free Code Assist) stopped on 2026-06-18; Gemini CLI stays available with paid Gemini and Gemini Enterprise Agent Platform API keys, and the npm package `@google/gemini-cli` is still published (0.72.1 is `latest` on 2026-12-08) ([announcement](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)). The matrix row therefore qualifies the Gemini CLI that exists as that npm package. Antigravity CLI is a different product with its own plugin model; it is not in the matrix and has a [successor draft](#successor-issues).

## Routes, scopes and trust, by host

Each entry names the documentation page and the date it was read (2026-12-08). The automation uses exactly these commands.

### VS Code (stock)

- Tests: [`@vscode/test-electron`](https://code.visualstudio.com/api/working-with-extensions/continuous-integration) with `xvfb-run -a` on Linux, as the documentation shows for GitHub Actions. The harness installs the VSIX with the editor's own CLI into a fresh `--extensions-dir`, uses a fresh `--user-data-dir`, disables telemetry and updates, and never touches a user profile.
- Trust: the Restricted Mode run launches the extension-test entrypoint directly, because test-electron 3.1.0 always passes `--disable-workspace-trust` ([Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust)).
- Spanish: `--locale es` alone leaves `vscode.env.language` at `en`. The editor needs the Microsoft Spanish language pack, and it registers an installed pack only when the GUI first starts, so the harness installs the pack, launches once to register it, then runs the walkthrough. The test asserts `vscode.env.language === 'es'`, that the workbench opens with `?lang=es` and the Spanish controls. The extension's own prompts for a named base ("Changed on this branch, against another base…", "Base branch or revision") are English in every language today; the Spanish run drives them as written and does not hide that gap.
- Linux needs `--no-sandbox --disable-gpu --disable-dev-shm-usage` on a hosted runner (`SPECTORQUE_VSCODE_ARGS`).

### Codex CLI and the Codex IDE extension

- MCP: `codex mcp add <name> -- <command> [args]` writes `[mcp_servers.<name>]` to `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`); `.codex/config.toml` in a project applies to trusted projects only. The CLI, the ChatGPT desktop app and the IDE extension share this configuration; the IDE adds servers from the gear menu, **MCP servers**, **Add server**, then **Restart extension** ([MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [IDE](https://learn.chatgpt.com/docs/extend/mcp?surface=ide); the old `developers.openai.com/codex/mcp` address redirects there).
- Skills: `.agents/skills` from the working directory up to the repository root, `~/.agents/skills`, `/etc/codex/skills` and bundled system skills. `$skill` or `/skills` invokes one ([skills](https://learn.chatgpt.com/docs/build-skills)).
- Trust: the documentation does not describe the trust prompt, only that project configuration needs a trusted project. `CODEX_HOME` must exist before the CLI runs, or it exits with an error.
- Automated: `codex mcp add` then `codex mcp list --json` (configuration), and `qualify:codex` through the app-server (skills/list, `mcpServerStatus/list`, tool calls).

### Claude Code

- MCP: `claude mcp add [options] <name> -- <command> [args...]`; `--scope local` (default, stored in `~/.claude.json` under the project), `project` (`.mcp.json`, asks for approval in interactive sessions) or `user`. `claude mcp list` health-checks each server and prints `Connected`, `Needs authentication`, `Failed to connect` or `Pending approval` ([MCP](https://code.claude.com/docs/en/mcp)).
- Skills: `~/.claude/skills`, `.claude/skills` (and nested), plugin `skills/`; `/skills` lists them ([skills](https://code.claude.com/docs/en/skills)). The page does not list `.agents/skills`.
- VS Code: extension `anthropic.claude-code`; `/mcp` in the chat panel adds, removes and reconnects servers and shows **Connected**; the extension does not work in Restricted Mode; `~/.claude/settings.json` is shared with the CLI ([VS Code](https://code.claude.com/docs/en/vs-code)).

### OpenCode

- MCP: `opencode mcp add <name> [--global] -- <command...>` writes the project `opencode.json` (`mcp.servers.<name>`, `type: "local"`, `command` array); `opencode mcp list` prints `✓ <name>  connected` ([MCP servers](https://opencode.ai/docs/mcp-servers/)). OpenCode 2.1.4 answers `mcp` commands through a background service on one fixed port shared by every profile, so a second profile can attach to the first one's service and report "No MCP servers configured". The qualifier gives each scratch home its own port with `opencode service set port`.
- Skills: `.opencode/skills`, `.claude/skills`, `.agents/skills` (project, searched up to the filesystem root) and the same under `~/.config/opencode`, `~/.claude`, `~/.agents` ([skills](https://opencode.ai/docs/skills/)).
- IDE: the OpenCode extension from the editor marketplace plus `opencode` in the integrated terminal ([IDE](https://opencode.ai/docs/ide/), documented for V1).

### Pi

- Packages: `pi install npm:pi-spectorque[@version]` (personal, `~/.pi/agent/settings.json`) or `--local` (`.pi/settings.json`, loaded only after project trust); `pi list`, `pi remove` ([packages](https://docs.pi.dev/latest/packages)).
- Skills: `~/.agents/skills/` and `.agents/skills/` (working directory and ancestors); `/skill:name` ([skills](https://docs.pi.dev/latest/skills)). The pages do not mention MCP.

### Gemini CLI

- MCP: `gemini mcp add [options] <name> <command> [args...]` with `--scope user` (`~/.gemini/settings.json`) or `project` (`.gemini/settings.json`, the default); `gemini mcp list` prints one line per server with its status ([MCP servers](https://geminicli.com/docs/tools/mcp-server/)). Observed output with 0.72.1: `✓ spectorque: node …/cli.js mcp (stdio) - Connected`, `○ … - Disabled` in an untrusted folder.
- Trust: [trusted folders](https://geminicli.com/docs/cli/trusted-folders/): in an untrusted folder, project settings are not loaded and MCP servers do not connect; the `GEMINI_CLI_TRUST_WORKSPACE=true` environment variable trusts one session. The MCP page names a `gemini trust` command that the trusted-folders page does not document; the automation uses the environment variable. Adding a project-scope server in an untrusted folder is refused with a message naming that variable.
- Skills: `~/.gemini/skills` or `~/.agents/skills`; `.gemini/skills` or `.agents/skills` in the workspace, `.agents` winning within a tier; `gemini skills list` ([skills](https://geminicli.com/docs/cli/skills/)).

### GitHub Copilot in VS Code

- MCP: the native destinations are the workspace `.mcp.json` and `~/.copilot/mcp-config.json` (both with a top-level `mcpServers`); `.vscode/mcp.json` and the profile `mcp.json` (`servers`, `"type": "stdio"`) belong to the Local harness, deprecated and scheduled for removal in February 2027 ([MCP configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)). **MCP: List Servers** and **Show Output** inspect a server. A workspace configuration inherits Workspace Trust: in Restricted Mode it cannot start; in a trusted workspace it starts without a separate prompt. **MCP: Reset Trust** resets the editor's own MCP decisions ([manage servers](https://code.visualstudio.com/docs/agents/run/manage-mcp-servers)).
- Skills: Copilot project `.github/skills/`, personal `~/.copilot/skills/`; the Local harness also reads `.claude/skills/` and `.agents/skills/`; Claude and Codex harnesses read their own ([skill locations](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference)). Type `/` in chat to invoke one.

### Cursor

- Documentation: `cursor.com/docs` now redirects to `docs.grok.com`; the pages below are those, read 2026-12-08. The surface is described as the Agents Window (and a Terminal UI) with the classic editor still available.
- MCP: `.cursor/mcp.json` (project) and `~/.cursor/mcp.json` (global), `mcpServers` with `command`, `args`, `env`; the field table lists `type: "stdio"` as required while its examples omit it. Servers are shown and toggled under **Customize**; MCP tools ask for approval by default; logs are in the Output panel under **MCP Logs** ([MCP](https://docs.grok.com/build/agents-window/mcp)).
- Skills: `.agents/skills/` and `.cursor/skills/` (project), `~/.agents/skills/` and `~/.cursor/skills/` (user), plus `.claude/skills/` and `.codex/skills/` for compatibility; listed under **Customize**, then **Skills** ([skills](https://docs.grok.com/build/agents-window/skills)).
- Extensions: from Open VSX through the editor's own proxy ([extensions](https://docs.grok.com/build/agents-window/help/customization/extensions)); the page does not cover **Install from VSIX**. SpecTorque is listed on Open VSX from 0.4.0 ([releases](releases.md)); the checklist installs the release VSIX so the tested build is exact.

## What runs, and how to reproduce it

```sh
# VS Code, with an installed editor (the workflow downloads a pinned one with scripts/download-vscode.mjs)
npm run package:vscode
VSCODE_EXECUTABLE=/path/to/code npm run test:vscode                  # English
VSCODE_EXECUTABLE=/path/to/code npm run test:vscode -- --locale es   # Spanish (installs the language pack)
VSCODE_EXECUTABLE=/path/to/code npm run test:vscode -- --restricted
# Terminal hosts: register the packed server with the host's own commands and read the listing back
npm run build
node scripts/qualify-mcp-routes.mjs <claude|codex|gemini|opencode> /path/to/host --cli /path/to/dist/cli.js
CODEX_EXECUTABLE=/path/to/codex npm run qualify:codex
```

Evidence lands in ignored `.spec-torque/vscode-run-<platform>-<arch>-<language>[-restricted|-codex]` (with an `outcome.json` that says whether the run passed, kept for a failed run too) and `.spec-torque/mcp-route-<host>-<platform>-<arch>`. The workflows upload the same folders as artifacts.

Paid minutes: both workflows use standard GitHub-hosted Linux and macOS runners (no larger and no Windows runners, no secrets). They run on `workflow_dispatch` and on pull requests that touch their own files, the extension, `fixtures/`, `src/` or `package*.json`.

## Owner-run checklists

Run these in an installed editor on your machine. The baseline is deterministic and needs no model; the handoff needs a signed-in assistant and is recorded separately. Use disposable fixtures; never paste a key or token into a record (the validator rejects credential-shaped text).

### Prepare (all rows)

1. Build a workspace with two features and a git history: copy `fixtures/en-draft` (and `fixtures/es-draft` for the Spanish run), then add `specs/payments/spec.md` with one `FR-001` line, and commit.
2. Download the release VSIX (`spectorque-<version>.vsix`) and record `shasum -a 256` of it. For a Marketplace install record the version the editor shows and leave the digest null.
3. Note the editor build (**About**), the operating system and architecture, and the SpecTorque version.
4. Create the record: `node scripts/editor-evidence.mjs template cursor > cursor.json` (rows: `cursor`, `copilot`, `codex-ide`). Fill it as you go.

### Baseline checks (every row)

| Check id | Do | Observe |
|---|---|---|
| `install` | Install the VSIX (Extensions, **Install from VSIX…**, or the editor's marketplace). Reload. | The extension is listed as enabled and its version matches. |
| `command` | Command palette: **SpecTorque: Open Specification Workbench**. | The command exists; the walkthrough or output channel opens without an error. |
| `render` | Run it in the trusted workspace. | The workbench renders in the editor tab (not a blank frame); no console error about frame ancestors. |
| `scope` | Choose each scope in the picker: **All documents**, then one feature. | The summary and findings change with the scope and match `node dist/cli.js analyze` for the same scope. |
| `evidence` | Select a finding. | The editor selects the exact source line named by the finding. |
| `reject` | Propose a replacement, review the difference, **Reject**. | The file's bytes are unchanged (`git diff` is empty). |
| `accept` | Review again, tick the write box, **Accept change**. | Exactly that line changes; sibling files are unchanged; the pending decision is visible after refresh. |
| `stale` | Edit the same file outside the workbench, then accept an older proposal. | The proposal is rejected as stale and your external edit is preserved. |
| `export` | Download JSON. | The file exists and reflects the selected scope. |
| `lifecycle` | Reopen the command, then close the tab. | One panel only; the loopback port stops listening after the tab closes (`lsof -iTCP -sTCP:LISTEN` or the equivalent). |
| `restricted` | Open the workspace in Restricted Mode (do not trust it). | The command is blocked and no panel opens. |
| `spanish` | Install the editor's Spanish language pack, switch the display language, restart, repeat `render` and `evidence` on the Spanish fixture. | The workbench opens in Spanish with Spanish findings. |
| `no-model` | Confirm the checks above ran with the assistant signed out or idle. | No model turn was submitted during them (`assistant.baselineModelTurn` is false). |

### Assistant checks per row

`mcp-config` records the exact file and command you used; `mcp-connected` records what the editor shows. Keep a screenshot or the output text, not a key.

| Row | `mcp-config` | `mcp-connected` | `skills` | Extra |
|---|---|---|---|---|
| `cursor` | Add to `.cursor/mcp.json`: `{ "mcpServers": { "spectorque": { "type": "stdio", "command": "npx", "args": ["-y", "spectorque@latest", "mcp"] } } }` | **Customize** lists `spectorque` enabled with seven tools; the Output panel **MCP Logs** shows no error. Say which surface you used (classic editor or Agents Window). | Copy `skills/*` to `.agents/skills/`; **Customize**, **Skills** lists `spec-author`, `spec-refine`, `spec-review`. | `handoff` below |
| `copilot` | Add the same server in the native `.mcp.json` (or `.vscode/mcp.json` with `"servers"`; say which). | **MCP: List Servers** shows it running; in Restricted Mode it does not start (record this as `mcp-trust-prompt`, with whether any prompt appeared in the trusted workspace). The tool picker offers seven tools. | Copy `skills/*` to `.github/skills/`; typing `/` offers the three skills. | `handoff` below |
| `codex-ide` | `codex mcp add spectorque -- npx -y spectorque@latest mcp`, or the gear menu, **MCP servers**, **Add server**, **Restart extension**. | The MCP servers list shows `spectorque` enabled. | Copy `skills/*` to `.agents/skills/`; `/skills` or `$` lists three. | `coexistence`: the sidebar and the workbench panel are open together without an error. |

`handoff` (an authenticated model turn, never part of the baseline): ask the assistant to review one feature with the SpecTorque tools without editing files. Observe the approval prompt for each tool, a result citing `path:line`, `git diff` empty afterwards, and the same feature and line open in the workbench. Set `assistant.authenticated` and `assistant.modelTurn` to true; a pass is otherwise rejected.

### File the evidence

```sh
node scripts/editor-evidence.mjs validate cursor.json     # lists what is missing
node scripts/editor-evidence.mjs file cursor.json         # appends to docs/evidence/editor-matrix.jsonl
node scripts/editor-evidence.mjs verify                   # checks the chain
```

The log is append-only: each line carries the SHA-256 of the previous line, an identical record is filed once, a second run on the same day is numbered (`-run2`) instead of needing a false date, and a refused record changes nothing. `verify` fails on a missing or empty log and finds an edited, removed, reordered or duplicated earlier line. It cannot see an edit of the last line or a cut tail by itself: `file` and `verify` print the head hash, and `verify --head <sha256>` with the head recorded in the base branch (or in the pull request description) catches both. Use `fail` and `not-run` honestly; a record with failures is filed like any other.

Record fields: `row`, `date`, `operator`, `evidenceClass` (`installed-editor`), `editor` (name, version), `os`, `spectorque` (version, `vsixSource`, `vsixSha256`, `commit`), `assistant` (name, version, route, `authenticated`, `modelTurn` for the handoff turn, `baselineModelTurn` for any turn during the baseline), `language`, `checks` (id, result `pass | fail | not-run | not-applicable`, what was observed) and `limits`.

## Successor issues

Drafted for the maintainer to file after the stable decision (none is filed yet):

1. Cursor: installed-editor qualification with the `cursor` checklist, naming the classic editor or the Agents Window.
2. GitHub Copilot in VS Code: installed-editor qualification with the `copilot` checklist, native `.mcp.json` first.
3. Codex IDE: authenticated handoff turn in an installed VS Code (`codex-ide` checklist).
4. Controlled handoff turns for Claude Code, OpenCode, Pi and Gemini CLI inside the VS Code integrated terminal (needs accounts or keys).
5. Human Spanish walkthrough of the extension in an installed editor with a screen reader; the harness already covers the Spanish extension host.
6. Gemini CLI interactive session (`/mcp`, tool call) with an API key, beyond the headless listing.
7. Antigravity CLI: decide whether it joins the matrix and qualify its documented route.
8. VS Code on other operating systems and versions: Windows is [#34](https://github.com/jayanez/spec-torque/issues/34); Linux arm64, the stable channel and older engines remain.

## Limits

These workflows prove that the documented route registers and connects in a clean profile and that the extension host runs the workbench. They do not prove conversational use of any host, accessibility with a screen reader, or behaviour on Windows. Heuristic and simulated checks stay separate from installed-editor acceptance, as the [constitution](../CONSTITUTION.md) requires.
