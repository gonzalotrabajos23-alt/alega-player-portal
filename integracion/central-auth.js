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

    async function autorizar() {
      const { data: { user } = {}, error: authError } = await sb.auth.getUser();
      if (authError || !user) throw new Error("Inicia sesión para continuar.");
      const { data: perfil, error: perfilError } = await sb
        .from("perfiles")
        .select("rol,activo,debe_cambiar_password,recovery_required,op_id")
        .eq("id", user.id)
        .maybeSingle();
      if (perfilError) throw new Error("No se pudo verificar tu perfil.");
      if (!perfil || perfil.rol !== "preparador" || !perfil.activo ||
          perfil.debe_cambiar_password || perfil.recovery_required || perfil.op_id) {
        throw new Error("La cuenta no tiene permisos de preparador o requiere completar una operación.");
      }
      // El helper de autorización vive en el esquema privado de Postgres y no
      // se expone como RPC pública. La comprobación de perfil coincide con el
      // bootstrap existente; RLS vuelve a validar el rol en cada operación.
      autenticado = true;
      if (window.AlegaSync) {
        sync = window.AlegaSync.crear(sb);
        window.alegaSync = sync;
        if (window.AlegaCentralBridge) {
          window.alegaCentralBridge = window.AlegaCentralBridge.crear(sync);
        }
      }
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
    const mcp = Object.freeze({
      async callTool() {
        throw new Error("La conexión con Google Sheets del entorno Claude no está disponible en el portal independiente.");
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
        autenticado = false;
        await sb.auth.signOut({ scope: "local" });
        overlay.hidden = false;
        mensaje("Sesión cerrada.");
      },
      get autenticado() { return autenticado; },
      get sync() { return sync; }
    });
  }

  window.AlegaCentralAuth = Object.freeze({ iniciar });
})();
