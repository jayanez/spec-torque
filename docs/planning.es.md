# Estado, hoja de ruta e impacto

La versión de desarrollo 0.5 lee los documentos del proyecto sin convertirlos. No requiere cuenta, modelo ni conexión para el análisis. La versión publicada 0.4 aún carece de estos comandos.

Desde la raíz del código fuente, con Node 22.20 o posterior de la serie 22, ejecuta lo siguiente.

```sh
npm ci
npm run build
node dist/cli.js status fixtures/es-draft --language es
node dist/cli.js roadmap fixtures/es-draft --language es
node dist/cli.js impact --base HEAD --language es
node --import tsx scripts/planning-demo.mjs --es
```

La demostración crea siete proyectos temporales y los elimina al terminar. Comprueba en Spec Kit por qué una reserva verificada conserva una tarea abierta. En Spec Kitty observa el orden de los eventos. En OpenSpec busca el diseño pendiente. En Kiro compara las casillas marcadas. En BMAD identifica la intervención humana. En ZeeSpec distingue la entrada técnica de un bloqueo. En Markdown observa el orden de reservas y pagos.

En el banco de trabajo abre **Estado y planificación**. El análisis local consulta los archivos guardados al pulsar un botón. En el navegador sin servidor solo se analiza el Markdown cargado. El impacto usa Git y parte de definiciones de requisitos y tareas modificadas. El informe indica posibles consecuencias que requieren revisión.

Los grupos de trabajo proceden de relaciones explícitas. No certifican que sea seguro ejecutar tareas simultáneamente. Una casilla marcada o un estado registrado tampoco garantizan que el producto funcione. La puntuación EPIC se calcula por separado.

Usa `--feature`, `--path` o `--changed` para acotar la lectura. El impacto requiere `--base` y no admite `--changed`. La herramienta MCP de consulta es `spectorque_status` con las vistas `status`, `roadmap` e `impact`. Con `--issues` se puede comparar la línea `Incidencias: #42` con un archivo local `issues.json` que contenga, por ejemplo, `[{"number":42,"state":"OPEN"}]`. Nunca se modifican las incidencias.

La cobertura estructurada de BMAD se centra en 7.2.0 y 7.2.1. Para v6 se conserva el análisis Markdown y se avisa sobre el estado de sprint. OpenSpec admite esquemas locales de versión 1 con archivos Markdown y patrones finales `*.md` o `**/*.md`. Al elegir un cambio se puede consultar el esquema de su proyecto fuera de esa carpeta. Si el mismo documento satisface varias reglas, se indica como evidencia compartida. Los formatos no reconocidos, las relaciones ambiguas y los datos exclusivos del IDE de Kiro requieren revisión. Consulta los [límites y las pruebas de compatibilidad](planning.md).
