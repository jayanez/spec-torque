# Estado, hoja de ruta e impacto en SpecTorque 0.5

SpecTorque 0.5 lee los documentos del propio proyecto. No requiere conversión, conexión, modelo ni base de datos de planificación. La versión 0.4 no tiene estos comandos.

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

`impact --base <revisión>` reutiliza `changes` para recorrer las relaciones desde las definiciones de requisitos y tareas modificadas y desde los archivos de planificación modificados del alcance. El JSON incluye el informe de cambios de origen. Sigue `affected[].via` hasta la primera unidad modificada. Un archivo de planificación modificado inicia las unidades que lo citan, incluidos los metadatos `.openspec.yaml` de OpenSpec y las instantáneas de Spec Kitty. Los cambios solo en el código o en un gestor de incidencias externo no inician este informe.

Los tres comandos aceptan una carpeta local, `--feature`, `--path` repetido o `--changed`, además de `--language en|es` y `--json`. Elige un solo alcance; todas las superficies rechazan una combinación, también `impact` con `--changed`. Una carpeta dentro de un árbol de trabajo git se lee desde su raíz, como `analyze <carpeta>`: los identificadores de funcionalidad, `.spectorque.json` y las rutas desde la raíz son los del repositorio, `--path` es relativo a la carpeta, y `--feature` se puede dar relativo a la carpeta o a la raíz del repositorio. `--changed` cuenta los cambios de todo el árbol, así que se rechaza con una subcarpeta; ejecútalo en la raíz del árbol de trabajo. Con `--changed`, `status` y `roadmap` leen las funcionalidades modificadas desde una `--base <revisión>` opcional. `impact` siempre necesita `--base`; con `--changed` lee todo el árbol de trabajo, para encontrar dependientes en otras funcionalidades, y muestra solo las unidades modificadas y afectadas. Las rutas fuera del alcance quedan sin resolver. Cada comando termina con código 0 al imprimir el informe y con 2 cuando no puede producirlo (error de alcance, de base o de entrada).

El JSON es `StatusReportV1`: `schemaVersion` 1.0, `view`, `units`, `groups`, `affected`, el alcance elegido y, en el impacto, el informe de cambios. Sus tipos están en `src/core/types.ts` y su esquema de ejecución, `statusReportSchema`, en `src/node/schemas.ts`. Cada señal y cada problema citan un documento y una línea. La herramienta MCP de solo lectura `spectorque_status` recibe `view`, `feature`, `paths`, `changed`, `base` e `issues` y devuelve el mismo informe. Para leer desde un host usa la exportación `readPlanning(root, view, options)`. La CLI, MCP y el servidor del banco de trabajo la llaman, así que aceptan los mismos alcances.

En el banco de trabajo, abre **Planificación**, la última pestaña de la revisión, bajo la puntuación. Se abre sola cuando una carpeta importada solo tiene archivos de planificación. Lee tus archivos de planificación y no cambia la puntuación EPIC ni el informe descargado. **Estado** muestra qué necesita revisión. **Hoja de ruta** muestra el orden según las dependencias declaradas. Las acciones citan su evidencia. Los botones abren la línea citada cuando el editor tiene la misma revisión del documento. Los proyectos guardados se leen del disco al pulsar un botón. El impacto usa la base de comparación del servidor: la `--base` con la que se inició, la rama predeterminada del remoto en una sesión `serve --changed` sin base y, si no, HEAD. En **Importar**, usa **Importar carpeta del proyecto** para conservar las rutas relativas al proyecto y leer los archivos de planificación reconocidos, incluidos los metadatos de Spec Kitty, BMAD y OpenSpec. Una carpeta con solo metadatos de planificación puede mostrar Estado y Hoja de ruta. Los archivos exclusivos de planificación quedan fuera de la evaluación EPIC y de sus exportaciones. **Importar archivos** admite documentos Markdown individuales. Los metadatos de planificación se citan por ruta y línea.

[![Planificación en la vista de hoja de ruta de un proyecto sintético de Spec Kit, con niveles de dependencia y las líneas citadas de cada elemento (interfaz en inglés)](assets/workbench/planning.jpg)](assets/workbench/planning.jpg)

El navegador admite hasta 25.000 archivos en la carpeta seleccionada, incluidos los que se ignoran. Se pueden leer hasta 500 archivos reconocidos, con un límite de 1 MB por archivo y 16 MB en total. La importación de carpetas usa las reglas de reconocimiento predeterminadas. Abre el proyecto desde el disco para comparar con Git, aplicar la configuración de `.spectorque.json` e incluir archivos ocultos que el navegador puede omitir, como `.openspec.yaml`.

## Evidencias y límites

- Los estados son declaraciones. Una casilla marcada solo muestra el estado del documento. La puntuación EPIC y las confirmaciones humanas van aparte.
- Un único vocabulario de estados sirve para todas las comprobaciones, en inglés y en español, y cada palabra inglesa tiene su equivalente en español: `done`, `verified`, `completed`, `hecho`, `verificado` y `completado` cierran un elemento; `planned`, `in progress`, `pending`, `backlog`, `planificado`, `en curso`, `en progreso`, `pendiente`, `por hacer` y los carriles nativos previos a terminar (en Spec Kitty `claimed`, `doing`, `for_review`, `in_review`, `approved`; en BMAD `ready-for-dev`, `review`) y sus formas españolas (`asignado`, `haciendo`, `para revisión`, `en revisión`, `aprobado`, `listo para desarrollo`, `revisión`) lo mantienen abierto; `blocked`, `bloqueado` y `bloqueada` lo detienen; `dropped`, `deferred`, `parked`, `superseded`, `undecided`, `needs info`, `cancelado`, `aplazado`, `aparcado`, `sin decidir`, `necesita información` y similares lo retiran. Las palabras con tilde también se aceptan sin ella. No importan las mayúsculas, los espacios de los extremos ni el separador (`in progress`, `in_progress`, `in-progress`), y los estados solo se contradicen entre clases distintas: `done` en la hoja de ruta y `hecho` en su especificación coinciden. Otros valores se muestran, pero nunca acreditan que algo esté terminado.
- En Markdown se reconocen las líneas `Estado:`, `Depende de:`, `Hito:`, `Sustituye a:` y `Sustituido por:`, y sus formas inglesas `Status:`, `Depends on:`, `Milestone:`, `Supersedes:`, `Superseded-by:`, `Upstream:` y `Downstream:`. Los bloques de código y los comentarios HTML (de `<!--` a `-->`) se ignoran. `Dependencies:` solo se lee del front matter, como el de un paquete de trabajo de Spec Kitty, nunca de la prosa. En una hoja de ruta usa los identificadores locales de sus elementos; en un WP, identificadores de WP. Un `ninguna` explícito no equivale a la ausencia del campo.
- Toda referencia que contenga una barra, `Spec dir` incluido, es relativa a la raíz del proyecto; una hoja de ruta en `app/.specify/memory/` enlaza `Spec dir: app/specs/001-a`. Si la ruta solo se resuelve desde la carpeta del documento o de la hoja de ruta que la cita, el elemento se marca como ruta ambigua (`ambiguous-path`) y queda sin resolver: escribe la ruta desde la raíz. `Spec dir` admite cualquier nombre de carpeta, con tildes, espacios o paréntesis, separadores `\` y comillas alrededor. Un valor vacío o absoluto, `.` o `..`, un segmento vacío o con espacios en los extremos, o un carácter de control invalidan el elemento en esa línea, así que nunca cuenta como terminado; una carpeta que no nombra ninguna funcionalidad queda sin resolver.
- Los elementos de una hoja de ruta usan encabezados como `### 001 — Reservas [estado: planificado]` con `Spec dir: specs/001-reservas` opcional. Las tablas se indican como formato no admitido. No hace falta hoja de ruta. Una decisión escrita bajo un elemento pertenece a ese elemento. Un elemento con `Spec dir` absorbe esa funcionalidad cuando ya han leído todos los lectores: se suman sus casillas y las de la funcionalidad, y los estados, problemas y metadatos nativos de esta (preparación de OpenSpec, refinamiento y puntos de control de BMAD, carriles de Spec Kitty) cuentan para el elemento.
- Los paquetes de trabajo de Spec Kitty son archivos `tasks/WP01-nombre.md`, en mayúsculas o minúsculas, como los lee el clasificador. Se usa el último evento de carril fechado y, a igualdad de fecha, el identificador del evento. Las anotaciones no mueven un WP. Un registro de eventos ilegible deja el problema, en la línea que falla, en todos los paquetes de trabajo de su funcionalidad. La instantánea se compara con el registro en la línea de cada paquete. Es una proyección de solo lectura de los eventos, sin todas las comprobaciones nativas de transición.
- La cobertura estructurada de BMAD se centra en los árboles de tickets de 7.2.0 y 7.2.1. El índice aporta orden, identificadores y prerrequisitos explícitos; el front matter de cada historia aporta estado y refinamiento; una segunda historia para el mismo ticket se indica como duplicada y no se aplica. Las dependencias entre hermanos y los identificadores explícitos entre épicas se resuelven dentro de la iniciativa. Las referencias entre épicas no admitidas quedan sin resolver. El estado de sprint anterior se señala y el Markdown antiguo sigue siendo legible.
- OpenSpec comprueba el conjunto estándar spec-driven cuando el cambio lo declara. Los esquemas locales de versión 1 en `openspec/schemas/<nombre>/schema.yaml` admiten nombres de archivo Markdown explícitos y patrones finales `*.md` o `**/*.md`. Se comparan rutas del alcance y se comprueba `requires` sin ejecutar instrucciones. Al elegir un cambio se puede leer el esquema de su proyecto fuera de esa carpeta. Los esquemas ausentes, cíclicos o no admitidos requieren revisión, y la evidencia cita la regla del esquema. Si un documento satisface varias reglas, se avisa de evidencia compartida. El estado de un artefacto indica que el archivo existe, no que esté implementado. El estado privado del IDE de Kiro no está disponible. La prosa genérica nunca establece prioridades ni fechas globales.
- El índice aplica sus reglas habituales de exclusión, enlaces simbólicos, profundidad, alcance y tamaño. La planificación limita además el texto a 16 millones de caracteres, las unidades a 5.000 y las tareas y relaciones a 30.000 en total; por encima se rechaza el informe. Una línea Markdown de más de 16.384 caracteres invalida solo ese documento, en su línea. Se ignora una marca de orden de bytes inicial. El YAML, TOML o JSON mal formado se indica igual, en la línea que señala el analizador, o en la 1 si no señala ninguna. Un paquete de trabajo o un cambio de OpenSpec cuyos metadatos no se pueden leer lleva el problema consigo, así que nunca cuenta como terminado.
- Los títulos, estados e identificadores son texto no fiable: los saltos de línea se convierten en espacios y se eliminan los caracteres de control y de formato (marcas de dirección, caracteres de anchura cero) antes de mostrarlos.
- Para comparar con un gestor de incidencias, coloca un `issues.json` local en la raíz con la exportación de un único proyecto, por ejemplo `[{"number":42,"state":"OPEN"}]`. Escribe `Incidencias: #42` en el documento correspondiente y pide `--issues` de forma explícita. Se informan las discrepancias sin contactar ni modificar el gestor. Una fila ausente significa cobertura desconocida. El archivo se lee por su nombre aunque git lo ignore, así que mantén las exportaciones privadas fuera de los commits con `.gitignore`. Debe ser un archivo normal de 1 MB como máximo: se rechazan enlaces, tuberías y carpetas, y su contenido nunca se repite en un error.

## Compatibilidad y adopción

Ejecuta `node --import tsx scripts/check-planning-upstream.mjs` para comprobar ejemplos públicos fijados. Añade `--current` para comprobar las ramas principales de cada proyecto. Estas comprobaciones de desarrollo necesitan conexión. El flujo semanal ejecuta ambas y falla cuando un ejemplo deja de leerse como se espera, que es como avisa de un cambio de formato; nunca vuelve a fijar los datos. Usa el pago de BMAD, un historial de migración de Spec Kitty, una sustitución de Spec Status, las tareas de OpenSpec y la estructura de ZeeSpec. La cobertura de Kiro usa ejemplos originales. No se incluye ninguna implementación externa.

Para un piloto voluntario, usa el mismo escenario de reservas en tres grupos: la versión estable con su guía actual, la versión estable con la guía mejorada y esta versión de planificación con la guía mejorada. Registra el tiempo hasta el primer hallazgo correcto, los bloqueos falsos, los elementos sin resolver y si la persona encuentra la fuente. Separa las ejecuciones sintéticas. Usa el [registro de mediciones del listado](listing-search-measurements.md) en la publicación y a los 7, 30 y 90 días. Informa por separado de la visibilidad en búsquedas, las descargas y el uso voluntario repetido. No equipares descargas con usuarios activos. No se recoge telemetría.

## Inspeccionar un snapshot de Lifecycle sin conexión

Ejecuta `spectorque lifecycle-snapshot fixtures/lifecycle/jira-cloud-es.json --language es` para ver el ámbito, la revisión, la cobertura y las identidades de los elementos. Añade `--item 10042` para ver los fragmentos de sus campos y sus líneas originales. `--json` imprime los datos del ámbito seleccionado.

En el Workbench, elige **Inspeccionar un snapshot de Lifecycle** en **Fuentes**, selecciona el archivo y elige un elemento. El archivo se lee en la memoria del navegador. Usa **Quitar snapshot** para retirarlo de la vista. Los fragmentos HTML y ADF se muestran como texto. La importación acredita únicamente el contenido del archivo y queda fuera de la evaluación Markdown. Consulta los [ejemplos sintéticos](../fixtures/lifecycle/README.md) para probar los tres formatos.

### Estado y roadmap de una captura

Añade `--view status` o `--view roadmap` para informar sobre una captura. No usa credenciales ni red.

```sh
spectorque lifecycle-snapshot fixtures/lifecycle/github-projects-es-1.1.json --view roadmap --language es
```

- Cada elemento muestra el estado que declaran el proveedor y los campos asignados como `state`. Una issue de GitHub cerrada cuyo `Status` del Project dice otra cosa, o al revés, se señala y cuenta como desconocida. Sin categoría de estado, el campo de estado del proveedor es una declaración más, y también se comparan `OPEN` y `CLOSED` de GitHub. En una captura, `Todo` cuenta como trabajo abierto. Un elemento que no se leyó entero lo dice.
- El avance da los cerrados y el total, con los desconocidos aparte y los retirados fuera del total. Lo que la captura no leyó cuenta como desconocido; sin un número, el total es un mínimo.
- Un requisito previo bloquea solo si la captura prueba que está sin terminar. El que falta en la captura, o tiene estado desconocido, se lista aparte. También el cancelado o declarado hecho o cerrado sin prueba, y el elemento cerrado con un requisito sin terminar, tareas abiertas o un ciclo, que además retiene a los cerrados que lo requieren.
- La revisión y el siguiente paso usan las palabras del informe `status` de planificación. Los ciclos de padres o de dependencias se nombran.
- Los enlaces a commits, pull requests o pruebas se citan tal como constan. No verifican la implementación.
- `roadmap` añade los niveles de dependencia, sin los elementos declarados hechos o cerrados; `--item` conserva el nivel de la captura completa. Un hito que cita un elemento y la captura no tiene se lista como no capturado. También agrupa los hitos capturados. El `milestone` del perfil deja solo ese objeto del proveedor.

Una captura 1.0 no registra categoría de estado, tipo ni enlaces, así que sus elementos aparecen como desconocidos. Los lectores en vivo escriben 1.1, pero algunos datos siguen siendo desconocidos por ahora: la categoría de estado de un elemento de Azure cuando Azure no da los estados de su tipo; y los hitos de todos los proveedores.

Con `--base-snapshot`, la comparación informa además de los cambios de padre y de enlaces entre dos capturas 1.1 (de enlaces, solo si ambas capturas los leyeron todos, lo que las de Jira nunca hacen), y el impacto potencial sigue los padres, los enlaces a hijos y los de bloqueo además de las dependencias. Un enlace de bloqueo añadido o quitado alcanza al elemento que bloquea.

### Versiones 1.0 y 1.1 del contrato

Un snapshot y un perfil son de la versión 1.0 o 1.1. Se leen las dos, y un archivo 1.0 da la misma salida que antes. Los lectores en vivo escriben 1.1; lo que registra cada uno está en [las notas de proveedores](lifecycle-provider-feasibility.md#what-a-live-capture-records) (en inglés). SpecTorque 0.6.x rechaza un archivo 1.1.

Un snapshot 1.1 registra más datos y dice cuándo no los conoce:

- Cada elemento tiene `type` (el nombre que usa el proveedor, con su `id` cuando dos tipos comparten nombre; `REDACTED` significa que el proveedor no reveló el tipo), `parent`, `links`, `stateCategory` y `milestones`. `dependencies` no cambia y sigue siendo el único registro de «depende de».
- La captura tiene `unread`, los elementos que se han dejado fuera con su motivo. Solo nombra elementos que no están en `items`, cada uno una vez, con el identificador que se pidió; una tarjeta redactada se queda en `items` con lo que no se pudo ver. Sin `count` hay al menos los elementos listados y el total es desconocido.
- La captura tiene `milestones` con su propia cobertura (`observed`, `partial`, `unknown` o `forbidden`; las dos últimas no listan ninguno). `start` y `due` son fechas o fechas con hora ISO, y `state` es la palabra del proveedor.
- El `target` de un enlace es un dato no fiable: solo se puede hacer clicable un destino `https:`.
- Un campo puede ser además `forbidden`, que exige una respuesta explícita del proveedor, o `not-applicable`, cuando el tipo no lo tiene. Un elemento ausente o un valor omitido no prueban ninguna de las dos cosas.
- Un elemento es `observed` cuando se han leído sus campos de texto, su padre y sus dependencias. Los enlaces y los hitos tienen su propia cobertura. Una captura es `complete` solo si, además, `unread` está vacío.
- En 1.0 todo lo anterior es desconocido, salvo el padre que una captura de GitHub registró como `parent-project-item`. Comparar una captura 1.0 con una 1.1 no señala ningún cambio en los datos nuevos.

Un perfil 1.1 puede además asignar los tipos del proveedor a las clases de SpecTorque (`types`; dos entradas no pueden tener el mismo `id` de tipo; `lifecycle-read --profile` [lee con ellas](lifecycle-provider-feasibility.md#how-a-type-becomes-a-kind), en inglés), guardar los elementos elegidos como cada feature y dónde está su plan (`features`) e indicar el objeto que hace de hito (`milestone`). El plan puede ser un documento del repositorio o un elemento, también en modo externo.

### Trabajar con un proveedor desde la CLI

Solo `lifecycle-read`, `lifecycle-list` y `lifecycle-reconcile --apply` o `--recover` preguntan a un proveedor, y solo cuando los ejecutas. Las credenciales salen de las [variables de entorno de `lifecycle-read`](lifecycle-provider-feasibility.md#capture-selected-items-from-the-cli) (en inglés), nunca de un argumento.

```sh
spectorque lifecycle-list azure-devops areas --tenant sandbox --project Lab --language es
spectorque lifecycle-list azure-devops types --tenant sandbox --project Lab --area 'Lab\Booking'
spectorque lifecycle-list jira-cloud items --tenant sandbox --project LAB --scoped-token --json
spectorque lifecycle-setup captura.json > perfil.json
```

| Proveedor | Listas |
|---|---|
| Azure DevOps | `areas` (con `--project`), `types` e `items` (con `--project` y `--area`) |
| Jira Cloud | `fields` (campos de párrafo que pueden contener criterios de aceptación), `types` e `items` (con `--project`) |
| GitHub Projects | Ninguna: `lifecycle-read` lee el Project entero y nombra lo que no leyó |

- Una lista es texto en inglés o español (`--language`), o datos con `--json`. Dice cuándo está incompleta; los recuentos de tipos son entonces cotas mínimas. Nombra los tipos que no se leen, con su número. Contiene texto privado.
- Un proyecto o un área desconocidos o no válidos son un error. La orden nunca pide en su lugar un ámbito más amplio.
- `--scoped-token` es para un token de API de Jira con ámbitos, en `lifecycle-list` y `lifecycle-read`: el token se envía solo a `api.atlassian.com` para ese sitio. Sin la opción se envía solo al sitio. La opción solo lee: `--account-id`, `--apply` y `--recover` la rechazan.
- `lifecycle-read` nombra en la salida de error los tipos de elemento y los campos que no leyó, con su número.
- `lifecycle-setup` propone un perfil de fuente a partir de una captura. Solo lee ese archivo y no escribe nada: el perfil sale por la salida estándar y lo que hay que revisar por la salida de error. No propone asignaciones `types`: añade las que necesites.
- Para comprobar una captura guardada, ejecuta `lifecycle-snapshot <archivo> --profile <perfil>`. Para actualizarla, ejecuta otra vez `lifecycle-read` y compara las dos con `lifecycle-snapshot --base-snapshot`.
- Para exportar un resultado, ejecuta `lifecycle-assess --output <archivo>`.

### Comprobar asociaciones y comparar revisiones

Añade `--profile <archivo>` para comprobar un perfil de fuente contra el snapshot seleccionado. El perfil identifica un proveedor, proyecto, ámbito y modo de almacenamiento. Usa IDs estables para resolver asociaciones. Las claves antiguas sirven como historial y pueden cambiar. El perfil puede declarar qué fuente tiene autoridad sobre un campo, sin otorgar permisos de acceso al proveedor. No abre ninguna ruta asociada salvo que pases `--root <carpeta>`: entonces informa, sin leer el contenido, de si cada documento asociado y cada plan del repositorio es un archivo de esa carpeta (encontrado, no encontrado, por ejemplo en otra rama, o no comprobable, como una carpeta o un enlace que sale de ella). La asociación por ID de elemento no cambia con el archivo.

Un perfil con `features` muestra además cada feature elegida, sus elementos y su plan. Se señalan un elemento que está en más de una feature, un elemento ausente de una captura completa y sin filtro de un GitHub Project y un documento de plan que no existe. En cualquier otra captura, un elemento ausente es desconocido, como asociación, elemento de una feature o elemento de plan: una captura parcial o filtrada puede dejarlo fuera, y Jira y Azure DevOps solo leen los identificadores pedidos. El texto dice `no está en esta captura; eso no prueba que se haya eliminado`, y deja `desconocido` para el elemento que la captura tiene sin su contenido; `--json` da a los dos el estado `unknown`. No se deducen los elementos de una feature sin `items`.

### Revincular un perfil con otra fuente

El perfil y la captura deben compartir proveedor, origen, proyecto, modo y ámbito. Cuando la fuente cambia, `lifecycle-rebind` enseña la identidad anterior y la nueva e imprime un perfil propuesto. No escribe nada: revisa la propuesta y guárdala tú.

```sh
spectorque lifecycle-rebind actual.json --profile perfil.json --language es
```

- Otro ámbito conserva los vínculos y las features. También los conserva otro dominio de Azure DevOps o GitHub con el mismo ID de proyecto, junto con las asignaciones de campos, tipos e hitos. Comprueba que un proyecto con dominio nuevo es el mismo: un ID por sí solo no lo demuestra.
- Otro sitio de Jira quita los vínculos y las features, aunque el ID de proyecto coincida, porque los ID numéricos pueden repetirse entre sitios. Se conservan las asignaciones de campos, tipos e hitos; revísalas.
- Otro proyecto quita los vínculos y las features, porque el elemento 42 de otro proyecto es otro elemento. Las asignaciones de campos, tipos e hitos se conservan; revísalas.
- Otro proveedor quita también esas asignaciones.
- El modo de almacenamiento no cambia: una captura del otro modo se rechaza.

Un borrador convertido conserva el ID de su tarjeta, así que su vínculo se mantiene. `--base-snapshot` muestra el cambio de contenido.

Añade `--base-snapshot <archivo>` para comparar dos capturas del mismo origen, modo, idioma y ámbito. Se distinguen cambios de contenido, revisión y presencia. Los elementos omitidos permanecen desconocidos. El impacto potencial sigue las dependencias observadas. Selecciona un ID exacto con `--item` y usa `--json` para consultar los fragmentos anterior y actual de ese elemento.

### Evaluar una captura

`lifecycle-assess` puntúa los elementos de una captura como puntúa las specs locales. Solo lee archivos locales: no usa credenciales ni red.

```sh
spectorque lifecycle-assess captura.json --language es
spectorque lifecycle-assess captura.json --feature 10093 --plan-file specs/001/plan.md
spectorque lifecycle-assess captura.json --feature BOOK-1 --plan-item BOOK-9 --output informe-privado.md
```

- Sin `--profile`, se leen la descripción de cada elemento y los criterios de aceptación que tenga la captura, y se evalúan las [features por defecto](rubric.md#the-default-features-of-a-capture). Un perfil da los campos que se leen y, si tiene `features`, las features que se evalúan con sus planes. Una feature elegida sin `items` es la de por defecto. Una con `items` conserva sus carencias seguras: lo que la captura nombra por debajo o por encima de sus elementos y no contiene (también a través de un pull request, una tarjeta archivada o un elemento fuera del ámbito), y un elemento elegido que no se leyó. Los elementos sin leer sin lugar conocido no bloquean su total: una nota dice cuántos y cuáles (hasta 12 de cada tipo en el terminal) y que el perfil eligió los elementos. Un padre desconocido solo se pide a una feature sin `items`. Los elementos leídos que no están en ninguna feature del perfil se nombran (los 12 primeros en el terminal, todos en el informe y en los datos). Una feature del perfil que no se puede evaluar no impide usar `--feature` con otra, y se dice. El archivo de plan que nombre un perfil no se abre, así que cuenta como no leído: pásalo con `--plan-file`.
- Hay un resultado por feature y ninguna nota del conjunto de la captura. `--feature` admite el ID del elemento que da nombre a la feature o, si no, su clave; una clave que nombra varios elementos se rechaza con sus ID. Conserva todo lo que deja incompleta a la de por defecto, incluidos los elementos sin leer cuyo lugar no se conoce.
- `--plan-item` (un elemento, por ID o clave) y `--plan-file` (un archivo Markdown) eligen el plan de una feature: necesitan `--feature` y solo se admite uno.
- Los elementos se nombran por su clave y su título; el ID se escribe cuando un elemento no tiene ninguno de los dos, o cuando lo necesitas para `--feature`.
- Una feature sin nota nombra lo que falta o no se leyó. Un elemento sin leer no se da por ausente. Una captura sin nada que evaluar dice por qué: lo que no se leyó, que una captura 1.0 o parcial no lo registra, y sus pull requests, tarjetas archivadas y tarjetas sin contenido.
- `--json` imprime los resultados como datos, en inglés. `--output <archivo>` escribe el informe privado en Markdown, o los datos con `--json`, y es la única escritura; no sustituye un archivo que ya exista, y el nuevo solo lo puede leer tu usuario (modo 600, donde el sistema tiene modos de archivo). Los dos contienen el texto de elementos privados, igual que lo que imprime la orden: guárdalo donde solo lo lean las personas adecuadas.
- `--language es` presenta el texto en español.
- `--min <0-30>`, `--require-complete` y `--fail-on-open` son los umbrales de `analyze`, aplicados a cada feature. Un umbral que no se cumple termina con código 2, y la salida de error nombra la feature y el motivo. Una feature sin total no cumple `--min` ni `--require-complete`, y se dice qué le falta. Tampoco una captura sin ninguna feature que evaluar. Una feature del perfil que no se puede evaluar es un error con código 1, salvo que `--feature` elija otra. `--fail-on-open` falla con una decisión abierta, como `NEEDS CLARIFICATION`, en el texto de la feature. Una feature que falla hace fallar la orden. El resultado se imprime o se escribe igualmente.

### Revisar la redacción de campos seleccionados

Añade `--review-fields` con un `--item` exacto y un archivo `--profile`. El motor revisa la redacción de los campos asociados a requisitos y criterios de aceptación. Las citas identifican el campo y su revisión, con líneas del original en Markdown, líneas y desplazamientos en HTML, o un JSON Pointer al párrafo en ADF. Las estructuras no compatibles reducen la cobertura. La revisión de fragmentos no calcula una puntuación EPIC externa.

Esta revisión no da hallazgos en las citas de texto, los bloques de código ni los encabezados. Bajo cada campo, el informe dice cuántos omitió, como en `Sin evaluar en esta revisión: 1 cita, 2 bloques de código`, y no dice nada cuando no hay ninguno. No hacen que la cobertura sea parcial. En Markdown, un ID en un encabezado sigue identificando el requisito que tiene debajo. El recuento solo se refiere a esta revisión: las prácticas de una especificación local sí leen ese texto.

Con `--json`, cada entrada de `review.coverage` tiene un objeto opcional `notEvaluated` con `quotes`, `codeBlocks` y `headings`. Cero significa que no se omitió nada. Sin el objeto, el recuento es desconocido: el campo no se pudo leer o la revisión procede de una versión anterior. En un campo con cobertura parcial o no compatible, el recuento abarca solo el marcado que se pudo leer, así que cero no significa que no se omitiera nada.

- Solo cuentan los bloques con texto, y solo el más externo: una cita que contiene un encabezado, código u otra cita es una cita.
- En HTML son `<blockquote>`, `<pre>` y de `<h1>` a `<h6>`; en ADF, `blockquote`, `codeBlock` y `heading`.
- En Markdown y texto sin formato, una cita es una serie de líneas que empiezan por `>`, un encabezado es una línea que empieza por `#` y un bloque de código va desde una línea de tres acentos graves o virgulillas hasta la siguiente, o hasta el final del texto. Las palabras de la propia línea de acentos graves o virgulillas no cuentan como texto, salvo que el bloque se abra y se cierre en esa línea con acentos graves. Un encabezado subrayado con `===` o `---` y el código marcado solo por su sangría se revisan como texto normal, así que no cuentan.
