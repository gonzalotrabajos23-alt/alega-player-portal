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
node --test integracion/alega-sync.test.js
```

Las pruebas usan filas ficticias y no se conectan a Supabase ni modifican datos.
