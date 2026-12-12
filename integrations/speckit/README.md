# SpecTorque for Spec Kit

Local preview for Spec Kit 1.2+ and the matching planning build of SpecTorque on PATH.
Run `npm run package:speckit` at the repository root. Inspect the archive under
`artifacts/` before using it. The review command needs no roadmap extension.
The ZIP contains instructions only. It never bundles the user's project.

## Local installation

Extract the ZIP to an empty directory outside the project. From an initialized
Spec Kit project, run `specify extension add --dev /absolute/path/to/extracted-directory`.
Use `specify extension remove spectorque` to uninstall it. Spec Kit 1.2.0 was
tested locally with add, forced reinstall and remove. Catalog publication and
review through a live coding agent are pending.

## Instalación local

Extrae el ZIP en un directorio vacío fuera del proyecto. Desde el proyecto de
Spec Kit ejecuta `specify extension add --dev /ruta/absoluta/al/directorio`.
La revisión requiere el ejecutable de SpecTorque 0.5 en PATH. Para desinstalar,
ejecuta `specify extension remove spectorque`.
