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

The plugin runs local programs only, all with `node` taken from your `PATH`. The MCP server runs `node ${CLAUDE_PLUGIN_ROOT}/dist/mcp.js` over standard input and output. It offers eight tools, all declared read-only, and the shipped file contains no network code, so it cannot contact any remote host. The pane's Mods hooks module (`hooks/register.js`) runs `node --version` and short-lived `node dist/cli.js` commands for each analysis and each edit you apply. When you press Open common workbench it also starts `node dist/cli.js serve`, bound to 127.0.0.1 on a random port and protected by a per-session token, and copies the workbench address to your clipboard. That server stops when you close the workbench or the pane, or when the session ends. It checks the Host and Origin headers and the token, so web pages from other sites cannot use it, but it does not protect against other programs running as your user. The engine reads the documents of the current git work tree and runs `git` locally, without a shell, to list and compare them with local history; git never fetches.

Network traffic happens only when you explicitly ask for it. Importing a public GitHub repository sends unauthenticated requests to api.github.com and uses none of your GitHub credentials. Optional rewriting with a model sends the selected source line, up to 12,000 characters of the document as context, and the model name, either to Ollama at 127.0.0.1:11434 on your machine or to api.openai.com with an API key you type for that session. The key is held in memory only and is never saved. Nothing else is sent anywhere, and no provider is contacted unless you ask.

Files are written only on an explicit action. After you approve a reviewed change, the plugin writes the edited specification files, new draft files and their folders, and `.spectorque/confirmations.json` in the work tree, which records the practices you confirm. Undo restores earlier content, and exports and reports are saved through your browser's downloads. Each write also creates short-lived lock and temporary files next to its target and removes them afterwards. The plugin also remembers your chosen scope per work tree in Claude Code's mod store, and the workbench keeps its panel layout in the browser's local storage.

The plugin has no telemetry or analytics, makes no automatic model calls, stores no keys, and does not change Claude Code's permission settings.

## What it does

The pane shows heuristic evidence and requires reviewed differences before writing. Findings can be filtered by practice, severity or file next to **Previous**/**Next**, and the replacement field is multiline with the full current line shown above it. No model is called by the pane. The MCP tools never write files. The pane shows the engine's text in Spanish when Claude Code's `language` setting is Spanish (`"spanish"`), or, with no setting, when `LC_ALL`, `LC_MESSAGES` or `LANG` is; `SPECTORQUE_LANGUAGE=es` or `en` overrides both. Assessments and MCP results stay English. From a checkout, run `npm run package:integrations` before `claude plugin test integrations/claude`: the pane imports the packaged `dist/presentation.js`. See the repository's [integration guide](https://github.com/jayanez/spec-torque/blob/develop/docs/integrations.md#claude-code) and [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) for the exact observed validation and remaining client qualification.
