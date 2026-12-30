# Matriz de validación funcional del Ordenador Central

## Alcance y criterio

La prueba end-to-end con el HTML auténtico todavía está pendiente. Las pruebas automatizadas actuales utilizan fixtures y clientes Supabase simulados; no acreditan el recorrido real de asignación individual, recepción en Alega Player, registro del jugador y retorno al panel del preparador. No demuestra que todos los módulos del Artifact estén validados.

La validación de módulos se hará en dos niveles:
1. **Lectura:** comprobar que el módulo abre y presenta sus datos existentes sin guardar cambios.
2. **Escritura controlada:** usar únicamente registros temporales claramente identificados, confirmar que aparecen tras recargar y eliminarlos solo después de comprobar el resultado.

No utilizar fichas reales para pruebas destructivas ni borrar históricos. No probar operaciones de escritura sobre datos reales sin autorización explícita.

## Matriz por módulo

| Módulo original | Lectura a comprobar | Escritura controlada pendiente |
|---|---|---|
| Jugadores | Listado, ficha, sesiones, lesiones, RM y bienestar asociados | Crear y editar una ficha temporal; comprobar persistencia y borrado solo de esa ficha |
| Ejercicios | Catálogo, categorías, vídeos/fotos y datos de cada ejercicio | Crear, editar y borrar un ejercicio temporal |
| Hojas y modelos | Listados, apertura de plantilla y detalle de series | Guardar una hoja/modelo temporal y comprobar sustitución completa del documento |
| Asignación | Selección de jugadores y generación de hojas individuales | Automatizado con fixtures: asignación múltiple, hojas duplicadas, jugadores faltantes y reintento parcial. Prueba manual con ficha ficticia y Supabase real pendiente |
| Sesiones reales | Consulta de registros y estructura de series | Guardar una sesión real de prueba y verificar que no altera la hoja planificada |
| RM y objetivos | Lectura de marcas y objetivos por jugador | Guardar y volver a leer una marca temporal; confirmar que no afecta a otros jugadores |
| Lesiones | Lectura de lesiones activas e históricas | Crear/editar/cerrar una lesión ficticia; verificar que la ficha del jugador conserva el resto de campos |
| Calendario | Listado y apertura de eventos | Crear/editar/borrar un evento temporal |
| Pista | Consulta de las cargas/ejercicios de pista | Guardar y volver a leer una carga temporal |
| Bienestar | Consulta de registros importados | Probar importación TSV A:H con filas ficticias y verificar deduplicación; no hay conexión MCP automática con Google Sheets fuera de Claude |
| Copias de seguridad | Lectura de colecciones y generación de JSON | Exportar JSON y comprobar que contiene las seis colecciones; verificar límite de 1.000 filas del flujo original |

## Orden recomendado

1. Revisar visualmente todos los módulos en modo lectura.
2. Probar primero ejercicios y hojas/modelos con registros temporales.
3. Probar calendario y pista.
4. Probar jugadores, RM y lesiones con una ficha de prueba, sin tocar fichas reales.
5. Probar sesiones reales y bienestar con datos sintéticos.
6. Probar exportación de copia de seguridad.
7. Ejecutar asignación múltiple, reintento idempotente y cancelación en el entorno de prueba.

## Evidencia y estado

- **Pendiente (prueba manual end-to-end):** ejecutar el HTML original con autenticación real de preparador y ficha ficticia, asignar una hoja, recibirla en Alega Player, registrar la ejecución como jugador y comprobar el retorno al panel del Ordenador Central. No se considera superado por las pruebas automatizadas con fixtures.
- **Superado:** CI automatizada superada en el commit `f796f0deae4bae616725d4e83768c74baef38f38` de la rama limpia `integration/central-clean` (run push #434): 63 pruebas Node y 12 pruebas de navegador Playwright con Chromium; incluye bloqueo del cargador en los dominios del portal, merge recursivo Firestore, simulación de patches concurrentes por RPC, seguridad del servidor local, autorización/cancelación, respuesta tardía tras logout, respuesta tardía de carga de jugadores tras logout, errores tardíos de carga y Realtime tras logout, revocación externa de sesión Supabase, asignación múltiple con reintento parcial idempotente, bloqueo de hojas duplicadas por jugador sin saltarse al resto de jugadores seleccionados, limpieza de suscripciones Realtime obsoletas tras cierre/reapertura rápida del panel y cinco comprobaciones estáticas de seguridad/contrato de la migración SQL.
- **Superado (automatizado):** el panel descarta una respuesta de seguimiento que llega después del cierre de sesión; la prueba Playwright comprueba que no reaparecen datos del jugador.
- **Superado (automatizado):** `central-auth.js` invalida con `authGeneration` cualquier autorización que siga pendiente cuando Supabase emite `SIGNED_OUT`; Playwright reproduce el cierre de sesión durante la consulta del perfil y comprueba que no se vuelven a publicar `alegaSync`, `alegaCentralBridge` ni `alegaSupabase`. CI push #446, commit `cb0fc6e53071b5d84e7ac41b3e69b81c36c0bfa2`: 63 pruebas Node y 12 pruebas Playwright con Chromium, todas superadas.
- **Pendiente:** validación manual de lectura y escritura de los módulos secundarios enumerados arriba.
- **Superado (automatizado con RPC simulada):** dos escrituras concurrentes `set(...,{merge:true})` conservan ambos cambios; `update(patch)` no realiza lectura previa. La migración SQL que implementa estas RPC está preparada, pero todavía no está aplicada.
- **Pendiente (entorno Supabase de desarrollo):** aplicar la migración, comprobar atomicidad real bajo concurrencia y verificar permisos RLS con cuentas de preparador y jugador.
- **Pendiente:** asignación múltiple, reintentos y cancelaciones en escenarios controlados.
- **Bloqueo de seguridad resuelto en código, pendiente de despliegue aislado:** el cargador ahora bloquea la ejecución si comparte origen con Alega Player y mantiene la sesión del ordenador central en un origen distinto. La configuración pública de Supabase queda embebida y contrastada con `index.html`; no se usa `service_role`. No alojar el cargador en el dominio del portal.
- **Limitación conocida:** Google Sheets se importa mediante copia/pegado TSV de las columnas A:H; el MCP de Claude no está disponible en el portal independiente.

## Regla de promoción

No fusionar el PR ni desplegar a producción hasta revisar los resultados de esta matriz, confirmar el alcance de las rutas de escritura y hacer una última comprobación del estado de la base de datos.
## Comprobación de estado Supabase (solo lectura)

Comprobación realizada el 30-12-2026 sobre el proyecto actualmente conectado, sin ejecutar DDL ni modificar datos:

- Proyecto activo y saludable, PostgreSQL 17.12.
- No hay ramas de desarrollo Supabase disponibles en el proyecto; no se ha creado ninguna.
- El historial de migraciones no contiene `20261230_atomic_docs_writes`.
- Las funciones `alega_jsonb_deep_merge`, `alega_docs_set_merge` y `alega_docs_update` no existen en la base conectada. Por tanto, las rutas `set(data,{merge:true})` y `update(patch)` que dependen de esas RPC no están listas para uso en este proyecto.
- En `public.docs`, RLS está habilitado. Las policies actuales permiten SELECT a usuarios autenticados conforme a `private.es_staff()` o, para la colección `ejercicios`, a jugadores con identidad asociada. INSERT, UPDATE y DELETE requieren `private.es_staff()`.
- El rol `authenticated` dispone de privilegios SQL de tabla para SELECT/INSERT/UPDATE/DELETE; el acceso anónimo SELECT está denegado. Los privilegios de tabla no sustituyen las restricciones RLS.
- El asesor de seguridad mantiene una advertencia: protección de contraseñas filtradas desactivada. No se ha cambiado esta configuración.

**Conclusión:** la migración de escrituras atómicas sigue siendo una propuesta pendiente de entorno de desarrollo. No aplicar sobre producción como parte de esta integración.
- **Superado (CI #447):** el commit documental `38cc57e530f15bffb64105ce3da3a8cabfca7fa9` ejecutó correctamente el workflow: comprobación de sintaxis, 63 pruebas Node y 12 pruebas Playwright con Chromium; todos los pasos finalizaron correctamente.

## Revisión adicional del adaptador y esquema operativo

- **Corregido:** `alega-sync.js` convertía con `|| ""` los valores numéricos cero de reps, RIR, kg, segundos, descanso y tempo en cadenas vacías. Se ha cambiado a `?? ""` y añadido una prueba específica con ceros en todos los campos. CI push #448, commit `ddb86f77c97821b3a52068ae6295642a350a2312`: 64 pruebas Node y 12 pruebas Playwright Chromium, todas superadas.
- **Verificado en PostgreSQL:** existe el índice único `tareas_solicitud_jugador_uidx` sobre `(solicitud_id, jugador_id)`, requerido por el `upsert` idempotente del sincronizador.
- **Verificado en PostgreSQL:** `registros` tiene clave primaria sobre `tarea_id`, por lo que el modelo actual admite un registro por tarea; el puente de seguimiento indexa los registros por ese campo.
- **Verificado en PostgreSQL:** las policies de `tareas` permiten lectura a preparador o jugador propietario y escritura a preparador; las de `registros` limitan lectura a preparador/jugador propietario y escritura al jugador propietario con tarea activa. La integración no necesita ni añade políticas nuevas para estas dos tablas.
- **Pendiente:** prueba de concurrencia real de las RPC de `docs` y recorrido manual de módulos secundarios. No se han hecho escrituras de prueba sobre datos reales.

## Contraste con la vista de jugador en `main`

- **Discrepancia confirmada en `main`:** `alega-sync.js` conserva `tempo` y `percent_rm`, pero la función `previsto()` de `index.html` en `main` no representa esos dos campos. La rama conjunta `integration/central-mobile-review` añade su visualización en la prescripción del jugador; esta corrección aún no está desplegada ni validada manualmente con una cuenta autenticada.
- No se ha modificado `index.html` ni producción. La matriz y el README dejan esta limitación explícita. Si se decide incluir tempo en la prescripción visible al jugador, deberá implementarse y probarse en un cambio independiente del portal.

## Contraste de las plantillas existentes (consulta de solo lectura)

Snapshot del proyecto conectado el 30-12-2026, sin mostrar nombres, IDs ni contenido de las prescripciones:

- 6 documentos en `docs` de la colección `hojas`; los 6 tienen `pid`, `rows` como array y `f` en formato ISO `AAAA-MM-DD`.
- En esas plantillas se observaron 16 filas de ejercicio y 16 filas de bloque.
- Se observaron 35 series: 4 con vector `v` de 6 posiciones y 31 con vector de 7 posiciones.
- Las series están serializadas como objetos con la propiedad `v`; la conversión actual cubre ambos tamaños y conserva los valores cero. No se encontraron filas legacy `c` en estas plantillas actuales; ese formato se cubre mediante pruebas unitarias, no con los datos actuales.

## Auditoría estática del HTML original del Ordenador Central

Se ha recuperado y revisado el HTML original de la biblioteca de archivos (85.114 bytes; versión disponible en la biblioteca). El inventario de llamadas de datos confirma:

- Colecciones utilizadas: `jugadores`, `ejercicios`, `hojas`, `modelos`, `cal` y `pista`. Coinciden con el allowlist de `AlegaDbCompat`.
- Lecturas: `collection(nombre).onSnapshot(callback, error)` y `collection(nombre).limit(1000).get()`. El adaptador implementa ambas; el backup original aborta si recibe 1.000 filas o más, para no generar una copia truncada.
- Escrituras: `db.doc(path).set(data)` y `db.doc(path).delete()`. No se han encontrado llamadas originales a `update`, `set(...,{merge:true})` ni `collection().doc()` en este HTML. El adaptador conserva `set` como sustitución completa y el borrado.
- `write(id,data,ok)` escribe en `jugadores/id`; `put(path,data,ok)` utiliza rutas de las seis colecciones anteriores. La comprobación estática de las rutas observadas no encontró una colección fuera del allowlist.
- Servicios auxiliares: `downloads.save({filename,data})` y `mcp.callTool("Google Sheets","get_values",{spreadsheetId,range})`. El shim implementa esas firmas. Google Sheets queda como importación manual mediante pegado TSV A:H, no como lectura API automática.

**Alcance de esta conclusión:** la compatibilidad de las firmas de datos usadas por este HTML queda revisada estáticamente; esto no valida la ejecución manual de cada módulo ni cada una de sus operaciones con datos temporales. En particular, el uso de `set(...,{merge:true})` y `update()` solo aparece en la superficie de compatibilidad añadida, no en las llamadas observadas del HTML original.

## Ciclo de cierre de sesión del HTML original

- El HTML original mantiene en variables de ámbito global léxico los mapas de fichas y catálogos (`P`, `E`, `H`, `M`, `C`, `TR`) y registra seis listeners `onSnapshot` sin conservar sus funciones de cancelación.
- `central-auth.js` retira los puentes globales y emite `alega:central-logout`; el panel nuevo cierra su propia suscripción y limpia su vista. El HTML original no escucha ese evento ni vacía explícitamente sus mapas o DOM.
- **Resuelto en la capa de integración:** `central-session-guard.js` escucha `alega:central-logout` y reconstruye el `iframe srcdoc`. La navegación destruye el DOM, los bindings léxicos (`P`, `E`, `H`, `M`, `C`, `TR`), los callbacks pendientes y las seis suscripciones Realtime del documento anterior. Tras el nuevo documento, el Artifact espera a una autenticación nueva antes de volver a crear sus listeners. Se conserva solo el ID de reintento en `sessionStorage`, cuya clave es una huella SHA-256 del contenido; el puente ya no expone en claro la prescripción ni los IDs de jugador en esa clave. Playwright valida la destrucción de estado/DOM, logout correcto, `SIGNED_OUT`, respuesta tardía de perfil y rechazo de `signOut`. No se ha modificado el HTML original ni la sesión de producción.


## Validación del cierre de sesión del Artifact

- El cargador carga `central-session-guard.js` junto con los adaptadores. El guard reinicia el iframe solo cuando recibe el evento de cierre de sesión emitido tras un `signOut` correcto o una revocación `SIGNED_OUT`.
- La prueba Playwright `central-session-guard.browser.test.cjs` confirma que se destruyen el estado de memoria y el DOM del documento previo.
- La prueba `central-auth.browser.test.cjs` confirma el rechazo de `signOut` sin reinicio, la reconstrucción tras cierre correcto, el retorno a login tras `SIGNED_OUT` y que una respuesta tardía de perfil no puede restaurar una sesión anterior.

- CI push `52787402559`, commit `8f98f3e678cd648717f62d9370c285f65f7876ed`: **64 pruebas Node y 13 pruebas Playwright Chromium**, todas superadas; incluye el guard de sesión, los escenarios de logout/revocación y la transferencia/representación de `% RM`.

## Campos de prescripción no reflejados completamente en Alega Player

- El encabezado original define `v[4]` como `% RM`; ahora se conserva como `percent_rm` en el JSONB de `tareas` y se representa en el panel del preparador.
- `v[6]` (tempo) también se conserva y se muestra en el panel del preparador.
- En `main`, la vista del jugador no representa `percent_rm` ni `tempo`. La rama conjunta `integration/central-mobile-review` incorpora ambos campos en la prescripción del jugador; sigue pendiente la prueba visual/funcional autenticada y no se ha modificado producción.

## Inventario de escrituras del HTML original por módulo

| Módulo original | Ruta de persistencia | Datos principales | Estado de contraste |
|---|---|---|---|
| Ficha de jugador | `jugadores/{id}` | `nom`, `dor`, `pos`, `ses`, `les`, `tests`, `peso`, `obj`, `foto`, `wl` | Contrato estático revisado; escritura completa del documento vía `write()` |
| Catálogo de ejercicios | `ejercicios/{id}` | `n`, `z`, `b`, `m`, `mp`, `ms`, `src`, `v`, `foto` | Contrato estático revisado; alta, edición y borrado usan `put()` |
| Hojas de fuerza | `hojas/{id}` | `pid`, `f`, `name`, `model`, `rows`, `real` (cuando existe) | Adaptador de asignación cubierto por pruebas automatizadas; ejecución con el HTML auténtico y recorrido manual pendiente |
| Modelos de fuerza | `modelos/{id}` | `name`, `rows` y metadatos de plantilla | Contrato estático revisado; persistencia por `put()` |
| Calendario | `cal/{id}` | `f`, `t`, `h`, `k`, `ti`, `l`, `mo`, `n` | Contrato estático revisado; recorrido manual pendiente |
| Carga de pista | `pista/{fecha}` | `f`, `ex` | Contrato estático revisado; recorrido manual pendiente |
| Bienestar / RPE | `jugadores/{id}.wl` | Fecha, hora, intensidad, fatiga general/muscular, tratamiento, músculo y minutos | Importación TSV A:H contrastada; duplicidad de filas y guardado masivo requieren validación operativa |
| PDF y copia de seguridad | Descarga local; lectura de las seis colecciones | PDF de sesión y JSON de backup | No escriben en Supabase; backup aborta si una colección llega a 1.000 filas para evitar exportación truncada |

**Límite de validación:** esta tabla acredita el contrato de datos y las rutas de escritura observadas estáticamente, además de las pruebas automatizadas de adaptadores. No acredita un recorrido funcional completo del HTML auténtico ni de cada botón o caso de error. El flujo real Ordenador Central → Supabase → Alega Player → registro → retorno al panel sigue pendiente.

## Particularidad de la importación de bienestar

- El HTML original evita repetir un registro comparando `fecha + hora`, pero solo activa esa deduplicación cuando el campo hora (`h`) no está vacío.
- Si la hoja TSV entrega únicamente fecha y no hora, volver a importar las mismas filas puede añadirlas de nuevo. No se ha cambiado esta lógica: sin una clave de origen no es posible distinguir de forma segura una repetición de dos registros legítimos del mismo jugador y día.
- Antes de declarar idempotente toda la importación de bienestar, comprobar si la columna A de la hoja real siempre incluye hora y decidir la clave estable para las filas sin hora.


## Requisito de la migración de escrituras atómicas

- La revisión del HTML original no encontró llamadas a `set(...,{merge:true})` ni a `update(patch)`. Los módulos observados persisten mediante `put()`/`write()` y `delete()`.
- Por tanto, las RPC `alega_docs_set_merge` y `alega_docs_update` no son requisito para los flujos actualmente observados. Su migración sigue pendiente y será obligatoria únicamente antes de habilitar código que invoque esas operaciones.
- No se ha aplicado SQL a producción. La migración requiere validación en un entorno de desarrollo antes de habilitar esas firmas.

## Hallazgos adicionales de auditoría estática del HTML original

La revisión de los módulos de sesiones, fuerza/RM, lesiones y bienestar ha identificado los siguientes puntos. Son hallazgos de lectura de código; no se han reproducido con datos reales ni se ha modificado el HTML original.

### Bienestar / RPE — validación de importación insuficiente

- importText() convierte intensidad con parseInt() y fatigas/minutos con parseFloat(), pero solo rechaza NaN.
- Por tanto, cadenas parcialmente numéricas como 7abc pueden aceptarse como 7; intensidades decimales pueden truncarse; tampoco se comprueban los rangos esperados de intensidad, fatiga o minutos.
- La fecha se valida con una expresión regular de formato dd/mm/aaaa, pero no se comprueba que exista en el calendario. Una fecha imposible puede transformarse en un valor ISO inválido.
- La entrada manual comprueba que fatigas y minutos no estén vacíos, pero no valida por código sus rangos; los atributos min/max de los inputs no bastan porque el guardado se ejecuta mediante onclick y no mediante validación de envío de formulario.
- Riesgo: registros de bienestar con valores fuera de escala, fechas imposibles o valores truncados pueden incorporarse a la base y contaminar los resúmenes.
- Acción recomendada: validación estricta de fecha real y conversión numérica completa, con rangos acordados para cada campo. Añadir tests de importación antes de modificar el HTML.

### Fuerza / RM — atribución retrospectiva del peso corporal

- Al guardar el peso corporal, rsv asigna ese peso a todos los tests cuyo campo bw está vacío.
- La visualización de fuerza relativa también utiliza el peso corporal actual como fallback para tests sin bw.
- Riesgo: un peso corporal registrado hoy puede atribuirse retrospectivamente a RM antiguos. La evolución de fuerza relativa puede parecer más precisa de lo que realmente permiten los datos y no representar el peso corporal que tenía el jugador en la fecha del test.
- Acción recomendada: asociar el peso corporal a cada control cuando se realiza; no completar tests históricos con el peso actual. Si no existe peso contemporáneo, mostrar la fuerza relativa como no disponible para ese control.

### Sesiones reales — campos de prescripción no reflejados en la vista de ejecución original

- La conversión fromPlan() construye la ejecución inicial a partir de las series planificadas, pero solo incorpora repeticiones, kg, RIR y segundos.
- No traslada % RM, descanso ni tempo a la estructura que consume la tabla de ejecución del HTML original.
- Alcance: esto no demuestra pérdida en el documento de la hoja ni en el adaptador de asignación; identifica que esos campos no forman parte de la vista de ejecución original revisada. La rama conjunta del portal sí trabaja en representar % RM y tempo al jugador.
- Pendiente de decisión funcional: confirmar si el jugador debe ver también descanso y tempo en el registro de sesión real o si basta con la prescripción previa.

### Estado de validación

- Los tres puntos anteriores son hallazgos estáticos, no pruebas funcionales superadas ni fallos reproducidos en Supabase.
- No se ha modificado el HTML original, no se han alterado fichas ni históricos y no se han realizado escrituras en Supabase.
- Antes de corregirlos, acordar el contrato de datos y añadir pruebas de regresión; especialmente, no recalcular fuerza relativa histórica con un peso corporal actual.

### Fuerza relativa — referencias de rendimiento sin trazabilidad

- El HTML presenta umbrales fijos de fuerza relativa en sentadilla (1,00; 1,25; 1,50 y 2,00 × peso corporal) y los asocia a categorías de competición.
- En el código revisado no se identifica la fuente, población de referencia, protocolo de sentadilla, criterio de validez del RM ni estratificación por sexo/categoría corporal que justifique esas equivalencias.
- Riesgo: el usuario puede interpretar esas etiquetas como estándares normativos validados para ligas concretas, cuando el HTML no aporta evidencia ni condiciones de comparación.
- Acción recomendada: retirar la asociación directa a ligas o documentar una fuente y población comparable; si se mantienen, presentarlas explícitamente como referencias internas orientativas, no como baremos científicos ni criterios de selección.
