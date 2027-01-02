# Recorrido de la CLI Lifecycle instalada

[English guide](lifecycle-sync.md)

Este recorrido ejercita campos de criterios de aceptación seleccionados en un
laboratorio de Azure DevOps o Jira Cloud. Los comandos están en SpecTorque 0.6.0 y
posteriores. Registra el checksum del archivo, la versión del producto y el alias del
operador antes de empezar.

## Instalar una versión exacta

Descarga `spectorque-<versión>.tgz` y `SHA256SUMS` de la
[release de GitHub](https://github.com/jayanez/spec-torque/releases) y comprueba el
digest antes de instalar. Usa Node.js 22.20 o posterior y un directorio privado fuera
de cualquier checkout. La instalación offline también
necesita todas las dependencias transitivas en la caché local de npm. Prepara esa
caché antes o permite explícitamente acceso al registro público quitando
`--offline` de la instalación. El archivo por sí solo no basta con una caché vacía.
```sh
umask 077
archive=/ruta/absoluta/a/spectorque-<versión>.tgz
shasum -a 256 "$archive"
npm install --prefix ./spectorque-lab --offline --ignore-scripts "$archive"
export PATH="$PWD/spectorque-lab/node_modules/.bin:$PATH"
spectorque --help
```

Conserva este directorio durante todo el ensayo: la identidad del workspace forma
parte de la aprobación. No mezcles capturas ni recibos de versiones distintas.

## Seleccionar la conexión

Usa Bash o Zsh en un directorio de trabajo privado nuevo. Sustituye los nombres e
IDs por los del laboratorio autorizado. Conserva los secretos en el entorno local
de credenciales. Azure acepta `SPECTORQUE_AZURE_ACCESS_TOKEN` o
`AZURE_DEVOPS_PAT`. Jira usa `SPECTORQUE_JIRA_EMAIL` y
`SPECTORQUE_JIRA_API_TOKEN`. El inicio de sesión web y la autenticación de la CLI
se verifican por separado.

La identidad de Azure necesita acceso al proyecto y permiso para editar work items
en el área seleccionada; el PAT necesita Work Items read/write para esa
organización. Jira necesita Browse projects, acceso a las historias y Edit issues,
con el campo de criterios disponible para esas historias. El conector usa un token
de API del sitio sin ámbitos; no admite tokens con ámbitos mediante
`api.atlassian.com`. Un fallo de autenticación deja la lectura real sin verificar.
Consulta la [documentación del PAT de Azure](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate)
y los [metadatos de edición de Jira](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-editmeta-get).

Selecciona Azure con su Area Path exacto.
```sh
umask 077
provider=azure-devops
provider_args=(--tenant sandbox --project Lab --area 'Lab\Booking' --ids 4,5,6,7,8,9)
story_keys=4,5
```

Para Jira, sustituye la conexión por estos valores. El comando de preparación
espera el campo de laboratorio `customfield_10042`. Una lectura de Jira funciona
sin `--criteria-field`, pero una escritura o `--recover` se rechazan sin él.
```sh
provider=jira-cloud
provider_args=(--tenant sandbox --project LAB --criteria-field customfield_10042 --ids LAB-1,LAB-2,LAB-3,LAB-4,LAB-5,LAB-6)
story_keys=LAB-1,LAB-2
```

## Leer y preparar el cambio

El primer comando devuelve el ID del operador autenticado. Consérvalo para el
plan. Comprueba los campos originales de las dos historias, la regla de 30 minutos
y la prohibición de cobro antes de preparar la captura deseada.
```sh
spectorque lifecycle-read "$provider" "${provider_args[@]}" --account-id
spectorque lifecycle-read "$provider" "${provider_args[@]}" > baseline.json
spectorque lifecycle-snapshot baseline.json --json
```

El resumen enumera IDs estables y claves visibles, pero omite los campos. Busca
los IDs estables de las dos historias. En Azure suelen coincidir con las claves
numéricas; en Jira son numéricos y distintos de claves como `LAB-1`. Sustituye
ambos marcadores por los IDs de esta captura e inspecciona los criterios completos.
```sh
story_ids=(REPLACE_WITH_FIRST_STABLE_ID REPLACE_WITH_SECOND_STABLE_ID)
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot baseline.json --item "$story_id" --json
done
spectorque lifecycle-round-trip raise baseline.json "$story_keys" raise
```

La preparación exige el texto del ejemplo de reservas en inglés o español, incluida la prohibición de cobro. El plazo debe aparecer en un fragmento de texto continuo. Las capturas exportadas de Jira requieren historial completo y un máximo de 98 entradas para reservar dos de las 100 admitidas. Antes de ofrecer una escritura directa, Azure debe devolver el HTML exacto en la validación del parche.

El comando conserva la línea base y crea una captura híbrida deseada y un perfil
de campos en un directorio nuevo. Cambia exactamente un valor de 30 a 60 minutos
en cada historia. La inspección y la preparación offline leen archivos locales.
Los comandos explícitos de proveedor realizan las peticiones autenticadas.

## Revisar y aplicar

Sustituye el marcador de operador por el ID observado. Revisa en la terminal la
cuenta, workspace, origen, campos, valores originales y modos de ejecución.
Introduce el digest mostrado solo después de comprobar el lote seleccionado.
```sh
actor_id=REPLACE_WITH_OBSERVED_ACCOUNT_ID
spectorque lifecycle-reconcile raise/desired.json baseline.json \
  --profile raise/profile.json --base-snapshot baseline.json --plan-for "$actor_id" \
  "${provider_args[@]}" --apply
spectorque lifecycle-read "$provider" "${provider_args[@]}" > observed.json
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot observed.json --item "$story_id" --json
done
```

Una captura contiene como máximo 1 MB y esta ruta necesita todos los elementos
seleccionados: `--account-id`, `--apply` y `--recover` se detienen si no caben. Para
aplicar, captura de nuevo con menos `--ids`, conserva entre ellos los predecesores de cada
historia y vuelve a preparar el cambio. Un plan pertenece a su captura: con los archivos
anteriores y menos IDs se rechaza.

Un predecesor cuya descripción no se pudo leer bloquea las historias que dependen de él,
como `unobserved-predecessor`. Ocurre cuando Jira omite la descripción, cuando Azure no
confirma que una vacía lo está o cuando supera los 100.000 caracteres tal como se captura.
Inspecciona ese elemento, corrige su acceso o acorta su texto y captura de nuevo.

Un predecesor que no está en la captura bloquea los elementos que dependen de él, como
`unobserved-predecessor`, con todos los proveedores y también cuando está cerrado. Una
captura de GitHub Projects registra como dependencias las issues que bloquean a otra, así
que una issue bloqueada por otra sin tarjeta en el Project, cerrada o no, no tiene ninguna
actualización planificada.

Un campo que una captura registra como `forbidden` (sin permiso) se distingue de uno
desconocido: tiene su propio estado, bloquea las operaciones de ese elemento con el motivo
`forbidden` y el terminal lo indica. Solo las capturas de GitHub Projects pueden
registrarlo. Las lecturas de Jira y Azure DevOps registran la falta de acceso como
desconocida, o fallan.

No se puede confirmar una retirada sin acceso o sin lectura. `--retire-item` con
`--retire-field` necesita una captura del proveedor que registre el campo como vacío, o una
captura completa y sin filtro de GitHub Projects que no contenga el elemento. La retirada
de un elemento de Jira o Azure DevOps que ya no existe no se puede confirmar, porque el
proveedor no distingue un borrado de una pérdida de acceso.

### Aceptar cada cambio de significado

Desde la 0.6.1 la protección del significado también lee cada actualización
seleccionada. Por cada frase que pierde o cambia una obligación, una cantidad,
una prohibición o un identificador, y por cada frase que se quita, la terminal
muestra el texto actual y el nuevo y pide escribir `aceptar 1`, `aceptar 2`, etc.
(`accept 1` si la captura está en inglés). El digest del lote se pide al final.
Cualquier otra respuesta, también Ctrl+D o una entrada cerrada, cancela todo el
lote: el comando lo dice, informa `declined` y sale con código 2. Ctrl+C detiene
el comando. En ambos casos no se escribe nada. En el paso manual de Jira el lote
ya ha empezado: si la entrada termina ahí, o con Ctrl+C, la incidencia se vuelve a
leer. El cambio queda `uncertain` y el lote se detiene, salvo que la edición
guardada se verifique; entonces el lote sigue con la operación siguiente. El cambio de la reserva pregunta una
vez por historia, tanto al subirla a 60 minutos como al restaurarla. La vista
previa de `--plan-for` sin `--apply` muestra la misma lista en la salida de error
y no cambia el plan de la salida estándar. Pegar solo el digest ya no aprueba
un lote así.

Mover o añadir frases y cambiar el formato no hace preguntar. Un elemento de
lista se lee con la obligación de la frase que lo introduce, así que moverlo de
`El sistema NO DEBE:` a `El sistema DEBE:` sí hace preguntar, y se muestra como
`[NO DEBE] cobrar tarjetas`. Esa frase tiene que terminar en dos puntos, y solo
los elementos de lista toman su obligación. Una fila de tabla se lee como una sola
frase, y una frase que sigue en otra línea, como frases separadas, así que
partirla de otra forma puede hacer preguntar. La comprobación compara palabras, así que
también puede preguntar por algunos cambios que conservan el significado, como
`60 minutos` por `1 hora`, una prohibición reformulada o una frase dividida en
dos. También pregunta si se añade una cantidad o una obligación a una frase
existente.

La comprobación no entiende el texto. En general, **no** avisa si cambia
cualquier otra palabra de una frase que conserva sus términos de la lista. Por
ejemplo:

- Otro sujeto, verbo o valor: `El administrador DEBE aprobar` por `El usuario DEBE aprobar`, también entre filas de una tabla.
- Una etiqueta de alcance con otras palabras al lado: `Fuera de alcance: reembolsos` por `En alcance: reembolsos`, `Fuera del alcance` por `Dentro del alcance`, o elementos movidos entre esas listas.
- Negaciones fuera de su lista: `cannot` por `can`, o quitar `jamás`.
- Obligaciones sin un verbo modal de la lista: `es obligatorio` por `es opcional`.
- Un matiz añadido: `si es posible`.
- Una frase nueva que debilita otra: `Esto no se aplica a los pedidos premium.`
- Números escritos con palabras, comparaciones, signos y superíndices: `sesenta` por `noventa`, `<` por `>`, `-5` por `5`, `10²`.
- Unidades fuera de su lista (`%`, `ms`, segundos, minutos, horas, días, `MB`, `GB`): `5 semanas` por `5 años`.
- Elementos movidos bajo otro título, o bajo una frase introductoria sin dos puntos, y párrafos o filas de tabla movidos bajo cualquier frase introductoria.
- Letras parecidas de otro alfabeto, caracteres de ancho cero y texto oculto de otras formas que `hidden`, `display: none` o `visibility: hidden`, como un tamaño de letra cero.
- Destinos de enlaces, imágenes, menciones y otro contenido que no es texto.

La terminal muestra, encima de las preguntas, el valor completo original y el
nuevo de cada campo seleccionado. Léelos antes de escribir el digest: la lista de
cambios es una ayuda y no los sustituye.
El recibo registra el lote y su resultado, no estas aceptaciones.
`--recover` solo observa, así que no las pide.

### Verificar la actualización

La actualización directa también requiere una respuesta satisfactoria al PATCH de Azure. Si se pierde la respuesta o su registro, la recuperación relee el campo y mantiene el resultado incierto incluso ante una edición idéntica de la misma cuenta.

En Azure, la verificación y la recuperación requieren el HTML exacto en la revisión inmediatamente posterior y la cuenta autenticada como autora de la edición. Sin evidencia de autoría el resultado queda sin verificar.

Si Azure acepta la actualización pero pide, con `Retry-After`, una espera mayor de la que admite la verificación, el resultado queda incierto: espera ese tiempo y ejecuta el mismo comando con `--recover`.

Los criterios de aceptación escritos en Markdown no se actualizan directamente:
prepararlos, aprobarlos y escribirlos se rechaza con ese motivo. Lo mismo ocurre
con los criterios cuyo formato Azure no demostró, porque la lectura volvió a la
7.1 o la marca no es una que SpecTorque conozca: un plan los muestra bloqueados
con `unproven-format`, en cualquier sentido. Edítalos en Azure Boards.

Los pasos para reproducir de un bug solo se leen. Si el perfil los asigna, un
plan los muestra como `read-only`, sin frenar ningún otro campo, y no se pueden
retirar. Edítalos en Azure Boards.

Azure valida el parche y condiciona la escritura a la revisión del work item.
Jira comprueba que el campo sea editable y espera a que el operador haga el cambio
manual. Después pulsa Enter para pedir la relectura independiente. El recibo solo
queda verificado cuando la relectura coincide con los criterios resultantes aprobados. Conserva como
pendientes los resultados bloqueados, inciertos o sin verificar.

Antes de guardar una edición asistida, compara el campo completo y su revisión
actual con el original aprobado. Si difieren, cancela y captura un plan nuevo.
La verificación comprueba el ADF final y el historial completo acotado: una sola
edición posterior a los IDs del historial de la captura aprobada, del operador autenticado, que afecte
solo al campo de criterios, seguida de otra lectura sin cambios. Un historial
incompleto, varias ediciones intermedias, ausencia de IDs iniciales o más de 100 entradas
dejan la operación sin verificar. Esto detecta interferencias; la UI del proveedor
no ofrece al adaptador una condición atómica de revisión.

Comprueba la captura nueva y los criterios completos, incluida la prohibición
de cobro, antes de restaurar. El número 60 por sí solo resulta insuficiente.

## Restaurar y verificar

La restauración requiere otro lote aprobado ligado a la revisión recién leída.
Acepta el campo en la línea base o exactamente en el valor propuesto.
Un valor intermedio inesperado requiere reconciliación. Si la inspección
independiente confirma que todos los campos ya están en la línea base, omite el
lote vacío y registra esa línea base verificada. En otro caso, aplica las
restauraciones pendientes.
```sh
spectorque lifecycle-round-trip restore baseline.json "$story_keys" restore observed.json
spectorque lifecycle-reconcile restore/desired.json observed.json \
  --profile restore/profile.json --base-snapshot observed.json --plan-for "$actor_id" \
  "${provider_args[@]}" --apply
spectorque lifecycle-read "$provider" "${provider_args[@]}" > restored.json
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot restored.json --item "$story_id" --json
done
```

Compara cada campo completo restaurado con su línea base. Registra las ocho
observaciones reales por separado, cuatro a 60 minutos y cuatro restauradas a 30,
con tipo de evidencia, modo directo o asistido, alias del operador, tiempo
transcurrido, checksum del paquete y recibo. Conserva las observaciones faltantes.

## Recuperar una interrupción

Conserva las capturas, perfil, operador y selección originales del lote.
Para recuperar el cambio a 60 minutos usa este comando.
```sh
spectorque lifecycle-reconcile raise/desired.json baseline.json \
  --profile raise/profile.json --base-snapshot baseline.json --plan-for "$actor_id" \
  "${provider_args[@]}" --recover
```

Si los elementos seleccionados ya no caben en 1 MB, conserva los archivos originales e
indica en `--ids` solo los elementos que cambia el lote. La recuperación toma el plan de
esos archivos y relee solo sus operaciones. Una operación cuyo ID falte queda incierta.

Para una restauración interrumpida usa sus entradas originales de restauración.
La recuperación comprueba el recibo y relee las operaciones iniciadas.
Devuelve `complete: false` y código 2 mientras quede una operación sin verificar.
Los sucesores sin iniciar necesitan un plan nuevo. Ejecución y recuperación
comparten un bloqueo por lote. Un bloqueo de un proceso terminado requiere
inspeccionar el registro y confirmar que el ejecutor se ha detenido antes de retirarlo.

Las escrituras locales híbridas necesitan rutas, fragmentos y hashes del archivo
completo explícitos. Cada lote admite un campo local por archivo. La recuperación
contrasta el reemplazo aprobado con el hash del archivo original completo y con
el hash del resultado registrado. Los recibos antiguos sin ese hash quedan inciertos.
Las escrituras requieren Linux con procfs; en otros sistemas la capacidad es desconocida.
Otros editores no respetan el bloqueo: ciérralos antes de escribir.
Consulta los [límites de escritura local](lifecycle-local-writes.es.md).

Consulta la [cobertura y límites de los proveedores](lifecycle-provider-feasibility.md)
y la [reconciliación de campos](planning.md#reconcile-mapped-lifecycle-fields).
