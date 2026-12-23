# SpecTorque for OpenCode

![SpecTorque icon](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png)

Review local software specifications in OpenCode. The `/spectorque` TUI shows findings with file and line evidence; inspect a proposed refinement before choosing whether to apply it. Analysis runs locally and requires no model turn. The local workbench it starts (**w**) adds status, roadmap and impact reports.

**Español:** Revisa especificaciones de software locales en OpenCode. El panel TUI `/spectorque` muestra hallazgos con archivo y línea; consulta la mejora propuesta antes de decidir si la aplicas. El análisis se ejecuta en local y no necesita un turno de modelo. El banco de trabajo local que inicia el panel (**w**) añade informes de estado, hoja de ruta e impacto.

Connecting Azure Boards, Jira Cloud or GitHub Projects is available only in the standalone workbench (`npx -y spectorque@latest serve --root .`), not in the one this plugin opens.

**Español:** La conexión con Azure Boards, Jira Cloud o GitHub Projects solo está disponible en el Workbench independiente (`npx -y spectorque@latest serve --root .`), no en el que abre este plugin.

![SpecTorque panel in OpenCode's terminal UI, showing the summary and findings, captured from the 0.5.0 package in OpenCode 2.1.4](https://raw.githubusercontent.com/jayanez/spec-torque/b4d86e053687a617e3dbcbae2f89eb7002e38f17/docs/assets/panels/opencode.png)

## Install

SpecTorque is a terminal-only plugin. Add it to `plugins` in the CLI settings,
`~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`), and
restart OpenCode:

```json
{"plugins":["opencode-spectorque@<version>"]}
```

The registry route has not been exercised. For an install that has been, extract
the OpenCode release ZIP and add its absolute directory to the same `plugins`
list. Remove the entry and restart the terminal to uninstall the adapter.

## Review workflow

1. Run `/spectorque` in an existing OpenCode session. SpecTorque reads the session's local workspace and shows scores and findings. No model turn is used.
2. With more than one feature, press **s** to choose a scope. To start on one, run `/spectorque <feature | folder | --changed>` or `/spectorque-scope`.
3. Press **e** to see a finding's exact source line and its evidence.
4. Press **r** to propose wording for that line. SpecTorque shows the line before and after; the file changes only when you apply it, and it rejects a proposal if the source changed meanwhile.
5. Press **w** to start the local workbench for the same scope and show its address, **o** to open it in your browser, or **q** to close the panel.

## Tested versions

**OpenCode 2.x only, not V1.** OpenCode 2.1.4 is the only version exercised, in the terminal UI with a local, existing session, with the 0.3.2 package as an extracted ZIP added to `plugins` by path. Other 2.x releases and surfaces are not qualified.

**Español:** solo OpenCode 2.x, no V1; la versión probada es la 2.1.4, en el terminal con una sesión local.

The [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) records versions, dates and limits; a listing or an npm install is not a qualification.

## Use

The home screen displays the summary in a dialog. `/spectorque-review` also opens
the review flow. The workbench binds to local loopback and opens on the panel's
feature, or on every changed feature together for **Changed on this branch**; a
folder scope opens the whole work tree. Reconnect and rerun `/spectorque` if the
session becomes unavailable.

The panel shows the engine's text in Spanish when `LC_ALL`, `LC_MESSAGES` or
`LANG` names Spanish (OpenCode gives plugins no locale of its own);
`SPECTORQUE_LANGUAGE=es` or `en` overrides them.

The package contains the TUI entry, shared runtime and web assets. The TUI
works with the local filesystem of the terminal client and requires no model
turn.
