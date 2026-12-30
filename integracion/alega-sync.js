/* AlegaSync — adaptador de datos del Ordenador Central.
 * Se carga después de supabase-js y se inicializa con el cliente autenticado
 * por central-auth.js. Lo utiliza el puente de asignación y seguimiento.
 *
 * No contiene claves ni credenciales. RLS de Supabase sigue siendo la autoridad.
 * La integración permanece aislada en una rama de validación; no está en producción.
 */
(() => {
  "use strict";

  const error = (message) => { throw new Error(message); };
  const uuid = () => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    error("Este navegador no permite generar identificadores seguros.");
  };

  function crear(sb) {
    if (!sb?.auth || !sb?.from) error("Se necesita un cliente Supabase autenticado.");

    async function comprobarConexion() {
      const { data: { user }, error: authError } = await sb.auth.getUser();
      if (authError || !user) error("Inicia sesión para conectar el Ordenador Central.");
      const { data: perfil, error: perfilError } = await sb
        .from("perfiles")
        .select("rol,activo,debe_cambiar_password,recovery_required,op_id")
        .eq("id", user.id)
        .maybeSingle();
      if (perfilError) error("No se pudo verificar el perfil.");
      if (!perfil || perfil.rol !== "preparador" || !perfil.activo ||
          perfil.debe_cambiar_password || perfil.recovery_required || perfil.op_id) {
        error("La cuenta no tiene permisos de preparador.");
      }
      return { conectado: true, rol: perfil.rol };
    }

    async function leerTodas(crearConsulta, descripcion) {
      const filas = [];
      const tamanoPagina = 1000;
      for (let desde = 0; ; desde += tamanoPagina) {
        const { data, error: qError } = await crearConsulta()
          .range(desde, desde + tamanoPagina - 1);
        if (qError) error("No se pudieron consultar " + descripcion + ": " + qError.message);
        const pagina = data || [];
        filas.push(...pagina);
        if (pagina.length < tamanoPagina) break;
      }
      return filas;
    }

    // Convierte las filas que ya utiliza el selector de plantillas de Alega Player
    // al JSONB que consume el portal de jugadores.
    function convertirFilas(rows) {
      let bloque = "";
      const ejercicios = [];
      (rows || []).forEach(r => {
        if (r && Object.prototype.hasOwnProperty.call(r, "b")) {
          bloque = r.b || "";
          return;
        }
        const nombre = r?.e ?? r?.c?.[0];
        if (!nombre) return;
        const series = r.s || [{ v: (r.c || []).slice(1, 7) }];
        ejercicios.push({
          bloque,
          ejercicio: nombre,
          obs: r.o ?? r.c?.[7] ?? "",
          series: series.map(x => ({
            reps: x?.v?.[0] ?? "",
            rir: x?.v?.[1] ?? "",
            kg: x?.v?.[2] ?? "",
            segs: x?.v?.[3] ?? "",
            percent_rm: x?.v?.[4] ?? "",
            rest: x?.v?.[5] ?? "",
            tempo: x?.v?.[6] ?? ""
          }))
        });
      });
      return ejercicios;
    }

    async function enviarTarea({
      jugadores, nombre, fecha, ejercicios, filas, tipo = "Fuerza",
      observaciones = "", solicitud_id = uuid()
    }) {
      await comprobarConexion();
      if (!Array.isArray(jugadores) || jugadores.length === 0) error("Selecciona al menos un jugador.");
      if (typeof nombre !== "string" || !nombre.trim()) error("La sesión necesita un nombre.");
      if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        error("La fecha debe tener formato AAAA-MM-DD.");
      }
      const [yyyy, mm, dd] = fecha.split("-").map(Number);
      const fechaUTC = new Date(Date.UTC(yyyy, mm - 1, dd));
      if (fechaUTC.getUTCFullYear() !== yyyy || fechaUTC.getUTCMonth() !== mm - 1 || fechaUTC.getUTCDate() !== dd) {
        error("La fecha indicada no existe.");
      }
      if (typeof tipo !== "string" || !tipo.trim()) error("El tipo de tarea no es válido.");
      if (typeof observaciones !== "string") error("Las observaciones deben ser texto.");
      ejercicios = ejercicios || convertirFilas(filas);
      if (!Array.isArray(ejercicios) || ejercicios.length === 0) error("La sesión no contiene ejercicios.");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(solicitud_id)) {
        error("El identificador de envío debe ser un UUID válido.");
      }

      if (jugadores.some(id => typeof id !== "string" || !id.trim())) {
        error("Los identificadores de jugador deben ser textos no vacíos.");
      }
      const ids = [...new Set(jugadores)].sort();
      if (ids.length !== jugadores.length) {
        error("Hay jugadores duplicados.");
      }
      const tareas = ids.map(jugador_id => ({
        solicitud_id, jugador_id, tipo, nombre: nombre.trim(), fecha,
        ejercicios, observaciones
      }));

      const { error: envioError } = await sb
        .from("tareas")
        .upsert(tareas, {
          onConflict: "solicitud_id,jugador_id",
          ignoreDuplicates: true
        });
      if (envioError) error("No se pudo enviar la sesión: " + envioError.message);

      const { data, error: verificacionError } = await sb
        .from("tareas")
        .select("jugador_id,tipo,nombre,fecha,ejercicios,observaciones")
        .eq("solicitud_id", solicitud_id);
      if (verificacionError) error("Envío realizado, pero no se pudo verificar. Reintenta con el mismo solicitud_id.");
      const filasConfirmadas = data || [];
      const confirmados = filasConfirmadas.map(x => x.jugador_id).sort();
      if (confirmados.length !== ids.length || ids.some((id, i) => id !== confirmados[i])) {
        error("La asignación no está completa. Reintenta con el mismo solicitud_id.");
      }
      // Un solicitud_id solo puede representar un envío inmutable. Si se reutiliza
      // por error con otra plantilla/fecha/destinatarios, no dar por buena una
      // asignación anterior que el upsert ignoreDuplicates habría dejado intacta.
      const estable = value => {
        if (Array.isArray(value)) return "[" + value.map(estable).join(",") + "]";
        if (value && typeof value === "object") {
          return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + estable(value[k])).join(",") + "}";
        }
        return JSON.stringify(value);
      };
      const esperado = {
        tipo, nombre: nombre.trim(), fecha, ejercicios, observaciones
      };
      if (filasConfirmadas.some(row =>
        row.tipo !== esperado.tipo ||
        row.nombre !== esperado.nombre ||
        row.fecha !== esperado.fecha ||
        (row.observaciones || "") !== esperado.observaciones ||
        estable(row.ejercicios) !== estable(esperado.ejercicios)
      )) {
        error("El solicitud_id ya existe con otra sesión. No se ha confirmado esta asignación.");
      }
      return { solicitud_id, jugadores: confirmados, confirmada: true };
    }

    async function obtenerJugadores() {
      await comprobarConexion();
      const data = await leerTodas(
        () => sb.from("docs").select("id,data").eq("coleccion", "jugadores").order("id"),
        "las fichas"
      );
      return data.map(x => ({
        id: x.id,
        nombre: x.data?.nom || x.id,
        dorsal: x.data?.dor ?? null,
        posicion: x.data?.pos ?? null,
        activo: true
      })).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    }

    async function obtenerPlantillas({ coleccion = "hojas" } = {}) {
      await comprobarConexion();
      if (!["hojas", "modelos"].includes(coleccion)) error("Colección de plantillas no válida.");
      return leerTodas(
        () => sb.from("docs").select("id,data").eq("coleccion", coleccion).order("id"),
        "las plantillas"
      );
    }

    async function obtenerTareas({ jugador_id, desde, hasta, incluirCanceladas = true } = {}) {
      await comprobarConexion();
      return leerTodas(() => {
        let q = sb.from("tareas").select("*")
          .order("fecha", { ascending: false }).order("id");
        if (jugador_id) q = q.eq("jugador_id", jugador_id);
        if (desde) q = q.gte("fecha", desde);
        if (hasta) q = q.lte("fecha", hasta);
        if (!incluirCanceladas) q = q.eq("cancelada", false);
        return q;
      }, "las tareas");
    }

    async function obtenerRegistros({ jugador_id, tarea_id } = {}) {
      await comprobarConexion();
      return leerTodas(() => {
        let q = sb.from("registros").select("*")
          .order("updated_at", { ascending: false }).order("tarea_id");
        if (jugador_id) q = q.eq("jugador_id", jugador_id);
        if (tarea_id) q = q.eq("tarea_id", tarea_id);
        return q;
      }, "los registros");
    }

    async function cancelarTarea(tarea_id) {
      await comprobarConexion();
      if (!tarea_id) error("Falta el identificador de la tarea.");
      const { data, error: qError } = await sb
        .from("tareas")
        .update({ cancelada: true })
        .eq("id", tarea_id)
        .eq("cancelada", false)
        .select("id,jugador_id,nombre,fecha,cancelada")
        .maybeSingle();
      if (qError) error("No se pudo cancelar la tarea: " + qError.message);
      if (!data) error("No se encontró una tarea activa o no tienes permiso para modificarla.");
      return data;
    }

    async function escucharCambios({ tablas = ["tareas", "registros"], onChange, onError } = {}) {
      await comprobarConexion();
      if (typeof onChange !== "function") error("escucharCambios necesita una función onChange.");
      const permitidas = new Set(["tareas", "registros"]);
      if (!Array.isArray(tablas) || !tablas.length || tablas.some(t => !permitidas.has(t))) {
        error("Solo se pueden escuchar cambios de tareas y registros.");
      }
      let activo = true;
      const canal = sb.channel("alega-central-" + uuid());
      tablas.forEach(tabla => {
        canal.on("postgres_changes", {
          event: "*",
          schema: "public",
          table: tabla
        }, payload => {
          if (activo) onChange({ tabla, payload });
        });
      });
      canal.subscribe(status => {
        if (activo && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          if (typeof onError === "function") onError(new Error("Realtime no disponible: " + status));
        }
      });
      return () => {
        activo = false;
        void sb.removeChannel(canal);
      };
    }

    return Object.freeze({
      comprobarConexion, obtenerJugadores, obtenerPlantillas, convertirFilas, enviarTarea,
      obtenerTareas, obtenerRegistros, cancelarTarea, escucharCambios
    });
  }

  window.AlegaSync = Object.freeze({ crear });
})();
