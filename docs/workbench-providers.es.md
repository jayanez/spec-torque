# Leer specs de proveedores en el Workbench independiente

[English guide](workbench-providers.md)

Las conexiones con proveedores están disponibles desde SpecTorque 0.6.0. Inicia el
Workbench independiente con `npx -y spectorque@latest serve --root .` y abre la
dirección local que muestra. Los pasos de conexión y lectura se realizan
en el navegador. Las conexiones requieren este Workbench independiente: el que
abren Claude Code, Codex, OpenCode o VS Code no las admite. Lo comprobado con
cuentas reales está en [compatibilidad](compatibility.md#060-provider-sources-and-lifecycle)
(en inglés).

1. Abre **Fuentes**. **Repositorio local** es la opción inicial y usa los
   archivos Markdown del espacio de trabajo. Elige un proveedor para abrir su asistente.
2. **Autenticar.** Introduce una credencial de lectura de ese proveedor. **Crear
   token** abre la página de tokens del proveedor en otra pestaña e indica los
   permisos mínimos. Azure y Jira piden además la organización o el sitio, como
   nombre o URL pegada, y el tipo de credencial. Pulsa **Conectar**. El Workbench comprueba la credencial
   y muestra la cuenta autenticada y el tiempo restante de la sesión. Si no puede
   conectar, indica si el proveedor rechazó el token, denegó el acceso o no
   conoce la organización o el sitio. Si a un token classic de GitHub le falta
   `read:project`, nombra ese permiso.
3. **Elegir el ámbito.** Elige el proyecto en la lista que ve la credencial.
   Azure muestra después sus rutas de área. Jira muestra sus campos personalizados
   de párrafo y preselecciona el que se llame como los criterios de aceptación. El campo es
   opcional: con **Ninguno: usar la descripción**, solo se lee la descripción de
   cada incidencia.
4. **Seleccionar elementos.** Azure lista los elementos de esa ruta de área, y
   Jira las incidencias del proyecto, con 10 peticiones como máximo: hasta 200 que
   se pueden elegir, además de las de un tipo sin leer. Los
   elementos de un área inferior a la elegida no se incluyen: elige esa área para
   leerlos. La lista es un árbol por padre; un elemento cuyo padre no está en la
   lista lleva **Padre no leído**. **Añadir sus hijos** añade todos los niveles
   por debajo de lo seleccionado y dice cuántos elementos son; lo que no cabe en
   una lectura se cuenta como no añadido. Un tipo al que las
   [reglas](lifecycle-provider-feasibility.md#how-a-type-becomes-a-kind) (en
   inglés) no dan clase aparece sobre los elementos bajo **Otros tipos**, con
   su recuento. Su control dice **Sin leer**, y sus elementos quedan fuera, hasta
   que elijas en él una clase. En un área de Azure de más de 400 elementos, y cuando una lista de Jira
   se detiene antes del final, un tipo no lleva recuento. Un elemento cuyo tipo no
   envió el proveedor también se cuenta ahí, sin control. Cuando Azure rechaza o no da
   los niveles del backlog, que dicen qué es cada tipo, la lista lo dice. La elección se guarda solo para esta conexión y este
   proyecto; no se almacena ni se escribe nada en el proveedor. Filtra la lista y
   marca los elementos que quieras leer, o añade identificadores a mano.
   **Recargar lista** la pide de nuevo al proveedor y conserva tu selección. Un
   Project personal de GitHub se lee completo: los tipos que no se leyeron
   aparecen en el resumen de la captura, donde **Leer como** y **Leer de nuevo**
   leen el mismo ámbito con tu elección. Un tipo que GitHub no envió se llama
   **Tipo no enviado por GitHub**.
5. Pulsa **Leer y abrir en Analizar**. Consulta el resumen de procedencia o elige
   un elemento para ver sus campos capturados. Un campo sin marca se ha leído; un
   aviso y un texto breve señalan el que no se ha recibido, no es compatible, la
   cuenta no puede ver o no tiene el formato probado. **Vacío** y **No aplica a
   este tipo** no son fallos. Selecciona el nombre de un campo, o deja el puntero
   encima, para ver su identificador y el motivo del aviso. La línea no muestra
   identificadores: dos campos con la misma etiqueta se distinguen por su origen
   o por un número, y los elementos fuera de la captura se numeran. En la
   procedencia, el ámbito guarda el identificador del proyecto, la fecha de
   captura guarda la revisión, y una tarjeta sin clave muestra su tipo, que
   guarda su identificador. **Evidencia como texto** lo muestra todo.
   Encima de los campos, una línea del elemento indica qué relaciones
   (dependencias, elemento principal, otros enlaces) no se leyeron o se leyeron
   en parte. Una falta que todos los elementos de la captura tienen igual se dice
   una sola vez, en el resumen, en **Qué falta**. Si un elemento
   es parcial porque no se leyeron sus dependencias o su elemento principal, no
   lleva otra nota de datos adicionales y el resumen no lo cuenta. Los otros
   enlaces nunca hacen parcial un elemento, así que no quitan esa nota. Un título que no se leyó no se
   muestra como inexistente. Un ámbito sin nombre legible se llama por su
   proveedor, por ejemplo **Proyecto de Jira**.
6. La tarjeta de fuente, arriba en el panel izquierdo, muestra el ámbito, la
   cobertura, la cuenta y el tiempo restante. **Actualizar** toma una nueva
   captura. **Cambiar** vuelve a Fuentes, donde puedes desconectar o retomar la
   revisión anterior. La conexión sigue abierta mientras visitas otras
   pestañas, y la barra de navegación lo indica. Termina al desconectar, cuando
   Fuentes muestra otra fuente o al pasar 30 minutos.
7. **Evaluación**, junto a **Evidencia**, puntúa una feature de la captura como una
   especificación local. Elige la feature y su plan, que es un documento del
   repositorio abierto o un elemento, cambia sus elementos si hace falta y pulsa
   **Evaluar**. El resultado tiene la nota, las dimensiones, los hallazgos y las 40
   prácticas. Un hallazgo o una línea citada abre el **Pasaje original** con su
   elemento, campo y revisión. Una feature sin plan, sin tareas o con texto sin leer
   no tiene total, y **Qué falta** dice por qué. Un resultado avisa si tu elección o
   la captura cambiaron después. **Abrir perfil** y **Descargar perfil** usan el
   mismo archivo `source-profile` que la CLI. Todo se ejecuta en el navegador y no
   escribe nada; **Exportar informe privado** descarga un archivo con el texto de los
   elementos, después de avisarlo. También funciona con una captura importada.

| Proveedor | Escribes | Eliges en listas | Credencial |
|---|---|---|---|
| GitHub Projects | Token | Project personal de la cuenta autenticada | Token classic con `read:project`. Añade `repo` para issues de repositorios privados. Los tokens fine-grained no leen Projects personales |
| Azure Boards | Organización, token | Proyecto, ruta de área, elementos | PAT de la organización con Work Items (Read) y Project and Team (Read), o token de acceso de Microsoft Entra |
| Jira Cloud | Sitio, correo de la cuenta, tipo de token, token | Proyecto, campo de criterios de aceptación, incidencias | Token de API con los ámbitos `read:jira-work` y `read:jira-user`, o token de API sin ámbitos |

Las listas están acotadas: como máximo 200 proyectos, áreas o elementos que se pueden elegir, y 50
Projects personales. Una lista indica cuándo está incompleta. Los identificadores de
elementos se pueden añadir a mano, también si la lista no carga. En Jira, selecciona el tipo de token: un token
con ámbitos se envía solo a `api.atlassian.com` para ese sitio, y un token sin
ámbitos solo al propio sitio. Las peticiones se realizan al conectar, elegir un
ámbito o leer. Una sesión que caduca conserva tus elecciones para la siguiente
conexión.

En Jira, los permisos del proyecto y de cada incidencia pueden ser distintos.
En GitHub, un proyecto visible puede contener tarjetas ocultas y la captura puede
alcanzar un límite de paginación. Si a un token classic le falta `repo`, el resumen
lo indica junto a esas tarjetas. Los borradores se leen con su descripción. De
una pull request solo se leen el título y los campos del proyecto. Una pull request o
una tarjeta archivada no formarán parte de una feature al evaluar una captura, en la pestaña
**Evaluación** o con `lifecycle-assess`; un borrador sí puede. Los bloqueos de una
issue se leen como sus dependencias; si no se leyeron todos, queda como parcial. También
se leen su tipo de issue, sus subissues, las issues que bloquea y la que duplica. Estas
relaciones pueden meter en una captura nombres de repositorios ajenos al Project, privados
incluidos, que el token pueda leer; revísalos antes de compartir una captura. El tipo de
issue dice qué es: `Feature`, una especificación; `Bug` o sin tipo, un requisito; y `Task`, una
tarea. Una issue con otro tipo, o cuyo tipo no se recibió (`REDACTED`), no se lee. Elige **Leer como** en el resumen de la captura, o asígnala en `types` de un perfil para la CLI. Una lectura hace una
petición por cada 20 tarjetas (5 para 100 tarjetas, 25 para 500), una más por cada página
adicional de valores de campos o de relaciones, y de estas como máximo 100. En el peor caso,
500 tarjetas requieren 1.651 peticiones; el Workbench descarta una lectura que dure más de
300 segundos: si ocurre, elige solo las tarjetas abiertas o un Project más pequeño. En Azure y Jira,
la captura contiene el título, el estado y la descripción de cada elemento, y los
criterios de aceptación de cada uno que no sea una tarea.
Azure marca cuáles de esos textos son Markdown; los criterios de aceptación escritos en Markdown
no se actualizan directamente. El contenido de Test Plans no se lee.
Cuando no se puede probar el formato de un texto, su campo lleva la marca **Formato sin
probar**, y su ficha indica que se conserva como HTML y no se actualiza; el resumen cuenta esos
elementos, aparte de otros datos que falten.
En Jira el campo de criterios es opcional
en la CLI: sin `--criteria-field`, la especificación es la descripción y nada dice
que falten criterios. En el Workbench, elige **Ninguno: usar la descripción**. La captura nunca
marca ese campo como no aplicable: si Jira lo omite, queda desconocido. La lista de
incidencias queda incompleta si Jira no la termina, repite o vacía el token de
página, una página no aporta incidencias o falla una página posterior. Cada elemento registra además su tipo, su
padre y sus enlaces cuando el proveedor los envía, y la captura nombra lo que no
recogió: consulta [qué registra una captura en vivo](lifecycle-provider-feasibility.md#what-a-live-capture-records) (en inglés).
No se leen otros campos de texto, como los que
añade un equipo. Un campo que no aplica al tipo del
elemento cuenta como leído. Una descripción que Jira omite en su respuesta aparece como no recibida,
nunca como vacía. Una captura
contiene como máximo 1 MB: si el ámbito ocupa más, conserva los primeros elementos
que caben e indica cuántos son. Con descripciones largas caben menos.
Una captura de GitHub quita antes los enlaces entre issues, por relaciones enteras, y las marca como
no leídas del todo; solo después deja elementos fuera.
La CLI hace lo mismo al escribir una captura; en cambio, `--account-id`, `--apply` y `--recover`
[se detienen](lifecycle-sync.es.md#revisar-y-aplicar). El resumen conserva la cobertura incompleta
aunque se hayan leído algunos elementos. Una captura de Jira se nombra con la
clave del proyecto y conserva también su número interno. Usa el origen, el ámbito, la fecha y la
revisión para identificar la observación.

El servidor local guarda la credencial en memoria durante un máximo de 30 minutos.
El navegador vacía el campo del token al enviar el formulario. Si no se puede
verificar un ámbito, revísalo y elígelo de nuevo. Cuando Azure o Jira deniega el
acceso a una petición (403), el mensaje nombra los permisos y la conexión sigue
abierta. Cualquier otro rechazo es igual que el de un token caducado, así que el
Workbench vuelve a pedir tu cuenta. Si la cuenta responde, al token solo le falta un
permiso o el acceso a ese proyecto, y la conexión también sigue abierta. Si no
responde, la conexión termina y se conservan tus elecciones. El Workbench alojado, los hosts integrados
y MCP quedan fuera de esta ruta de lectura.

Para inspeccionar una captura sin conexión, elige **Inspeccionar un snapshot de
Lifecycle** en **Fuentes** y selecciona el JSON. El mismo selector reúne
la recarga local, la búsqueda en repositorios públicos de GitHub, los archivos y
carpetas Markdown, los borradores pegados y los ejemplos. La
[demostración de reservas](lifecycle-demo.es.md) usa capturas sintéticas en inglés
y español. El inspector también conserva la guía de captura por CLI.
