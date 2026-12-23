# SpecTorque for VS Code

Find where your coding agent would have to guess. SpecTorque scores specifications, plans and tasks against 40 EPIC practices, cites the exact source line for every finding and applies a refinement only after you review the difference. Its **Status and planning** section reports status, roadmap and change impact, each with the line that supports it.

**Español:** Detecta dónde tendría que adivinar tu agente de programación. SpecTorque revisa especificaciones, planes y tareas, cita la línea de cada hallazgo y solo aplica una mejora después de que revises la diferencia. Su sección de estado y planificación informa del estado, la hoja de ruta y el impacto de los cambios.

Connecting Azure Boards, Jira Cloud or GitHub Projects is available only in the standalone workbench (`npx -y spectorque@latest serve --root .`), not in the one this extension opens.

**Español:** La conexión con Azure Boards, Jira Cloud o GitHub Projects solo está disponible en el Workbench independiente (`npx -y spectorque@latest serve --root .`), no en el que abre esta extensión.

![SpecTorque workbench in a VS Code editor tab, from the 0.5.0 capture](https://raw.githubusercontent.com/jayanez/spec-torque/d4625781358884abd5a3433f79950cfb0236136d/docs/assets/panels/vscode.png)

## Use

Open a trusted project and run **SpecTorque: Open Specification Workbench** from the command palette. Choose **All documents**, **Changed on this branch** or a feature. **Changed on this branch, against another base…** asks for the base branch or revision to compare with, as `--changed <base>` does in the other hosts. The extension starts a loopback server with the bundled shared engine and displays the common workbench in an editor tab. No model or credentials are needed for analysis, and nothing leaves your machine. When VS Code's display language is Spanish, the scope picker and the workbench open in Spanish; the workbench's language toggle still switches it.

Requires a trusted workspace (the workbench can apply explicitly reviewed edits) and VS Code 1.100 or later. Cursor, Windsurf and VSCodium can install the same extension from Open VSX (`jayanez.spectorque`) or from the VSIX attached to each GitHub release; they are not yet qualified.

See the [repository](https://github.com/jayanez/spec-torque) for documentation, the [privacy notes](https://github.com/jayanez/spec-torque/blob/develop/docs/privacy.md) and the tested [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md).
