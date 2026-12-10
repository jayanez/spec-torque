# Matriz de editores y hosts

Seguimiento: [#5](https://github.com/jayanez/spec-torque/issues/5), [plan de olas #154](https://github.com/jayanez/spec-torque/issues/154). Documento canónico en inglés: [editor-matrix.md](editor-matrix.md). Las rutas se contrastaron con la documentación vigente de cada host el **2026-12-08**; las versiones citadas son las que fijan las filas automatizadas.

Decisión del propietario (#154, 2026-11-30): #5 se cierra en la decisión de la versión estable con la evidencia ya obtenida en VS Code instalado ([#10](https://github.com/jayanez/spec-torque/pull/10)) y sus límites. Esta página registra qué está automatizado, qué sigue siendo manual y qué incidencias estrechas heredan el resto. La extensión y el workbench no dependen de ningún asistente; nada de lo que sigue necesita modelo, cuenta ni telemetría, salvo las comprobaciones de traspaso autenticado, marcadas aparte.

## Clases de evidencia

Las filas mantienen estas clases separadas; una nunca sustituye a otra.

| Clase | Significado | Dónde se registra |
|---|---|---|
| Alojada en CI | Un cliente fijado, manejado por un workflow en un runner de GitHub, con un perfil desechable. Sin interfaz humana ni inicio de sesión. | Enlaces a ejecuciones y [compatibilidad](compatibility.md) |
| Terminal / app-server | Un cliente real manejado por su terminal o su protocolo app-server, en un equipo de desarrollo o en un runner. | [host-common-qualification](host-common-qualification.md), [qualification](qualification.md) |
| Navegador | El workbench común en navegadores de Playwright. | [common-workbench-qualification](common-workbench-qualification.md) |
| Editor instalado | Una persona usa un editor de escritorio instalado con su asistente. | Listas manuales de abajo, registradas con `scripts/editor-evidence.mjs` |

## Matriz

Las filas «existentes» ya las cubría un workflow: aquí se enlazan, no se duplican. Los trabajos de Windows corresponden a [#34](https://github.com/jayanez/spec-torque/issues/34).

| Fila | Ruta documentada | Automatización (Linux y macOS) | Manual | Clase | Límites |
|---|---|---|---|---|---|
| VS Code (estándar) | VSIX instalado en un extension host aislado con `@vscode/test-electron` | [qualify-vscode](../.github/workflows/qualify-vscode.yml): VS Code 1.149.0 en linux-x64 (xvfb), darwin-arm64 y darwin-x64; positivo EN, positivo ES (paquete de idioma español, `--locale es`) y Restricted Mode. Ejecución: [48125552031](https://github.com/jayanez/spec-torque/actions/runs/48125552031) (commit `1a971d9`: linux-x64 y darwin-x64 pasaron; el trabajo darwin-arm64 no había empezado cuando se sustituyó la ejecución, y pasó en local) | Instalación desde el Marketplace en un perfil normal; lector de pantalla | Alojada en CI; la evidencia de editor instalado es la de #10 | Sin Windows (#34); Chromium embebido manejado por el puerto de depuración, no por una persona; sin asistente instalado |
| Codex CLI e IDE | `codex mcp add` (`config.toml` de usuario) o `.codex/config.toml` de un proyecto de confianza; skills en `.agents/skills` | [qualify-mcp-routes](../.github/workflows/qualify-mcp-routes.yml): la ruta `codex mcp add` y `npm run qualify:codex` (el app-server conecta, tres skills, siete herramientas, rechazo y aplicación en el workbench, cero peticiones de inferencia). Ejecución: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: los cuatro trabajos linux-x64 pasaron; los de macOS no habían empezado cuando se sustituyó la ejecución, y pasaron en local) | Extensión de Codex en VS Code instalado con cuenta iniciada: coexistencia y un traspaso controlado (lista `codex-ide`) | Terminal / app-server en CI; el IDE es editor instalado | `codex mcp list` informa de la configuración, no de la conexión; la conexión es la ejecución del app-server. La interacción autenticada no está automatizada |
| Claude Code | Plugin: `claude plugin install`. Solo MCP: `claude mcp add` (ámbito local o `.mcp.json` de proyecto) | Existente [qualify-claude](../.github/workflows/qualify-claude.yml) (plugin, 6 variantes, terminal real). Nuevo: ruta MCP; el ámbito local conecta y el de proyecto espera aprobación. Ejecución: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: los cuatro trabajos linux-x64 pasaron; los de macOS no habían empezado cuando se sustituyó la ejecución, y pasaron en local) | Extensión de Claude Code en VS Code: `/mcp` muestra Connected; un traspaso | Terminal alojada en CI | `claude mcp list` comprueba el estado sin turno de modelo; la extensión necesita cuenta de Anthropic |
| OpenCode | Plugin en `cli.json`. Solo MCP: `opencode mcp add` escribe `opencode.json` | Existente [qualify-opencode](../.github/workflows/qualify-opencode.yml) (12 variantes). Nuevo: ruta MCP conectada. Ejecución: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: los cuatro trabajos linux-x64 pasaron; los de macOS no habían empezado cuando se sustituyó la ejecución, y pasaron en local) | Extensión de OpenCode en VS Code y `opencode` en el terminal integrado | Terminal alojada en CI | La página del IDE documenta V1; el cliente instalado es 2.1.4 |
| Pi | `pi install npm:pi-spectorque`, skills en `.agents/skills`; Pi no incluye MCP | Existente [qualify-pi](../.github/workflows/qualify-pi.yml) (ubuntu, macOS, Windows) | Sesión real de Pi en el terminal integrado de VS Code | Terminal alojada en CI | Pi no documenta ruta MCP; los adaptadores MCP son paquetes de terceros y no están cualificados |
| Gemini CLI | `gemini mcp add --scope user` y `gemini mcp list`; skills en `.agents/skills` o `.gemini/skills` | Nuevo: [qualify-mcp-routes](../.github/workflows/qualify-mcp-routes.yml) con Gemini CLI 0.72.1 desde el tarball empaquetado: una carpeta sin confianza lista el servidor como Disabled, con confianza como Connected, tres skills listadas y el alta en ámbito de proyecto rechazada sin confianza. Sin turno de modelo ni credenciales. Ejecución: [48125551788](https://github.com/jayanez/spec-torque/actions/runs/48125551788) (commit `1a971d9`: los cuatro trabajos linux-x64 pasaron; los de macOS no habían empezado cuando se sustituyó la ejecución, y pasaron en local) | Una sesión interactiva (inicio de sesión o clave de API) y un traspaso | Terminal alojada en CI | Véase la nota sobre Antigravity. No se ejercitan llamadas a herramientas a través de Gemini; las siete herramientas se leen por stdio con el mismo comando |
| GitHub Copilot en VS Code | `.vscode/mcp.json` o el `.mcp.json` nativo; skills en `.github/skills` | Ninguna | Lista `copilot` | Editor instalado | Requiere licencia de Copilot; no se automatiza sin credenciales |
| Cursor | `.cursor/mcp.json`; skills en `.agents/skills` o `.cursor/skills`; VSIX | Ninguna | Lista `cursor` | Editor instalado | La documentación de Cursor se sirve ahora desde `docs.grok.com` y describe una Agents Window y una Terminal UI junto al editor clásico; anota qué superficie se usó |

### Gemini CLI y Antigravity

Google anunció el 2026-05-19 que Gemini CLI pasa a Antigravity CLI. El acceso de consumo (Google AI Pro, Ultra y Code Assist gratuito) terminó el 2026-06-18; Gemini CLI sigue disponible con claves de API de pago de Gemini y de Gemini Enterprise Agent Platform, y el paquete npm `@google/gemini-cli` sigue publicándose (0.72.1 es `latest` el 2026-12-08) ([anuncio](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)). La fila cualifica por tanto el Gemini CLI que existe como ese paquete npm. Antigravity CLI es otro producto con su propio modelo de plugins: no está en la matriz y tiene un [borrador de incidencia sucesora](#incidencias-sucesoras).

## Rutas, ámbitos y confianza, por host

Cada entrada nombra la página de documentación y la fecha en que se leyó (2026-12-08). La automatización usa exactamente estos comandos.

### VS Code (estándar)

- Pruebas: [`@vscode/test-electron`](https://code.visualstudio.com/api/working-with-extensions/continuous-integration) con `xvfb-run -a` en Linux, como muestra la documentación para GitHub Actions. El arnés instala el VSIX con la CLI del propio editor en un `--extensions-dir` nuevo, usa un `--user-data-dir` nuevo, desactiva telemetría y actualizaciones y nunca toca un perfil de usuario.
- Confianza: la ejecución en Restricted Mode lanza directamente el punto de entrada de pruebas de extensión, porque test-electron 3.1.0 siempre pasa `--disable-workspace-trust` ([Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust)).
- Español: `--locale es` por sí solo deja `vscode.env.language` en `en`. El editor necesita el paquete de idioma español de Microsoft y solo registra un paquete instalado cuando arranca la interfaz por primera vez, así que el arnés instala el paquete, arranca una vez para registrarlo y después ejecuta el recorrido. La prueba comprueba `vscode.env.language === 'es'`, que el workbench se abre con `?lang=es` y sus controles en español. Los avisos propios de la extensión para indicar una base ("Changed on this branch, against another base…", "Base branch or revision") están hoy en inglés en todos los idiomas; la ejecución en español los usa tal cual y no oculta esa carencia.
- En un runner alojado, Linux necesita `--no-sandbox --disable-gpu --disable-dev-shm-usage` (`SPECTORQUE_VSCODE_ARGS`).

### Codex CLI y la extensión de Codex para IDE

- MCP: `codex mcp add <nombre> -- <comando> [args]` escribe `[mcp_servers.<nombre>]` en `$CODEX_HOME/config.toml` (por defecto `~/.codex/config.toml`); `.codex/config.toml` de un proyecto solo se aplica en proyectos de confianza. La CLI, la aplicación de escritorio de ChatGPT y la extensión del IDE comparten esta configuración; el IDE añade servidores desde el menú de engranaje, **MCP servers**, **Add server** y **Restart extension** ([MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [IDE](https://learn.chatgpt.com/docs/extend/mcp?surface=ide); la antigua dirección `developers.openai.com/codex/mcp` redirige ahí).
- Skills: `.agents/skills` desde el directorio de trabajo hasta la raíz del repositorio, `~/.agents/skills`, `/etc/codex/skills` y las skills de sistema incluidas. `$skill` o `/skills` invocan una ([skills](https://learn.chatgpt.com/docs/build-skills)).
- Confianza: la documentación no describe el aviso de confianza; solo dice que la configuración de proyecto exige un proyecto de confianza. `CODEX_HOME` debe existir antes de ejecutar la CLI, o termina con error.
- Automatizado: `codex mcp add` y `codex mcp list --json` (configuración), y `qualify:codex` por el app-server (skills/list, `mcpServerStatus/list`, llamadas a herramientas).

### Claude Code

- MCP: `claude mcp add [opciones] <nombre> -- <comando> [args...]`; `--scope local` (por defecto, en `~/.claude.json` bajo el proyecto), `project` (`.mcp.json`, pide aprobación en sesiones interactivas) o `user`. `claude mcp list` comprueba cada servidor e imprime `Connected`, `Needs authentication`, `Failed to connect` o `Pending approval` ([MCP](https://code.claude.com/docs/en/mcp)).
- Skills: `~/.claude/skills`, `.claude/skills` (y anidadas), `skills/` de un plugin; `/skills` las lista ([skills](https://code.claude.com/docs/en/skills)). La página no menciona `.agents/skills`.
- VS Code: extensión `anthropic.claude-code`; `/mcp` en el panel de chat añade, quita y reconecta servidores y muestra **Connected**; la extensión no funciona en Restricted Mode; `~/.claude/settings.json` se comparte con la CLI ([VS Code](https://code.claude.com/docs/en/vs-code)).

### OpenCode

- MCP: `opencode mcp add <nombre> [--global] -- <comando...>` escribe el `opencode.json` del proyecto (`mcp.servers.<nombre>`, `type: "local"`, `command` como lista); `opencode mcp list` imprime `✓ <nombre>  connected` ([MCP servers](https://opencode.ai/docs/mcp-servers/)). OpenCode 2.1.4 atiende los comandos `mcp` mediante un servicio en segundo plano en un puerto fijo compartido por todos los perfiles, de modo que un segundo perfil puede conectarse al servicio del primero e informar «No MCP servers configured». El cualificador da a cada home desechable su propio puerto con `opencode service set port`.
- Skills: `.opencode/skills`, `.claude/skills`, `.agents/skills` (proyecto, buscadas hasta la raíz del sistema de archivos) y lo mismo bajo `~/.config/opencode`, `~/.claude`, `~/.agents` ([skills](https://opencode.ai/docs/skills/)).
- IDE: la extensión de OpenCode del marketplace del editor y `opencode` en el terminal integrado ([IDE](https://opencode.ai/docs/ide/), documentado para V1).

### Pi

- Paquetes: `pi install npm:pi-spectorque[@versión]` (personal, `~/.pi/agent/settings.json`) o `--local` (`.pi/settings.json`, se carga solo tras resolver la confianza del proyecto); `pi list`, `pi remove` ([packages](https://docs.pi.dev/latest/packages)).
- Skills: `~/.agents/skills/` y `.agents/skills/` (directorio de trabajo y ancestros); `/skill:nombre` ([skills](https://docs.pi.dev/latest/skills)). Las páginas no mencionan MCP.

### Gemini CLI

- MCP: `gemini mcp add [opciones] <nombre> <comando> [args...]` con `--scope user` (`~/.gemini/settings.json`) o `project` (`.gemini/settings.json`, el valor por defecto); `gemini mcp list` imprime una línea por servidor con su estado ([MCP servers](https://geminicli.com/docs/tools/mcp-server/)). Salida observada con 0.72.1: `✓ spectorque: node …/cli.js mcp (stdio) - Connected` y `○ … - Disabled` en una carpeta sin confianza.
- Confianza: [trusted folders](https://geminicli.com/docs/cli/trusted-folders/): en una carpeta sin confianza no se carga la configuración del proyecto y los servidores MCP no conectan; la variable `GEMINI_CLI_TRUST_WORKSPACE=true` da confianza a una sesión. La página de MCP nombra un comando `gemini trust` que la página de carpetas de confianza no documenta; la automatización usa la variable de entorno. Añadir un servidor en ámbito de proyecto en una carpeta sin confianza se rechaza con un mensaje que nombra esa variable.
- Skills: `~/.gemini/skills` o `~/.agents/skills`; `.gemini/skills` o `.agents/skills` en el espacio de trabajo, y `.agents` prevalece dentro de un mismo nivel; `gemini skills list` ([skills](https://geminicli.com/docs/cli/skills/)).

### GitHub Copilot en VS Code

- MCP: los destinos nativos son `.mcp.json` en la raíz del espacio de trabajo y `~/.copilot/mcp-config.json` (ambos con `mcpServers` de primer nivel); `.vscode/mcp.json` y el `mcp.json` del perfil (`servers`, `"type": "stdio"`) pertenecen al arnés Local, obsoleto y con retirada prevista en febrero de 2027 ([configuración MCP](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)). **MCP: List Servers** y **Show Output** inspeccionan un servidor. La configuración de espacio de trabajo hereda Workspace Trust: en Restricted Mode no arranca; en un espacio de confianza arranca sin otro aviso. **MCP: Reset Trust** restablece las decisiones MCP propias del editor ([gestión de servidores](https://code.visualstudio.com/docs/agents/run/manage-mcp-servers)).
- Skills: proyecto `.github/skills/` y personal `~/.copilot/skills/` para Copilot; el arnés Local también lee `.claude/skills/` y `.agents/skills/`; los arneses de Claude y Codex leen las suyas ([ubicaciones](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference)). Escribe `/` en el chat para invocar una.

### Cursor

- Documentación: `cursor.com/docs` redirige ahora a `docs.grok.com`; las páginas siguientes son esas, leídas el 2026-12-08. La superficie se describe como Agents Window (y una Terminal UI), con el editor clásico aún disponible.
- MCP: `.cursor/mcp.json` (proyecto) y `~/.cursor/mcp.json` (global), `mcpServers` con `command`, `args`, `env`; la tabla de campos da `type: "stdio"` como obligatorio mientras que sus ejemplos lo omiten. Los servidores se ven y se activan en **Customize**; las herramientas MCP piden aprobación por defecto; los registros están en el panel Output, en **MCP Logs** ([MCP](https://docs.grok.com/build/agents-window/mcp)).
- Skills: `.agents/skills/` y `.cursor/skills/` (proyecto), `~/.agents/skills/` y `~/.cursor/skills/` (usuario), más `.claude/skills/` y `.codex/skills/` por compatibilidad; se listan en **Customize**, **Skills** ([skills](https://docs.grok.com/build/agents-window/skills)).
- Extensiones: desde Open VSX mediante el proxy del propio editor ([extensiones](https://docs.grok.com/build/agents-window/help/customization/extensions)); la página no cubre **Install from VSIX**. SpecTorque está en Open VSX desde 0.4.0 ([releases](releases.md)); la lista instala el VSIX de la release para que la compilación probada sea exacta.

## Qué se ejecuta y cómo reproducirlo

```sh
# VS Code, con un editor instalado (el workflow descarga uno fijado con scripts/download-vscode.mjs)
npm run package:vscode
VSCODE_EXECUTABLE=/ruta/a/code npm run test:vscode                  # inglés
VSCODE_EXECUTABLE=/ruta/a/code npm run test:vscode -- --locale es   # español (instala el paquete de idioma)
VSCODE_EXECUTABLE=/ruta/a/code npm run test:vscode -- --restricted
# Hosts de terminal: registra el servidor empaquetado con los comandos del host y lee su listado
npm run build
node scripts/qualify-mcp-routes.mjs <claude|codex|gemini|opencode> /ruta/al/host --cli /ruta/a/dist/cli.js
CODEX_EXECUTABLE=/ruta/a/codex npm run qualify:codex
```

La evidencia queda en las carpetas ignoradas `.spec-torque/vscode-run-<plataforma>-<arquitectura>-<idioma>[-restricted|-codex]` (con un `outcome.json` que indica si la ejecución pasó, también si falló) y `.spec-torque/mcp-route-<host>-<plataforma>-<arquitectura>`. Los workflows suben esas mismas carpetas como artefactos.

Minutos de pago: ambos workflows usan runners estándar de Linux y macOS alojados en GitHub (sin runners grandes ni de Windows, sin secretos). Se ejecutan con `workflow_dispatch` y en pull requests que tocan sus propios archivos, la extensión, `fixtures/`, `src/` o `package*.json`.

## Listas manuales

Ejecútalas en un editor instalado en tu equipo. La base es determinista y no usa modelo; el traspaso necesita un asistente con sesión iniciada y se registra aparte. Usa fixtures desechables y nunca pegues una clave o un token en un registro (el validador rechaza texto con forma de credencial).

### Preparación (todas las filas)

1. Crea un espacio de trabajo con dos funcionalidades e historial git: copia `fixtures/en-draft` (y `fixtures/es-draft` para la ejecución en español), añade `specs/payments/spec.md` con una línea `FR-001` y haz commit.
2. Descarga el VSIX de la release (`spectorque-<versión>.vsix`) y anota `shasum -a 256`. En una instalación desde el Marketplace anota la versión que muestra el editor y deja el resumen en null.
3. Anota la compilación del editor (**About**), el sistema operativo y la arquitectura, y la versión de SpecTorque.
4. Crea el registro: `node scripts/editor-evidence.mjs template cursor > cursor.json` (filas: `cursor`, `copilot`, `codex-ide`). Rellénalo sobre la marcha.

### Comprobaciones base (todas las filas)

| Id | Haz | Observa |
|---|---|---|
| `install` | Instala el VSIX (Extensiones, **Install from VSIX…**, o el marketplace del editor). Recarga. | La extensión aparece habilitada y su versión coincide. |
| `command` | Paleta de comandos: **SpecTorque: Open Specification Workbench**. | El comando existe y se abre sin error. |
| `render` | Ejecútalo en el espacio de trabajo de confianza. | El workbench se dibuja en la pestaña del editor (no un marco en blanco); sin error de consola sobre frame ancestors. |
| `scope` | Elige cada alcance: **All documents** y después una funcionalidad. | El resumen y los hallazgos cambian con el alcance y coinciden con `node dist/cli.js analyze` para el mismo alcance. |
| `evidence` | Selecciona un hallazgo. | El editor selecciona exactamente la línea de origen del hallazgo. |
| `reject` | Propón un texto, revisa la diferencia y pulsa **Reject**. | Los bytes del archivo no cambian (`git diff` vacío). |
| `accept` | Revisa de nuevo, marca la casilla de escritura y pulsa **Accept change**. | Cambia solo esa línea; los archivos vecinos no cambian; la decisión pendiente se ve tras refrescar. |
| `stale` | Edita el mismo archivo fuera del workbench y acepta una propuesta anterior. | La propuesta se rechaza por obsoleta y tu edición externa se conserva. |
| `export` | Descarga el JSON. | El archivo existe y refleja el alcance elegido. |
| `lifecycle` | Vuelve a ejecutar el comando y cierra la pestaña. | Un solo panel; el puerto de loopback deja de escuchar al cerrar (`lsof -iTCP -sTCP:LISTEN` o equivalente). |
| `restricted` | Abre el espacio en Restricted Mode (sin darle confianza). | El comando se bloquea y no se abre panel. |
| `spanish` | Instala el paquete de idioma español del editor, cambia el idioma de la interfaz, reinicia y repite `render` y `evidence` con el fixture en español. | El workbench se abre en español con hallazgos en español. |
| `no-model` | Confirma que lo anterior se hizo con el asistente sin sesión o inactivo. | No se envió ningún turno de modelo durante esas comprobaciones (`assistant.baselineModelTurn` es false). |

### Comprobaciones del asistente por fila

`mcp-config` registra el archivo y el comando exactos; `mcp-connected` registra lo que muestra el editor. Guarda una captura o el texto de salida, nunca una clave.

| Fila | `mcp-config` | `mcp-connected` | `skills` | Extra |
|---|---|---|---|---|
| `cursor` | En `.cursor/mcp.json`: `{ "mcpServers": { "spectorque": { "type": "stdio", "command": "npx", "args": ["-y", "spectorque@latest", "mcp"] } } }` | **Customize** lista `spectorque` activo con siete herramientas; **MCP Logs** del panel Output sin error. Indica la superficie usada (editor clásico o Agents Window). | Copia `skills/*` en `.agents/skills/`; **Customize**, **Skills** lista `spec-author`, `spec-refine`, `spec-review`. | `handoff` abajo |
| `copilot` | Añade el mismo servidor en el `.mcp.json` nativo (o `.vscode/mcp.json` con `"servers"`; indica cuál). | **MCP: List Servers** lo muestra en ejecución; en Restricted Mode no arranca (anótalo como `mcp-trust-prompt`, con si apareció algún aviso en el espacio de confianza). El selector de herramientas ofrece siete. | Copia `skills/*` en `.github/skills/`; al escribir `/` aparecen las tres skills. | `handoff` abajo |
| `codex-ide` | `codex mcp add spectorque -- npx -y spectorque@latest mcp`, o menú de engranaje, **MCP servers**, **Add server**, **Restart extension**. | La lista de MCP servers muestra `spectorque` activo. | Copia `skills/*` en `.agents/skills/`; `/skills` o `$` listan tres. | `coexistence`: la barra lateral y el panel del workbench conviven sin error. |

`handoff` (turno de modelo autenticado, nunca parte de la base): pide al asistente que revise una funcionalidad con las herramientas de SpecTorque sin editar archivos. Observa el aviso de aprobación de cada herramienta, un resultado que cite `ruta:línea`, `git diff` vacío después y la misma funcionalidad y línea abiertas en el workbench. Marca `assistant.authenticated` y `assistant.modelTurn` como true; si no, el validador rechaza un `pass`.

### Registrar la evidencia

```sh
node scripts/editor-evidence.mjs validate cursor.json     # lista lo que falta
node scripts/editor-evidence.mjs file cursor.json         # añade a docs/evidence/editor-matrix.jsonl
node scripts/editor-evidence.mjs verify                   # comprueba la cadena
```

El registro es de solo añadir: cada línea lleva el SHA-256 de la anterior, un registro idéntico se registra una vez, una segunda ejecución el mismo día se numera (`-run2`) en vez de exigir una fecha falsa y un registro rechazado no cambia nada. `verify` falla ante un registro ausente o vacío y detecta una línea anterior editada, eliminada, reordenada o duplicada. Por sí solo no ve la edición de la última línea ni una cola recortada: `file` y `verify` imprimen el hash de cabecera y `verify --head <sha256>` con la cabecera de la rama base (o de la descripción del pull request) detecta ambas. Usa `fail` y `not-run` con honestidad; un registro con fallos se registra igual.

Campos: `row`, `date`, `operator`, `evidenceClass` (`installed-editor`), `editor` (nombre, versión), `os`, `spectorque` (versión, `vsixSource`, `vsixSha256`, `commit`), `assistant` (nombre, versión, ruta, `authenticated`, `modelTurn` del turno de traspaso, `baselineModelTurn` para cualquier turno durante la base), `language`, `checks` (id, resultado `pass | fail | not-run | not-applicable`, lo observado) y `limits`.

## Incidencias sucesoras

Borradores para que el mantenedor los registre tras la decisión estable (ninguno está registrado todavía):

1. Cursor: cualificación en editor instalado con la lista `cursor`, indicando editor clásico o Agents Window.
2. GitHub Copilot en VS Code: cualificación en editor instalado con la lista `copilot`, primero con el `.mcp.json` nativo.
3. Codex IDE: turno de traspaso autenticado en un VS Code instalado (lista `codex-ide`).
4. Turnos de traspaso controlados para Claude Code, OpenCode, Pi y Gemini CLI en el terminal integrado de VS Code (requiere cuentas o claves).
5. Recorrido humano en español de la extensión en un editor instalado con lector de pantalla; el arnés ya cubre el extension host en español.
6. Sesión interactiva de Gemini CLI (`/mcp`, llamada a una herramienta) con clave de API, más allá del listado sin interfaz.
7. Antigravity CLI: decidir si entra en la matriz y cualificar su ruta documentada.
8. VS Code en otros sistemas y versiones: Windows es [#34](https://github.com/jayanez/spec-torque/issues/34); quedan Linux arm64, el canal estable y motores anteriores.

## Límites

Estos workflows demuestran que la ruta documentada se registra y conecta en un perfil limpio y que el extension host ejecuta el workbench. No demuestran el uso conversacional de ningún host, la accesibilidad con lector de pantalla ni el comportamiento en Windows. Las comprobaciones heurísticas y simuladas siguen separadas de la aceptación en un editor instalado, como exige la [constitución](../CONSTITUTION.md).
