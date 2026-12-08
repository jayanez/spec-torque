# Calificación en Windows (#34)

Versión canónica en inglés: [Windows qualification](windows-qualification.md).

Esta página explica cómo se califica SpecTorque en Windows x64 y Windows 11 ARM64 para los hosts empaquetados, qué se automatiza en GitHub Actions, qué solo puede observar el propietario en una máquina real y qué combinaciones nadie puede observar todavía. No añade ningún resultado por sí misma: los resultados se agregan a [qualification](qualification.md) y [compatibility](compatibility.md) a partir de ejecuciones reales.

**Dos clases de evidencia, nunca mezcladas.** `ci-hosted` es un paquete instalado y manejado por su cliente real en un runner alojado de GitHub (`windows-latest`, `windows-11-arm`). `installed-desktop` es una aplicación Desktop instalada observada por su propietario. Una ejecución alojada no dice nada de un Desktop, de una cuenta con sesión iniciada ni de un turno de modelo, y el registro del propietario nunca cuenta para una fila alojada. Las herramientas se niegan a mezclarlas.

## El registro de evidencia

Cada job de Windows convierte la evidencia propia del script del cliente en un registro uniforme (`scripts/qualification-evidence.mjs`), en JSON y Markdown. El Markdown va al resumen del job y ambos archivos al artefacto subido (`.spec-torque/evidence/<host>-<variante>.json|md`).

| Campo | Significado |
|---|---|
| `evidenceClass` | Siempre `ci-hosted` en un job. |
| `os` | Versión de Windows (`os.release`, `os.version`), arquitectura, etiqueta e imagen del runner, y `emulated` cuando Node.js no es de la arquitectura del runner. |
| `client` | Nombre y versión del cliente según informa el propio cliente. |
| `package` | SHA-256 del artefacto instalado (ZIP, VSIX o el runtime compilado). Si el script del cliente y el archivo instalado no coinciden en el digest, el registro se detiene. |
| `trust`, `profile` | Modo de confianza ejercitado (`trusted`, `untrusted-and-trusted`, `restricted`, `not-exercised`) y perfil (`isolated`). |
| `fixtures` | Los fixtures exactos, cada uno con un SHA-256 sobre sus rutas ordenadas y los hashes de sus archivos. |
| `cases` | Cada caso `passed`, `skipped` o `failed`; los omitidos y fallidos llevan su motivo. |
| `scenarios` | Los trece escenarios de abajo, cada uno `passed`, `failed`, `not-covered` o `not-applicable`, con su motivo. Un escenario es `passed` solo si el script lo afirma **y** su resultado global es passed. |
| `result`, `modelPrompts`, `network` | Resultado global, turnos de modelo observados y límite de red con las peticiones vistas. |

Un job cuyo script de cliente no dejó archivo de evidencia escribe igualmente un registro, con resultado `failed` y el motivo. Nunca se descarta un registro para ocultar un fallo.

## Qué afirma cada calificador

`✓` significa que el script lo afirma; la nota indica dónde termina la ruta. Los huecos no se ocultan: aparecen como `not-covered` en el registro.

| Escenario | Claude Code | OpenCode | Pi | Codex CLI app-server | Codex CLI install | VS Code | VS Code restringido |
|---|---|---|---|---|---|---|---|
| `install` | ✓ marketplace y ZIP | ✓ | ✓ | solo configuración de proyecto | ✓ marketplace local | ✓ VSIX | ✓ |
| `scopes` (EN/ES) | ✓ | ✓ | ✓ | ✓ árbol completo | en app-server | ✓ solo EN en el extension host | n/a |
| `evidence` | ✓ | ✓ | ✓ | ✓ | en app-server | ✓ | n/a |
| `rejection` | ✓ | ✓ | ✓ | ✓ | en app-server | ✓ | n/a |
| `guarded-approval` | ✓ | ✓ | ✓ | ✓ | en app-server | ✓ | n/a |
| `stale-source` | ✓ | ✓ | ✓ | ✓ (añadido para #34) | en app-server | ✓ (añadido para #34) | n/a |
| `same-scope-refresh` | ✓ | ✓ | ✓ | ✓ | en app-server | hueco | n/a |
| `exports` (JSON/ZIP) | ✓ | ✓ | ✓ | ✓ (añadido para #34) | en app-server | ✓ ZIP añadido para #34 | n/a |
| `uninstall` | ✓ | ✓ | ✓ | en el job de instalación | ✓ | ✓ (añadido para #34) | n/a |
| `restart` | ✓ | ✓ | ✓ | en el job de instalación | ✓ | hueco | n/a |
| `workspace-isolation` | ✓ | ✓ | ✓ | en el job de instalación | ✓ | hueco | n/a |
| `lifecycle-cleanup` | ✓ | ✓ | hueco | hueco | ✓ caché y procesos, no puertos | ✓ | n/a |
| `trust-denial` | hueco (confianza preaceptada) | n/a | ✓ | hueco | hueco | en restringido | ✓ |

`scripts/qualification-data.mjs` contiene la misma tabla como datos, con una nota por celda; `tests/qualification-evidence.test.ts` exige una entrada y un motivo para cada una.

## Workflows y disparadores

| Workflow | Jobs | Se ejecuta en |
|---|---|---|
| `qualify-claude.yml` | Claude Code 2.1.311, `win32-x64`, `win32-arm64` | existente; ahora también registra la evidencia |
| `qualify-opencode.yml` | OpenCode 2.1.4, `windows-x64`, `windows-arm64`, `windows-x64-baseline` | existente; ahora también registra la evidencia |
| `qualify-pi.yml` | Pi 1.5.2 en `windows-latest` y ahora en `windows-11-arm` | existente más la rama arm64 |
| `qualify-windows.yml` | `codex-cli` (Codex CLI 0.170.0: recorrido por app-server e instalación por marketplace local) y `vscode` (VS Code 1.149.0 archive: ejecución con confianza y `--restricted`) en `windows-latest` y `windows-11-arm` | nuevo |

Todos arrancan con `workflow_dispatch` y en pull requests que tocan sus propios archivos, los scripts de empaquetado, los fixtures, `src/**`, `skills/**` y los manifiestos. Nada se ejecuta por calendario ni en cada push.

**Coste.** Estos jobs usan runners de Windows, entre ellos `windows-11-arm`. En un repositorio público como este, los runners estándar alojados por GitHub son gratuitos e ilimitados ([GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). En un fork privado o una organización con repositorio privado, los mismos jobs consumen minutos incluidos y luego se facturan, y los runners de Windows cuestan más que los de Linux. Cada job tiene un límite de tiempo (20 a 40 minutos). Por eso un cambio en el script de un cliente también vuelve a ejecutar las ramas de macOS y Linux del workflow existente de ese cliente.

Documentación de las rutas: [plugins de Codex](https://learn.chatgpt.com/docs/plugins) (describe el navegador `/plugins`; los comandos `codex plugin marketplace add`, `plugin add` y `plugin remove` del job de instalación se documentan en la [guía del paquete de Codex](../integrations/codex/README.md) y en `codex plugin --help` de 0.170.0, y las llamadas al app-server siguen el script existente `qualify:codex`), la [guía de plugins de Claude Code](https://code.claude.com/docs/en/plugins), la [documentación de plugins de OpenCode](https://opencode.ai/docs/plugins/), Pi con sus propios comandos `pi install` y `pi remove` como los usa el calificador existente, y [`@vscode/test-electron`](https://code.visualstudio.com/api/working-with-extensions/testing-extension) con [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust).

## Matriz de filas

Se genera desde `scripts/qualification-data.mjs` (`node scripts/qualification-evidence.mjs matrix`, en inglés). Las filas no soportadas e inaccesibles se listan a propósito: una fila ausente se leería como no probada y no como imposible.

| Fila | Estado | Por qué |
|---|---|---|
| `claude-code-win32-x64`, `claude-code-win32-arm64` | Automatizada en CI (`qualify-claude.yml`) | Paquete nativo de Claude Code 2.1.311 en un pseudoterminal. |
| `opencode-win32-x64`, `opencode-win32-arm64`, `opencode-win32-x64-baseline` | Automatizada en CI (`qualify-opencode.yml`) | TUI de OpenCode 2.1.4 en un pseudoterminal. |
| `pi-win32-x64`, `pi-win32-arm64` | Automatizada en CI (`qualify-pi.yml`) | CLI, RPC y pseudoterminal de Pi 1.5.2. |
| `codex-cli-win32-x64`, `codex-cli-win32-arm64` | Automatizada en CI (`qualify-windows.yml`, job `codex-cli`) | App-server de Codex CLI por stdio más el workbench común en Chromium. |
| `codex-cli-install-win32-x64`, `codex-cli-install-win32-arm64` | Automatizada en CI (`qualify-windows.yml`, job `codex-cli`) | Instalación por marketplace local del ZIP de Codex, vinculación y retirada. |
| `vscode-win32-x64`, `vscode-win32-arm64` | Automatizada en CI (`qualify-windows.yml`, job `vscode`) | VSIX instalado en un extension host aislado. |
| `vscode-restricted-win32-x64`, `vscode-restricted-win32-arm64` | Automatizada en CI (`qualify-windows.yml`, job `vscode`) | VSIX con Workspace Trust conservado. |
| `opencode-win32-arm64-baseline` | No soportada | OpenCode no publica una compilación windows-arm64-baseline (`@opencode/cli-windows-arm64-baseline@2.1.4` devuelve E404). La variante baseline existe solo para evitar AVX2 en x64. |
| `codex-desktop-win32-x64`, `codex-desktop-win32-arm64` | A cargo del propietario (Desktop instalado) | Un Codex Desktop instalado necesita una sesión interactiva con cuenta y un turno de modelo por apertura nativa; no hay descarga sin interfaz fijada y los runners no tienen esas credenciales. |
| `claude-desktop-win32-x64`, `claude-desktop-win32-arm64` | A cargo del propietario (Desktop instalado) | La pestaña Code de Claude Desktop necesita una sesión interactiva con cuenta, y Desktop envía al modelo el primer prompt de la sesión. El runner no puede manejar Desktop. |
| `cursor-win32-x64`, `cursor-win32-arm64` | Inaccesible | Cursor queda fuera del alcance comprometido de cuatro hosts y no publica una compilación sin interfaz fijada y sin autenticación; su extension host es un fork de VS Code que las filas de VS Code no establecen. |
| `vscode-installer-win32-x64`, `vscode-installer-win32-arm64` | Inaccesible | CI usa el ZIP estable de VS Code; los instaladores por usuario y de sistema no se ejercitan en un runner alojado. |

Límites conocidos que no son filas: la regla del firewall de Windows usada con Claude Code y OpenCode bloquea el ejecutable del cliente, no los procesos Node.js que este lanza; los jobs de Codex y VS Code observan la salida de red con una trampa de proveedor de modelo en loopback y no la imponen en el sistema operativo; los clientes de terminal se ejecutan en un pseudoterminal, no en un Windows Terminal manejado por una persona; no se hace ninguna comprobación con lector de pantalla u otra tecnología de asistencia; el registro indica `emulated` cuando Node.js no coincide con la arquitectura del runner pero no lo rechaza; la lista de fixtures de un registro la pasa el workflow, no se lee de lo que copió el script; y la cadena de hashes del registro del propietario detecta una línea editada, borrada o reordenada, no la eliminación de las últimas líneas, así que hay que revisar las líneas añadidas en el pull request.

## Filas a cargo del propietario

Un runner alojado no puede manejar un Codex Desktop instalado ni la pestaña Code de Claude Desktop. El propietario ejecuta una lista de comprobación generada en una máquina Windows real de la arquitectura correcta y pega de vuelta las observaciones.

```sh
node scripts/qualification-owner.mjs list
node scripts/qualification-owner.mjs checklist --row codex-desktop-win32-x64        # pasos, hechos de PowerShell, una pregunta por escenario
node scripts/qualification-owner.mjs checklist --row codex-desktop-win32-x64 --template > evidence.json
node scripts/qualification-owner.mjs file evidence.json --dry-run                   # solo valida
node scripts/qualification-owner.mjs file evidence.json                             # agrega a qualification/installed-desktop.jsonl
node scripts/qualification-owner.mjs verify
```

El script rechaza evidencia `ci-hosted`, procedencia de CI (run, runner, workflow), una fila que no sea de propietario, otra arquitectura, cualquier escenario sin decidir, un escenario omitido o fallido sin motivo y cualquier cosa que parezca una credencial. El registro es de solo anexado: cada línea lleva el digest de la anterior y el suyo, de modo que una línea editada se detecta. No publica nada; el propietario confirma (commit) la línea añadida.

## Resultados

Los resultados alojados se registran solo a partir de ejecuciones reales. Cuando se escribió esta página no existía ninguna ejecución en Windows de los jobs nuevos; los primeros resultados se agregan a [qualification](qualification.md) y [compatibility](compatibility.md) con los enlaces a las ejecuciones. Los issues sucesores acotados de las filas que sigan sin calificar se redactan a partir de la matriz, uno por cliente que aún necesite una ejecución instalada en Windows.
