# Hosted MCP server

SpecTorque runs as a public, read-only [Model Context Protocol](https://modelcontextprotocol.io) server. Add one URL to an assistant that accepts remote MCP servers, such as Claude or ChatGPT, and it can review the specifications, plans and tasks you paste into the conversation with the same engine as the local tools.

```text
https://mcp.spectorque.dev/mcp
```

- **Transport:** streamable HTTP.
- **Authentication:** none. There is no account, API key or sign-in.
- **Cost:** none.
- **Data:** it receives only what each call carries (the tool arguments and any metadata the client attaches), answers from memory and stores nothing. Cloudflare, which runs it, sees the caller's network address. See [privacy](privacy.md#hosted-mcp-server-optional) and the [terms of use](terms.md), one text for every client and directory.

The hosted server is optional. Everything else in SpecTorque (the CLI, the workbench, the editor extensions, the agent plugins and the local `spectorque` MCP server over stdio) runs on your machine and never contacts it.

**Resumen en español.** SpecTorque ofrece un servidor MCP público y de solo lectura en `https://mcp.spectorque.dev/mcp`, sin cuenta ni autenticación. Añádelo como conector personalizado en Claude, o como servidor MCP remoto en ChatGPT u otro cliente, y pide al asistente que revise los documentos que pegues. Solo recibe lo que lleva cada llamada (los argumentos y los metadatos que añada el cliente) y no guarda nada. Las peticiones tienen un límite de 32 KB; la exploración de un árbol de trabajo, git y las vistas de impacto siguen siendo locales. Soporte: [GitHub Issues](https://github.com/jayanez/spec-torque/issues).

## Connect

### Claude

1. Open **Settings → Connectors** in Claude (web or desktop).
2. Choose **Add custom connector**.
3. Enter the name `SpecTorque` and the URL `https://mcp.spectorque.dev/mcp`. Leave the advanced OAuth settings empty.
4. Add it, then enable SpecTorque for a conversation from the tools menu.

Organization plans may require an owner to add custom connectors first. In Claude Code, run:

```sh
claude mcp add --transport http spectorque https://mcp.spectorque.dev/mcp
```

Claude Code can also run the local server, which reads your work tree directly: see [integrations](integrations.md#claude-code).

### ChatGPT and other MCP clients

In ChatGPT, turn on developer mode in the settings for apps and connectors, then create a connector with the URL above and no authentication. Menu names change between versions; the OpenAI help center has the current steps. Any other client that supports remote streamable-HTTP MCP servers takes the same URL with no credentials.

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
