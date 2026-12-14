# Estado, hoja de ruta e impacto en SpecTorque 0.5

La versión de desarrollo lee los documentos del propio proyecto. No requiere conversión, conexión, modelo ni base de datos de planificación. La versión publicada 0.4 aún carece de estos comandos.

## Prueba un proyecto

Desde la raíz del código fuente, con Node 22.20 o posterior de la serie 22, ejecuta lo siguiente.

```sh
npm ci
npm run build
node dist/cli.js status fixtures/es-draft --language es
node dist/cli.js roadmap fixtures/es-draft --language es
node dist/cli.js impact --base HEAD --language es
node --import tsx scripts/planning-demo.mjs --es
```

La última orden crea siete proyectos temporales a partir de ejemplos originales y los elimina al terminar. Sus fuentes están en [projects.json](../tests/fixtures/planning/projects.json). Los ejemplos son pequeños y sintéticos a propósito.

| Proyecto | Pregunta | Qué comprobar |
|---|---|---|
| Spec Kit | ¿Por qué revisar una reserva verificada? | Una de dos tareas sigue sin marcar. El elemento de pagos que depende de ella queda en espera. |
| Spec Kitty | ¿Qué paquete va después? | La última transición fechada de WP01 es `done`. WP02 declara WP01. |
| OpenSpec | ¿Qué artefacto de planificación falta? | El cambio spec-driven no tiene diseño observado. |
| Kiro | ¿Cuánta evidencia de tareas hay? | Dos casillas, una marcada. El orden por oleadas del IDE se desconoce. |
| BMAD | ¿Quién debe intervenir? | La segunda historia depende de la primera y pide participación humana. |
| ZeeSpec | ¿Bloquea el trabajo el sistema de entrada? | La referencia al inventario es técnica. No impone un orden de trabajo. |
| Markdown | ¿Pueden empezar los pagos antes? | La dependencia explícita pone primero las reservas. El ejemplo dentro de un bloque de código queda excluido. |

## Interfaces

`status` enumera unidades, estados registrados, evidencias documentales, casillas, contradicciones y próximas acciones de revisión. `roadmap` muestra niveles de dependencia documental a partir de prerrequisitos explícitos. Un grupo es una capa topológica, nunca una garantía de que sea seguro trabajar en paralelo. Sin grupos, falta información o no hay trabajo elegible.

`impact --base <revisión>` reutiliza `changes` para recorrer las relaciones desde las definiciones de requisitos y tareas modificadas y desde los archivos de planificación modificados del alcance. El JSON incluye el informe de cambios de origen. Sigue `affected[].via` hasta la primera unidad modificada. Los cambios solo en el código o en un gestor de incidencias externo no inician este informe.

Los tres comandos aceptan una carpeta local, `--feature`, `--path` repetido o `--changed`, además de `--language en|es` y `--json`. Elige un solo alcance. Con `--changed`, `status` y `roadmap` leen las funcionalidades modificadas desde una `--base <revisión>` opcional. `impact` siempre necesita `--base`; con `--changed` lee todo el árbol de trabajo, para encontrar dependientes en otras funcionalidades, y muestra solo las unidades modificadas y afectadas. Las rutas fuera del alcance quedan sin resolver. Cada comando termina con código 0 al imprimir el informe y con 2 cuando no puede producirlo (error de alcance, de base o de entrada).

El JSON es `StatusReportV1`: `schemaVersion` 1.0, `view`, `units`, `groups`, `affected`, el alcance elegido y, en el impacto, el informe de cambios. Sus tipos están en `src/core/types.ts` y su esquema de ejecución, `statusReportSchema`, en `src/node/schemas.ts`. Cada señal y cada problema citan un documento y una línea. La herramienta MCP de solo lectura `spectorque_status` recibe `view`, `feature`, `paths`, `changed`, `base` e `issues` y devuelve el mismo informe. Para leer desde un host usa la exportación `readPlanning(root, view, options)`. La CLI, MCP y el servidor del banco de trabajo la llaman, así que aceptan los mismos alcances.

En el banco de trabajo, abre **Estado y planificación**. **Estado** muestra qué necesita revisión. **Hoja de ruta** muestra el orden según las dependencias declaradas. Las acciones citan su evidencia. Los botones abren la línea citada cuando el editor tiene la misma revisión del documento. Los proyectos guardados se leen del disco al pulsar un botón. Si el servidor no tiene base de comparación, el impacto usa HEAD. En **Importar**, usa **Importar carpeta del proyecto** para conservar las rutas relativas al proyecto y leer los archivos de planificación reconocidos, incluidos los metadatos de Spec Kitty, BMAD y OpenSpec. Una carpeta con solo metadatos de planificación puede mostrar Estado y Hoja de ruta. Los archivos exclusivos de planificación quedan fuera de la evaluación EPIC y de sus exportaciones. **Importar archivos** admite documentos Markdown individuales. Los metadatos de planificación se citan por ruta y línea.

El navegador admite hasta 25.000 archivos en la carpeta seleccionada, incluidos los que se ignoran. Se pueden leer hasta 500 archivos reconocidos, con un límite de 1 MB por archivo y 16 MB en total. La importación de carpetas usa las reglas de reconocimiento predeterminadas. Abre el proyecto desde el disco para comparar con Git, aplicar la configuración de `.spectorque.json` e incluir archivos ocultos que el navegador puede omitir, como `.openspec.yaml`.

## Evidencias y límites

- Los estados son declaraciones. Una casilla marcada solo muestra el estado del documento. La puntuación EPIC y las confirmaciones humanas van aparte.
- Un único vocabulario de estados sirve para todas las comprobaciones, en inglés y en español: `done`, `verified`, `completed`, `hecho`, `verificado` y `completado` cierran un elemento; `planned`, `in progress`, `pending`, `backlog`, `planificado`, `en curso`, `en progreso`, `pendiente` y los carriles nativos previos a terminar (en Spec Kitty `claimed`, `doing`, `for_review`, `in_review`, `approved`; en BMAD `ready-for-dev`, `review`) lo mantienen abierto; `blocked`, `bloqueado` y `bloqueada` lo detienen; `dropped`, `deferred`, `superseded`, `cancelado`, `aplazado` y similares lo retiran. No importan las mayúsculas, los espacios de los extremos ni el separador (`in progress`, `in_progress`, `in-progress`), y los estados solo se contradicen entre clases distintas: `done` en la hoja de ruta y `hecho` en su especificación coinciden. Otros valores se muestran, pero nunca acreditan que algo esté terminado.
- En Markdown se reconocen las líneas `Estado:`, `Depende de:`, `Hito:`, `Sustituye a:` y `Sustituido por:`, y sus formas inglesas `Status:`, `Depends on:`, `Milestone:`, `Supersedes:`, `Superseded-by:`, `Upstream:` y `Downstream:`. Los bloques de código se ignoran. `Dependencies:` solo se lee del front matter, como el de un paquete de trabajo de Spec Kitty, nunca de la prosa. En una hoja de ruta usa los identificadores locales de sus elementos; en un WP, identificadores de WP. Un `ninguna` explícito no equivale a la ausencia del campo.
- Toda referencia que contenga una barra, `Spec dir` incluido, es relativa a la raíz del proyecto; una hoja de ruta en `app/.specify/memory/` enlaza `Spec dir: app/specs/001-a`. Si la ruta solo se resuelve desde la carpeta del documento o de la hoja de ruta que la cita, el elemento se marca como ruta ambigua (`ambiguous-path`) y queda sin resolver: escribe la ruta desde la raíz. Un `Spec dir` con `..` no es válido.
- Los elementos de una hoja de ruta usan encabezados como `### 001 — Reservas [estado: planificado]` con `Spec dir: specs/001-reservas` opcional. Las tablas se indican como formato no admitido. No hace falta hoja de ruta. Una decisión escrita bajo un elemento pertenece a ese elemento.
- Los paquetes de trabajo de Spec Kitty son archivos `tasks/WP01-nombre.md`, en mayúsculas o minúsculas, como los lee el clasificador. Se usa el último evento de carril fechado y, a igualdad de fecha, el identificador del evento. Las anotaciones no mueven un WP. La instantánea se compara con el registro en la línea de cada paquete. Es una proyección de solo lectura de los eventos, sin todas las comprobaciones nativas de transición.
- La cobertura estructurada de BMAD se centra en los árboles de tickets de 7.2.0 y 7.2.1. El índice aporta orden, identificadores y prerrequisitos explícitos; el front matter de cada historia aporta estado y refinamiento. Las dependencias entre hermanos y los identificadores explícitos entre épicas se resuelven dentro de la iniciativa. Las referencias entre épicas no admitidas quedan sin resolver. El estado de sprint anterior se señala y el Markdown antiguo sigue siendo legible.
- OpenSpec comprueba el conjunto estándar spec-driven cuando el cambio lo declara. Los esquemas locales de versión 1 en `openspec/schemas/<nombre>/schema.yaml` admiten nombres de archivo Markdown explícitos y patrones finales `*.md` o `**/*.md`. Se comparan rutas del alcance y se comprueba `requires` sin ejecutar instrucciones. Al elegir un cambio se puede leer el esquema de su proyecto fuera de esa carpeta. Los esquemas ausentes, cíclicos o no admitidos requieren revisión, y la evidencia cita la regla del esquema. Si un documento satisface varias reglas, se avisa de evidencia compartida. El estado de un artefacto indica que el archivo existe, no que esté implementado. El estado privado del IDE de Kiro no está disponible. La prosa genérica nunca establece prioridades ni fechas globales.
- El índice aplica sus reglas habituales de exclusión, enlaces simbólicos, profundidad, alcance y tamaño. La planificación limita además el texto a 16 millones de caracteres, las unidades a 5.000 y las tareas y relaciones a 30.000 en total; por encima se rechaza el informe. Una línea Markdown de más de 16.384 caracteres invalida solo ese documento, en su línea. El YAML, TOML o JSON mal formado se indica igual, en la línea que señala el analizador, o en la 1 si no señala ninguna. Un paquete de trabajo o un cambio de OpenSpec cuyos metadatos no se pueden leer lleva el problema consigo, así que nunca cuenta como terminado.
- Los títulos, estados e identificadores son texto no fiable: los saltos de línea se convierten en espacios y se eliminan los caracteres de control y de formato (marcas de dirección, caracteres de anchura cero) antes de mostrarlos.
- Para comparar con un gestor de incidencias, coloca un `issues.json` local en la raíz con la exportación de un único proyecto, por ejemplo `[{"number":42,"state":"OPEN"}]`. Escribe `Incidencias: #42` en el documento correspondiente y pide `--issues` de forma explícita. Se informan las discrepancias sin contactar ni modificar el gestor. Una fila ausente significa cobertura desconocida. El archivo se lee por su nombre aunque git lo ignore, así que mantén las exportaciones privadas fuera de los commits con `.gitignore`. Debe ser un archivo normal de 1 MB como máximo: se rechazan enlaces, tuberías y carpetas, y su contenido nunca se repite en un error.

## Compatibilidad y adopción

Ejecuta `node --import tsx scripts/check-planning-upstream.mjs` para comprobar ejemplos públicos fijados. Añade `--current` para comprobar las ramas principales de cada proyecto. Estas comprobaciones de desarrollo necesitan conexión. El flujo semanal ejecuta ambas y falla cuando un ejemplo deja de leerse como se espera, que es como avisa de un cambio de formato; nunca vuelve a fijar los datos. Usa el pago de BMAD, un historial de migración de Spec Kitty, una sustitución de Spec Status, las tareas de OpenSpec y la estructura de ZeeSpec. La cobertura de Kiro usa ejemplos originales. No se incluye ninguna implementación externa.

Para un piloto voluntario, usa el mismo escenario de reservas en tres grupos: la versión estable con su guía actual, la versión estable con la guía mejorada y esta versión de planificación con la guía mejorada. Registra el tiempo hasta el primer hallazgo correcto, los bloqueos falsos, los elementos sin resolver y si la persona encuentra la fuente. Separa las ejecuciones sintéticas. Usa el [registro de mediciones del listado](listing-search-measurements.md) en la publicación y a los 7, 30 y 90 días. Informa por separado de la visibilidad en búsquedas, las descargas y el uso voluntario repetido. No equipares descargas con usuarios activos. No se recoge telemetría.
