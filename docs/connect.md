# Connect SpecTorque to Claude, ChatGPT and any MCP client

SpecTorque runs as a public, read-only hosted [Model Context Protocol](https://modelcontextprotocol.io) server. Add one URL to an assistant that accepts remote MCP servers, such as Claude or ChatGPT, and it can review the specifications, plans and tasks you paste into the conversation with the same engine as the local tools.

```text
https://mcp.spectorque.dev/mcp
```

- **Transport:** streamable HTTP.
- **Authentication:** none. There is no account, API key or sign-in.
- **Cost:** none.
- **Data:** it receives only what each call carries (the tool arguments and any metadata the client attaches), answers from memory and stores nothing. Cloudflare, which runs it, sees the caller's network address. See [privacy](privacy.md#hosted-mcp-server-optional) and the [terms of use](terms.md), one text for every client and directory.

**Demo video.** [connect.mp4](https://jayanez.github.io/spec-torque/assets/demo/connect.mp4) (86 s, silent; also [WebM](https://jayanez.github.io/spec-torque/assets/demo/connect.webm)) shows the five main use cases (analyze, export a report, draft, refine one requirement, compare two versions) and three out-of-scope requests, each with the prompt, the tool call and the real response from this server. `npm run docs:capture -- --only demo` regenerates it.

The same guide is on the website at [jayanez.github.io/spec-torque/connect/](https://jayanez.github.io/spec-torque/connect/) ([Spanish](https://jayanez.github.io/spec-torque/es/connect/)), the documentation link of every directory listing.

The hosted server is optional. Everything else in SpecTorque (the CLI, the workbench, the editor extensions, the agent plugins and the local `spectorque` MCP server over stdio) runs on your machine and never contacts it.

**Resumen en español.** SpecTorque ofrece un servidor MCP público y de solo lectura en `https://mcp.spectorque.dev/mcp`, sin cuenta ni autenticación. En Claude, añádelo desde su [listado en el directorio de Claude](https://claude.ai/directory/spectorque) o como conector personalizado; en ChatGPT, como servidor MCP personalizado desde Plugins; en otros clientes, como servidor MCP remoto. Después, pide al asistente que revise los documentos que pegues. Solo recibe lo que lleva cada llamada (los argumentos y los metadatos que añada el cliente) y no guarda nada. Las peticiones tienen un límite de 32 KB; la exploración de un árbol de trabajo, git y las vistas de impacto siguen siendo locales. Soporte: [GitHub Issues](https://github.com/jayanez/spec-torque/issues).

## Connect

### Claude

The recommended route is the [SpecTorque listing in the Claude directory](https://claude.ai/directory/spectorque): open it and connect SpecTorque from there.

To add it as a custom connector instead ([Anthropic's steps](https://claude.com/docs/connectors/custom/add-unlisted)):

1. Open **Customize → Connectors** in Claude, select **Add**, then **Add custom connector**.
2. Enter the name `SpecTorque` and the URL `https://mcp.spectorque.dev/mcp`, then click **Continue**.
3. Keep the sign-in setting marked **Detected**, or choose **No sign-in**. Click **Add**, then **Connect**.
4. In a chat, turn SpecTorque on from the **+** button, under **Connectors**.

On Team and Enterprise plans, an Owner adds the connector in **Organization settings → Connectors**, and members then connect it from their connectors.

### Claude Code

Run:

```sh
claude mcp add --transport http spectorque https://mcp.spectorque.dev/mcp
```

Claude Code can also run the local server, which reads your work tree directly: see [integrations](integrations.md#claude-code).

### ChatGPT

The SpecTorque plugin is not in the ChatGPT plugin directory yet. Until it is, add the server as a custom MCP server on ChatGPT web ([OpenAI's steps](https://help.openai.com/en/articles/12584461)); developer mode is not needed:

1. Open **Plugins**, select **+**, then **Add custom MCP server**.
2. Enter the name `SpecTorque` and, under **Connection**, the URL `https://mcp.spectorque.dev/mcp`.
3. Set authentication to **No authentication**, check **I understand and want to continue**, then select **Create as a plugin**.

In Business workspaces, only admins and owners can create one. Menu names change between versions; the OpenAI help center has the current steps.

### Other MCP clients

Any other client that supports remote streamable-HTTP MCP servers takes the same URL with no credentials or headers.

The server refuses requests that carry an `Origin` header, so MCP clients that run inside a web page cannot use it. Clients that call from a server or a desktop application can.

To list the tools from a terminal:

```sh
npx @modelcontextprotocol/inspector --cli https://mcp.spectorque.dev/mcp --transport http --method tools/list
```

## Tools

Seven tools, all read-only: none of them writes, calls another service or calls a model. Each takes the document text in its arguments.

| Tool | Title | What it does |
|---|---|---|
| `analyze_specs` | Analyze specifications | Assesses a set of spec, plan and task documents against 40 EPIC practices and returns findings with the exact source line and heuristic scores. |
| `export_report` | Export Markdown report | Returns the same assessment as a Markdown report, in English. Confirmed credit is kept on disk by a local installation and is not part of a hosted report. |
| `create_specs` | Draft spec, plan and tasks | Drafts a spec, a plan and tasks from your explicit decisions. Missing decisions stay as open questions. Returns the documents; nothing is written. |
| `refinement_context` | Get refinement context | Returns one source line and a prompt that labels the document as untrusted data, so the assistant can propose a rewrite. |
| `propose_refinement` | Propose a line refinement | Checks a rewrite of one line (identifiers, quantities and obligations must survive) and returns a proposal with a source hash. The assistant or you apply it. |
| `verify_changes` | Verify changes between versions | Compares two document sets, before and after: changed requirement and task definitions, unchanged lines that cite them, and findings that appeared or disappeared. |
| `spectorque_status` | Show status or roadmap | Reads the declared status or the dependency roadmap of a set of planning documents, citing each source line. |

Scores are heuristic signals, not a judgment of quality; every finding cites a line you can check. See the [rubric](rubric.md).

## Example prompts

1. "Review this spec for unclear requirements and missing acceptance criteria." Then paste `spec.md`, or `spec.md`, `plan.md` and `tasks.md`. The assistant calls `analyze_specs`.
2. "Here are the old and new versions of my spec. Which requirement changes need their dependent lines re-checked?" Then paste both versions. The assistant calls `verify_changes`.
3. "Show me the roadmap implied by these plan and tasks documents." Then paste them. The assistant calls `spectorque_status` with the roadmap view.

Also: "Draft a spec, plan and tasks for a room booking feature, and ask me about anything that is missing." The assistant asks for your decisions and calls `create_specs`.

## Limits

- **No work tree and no git.** The server sees only what each call carries, not your files. Discovering specifications in a repository, comparing against a git revision, and the impact and changed-since views of status need the [local installation](../README.md#install).
- **32 KB per request.** Larger requests are refused with a message. Both document sets of `verify_changes` count toward the same limit. Analyze one feature at a time, or use the local tools for larger sets.
- **Rate limit.** At most 10 requests per 10 seconds from one network address. Verified assistants that call from their own servers are exempt.
- **Stateless.** Each request is answered on its own. There are no sessions, and stream subscriptions (`subscriptions/listen`) are refused.
- **Nothing is applied.** Proposals come back to the assistant. Writing a change to a file is your decision, made in your editor or through the local workbench.
- **Untrusted input.** Document text is treated as data. Prompts label it as such and no model output is executed.

## Privacy

The server stores nothing: no database, cache, file, account or analytics of its own, and its code logs no arguments or results. It runs on Cloudflare Workers, which processes each request and keeps aggregate metrics without document text. The full statement, including what the network provider sees, is in [privacy](privacy.md#hosted-mcp-server-optional); use of the server is under the [terms of use](terms.md).

## Support

Ask questions and report problems in [GitHub Issues](https://github.com/jayanez/spec-torque/issues). Do not paste private documents there. Report a security vulnerability privately, as [SECURITY.md](../SECURITY.md) describes.

The design notes for the server are in [hosted MCP design](design/hosted-mcp.md).
