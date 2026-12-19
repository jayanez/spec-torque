# Escrituras locales de Lifecycle

Las actualizaciones locales requieren POSIX y Python 3 en PATH. El asistente
usa descriptores de directorio y rechaza enlaces simbólicos, enlaces duros y
rutas fuera del espacio de trabajo. En Windows o sin las funciones necesarias
la capacidad queda como desconocida.

Se sincronizan el archivo temporal y el directorio tras renombrarlo. La
verificación también sincroniza el archivo observado y el directorio. El bloqueo
coordina las escrituras de SpecTorque. Otros editores no lo respetan: una
edición entre la última comparación y el renombrado puede perderse. Cierra
otros editores antes de aplicar cambios. Si falla la sincronización después
del renombrado, inspecciona el archivo antes de reintentar.
