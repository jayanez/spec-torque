# SpecTorque for OpenCode

![SpecTorque icon](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png)

Review local software specifications in OpenCode. The `/spectorque` TUI shows findings with file and line evidence; inspect a proposed refinement before choosing whether to apply it. Analysis runs locally and requires no model turn.

**Español:** Revisa especificaciones de software locales en OpenCode. El panel TUI `/spectorque` muestra hallazgos con archivo y línea; consulta la mejora propuesta antes de decidir si la aplicas. El análisis se ejecuta en local y no necesita un turno de modelo.

![SpecTorque panel in OpenCode's terminal UI, showing the summary and findings in the 0.3.0 capture](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/panels/opencode.png)

## Install

SpecTorque is a terminal-only plugin. Add it to `plugins` in the CLI settings,
`~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`), and
restart OpenCode:

```json
{"plugins":["opencode-spectorque@<version>"]}
```

For an offline install, extract the OpenCode release ZIP and add its absolute
directory to the same `plugins` list. Remove the entry and restart the
terminal to uninstall the adapter.

## Use

Run `/spectorque` in an existing session to analyze its local workspace.
The home screen displays the summary in a dialog. With the panel focused,
press **s** to select a feature, **e** to inspect its source evidence, **r** to
review a proposed line change, **w** to get the common workbench URL, or **q**
to close the panel. `/spectorque-review` also opens the review flow. The
workbench binds to local loopback and opens on the panel's feature, or on every
changed feature together for **Changed on this branch**; a folder scope opens the
whole work tree. Reconnect and rerun `/spectorque`
if the session becomes unavailable.

The panel shows the engine's text in Spanish when `LC_ALL`, `LC_MESSAGES` or
`LANG` names Spanish (OpenCode gives plugins no locale of its own);
`SPECTORQUE_LANGUAGE=es` or `en` overrides them.

The package contains the TUI entry, shared runtime and web assets. The TUI
works with the local filesystem of the terminal client and requires no model
turn. Installation tests and platform limits are recorded in the repository's
[compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md).
