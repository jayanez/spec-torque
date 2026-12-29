# Integrations

Released packages install from each host's own marketplace or package manager; the table in the [README](../README.md#install) lists one command per host, and [releases](releases.md) covers offline assets and versioning. The rest of this page describes each host's behavior and how to build and qualify it from a source checkout.

Build the source checkout with `npm ci --ignore-scripts && npm run build && npm run package:integrations`. Generated host runtimes bundle their dependencies; they do not require a provider or copy your credentials. Start the common workbench with `node dist/cli.js serve --root /absolute/project`. It opens on that work tree: `serve --feature <id>` loads that feature (an unknown ID, or a folder without a specification, stops `serve` at start with a pointer to `spectorque features`, and a feature removed while the server runs is reported instead of widening to the whole tree, and **Refresh** then reads what is left), `serve --changed [--base rev]` loads every feature changed on the branch together (as `--changed` reads them), otherwise the whole work tree loads when it fits one read, and a larger tree waits for a feature choice without reading any document. **Refresh**, in the **Documents** panel, reads the current choice again and keeps the open feature and document. The same list serves every source: features with their documents below them, or the documents alone when the source has one feature. From ten entries it has a search, by name and also by text in the documents that are loaded. The side panels collapse and resize, and remember that in the browser. Choosing a feature narrows the assessment to it, **All documents** widens it again, and the **Assessed** line names the choice. Each **History** row names the scope it read: the feature, or **Changed on this branch**. Every host (the workbench, the Claude Code pane, Codex, OpenCode, Pi and VS Code) shows the same title with the product version, scope labels (**All documents**, **Changed on this branch**, a feature ID; outside the workbench, `Other · <id>` for groups without a known layout or for templates), summary (`16.4/30 (highest reachable 23.1) · 13 findings · 0 recognized decision markers · engine 0.1.37`), finding card (`Finding 1 of 13 · I1.2 · warning`, the location, the evidence and the fix) and closing note, built from `src/core/presentation.ts`.

## Provider sources and hosts

Connecting Azure Boards, Jira Cloud or GitHub Projects works only in the standalone workbench, started with `npx -y spectorque@latest serve --root .` or `node dist/cli.js serve` from a checkout. The workbench that Claude Code, Codex, OpenCode or VS Code opens, the MCP server and the hosted server do not accept provider credentials. See [provider sources](workbench-providers.md).

## Host language

Each host shows the engine's text (summary, finding card, finding text and fix, scope labels, filters, the proposal labels and the closing note) in Spanish when its user's language is Spanish, and in English otherwise (#166). Only the display changes: assessments, `--json`, exports and MCP results stay the canonical English record. Spanish is chosen by a locale tag (`es`, `es-MX`, `es_ES.UTF-8`) or by the language names `spanish` and `español`; any other language shows English. The host's own controls and messages (for example *Open in browser*, *No rule findings in this scope*) stay English, and severity IDs stay `error`, `warning`, `info`.

| Host | Signal, in order; the first one set decides | Why |
|---|---|---|
| VS Code | `vscode.env.language`, the editor's display language ([API](https://code.visualstudio.com/api/references/vscode-api#env.language)). The workbench opens with `?lang=es` or `?lang=en`, in the editor tab and with **Open in browser**; its language toggle still switches it. | VS Code restarts when its display language changes, so it is read once. |
| Claude Code pane | `SPECTORQUE_LANGUAGE`; Claude Code's [`language` setting](https://code.claude.com/docs/en/settings-reference#language) (a language name such as `"spanish"`), read with `$.settings.read`; then `LC_ALL`, `LC_MESSAGES` and `LANG`, read with `$.env.get`. | Mods expose no locale of their own. A `language` set to another language keeps English even under a Spanish `LANG`; a name with more words counts by its first (`"Spanish (Mexico)"`). Read when the session starts and on each `/spectorque`. A signal that cannot be read counts as unset, and the pane says so in a dimmed line. |
| OpenCode | `SPECTORQUE_LANGUAGE`; `LC_ALL`, `LC_MESSAGES`, `LANG`; then the runtime's `Intl` locale. | The TUI plugin context has no locale ([`context.ts`](https://github.com/anomalyco/opencode/blob/dev/packages/plugin/src/tui/context.ts)), and Bun's `Intl` reports `en-US` whatever the system says ([F16](https://github.com/anomalyco/opencode/blob/dev/packages/cli-rs/parity/deviations/F16-plugin-locale.md)). Read when the plugin loads. |
| Pi and ThinkRail | The same as OpenCode. | Pi's extension API has no locale ([`types.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/extensions/types.ts)). Read on each `/spectorque`, headless reports included. |
| Codex Desktop | The viewer's `hostContext.locale`, else the browser language. | Unchanged. |

`SPECTORQUE_LANGUAGE=es` (or `en`) chooses explicitly where a host reads the environment. GNU `LANGUAGE` is not read. The common workbench opened from a browser starts in English unless its address carries `?lang=es`. Mocked host tests cover the choice; interactive acceptance in each host is pending ([compatibility](compatibility.md#host-language-166)).

## MCP and skills

Use this server configuration in a host's supported local MCP configuration. From npm, replace the command with `npx` and the arguments with `["-y", "spectorque@<version>", "mcp"]`; from a checkout:

```json
{"mcpServers":{"spectorque":{"command":"node","args":["/absolute/spectorque/dist/mcp.js"],"env":{"SPECTORQUE_ROOT":"/absolute/project"}}}}
```

Clients that browse the [MCP Registry](https://registry.modelcontextprotocol.io), such as the VS Code MCP gallery, find the same server as `io.github.jayanez/spectorque`; [`server.json`](../server.json) is the entry.

Without `SPECTORQUE_ROOT`, the server uses the git work tree of the host's project folder (`CLAUDE_PROJECT_DIR` or its working directory). See [discovery criteria](architecture.md#discovery-criteria). `discover_specs` with `index: true` lists features without reading content; `discover_specs`, `analyze_specs` and `export_report` accept one of `feature`, `paths` or `changed` (with optional `base`). The CLI offers the same through `spectorque features`, `--feature`, `--path` and `--changed [--base rev]`. `verify_changes` takes a required `base` and one of `feature` or `paths` (see [change report](architecture.md#change-report)); the CLI equivalent is `spectorque changes --base <rev>`, and both return the same object. A feature exists only when it has an active (non-archived) specification, the rule every feature list uses (`hasFeature`), so `feature`, `--feature`, `serve --feature`, host commands and Codex accept exactly the IDs `spectorque features` lists. This changed in #146: a folder with only a plan, tasks or archived specifications used to be accepted by `--feature` and is now `Unknown feature`; read it with `--path` (or `paths` in MCP). Without a remote default branch (`origin/HEAD`), `changed` needs a base: `--changed --base develop` on the CLI, `base` in MCP tools, and `--changed develop` in host commands such as `/spectorque`.

**Hosted server.** Assistants that accept a remote MCP server, such as Claude (custom connector) and ChatGPT, can use `https://mcp.spectorque.dev/mcp` instead, with no installation, account or authentication. It runs seven of these tools on the text sent in each call (no `discover_specs`, no git revisions, no impact or changed views), stores nothing and limits each request to 32 KB. See [hosted MCP server](connect.md).

SpecTorque 0.5.0 also provides [`spectorque_status`](planning.md) and a [local Spec Kit extension](../integrations/speckit/README.md).

Tools: `discover_specs`, `analyze_specs`, `create_specs`, `refinement_context`, `propose_refinement`, `export_report`, `verify_changes` and, from 0.5.0, `spectorque_status`. They are read-only: creation returns text, proposals return reviewed-change objects. Use the workbench or the host's own edit tools after approval. Do not configure a user-controlled workspace root from imported text.

The portable skills in `skills/` cover authoring, review and refinement. The Codex plugin adds Codex-only skills such as `spec-view`, which opens the viewer (see [Codex Desktop](#codex-desktop)). Install them with the skills CLI (`npx skills add jayanez/spec-torque --skill spec-author spec-review spec-refine`), in the host's documented skill directory, or use the packaged plugin; see [Portable skills](skills-directories.md) for what works without the installation, the verification and the directory listings. They never substitute a model opinion for engine output.

## Claude Code

Install from this repository's marketplace, in a terminal or in the Desktop Code tab:

```sh
claude plugin marketplace add jayanez/spec-torque
claude plugin install spectorque@spectorque
```

Add `--scope project` to both commands to share the install through the project's `.claude/settings.json`. Update with `claude plugin marketplace update spectorque`; remove with `claude plugin uninstall spectorque@spectorque` and `claude plugin marketplace remove spectorque`. The catalog installs the `spectorque-claude` npm package at the version it pins. In Claude Desktop, the first message of a new Code-tab session goes to the model; type `/spectorque` after that.

From a checkout: Run `npm run package:claude`; it rebuilds the engine and host runtimes first (`npm run build` and `npm run package:integrations`), so the ZIP never carries a stale runtime. The script writes a deterministic `artifacts/spectorque-claude-<version>.zip` (sorted entries, fixed timestamps, no tests) and prints its SHA-256. Load it for one session with `claude --plugin-dir /absolute/artifacts/spectorque-claude-<version>.zip` in your project, or load the generated folder with `claude --plugin-dir /absolute/spectorque/integrations/claude`. `claude plugin validate` reads directories, not archives: validate an extracted copy. The pane runs `node` from `PATH`; use Node 22.20+ there. The pane lists features from the work tree index before reading anything. `/spectorque <feature | folder | --changed [base]>` opens a scope directly. Otherwise a filtered selector offers one feature, the branch's changes, and **All documents** only when the work tree fits one read. A session started in a subfolder opens on that folder, and the last scope is remembered per work tree. Companion completeness needs a single selected feature. A proposal is refused when the source no longer matches the assessed hash. The pane reads top to bottom: title, scope (filter and **Select scope**, which always lists the scope in use), summary and dimensions, the finding card, **Filter findings** (all, or one practice, severity or file, with counts) and **Previous**/**Next** inside that filter (dimmed at either end), the full current line wrapped above a four-row **Proposed replacement for line N** field (VS Code shows one row) and **Review change**; the reviewed difference with **Apply reviewed change** and **Reject proposal**, then **Refresh analysis** and the workbench button in one row. Each finding keeps its own unsent draft when you move away and back, after **Review change** or **Reject proposal**, and when Claude Desktop remounts the pane. A new analysis (**Refresh analysis**, a scope change, running `/spectorque` again or an applied change) drops every draft when it starts, and any text typed while it runs. If `/spectorque <scope>` cannot read the work tree index, no analysis starts and the drafts stay. **Open common workbench** starts the loopback workbench for the session's work tree and shows the address as a clickable link, the same one it copies, with "Address copied to the clipboard · Opens on <feature or Changed on this branch>" dimmed below it; the workbench loads that feature, or every changed feature together (`serve --changed [--base rev]`), by itself, and a folder scope or **All documents** opens the whole work tree; it stops when you close it, close the pane or end the session. Pressing it while the server is starting cancels that startup. To verify the browser exports against that running server, run `npm run qualify:handoff -- /absolute/workspace --url <address>`. `npm run qualify:claude` drives the whole installed-ZIP walkthrough in a real terminal client; see [host qualification](host-common-qualification.md#claude-code-installed-package). Run `/spectorque` for the native Mod pane. It uses the current public Mods API (`hooks/hooks.json` modules, command registration and Pane rendering), not shell event hooks. The plugin also includes MCP and skills. Older clients without Mods should use MCP and the common workbench.

After packaging, `npm run verify:claude-package` checks the ZIP (or an extracted folder) for every runtime, skill and asset the manifest, MCP configuration and hooks module reference, and runs `claude plugin validate --profile directory --strict` on it when `claude` is installed. The catalog entry carries `displayName`, `category` and `tags`. Validate with `claude plugin validate integrations/claude` and run the bundled native harness with `claude plugin test integrations/claude`. A harness result and a real interactive/client walkthrough are recorded separately.

Official references: [Mods](https://code.claude.com/docs/en/plugins/mods/create), [interface](https://code.claude.com/docs/en/plugins/mods/interface), [testing](https://code.claude.com/docs/en/plugins/mods/test).

## Codex Desktop

Install from this repository's marketplace with `codex plugin marketplace add jayanez/spec-torque` and `codex plugin add spectorque@spectorque` (or from `/plugins` inside Codex), open the local worktree, and trust the folder. In a local chat, choose `$spec-setup` from the `$` menu, confirm the displayed root, and approve the protected project configuration write when prompted. Open a new local chat in the same worktree to use `$spec-view`. [Bind or repair a worktree](../integrations/codex/README.md#install-and-bind-a-worktree). The catalog installs the `spectorque-codex` npm package.

From a checkout: Build the viewer ZIP with `npm run check`, `npm run package:integrations` and `npm run package:codex`. Verify the package with `npm run verify:codex-package`. The separate public-directory ZIP has the three canonical skills and declares the [hosted MCP server](connect.md), with no viewer, local runtime, apps reference or hooks: build it with `npm run package:codex-skills` and check it with `npm run verify:codex-skills` ([directory candidates](directory-candidates.md#openai-plugin-directory-zip-skills-and-hosted-mcp-server)). The ZIP bundles the project MCP runtime, the inline resource, the skills (the shared ones plus Codex-only ones such as `spec-view`) and the loopback workbench. Follow the [package guide](../integrations/codex/README.md) for local marketplace installation, binding a trusted worktree, upgrade and removal.

Use the inline viewer for scope, evidence and the exact before/after. It shows the summary and dimensions, then a labelled finding card with **Previous**/**Next**, and its scope selector offers **Changed on this branch** and always lists the current feature. **Changed on this branch** assesses every changed feature together, the same documents as `--changed` in the other hosts, and lists only those features to narrow to one (a changed set larger than one read lists them and waits for a choice); its previews and the review and export data copied to the workbench name that set and its base, so the workbench reads the same documents. Codex has no plugin slash commands, so type `$spec-view [feature | changed [base]]` (the skill is listed under the plugin name in the `$` menu); it calls `open_spectorque`, which accepts an optional `feature`, or `changed` with an optional `base`. In a worktree too large for one read, the viewer lists the features and waits for a choice, and long lists can be filtered. `open_spectorque` checks the scope before the viewer opens, so the host shows an unknown feature, an unusable base, a missing git work tree, an invalid `.spectorque.json` or too deep a nesting as a tool error instead of reporting the viewer opened; it reads no document, so a document over 1 MB is named when the viewer assesses it. When a scope cannot be assessed or a change previewed, the viewer names the cause: no git work tree, no usable base branch, more documents than one read, a feature that is not in the worktree, an invalid `.spectorque.json`, folders nested too deeply, or a document larger than 1 MB. A preview that fails for another reason keeps the wording hint. Other errors show a generic message and go to the local server log, because their text can contain absolute paths. The integrated browser opens the loopback workbench for an explicitly approved disk write and for JSON/ZIP export. Opening the viewer with the skill or the tool takes one model turn.

For the workbench action, use the separate environment block shown by `$spec-setup` or printed by `setup-workspace.mjs` for that worktree. In Desktop, use **⌘K → Project → Run: Open SpecTorque workbench** and click the terminal URL. This is the recommended route with approval-based permissions and takes no model turn. The optional `$spec-workbench` skill takes one turn and is convenient with **Full access**. Use one workbench per worktree. The package guide covers launch, stop, and the inline viewer's scoped review and export links. [Launch and stop](../integrations/codex/README.md#open-the-workbench) · [Desktop qualification](codex-desktop-probe.md)

The independent project-MCP control `npm run prepare:codex -- en` or `-- es` generates a disposable workspace and shared local skills. See [qualification](qualification.md) for the app-server run.

## VS Code workbench

Install **SpecTorque** (`jayanez.spectorque`) from the VS Code Marketplace and choose *Install*, or run `code --install-extension jayanez.spectorque`. Cursor, Windsurf and VSCodium install the same extension from [Open VSX](https://open-vsx.org/extension/jayanez/spectorque); those editors are not yet qualified.

From a checkout: Install the packaged VSIX or load `integrations/vscode` through the extension development host. Run **SpecTorque: Open Specification Workbench** from the project. With several features, the **Select scope** QuickPick offers All documents (when the tree fits one read), **Changed on this branch** and each feature, lists the remembered scope first marked *current*, and opens the workbench on it. **Changed on this branch** opens every changed feature together (`serve --changed`), the same documents as `--changed` in the other hosts. **Changed on this branch, against another base…** asks for a base branch or revision and opens `serve --changed --base <base>`, as `--changed <base>` does in the other hosts' commands; that choice is remembered too, and an unusable base is reported when the features are listed. The panel title names the scope, and the notification shows the same `Workbench: http://localhost:PORT/ — opens on <scope>` line as the other hosts. The extension launches and disposes a workspace-scoped loopback server. The shared editor workstream is tracked in [#5](https://github.com/jayanez/spec-torque/issues/5).

## OpenCode

SpecTorque is a terminal-only OpenCode plugin, so it goes in the CLI settings rather than `opencode.json`. Add the npm package to `plugins` in `~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`):

```json
{"plugins":["opencode-spectorque@<version>"]}
```

Restart OpenCode. Remove the entry and restart to uninstall.

From a checkout: Run `npm run build`, `npm run package:integrations` and `npm run package:opencode`
to create the host ZIP. Extract it and add its absolute directory to `plugins`
in your CLI profile: `{"plugins":["/absolute/spectorque-opencode"]}`. OpenCode
2.1.4 reads the single CLI settings file at
`$XDG_CONFIG_HOME/opencode/cli.json` when XDG is configured. The entry applies
across that profile's workspaces. Remove it and restart OpenCode to uninstall.
The ZIP exports `./tui` and includes the bundled runtime and workbench assets.
It contains no auto-discovered OpenCode skills.

`/spectorque` opens the native panel for a local, existing session and a summary
dialog from home; `/spectorque-scope <feature | folder | --changed [base]>` opens it on a scope. When no scope is set, a searchable dialog lists the work tree's features, with known layouts first. Focus the panel and press **s** for scope, **e** for the exact
source line, **r** for reviewed changes, **w** for the local workbench URL, **o** to open it in your browser and
**q** to close it. `/spectorque-review` remains available from the command
palette and prompt. The workbench uses the session's local workspace and opens on
the panel's feature, or on every changed feature together for **Changed on this branch**;
a folder scope or **All documents** opens the whole work tree.

On a session connection error, reconnect and rerun `/spectorque`. The workbench
URL expires when the terminal changes workspaces or unloads the adapter.
Remote filesystems, the minimal CLI and the desktop client are outside the
observed TUI surface. See [OpenCode qualification](host-common-qualification.md#opencode-installed-package).

## Pi

Install the npm package with `pi install npm:pi-spectorque@<version>` (add `--local` for one project) and run `/spectorque`. Remove it with `pi remove npm:pi-spectorque`. The package also appears in the [Pi package gallery](https://pi.dev/packages); its [direct page](https://pi.dev/packages/pi-spectorque) shows the description, image and demo video when the gallery indexes them.

From a checkout: Load `integrations/pi/index.ts` with Pi's extension option, or install the generated `integrations/pi` package through Pi's package mechanism. `/spectorque [feature | folder | --changed [base]]` supplies a score/evidence widget and interactive finding selection, editor and an explicit **Apply to file** / **Keep unchanged** decision titled with the repository-relative path and line. After each finding, **Back to findings** returns to the list for the same scope, titled with the last finding. Without an argument, the scope picker lists **All documents** when the work tree fits one read (otherwise its title says why it is missing), the branch's changes and the shared features, with **Filter features…** past 12 features. Headless invocation returns the report without starting a model turn; on a work tree larger than one read it needs a scope argument. Skills are included.

## ThinkRail

ThinkRail loads `pi-spectorque` in two ways, and each one adds a different command. You can use both.

- **`/spectorque`, the review panel, in one project.** Declare the package in the project's `.pi/settings.json`, next to any packages already listed there:

  ```json
  { "packages": ["npm:pi-spectorque"] }
  ```

  Open the project in ThinkRail and choose **Trust project**. ThinkRail then installs the package from npm, and `/spectorque` and the three skills appear in its chats. Before trust, nothing is installed. The file is shared with everyone who uses the repository.
- **`/spectorque-review`, in every project.** Use **Settings → Extensions & skills → Install package…** and paste `npm:pi-spectorque`. ThinkRail treats the package as one of its extensions, so it installs it for you in every project and refuses **This repository only**. This install does not add `/spectorque`.

Add `@<version>` to `npm:pi-spectorque` to pin a version. The package runs with your permissions: trusting the project, or installing the extension, is the consent. Observed with ThinkRail 0.5.0 and `pi-spectorque` 0.6.0 on 2026-12-29 ([evidence](https://github.com/jayanez/spec-torque/issues/455#issuecomment-8187809865)).

`pi-spectorque` is also a ThinkRail extension. Its `thinkrail` manifest (`api` 1.0, title `SpecTorque`, server entry `thinkrail.ts`) adds `/spectorque-review [feature | folder | --changed [base]]`: a local, read-only review that returns findings with file and line evidence, opens no model turn and writes no source file. The `pi` manifest and `index.ts` stay as they were. The review uses the same engine as every other host.

The gallery has no submission or review. Browse and [the public gallery](https://thinkrail.ai/extensions/) list an npm package when its latest version carries the `thinkrail-extension` keyword and a valid `thinkrail` manifest, and refresh about hourly. Only npm packages are listed. A card shows the package title and description, not manifest images. `npm run pack:hosts` checks these rules on the packed package and loads both packed entries. See [ThinkRail/Pi qualification](host-common-qualification.md#thinkrail-desktop-with-pi-package) for the observed Pi compatibility route and [ThinkRail's extension reference](https://thinkrail.ai/docs/extension-reference/) for the gallery contract.


Qualification for [#205](https://github.com/jayanez/spec-torque/issues/205), 2026-12-04: ThinkRail Desktop 0.5.0 on macOS arm64 loaded the unpacked npm candidate from a local folder in an isolated profile. Its bundled UI, exercised in Chromium, showed `/spectorque-review` in the composer and five findings for the public room booking draft, including `specs/booking/spec.md:5`. The workspace remained clean. This was an unpublished candidate carrying the develop version `0.3.2`, npm archive SHA-256 `78a705912d501ee9553ba6da176382413214a674564ba52bc88712e0e04f6395`. Pi 1.6.1 independently installed the same candidate locally and returned the expected source line with `/spectorque` in offline text mode. The full Pi qualification script stopped on the no-models stderr warning, which also occurs on the unchanged develop base. Browse and public gallery placement await publication.

On 5 December 2026, ThinkRail Desktop 0.5.0 on macOS arm64 loaded the rebuilt Pi ZIP from commit `3cadad8` in a fresh profile. Its bundled renderer ran `/spectorque-review` on the same public fixture and returned five findings, including the unbounded wording at `specs/booking/spec.md:5`. The workspace stayed clean and the spec matched its original bytes. Pi 1.6.1 also installed the rebuilt archive contents in a fresh profile and ran `/spectorque` offline, returning the same source line and preserving the fixture. ZIP SHA-256: `1ed7c04dd7ff9152a60e19384329c81432d039c3936f3e110230f4facb488695`.

## Other hosts

Cursor and Copilot in VS Code can use the standard extension and their documented MCP setup; no custom branded panel is promised. Gemini CLI uses local MCP/skills and the common panel. Connection configuration shapes differ between hosts: use their current official schema rather than copying the wrapper object blindly. Full acceptance of these additional hosts is post-V1.

See [compatibility](compatibility.md) for observed versions and limits; package generation is not native qualification.

The [editor and host matrix](editor-matrix.md) ([español](editor-matrix.es.md)) records, per host, the documented MCP and skills route with its configuration paths, scopes and trust prompts, what the hosted workflows automate on Linux and macOS, and the owner-run checklists for Cursor, GitHub Copilot and the Codex IDE.

### Pi headless qualification

After `npm run check` and `npm run package:integrations`, run
`npm run qualify:pi -- /absolute/path/to/pi/dist/bundle/cli.js` with an existing
Pi installation. This opt-in check creates disposable EN/ES workspaces and empty
agent directories, disables extension/skill/context/MCP discovery and runs the
explicit local extension offline in text and JSON modes. It compares the complete
summary with the shared engine, checks the source is unchanged, and rejects JSON
model-turn events. No client installation or provider request is required.

Observed with Pi 1.5.2, Node 22.20.0, macOS 27.2.1 arm64: all four language/mode
combinations pass. Previously print mode exited successfully with empty stdout;
the extension now writes its summary explicitly in print mode. JSON retains Pi's
custom-message event stream. This qualifies the explicit extension's headless
reporting, not package/skill discovery, other client versions, other systems or
human accessibility. Those remain tracked in #7.

API behavior reference: [Pi extension modes](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md).

### Pi installed package qualification

Generate the package using the build commands above and `npm run package:pi`, then run:

```sh
npm run qualify:pi -- /absolute/path/to/pi/dist/bundle/cli.js --installed-archive artifacts/spectorque-pi-<version>.zip
```

The check extracts the exact archive outside the checkout and registers it
with Pi's project-local package manager in disposable EN/ES workspaces. It uses
an isolated agent directory, trusts each project only for the relevant commands,
and checks command and skill discovery through Pi RPC. It exercises text and JSON
reports without a model turn, verifies project trust and removal controls, and
prints the package file digest and runtime versions. The workflow **Qualify
installed Pi package** runs these checks on macOS, Linux and Windows with Pi
1.5.2. The workflow also passes `--terminal-driver /absolute/node-pty` with
Node PTY 1.1.0 to drive real Pi terminals and then opens the accepted EN/ES
feature in Chromium. It compares each scope's visible widget and finding paths
with the shared engine and retains JSON/ZIP and browser evidence by platform.
For local runs with the terminal driver, install Playwright Chromium first
and make the Node PTY spawn helper executable on macOS if needed.

For a manual walkthrough, copy each bilingual draft fixture into its own
disposable workspace. In each workspace copy `fixtures/en-complete/specs/booking`
to `specs/other`,
install the generated directory with `pi install /absolute/generated/pi --local`,
then open Pi offline with an isolated agent profile and approve the scratch
project. Run `/spectorque` and check the widget and evidence paths for **All
documents** and both feature scopes. Choose `specs/booking`, reject a proposal, accept
a reviewed proposal that leaves a pending decision, and verify stale-source
rejection by editing the selected file before accepting a second proposal.
Run `npm run qualify:handoff -- /absolute/scratch-workspace --feature specs/booking`
from the SpecTorque checkout after the first acceptance and before the stale-source exercise.
Remove the package with `pi remove /absolute/generated/pi --local --approve`
and discard the isolated workspace and profile.

The feature selector for [#24](https://github.com/jayanez/spec-torque/issues/24)
passed installed-package qualification on 2026-11-18 at
`3783beb8fed401242b0f7e20b6448c65ba487257`. The run used Pi 1.5.2,
`pi-spectorque` 0.1.0, Node 22.20.0 and macOS 27.2.1 (26B131) arm64.
The package file digest was
`287f8b5c9f0e86e779152bb7b8a5ff81ec6f29e9c9b8ff54fda681fa4c943ae2` (SHA-256).
Both EN and ES terminal runs showed 7 findings across all documents, 6 in
`specs/booking` and 2 in `specs/other`. Both feature lists included shared
`AGENTS.md` evidence. The six companion practices were `unknown` across both
features and `partial` in the complete feature. Approved changes refreshed
`specs/booking` with one open decision, which was also verified in the workbench
and JSON export. Scope cancellation, proposal rejection, sibling bytes,
stale-source rejection and the four headless language/mode combinations passed.
