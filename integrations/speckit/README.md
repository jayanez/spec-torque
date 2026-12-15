# SpecTorque for Spec Kit

Local preview for Spec Kit 1.2+ and the matching planning build of SpecTorque on PATH.
Run `npm run package:speckit` at the repository root, or download
`spectorque-speckit-<version>.zip` from the GitHub release and check it against
`SHA256SUMS`. Inspect the archive before using it. The review command needs no roadmap extension.
The ZIP contains instructions only. It never bundles the user's project.

## Local installation

Extract the ZIP to an empty directory outside the project. From an initialized
Spec Kit project, run `specify extension add --dev /absolute/path/to/extracted-directory`.
Use `specify extension remove spectorque` to uninstall it.

Status: a manual developer check, not a qualification. With Spec Kit 1.2.0,
add, forced reinstall and remove worked on one machine; no recorded run is
published, and [compatibility](../../docs/compatibility.md) lists no Spec Kit
row. Catalog publication and review through a live coding agent are pending.

## Instalación local

Extrae el ZIP en un directorio vacío fuera del proyecto. Desde el proyecto de
Spec Kit ejecuta `specify extension add --dev /ruta/absoluta/al/directorio`.
La revisión requiere el ejecutable de SpecTorque 0.5 en PATH. Para desinstalar,
ejecuta `specify extension remove spectorque`.

Estado: una comprobación manual de desarrollo, no una cualificación. Con Spec Kit
1.2.0, añadir, reinstalar a la fuerza y eliminar funcionó en una máquina; no hay
ejecución registrada publicada y la [compatibilidad](../../docs/compatibility.md)
no incluye una fila de Spec Kit. Quedan pendientes la publicación en el catálogo
y la revisión con un agente real.
