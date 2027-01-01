# Guía rápida

[Sitio de SpecTorque y ejemplo interactivo](https://jayanez.github.io/spec-torque/es/)

[Estado, hoja de ruta e impacto en la versión 0.6.0](planning.es.md)

SpecTorque ayuda a crear, revisar y refinar especificaciones antes de entregarlas a un agente. El análisis básico funciona en local, sin GPU ni credenciales de IA.

## Pruébalo con un comando

Desde la raíz de un repositorio git con tus specs (Node.js 22.20 o superior):

```bash
npx -y spectorque@latest serve --root .
```

Abre el workbench en una dirección local y analiza ese árbol de trabajo en tu máquina, sin cuenta, modelo ni telemetría. Para dar a tu agente las ocho herramientas de solo lectura, añade el servidor MCP en una línea: `claude mcp add spectorque -- npx -y spectorque@latest mcp` o `codex mcp add spectorque -- npx -y spectorque@latest mcp`. Otros clientes MCP usan el mismo comando como servidor stdio. Los asistentes que aceptan un servidor remoto, como Claude y ChatGPT, pueden añadir en su lugar el [servidor alojado](connect.md) en `https://mcp.spectorque.dev/mcp`: siete herramientas de solo lectura sobre el texto que pegues, sin cuenta y sin guardar nada, pero sin árbol de trabajo ni git. Los paneles nativos llegan con el plugin de cada plataforma, en la tabla siguiente.

## Instalación

SpecTorque 0.6.1 es la versión **estable** actual: `latest` en npm, el canal estable de VS Code Marketplace, la ficha de Open VSX y una release de GitHub que no es preliminar. Todas las rutas salvo el servidor alojado ejecutan el motor en local y necesitan Node.js 22.20 o superior en el `PATH`. Para reproducir una instalación, consulta [cómo instalar una versión exacta de npm](releases.md#install-an-exact-npm-version).

| Plataforma | Instalación | Después |
|---|---|---|
| Claude Code (CLI y pestaña Code de Desktop) | `claude plugin marketplace add jayanez/spec-torque` y `claude plugin install spectorque@spectorque` | `/spectorque` |
| Codex (CLI y Desktop) | `codex plugin marketplace add jayanez/spec-torque` y `codex plugin add spectorque@spectorque` | [Vincula el worktree con `$spec-setup`](../integrations/codex/README.md#install-and-bind-a-worktree) y abre otro chat local para `$spec-view` (visor integrado: solo Desktop) |
| OpenCode | Añade `"opencode-spectorque"` a `plugins` en `~/.config/opencode/cli.json` | `/spectorque` en una sesión |
| Pi ([página en la galería](https://pi.dev/packages/pi-spectorque)) | `pi install npm:pi-spectorque` | `/spectorque` |
| ThinkRail (con Pi) | Para `/spectorque`, añade `{ "packages": ["npm:pi-spectorque"] }` al `.pi/settings.json` del proyecto y dale confianza. Para `/spectorque-review` en todos los proyectos, instala `npm:pi-spectorque` desde **Install package…**; esa instalación no añade `/spectorque`. `/spectorque-review` es una revisión local de solo lectura con archivo y línea (la galería de ThinkRail lista el paquete npm sin envío previo cuando tiene la palabra clave `thinkrail-extension` y un manifiesto `thinkrail` válido). Consulta la [guía de ThinkRail](integrations.md#thinkrail) | `/spectorque` en un proyecto de confianza |
| VS Code | Busca **SpecTorque** y elige *Install*, o `code --install-extension jayanez.spectorque` | **SpecTorque: Open Specification Workbench** |
| Cursor, Windsurf, VSCodium | [Open VSX](https://open-vsx.org/extension/jayanez/spectorque) (`jayanez.spectorque`) o el VSIX de la [release de GitHub](https://github.com/jayanez/spec-torque/releases) (*Install from VSIX…*). Instalable, aún sin cualificar | El mismo comando |
| Claude, ChatGPT y otros clientes MCP remotos | En Claude, conéctalo desde su [listado en el directorio de Claude](https://claude.ai/directory/spectorque); en otros clientes, añade `https://mcp.spectorque.dev/mcp` como conector personalizado o servidor MCP remoto, sin autenticación ([servidor alojado](connect.md)). Se ejecuta en Cloudflare, no en local | Siete herramientas de solo lectura sobre el texto pegado |
| Navegador, CLI o cualquier cliente MCP | `npx -y spectorque@latest serve --root .` o `npx -y spectorque@latest mcp`; en el [registro MCP](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque) como `io.github.jayanez/spectorque` | Abre la dirección local mostrada |

**Changed on this branch** lee todas las funcionalidades cambiadas en la rama a la vez, los mismos documentos que `--changed`, en todos los hosts. En VS Code abre el workbench con ese conjunto; **Changed on this branch, against another base…** pide la rama o revisión base, como `--changed <base>` en los comandos de los otros hosts, y también se recuerda. En Codex el visor lo evalúa entero y lista solo esas funcionalidades para acotar a una (si el conjunto supera una lectura, las lista y espera que elijas); la vista previa y los datos de revisión y exportación que copias al workbench nombran ese conjunto y su base. Al abrir el workbench desde el panel de Claude Code o desde OpenCode con ese alcance, se abre en el mismo conjunto; una carpeta o **All documents** abre el work tree entero. Desde el CLI, `serve --changed [--base rev]` hace lo mismo. Sin rama remota por defecto (`origin/HEAD`), `changed` necesita una base: `--changed --base develop` en el CLI, `base` en las herramientas MCP y `--changed develop` en los comandos de host como `/spectorque`. Una funcionalidad existe solo si tiene una especificación activa, la misma regla que todas las listas de funcionalidades: `--feature`, `serve --feature`, `feature` en MCP, los comandos de host y Codex aceptan solo esos IDs, y una carpeta sin especificación se lee con `--path` (o `paths` en MCP). Es un cambio de comportamiento (#146): antes `--feature` aceptaba una carpeta con solo un plan, tareas o especificaciones archivadas; ahora responde `Unknown feature`. `serve --feature <id>` con un ID que no existe se detiene al arrancar e indica `spectorque features` para listar los IDs. En Codex, `open_spectorque` comprueba el alcance antes de abrir el visor y devuelve la causa como error de la herramienta. Si el visor de Codex no puede evaluar un alcance o previsualizar un cambio, nombra la causa: sin work tree de git, sin rama base utilizable, más documentos de los que cabe leer a la vez, una funcionalidad que no está en el worktree, un `.spectorque.json` no válido, carpetas anidadas a demasiada profundidad o un documento de más de 1 MB. El análisis del workbench compara una evaluación solo con otra anterior de los mismos documentos, y cada fila de **Evolución** nombra el alcance que leyó.

**Dónde está publicado:** [npm](https://www.npmjs.com/package/spectorque) (los cinco paquetes), [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque), [Open VSX](https://open-vsx.org/extension/jayanez/spectorque), el registro MCP, el [directorio de Claude](https://claude.ai/directory/spectorque) (el servidor MCP alojado), los catálogos de Claude Code y Codex de este repositorio y la [release 0.6.1 de GitHub](https://github.com/jayanez/spec-torque/releases/tag/v0.6.1). Pi ya tiene una [ficha para el paquete](https://pi.dev/packages/pi-spectorque). La ficha de la galería pública de ThinkRail está pendiente.

**Spec Kit:** la release de GitHub incluye `spectorque-speckit-0.6.1.zip`, una extensión local para revisar un proyecto de Spec Kit con tu agente. Instalación y estado en su [guía](../integrations/speckit/README.md#instalación-local).

Los recursos de cada versión para instalaciones sin conexión y la política de versiones están en [releases](releases.md). Desde el código fuente, con Node.js 22.20 o superior, ejecuta `npm ci --ignore-scripts` y `npm run build`, después `node dist/cli.js serve --root /ruta/absoluta/a/tu/proyecto`, y abre la dirección local mostrada.

## Uso

**Fuentes** permite elegir qué se lee: el repositorio local, la carpeta de un proyecto, archivos, un borrador pegado, un snapshot de Lifecycle guardado, un repositorio público de GitHub o un ejemplo. En el Workbench independiente también puedes conectar Azure Boards, Jira Cloud o un proyecto personal de GitHub Projects para consultar sus elementos en modo de solo lectura. Esas capturas son evidencia aparte: no se puntúan ni se escribe nada en el proveedor. Se pueden buscar y filtrar, e indican qué no se ha leído y por qué. Consulta la [guía de proveedores](workbench-providers.es.md). El Workbench que abren Claude Code, Codex, OpenCode o VS Code no acepta estas conexiones.

1. Prueba una muestra, crea una spec con el asistente o importa tus documentos. Con el asistente en español, la spec, el plan y las tareas generados están en español (#165), salvo lo que leen las herramientas: el marcador `[NEEDS CLARIFICATION: …]` de Spec Kit se mantiene en inglés porque Spec Kit y otras herramientas lo buscan con ese texto (la pregunta dentro del marcador sí está en español), igual que `Schema: spectorque-1` y los identificadores `FR-` y `T-`.

   **Redactar sobre una funcionalidad existente (#191).** `spectorque create --answers respuestas.json --feature <id> [--apply]` (en MCP, `create_specs` con `feature`; en el workbench, la casilla del primer paso con un workspace local y una funcionalidad seleccionada) crea el borrador en una carpeta hermana nueva con la convención de esa funcionalidad: la familia de IDs que más usa (`FR-`, `REQ-`, `RF-`…), numerada a continuación del ID más alto cuando el repositorio numera de forma global (`FR-191` tras `FR-190`) o desde 1 cuando cada funcionalidad repite sus IDs; criterios `SC-` si el repositorio los numera; tareas `T001` si las usa; y el siguiente prefijo `NNN-` si las carpetas hermanas lo llevan. Un comportamiento que empieza con un ID lo conserva, y una referencia a un ID que define otra funcionalidad numerada se escribe `SPEC-<n>/<ID>`, de modo que se resuelve en lugar de quedar indefinida. Nunca sobrescribe: rechaza una funcionalidad desconocida, una estructura que no sea de Spec Kit ni genérica y una carpeta que ya contiene documentos. Cada línea (o cada elemento de una lista) de comportamiento es un requisito. Las preguntas de la plantilla se marcan como `[NEEDS CLARIFICATION: Pregunta de la plantilla: …]`, aparte de las preguntas propias, que el campo opcional `questions` («¿Qué preguntas siguen abiertas?») lista primero en Decisiones pendientes; si declaras una, el borrador ya no dice que no hay decisiones pendientes.
2. Revisa las prácticas, sus evidencias y las decisiones pendientes. El recuento solo incluye marcadores reconocidos (`NEEDS CLARIFICATION`, `PENDIENTE DE ACLARAR` y los marcadores y encabezados que el proyecto declara en `.spectorque.json`, `specs.decisions`): un cero no significa que no quede ninguna decisión abierta. Selecciona una funcionalidad cuando haya varias.
3. Selecciona un hallazgo. Propón una redacción o solicita una aclaración. El modelo del agente puede preparar la propuesta; un proveedor adicional es opcional.
4. Revisa la diferencia antes de aceptar. Las cifras, obligaciones e identificadores existentes se conservan y los cambios concurrentes se rechazan.
5. Exporta los documentos y el informe. Con el banco de trabajo en español, los hallazgos, los motivos y las sugerencias se muestran en español; la evaluación JSON exportada sigue en inglés, que es el registro canónico. En la terminal, `spectorque report --language es` genera el informe Markdown en español. La edición directa y el historial viven en memoria durante la sesión. Guarda o exporta antes de cerrar.

**Idioma de los hosts.** Cada host muestra el texto del motor (resumen, tarjeta del hallazgo, su texto y su corrección, etiquetas de alcance, filtros, etiquetas de la propuesta y la nota final) en español cuando el idioma del usuario es el español, y en inglés en otro caso (#166). Solo cambia la presentación: las evaluaciones, `--json`, las exportaciones y MCP siguen en inglés, el registro canónico. Cuenta como español una etiqueta de idioma (`es`, `es-MX`, `es_ES.UTF-8`) o los nombres `spanish` y `español`. VS Code usa `vscode.env.language` y abre el workbench con `?lang=es`, en la pestaña y con **Open in browser**. El panel de Claude Code lee `SPECTORQUE_LANGUAGE`, luego el ajuste `language` de Claude Code (por ejemplo `"spanish"`) y después `LC_ALL`, `LC_MESSAGES` y `LANG`; un `language` con otro idioma mantiene el inglés aunque `LANG` sea español, y si no puede leer una señal lo indica en una línea atenuada. OpenCode y Pi no exponen un idioma: leen `SPECTORQUE_LANGUAGE`, `LC_ALL`, `LC_MESSAGES`, `LANG` y por último el `Intl` del runtime (en OpenCode, Bun responde siempre `en-US`). Codex sigue el idioma del visor, como antes. Los controles y mensajes propios de cada host y los identificadores de severidad (`warning`) siguen en inglés. Las pruebas con hosts simulados cubren la elección; la aceptación interactiva en cada host está pendiente. [Detalle](integrations.md#host-language)

**Confirmación humana (#216).** Una persona verifica en el workbench lo que ninguna comprobación automática puede: abre **40 prácticas**, elige una práctica con señal y sin verificación automática, marca las líneas de evidencia que revisó, escribe su nombre y pulsa **Confirmar**. La confirmación se guarda en el árbol de trabajo (`.spectorque/confirmations.json`, versionada y validada al leerla) con el texto citado, quién, cuándo, la revisión de la evaluación y el hash de cada documento citado; la evaluación canónica nunca la contiene. Cuenta como verificación solo cuando todas las prácticas de su dimensión ya tienen señal, y deja de contar (queda obsoleta, y el workbench pide confirmar de nuevo) en cuanto cambia un documento citado. Los informes y los hosts muestran el crédito automático y el confirmado por separado, por ejemplo `21,3/30 (automático 20,9 · +0,4 confirmado)`, con un cuarto segmento `▤` en las barras; el informe Markdown (`spectorque report`, MCP `export_report`, la descarga del workbench) tiene una sección **Confirmaciones** con quién confirmó, contra qué revisión y cuáles están obsoletas, y `spectorque credit --json` devuelve los mismos datos. Una confirmación es un acto de una persona, nunca de un modelo, y no prueba que la especificación sea correcta. Detalle: [rúbrica](rubric.md#human-confirmation-of-practices).

**Qué cambió desde una revisión.** `spectorque changes --base <rev> [--feature id | --path prefijo…] [--json]` (en MCP, `verify_changes`) compara un alcance del árbol de trabajo con el merge-base de `HEAD` y `<rev>`. Lista las definiciones de requisitos y tareas que cambiaron (`FR-`, `NFR-`, `REQ-`, `SC-`, `T`), cada línea sin cambios que aún cita una de ellas como comprobación de sí o no, y los hallazgos que aparecieron o desaparecieron. Solo comprueba citas textuales y no juzga nada; la salida lo dice siempre. Los rangos en español (`SC-001 a SC-003`) cuentan igual que en inglés. Sin alcance, lee el árbol de trabajo entero cuando cabe en una lectura. Un conflicto entre obligaciones que solo se movió de línea no aparece como resuelto ni como nuevo, y el informe nunca descarga objetos de un clon parcial: si falta uno, lo dice. El descubrimiento no sigue enlaces simbólicos, tampoco en una carpeta superior que lleve fuera de la raíz, ni rutas de git con una barra invertida literal. [Cómo funciona](architecture.md#change-report)

Las puntuaciones son una ayuda heurística: no certifican la corrección de la spec ni predicen defectos. Con la rúbrica `epic-heuristic-2`, cada dimensión puntúa de 0 a 2 la proporción de prácticas con señal (parcial o cubierta) y, cuando todas tienen señal, 2 más la proporción verificada (cubierta por una comprobación determinista en cada unidad), hasta 3, con un decimal; cada host la dibuja como una barra segmentada (señal, verificada, falta). La escala llega a 30, pero solo once prácticas pueden quedar «cubiertas» (E1.2, E1.4, E2.1, I1.2, I2.2 y, desde el motor 0.1.32, C1.3 y C2.3, las dos direcciones de la trazabilidad, y, desde el motor 0.1.33, C2.2, la organización de las tareas, y, desde el motor 0.1.34, I1.1, la estructura estándar de los documentos, y, desde el motor 0.1.35, C1.1, la especificación del comportamiento, y, desde el motor 0.1.36, C2.1, el contexto técnico del plan) y las demás llegan como mucho a «parcial», así que el máximo alcanzable con el alcance completo es **23,1/30** ([motivo](rubric.md#scoring-and-the-reachable-maximum)). El informe y los resúmenes lo muestran junto a la puntuación, y marcar prácticas como no aplicables lo cambia. Con `--min`, elige un valor igual o inferior a 23,1, por ejemplo `--min 18`. «Desconocido» indica evidencia insuficiente; «no aplicable» requiere justificación. Consulta [el estado real de las integraciones](compatibility.md) y [su instalación](integrations.md).

## Secuencia de revisión con modelo

La skill `spec-review` recomienda esta secuencia cuando un modelo revisa un conjunto de specs y sus correcciones. Es una recomendación sin una evaluación controlada que la respalde. Cada corrección y cada commit requieren la aprobación del usuario, como en `spec-refine`.

1. Ejecuta el motor y corrige los problemas reales que señale antes de cualquier revisión con modelo.
2. Haz commit del texto, anota el commit, guarda la salida del motor de cada funcionalidad en ese commit y ejecuta una revisión completa con dos enfoques en paralelo, sin que ninguno vea la salida del otro:
   - Adversarial: contradicciones, frases normativas ambiguas y cifras recalculadas desde sus fuentes.
   - Contrafáctico: contrasta el texto con los fallos anteriores y con cada opción de cada decisión abierta.

   Conserva un hallazgo cuando lo señalen ambos enfoques o cuando una comprobación con contexto nuevo, que solo recibe el hallazgo y el texto, no pueda refutarlo. Esa comprobación solo descarta hallazgos; nunca los añade. Si el host no puede usar contextos separados, indica que la revisión usó uno solo.
3. Aplica en una sola pasada los hallazgos conservados, salvo los que son solo informativos.
4. Verifica contra el commit anotado y mantenlo en el historial (sin `amend` ni `rebase`) hasta terminar la verificación, para que el merge-base que resuelve el informe sea ese commit:
   - Obtén el informe de cambios: MCP `verify_changes` con `base` igual al commit, o el CLI `spectorque changes --base <commit> --json`. Sin alcance lee todo el árbol de trabajo; con `feature` o `paths` (`--feature`, `--path`) verifica una funcionalidad. Lee el árbol de trabajo en disco, con los cambios sin commit (`head.uncommitted`), y no llama a ningún modelo.
   - `findings.added`: corrige cada uno. `findings.removed`: confirma que cada uno debía desaparecer. Los hallazgos se emparejan por código, parámetros, ruta y texto de la línea, así que uno que solo se movió no aparece en ninguna lista; los de un archivo renombrado aparecen como eliminados y añadidos.
   - `definitions`: las definiciones `FR-`, `NFR-`, `REQ-`, `SC-` y `T` añadidas, eliminadas o modificadas, con su texto en la base y en el árbol de trabajo.
   - `checks`: cada línea sin cambios que cita un ID cambiado, directamente, con un rango o con `SPEC-<n>`. Haz una pregunta de sí o no por línea: ¿sigue siendo cierta?
   - `outOfScope`: líneas sin cambios que citan, con `SPEC-<n>`, una funcionalidad cambiada que el informe no leyó. Repite el informe con esa funcionalidad en el alcance o responde la línea a mano. No la descartes nunca.
   - El informe solo comprueba citas textuales de esas familias de ID. Lee `git diff <commit>` y los archivos nuevos sin seguimiento y, para cada otra definición cambiada o eliminada (un umbral, un término definido), busca en el árbol de trabajo las líneas sin cambios que la citan y haz la misma pregunta.
   - Indica los límites del informe con el resultado: cita su campo `limit`. Si dice que solo se leyeron las funcionalidades cambiadas (un lado tiene más de 500 documentos), indica que las citas `SPEC-<n>` de ellas desde funcionalidades sin cambios no se verificaron. Si nombra una funcionalidad que `paths` selecciona solo en parte, indica que sus otros documentos no se leyeron. Si el informe falla por el límite de 500 documentos o de 1 MB, reduce el alcance con `feature`; nunca subas ni esquives el límite. Presenta `lines` como la proporción que queda por revisar, nunca como una puntuación.
   - Si no hay `verify_changes` ni `spectorque changes`, obtén las funcionalidades tocadas con el CLI `spectorque features --changed --base <commit>`, o con MCP `discover_specs` con `changed` y `base` y sin `index`; analiza cada una con `feature`, compara sus hallazgos con la salida guardada por práctica y texto de la línea, y busca a mano las citas de cada definición cambiada. Indica que la verificación fue manual.

   Si alguna respuesta es negativa, haz commit del texto actual, corrige las líneas que fallan y repite este paso con ese commit como base. Termina cuando todas las respuestas sean afirmativas.
5. Repite la revisión completa solo cuando una corrección cambie una regla de decisión, un umbral, el conjunto de decisiones abiertas o el orden de las tareas.
6. No uses nunca la puntuación como señal de aceptación: con `epic-heuristic-2` el total automático más alto con alcance completo es 23,1/30 (`summary.reachable`), así que lee el total frente a ese máximo; solo la confirmación de una persona en el workbench puede sumar más.

## Skills portables

`spec-author`, `spec-review` y `spec-refine` (en [`skills/`](../skills)) siguen la [especificación Agent Skills](https://agentskills.io/specification) y funcionan en cualquier agente con skills. Cada `description` incluye una petición de ejemplo en español y otra en inglés. Cada `compatibility` separa lo que funciona con documentos que aportas, sin instalar nada, de lo que requiere la instalación de SpecTorque (Node.js 22.20+).

| Skill | Con tus documentos, sin instalación | Requiere la instalación de SpecTorque |
|---|---|---|
| `spec-author` | Redacta spec, plan y tareas en la conversación a partir de un resumen, notas o documentos. Lo no confirmado queda como pregunta abierta. | El constructor guiado (`create_specs`, `spectorque create`): redacta sobre una funcionalidad existente con sus familias de ID y la siguiente carpeta. |
| `spec-review` | Revisión cualitativa del texto aportado, con cita o línea. No informa puntuaciones del motor. | La revisión del motor con sus cuarenta prácticas, los ámbitos (funcionalidad, carpeta, `--changed`, `--all`) y la verificación de cambios. |
| `spec-refine` | Antes y después de un fragmento aportado, indicado como comparación del asistente sin validación del motor. | Hallazgos, hashes de origen, validación de propuestas (`propose_refinement`) y ediciones protegidas desde el panel o el workbench. |

Instala desde el repositorio con el CLI de skills:

```bash
npx skills add jayanez/spec-torque --skill spec-author spec-review spec-refine
```

Sin `--skill`, el CLI muestra además `typescript-design-patterns`, una skill de contribución que no forma parte de SpecTorque. La verificación aislada (con `DISABLE_TELEMETRY=1`), el estado de cada listado y las entradas preparadas para FindSkills están en [Skills portables: instalación y listados](skills-directories.md) (en inglés). El envío, la indexación y la revisión externas están pendientes y no se dan por hechos.

## Cómo funciona el motor

Un único motor determinista en TypeScript da servicio al CLI, al servidor MCP, al banco de trabajo y a todos los hosts. Descubre los documentos del worktree sin leerlos (las plantillas de `.specify/` y `.kittify/` y los comandos `speckit.*.md` de Spec Kit no cuentan) y lee solo el alcance elegido; clasifica cada archivo (spec, plan, tareas, instrucciones o contexto, como `quickstart.md`, las `checklists/` y `research.md` de Spec Kit; desde el motor 0.1.26 lee con la funcionalidad su `research.md`, cuyas líneas nunca son requisitos ni decisiones pendientes, y los documentos de `contracts/`, que son documentos de plan sea cual sea su nombre: cuentan para las prácticas de plan, como C2.4, y nunca para las proporciones de la especificación, como E1.2); desde el motor 0.1.27 (#176) lee como especificación todo Markdown bajo una carpeta `specs/` fuera de los formatos conocidos, o bajo una carpeta que `.spectorque.json` declara en `specs.folders`, agrupado por la primera entrada debajo (`docs/specs/plataforma/limites.md` pertenece a `docs/specs/plataforma`; `README.md` e `index.md` son contexto); un `spec.md` suelto fuera de `specs/<NNN-nombre>/` o `.specify/` ya no se etiqueta como Spec Kit; las líneas de `AGENTS.md`, `CLAUDE.md` y los demás archivos de instrucciones son solo contexto, así que nunca reciben hallazgos; y los archivos de `commands/` de los presets y extensiones de Spec Kit no cuentan; una ruta pedida sin ningún documento analizado lo indica con un error que dice por qué (no existe, no hay ningún Markdown listado o sus Markdown no son candidatos, con la regla) en lugar de leer solo las instrucciones, y las rutas se informan siempre relativas al repositorio, también con `analyze <carpeta>` y `analyze <archivo>` dentro de un work tree de git, donde la carpeta acota las opciones de alcance (`--path` y `--feature` relativos a ella, también un identificador relativo al repositorio dentro de ella, y `--changed` dentro de ella); reconoce palabras normativas completas en inglés y español; cuenta un identificador como requisito solo en posición de definición (`FR-`, `NFR-`, `REQ-`, `R-` y, desde el motor 0.1.25, `RF-` y `RNF-`); desde el motor 0.1.28, una línea de especificación que define un `RF-`/`RNF-` en posición de definición seguido de texto (`- RF-001: El sistema guarda registros.`) es una línea de requisito aunque no tenga modal, como su gemela `FR-`, y una línea que solo lo menciona (`Ver RF-001`), una fila de tabla o una lista de IDs no lo es (límite registrado: `FR-` cuenta también por mención); resuelve referencias dentro del espacio de nombres de la funcionalidad y, desde el motor 0.1.29 (#189), cuando una referencia no se define en el alcance analizado pero sí en otra especificación activa del work tree, la informa como definida fuera del alcance, con su ubicación, en lugar de sin definición, sin ampliar el alcance puntuado; desde el motor 0.1.30 (#173), un rango citado en una línea de plan o tareas (`REQ-001-REQ-004`, `RF-001 a RF-004`) cita todos los identificadores que cubre, con un máximo de 200 por línea, y un rango mal formado, invertido o demasiado grande se lee como antes; evalúa las 40 prácticas con evidencia exacta de ruta, línea y texto; y puntúa diez dimensiones de 0 a 3, con un decimal y, desde el motor 0.1.31, por niveles más verificación (rúbrica `epic-heuristic-2`, #172), sin total mientras alguna sea desconocida; desde el motor 0.1.32 (#217), C2.3 queda cubierta cuando cada tarea (un elemento de lista con casilla) cita un requisito que se resuelve, y C1.3 cuando cada requisito que define la especificación aparece en una tarea, sin que la notación de las familias reconocidas (`FR-`/`RF-`) decida el crédito, y (desde el motor 0.1.38, H366) ninguna línea de requisito ni encabezado de la especificación lleva, en su posición de definición, un identificador fuera de esas familias (`PERF-1:`), que el motivo de C1.3 nombra entonces; un identificador reconocido tras un espacio de nombres (`VPC-REQ-01`, `SRS-RF-01`) cuenta como reconocido. Esto incluye líneas de decisión abierta, supuestos, riesgos o nombres de estándares encabezados por un identificador así; desde el motor 0.1.39 (H366a), el modal también puede estar en una de las líneas de continuación con sangría que siguen directamente a la línea del identificador, pero no se lee en una continuación sin sangría, en un elemento anidado ni tras una línea en blanco; desde el motor 0.1.40 (#429, H429), un criterio de éxito de Spec Kit (`SC-` y dígitos) con un modal normativo (`SC-001: … debe …`) es un requisito que alguna tarea debe citar, y mientras ninguna lo cite el motivo de C1.3 lo nombra, mientras que uno sin modal, o un encabezado sin modal en su propia línea, ni cuenta ni bloquea; desde el motor 0.1.41 (#367, H367), en una funcionalidad bajo `.kiro/specs/` cada criterio de aceptación numerado de `requirements.md` (`Requisito 1`, `Criterios de aceptación`; `2.` es el criterio `1.2`) es un requisito, y una anotación `_Requirements: 1.2, 1.3_` (o `_Requisitos:`) de `tasks.md` lo cita para la tarea con casilla a la que pertenece. Ahí ambas prácticas pueden bajar además de subir: C1.3 no queda cubierta mientras algún criterio no lo cite ninguna tarea o no se hayan podido leer por completo los criterios de un requisito, y ni C1.3 ni C2.3 mientras una parte de una anotación no resuelva a un solo criterio o no pertenezca a ninguna tarea; los motivos los cuentan y nombran (`reason.uncited-kiro-criteria`, `reason.unread-kiro-criteria` y `reason.unresolved-kiro-references`), y donde antes las dos prácticas faltaban, es frecuente que queden parciales y no cubiertas: C2.3 mientras alguna tarea con casilla no tenga cita, y C1.3 mientras se dé alguno de los casos anteriores; desde el motor 0.1.33 (#217), C2.2 queda cubierta cuando cada elemento de primer nivel de los documentos de tareas es una tarea con casilla, e I1.1 cuando cada documento de trabajo (especificación, plan o tareas) abre con un título de nivel 1, tiene secciones de nivel 2 o 3 y no salta niveles. Las propuestas cambian una línea, conservan identificadores, cantidades, obligaciones y cláusulas negativas, y solo se escriben tras una aprobación explícita. Desde el motor 0.1.37 (#188), un proyecto declara en `.spectorque.json` (`specs.decisions`: `markers` y `headings`) sus propias convenciones de decisión abierta: una línea que empieza con un marcador (`OD-`, «Pendiente del responsable») o que está bajo un encabezado listado cuenta como decisión pendiente, no es una línea de requisito (I1.2 y las demás reglas de requisitos la omiten) y es evidencia de E1.1 y P2.5 (un encabezado como `## Decisiones pendientes` sigue siendo evidencia sobre ellas); el recuento de decisiones se presenta en todas las superficies como «marcadores de decisión reconocidos» y solo incluye `NEEDS CLARIFICATION`, `PENDIENTE DE ACLARAR` y esos marcadores y encabezados, de modo que un cero no demuestra que no quede ninguna decisión abierta ([marcadores de decisión](architecture.md#decision-markers)). Motor 0.1.41, rúbrica `epic-heuristic-2`. [Arquitectura](architecture.md#engine-pipeline)

## Fundamento científico

EPIC reúne 40 prácticas en diez dimensiones a partir de un estudio de 114 repositorios de código abierto y la evaluación de 15 profesionales. SpecTorque usa ese marco para revisar especificaciones, planes y tareas con evidencias en inglés y español. [Estudio EPIC](https://arxiv.org/abs/2610.07534)

Un predicado de observabilidad de resultados para E3.1 está preregistrado y medido sin modelos en [precision-h218](precision-h218.md#resumen-en-español) (fase A; las etiquetas ciegas esperan autorización).

Desde el motor 0.1.9, cada cambio de detección sigue una reproducción preregistrada frente a un comparador congelado y el corpus EN/ES antes de publicarse. [Método de precisión](research.md#precision-method)

La preinscripción de la admisión de requisitos por bloques (#52, H52d) está en [docs/precision-h52d.md](precision-h52d.md) (en inglés, como los demás registros de precisión). Declara el límite de revisores de la misma familia de modelos, las puertas con mellizos EN/ES y mínimos de potencia en español, y que las etiquetas ciegas necesitan autorización del propietario: no se ha ejecutado ninguna.

La precisión permite comprobar una obligación. Si una reserva debe confirmarse «rápido», queda por decidir qué tiempo de respuesta se acepta y en qué condiciones. La selectividad consiste en preguntar por decisiones que cambian la implementación o la aceptación. Los estudios de aclaración con agentes evalúan esa capacidad en tareas concretas. El efecto de SpecTorque sobre los defectos de implementación sigue pendiente de evaluación. [Fundamento y límites](research.md) · [Corpus EN/ES](format-corpus.md)

## Entorno y verificación reproducible

Para desarrollar y verificar usa Node 22.20.0, fijado en `.nvmrc`. `npm run check` comprueba el ejecutable efectivo. Instala los navegadores dentro del proyecto con `npm run browsers:install` y ejecuta `npm run test:browser`; conserva los fallos y límites en el informe, sin convertirlos en aceptación.

`npm run prepare:codex -- es` crea un proyecto desechable en `.spec-torque/codex-es`, con MCP y las skills compartidas. No sobrescribe un proyecto existente ni modifica tu perfil global. Ábrelo en Codex y verifica la conexión. Exporta los cambios que quieras conservar antes de borrar esa carpeta.

`npm run qualify:codex` verifica el app-server real y el panel común sin iniciar un turno de modelo. Para VS Code, genera el VSIX con `npm run package:vscode` y configura `VSCODE_EXECUTABLE` antes de ejecutar `npm run test:vscode` y su variante `-- --restricted`. Se utilizan perfiles aislados. Consulta [los pasos, resultados y límites](qualification.md).

Los refinamientos conservan literalmente las cláusulas negativas detectadas, salvo espacios. Reformular una prohibición o exclusión exige una decisión explícita; el rechazo conservador no significa que el sistema comprenda toda la semántica del texto.

Desde #175 la guarda acepta, además, cuatro cambios que no alteran el sentido: repetir una referencia `#<n>` (`#1001`) o repetir literalmente una declaración con modal que la línea ya tenía (sujeto incluido; cualquier otra repetición se rechaza nombrando la cláusula, como `DEBE registrar.` → `DEBE registrar. El usuario DEBE borrar sus datos.`); el texto de una pregunta `[NEEDS CLARIFICATION: …]`, salvo sus identificadores; una etiqueta con dígitos como `C2` (una existente se conserva); y dividir una frase en `; a` → `. A` o `, y el registro DEBE …` → `. El registro DEBE …` cuando la frase nueva tiene su propio modal. Los destinos de enlaces e imágenes Markdown (`](…)`) no se comparan; el texto del enlace sí. Una línea sin identificador puede recibir uno nuevo (`REQ-033: …`) si ninguna otra línea del documento lo define, y una línea puede citar un identificador que otra línea del documento define; una línea que define un identificador lo conserva en esa posición; cualquier otro cambio de identificador se rechaza. «Documento» es el archivo refinado: un identificador definido solo en otro archivo de la funcionalidad no cuenta. Cada rechazo nombra el elemento o la cláusula que lo provocó, por ejemplo `Conserva los identificadores existentes: se añadió REQ-033.` [Arquitectura](architecture.md#preservation-guard)

## Visor de Codex Desktop

Genera el ZIP con `npm run check`, `npm run package:integrations` y `npm run package:codex`. `npm run verify:codex-package` comprueba el paquete fuera del checkout. Instala el ZIP desde un marketplace local. Abre el worktree local y confía en la carpeta. En un chat local, escribe `$` y elige **Spectorque: Spec Setup** (`$spec-setup`). Confirma la raíz que se muestra, revisa el bloque MCP y autoriza la escritura protegida en `.codex/config.toml` cuando se te pida. Abre un chat local nuevo en el mismo worktree y elige `$spec-view`. Después de actualizar el plugin o Node, vuelve a ejecutar `$spec-setup` para reparar las rutas si hace falta.

El ZIP separado para el directorio público de OpenAI contiene las tres skills canónicas y declara el [servidor MCP alojado](connect.md) (`https://mcp.spectorque.dev/mcp`, sin autenticación); no lleva visor, referencias a apps ni hooks, y trabaja con los documentos que proporcione la persona usuaria. Se genera con `npm run package:codex-skills` y se comprueba con `npm run verify:codex-skills`, que lee el archivo final. El envío, la revisión del proveedor y la publicación son pasos aparte, todavía no observados. [Candidatos para directorios](directory-candidates.md#openai-plugin-directory-zip-skills-and-hosted-mcp-server)

Si acabas de configurar el worktree y `open_spectorque` no aparece en ese chat, abre un chat local nuevo en el mismo worktree. Si el menú `$` muestra entradas idénticas, comprueba en **Plugins** qué copias de SpecTorque están habilitadas y deja activa la que quieras usar. [Prueba nativa en Desktop](codex-desktop-probe.md#native-onboarding-2026-11-28-issue-117)

Para configurar la acción de entorno, usa el bloque que muestra la skill o que imprime `setup-workspace.mjs`. Incorpóralo a `.codex/environments/environment.toml` conservando las demás acciones y el script de setup. Si el archivo aún no existe, el script imprime su contenido completo. En Windows imprime el comando para terminal. La configuración manual del MCP usa el mismo script y el bloque que imprime. Vincula cada worktree por separado. Para retirar la integración, detén el workbench, elimina los bloques de SpecTorque y desinstala el plugin o marketplace de prueba. [Guía del paquete](../integrations/codex/README.md)

Abre un solo workbench por worktree. Si ya hay uno activo, reutilízalo o detenlo antes de cambiar de vía.

| Vía | Abrir | Detener |
| --- | --- | --- |
| **Acción de entorno**, recomendada en perfiles con aprobación | Pulsa **⌘K**, busca **Open SpecTorque workbench** y elige **Run: Open SpecTorque workbench** en **Project**. Pulsa la URL del terminal integrado. No consume un turno de modelo. | **Ctrl+C** en el terminal de la acción, cerrar su pestaña o archivar el chat. |
| **Skill opcional**, cómoda con **Full access** | Invoca `$spec-workbench`. Consume un turno y puede abrir el navegador integrado con `@Browser`. Con **Ask for approval**, Desktop puede pedir **Allow once**. Si ya hay un workbench para ese worktree, pregunta si quieres reutilizarlo. | Si lo abrió la skill, verifica el comando y el worktree con `ps -p <PID> -o command=` y ejecuta `kill -TERM <PID>`. Si lo reutilizaste, sigue la parada de su vía original. |

En la versión probada, la acción no abrió la página sola ni mostró un botón en la cabecera. Cambiar de chat dejó el servidor activo. Queda sin verificar el cierre de la ventana con el servidor en marcha. [Cualificación de Desktop](codex-desktop-probe.md#workbench-launch-in-codex-desktop-2026-11-28-issue-116)

Las dos vías abren `/`. Para el visor en línea, `$spec-view` o `open_spectorque` inicia un turno con el proveedor configurado. Sus enlaces `?review=1` y `?export=1` siguen usando los datos copiados desde el visor. Los datos de revisión requieren aprobación explícita y se rechazan si cambió la revisión. [Guía de revisión y exportación](../integrations/codex/README.md#review-and-export)

### Vinculación de la raíz en Codex (#117)

La [reevaluación de la Vía A](codex-binding.md) (el servidor toma su raíz del host cuando falta `SPECTORQUE_ROOT`) se hizo en modo headless con Codex CLI 0.174.0 y 0.170.0, con un servidor sonda y un proveedor de modelo local simulado (sin inferencia ni credenciales). **Decisión: se mantiene la Vía B** (`$spec-setup` escribe el MCP del proyecto) y `integrations/codex/server.ts` sigue tomando la raíz solo de `SPECTORQUE_ROOT`. Un servidor registrado sin `cwd` (`.mcp.json` heredado de plugin o configuración de proyecto) recibió el directorio del chat en 108 de 108 llamadas, pero es un valor de respaldo no documentado: el formato portable (`mcp.json`) usa el directorio del plugin, el host no anuncia roots MCP, `workspaces` de los metadatos del turno llegó vacío en 63 de 75 llamadas (0.170.0) y 30 de 75 (0.174.0), y `codex/sandbox-state` es una capacidad experimental documentada solo en el repositorio del host. Un servidor de plugin también arranca en carpetas no confiables, mientras que la configuración del proyecto no se carga sin confianza: la vía B conserva esa decisión del usuario.

Endurecimiento: si un `.codex/config.toml` de otro checkout (confirmado en git o copiado) llega a un worktree vinculado, el servidor leería el otro checkout en silencio. El servidor ahora pide al host el directorio del chat y, si el host sitúa el chat en otro árbol de trabajo, `open_spectorque` abre el visor del árbol vinculado y añade un aviso, sin rutas, que indica ejecutar `$spec-setup` en este worktree y abrir un chat nuevo. El aviso solo informa: nunca elige la raíz ni escribe. Un host que no envía nada no cambia el resultado.

Observación pendiente, a cargo del propietario, en Codex Desktop (actualización del plugin y reparación): instala 0.3.1 y ejecuta `$spec-setup`; actualiza el plugin sin tocar `.codex/config.toml`; en un chat local nuevo, `$spec-setup` debe informar `stale`; aprueba la escritura protegida; otra ejecución debe informar `configured` sin pedir escritura; en un chat nuevo, `$spec-view` muestra el worktree. `npm run format:codex-update-evidence -- --previous … --current … --desktop-build … --bundled-codex … --os … --status-after-update stale --write-approved yes --status-after-repair configured --new-chat-view yes` calcula el SHA-256 de ambos ZIP y formatea el registro; no publica nada. Pasos completos: [guía en inglés](codex-binding.md#owner-run-codex-desktop-update-and-repair-observation).

## Continuación en otros clientes

Consulta los [recorridos de Claude, OpenCode y Pi](host-common-qualification.md).

En Claude Code, genera el paquete con `npm run package:claude`, que antes
recompila el motor y los runtimes de los hosts; el script imprime el SHA-256 del ZIP determinista.
`npm run verify:claude-package` comprueba el ZIP (o una carpeta extraída): que incluya el icono, las skills, el motor del servidor MCP, el módulo de hooks con lo que importa y el workbench, y, si `claude` está instalado, ejecuta `claude plugin validate --profile directory --strict`. El envío al directorio de Anthropic y su revisión no están observados todavía. Para una instalación sin marketplace, cárgalo en tu proyecto con `claude --plugin-dir /ruta/absoluta/spectorque-claude-<versión>.zip`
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
skills, y llama a las ocho herramientas MCP en EN/ES sin escribir archivos. El uso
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

Las operaciones de aplicar, deshacer y guardar bloquean temporalmente las mutaciones; las respuestas tardías no sustituyen el documento activo. Las propuestas modifican una sola línea y conservan exactamente los identificadores existentes. Los cuerpos HTTP superiores a 6 MB se rechazan con 413. La detección de contradicciones sigue siendo acotada, no semántica general.

Consulta [las fases, evidencias y condiciones de parada](corrective-gates.md). G5 no se cierra hasta disponer de la revisión independiente final y de los resultados técnicos de la revisión concreta; las aceptaciones de los cuatro agentes siguen siendo independientes.

## Reconocimiento normativo EN/ES

Desde el motor 0.1.1, SpecTorque reconoce palabras normativas completas, incluidas `DEBEN`, `DEBERÁ`,
`DEBERÁN`, `DEBERÍA`, `DEBERÍAN` y `PUEDEN`, con o sin identificador de requisito.
Conserva la diferencia entre obligación, recomendación y permiso. Los nuevos casos
reconocidos pueden cambiar los hallazgos y sus evidencias; no cambia la política de
puntuación ni convierte desconocidos en resultados aprobados. Desde el motor 0.1.24, E2.1 (obligaciones
independientes) también lee `DEBEN`, `DEBERÁ` y `DEBERÁN`, pero solo en líneas con dos o más modales
obligatorios: `El sistema DEBERÁ registrar el pedido y DEBERÁ enviar un correo.` recibe el hallazgo de su
gemela en inglés, mientras `Los administradores y los auditores DEBEN poder consultar el historial.` no
(su gemela en inglés sí); la conjunción `e` no cuenta. Consulta los
[ejemplos y límites](normative-recognition.md). La ampliación y revisión agéntica del corpus se completaron en [#2](https://github.com/jayanez/spec-torque/issues/2). La calibración humana sigue pendiente.

## Barrido de canales

El [barrido de canales](releases.md#channels-sweep) comprueba, solo con lectura, dónde está listada cada versión: npm (los cinco paquetes), el registro MCP, las releases de GitHub, VS Code Marketplace y Open VSX. Se ejecuta cada día, a demanda (*Actions → channels sweep → Run workflow*) y en los pull requests que lo modifican. No publica, no mueve etiquetas, no comenta en issues, solo tiene `contents: read` y no usa secretos. En la salida del job aparece una tabla por canal y el artefacto `channels-sweep` guarda los mismos datos en JSON.

Cada canal termina en uno de cuatro estados: `ok` (respuesta leída), `absent` (el registro responde, con un cuerpo JSON, que el paquete, servidor o extensión no existe), `unreachable` (no llegó una respuesta utilizable: error de red, tiempo agotado, HTTP 5xx o 429 tras tres intentos, u otro estado como 403) y `unexpected` (llegó una respuesta con un formato que el barrido no lee o que se contradice, por ejemplo una página HTML con 404 o los cinco paquetes de npm con 404). Un canal `unreachable` o `unexpected` hace fallar la ejecución con código 2 después de escribir el resumen, así que una caída nunca pasa en silencio. Las diferencias entre canales (por ejemplo, que `latest` de npm no coincida con la versión del repositorio o que falte la ficha estable en un marketplace) son solo informativas y no hacen fallar la ejecución. Ejecútalo en local con `node scripts/channels-sweep.mts --json sweep.json --summary sweep.md`.

## Corpus de formatos

El [corpus de formatos](format-corpus.md) reúne catorce casos iniciales, 28 conjuntos EN/ES de siete familias y controles de archivos históricos, proyectos anidados e identificadores compartidos. Dos sesiones agénticas independientes etiquetaron la muestra y una tercera resolvió discrepancias. Las etiquetas y los casos `unknown` se conservan con su procedencia. Los resultados describen esa muestra y la calibración humana sigue pendiente.

[Recorrido del piloto y demostración bilingüe](pilot.es.md)
