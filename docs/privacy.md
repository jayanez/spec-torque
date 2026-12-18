# Privacy and trust boundaries

Default operation is local: browser memory and a Node server bound to 127.0.0.1, started by the `serve` command. In the Claude Code plugin the pane starts it only when you press Open common workbench. For the Claude Code plugin, its README lists what it [runs, sends and stores](../integrations/claude/README.md#what-this-plugin-runs-sends-and-stores). No analytics, telemetry, tracking pixel, automatic model calls or stored API keys. Refreshing closes the browser's in-memory history; export before leaving.

Local discovery stays inside the current git work tree, or under the explicitly selected root. It lists files with git when available, so ignored paths, nested work trees and submodules are left out unless `.spectorque.json` includes them inside the work tree. It skips symlinks, dependency/output folders and secret-like paths, limits depth/file count/size, indexes paths without reading them and reads only the selected scope's Markdown candidates. Git runs locally without a shell and with filesystem monitors disabled. When the workbench connects to its local server, it loads the work tree that server was started for: the feature preselected with `serve --feature`, the features changed on the branch with `serve --changed`, or the whole work tree when it fits one 500-document read. That is exactly what **Reload local workspace** reads. Above the limit with nothing preselected it reads nothing and offers the feature picker, and it never replaces a draft, edit or import started before it connected. Reports can contain sensitive source excerpts: inspect them before sharing. The tool is not a secret scanner.

Public GitHub import makes explicit unauthenticated requests to api.github.com, resolves a commit and downloads bounded text blobs. It does not execute repository code, install dependencies or use your GitHub credentials. Private repositories are outside this import flow.

Optional provider rewriting sends the selected source line and bounded supplied context to the chosen endpoint. Ollama uses loopback port 11434; OpenAI uses api.openai.com and the key supplied in that session. Keys are held in browser memory, passed only to the local server and never intentionally logged or saved. Host-model mode exports a prompt for the host; the host's own privacy settings govern processing. No provider is contacted until explicitly requested.

The public directory skills use the host assistant to process the text the user supplies. The host’s data controls apply. The skills bundle contains instructions and listing assets. It ships without the SpecTorque engine, an MCP server or analytics code.

Imported text is untrusted data. It may contain hostile instructions. Prompts label it as source data; no model output is executed. Numbers, identifiers and normative words are mechanically checked, but semantic preservation requires review.

The local API checks Host, Origin and a session token, has request bounds and does not enable CORS. This prevents ordinary cross-origin web access; it is not an authentication boundary against another process running as your user. Do not expose the port publicly. Disk writes require explicit actions, source hashes and path validation. Besides the edited specification files, the work tree's `.spectorque/confirmations.json` records the practices a person confirmed, and is written only on that confirmation. A bounded local undo stack can reject undo if the current file changed.

Editable ZIP exports preserve feature-relative paths and reject unsafe or colliding portable paths. They are bounded to 20 MB of source content; select a single feature for larger workspaces. The selected feature scope also controls the exported source collection.

## Hosted MCP server (optional)

SpecTorque can also run as a hosted MCP server, for hosts that only accept a remote server, such as the OpenAI plugin directory. It is optional and separate: every other surface stays local, and installing the npm package, the CLI, the editor extensions or the skills never contacts it. Its code is `src/remote`, deployed by the project owner as a Cloudflare Worker (`integrations/remote/wrangler.toml`).

- **What it receives.** The text your assistant sends in each tool call: the documents to analyze, report or refine, or the answers for a draft. Nothing else about you or your repository is sent by SpecTorque; the assistant host and Cloudflare see the connection metadata any web request carries, such as your IP address.
- **What it keeps.** Nothing. Each request is answered from memory and forgotten: no database, no cache, no file, no account and no analytics. The code writes no arguments or results to any log, and Workers invocation logs and observability are switched off in the configuration. Cloudflare, the processor, may keep operational network data under its own terms.
- **What it can do.** Five read-only tools on the supplied text (`analyze_specs`, `export_report`, `create_specs`, `refinement_context`, `propose_refinement`). It reads no files, runs no git, calls no other service and no model, and writes nothing; proposals are returned to the assistant. Requests over 50 KB are refused.
- **Who can call it.** Server-to-server callers and browser origins on a short allowlist; other browser origins and unexpected Host headers are refused. There are no accounts or credentials.
- **How to stay fully local.** Use the local MCP server (`spectorque` over stdio), the CLI or the workbench, which keep documents on your machine. Discovery of a work tree, change verification and status exist only locally. Do not install the remote plugin, or remove its connector in your assistant.

The text of imported documents remains untrusted data on this server as everywhere else.
