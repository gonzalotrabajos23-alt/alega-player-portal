# Integración del Ordenador Central

Este módulo está aislado en la rama `integracion-ordenador-central`. No se carga en producción.

## Requisito

El Ordenador Central debe disponer de un cliente Supabase autenticado como preparador. No se debe incluir una clave `service_role` en el navegador.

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

Las funciones devuelven los registros originales de Supabase, sin transformar ni sobrescribir la prescripción.

## Estado

- Adaptador aislado; no desplegado.
- No modifica el esquema ni las políticas RLS.
- Pendiente: integrarlo en el HTML real del Ordenador Central y probar con una tarea de prueba autorizada.


## Pruebas locales

Con Node.js instalado, desde la raíz del repositorio:

```bash
node --test integracion/*.test.js
```

Las pruebas usan datos y clientes simulados; no se conectan a Supabase ni modifican datos. La misma orden se ejecuta automáticamente en GitHub Actions al actualizar esta rama.

## Compatibilidad de lectura del Ordenador Central

Se ha añadido `claude-db-read-compat.js`, un adaptador **solo de lectura** que imita la parte de Firestore que ya aparece en el HTML compartido:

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

También admite `collection(nombre).limit(n).get()`. El snapshot ofrece `docs`, `size`, `empty` y `forEach`, y cada documento ofrece `id` y `data()`.

**Límites deliberados de esta fase:**
- No implementa `set`, `update` ni `delete`; no puede escribir ni borrar datos.
- No reemplaza aún `window.claude.use("db")` ni se debe conectar al HTML completo hasta verificar las llamadas reales a `put()` y `write()`.
- La lectura inicial funciona con las políticas actuales. Las notificaciones Realtime requieren aplicar la propuesta SQL revisada de `preparar-supabase.sql`.
- El callback se ejecuta tras establecer la suscripción y vuelve a leer la colección; no se entrega el payload crudo de Postgres.

Esta separación permite probar primero lectura y sincronización sin riesgo de alterar las fichas, lesiones, planificación o sesiones actuales.

Pruebas automatizadas del adaptador:

```bash
node --test integracion/claude-db-read-compat.test.js
```

Las pruebas utilizan un cliente Supabase simulado: comprueban lectura, límite, validación de colecciones, suscripción/cancelación y no escriben en la base de datos.
