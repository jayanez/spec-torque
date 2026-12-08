# Guía rápida

SpecTorque ayuda a crear, revisar y refinar especificaciones antes de entregarlas a un agente. El análisis básico funciona en local, sin GPU ni credenciales de IA.

## Pruébalo con un comando

Desde la raíz de un repositorio git con tus specs (Node.js 22.20 o superior):

```bash
npx -y spectorque serve --root .
```

Abre el workbench en una dirección local y analiza ese árbol de trabajo en tu máquina, sin cuenta, modelo ni telemetría. Para dar a tu agente las seis herramientas de solo lectura, añade el servidor MCP en una línea: `claude mcp add spectorque -- npx -y spectorque mcp` o `codex mcp add spectorque -- npx -y spectorque mcp`. Otros clientes MCP usan el mismo comando como servidor stdio. Los paneles nativos llegan con el plugin de cada plataforma, en la tabla siguiente.

## Instalación

SpecTorque 0.3.3 es la **versión estable** actual: npm `latest`, GitHub y VS Code Marketplace la listan como estable, no como preliminar. Es el candidato 0.3.2 del piloto (motor 0.1.21, rúbrica `epic-heuristic-1`) con un número de versión nuevo; solo cambian la versión, el texto «estable» y el comando de instalación de VS Code, porque VS Code Marketplace no permite convertir en estable una versión ya publicada como pre-release. Para reproducir una instalación, usa un número exacto como abajo. Todas las rutas usan el mismo motor local y necesitan Node.js 22.20 o superior en el `PATH`.

| Plataforma | Instalación | Después |
|---|---|---|
| Claude Code (CLI y pestaña Code de Desktop) | `claude plugin marketplace add jayanez/spec-torque` y `claude plugin install spectorque@spectorque` | `/spectorque` |
| Codex (CLI y Desktop) | `codex plugin marketplace add jayanez/spec-torque` y `codex plugin add spectorque@spectorque` | [Vincula el worktree con `$spec-setup`](../integrations/codex/README.md#install-and-bind-a-worktree) y abre otro chat local para `$spec-view` (visor integrado: solo Desktop) |
| OpenCode | Añade `"opencode-spectorque@0.3.3"` a `plugins` en `~/.config/opencode/cli.json` | `/spectorque` en una sesión |
| Pi y ThinkRail | `pi install npm:pi-spectorque@0.3.3` | `/spectorque` |
| VS Code | Busca **SpecTorque** y elige *Install*, o `code --install-extension jayanez.spectorque` | **SpecTorque: Open Specification Workbench** |
| Cursor, Windsurf, VSCodium | El VSIX de la [release de GitHub](https://github.com/jayanez/spec-torque/releases) (*Install from VSIX…*); en Open VSX cuando el mantenedor publique allí el VSIX estable (instalable, aún sin cualificar) | El mismo comando |
| Navegador, CLI o cualquier cliente MCP | `npx -y spectorque@0.3.3 serve --root .` o `npx -y spectorque@0.3.3 mcp`; en el [registro MCP](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque) como `io.github.jayanez/spectorque` | Abre la dirección local mostrada |

**Changed on this branch** lee todas las funcionalidades cambiadas en la rama a la vez, los mismos documentos que `--changed`, en todos los hosts. En VS Code abre el workbench con ese conjunto; **Changed on this branch, against another base…** pide la rama o revisión base, como `--changed <base>` en los comandos de los otros hosts, y también se recuerda. En Codex el visor lo evalúa entero y lista solo esas funcionalidades para acotar a una (si el conjunto supera una lectura, las lista y espera que elijas); la vista previa y los datos de revisión y exportación que copias al workbench nombran ese conjunto y su base. Al abrir el workbench desde el panel de Claude Code o desde OpenCode con ese alcance, se abre en el mismo conjunto; una carpeta o **All documents** abre el work tree entero. Desde el CLI, `serve --changed [--base rev]` hace lo mismo. Sin rama remota por defecto (`origin/HEAD`), `changed` necesita una base: `--changed --base develop` en el CLI, `base` en las herramientas MCP y `--changed develop` en los comandos de host como `/spectorque`. Una funcionalidad existe solo si tiene una especificación activa, la misma regla que todas las listas de funcionalidades: `--feature`, `serve --feature`, `feature` en MCP, los comandos de host y Codex aceptan solo esos IDs, y una carpeta sin especificación se lee con `--path` (o `paths` en MCP). Es un cambio de comportamiento (#146): antes `--feature` aceptaba una carpeta con solo un plan, tareas o especificaciones archivadas; ahora responde `Unknown feature`. `serve --feature <id>` con un ID que no existe se detiene al arrancar e indica `spectorque features` para listar los IDs. En Codex, `open_spectorque` comprueba el alcance antes de abrir el visor y devuelve la causa como error de la herramienta. Si el visor de Codex no puede evaluar un alcance o previsualizar un cambio, nombra la causa: sin work tree de git, sin rama base utilizable, más documentos de los que cabe leer a la vez, una funcionalidad que no está en el worktree, un `.spectorque.json` no válido, carpetas anidadas a demasiada profundidad o un documento de más de 1 MB. El análisis del workbench compara una evaluación solo con otra anterior de los mismos documentos, y cada fila de **Evolución** nombra el alcance que leyó.

**Dónde está publicado:** [npm](https://www.npmjs.com/package/spectorque) (los cinco paquetes), [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque) (estable), el registro MCP, los catálogos de Claude Code y Codex de este repositorio y la [release de GitHub](https://github.com/jayanez/spec-torque/releases/tag/v0.3.3). Las galerías de Pi y ThinkRail listan `pi-spectorque` desde npm. Open VSX llegará cuando el mantenedor publique allí el VSIX estable.

Los recursos de cada versión para instalaciones sin conexión y la política de versiones están en [releases](releases.md). Desde el código fuente, con Node.js 22.20 o superior, ejecuta `npm ci --ignore-scripts` y `npm run build`, después `node dist/cli.js serve --root /ruta/absoluta/a/tu/proyecto`, y abre la dirección local mostrada.

## Uso

1. Prueba una muestra, crea una spec con el asistente o importa tus documentos.
2. Revisa las prácticas, sus evidencias y las decisiones pendientes. Selecciona una funcionalidad cuando haya varias.
3. Selecciona un hallazgo. Propón una redacción o solicita una aclaración. El modelo del agente puede preparar la propuesta; un proveedor adicional es opcional.
4. Revisa la diferencia antes de aceptar. Las cifras, obligaciones e identificadores existentes se conservan y los cambios concurrentes se rechazan.
5. Exporta los documentos y el informe. La edición directa y el historial viven en memoria durante la sesión. Guarda o exporta antes de cerrar.

Las puntuaciones son una ayuda heurística: no certifican la corrección de la spec ni predicen defectos. La escala llega a 30, pero solo cinco prácticas pueden quedar «cubiertas» y las demás llegan como mucho a «parcial», así que el máximo alcanzable con el alcance completo es **20/30** ([motivo](rubric.md#scoring-and-the-reachable-maximum)). El informe y los resúmenes lo muestran junto a la puntuación, y marcar prácticas como no aplicables lo cambia. Con `--min`, elige un valor igual o inferior a 20, por ejemplo `--min 18`. «Desconocido» indica evidencia insuficiente; «no aplicable» requiere justificación. Consulta [el estado real de las integraciones](compatibility.md) y [su instalación](integrations.md).

## Secuencia de revisión con modelo

La skill `spec-review` recomienda esta secuencia cuando un modelo revisa un conjunto de specs y sus correcciones. Es una recomendación sin una evaluación controlada que la respalde. Cada corrección y cada commit requieren la aprobación del usuario, como en `spec-refine`.

1. Ejecuta el motor y corrige los problemas reales que señale antes de cualquier revisión con modelo.
2. Haz commit del texto, anota el commit, guarda la salida del motor de cada funcionalidad en ese commit y ejecuta una revisión completa con dos enfoques en paralelo, sin que ninguno vea la salida del otro:
   - Adversarial: contradicciones, frases normativas ambiguas y cifras recalculadas desde sus fuentes.
   - Contrafáctico: contrasta el texto con los fallos anteriores y con cada opción de cada decisión abierta.

   Conserva un hallazgo cuando lo señalen ambos enfoques o cuando una comprobación con contexto nuevo, que solo recibe el hallazgo y el texto, no pueda refutarlo. Esa comprobación solo descarta hallazgos; nunca los añade. Si el host no puede usar contextos separados, indica que la revisión usó uno solo.
3. Aplica en una sola pasada los hallazgos conservados, salvo los que son solo informativos.
4. Verifica contra el commit anotado y mantenlo en el historial (sin `amend` ni `rebase`) hasta terminar la verificación:
   - Obtén las funcionalidades tocadas con el CLI `spectorque features --changed --base <commit>`, o con MCP `discover_specs` con `changed` y `base` y sin `index`. Analiza cada una con `feature` y corrige los hallazgos que no estén en la salida guardada, comparando por práctica y texto de la línea, porque los números de línea cambian.
   - Lee `git diff <commit>` y los archivos nuevos sin seguimiento.
   - Para cada definición cambiada o eliminada (la línea que define un ID, un umbral, un término definido), busca en el worktree las líneas sin cambios que la citan y haz una pregunta de sí o no por línea: ¿sigue siendo cierta?

   Si alguna respuesta es negativa, haz commit del texto actual, corrige las líneas que fallan y repite este paso con ese commit como base. Termina cuando todas las respuestas sean afirmativas.
5. Repite la revisión completa solo cuando una corrección cambie una regla de decisión, un umbral, el conjunto de decisiones abiertas o el orden de las tareas.
6. No uses nunca la puntuación como señal de aceptación: con `epic-heuristic-1` el total más alto alcanzable desde el CLI o MCP es 20/30, así que las correcciones no pueden subirla por encima de 20.

## Cómo funciona el motor

Un único motor determinista en TypeScript da servicio al CLI, al servidor MCP, al banco de trabajo y a todos los hosts. Descubre los documentos del worktree sin leerlos (las plantillas de `.specify/` y `.kittify/` no cuentan) y lee solo el alcance elegido; clasifica cada archivo (spec, plan, tareas, instrucciones o contexto, como `quickstart.md` y las `checklists/` de Spec Kit); reconoce palabras normativas completas en inglés y español; cuenta un identificador como requisito solo en posición de definición; resuelve referencias dentro del espacio de nombres de la funcionalidad; evalúa las 40 prácticas con evidencia exacta de ruta, línea y texto; y puntúa diez dimensiones de 0 a 3, sin total mientras alguna sea desconocida. Las propuestas cambian una línea, conservan identificadores, cantidades, obligaciones y cláusulas negativas, y solo se escriben tras una aprobación explícita. Motor 0.1.21, rúbrica `epic-heuristic-1`. [Arquitectura](architecture.md#engine-pipeline)

## Fundamento científico

EPIC reúne 40 prácticas en diez dimensiones a partir de un estudio de 114 repositorios de código abierto y la evaluación de 15 profesionales. SpecTorque usa ese marco para revisar especificaciones, planes y tareas con evidencias en inglés y español. [Estudio EPIC](https://arxiv.org/abs/2610.07534)

Desde el motor 0.1.9, cada cambio de detección sigue una reproducción preregistrada frente a un comparador congelado y el corpus EN/ES antes de publicarse. [Método de precisión](research.md#precision-method)

La precisión permite comprobar una obligación. Si una reserva debe confirmarse «rápido», queda por decidir qué tiempo de respuesta se acepta y en qué condiciones. La selectividad consiste en preguntar por decisiones que cambian la implementación o la aceptación. Los estudios de aclaración con agentes evalúan esa capacidad en tareas concretas. El efecto de SpecTorque sobre los defectos de implementación sigue pendiente de evaluación. [Fundamento y límites](research.md) · [Corpus EN/ES](format-corpus.md)

## Entorno y verificación reproducible

Para desarrollar y verificar usa Node 22.20.0, fijado en `.nvmrc`. `npm run check` comprueba el ejecutable efectivo. Instala los navegadores dentro del proyecto con `npm run browsers:install` y ejecuta `npm run test:browser`; conserva los fallos y límites en el informe, sin convertirlos en aceptación.

`npm run prepare:codex -- es` crea un proyecto desechable en `.spec-torque/codex-es`, con MCP y las skills compartidas. No sobrescribe un proyecto existente ni modifica tu perfil global. Ábrelo en Codex y verifica la conexión. Exporta los cambios que quieras conservar antes de borrar esa carpeta.

`npm run qualify:codex` verifica el app-server real y el panel común sin iniciar un turno de modelo. Para VS Code, genera el VSIX con `npm run package:vscode` y configura `VSCODE_EXECUTABLE` antes de ejecutar `npm run test:vscode` y su variante `-- --restricted`. Se utilizan perfiles aislados. Consulta [los pasos, resultados y límites](qualification.md).

Los refinamientos conservan literalmente las cláusulas negativas detectadas, salvo espacios. Reformular una prohibición o exclusión exige una decisión explícita; el rechazo conservador no significa que el sistema comprenda toda la semántica del texto.

## Visor de Codex Desktop

Genera el ZIP con `npm run check`, `npm run package:integrations` y `npm run package:codex`. `npm run verify:codex-package` comprueba el paquete fuera del checkout. Instala el ZIP desde un marketplace local. Abre el worktree local y confía en la carpeta. En un chat local, escribe `$` y elige **Spectorque: Spec Setup** (`$spec-setup`). Confirma la raíz que se muestra, revisa el bloque MCP y autoriza la escritura protegida en `.codex/config.toml` cuando se te pida. Abre un chat local nuevo en el mismo worktree y elige `$spec-view`. Después de actualizar el plugin o Node, vuelve a ejecutar `$spec-setup` para reparar las rutas si hace falta.

Si acabas de configurar el worktree y `open_spectorque` no aparece en ese chat, abre un chat local nuevo en el mismo worktree. Si el menú `$` muestra entradas idénticas, comprueba en **Plugins** qué copias de SpecTorque están habilitadas y deja activa la que quieras usar. [Prueba nativa en Desktop](codex-desktop-probe.md#native-onboarding-2026-11-28-issue-117)

Para configurar la acción de entorno, usa el bloque que muestra la skill o que imprime `setup-workspace.mjs`. Incorpóralo a `.codex/environments/environment.toml` conservando las demás acciones y el script de setup. Si el archivo aún no existe, el script imprime su contenido completo. En Windows imprime el comando para terminal. La configuración manual del MCP usa el mismo script y el bloque que imprime. Vincula cada worktree por separado. Para retirar la integración, detén el workbench, elimina los bloques de SpecTorque y desinstala el plugin o marketplace de prueba. [Guía del paquete](../integrations/codex/README.md)

Abre un solo workbench por worktree. Si ya hay uno activo, reutilízalo o detenlo antes de cambiar de vía.

| Vía | Abrir | Detener |
| --- | --- | --- |
| **Acción de entorno**, recomendada en perfiles con aprobación | Pulsa **⌘K**, busca **Open SpecTorque workbench** y elige **Run: Open SpecTorque workbench** en **Project**. Pulsa la URL del terminal integrado. No consume un turno de modelo. | **Ctrl+C** en el terminal de la acción, cerrar su pestaña o archivar el chat. |
| **Skill opcional**, cómoda con **Full access** | Invoca `$spec-workbench`. Consume un turno y puede abrir el navegador integrado con `@Browser`. Con **Ask for approval**, Desktop puede pedir **Allow once**. Si ya hay un workbench para ese worktree, pregunta si quieres reutilizarlo. | Si lo abrió la skill, verifica el comando y el worktree con `ps -p <PID> -o command=` y ejecuta `kill -TERM <PID>`. Si lo reutilizaste, sigue la parada de su vía original. |

En la versión probada, la acción no abrió la página sola ni mostró un botón en la cabecera. Cambiar de chat dejó el servidor activo. Queda sin verificar el cierre de la ventana con el servidor en marcha. [Cualificación de Desktop](codex-desktop-probe.md#workbench-launch-in-codex-desktop-2026-11-28-issue-116)

Las dos vías abren `/`. Para el visor en línea, `$spec-view` o `open_spectorque` inicia un turno con el proveedor configurado. Sus enlaces `?review=1` y `?export=1` siguen usando los datos copiados desde el visor. Los datos de revisión requieren aprobación explícita y se rechazan si cambió la revisión. [Guía de revisión y exportación](../integrations/codex/README.md#review-and-export)

## Continuación en otros clientes

Consulta los [recorridos de Claude, OpenCode y Pi](host-common-qualification.md).

En Claude Code, genera el paquete con `npm run package:claude`, que antes
recompila el motor y los runtimes de los hosts; el script imprime el SHA-256 del ZIP determinista.
Para una instalación sin marketplace, cárgalo en tu proyecto con `claude --plugin-dir /ruta/absoluta/spectorque-claude-<versión>.zip`
y ejecuta `/spectorque`. El panel usa el `node` del `PATH` (Node 22.20+).
Si el workspace tiene varias funcionalidades, el panel ofrece **All documents** o
una funcionalidad concreta, como en OpenCode. Una propuesta se rechaza si el
archivo ya no coincide con el hash evaluado.
**Open common workbench** inicia el panel común en loopback para el workspace de la
sesión, copia su dirección e indica el alcance que hay que seleccionar; se detiene
al cerrarlo, al cerrar el panel o al terminar la sesión. Pulsarlo mientras arranca
cancela ese arranque.
`SPECTORQUE_CLAUDE_ISOLATED=1 npm run qualify:claude -- "$(which claude)" artifacts/spectorque-claude-<versión>.zip <node_modules>`
recorre el ZIP instalado en un cliente real (EN/ES, alcance, rechazo, aplicación,
fuente obsoleta, traspaso, errores e instalación por marketplace) sin enviar
prompts al modelo.
Con `SPECTORQUE_CLAUDE_ISOLATED=1` usa un perfil dentro de un directorio temporal
que se borra al terminar; la evidencia queda en `.spec-torque/claude-*`.
Sin esa variable usa tu perfil de Claude y acepta los diálogos de confianza, y
Claude Code puede conservar en `~/.claude.json` (`projects`) entradas de los
workspaces temporales ya borrados.
También comprueba que el host conecta el servidor MCP del plugin y lista las tres
skills, y llama a las seis herramientas MCP en EN/ES sin escribir archivos. El uso
por Claude (skill `spec-review` y herramientas MCP) se comprueba aparte con un
turno de modelo por idioma; consulta la guía de cualificación.
En CI, el workflow `qualify-claude.yml` ejecuta `qualify:claude` en macOS (arm64 y
x64), Linux (x64 y arm64) y Windows (x64 y arm64) con un perfil aislado, una clave
ficticia y salida de red bloqueada por el sistema operativo; consulta la tabla en
la guía de cualificación.

En Claude Desktop (Claude Code 2.1.325 integrado), instala el plugin desde el
marketplace con ámbito de proyecto, abre una sesión del Code tab en esa
carpeta y escribe `/spectorque` en el cuadro de mensajes: el primer mensaje de
una sesión nueva va al modelo, no se ejecuta como comando.
`claude plugin validate` solo valida carpetas: valida una copia extraída.

En OpenCode 2.1.4, extrae el ZIP de SpecTorque y añade su directorio a
`plugins` en el `cli.json` del perfil CLI. En una sesión existente del
workspace local, ejecuta `/spectorque`. Con el panel enfocado, usa **s**
para elegir alcance, **e** para ver la ruta, línea y texto fuente, **r** para
revisar un cambio, **w** para obtener la URL del panel común y **q** para
cerrar el panel. En el navegador, carga el workspace y selecciona el mismo
alcance. Para retirar el plugin, quita la entrada y reinicia el cliente.
Consulta la [instalación y sus límites](integrations.md#opencode).
`npm run qualify:handoff -- /ruta/absoluta/al/proyecto-de-prueba` comprueba el
traspaso al panel común y las exportaciones después del cambio nativo. Esa prueba
no automatiza el cliente ni sustituye su aceptación, la de otros sistemas o la
revisión humana de accesibilidad.

En Pi 1.5.2, genera el ZIP con `npm run package:integrations` y `npm run package:pi`. Extrae el archivo, registra el directorio con `pi install /ruta/absoluta/al/paquete --local` y ejecuta `/spectorque` en un proyecto de prueba con el perfil aislado en modo offline. Usa `pi remove /ruta/absoluta/al/paquete --local --approve` para retirarlo. Consulta la [cualificación del ZIP de Pi](integrations.md#pi-installed-package-qualification).

## Gates de corrección

Las operaciones de aplicar, deshacer y guardar bloquean temporalmente las mutaciones; las respuestas tardías no sustituyen el documento activo. Las propuestas modifican una sola línea y conservan exactamente los identificadores. Los cuerpos HTTP superiores a 6 MB se rechazan con 413. La detección de contradicciones sigue siendo acotada, no semántica general.

Consulta [las fases, evidencias y condiciones de parada](corrective-gates.md). G5 no se cierra hasta disponer de la revisión independiente final y de los resultados técnicos de la revisión concreta; las aceptaciones de los cuatro agentes siguen siendo independientes.

## Reconocimiento normativo EN/ES

Desde el motor 0.1.1, SpecTorque reconoce palabras normativas completas, incluidas `DEBEN`, `DEBERÁ`,
`DEBERÁN`, `DEBERÍA`, `DEBERÍAN` y `PUEDEN`, con o sin identificador de requisito.
Conserva la diferencia entre obligación, recomendación y permiso. Los nuevos casos
reconocidos pueden cambiar los hallazgos y sus evidencias; no cambia la política de
puntuación ni convierte desconocidos en resultados aprobados. Consulta los
[ejemplos y límites](normative-recognition.md). La ampliación y revisión agéntica del corpus se completaron en [#2](https://github.com/jayanez/spec-torque/issues/2). La calibración humana sigue pendiente.

Los IDs de requisito se reconocen en las familias `FR`, `NFR`, `REQ` y `R`. Los IDs `RF-`/`RNF-` todavía no se reconocen ([#171](https://github.com/jayanez/spec-torque/issues/171)); en una copia desechable, renombrarlos a `FR-`/`NFR-` muestra el efecto de la notación. Los rangos como `REQ-001–004` no se resuelven ID a ID ([#173](https://github.com/jayanez/spec-torque/issues/173)).

## Corpus de formatos

El [corpus de formatos](format-corpus.md) reúne catorce casos iniciales, 28 conjuntos EN/ES de siete familias y controles de archivos históricos, proyectos anidados e identificadores compartidos. Dos sesiones agénticas independientes etiquetaron la muestra y una tercera resolvió discrepancias. Las etiquetas y los casos `unknown` se conservan con su procedencia. Los resultados describen esa muestra y la calibración humana sigue pendiente.

[Recorrido del piloto y demostración bilingüe](pilot.es.md)

## Lista de verificación para una versión estable (mantenedor)

La [lista completa en inglés](releases.md#maintainer-checklist-for-a-stable-release) es la referencia. Todos los pasos son acciones del mantenedor: etiquetas, aprobación del entorno `release`, credenciales, publicación en tiendas y cierre de issues. VS Code Marketplace no convierte en estable una versión ya publicada como pre-release, así que una ficha estable exige un número de versión nuevo y un VSIX construido sin `--pre-release` (`release.yml` lo hace con `channel` = `latest`, y `scripts/package-vscode.mjs` comprueba el manifiesto antes de subirlo).

**Dos peligros.** (a) Una etiqueta `v*` empuja una ejecución del canal preliminar (`next`, VSIX con `--pre-release`). Si apruebas su entorno `release`, publica en npm bajo `next`, un pre-release en el Marketplace, el registro MCP y un pre-release de GitHub para ese número, y nada de eso se deshace: solo queda el siguiente número de parche. (b) Relanzar `release.yml` omite los paquetes npm ya publicados y no mueve sus etiquetas: comprueba `npm view <paquete> dist-tags` después de cualquier reintento.

1. **Antes de empezar.** Rama `release/v<versión>`, creada desde el commit de la versión anterior en `main`; los PR de preparación apuntan a ella, el PR de la versión va a `main` y después se devuelve a `develop` (`develop` puede tener trabajo del motor sin publicar que una versión de parche no debe llevar). Comprueba `npm run check`, `npm run package:integrations` y `claude plugin test integrations/claude`, ajusta la fecha del changelog y `date-released` si cambia, confirma que sigues como revisor requerido en Settings → Environments → `release` y que la decisión del piloto para este código está registrada.
2. **`OVSX_PAT`** (una vez). En open-vsx.org, con la cuenta de GitHub que posee el namespace: Settings → Access Tokens → Generate New Token. Cópialo una sola vez y guárdalo en GitHub como secreto del entorno `release` con el nombre `OVSX_PAT` (Settings → Environments → `release` → *Add environment secret*). Con `channel` = `latest`, un secreto ausente detiene la ejecución antes de publicar nada, salvo que desmarques `require_open_vsx`.
3. **Ensayo.** Actions → release → *Run workflow* en `release/v<versión>` con `channel` = `latest` y `dry_run` marcado; aprueba el entorno `release` (hasta el ensayo lo pide). Demuestra la construcción, que el VSIX no lleva la marca de pre-release y que existe `OVSX_PAT`; no prueba las credenciales de npm, Marketplace ni del registro MCP.
4. **Fusiona** el PR de la versión en `main` con un commit de fusión. Los catálogos de `main` apuntan entonces a una versión de npm aún sin publicar: haz los pasos 4 a 6 seguidos.
5. **Etiqueta sin lanzar una ejecución preliminar.** Desactiva el workflow (Actions → release → ⋯ → *Disable workflow*), ejecuta `git tag v<versión> <sha> && git push origin v<versión>` y vuelve a activarlo; un workflow desactivado ignora la etiqueta y reactivarlo no la repite. Si una ejecución llegó a empezar, cancélala (*Cancel workflow*) mientras espera aprobación y no sigas hasta que figure como *Cancelled*.
6. **Publica.** Actions → release → *Run workflow* con *Use workflow from* la etiqueta `v<versión>` (desde una rama se niega a publicar), `channel` = `latest` y `dry_run` desmarcado; aprueba solo el entorno `release` de esa ejecución. Publica los cinco paquetes npm con procedencia bajo `latest`, el VSIX estable en VS Code Marketplace y Open VSX, `server.json` en el registro MCP y crea la release de GitHub sin marca de prerelease. Reintentar es seguro para npm y los dos registros de editores (`--skip-duplicate`); el job del registro MCP falla si la versión ya existe, y entonces se omite la release de GitHub. `next` no se mueve; hazlo con `npm dist-tag add <paquete>@<versión> next` si quieres igualarlos.
7. **Release de GitHub.** Debe existir, no estar marcada como *Pre-release* y traer instaladores y `SHA256SUMS`. Si el job se omitió o falló: `gh run download <id-de-ejecución> -n release-<versión> -D release` y después `gh release create v<versión> release/* --verify-tag --title "SpecTorque <versión>" --notes "See CHANGELOG.md for <versión>. Install instructions: README.md#install."` sin `--prerelease`. Para corregir la marca de una release existente: `gh release edit v<versión> --prerelease=false`.
8. **Comprueba los demás canales.** VS Code Marketplace: la entrada de esa versión en la API de la galería no tiene la propiedad `Microsoft.VisualStudio.Code.PreRelease` y, en un perfil limpio, `code --list-extensions --show-versions` lista `jayanez.spectorque@<versión>` tras instalarla. Open VSX: `https://open-vsx.org/api/jayanez/spectorque` da la versión con `"preRelease": false`. Registro MCP: `https://registry.modelcontextprotocol.io/v0/servers/io.github.jayanez%2Fspectorque/versions/latest` da la versión `active` e `isLatest`. npm: `npm view <paquete> dist-tags` da `latest` igual a la versión en los cinco paquetes (si alguno se omitió, `npm dist-tag add <paquete>@<versión> latest` o el workflow de promoción desde `develop`).
9. **Barrido de canales.** En cuanto esté en `develop` (llega con el PR #226), ejecútalo (Actions → channels sweep → *Run workflow*, `expected_version` = la versión) y lee su resumen; mientras tanto, el paso 8 a mano. Instala desde los catálogos en un perfil limpio y anota el resultado en [compatibility](compatibility.md).
10. **Vuelve a `develop`, registra y cierra.** Fusiona `main` en `develop` (habrá conflictos de documentación y changelog), registra la evidencia en el issue del piloto y ciérralo tú; el repositorio no cierra issues.

[Recorrido del piloto y demostración bilingüe](pilot.es.md)

## Lista de verificación para una versión estable (mantenedor)

La [lista completa en inglés](releases.md#maintainer-checklist-for-a-stable-release) es la referencia. Todos los pasos son acciones del mantenedor: etiquetas, aprobación del entorno `release`, credenciales, publicación en tiendas y cierre de issues. VS Code Marketplace no convierte en estable una versión ya publicada como pre-release, así que una ficha estable exige un número de versión nuevo y un VSIX construido sin `--pre-release` (`release.yml` lo hace con `channel` = `latest`).

1. **Rama.** Se prepara en `release/v<versión>`, creada desde el commit de la versión anterior en `main`. Los PR de preparación apuntan a esa rama, el PR de la versión va de `release/v<versión>` a `main` y después se devuelve a `develop`. `develop` puede tener trabajo del motor sin publicar que una versión de parche no debe llevar.
2. **Ensayo.** Actions → release → *Run workflow* en `release/v<versión>` con `channel` = `latest` y `dry_run` marcado. Aprueba el entorno `release` (hasta el ensayo lo pide) y comprueba que todos los jobs pasan. No se publica nada.
3. **`OVSX_PAT`** (una vez). En open-vsx.org, con la cuenta de GitHub que posee el namespace: Settings → Access Tokens → Generate New Token. Cópialo una sola vez y guárdalo en GitHub como secreto del entorno `release` con el nombre `OVSX_PAT` (Settings → Environments → `release` → *Add environment secret*). Sin él, `release.yml` avisa y omite Open VSX.
4. **Fusiona** el PR de la versión en `main` con un commit de fusión.
5. **Etiqueta** el commit de fusión: `git tag v<versión> <sha> && git push origin v<versión>`. **Una etiqueta empuja una ejecución del canal preliminar** (`next`, VSIX con `--pre-release`). No apruebes el entorno `release` de esa ejecución: cancélala mientras espera. Aprobarla publicaría la versión como pre-release en el Marketplace, y eso no se puede deshacer para ese número.
6. **Publica.** Actions → release → *Run workflow* con *Use workflow from* la etiqueta `v<versión>`, `channel` = `latest` y `dry_run` desmarcado; aprueba el entorno `release`. Publica los cinco paquetes npm con procedencia bajo `latest`, el VSIX estable en VS Code Marketplace y Open VSX, `server.json` en el registro MCP y crea la release de GitHub sin marca de prerelease.
7. **Comprueba cada canal:** la release de GitHub no es *Pre-release* y trae instaladores y `SHA256SUMS`; la ficha de VS Code Marketplace no muestra pre-release y `code --install-extension jayanez.spectorque` instala la versión; Open VSX la lista; el registro MCP la devuelve como `active` e `isLatest`; `npm view <paquete> dist-tags` da `latest` igual a la versión en los cinco paquetes.
8. **Vuelve a `develop`** (fusiona `main`; habrá conflictos de documentación y changelog), ejecuta el barrido de canales de solo lectura (workflow `channels sweep`, que llega con el PR #226 a `develop`) con `expected_version` igual a la versión y lee su resumen.
9. **Registra la evidencia en el issue del piloto y ciérralo tú**; el repositorio no cierra issues.
