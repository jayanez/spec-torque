# Reproducir el ejemplo de reservas sin conexión

[English guide](lifecycle-demo.md)

Usa Node.js 22.20 o posterior y la CLI de desarrollo instalada del mismo
candidato que las fixtures. Desde la raíz del repositorio o del paquete de la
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
2. **Compara en modo híbrido.** La demostración deriva una captura común
   sintética a 30 minutos y una copia local actual con el mismo valor. La
   captura externa sigue a 60 minutos. El perfil asigna la autoridad de este
   campo al lado local. El informe identifica un cambio externo y propone una
   actualización local para revisión. Los valores y perfiles usan IDs estables.
3. **Inspecciona el lote propuesto.** El predecesor desconocido bloquea la
   actualización. El plan tiene cero operaciones e indica
   `unobserved-predecessor`. Esto muestra cómo una captura incompleta afecta
   a la planificación.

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
