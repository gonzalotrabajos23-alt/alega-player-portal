# Integración del Ordenador Central

Este módulo se ha extraído sobre `main` en la rama `integration/central-clean`, sin arrastrar el historial divergente de la rama de trabajo original. No se carga en producción.

## Requisito

El Ordenador Central debe disponer de una sesión Supabase autenticada como preparador. No se debe incluir una clave `service_role` en el navegador. `central-auth.js` crea esa sesión y proporciona el shim que permite mantener la llamada original `window.claude.use("db")`.

Cargar `alega-sync.js` después de la librería de Supabase y crear el adaptador con el cliente ya autenticado:

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>
<script src="./integracion/alega-sync.js"></script>
```

```js
const sync = window.AlegaSync.crear(sb);
await sync.comprobarConexion();
```

## Catálogos disponibles

```js
const jugadores = await sync.obtenerJugadores();
const hojas = await sync.obtenerPlantillas({ coleccion: "hojas" });
const modelos = await sync.obtenerPlantillas({ coleccion: "modelos" });
```

Las fichas devuelven el ID real de jugador utilizado por `tareas.jugador_id`, nombre y dorsal.

## Envío de una hoja existente

El adaptador admite las filas de plantilla que ya consume Alega Player:

```js
const resultado = await sync.enviarTarea({
  jugadores: ["ID_JUGADOR_1", "ID_JUGADOR_2"],
  nombre: hoja.name || hoja.f,
  fecha: "AAAA-MM-DD",
  filas: hoja.rows,
  tipo: "Fuerza"
});
```

Para reintentar un envío cuyo resultado no se pudo confirmar, conservar y reutilizar el mismo `solicitud_id` devuelto o generado para el envío original. No generar uno nuevo en un reintento.

## Retorno de datos

```js
const tareas = await sync.obtenerTareas({ desde: "AAAA-MM-DD" });
const registros = await sync.obtenerRegistros();
```

Las funciones devuelven los registros originales de Supabase, sin transformar ni sobrescribir la prescripción. `escucharCambios({onChange})` permite suscribirse a cambios de `tareas` y `registros`; requiere que ambas tablas estén en `supabase_realtime` y que el usuario autenticado tenga acceso de lectura según RLS.

## Estado de integración

- Adaptadores y pruebas en la rama limpia `integration/central-clean`; no desplegados en el portal de jugadores. La rama `integracion-ordenador-central` es la extracción anterior y no debe usarse como base.
- La configuración SQL de Realtime y permisos se aplicó y verificó previamente en Supabase: `docs`, `tareas` y `registros` están en `supabase_realtime`; `docs` usa replica identity FULL. Esta rama no vuelve a ejecutar la migración ni modifica el esquema.
- `authenticated` tiene SELECT/INSERT/UPDATE/DELETE en `docs`; las policies de escritura y borrado exigen `private.es_staff()`.
- Las cifras de filas de comprobaciones anteriores son snapshots históricos y no deben tomarse como inventario actual. Consultar la base de datos antes de cualquier intervención.
- Validado manualmente con el HTML completo original en navegador local: carga y autenticación, lectura de datos, asignación controlada a una ficha ficticia, recepción de la tarea en Alega Player, revisión de la prescripción y registro completo por el jugador. El panel del Ordenador Central recibió y mostró la ejecución. Esta prueba confirma el flujo principal bidireccional; no equivale a validar todos los módulos ni todos los escenarios operativos.




Las lecturas completas de colecciones y tablas están paginadas en bloques de 1.000 filas para evitar el límite por respuesta de PostgREST. Las consultas paginadas usan orden estable; se incluyen pruebas con más de 1.000 fichas, plantillas, tareas y registros.

## Servidor de prueba local

Los scripts `INICIAR-PRUEBA.bat` y `SERVIDOR-LOCAL.ps1` arrancan un servidor HTTP limitado a loopback. El servidor restringe las rutas al directorio del proyecto y no habilita CORS wildcard. Las comprobaciones estáticas de estas restricciones forman parte de CI.

## Pruebas locales

Con Node.js instalado, desde la raíz del repositorio:

```bash
node --test integracion/*.test.js
```

Las pruebas usan datos y clientes simulados; no se conectan a Supabase ni modifican datos. `set(data, {merge:true})` y `update(patch)` usan RPC SQL para aplicar las modificaciones en una única sentencia transaccional, evitando la carrera de lectura-modificación-escritura en escrituras concurrentes. El merge recursivo conserva mapas anidados y sustituye arrays completos. La prueba concurrente verifica que dos patches sobre ramas distintas del mismo mapa no se pisan. La misma orden se ejecuta automáticamente en GitHub Actions al actualizar esta rama.

## Cargar el HTML original sin volver a copiar el código

Se ha añadido [`cargar-ordenador-central.html`](./cargar-ordenador-central.html). Cuando tengas una copia descargada del Artifact original, se selecciona desde esa página: el cargador incorpora los adaptadores y la autenticación antes de ejecutar el HTML original. No exige pegar el código en el chat ni reconstruir los módulos. El archivo original no se modifica.

El cargador incorpora la URL y la clave `anon/public` de Supabase que ya utiliza el frontend (nunca `service_role`); al cambiar la configuración de Supabase debe actualizarse también este archivo. **El cargador debe alojarse en un origen web independiente tanto de `https://alega-player-portal.onrender.com` como de `https://alega-player-preview.onrender.com`.** El código del ordenador central se ejecuta en el origen del cargador, por lo que su almacenamiento de sesión queda separado del portal de jugadores. El propio cargador bloquea la ejecución si detecta que se sirve desde cualquiera de los dos orígenes del portal (producción o vista previa). No publiques este archivo dentro del dominio del portal ni interpretes el iframe como una frontera de seguridad: el HTML seleccionado se ejecuta con los permisos del origen anfitrión. Carga únicamente el Artifact original propio.

## Arranque del Ordenador Central fuera de Claude

`central-auth.js` muestra una pantalla de acceso, valida la cuenta de preparador y crea el cliente Supabase. Tras autenticarse, resuelve `window.claude.use("db")` con `AlegaDbCompat`, por lo que las funciones originales `put()` y `write()` pueden conservarse sin reescribirlas.

Orden de carga en el HTML independiente (antes del JavaScript original):

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>
<script src="./integracion/claude-db-read-compat.js"></script>
<script src="./integracion/alega-sync.js"></script>
<script src="./integracion/central-player-bridge.js"></script>
<script src="./integracion/central-auth.js"></script>
<script>
  window.ALEGA_CENTRAL_CONFIG = {
    url: "https://TU-PROYECTO.supabase.co",
    key: "TU_CLAVE_PUBLICABLE",
    dominio: "pruebas.alega.invalid"
  };
  window.AlegaCentralAuthInstance = window.AlegaCentralAuth.iniciar(window.ALEGA_CENTRAL_CONFIG);
</script>
<!-- A continuación se carga el HTML/JS original del Ordenador Central. -->
```

La clave publicable no es secreta; nunca copiar una clave `service_role`. La sesión se guarda en `sessionStorage`. Tras el acceso, el bootstrap expone `window.alegaSync` y `window.alegaCentralBridge`. La exportación local se proporciona mediante `downloads.save`. La importación de bienestar desde Google Sheets se mantiene compatible mediante una ventana de pegado: copia las columnas A:H de `RPE Alega` en Google Sheets y pégalas cuando el botón original de sincronización lo solicite. El parser TSV conserva las ocho columnas y devuelve el formato que espera `importText`, sin depender del MCP de Claude. **Límite heredado del Artifact:** la deduplicación de bienestar compara fecha y hora solo cuando la hora no está vacía; si la columna A contiene únicamente fecha, volver a importar puede duplicar registros. No se ha alterado esta semántica porque falta definir una clave estable que no descarte dos sesiones legítimas del mismo jugador y día. La prueba de navegador incluye tabuladores, saltos CRLF y comillas escapadas. El merge recursivo de `set(data,{merge:true})` se ejecuta mediante `alega_docs_set_merge`; `update(patch)` utiliza `alega_docs_update`. Ambas RPC son `SECURITY INVOKER` y las escrituras siguen sujetas a RLS. El SQL está en `integracion/migrations/20261230_atomic_docs_writes.sql`; es una migración propuesta y **no se ha aplicado en Supabase**. Hasta aplicar y validar esta migración en un entorno de desarrollo, no se debe desplegar una versión del adaptador que invoque estas RPC.

## Enviar una hoja y consultar su ejecución

El puente `window.alegaCentralBridge` permite asignar una hoja ya existente del Ordenador Central a los jugadores elegidos y consultar después las tareas junto a sus registros:

```js
const resultado = await window.alegaCentralBridge.enviarHoja({
  hoja: RL, // objeto de hoja actual: {name, f, rows, ...}
  jugadores: ["ID_JUGADOR_1", "ID_JUGADOR_2"],
  fecha: "AAAA-MM-DD",
  tipo: "Fuerza"
});

const historial = await window.alegaCentralBridge.consultar({ desde: "AAAA-MM-DD" });
const parar = await window.alegaCentralBridge.escuchar(evento => {
  // evento.tabla: tareas | registros
});
```

La asignación genera y conserva automáticamente un `solicitud_id` en `sessionStorage` mientras el resultado sea incierto; un reintento de la misma hoja, fecha y selección reutiliza ese ID. Tras confirmarse, elimina la clave pendiente. El portal evita duplicados por jugador y solicitud. El puente no asigna automáticamente al guardar una hoja: la llamada debe vincularse a una acción explícita de asignación en la interfaz.

## Compatibilidad de datos del Ordenador Central

Se ha añadido `claude-db-read-compat.js`, un adaptador que imita la lectura tipo Firestore del HTML compartido y añade escritura segura de documentos:

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>
<script src="./integracion/claude-db-read-compat.js"></script>
```

Con un cliente Supabase ya autenticado:

```js
const db = window.AlegaDbCompat.crear(sb);
const snap = await db.collection("jugadores").get();
snap.forEach(doc => {
  const ficha = doc.data();
  console.log(doc.id, ficha.nom);
});

const parar = db.collection("jugadores").onSnapshot(snap => {
  // Se ejecuta al conectar y cuando llega un cambio de esa colección.
});
```

También admite `collection(nombre).limit(n).get()` y referencias de documento con `collection(nombre).doc(id).get()`, `.set(data)`, `.set(data,{merge:true})`, `.update(patch)` y `.delete()`. `update(patch)` aplica una fusión superficial de primer nivel; `set(data,{merge:true})` realiza la fusión recursiva de mapas anidados descrita arriba. Las operaciones `.set(data,{merge:true})` y `.update(patch)` delegan la fusión en RPC SQL atómicas. `.set(data)` sin merge sigue siendo una sustitución completa del documento. El snapshot ofrece `docs`, `size`, `empty` y `forEach`, y cada documento ofrece `id`, `exists` y `data()`.

El puente implementa la API que utiliza el código original: `db.doc("coleccion/id").get()`, `.set(data)`, `.update(patch)` y `.delete()`. También conserva la semántica de `put(path,data,ok)` y `write(id,data,ok)`: ambas escriben con `set` cuando `data` es verdadero y eliminan el documento cuando es falso. `write(id,...)` apunta a `jugadores/id`.

Para guardar datos desde código nuevo del central:

```js
await db.put("hojas/ID", hoja, "Sesión guardada.");
await db.put("modelos/ID", modelo, "Modelo guardado.");
await db.put("cal/ID", evento, "Guardado en el calendario.");
await db.put("pista/ID", carga, "Carga de pista guardada.");
await db.write("ID_JUGADOR", ficha, "Ficha guardada.");
```

`put` hace upsert por la clave compuesta `(coleccion,id)`. `write` guarda el documento de `jugadores` cuyo ID se proporciona. Ambas operaciones verifican sesión y perfil de preparador, y RLS vuelve a validar el permiso en la base de datos. El mensaje es opcional; se muestra mediante `onMessage` si se configura al crear el adaptador.

**Límites deliberados de esta fase:**
- No implementa toda la API de Firestore; las operaciones confirmadas se limitan a las documentadas en este README.
- La definición original recuperada confirma que `write(id,data,ok)` apunta a `jugadores/id`, que `put(path,data,ok)` usa una ruta `coleccion/id`, y que ambas eliminan el documento cuando `data` es falsy. El tercer argumento `ok` es un texto de éxito, no un callback; el adaptador lo envía a `onMessage` después de confirmar la operación.
- El shim permite que `window.claude.use("db")` devuelva el adaptador y conserva las firmas recuperadas de `put()` y `write()`. El flujo principal de asignación y retorno ya se ha probado con el HTML completo y una ficha ficticia; quedan por validar las rutas menos frecuentes de escritura de los distintos módulos antes de habilitarlo en producción.
- Lectura, escritura, borrado y suscripciones Realtime ya cuentan con permisos y configuración en Supabase; las operaciones de escritura y borrado quedan limitadas a preparadores mediante RLS.
- El callback se ejecuta tras establecer la suscripción y vuelve a leer la colección; no se entrega el payload crudo de Postgres.

Esta separación ha permitido validar primero lectura y sincronización y, posteriormente, una asignación controlada con una ficha ficticia. No se debe asumir que todos los módulos secundarios están validados.

Pruebas automatizadas del adaptador:

```bash
node --test integracion/*.test.js
```

Las pruebas utilizan un cliente Supabase simulado: comprueban lectura, escritura, actualización, borrado, límites, validación de colecciones y suscripciones, así como dos patches concurrentes por RPC simulada; no escriben en la base de datos real. Un test estático adicional contrasta que la migración SQL y el allowlist del adaptador coincidan, que las funciones sean SECURITY INVOKER, que validen argumentos nulos y que no abran permisos a anon/public.

## Verificación del formato de prescripción

La conversión de filas se ha contrastado con el conversor que utiliza actualmente `index.html` de Alega Player y con la estructura real de los documentos `hojas` almacenados en Supabase:

- Las filas de bloque usan `{b}`.
- Las filas de ejercicio usan `{e,o,s}`.
- Cada serie contiene `v`, con seis o siete posiciones en las plantillas actuales.
- La conversión conserva ejercicio, bloque y observaciones; mapea `v[0]` a repeticiones, `v[1]` a RIR, `v[2]` a kg, `v[3]` a segundos, `v[5]` a descanso y `v[6]` a tempo. El tempo y `% RM` se conservan en los datos y se muestran en el panel del preparador; la vista actual del jugador todavía no los representa.
- `v[4]` corresponde a `% RM`: ahora se conserva como `percent_rm` en cada serie del JSONB de la tarea y se muestra en el panel de seguimiento del preparador. La vista actual del jugador todavía no representa `percent_rm` ni `tempo`; ese cambio de interfaz queda separado de esta integración.
- Las pruebas cubren plantillas actuales y filas antiguas con `c`.
- **Limitación de presentación detectada al contrastar con `index.html` de `main`:** el adaptador conserva `tempo` en el JSONB de la tarea y el panel del preparador lo representa, pero la vista actual del jugador no lo incluye en su función `previsto()`. Por tanto, no afirmar que el tempo se muestra al jugador hasta que se implemente y valide ese cambio en una versión separada del portal.

**Validación funcional real pendiente:** las pruebas Node y Playwright de esta rama usan fixtures y clientes Supabase simulados. Todavía no se ha ejecutado el Artifact HTML auténtico de Claude con una cuenta de preparador y una ficha ficticia para completar el recorrido asignación → portal del jugador → registro de ejecución → panel del preparador. No considerar ese flujo end-to-end validado hasta realizarlo.


## Cierre de sesión y destrucción del estado del ordenador central

El HTML original mantiene los mapas de datos en bindings léxicos globales y crea seis suscripciones Realtime sin conservar sus canceladores. Para no depender de modificar el Artifact ni de enumerar todos sus estados internos, el cargador incorpora `central-session-guard.js`.

Cuando `central-auth.js` emite `alega:central-logout` tras un cierre de sesión confirmado o un evento `SIGNED_OUT`, el guard reconstruye el `iframe srcdoc`. Esto destruye el documento anterior completo: DOM, bindings léxicos, formularios, callbacks pendientes y canales Realtime del cliente anterior. El nuevo documento vuelve a mostrar el inicio de sesión; el código original solo vuelve a conectar sus colecciones después de una nueva autenticación. La única información de asignación que sobrevive en `sessionStorage` es el ID de reintento asociado a una huella SHA-256 del contenido; no se guardan las filas ni los IDs de jugador en claro en la clave. Se conserva deliberadamente para que una asignación de resultado incierto siga siendo idempotente después de volver a entrar. Si Supabase rechaza `signOut`, no se emite el evento y el documento no se reinicia.

La prueba Playwright `integracion/browser/central-session-guard.browser.test.cjs` verifica que la reconstrucción elimina estado de memoria y DOM. `central-auth.browser.test.cjs` cubre cierre de sesión correcto, revocación `SIGNED_OUT`, respuesta tardía de perfil y rechazo de `signOut`. Esto resuelve la retención de datos en el documento anterior sin cambiar el HTML original ni las tablas de Supabase.

## Seguimiento de Alega Player desde el Ordenador Central

El cargador incorpora un panel flotante **Alega Player · Registros**. Tras iniciar sesión como preparador permite seleccionar un jugador y consultar sus tareas, estado de ejecución, detalle de series, comparación de prescripción frente a ejecución real, comentarios, molestias e incidencias. El panel es de solo lectura y actualiza la vista al recibir cambios Realtime mientras está abierto; al cerrarlo libera la suscripción. No modifica tareas ni registros.

## Estado de las pruebas automatizadas

CI superada en el commit `8f98f3e678cd648717f62d9370c285f65f7876ed` (run push `52787402559`): **64 pruebas Node y 13 pruebas de navegador Playwright con Chromium**, todas superadas. Incluye la conservación y visualización de `% RM` en el panel del preparador. Incluye la reconstrucción del iframe al cerrar sesión y la destrucción del estado del Artifact. Incluye el caso de fallo de `signOut` y una comprobación de autenticación fail-closed cuando falta cualquiera de los adaptadores. Las pruebas automatizadas usan fixtures y clientes Supabase simulados. El run #414 incluye cinco comprobaciones estáticas nuevas de la migración SQL: SECURITY INVOKER, allowlist, validación de nulos, upsert atómico y permisos de ejecución; además prueba asignación múltiple con reintento parcial idempotente, evita duplicar tareas si una asignación genera varias hojas para un jugador sin omitir a los demás jugadores seleccionados, verifica que las suscripciones Realtime antiguas se liberan si el panel se cierra y se abre rápidamente, y comprueba que errores tardíos de la carga de jugadores y de Realtime no pisan el estado de sesión cerrada, y una revocación/expiración de sesión comunicada por Supabase retira los puentes globales. Por separado, se completó una prueba manual real con el HTML original y una ficha ficticia en Supabase, cubriendo asignación, acceso de jugador, registro y retorno al panel del preparador.

Prueba de navegador del panel:

```bash
node --test integracion/browser/central-player-panel.browser.test.cjs
```


## Revisión de seguridad pendiente de producción

La revisión estática confirma que el cliente del navegador utiliza la clave publicable, no contiene `service_role`, verifica la identidad y el perfil de preparador y deja las operaciones sujetas a RLS. El adaptador valida las colecciones permitidas y comprueba el perfil antes de escribir o borrar documentos.

La consulta de Security Advisors del proyecto (29/12/2026) mantiene dos avisos preexistentes que deben revisarse antes de considerar endurecida toda la plataforma:
- `altas_pendientes`, `avisos` y `usuarios_reservados` tienen RLS activo sin políticas. Esto bloquea el acceso por RLS, pero debe confirmarse que es el comportamiento intencionado y que no se necesitan políticas para esos flujos.
- La protección de contraseñas filtradas de Supabase Auth está desactivada. Activarla mejora la política de credenciales.

Estos avisos no son causados por los adaptadores de esta integración y no se han cambiado tablas ni políticas durante esta revisión. La aprobación de producción requiere revisar su impacto con el responsable del proyecto.


El panel de seguimiento descarta las respuestas asíncronas que llegan después de cambiar de jugador, cerrar el panel o cerrar sesión; también descarta respuestas y errores tardíos de la carga del selector de jugadores y de las suscripciones Realtime. Así evita que una consulta iniciada con una sesión anterior vuelva a pintar datos o mensajes obsoletos en la interfaz. Estos comportamientos tienen pruebas Playwright específicas.


## Escrituras atómicas y migración SQL pendiente

Las escrituras parciales ya no realizan una lectura previa desde JavaScript. El adaptador invoca dos RPC:
- `alega_docs_set_merge`: upsert con merge recursivo JSONB dentro de una única operación PostgreSQL.
- `alega_docs_update`: merge superficial JSONB dentro de un único UPDATE, manteniendo la semántica de `update(patch)`.

Ambas funciones son `SECURITY INVOKER`, por lo que las políticas RLS de `public.docs` se aplican al usuario autenticado; no utilizan `service_role`. La migración propuesta está en `integracion/migrations/20261230_atomic_docs_writes.sql`.

**No se ha aplicado esta migración al proyecto Supabase de producción.** La revisión estática del HTML original no encontró llamadas a `set(...,{merge:true})` ni a `update(patch)`: las operaciones observadas usan `put()`/`write()` y `delete()`. Por tanto, las RPC no son requisito para los flujos actualmente observados del Artifact; sí lo serán si se habilita cualquier módulo que invoque esas dos operaciones. Antes de habilitarlas, deben probarse en una rama/entorno de desarrollo, incluyendo escrituras simultáneas sobre el mismo documento y permisos de preparador y jugador. No aplicar la migración en producción sin esa validación y aprobación.
