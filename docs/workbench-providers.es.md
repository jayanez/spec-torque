# Leer specs de proveedores en el Workbench independiente

[English guide](workbench-providers.md)

Esta guía corresponde al candidato instalado de 0.6.0. Usa el paquete revisado
que indique el [registro de cualificación](https://github.com/jayanez/spec-torque/issues/421).
La versión estable publicada sigue siendo 0.5.5. Abre el Workbench independiente
del candidato en su dirección local. Los pasos de conexión y lectura se realizan
en el navegador.

1. Abre **Fuentes**. **Repositorio local** es la opción inicial y usa los
   archivos Markdown del espacio de trabajo. Elige un proveedor para indicar su ámbito.
2. Introduce una credencial de lectura emitida para ese proveedor y ámbito.
   Usa los permisos mínimos disponibles e introduce la credencial en el formulario local.
3. Pulsa **Conectar**. El Workbench comprueba el ámbito seleccionado y muestra la
   cuenta autenticada cuando está disponible, junto con la hora de caducidad.
4. Pulsa **Leer y abrir en Analizar**. Consulta el resumen o elige un elemento para ver sus
   campos originales, su revisión y cobertura. **Actualizar y abrir en Analizar** toma una
   nueva captura.
5. Usa **Cambiar fuente…** para volver a Fuentes. Actualiza la captura si la sesión sigue abierta, desconecta o retoma la revisión anterior. Elegir otro proveedor cierra la conexión previa.

| Proveedor | Ámbito | Credencial |
|---|---|---|
| Azure Boards | Organización, nombre o ID del proyecto, ruta de área exacta e IDs separados por comas | Token de acceso de Microsoft Entra o PAT de la organización con lectura de elementos |
| Jira Cloud | Nombre del sitio antes de `.atlassian.net`, proyecto gestionado por el equipo, campo de criterios como `customfield_12345` e IDs o claves separados por comas | Correo de la cuenta y token de API compatible con el sitio |
| GitHub Projects | Usuario y número de proyecto personal en GitHub.com | Token con lectura del proyecto y acceso a los Issues enlazados que quieras consultar |

En Jira, los permisos del proyecto y de cada incidencia pueden ser distintos.
En GitHub, un proyecto visible puede contener tarjetas ocultas y la captura puede
alcanzar un límite de paginación. El resumen conserva la cobertura incompleta
aunque se hayan leído algunos elementos. Usa el origen, el ámbito, la fecha y la
revisión para identificar la observación.

El servidor local guarda la credencial en memoria durante un máximo de 30 minutos.
El navegador vacía el campo del token al enviar el formulario. Si no se puede
verificar un ámbito o el proveedor deniega el acceso, revisa el alcance y la
credencial antes de volver a conectar. El Workbench alojado, los hosts integrados
y MCP quedan fuera de esta ruta de lectura.

Para inspeccionar una captura sin conexión, elige **Inspeccionar un snapshot de
Lifecycle** en **Fuentes** y selecciona el JSON. El mismo selector reúne
la recarga local, la búsqueda en repositorios públicos de GitHub, los archivos y
carpetas Markdown, los borradores pegados y los ejemplos. La
[demostración de reservas](lifecycle-demo.es.md) usa capturas sintéticas en inglés
y español. El inspector también conserva la guía de captura por CLI.
