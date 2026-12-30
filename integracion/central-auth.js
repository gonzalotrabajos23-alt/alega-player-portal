/* Alega Central Auth — acceso Supabase para alojar el Ordenador Central fuera de Claude.
 * Carga después de supabase-js y claude-db-read-compat.js, antes del HTML/JS original.
 * No incorpora claves privilegiadas. El cliente queda sujeto a Auth y RLS.
 */
(() => {
  "use strict";

  function iniciar(config = {}) {
    const { url, key, dominio = "pruebas.alega.invalid", onMessage = () => {} } = config;
    if (!url || !key || !window.supabase?.createClient || !window.AlegaDbCompat) {
      throw new Error("Falta configuración de Supabase o cargar los adaptadores.");
    }

    const sb = window.supabase.createClient(url, key, {
      auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    let resolver;
    let rechazar;
    const ready = new Promise((resolve, reject) => { resolver = resolve; rechazar = reject; });
    let autenticado = false;
    let sync = null;
    // Invalida cualquier bootstrap de sesión que siga esperando una respuesta.
    let authGeneration = 0;

    const overlay = document.createElement("section");
    overlay.id = "alega-central-auth";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <style>
        #alega-central-auth{position:fixed;inset:0;z-index:2147483000;background:#0f1626;color:#e8edf7;display:grid;place-items:center;padding:20px;font:16px system-ui}
        #alega-central-auth[hidden]{display:none}
        #alega-central-auth form{width:min(360px,100%);display:grid;gap:12px;background:#18243a;border:1px solid #33415f;border-radius:12px;padding:24px;box-sizing:border-box}
        #alega-central-auth input,#alega-central-auth button{font:inherit;padding:12px;border-radius:7px;border:1px solid #52617b}
        #alega-central-auth button{background:#8fb0ff;color:#0f1626;font-weight:700;cursor:pointer}
        #alega-central-auth button:disabled{opacity:.55}
        #alega-central-auth p{margin:0;min-height:1.4em}
      </style>
      <form autocomplete="on">
        <h2>Ordenador central · Alega Cantabria</h2>
        <label>Usuario<input name="usuario" autocomplete="username" required autocapitalize="none"></label>
        <label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
        <button type="submit">Entrar</button>
        <p role="status" aria-live="polite"></p>
      </form>`;
    (document.body || document.documentElement).append(overlay);
    const form = overlay.querySelector("form");
    const status = overlay.querySelector("[role=status]");
    const button = form.querySelector("button");

    function mensaje(value) {
      status.textContent = value || "";
      try { onMessage(value); } catch {}
    }

    function limpiarSesion() {
      authGeneration++;
      const habiaSesion = autenticado || sync || window.alegaSync ||
        window.alegaCentralBridge || window.alegaSupabase;
      autenticado = false;
      sync = null;
      window.alegaSync = null;
      window.alegaCentralBridge = null;
      window.alegaSupabase = null;
      overlay.hidden = false;
      if (habiaSesion) window.dispatchEvent(new Event("alega:central-logout"));
    }

    async function autorizar() {
      const generation = authGeneration;
      const comprobarGeneracion = () => {
        if (generation !== authGeneration) throw new Error("La sesión ha cambiado durante la autenticación. Vuelve a iniciar sesión.");
      };
      // No declarar la sesión válida si faltan los adaptadores que conectan
      // el Artifact con las tablas de Alega Player.
      if (typeof window.AlegaSync?.crear !== "function" ||
          typeof window.AlegaCentralBridge?.crear !== "function") {
        throw new Error("No se han cargado los adaptadores del Ordenador Central. Recarga la página.");
      }
      const { data: { user } = {}, error: authError } = await sb.auth.getUser();
      comprobarGeneracion();
      if (authError || !user) throw new Error("Inicia sesión para continuar.");
      const { data: perfil, error: perfilError } = await sb
        .from("perfiles")
        .select("rol,activo,debe_cambiar_password,recovery_required,op_id")
        .eq("id", user.id)
        .maybeSingle();
      comprobarGeneracion();
      if (perfilError) throw new Error("No se pudo verificar tu perfil.");
      if (!perfil || perfil.rol !== "preparador" || !perfil.activo ||
          perfil.debe_cambiar_password || perfil.recovery_required || perfil.op_id) {
        throw new Error("La cuenta no tiene permisos de preparador o requiere completar una operación.");
      }
      // Evitar publicar puentes si SIGNED_OUT llegó mientras se consultaba el perfil.
      comprobarGeneracion();
      // El helper de autorización vive en el esquema privado de Postgres y no
      // se expone como RPC pública. La comprobación de perfil coincide con el
      // bootstrap existente; RLS vuelve a validar el rol en cada operación.
      autenticado = true;
      sync = window.AlegaSync.crear(sb);
      window.alegaSync = sync;
      window.alegaCentralBridge = window.AlegaCentralBridge.crear(sync);
      window.alegaSupabase = sb;
      overlay.hidden = true;
      resolver(sb);
      window.dispatchEvent(new Event("alega:central-authenticated"));
      return sb;
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      mensaje("Comprobando acceso…");
      const usuario = String(new FormData(form).get("usuario") || "").trim().toLowerCase();
      const password = String(new FormData(form).get("password") || "");
      const email = usuario.includes("@") ? usuario : usuario + "@" + dominio;
      try {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Usuario o contraseña incorrectos.");
        await autorizar();
      } catch (error) {
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
        mensaje(error.message || "No se ha podido iniciar sesión.");
      } finally {
        button.disabled = false;
      }
    });

    // Si Supabase cierra la sesión por expiración o revocación del refresh
    // token, retirar también los puentes que ya estaban publicados en window.
    sb.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT") limpiarSesion();
    });

    // Shim de compatibilidad para que el HTML original pueda seguir pidiendo
    // window.claude.use("db") sin cambiar su lógica de datos.
    const downloads = Object.freeze({
      save(file, content, mime = "application/octet-stream") {
        // La API original de Claude usa save({filename, data}).
        const filename = file && typeof file === "object" ? file.filename : file;
        const payload = file && typeof file === "object" ? file.data : content;
        const type = file && typeof file === "object"
          ? (payload instanceof Blob ? payload.type : (String(filename || "").endsWith(".json") ? "application/json" : mime))
          : mime;
        const blob = payload instanceof Blob ? payload : new Blob([payload ?? ""], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = String(filename || "alega-export");
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });
    function parsearTSV(texto) {
      const filas = [];
      let fila = [], celda = "", entreComillas = false;
      for (let i = 0; i < texto.length; i++) {
        const ch = texto[i];
        if (ch === '"') {
          if (entreComillas && texto[i + 1] === '"') { celda += '"'; i++; }
          else entreComillas = !entreComillas;
        } else if (ch === "\t" && !entreComillas) {
          fila.push(celda); celda = "";
        } else if ((ch === "\n" || ch === "\r") && !entreComillas) {
          if (ch === "\r" && texto[i + 1] === "\n") i++;
          fila.push(celda); celda = "";
          if (fila.some(valor => valor !== "")) filas.push(fila);
          fila = [];
        } else celda += ch;
      }
      if (entreComillas) throw new Error("Hay una celda con comillas sin cerrar.");
      fila.push(celda);
      if (fila.some(valor => valor !== "")) filas.push(fila);
      return filas;
    }

    function solicitarDatosSheets({ spreadsheetId, range }) {
      return new Promise((resolve, reject) => {
        const modal = document.createElement("section");
        modal.id = "alega-sheets-import";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-labelledby", "alega-sheets-title");
        modal.style.cssText = "position:fixed;inset:0;z-index:2147483100;background:#101827eF;display:grid;place-items:center;padding:18px;font:14px system-ui;color:#17202a";
        const card = document.createElement("div");
        card.style.cssText = "width:min(680px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:12px;padding:20px;box-shadow:0 12px 40px #0006";
        const title = document.createElement("h2");
        title.id = "alega-sheets-title";
        title.textContent = "Importar bienestar desde Google Sheets";
        title.style.cssText = "margin:0 0 8px;font-size:19px";
        const help = document.createElement("p");
        help.textContent = "Abre la hoja RPE Alega, copia las columnas A:H y pega aquí las celdas. Se conservará el formato original de importación.";
        help.style.cssText = "line-height:1.45;margin:0 0 10px";
        const detail = document.createElement("p");
        detail.textContent = "Hoja solicitada: " + range + " · ID: " + spreadsheetId;
        detail.style.cssText = "font-size:12px;color:#596579;overflow-wrap:anywhere;margin:0 0 12px";
        const area = document.createElement("textarea");
        area.setAttribute("aria-label", "Datos copiados de las columnas A a H");
        area.placeholder = "Pega aquí las filas copiadas de Google Sheets…";
        area.style.cssText = "display:block;width:100%;min-height:220px;resize:vertical;padding:10px;border:1px solid #9aa8b8;border-radius:7px;font:13px ui-monospace,monospace;box-sizing:border-box";
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        status.style.cssText = "min-height:1.3em;color:#9b332d;margin:8px 0";
        const actions = document.createElement("div");
        actions.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:12px";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancelar";
        const accept = document.createElement("button");
        accept.type = "button";
        accept.textContent = "Importar datos";
        accept.style.cssText = "background:#183b56;color:white;border:0;border-radius:7px;padding:10px 14px;font-weight:650";
        for (const button of [cancel, accept]) button.style.cssText += "cursor:pointer;padding:10px 14px;border:1px solid #9aa8b8;border-radius:7px";
        actions.append(cancel, accept);
        card.append(title, help, detail, area, status, actions);
        modal.append(card);
        (document.body || document.documentElement).append(modal);
        let cerrado = false;
        const cerrar = () => { if (!cerrado) { cerrado = true; modal.remove(); } };
        cancel.addEventListener("click", () => { cerrar(); reject(new Error("Importación de Google Sheets cancelada.")); });
        accept.addEventListener("click", () => {
          try {
            const values = parsearTSV(area.value);
            if (!values.length) { status.textContent = "Pega primero las filas copiadas de la hoja."; area.focus(); return; }
            if (values.some(row => row.length > 8)) { status.textContent = "Se han detectado más de 8 columnas. Copia únicamente A:H."; area.focus(); return; }
            cerrar();
            resolve({ payload: JSON.stringify({ values }) });
          } catch (error) {
            status.textContent = error.message || "No se pudieron interpretar las celdas.";
          }
        });
        modal.addEventListener("keydown", event => {
          if (event.key === "Escape") { cerrar(); reject(new Error("Importación de Google Sheets cancelada.")); }
        });
        area.focus();
      });
    }

    const mcp = Object.freeze({
      async callTool(server, tool, args = {}) {
        if (server !== "Google Sheets" || tool !== "get_values") {
          throw new Error("Solo está disponible la importación de valores de Google Sheets.");
        }
        if (args.spreadsheetId !== "1qHNV9HE6L1FrA_ldLUjV8YILUJwjO9XHypCYtngj_BI" ||
            args.range !== "'RPE Alega'!A:H") {
          throw new Error("La solicitud de Google Sheets no coincide con la hoja RPE Alega A:H.");
        }
        return solicitarDatosSheets(args);
      }
    });

    const previo = window.claude || {};
    window.claude = Object.assign({}, previo, {
      async use(servicio) {
        if (servicio === "downloads") return downloads;
        if (servicio === "mcp") return mcp;
        if (servicio === "db") {
          const cliente = await ready;
          return window.AlegaDbCompat.crear(cliente, { onMessage: mensaje });
        }
        throw new Error("Servicio no disponible: " + servicio);
      }
    });

    sb.auth.getSession().then(async ({ data, error }) => {
      if (error) throw error;
      if (data?.session) await autorizar();
      else overlay.hidden = false;
    }).catch(error => {
      overlay.hidden = false;
      mensaje(error.message || "Inicia sesión para continuar.");
    });

    return Object.freeze({
      sb,
      async salir() {
        const { error: signOutError } = await sb.auth.signOut({ scope: "local" });
        if (signOutError) throw new Error("No se pudo cerrar sesión: " + signOutError.message);
        limpiarSesion();
        mensaje("Sesión cerrada.");
      },
      get autenticado() { return autenticado; },
      get sync() { return sync; }
    });
  }

  window.AlegaCentralAuth = Object.freeze({ iniciar });
})();
