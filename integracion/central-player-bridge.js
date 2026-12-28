/* Alega Central ↔ Player — API de aplicación para el Ordenador Central.
 * Se crea después de autenticar con AlegaSync. No cambia ni guarda la hoja original.
 */
(() => {
  "use strict";

  function crear(sync) {
    if (!sync?.enviarTarea || !sync?.obtenerTareas || !sync?.obtenerRegistros) {
      throw new Error("El puente necesita una instancia válida de AlegaSync.");
    }

    async function enviarHoja({ hoja, jugadores, fecha, tipo = "Fuerza", observaciones = "", solicitud_id } = {}) {
      if (!hoja || !Array.isArray(hoja.rows)) {
        throw new Error("Selecciona una hoja del Ordenador Central con filas.");
      }
      const nombre = hoja.name || hoja.f || "Sesión de fuerza";
      return sync.enviarTarea({
        jugadores,
        nombre,
        fecha,
        filas: hoja.rows,
        tipo,
        observaciones,
        ...(solicitud_id ? { solicitud_id } : {})
      });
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
