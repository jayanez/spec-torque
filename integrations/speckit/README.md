# SpecTorque for Spec Kit

Local preview for Spec Kit 1.2+ and SpecTorque 0.5 or later on PATH.
Run `npm run package:speckit` at the repository root, or download
`spectorque-speckit-<version>.zip` from the GitHub release and check it against
`SHA256SUMS`. Inspect the archive before using it. The review command needs no roadmap extension.
The ZIP contains instructions only. It never bundles the user's project.

## Local installation

Extract the ZIP to an empty directory outside the project. From an initialized
Spec Kit project, run `specify extension add --dev /absolute/path/to/extracted-directory`.
Use `specify extension remove spectorque` to uninstall it.

Status: with Spec Kit 1.2.0 on macOS arm64, the 0.5.0 candidate ZIP was added,
used for a read-only review by Codex CLI and Claude Code in English and Spanish,
and removed; see the Spec Kit package row in [compatibility](../../docs/compatibility.md).
Other agents and operating systems are not qualified. Catalog publication is pending.

## Instalación local

Extrae el ZIP en un directorio vacío fuera del proyecto. Desde el proyecto de
Spec Kit ejecuta `specify extension add --dev /ruta/absoluta/al/directorio`.
La revisión requiere el ejecutable de SpecTorque 0.5 en PATH. Para desinstalar,
ejecuta `specify extension remove spectorque`.

Estado: con Spec Kit 1.2.0 en macOS arm64, el ZIP candidato de la 0.5.0 se añadió,
Codex CLI y Claude Code lo usaron para una revisión de solo lectura en inglés y
español, y se eliminó; consulta la fila del paquete de Spec Kit en la
[compatibilidad](../../docs/compatibility.md). Otros agentes y sistemas operativos
no están cualificados. Queda pendiente la publicación en el catálogo.
