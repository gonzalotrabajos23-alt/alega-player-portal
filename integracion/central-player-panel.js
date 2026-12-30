/* Panel de solo lectura: seguimiento de tareas y registros recibidos desde Alega Player. */
(() => {
  "use strict";

  function iniciar() {
    if (document.getElementById("alega-player-monitor")) return;
    const host = document.createElement("div");
    host.id = "alega-player-monitor";
    host.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483000";
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host{font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#17202a}
        *{box-sizing:border-box}
        button,select{font:inherit}
        button{cursor:pointer;border:1px solid #9aa5b1;border-radius:8px;padding:8px 12px;background:#fff;color:#17202a}
        button:focus-visible,select:focus-visible{outline:3px solid #4b9bd8;outline-offset:2px}
        .launcher{background:#183b56;color:#fff;border-color:#183b56;box-shadow:0 3px 14px #0003;font-weight:650}
        .panel{display:none;position:absolute;right:0;bottom:52px;width:min(440px,calc(100vw - 28px));max-height:min(76vh,720px);overflow:auto;background:#fff;border:1px solid #cbd3da;border-radius:12px;box-shadow:0 8px 32px #0004}
        .panel.open{display:block}
        header{position:sticky;top:0;background:#f4f6f8;padding:12px 14px;border-bottom:1px solid #dce2e7;z-index:1}
        h2{font-size:16px;margin:0 0 8px}
        .tools{display:flex;gap:8px;align-items:center}
        select{min-width:0;flex:1;padding:8px;border:1px solid #aeb8c2;border-radius:8px;background:#fff;color:#17202a}
        .content{padding:12px 14px}
        .muted{color:#5d6872;font-size:12px}
        .task{border:1px solid #dce2e7;border-radius:9px;padding:10px;margin:0 0 10px}
        .task h3{font-size:14px;margin:0 0 4px}
        .status{font-size:12px;font-weight:650}
        .status.done{color:#18734a}.status.no{color:#a33a32}.status.pending{color:#76551b}.status.progress{color:#245f91}
        .section{margin-top:8px;padding-top:7px;border-top:1px solid #edf0f2}
        .line{font-size:12px;margin:3px 0;white-space:pre-wrap;overflow-wrap:anywhere}
        .error{color:#a33a32}
        .empty{padding:16px 4px;color:#59636d}
      </style>
      <button class="launcher" type="button" aria-expanded="false">Alega Player · Registros</button>
      <section class="panel" aria-label="Seguimiento de Alega Player">
        <header>
          <h2>Seguimiento de jugadores</h2>
          <div class="tools">
            <select aria-label="Seleccionar jugador"><option value="">Cargando jugadores…</option></select>
            <button class="refresh" type="button">Actualizar</button>
          </div>
          <div class="muted hint" aria-live="polite">Solo lectura · datos recibidos de Alega Player</div>
        </header>
        <div class="content" aria-live="polite"><div class="empty">Inicia sesión como preparador para consultar los registros.</div></div>
      </section>`;
    const $ = selector => root.querySelector(selector);
    const launcher = $(".launcher"), panel = $(".panel"), select = $("select"), content = $(".content"), hint = $(".hint");
    let stopRealtime = null, refreshTimer = null, requestSeq = 0, realtimeSeq = 0;

    const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[ch]));
    const fecha = value => {
      if (!value) return "Sin fecha";
      const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? m[3]+"/"+m[2]+"/"+m[1] : String(value);
    };
    const estado = tarea => {
      if (tarea.cancelada) return ["Cancelada","no"];
      if (tarea.registro?.estado === "completada") return ["Completada","done"];
      if (tarea.registro?.estado === "no_realizada") return ["No realizada","no"];
      if (tarea.registro?.estado === "en_curso") return ["En curso","progress"];
      return ["Pendiente","pending"];
    };
    function pintar(tareas) {
      if (!tareas.length) {
        content.innerHTML = '<div class="empty">No hay tareas asignadas para este jugador.</div>';
        return;
      }
      content.innerHTML = tareas.map(tarea => {
        const [label,kind] = estado(tarea), reg = tarea.registro || {};
        const series = Array.isArray(reg.series) ? reg.series : [];
        const ejercicios = Array.isArray(reg.plan) && reg.plan.length ? reg.plan : (tarea.ejercicios || []);
        const porSerie = new Map(series.map(s => [Number(s.orden)+":"+Number(s.serie),s]));
        const formato = s => [
          s?.kg != null && s.kg !== "" ? s.kg+" kg" : null,
          s?.reps != null && s.reps !== "" ? s.reps+" rep" : null,
          s?.rir != null && s.rir !== "" ? "RIR "+s.rir : null,
          s?.segs != null && s.segs !== "" ? s.segs+" s" : null,
          s?.percent_rm != null && s.percent_rm !== "" ? s.percent_rm+" % RM" : null,
          s?.rest != null && s.rest !== "" ? "descanso "+s.rest+" s" : null,
          s?.tempo != null && s.tempo !== "" ? "tempo "+s.tempo : null
        ].filter(Boolean).join(" · ");
        const resumen = ejercicios.flatMap((ejercicio,i) =>
          (Array.isArray(ejercicio.series) ? ejercicio.series : []).map((prevista,k) => {
            const real = porSerie.get(i+":"+(k+1));
            const estadoSerie = !real || real.realizado == null ? "pendiente" : real.realizado ? "hecha" : "no hecha";
            const previsto = formato(prevista);
            const valores = formato(real);
            return '<div class="line"><b>'+escape(ejercicio.ejercicio || ("Ejercicio "+(i+1)))+' · serie '+(k+1)+'</b>: '+escape(estadoSerie)+
              (previsto?"<br><span class='muted'>Previsto: "+escape(previsto)+"</span>":"")+
              (valores?"<br><span class='muted'>Real: "+escape(valores)+"</span>":"")+
              (real?.motivo?"<br><span class='muted'>Motivo: "+escape(real.motivo)+"</span>":"")+'</div>';
          })
        ).join("") || series.map(s => {
          const nombre = ejercicios[s.orden]?.ejercicio || ("Ejercicio " + (Number(s.orden ?? 0)+1));
          return '<div class="line"><b>'+escape(nombre)+' · serie '+escape(s.serie)+'</b>: '+escape(s.realizado === false ? "no hecha" : s.realizado === true ? "hecha" : "sin marcar")+(formato(s)?" — "+escape(formato(s)):"")+(s.motivo?" · Motivo: "+escape(s.motivo):"")+'</div>';
        }).join("");
        const bloque = (titulo,valor) => valor ? '<div class="section"><div class="muted">'+titulo+'</div><div class="line">'+escape(valor)+'</div></div>' : "";
        return '<article class="task"><h3>'+escape(fecha(tarea.fecha))+' · '+escape(tarea.nombre||"Sesión")+'</h3>'+
          '<div class="status '+kind+'">'+label+'</div>'+
          (tarea.observaciones?'<div class="line">'+escape(tarea.observaciones)+'</div>':"")+
          (resumen?'<div class="section"><div class="muted">Ejecución por serie</div>'+resumen+'</div>':"")+
          bloque("Comentarios",reg.comentario)+bloque("Molestias o incidencias",reg.molestias)+bloque("Motivo de no realización",reg.motivo)+
          '</article>';
      }).join("");
    }

    async function cargarJugadores() {
      const sync = window.alegaSync;
      const bridge = window.alegaCentralBridge;
      if (!sync?.obtenerJugadores || !bridge) return;
      const anterior = select.value;
      const jugadores = await sync.obtenerJugadores();
      // La consulta de fichas también puede terminar tarde: no debe restaurar
      // nombres en el selector después del logout, ni tras cerrar el panel.
      if (window.alegaSync !== sync || window.alegaCentralBridge !== bridge ||
          !panel.classList.contains("open")) return;
      select.innerHTML = '<option value="">Selecciona un jugador…</option>' +
        jugadores.map(p => '<option value="'+escape(p.id)+'">'+escape(p.nombre)+(p.dorsal != null ? " · #"+escape(p.dorsal) : "")+'</option>').join("");
      if (jugadores.some(p => p.id === anterior)) select.value = anterior;
      else if (jugadores.length === 1) select.value = jugadores[0].id;
    }

    async function cargar() {
      const requestId = ++requestSeq;
      const bridge = window.alegaCentralBridge;
      const jugadorId = select.value;
      if (!bridge?.consultar) {
        content.innerHTML = '<div class="empty">Inicia sesión como preparador para consultar los registros.</div>';
        return;
      }
      if (!jugadorId) {
        content.innerHTML = '<div class="empty">Selecciona un jugador para ver sus tareas y registros.</div>';
        return;
      }
      hint.textContent = "Actualizando…";
      try {
        const tareas = await bridge.consultar({ jugador_id: jugadorId });
        // Una respuesta lenta no debe sobrescribir el jugador seleccionado ni
        // volver a mostrar datos después de cerrar sesión o cerrar el panel.
        if (requestId !== requestSeq || window.alegaCentralBridge !== bridge ||
            select.value !== jugadorId || !panel.classList.contains("open")) return;
        tareas.sort((a,b) => String(b.fecha||"").localeCompare(String(a.fecha||"")));
        pintar(tareas);
        hint.textContent = tareas.length+" tarea(s) · solo lectura";
      } catch (error) {
        if (requestId !== requestSeq || window.alegaCentralBridge !== bridge ||
            select.value !== jugadorId || !panel.classList.contains("open")) return;
        content.innerHTML = '<div class="empty error">'+escape(error.message||"No se pudieron cargar los registros.")+'</div>';
        hint.textContent = "Error de consulta";
      }
    }

    function abrir() {
      panel.classList.add("open");
      launcher.setAttribute("aria-expanded","true");
      if (!stopRealtime && window.alegaCentralBridge?.escuchar) {
        const subscriptionId = ++realtimeSeq;
        const bridge = window.alegaCentralBridge;
        bridge.escuchar(() => {
          if (!panel.classList.contains("open") || subscriptionId !== realtimeSeq ||
              window.alegaCentralBridge !== bridge) return;
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            if (panel.classList.contains("open") && subscriptionId === realtimeSeq &&
                window.alegaCentralBridge === bridge) cargar();
          },250);
        }, error => {
          if (panel.classList.contains("open") && subscriptionId === realtimeSeq &&
              window.alegaCentralBridge === bridge) {
            hint.textContent = error.message || "Realtime no disponible";
          }
        })
        .then(stop => {
          // Una suscripción lenta de una apertura anterior no debe quedarse
          // activa ni sustituir el cleanup de una apertura posterior.
          if (panel.classList.contains("open") && subscriptionId === realtimeSeq &&
              window.alegaCentralBridge === bridge) stopRealtime = stop;
          else stop();
        })
        .catch(error => {
          if (panel.classList.contains("open") && subscriptionId === realtimeSeq &&
              window.alegaCentralBridge === bridge) {
            hint.textContent = error.message || "No se pudo activar la actualización en directo";
          }
        });
      }
      const bridgeAtStart = window.alegaCentralBridge;
      cargarJugadores().then(cargar).catch(error => {
        if (window.alegaCentralBridge !== bridgeAtStart || !panel.classList.contains("open")) return;
        content.innerHTML = '<div class="empty error">'+escape(error.message||"No se pudieron cargar los jugadores.")+'</div>';
        hint.textContent = "Error de consulta";
      });
    }
    function cerrar() {
      requestSeq++;
      realtimeSeq++;
      panel.classList.remove("open");
      launcher.setAttribute("aria-expanded","false");
      if (stopRealtime) { stopRealtime(); stopRealtime = null; }
      clearTimeout(refreshTimer);
    }
    launcher.addEventListener("click", () => panel.classList.contains("open") ? cerrar() : abrir());
    $(".refresh").addEventListener("click", () => {
      const bridgeAtStart = window.alegaCentralBridge;
      cargarJugadores().then(cargar).catch(error => {
        if (window.alegaCentralBridge !== bridgeAtStart || !panel.classList.contains("open")) return;
        content.innerHTML = '<div class="empty error">'+escape(error.message||"No se pudieron actualizar los jugadores.")+'</div>';
        hint.textContent = "Error de consulta";
      });
    });
    select.addEventListener("change", cargar);
    window.addEventListener("alega:central-authenticated", () => {
      if (!panel.classList.contains("open")) return;
      const bridgeAtStart = window.alegaCentralBridge;
      cargarJugadores().then(cargar).catch(error => {
        if (window.alegaCentralBridge !== bridgeAtStart || !panel.classList.contains("open")) return;
        content.innerHTML = '<div class="empty error">'+escape(error.message||"No se pudieron cargar los jugadores.")+'</div>';
        hint.textContent = "Error de consulta";
      });
    });
    window.addEventListener("alega:central-logout", () => {
      cerrar();
      select.innerHTML = '<option value="">Inicia sesión como preparador…</option>';
      content.innerHTML = '<div class="empty">Inicia sesión como preparador para consultar los registros.</div>';
      hint.textContent = "Sesión cerrada · solo lectura";
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar, { once: true });
  else iniciar();
})();
