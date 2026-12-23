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

Or in one step inside a session: `/plugin install spectorque --marketplace jayanez/spec-torque`. Then run `/spectorque [feature | folder | --changed [base]]` in a project. The pane runs `node` from `PATH`, which must be Node 22.20+. In the Claude Desktop Code tab, send the first message of a new session before typing `/spectorque`. With a project-scoped install and a session in worktree mode, Desktop does not suggest `/spectorque` until the worktree exists; type it in full and send it.

For an offline install, load a release archive for one session with `claude --plugin-dir /absolute/path/to/spectorque-claude-<version>.zip`.

## What this plugin runs, sends and stores

**Runs.** Everything runs locally with `node` from your `PATH`. The MCP server runs `node ${CLAUDE_PLUGIN_ROOT}/dist/mcp.js` over standard input and output; all of its tools are declared read-only and the shipped file contains no network code. The pane (`hooks/register.js`) runs `node --version` and short-lived `node dist/cli.js` commands to analyze, read a source line, prepare a proposal and apply an edit. Only when you press Open common workbench does it start `node dist/cli.js serve`, bound to 127.0.0.1 on a random port, and copy its address to your clipboard. The server checks the Host header, the Origin header and a session token, which keeps other websites out but not other programs running as your user. It stops when you press Close common workbench, close the pane or end the session. The engine reads the documents of the current git work tree (or the folder, outside git), and runs `git` locally, without a shell, to list and compare them with local history; git never fetches. It reads your language from Claude Code's `language` setting and the `LC_ALL`, `LC_MESSAGES`, `LANG` and `SPECTORQUE_LANGUAGE` variables.

**Sends.** The plugin makes network requests only when you ask. A public GitHub import sends unauthenticated requests to api.github.com and uses none of your GitHub credentials. Optional rewriting with a model sends the selected line, up to 12,000 characters of the same document around it, an instruction prompt, the language and the model name to Ollama at 127.0.0.1:11434 on your machine, or to api.openai.com with an API key you type for that session, held in memory only. What the MCP tools return and what the skills read become part of your Claude conversation, so Claude Code processes them with its model as it does any tool output. The plugin has no telemetry or analytics, makes no automatic model calls, and does not change Claude Code's permission settings.

**Stores.** Files are written only on an explicit action. An approved edit rewrites the specification file, creating a lock file and a temporary file beside it that are removed when the edit completes. Approved drafts create new files and their folders, and undo restores earlier content. Confirming a practice creates the `.spectorque/` folder in the work tree if it is missing and writes `.spectorque/confirmations.json` there through a temporary `confirmations.<uuid>.tmp` file in the same folder, renamed into place or removed afterwards; the file holds the confirmer's name, the quoted evidence, timestamps and document hashes; it can be committed. Exports and reports are saved through your browser's downloads. The pane remembers your chosen scope per work tree in Claude Code's mod store, and the workbench keeps its panel layout in the browser's local storage. No API key is ever stored.

Connecting Azure Boards, Jira Cloud or GitHub Projects is available only in the standalone workbench (`npx -y spectorque@latest serve --root .`), not in the one this plugin opens.

**Español:** La conexión con Azure Boards, Jira Cloud o GitHub Projects solo está disponible en el Workbench independiente (`npx -y spectorque@latest serve --root .`), no en el que abre este plugin.

## What it does

The pane shows heuristic evidence and requires reviewed differences before writing. Findings can be filtered by practice, severity or file next to **Previous**/**Next**, and the replacement field is multiline with the full current line shown above it. No model is called by the pane. The MCP tools never write files. The pane shows the engine's text in Spanish when Claude Code's `language` setting is Spanish (`"spanish"`), or, with no setting, when `LC_ALL`, `LC_MESSAGES` or `LANG` is; `SPECTORQUE_LANGUAGE=es` or `en` overrides both. Assessments and MCP results stay English. From a checkout, run `npm run package:integrations` before `claude plugin test integrations/claude`: the pane imports the packaged `dist/presentation.js`. See the repository's [integration guide](https://github.com/jayanez/spec-torque/blob/develop/docs/integrations.md#claude-code) and [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) for the exact observed validation and remaining client qualification.
