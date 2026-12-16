# SpecTorque for Claude Code

![SpecTorque icon](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png)

A native pane, three author/review/refine skills and eight read-only MCP tools, all backed by the shared SpecTorque engine. The `spectorque_status` tool and the workbench's **Status and planning** section add status, roadmap and impact reports, each citing its source line.

**Español:** Revisa especificaciones con un panel nativo, evidencia en las líneas de origen y cambios que puedes revisar antes de aplicarlos. Incluye tres skills y ocho herramientas MCP de solo lectura, entre ellas `spectorque_status` para los informes de estado, hoja de ruta e impacto. El análisis se ejecuta en local; el asistente del host puede ofrecer ayuda opcional con modelos.

![SpecTorque review pane in Claude Code CLI, showing findings beside the conversation, captured from 0.5.0](https://raw.githubusercontent.com/jayanez/spec-torque/b4d86e053687a617e3dbcbae2f89eb7002e38f17/docs/assets/panels/claude.png)

## Install

```sh
claude plugin marketplace add jayanez/spec-torque
claude plugin install spectorque@spectorque
```

Or in one step inside a session: `/plugin install spectorque --marketplace jayanez/spec-torque`. Then run `/spectorque [feature | folder | --changed [base]]` in a project. The pane runs `node` from `PATH`, which must be Node 22.20+. In the Claude Desktop Code tab, send the first message of a new session before typing `/spectorque`.

For an offline install, load a release archive for one session with `claude --plugin-dir /absolute/path/to/spectorque-claude-<version>.zip`.

## What this plugin runs, sends and stores

The plugin starts two local programs, both with `node` taken from your `PATH`. The MCP server runs `node ${CLAUDE_PLUGIN_ROOT}/dist/mcp.js` over standard input and output. It offers eight tools, all declared read-only, and it imports no network code, so it cannot contact any remote host. The pane's Mods hooks module (`hooks/register.js`) starts `node dist/cli.js serve` for the pane, bound to 127.0.0.1 on a random port and protected by a per-session token. That local server accepts requests only from the pane and the workbench page it serves, and it ends with the pane's session. Both programs run the engine's local analysis, which reads the documents of the current git work tree and runs `git` locally, without a shell, to list them.

Network traffic happens only when you explicitly ask for it. Importing a public GitHub repository sends unauthenticated requests to api.github.com and uses none of your GitHub credentials. Optional rewriting with a model sends the selected source line and bounded context either to Ollama at 127.0.0.1:11434 on your machine or to api.openai.com with an API key you type for that session; the key is held in memory only and is never saved. Nothing else is sent anywhere, and no provider is contacted unless you ask.

Files are written only after you approve a reviewed change. The writes are the edited specification files, new draft files you approve, and `.spectorque/confirmations.json` in the work tree, which records the practices you confirm. Each edit also creates a short-lived lock file next to the edited file and removes it afterwards.

The plugin has no telemetry or analytics, makes no automatic model calls, stores no keys, and does not change Claude Code's permission settings.

## What it does

The pane shows heuristic evidence and requires reviewed differences before writing. Findings can be filtered by practice, severity or file next to **Previous**/**Next**, and the replacement field is multiline with the full current line shown above it. No model is called by the pane. The MCP tools never write files. The pane shows the engine's text in Spanish when Claude Code's `language` setting is Spanish (`"spanish"`), or, with no setting, when `LC_ALL`, `LC_MESSAGES` or `LANG` is; `SPECTORQUE_LANGUAGE=es` or `en` overrides both. Assessments and MCP results stay English. From a checkout, run `npm run package:integrations` before `claude plugin test integrations/claude`: the pane imports the packaged `dist/presentation.js`. See the repository's [integration guide](https://github.com/jayanez/spec-torque/blob/develop/docs/integrations.md#claude-code) and [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) for the exact observed validation and remaining client qualification.
