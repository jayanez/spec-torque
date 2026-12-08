# Codex binding spike (#117)

Codex `codex-cli 0.174.0`, darwin/arm64, Node v22.20.0. Headless app-server and exec against a scripted loopback provider with a dependency-free probe server. It is not Codex Desktop and not a native client acceptance.

Relations are to the directory the chat really had: `thread-cwd`, `git-root`, `alias` (a symbolic link to it), `empty` (no workspace sent), `not sent`.

| Scenario | Varies | Probe listed | Server process cwd (direct call) | Server process cwd (model turn) | Turn metadata `workspaces` | `sandboxCwd` (direct call) | `sandboxCwd` (model turn) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `reg-legacy-nocwd` | registration | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | not sent | not sent |
| `reg-legacy-cwd` | registration | yes | other | other | thread-cwd (is git root) 1/3; empty 2/3 | not sent | not sent |
| `reg-portable` | registration | yes | other | other | thread-cwd (is git root) 1/3; empty 2/3 | not sent | not sent |
| `reg-project-nocwd` | registration | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | not sent | not sent |
| `reg-project-cwd` | registration | yes | thread-cwd (is git root) | thread-cwd (is git root) | empty 2/3; thread-cwd (is git root) 1/3 | not sent | not sent |
| `cwd-repo-root` | thread cwd | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | not sent | not sent |
| `cwd-subdirectory` | thread cwd | yes | thread-cwd | thread-cwd | git-root | not sent | not sent |
| `cwd-linked-worktree` | thread cwd | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | not sent | not sent |
| `cwd-symlink` | thread cwd | yes | thread-cwd (is git root) | thread-cwd (is git root) | empty 1/3; alias of thread-cwd 2/3 | not sent | not sent |
| `cwd-two-threads` | thread cwd | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) 3/6; empty 3/6 | not sent | not sent |
| `cwd-no-git` | thread cwd | yes | thread-cwd | thread-cwd | empty | not sent | not sent |
| `cwd-turn-override` | thread cwd | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) 4/6; empty 2/6 | not sent | not sent |
| `trust-unlisted` | project trust | yes | thread-cwd (is git root) | thread-cwd (is git root) | empty | not sent | not sent |
| `trust-untrusted` | project trust | yes | thread-cwd (is git root) | thread-cwd (is git root) | empty 2/3; thread-cwd (is git root) 1/3 | not sent | not sent |
| `trust-untrusted-project-config` | project trust | no | no call | no call | no call | no call | no call |
| `trust-unlisted-project-config` | project trust | no | no call | no call | no call | no call | no call |
| `meta-sandbox-state` | server capability | yes | thread-cwd (is git root) | thread-cwd (is git root) | empty | thread-cwd (is git root) | thread-cwd (is git root) |
| `meta-sandbox-state-subdirectory` | server capability | yes | thread-cwd | thread-cwd | empty 1/3; git-root 2/3 | thread-cwd | thread-cwd |
| `meta-sandbox-state-worktree` | server capability | yes | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) | thread-cwd (is git root) |
| `meta-sandbox-state-no-git` | server capability | yes | thread-cwd | thread-cwd | empty | thread-cwd | thread-cwd |
| `driver-exec` | driver | yes | no call | thread-cwd (is git root) | thread-cwd (is git root) | no call | not sent |
| `driver-exec-worktree` | driver | yes | no call | thread-cwd (is git root) | thread-cwd (is git root) | no call | not sent |
| `driver-exec-sandbox-state` | driver | yes | no call | thread-cwd (is git root) | thread-cwd (is git root) | no call | thread-cwd (is git root) |
| `trackb-config-in-linked-worktree` | binding mismatch | yes | other | other | empty 2/3; thread-cwd (is git root) 1/3 | not sent | not sent |
| `trackb-config-in-linked-worktree-sandbox-state` | binding mismatch | yes | other | other | thread-cwd (is git root) 2/3; empty 1/3 | thread-cwd (is git root) | thread-cwd (is git root) |
| `guard-bound-worktree` | binding guard | yes | no call | no call | no call | no call | no call |
| `guard-config-in-linked-worktree` | binding guard | yes | no call | no call | no call | no call | no call |

## Totals

- Process cwd equals the chat cwd when the server is registered without `cwd` (legacy plugin `.mcp.json`, project config): 108/108 calls.
- Turn metadata `workspaces` was empty on 30/75 model-turn calls.
- `sandboxCwd` reached a server that advertised `codex/sandbox-state`: 18/18 model-turn calls and 15/15 direct app-server calls.
- `sandboxCwd` reached a server that did not advertise it: 0/105 calls.

## Shipped server, `open_spectorque` called through the host

| Scenario | Direct call result | Model turn result |
| --- | --- | --- |
| `guard-bound-worktree` | SpecTorque viewer opened. | SpecTorque viewer opened. |
| `guard-config-in-linked-worktree` | SpecTorque viewer opened. / Warning: this chat works in a different worktree than the one SpecTorque is bound to, so the viewer shows the bound worktree. Run $spec-setup in this worktree and open a new chat. | SpecTorque viewer opened. / Warning: this chat works in a different worktree than the one SpecTorque is bound to, so the viewer shows the bound worktree. Run $spec-setup in this worktree and open a new chat. |

`initialize` received by the probe: protocol `2025-06-18`, client `{"name":"codex-mcp-client","title":"Codex","version":"0.174.0"}`, capabilities `{"experimental":{"codex/auth-change":{}},"extensions":{"codex/connection-lease":{}},"elicitation":{"form":{},"url":{}}}`. MCP roots were advertised in 0 of 69 scenarios that started a probe.

Environment names the probe received (server started by a plugin): `SPECTORQUE_SPIKE_LABEL`, `SPECTORQUE_SPIKE_TRACE` plus the host default set; `PLUGIN_ROOT`, `PWD` and `CODEX_*` were absent unless listed.
