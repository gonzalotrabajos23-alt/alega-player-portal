/* Alega Central ↔ Player — API de aplicación para el Ordenador Central.
 * Se crea después de autenticar con AlegaSync. No cambia ni guarda la hoja original.
 */
(() => {
  "use strict";

  function crear(sync) {
    if (!sync?.enviarTarea || !sync?.obtenerTareas || !sync?.obtenerRegistros) {
      throw new Error("El puente necesita una instancia válida de AlegaSync.");
    }
    const pendientes = new Map();

    function uuid() {
      if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
      throw new Error("Este navegador no permite generar identificadores seguros.");
    }

    async function claveSolicitud({ hoja, jugadores, fecha, tipo, observaciones }) {
      const identidad = JSON.stringify({
        hoja: hoja.model || hoja.data?.model || hoja.id || hoja.name || hoja.f || "",
        rows: hoja.rows,
        jugadores: [...jugadores].sort(),
        fecha, tipo, observaciones
      });
      // La clave se guarda en sessionStorage para reintentar un envío incierto.
      // No almacenar la prescripción ni los IDs en claro dentro del nombre de clave.
      if (!globalThis.crypto?.subtle?.digest || typeof TextEncoder !== "function") {
        throw new Error("Este navegador no permite proteger la clave de reintento.");
      }
      const digest = await globalThis.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(identidad)
      );
      const huella = [...new Uint8Array(digest)]
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
      return "alega-central-pending:" + huella;
    }

    function leerPendiente(clave) {
      try { return sessionStorage.getItem(clave) || pendientes.get(clave) || null; }
      catch { return pendientes.get(clave) || null; }
    }

    function guardarPendiente(clave, id) {
      pendientes.set(clave, id);
      try { sessionStorage.setItem(clave, id); } catch {}
    }

    function borrarPendiente(clave) {
      pendientes.delete(clave);
      try { sessionStorage.removeItem(clave); } catch {}
    }

    async function enviarHoja({ hoja, jugadores, fecha, tipo = "Fuerza", observaciones = "", solicitud_id } = {}) {
      // AlegaSync.obtenerPlantillas() devuelve { id, data }; el Artifact original
      // puede trabajar directamente con el documento plano. Admitimos ambos.
      const datosHoja = hoja?.data && typeof hoja.data === "object" ? hoja.data : hoja;
      const filas = datosHoja?.rows;
      if (!hoja || !Array.isArray(filas)) {
        throw new Error("Selecciona una hoja del Ordenador Central con filas.");
      }
      if (!Array.isArray(jugadores) || jugadores.length === 0 ||
          jugadores.some(id => typeof id !== "string" || !id.trim())) {
        throw new Error("Selecciona al menos un jugador válido.");
      }
      if (new Set(jugadores).size !== jugadores.length) {
        throw new Error("La selección contiene jugadores duplicados.");
      }
      const nombre = datosHoja.name || datosHoja.f || hoja.name || hoja.f || "Sesión de fuerza";
      const clave = await claveSolicitud({
        hoja: { ...hoja, rows: filas, name: nombre },
        jugadores, fecha, tipo, observaciones
      });
      const idSolicitud = solicitud_id || leerPendiente(clave) || uuid();
      if (!solicitud_id) guardarPendiente(clave, idSolicitud);
      const resultado = await sync.enviarTarea({
        jugadores,
        nombre,
        fecha,
        filas,
        tipo,
        observaciones,
        solicitud_id: idSolicitud
      });
      if (resultado?.confirmada) borrarPendiente(clave);
      return resultado;
    }

    async function consultar({ jugador_id, desde, hasta } = {}) {
      const [tareas, registros] = await Promise.all([
        sync.obtenerTareas({ jugador_id, desde, hasta }),
        sync.obtenerRegistros({ jugador_id })
      ]);
      const porTarea = new Map(registros.map(registro => [registro.tarea_id, registro]));
      return tareas.map(tarea => ({ ...tarea, registro: porTarea.get(tarea.id) || null }));
    }

    return Object.freeze({
      enviarHoja,
      consultar,
      cancelar: tareaId => sync.cancelarTarea(tareaId),
      escuchar: (onChange, onError) => sync.escucharCambios({ onChange, onError })
    });
  }

  window.AlegaCentralBridge = Object.freeze({ crear });
})();
