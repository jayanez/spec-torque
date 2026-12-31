# Reproducir el ejemplo de reservas sin conexión

[English guide](lifecycle-demo.md)

Para las conexiones directas de solo lectura del Workbench independiente (0.6.0 o posterior), consulta la [guía de proveedores](workbench-providers.es.md).

Usa Node.js 22.20 o posterior y una CLI instalada de la misma versión que las
fixtures (0.6.0 o posterior), con `git` en el `PATH`. Desde la raíz del repositorio o del paquete de la
CLI descomprimido, ejecuta la demostración con la ruta absoluta de la CLI.

```sh
node fixtures/lifecycle/replay.mjs /ruta/a/spectorque/dist/cli.js
```

Las seis líneas de salida cubren Azure DevOps, Jira Cloud y GitHub Projects en
inglés y español. La demostración inicia cada ejecución de la CLI con un
bloqueo de red aplicado al proceso de Node, prescinde de credenciales y elimina sus archivos temporales.

1. **Inspecciona una captura solo externa.** La historia muestra la regla de
   60 minutos y la prohibición separada de cobrar una reserva caducada. Azure
   conserva HTML, Jira conserva ADF y GitHub conserva Markdown. La dependencia
   desconocida sigue visible en la captura.
2. **Compara en modo híbrido.** La demostración confirma la especificación, el
   plan y la tarea en Markdown de cada idioma (`fixtures/lifecycle/git/`) en un
   repositorio Git temporal y los lee desde ese commit. La regla de 30 minutos
   confirmada da la captura común y la copia local. GitHub toma las líneas
   Markdown tal como están; Azure y Jira conservan su propio marcado HTML y ADF
   alrededor de la frase de Git. La captura externa sigue a 60 minutos. El
   perfil asigna la autoridad de los criterios al lado local. El informe
   identifica un cambio externo, propone una actualización local para revisión
   y da por igual el diseño de Git. Los valores y perfiles usan IDs estables.
3. **Inspecciona el lote propuesto.** El predecesor desconocido bloquea la
   actualización. El plan tiene cero operaciones e indica
   `unobserved-predecessor`. Esto muestra cómo una captura incompleta afecta
   a la planificación.

Antes de empezar, la demostración comprueba cada fixture de `SHA256SUMS`.

Las fixtures y la demostración usan datos sintéticos. Para verificar un
laboratorio real, sigue el [recorrido de la CLI instalada](lifecycle-sync.es.md).
La terminal muestra las operaciones seleccionadas y su digest. Azure puede
escribir directamente con una condición de revisión. Jira espera una edición
manual y la verifica mediante la lectura del campo y del historial. Tras una
interrupción, suministra las entradas originales a `--recover` y revisa
cualquier operación pendiente con una captura fresca. Consulta la
[matriz de capacidades](lifecycle-provider-feasibility.md#observed-candidate-capabilities)
para conocer el alcance de la evidencia de servicio.

Para inspeccionar las mismas capturas visualmente, abre **Inspeccionar una
captura de Lifecycle** en el workbench común y selecciona una fixture.
Consulta la [guía de inspección](planning.md#inspect-an-offline-lifecycle-snapshot).

## Capturar un Project personal de GitHub

Configura `SPECTORQUE_GITHUB_TOKEN` en el entorno del proceso local. Un token
personal clásico puede usar `read:project` para el Project personal. La
credencial también necesita acceso a los Issues que quieras capturar. Usa una
credencial dedicada con el menor acceso disponible para tu configuración.

```sh
spectorque lifecycle-read github-projects --tenant OWNER --project 7 --language es > github-capture.json
spectorque lifecycle-snapshot github-capture.json
```

Abre el archivo en el inspector Lifecycle del Workbench. La captura conserva
los IDs de las tarjetas y el contenido asociado, y distingue los campos del
Project del estado del Issue. El contenido inaccesible y los valores de campos
sin soporte producen cobertura parcial. Genera otra captura para actualizar
la observación. La ruta autenticada es de lectura para Projects personales
en GitHub.com. #475 cubre los Projects de organización y #281 las relaciones.

El Issue padre se identifica cuando también aparece en la captura. Cada Issue registra su tipo de issue y el ID del tipo como `type`, y lee sus subissues, los Issues que lo bloquean o a los que bloquea y el que duplica, hasta 100 por relación y 100 enlaces por elemento. Un Issue relacionado sin tarjeta en el Project se nombra por repositorio y número y no se lee. Una relación cortada, rechazada o no recibida queda parcial o desconocida, nunca vacía; un Issue cuyos bloqueos no se leyeron todos queda como parcial. La evidencia es sintética: ninguna lectura real ha usado todavía estos campos (#281).

Para cualquiera de los tres proveedores, abre **Preparar una captura del
proveedor** en el inspector Lifecycle del Workbench. Configura el ámbito y
prepara el comando de Bash o Zsh. Configura las credenciales en tu terminal,
ejecuta el comando e importa el JSON. El comando generado protege los archivos
de salida que ya existen.
