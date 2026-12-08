# Codex root binding: Track A re-evaluation (#117)

[#117](https://github.com/jayanez/spec-torque/issues/117) chose **Track B** after the native Desktop spike: the plugin registers no MCP server, and `$spec-setup` writes a project-scoped `spectorque-workspace` binding (command, `cwd` and `SPECTORQUE_ROOT` of the worktree) into the trusted worktree's `.codex/config.toml`. **Track A** would instead let the server take its root from the host when `SPECTORQUE_ROOT` is absent. This page records the headless re-evaluation with the current Codex CLI, the decision, the trust analysis for the owner, the one hardening it led to, and the owner-run Desktop checklist for the update-and-repair observation that is still open. Spanish: [guía](es.md#vinculación-de-la-raíz-en-codex-117).

## Decision

**Track A is not adopted. `integrations/codex/server.ts` still takes its root only from `SPECTORQUE_ROOT`.** The working directory a legacy-format server inherits is real and, in every headless call observed, equal to the chat's directory. But it is an unspecified fallback of the legacy `.mcp.json` format, the host's own portable format does not give it, MCP roots are not advertised, and the other host signals are experimental or best effort. The criterion (documented and stable, not an accident of the spawn directory) is not met. Track B also keeps the project-trust gate that Track A would remove (see [trust](#trust-and-security-decision)).

The spike exposed one gap in Track B, and it is hardened: a binding written for one checkout (a committed or copied `.codex/config.toml`) is silently read by a chat that works in another worktree. The server now asks the host for the chat's working directory and, when the host places the chat in another work tree, `open_spectorque` still opens the bound viewer and adds a warning that names no path. See [binding guard](#binding-guard).

## Method

`scripts/spike-codex-binding.mjs` (`npm run spike:codex-binding`, not shipped) registers a dependency-free probe MCP server (`scripts/codex-binding-spike/probe-server.mjs`) in several ways, one variable at a time, drives a real `codex app-server` and `codex exec`, and records from the probe: process cwd and real path, environment names (values only for `PWD`, `OLDPWD`, `INIT_CWD`, `PLUGIN_ROOT`, `PLUGIN_DATA`, `CLAUDE_PLUGIN_*`, `CODEX_*`, `SPECTORQUE_*`), the `initialize` request, whether MCP roots are advertised and what `roots/list` returns, every tool call's `_meta`, and tool exposure from `mcpServerStatus/list` and from the model request. Each scenario has its own `CODEX_HOME`, a fixture project (trusted, except in the `trust-*` scenarios) and a linked worktree, and runs three times, because some host signals vary between identical runs. A scripted model provider on `127.0.0.1` answers with a tool call and then a message, and `chatgpt_base_url` points at it too, so no inference request leaves the machine; no credentials are used (`OPENAI_API_KEY` and `CODEX_API_KEY` are removed, analytics and feedback are off). The script does not block other Codex network traffic. Machine-readable results (`codex-binding-spike.json`) and a generated summary (`codex-binding-spike.md`) are written to `--out`.

Observed 2026-12-08 on macOS 27.2.1 arm64, Node 22.20.0: Codex CLI **0.174.0** (current npm release, installed in a scratch directory) and **0.170.0** (the one installed on the machine), 27 scenarios, 81 runs each. This is headless evidence: it is not Codex Desktop, and Desktop's bundled Codex (`0.171.0-alpha.13.2` in the earlier spike) was not run.

## Findings

| Question | Observed | Contract |
| --- | --- | --- |
| Process cwd of a server registered with no `cwd` (legacy plugin `.mcp.json` or project `.codex/config.toml`) | The chat's directory, in 108 of 108 calls (each version; see the [recorded results](#recorded-results)): repository root, a subdirectory (not the git root), a linked worktree, a symbolic link (reported by its real path), a non-git folder, two threads in one app-server (two processes, one per directory) and a turn that overrides `cwd` (a new process in the new directory). `codex exec -C <dir>` is the same. The app-server's own cwd, set elsewhere, is not used. | Not documented. The [MCP page](https://learn.chatgpt.com/docs/extend/mcp) says `cwd` is the "Working directory to start the server from" and states no default. In the host source the launcher's `fallback_cwd` is "used when the MCP server config omits `cwd`, so relative commands resolve from the caller's runtime working directory" ([`stdio_server_launcher.rs`](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/rmcp-client/src/stdio_server_launcher.rs)), and it is the session's cwd. |
| The same with the portable `mcp.json` ([Agent Plugins](https://developers.openai.com/codex/plugins/build) layout) | The installed plugin directory, not the chat. | Host source, not the user docs: an absent `cwd` defaults to `${PLUGIN_ROOT}` ([`agent_plugin_config.rs`](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/codex-mcp/src/agent_plugin_config.rs)). The [plugin guide](https://developers.openai.com/codex/plugins/build) describes `.mcp.json` as the Codex compatibility layout and the portable `plugin.json` plus `mcp.json` as the format for new packages. |
| An explicit `cwd` | Honored (control). | Documented. |
| MCP roots | The probe's `initialize` received `elicitation`, `experimental["codex/auth-change"]` and, on 0.174.0, `extensions["codex/connection-lease"]`; `roots` was never advertised (0 of 69 probe starts on each version). | Absent. |
| Environment | Only the host's default set plus the configured `env`; no `PLUGIN_ROOT`, `PWD`, `CODEX_*` or workspace variable. | Not applicable. |
| Turn metadata `_meta["x-codex-turn-metadata"].workspaces` | Keys are git roots as the host resolved them (the repository root for a subdirectory chat, the link's own path for a symlink). Only on model-driven calls, never on direct `mcpServer/tool/call`. Empty on 63 of 75 model-turn calls on 0.170.0 and 30 of 75 on 0.174.0; the same scenario was empty in one run and filled in the next, and is always empty outside git. | Undocumented. The host source collects it in a background git task and publishes it when ready (`turn_metadata.rs`), which matches the empty first calls. |
| `_meta["codex/sandbox-state"].sandboxCwd` (the server advertises `experimental["codex/sandbox-state"]` in `initialize`) | The chat's directory as a `file:` URI, exactly as given (a subdirectory stays a subdirectory), in 18 of 18 model-turn calls on both versions and in 15 of 15 direct app-server calls on 0.174.0 but 0 of 15 on 0.170.0. Never sent to a server that did not advertise it (0 of 105). Also holds for `codex exec` and a non-git folder. | Experimental, described only in the host repository ([`codex-mcp/README.md`](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/codex-mcp/README.md)); it has already been renamed (`codex/sandbox-state-meta` is a deprecated alias) and a WSL case reports a Linux path a Windows server cannot read ([openai/codex#29639](https://github.com/openai/codex/issues/29639)). |
| Project trust | A project-scoped server (`.codex/config.toml`) is not started when the project is untrusted or has no trust entry (the probe is not listed). A server registered by a plugin is started in both cases, in the chat's directory. | Documented for project config: "Codex loads project `.codex/` layers only when you trust the project" ([config basics](https://learn.chatgpt.com/docs/config-file/config-basic)). Plugin servers are user-level and not covered. |
| Track B config checked out in a linked worktree (`trackb-config-in-linked-worktree*`) | The server runs in the checkout the config names while the chat is in the worktree, and nothing in the process says so. `sandboxCwd` and (when filled) `workspaces` name the worktree. | The gap the guard closes. |

The host writes the `codex/sandbox-state` entries itself: its source removes them from caller-supplied metadata ("Direct callers cannot set host-owned authority"), so neither the model nor tool arguments can set them. The 0.170.0 result matters in practice, not only for tests: Desktop tool calls are model-driven, and those carried `sandboxCwd` on both versions. The full tables are in the script's output (`npm run spike:codex-binding -- --repeat 3 --out <dir>`).

## Recorded results

The script's generated summaries for the final runs (81 runs each, no scenario reported a problem, `--repeat 3`) are committed: [Codex 0.174.0](codex-binding-results/codex-0.174.0.md) and [Codex 0.170.0](codex-binding-results/codex-0.170.0.md). The machine-readable files (about 1 MB each, with paths, UUIDs and commit hashes made anonymous) are not committed; their SHA-256 are `7c747e30f0e9ea3010cdcb4fed6d74aae6e5ebcadf4ed16a13130cec0651855b` (0.174.0) and `8b14cbb2c57f90f0c08b38a76496a66f57537f94d39fc8bbaa66ba579a2565d9` (0.170.0). A rerun does not reproduce them byte for byte (the host's asynchronous metadata varies), and the counts above can move by a few calls.

## Why not Track A

1. The inherited directory is the host's fallback when a server's `cwd` is omitted, and the only registration in the portable format does not use it. The host's own new format defaults to the plugin directory, so a plugin that relied on it would break the day it adopts that format, which the plugin guide recommends and our manifest already uses.
2. No documented signal replaces it. Roots are not advertised, `workspaces` is empty more often than not, and `sandboxCwd` is experimental, was absent on direct calls in 0.170.0 and is documented only in the host repository.
3. The chat's directory is not the worktree root (subdirectory chats are common), so a host-derived root needs the engine's git-root resolution on top, and the resulting root can differ from the one the user approved.
4. Track A removes the explicit binding step that keeps the server out of untrusted folders (below).

Revisit when Codex documents a stable per-call workspace (MCP roots, or `codex/sandbox-state` out of experimental) or defines the plugin server's directory as the workspace.

## Trust and security decision

For the owner. Track B stands; these are the reasons and the rules the guard follows.

- **Untrusted workspaces.** A plugin-registered server runs in any folder a chat opens, trusted or not (observed, with and without a trust entry). The project binding of Track B exists only where the user trusted the folder and approved the protected write, and Codex does not load it otherwise (observed and documented). With Track A the server would read, index and return the text of an untrusted checkout to the model on the first `$spec-view`. The engine treats documents as untrusted data and the server never writes, but the read would no longer be a decision. Keeping the binding explicit keeps that decision with the user.
- **Host metadata is a hint, not authority.** The guard uses `sandboxCwd` and `workspaces` only to compare, never to choose a root, read a document or write anything. To compare it resolves each reported path with `realpath` and asks git (the hardened helper the engine uses, no shell, no network) for that path's work-tree root, which reads that folder's git metadata even when the folder is untrusted. A host that sends nothing, a malformed value, a `file:` URI for another machine, a UNC or device path (never resolved, because that would contact a host named by the metadata), a relative path or a path that does not exist counts as unknown, which is not a mismatch. At most 16 entries of at most 4096 characters are read.
- **Symbolic links.** The server's cwd is the real path. `workspaces` keys can be the link's own path. The guard resolves every path with `realpath` before comparing, so an alias of the bound worktree is the same tree.
- **Worktree roots.** `sandboxCwd` is the chat's directory, which can be a subfolder. The guard therefore compares work trees (the git toplevel from the hardened helper the engine already uses), not folders: a subfolder is the same tree, a sibling linked worktree is another, and so is a linked worktree that lives inside the bound folder (a plain containment test would call it the same). Outside git a folder is the same tree when one contains the other.
- **Information shown.** The warning and its `_meta.bindingMismatch` flag name no path. The paths stay in the host and in the local server log only on an error.
- **Never a write.** The guard does not change what the viewer reads. A mismatch is reported; the repair is the existing `$spec-setup` check and approved write in the right worktree.
- **Limits.** It is a hint, so it can stay quiet when it should speak: the host sends nothing (older or other hosts, or a host that renamed the capability: the guard is then inert and nothing says so), one of several reports matches the bound tree, the chat is in a folder that holds the worktrees but is not itself a work tree, or git fails for one side and the guard falls back to folder containment (which calls a linked worktree nested in the bound folder the same tree). A submodule counts as part of the checkout that contains it. It was observed only with Codex 0.170.0 and 0.174.0.

## Binding guard

`integrations/codex/binding-guard.ts` is used only by `open_spectorque`. The server declares `experimental["codex/sandbox-state"]` in `initialize`, so a Codex host adds the chat's directory to each tool call; any other host ignores it. If the host places the chat in another work tree than `SPECTORQUE_ROOT`'s, the tool result adds this text and `_meta.bindingMismatch: true`:

> Warning: this chat works in a different worktree than the one SpecTorque is bound to, so the viewer shows the bound worktree. Run $spec-setup in this worktree and open a new chat.

Verified: unit and stdio tests (`tests/codex-binding.test.ts`), `npm run verify:codex-package` against the installed ZIP, and the spike's `guard-*` scenarios, which run the shipped `runtime/server.mjs` under a real Codex app-server (a model-driven `open_spectorque` call returns the warning on 0.170.0 and 0.174.0; a direct app-server call does on 0.174.0 only, because 0.170.0 sends no sandbox state on direct calls; the bound worktree never warns). Not verified in the installed Desktop app: see step 9 below.

## Owner-run: Codex Desktop update-and-repair observation

Open since the #117 audit: the stale-binding repair after a real plugin update has not been observed in Codex Desktop. [`verify:codex-package`](../scripts/verify-codex-package.mjs) and the 2026-12-04 packaged-CLI control cover the status and the revision-bound write, not Desktop. The record below is native client evidence for the build it names, and nothing here posts it to the issue.

Prepare once: Codex Desktop with an existing profile, Node 22.20+ available to the app, a disposable worktree `W` (any small public repository with a `specs/` folder), the release ZIPs `spectorque-codex-0.3.1.zip` and a newer one (0.3.2 or later) each verified against its `.sha256`, and an offline marketplace as in the [package guide](../integrations/codex/README.md#install-and-bind-a-worktree).

1. Record the installed build: the version in **About** and `CFBundleShortVersionString` and `CFBundleVersion` of the app's `Info.plist`, the bundled Codex version, and the macOS version.
2. Install 0.3.1: extract the ZIP as `plugins/spectorque` in the marketplace, `codex plugin marketplace add .`, `codex plugin add spectorque@spectorque-local --json`; note `installedPath`.
3. Open `W` in Desktop, trust it, start a local chat, choose **Spectorque: Spec Setup** (`$spec-setup`), approve the protected write, and confirm `.codex/config.toml` holds one `spectorque-workspace` block. Open a new local chat and run `$spec-view`: the viewer renders `W`'s assessment (the control).
4. Update: replace the files of `plugins/spectorque` with the newer ZIP's extraction, then reinstall (`codex plugin remove spectorque@spectorque-local`, `codex plugin add spectorque@spectorque-local --json`), as the package guide's update step says for the offline route. The installed path changes with the version; note the new `installedPath`. Do not edit `.codex/config.toml`.
5. In a new local chat on `W`, run `$spec-setup` again. Expected: the check reports **`stale`** and proposes only the changed paths. Record the status exactly as shown.
6. Approve the protected write. Expected: one block updated in place, unrelated TOML and `.codex/environments/environment.toml` unchanged.
7. Run `$spec-setup` once more. Expected: **`configured`**, with no write approval requested.
8. Open a new local chat on `W` and run `$spec-view`. Expected: the viewer renders `W`'s assessment, and the running server comes from the new `installedPath` (for example `ps -ax -o command= | grep 'runtime/server.mjs'`).
9. Optional, for the guard: commit `W`'s `.codex/config.toml` on a scratch branch, add a linked worktree `W2` of that branch, open `W2` as a trusted local project, start a chat and run `$spec-view`. Expected: the viewer opens and the reply carries the `$spec-setup` warning; then run `$spec-setup` in `W2` and confirm the warning disappears in a new chat. Record the Desktop build and the exact text shown.

Then format the record, which hashes both ZIPs and checks the version in each `plugin.json` and the `.sha256` files:

```sh
npm run format:codex-update-evidence -- --previous spectorque-codex-0.3.1.zip --current spectorque-codex-0.3.3.zip \
  --desktop-build "26.xxxx.xxxxx" --bundled-codex "0.1xx.x" --os "macOS 27.x arm64" \
  --status-after-update stale --write-approved yes --status-after-repair configured --new-chat-view yes \
  --note "Existing profile; installed from a local marketplace."
```

The command prints a Markdown record ending in `Result: MET (answers reported by the owner; both packages hashed here).` or `Result: NOT MET, because …`. It exits 1 on an answer it cannot interpret (an unknown option, a status that is not `missing`, `configured` or `stale`, text with a line break, a ZIP that is not a SpecTorque package, an unreadable `.sha256` file) and 2 when it prints a NOT MET record. Paste the record where the owner decides; add a row to `docs/compatibility.md` only for a real run, and keep it apart from package, app-server and browser evidence.

## Reproduce the spike

```sh
npm ci --ignore-scripts
npm run package:integrations        # builds integrations/codex/runtime/server.mjs for the guard scenarios
CODEX_EXECUTABLE=/path/to/codex npm run spike:codex-binding -- --repeat 3 --out /tmp/codex-binding
npm run spike:codex-binding -- --list              # scenarios and what each varies
npm run spike:codex-binding -- --summarize /tmp/codex-binding/codex-binding-spike.json
```

Node 22.20+ and a `codex` executable (`npm install @openai/codex@0.174.0` in a scratch directory works) are required. The output directory holds a disposable `run-*` tree with each scenario's `CODEX_HOME`, fixture and trace.
