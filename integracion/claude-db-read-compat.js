/* AlegaDbCompat — adaptador de LECTURA para el Ordenador Central.
 * Reproduce la parte de lectura de la interfaz Firestore usada en el HTML:
 *   db.collection("jugadores").get()
 *   db.collection("jugadores").limit(1000).get()
 *   db.collection("jugadores").onSnapshot(snapshot => ...)
 *
 * No implementa set/update/delete. No sustituye aún a window.claude.use("db").
 * Requiere un cliente supabase-js v2 ya autenticado como preparador.
 */
(() => {
  "use strict";

  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

  function crear(sb, opciones = {}) {
    if (!sb?.from || !sb?.channel) throw new Error("AlegaDbCompat necesita un cliente Supabase v2.");
    const tabla = opciones.tabla || "docs";
    const permitidas = new Set(opciones.colecciones || [
      "jugadores", "ejercicios", "hojas", "modelos", "cal", "pista"
    ]);

    function validarColeccion(nombre) {
      if (!permitidas.has(nombre)) throw new Error("Colección no habilitada: " + nombre);
      return nombre;
    }

    function documento(row) {
      return Object.freeze({
        id: row.id,
        exists: true,
        data: () => clone(row.data)
      });
    }

    function snapshot(rows) {
      const docs = (rows || []).map(documento);
      return Object.freeze({
        docs,
        size: docs.length,
        empty: docs.length === 0,
        forEach(fn) { docs.forEach(fn); }
      });
    }

    function coleccion(nombre) {
      validarColeccion(nombre);

      function consulta(maximo = null) {
        const api = {
          async get() {
            let q = sb.from(tabla).select("id,data").eq("coleccion", nombre).order("id");
            if (Number.isInteger(maximo) && maximo >= 0) q = q.limit(maximo);
            const { data, error } = await q;
            if (error) throw new Error("Error leyendo " + nombre + ": " + error.message);
            return snapshot(data || []);
          },
          limit(n) {
            if (!Number.isInteger(n) || n < 0) throw new Error("El límite debe ser un entero no negativo.");
            return consulta(n);
          },
          onSnapshot(next, fail) {
            if (typeof next !== "function") throw new Error("onSnapshot necesita una función callback.");
            let activo = true;
            let pendiente = false;
            let recargaSolicitada = false;

            const notificar = async () => {
              if (!activo) return;
              if (pendiente) { recargaSolicitada = true; return; }
              pendiente = true;
              do {
                recargaSolicitada = false;
                try {
                  const actual = await api.get();
                  if (activo) next(actual);
                } catch (e) {
                  if (activo && typeof fail === "function") fail(e);
                }
              } while (activo && recargaSolicitada);
              pendiente = false;
            };

            const channel = sb.channel("alega-docs-" + nombre + "-" + Math.random().toString(36).slice(2));
            channel
              .on("postgres_changes", {
                event: "*",
                schema: "public",
                table: tabla,
                filter: "coleccion=eq." + nombre
              }, notificar)
              .subscribe(status => {
                if (status === "SUBSCRIBED") {
                  // Leer solo cuando el canal ya está conectado para no abrir
                  // una ventana entre la lectura inicial y la suscripción.
                  void notificar();
                } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                  if (activo && typeof fail === "function") fail(new Error("Realtime no disponible: " + status));
                }
              });

            return () => {
              activo = false;
              void sb.removeChannel(channel);
            };
          }
        };
        return Object.freeze(api);
      }

      return consulta();
    }

    return Object.freeze({ collection: coleccion });
  }

  window.AlegaDbCompat = Object.freeze({ crear });
})();
