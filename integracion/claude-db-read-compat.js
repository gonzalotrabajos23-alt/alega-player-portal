/* AlegaDbCompat — puente Firestore-like del Ordenador Central.
 * Lectura: collection().get(), limit().get(), onSnapshot().
 * Escritura: put("coleccion/id", data) y write(jugadorId, data).
 * Requiere un cliente Supabase v2 autenticado; RLS sigue siendo la autoridad.
 */
(() => {
  "use strict";

  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const esMapa = value => value !== null && typeof value === "object" && !Array.isArray(value);
  // Firestore set(data, {merge:true}) fusiona mapas anidados; arrays y
  // valores escalares se sustituyen completos.
  function fusionarMapas(actual, patch) {
    const resultado = { ...(esMapa(actual) ? actual : {}) };
    for (const [clave, valor] of Object.entries(patch)) {
      resultado[clave] = esMapa(valor) && esMapa(resultado[clave])
        ? fusionarMapas(resultado[clave], valor)
        : clone(valor);
    }
    return resultado;
  }

  function crear(sb, opciones = {}) {
    if (!sb?.from || !sb?.channel) throw new Error("AlegaDbCompat necesita un cliente Supabase v2.");
    const tabla = opciones.tabla || "docs";
    const permitidas = new Set(opciones.colecciones || [
      "jugadores", "ejercicios", "hojas", "modelos", "cal", "pista"
    ]);
    const listenersLocales = new Map();

    function notificarEscrituraLocal(nombre) {
      for (const notificar of listenersLocales.get(nombre) || []) void notificar();
    }

    function validarColeccion(nombre) {
      if (!permitidas.has(nombre)) throw new Error("Colección no habilitada: " + nombre);
      return nombre;
    }

    async function comprobarStaff() {
      if (!sb.auth?.getUser) throw new Error("Se necesita una sesión de preparador.");
      const { data, error: authError } = await sb.auth.getUser();
      const user = data?.user;
      if (authError || !user) throw new Error("Inicia sesión para guardar cambios.");
      const { data: perfil, error: perfilError } = await sb
        .from("perfiles")
        .select("rol,activo,debe_cambiar_password,recovery_required,op_id")
        .eq("id", user.id)
        .maybeSingle();
      if (perfilError) throw new Error("No se pudo verificar el perfil de preparador.");
      if (!perfil || perfil.rol !== "preparador" || !perfil.activo ||
          perfil.debe_cambiar_password || perfil.recovery_required || perfil.op_id) {
        throw new Error("La cuenta no tiene permisos para modificar el ordenador central.");
      }
    }

    async function eliminarDocumento(nombre, id, message) {
      validarColeccion(nombre);
      await comprobarStaff();
      const { error: deleteError } = await sb.from(tabla)
        .delete()
        .eq("coleccion", nombre)
        .eq("id", id);
      if (deleteError) throw new Error("No se pudo eliminar " + nombre + "/" + id + ": " + deleteError.message);
      notificarEscrituraLocal(nombre);
      if (message && typeof opciones.onMessage === "function") opciones.onMessage(message);
      return { coleccion: nombre, id, deleted: true };
    }

    async function put(path, data, message) {
      if (typeof path !== "string") throw new Error("La ruta del documento no es válida.");
      const partes = path.split("/");
      if (partes.length !== 2 || !partes[1]?.trim()) {
        throw new Error("La ruta debe tener el formato coleccion/id.");
      }
      const coleccion = validarColeccion(partes[0]);
      const id = partes[1];
      // Compatibilidad exacta con put(path,data,ok) del Artifact:
      // data truthy => set; data falsy => delete.
      if (!data) return eliminarDocumento(coleccion, id, message);
      if (typeof data !== "object" || Array.isArray(data)) {
        throw new Error("El documento debe ser un objeto.");
      }
      let copia;
      try {
        copia = JSON.parse(JSON.stringify(data));
      } catch {
        throw new Error("El documento contiene datos no serializables.");
      }
      await comprobarStaff();
      const { data: guardado, error: saveError } = await sb
        .from(tabla)
        .upsert({
          coleccion,
          id,
          data: copia,
          updated_at: new Date().toISOString()
        }, { onConflict: "coleccion,id" })
        .select("coleccion,id,updated_at")
        .maybeSingle();
      if (saveError) throw new Error("No se pudo guardar " + path + ": " + saveError.message);
      if (!guardado) throw new Error("No se pudo confirmar el guardado de " + path + ".");
      notificarEscrituraLocal(coleccion);
      // Señal síncrona de una escritura ya confirmada en Supabase.
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("alega:document-written", {
          detail: { coleccion, id, data: clone(copia) }
        }));
      }
      if (message && typeof opciones.onMessage === "function") opciones.onMessage(message);
      return guardado;
    }

    // En el HTML original, write(pid, data, mensaje) actualiza la ficha del jugador.
    function write(pid, data, message) {
      if (typeof pid !== "string" || !pid.trim()) throw new Error("Falta el identificador del jugador.");
      return put("jugadores/" + pid, data, message);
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
        metadata: Object.freeze({ fromCache: false }),
        forEach(fn) { docs.forEach(fn); }
      });
    }

    async function obtenerDocumento(nombre, id) {
      const { data, error } = await sb.from(tabla)
        .select("id,data")
        .eq("coleccion", nombre)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Error leyendo " + nombre + "/" + id + ": " + error.message);
      return data || null;
    }

    function referenciaDocumento(nombre, id) {
      if (typeof id !== "string" || !id.trim() || id.includes("/")) {
        throw new Error("El ID del documento no es válido.");
      }
      return Object.freeze({
        id,
        async get() {
          const row = await obtenerDocumento(nombre, id);
          return row ? documento(row) : Object.freeze({ id, exists: false, data: () => undefined });
        },
        async set(data, config = {}) {
          let value = clone(data);
          if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("El documento debe ser un objeto.");
          }
          if (config?.merge) {
            if (typeof sb.rpc !== "function") throw new Error("El cliente Supabase no admite las RPC de escritura atómica; aplica la migración antes de usar merge.");
            await comprobarStaff();
            const { data: guardado, error } = await sb.rpc("alega_docs_set_merge", {
              p_coleccion: nombre,
              p_id: id,
              p_patch: value
            });
            if (error) throw new Error("No se pudo fusionar " + nombre + "/" + id + ": " + error.message);
            if (!guardado) throw new Error("No se pudo confirmar la fusión de " + nombre + "/" + id + ".");
            notificarEscrituraLocal(nombre);
            if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
              window.dispatchEvent(new CustomEvent("alega:document-written", {
                detail: { coleccion: nombre, id, data: clone(guardado.data) }
              }));
            }
            return guardado;
          }
          return put(nombre + "/" + id, value);
        },
        async update(patch) {
          if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
            throw new Error("La actualización debe ser un objeto.");
          }
          if (typeof sb.rpc !== "function") throw new Error("El cliente Supabase no admite las RPC de escritura atómica; aplica la migración antes de usar update.");
          await comprobarStaff();
          const { data: guardado, error } = await sb.rpc("alega_docs_update", {
            p_coleccion: nombre,
            p_id: id,
            p_patch: clone(patch)
          });
          if (error) throw new Error("No se pudo actualizar " + nombre + "/" + id + ": " + error.message);
          if (!guardado) throw new Error("No se pudo confirmar la actualización de " + nombre + "/" + id + ".");
          notificarEscrituraLocal(nombre);
          if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
            window.dispatchEvent(new CustomEvent("alega:document-written", {
              detail: { coleccion: nombre, id, data: clone(guardado.data) }
            }));
          }
          return guardado;
        },
        async delete() {
          return eliminarDocumento(nombre, id);
        }
      });
    }

    function doc(path) {
      if (typeof path !== "string") throw new Error("La ruta del documento no es válida.");
      const partes = path.split("/");
      if (partes.length !== 2 || !partes[1]?.trim()) {
        throw new Error("La ruta debe tener el formato coleccion/id.");
      }
      return referenciaDocumento(validarColeccion(partes[0]), partes[1]);
    }

    function coleccion(nombre) {
      validarColeccion(nombre);

      function consulta(maximo = null) {
        const api = {
          doc(id) { return referenciaDocumento(nombre, id); },
          async get() {
            const crearQuery = () => sb.from(tabla)
              .select("id,data")
              .eq("coleccion", nombre)
              .order("id");
            if (Number.isInteger(maximo) && maximo >= 0) {
              const { data, error } = await crearQuery().limit(maximo);
              if (error) throw new Error("Error leyendo " + nombre + ": " + error.message);
              return snapshot(data || []);
            }
            // PostgREST limita por defecto cada respuesta (normalmente 1.000 filas).
            // Firestore get() devuelve la colección completa: paginamos con orden estable.
            const filas = [];
            const tamanoPagina = 1000;
            for (let desde = 0; ; desde += tamanoPagina) {
              const { data, error } = await crearQuery().range(desde, desde + tamanoPagina - 1);
              if (error) throw new Error("Error leyendo " + nombre + ": " + error.message);
              const pagina = data || [];
              filas.push(...pagina);
              if (pagina.length < tamanoPagina) break;
            }
            return snapshot(filas);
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
              try {
                do {
                  recargaSolicitada = false;
                  let actual;
                  try {
                    actual = await api.get();
                  } catch (e) {
                    if (activo && typeof fail === "function") fail(e);
                    continue;
                  }
                  if (activo) next(actual);
                } while (activo && recargaSolicitada);
              } finally {
                pendiente = false;
              }
            };

            if (!listenersLocales.has(nombre)) listenersLocales.set(nombre, new Set());
            listenersLocales.get(nombre).add(notificar);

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
                  void notificar();
                } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                  if (activo && typeof fail === "function") fail(new Error("Realtime no disponible: " + status));
                }
              });

            return () => {
              activo = false;
              listenersLocales.get(nombre)?.delete(notificar);
              if (listenersLocales.get(nombre)?.size === 0) listenersLocales.delete(nombre);
              void sb.removeChannel(channel);
            };
          }
        };
        return Object.freeze(api);
      }

      return consulta();
    }

    return Object.freeze({ collection: coleccion, doc, put, write, comprobarStaff });
  }

  window.AlegaDbCompat = Object.freeze({ crear });
})();
