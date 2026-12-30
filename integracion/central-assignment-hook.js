/* Conecta el botón explícito «Asignar» del Ordenador Central con Alega Player.
 * El Artifact conserva su guardado original; solo las hojas nuevas creadas por
 * ese clic se envían como tareas, una por jugador (pid).
 */
(() => {
  "use strict";

  function instalar() {
    const boton = document.getElementById("assign");
    if (!boton || boton.dataset.alegaPlayerHook === "1" || typeof boton.onclick !== "function") return;
    const original = boton.onclick;
    boton.dataset.alegaPlayerHook = "1";

    let estado = document.getElementById("alega-player-sync-status");
    if (!estado) {
      estado = document.createElement("p");
      estado.id = "alega-player-sync-status";
      estado.setAttribute("role", "status");
      estado.setAttribute("aria-live", "polite");
      estado.style.cssText = "margin:8px 0;padding:8px 10px;border-radius:6px;font:13px system-ui;color:inherit;background:rgba(127,127,127,.12)";
      boton.insertAdjacentElement("afterend", estado);
    }

    let ejecutando = false;
    boton.onclick = async function (event) {
      if (ejecutando) return;
      ejecutando = true;
      let capturarHoja = null;
      try {
      const sync = window.alegaSync;
      const bridge = window.alegaCentralBridge;
      if (!sync?.obtenerPlantillas || !bridge?.enviarHoja) {
        estado.textContent = "Alega Player no está conectado. Inicia sesión como preparador y vuelve a asignar.";
        return await original.call(this, event);
      }

      const idsEsperados = new Set(
        [...document.querySelectorAll('#who input[type="checkbox"]:checked')]
          .map(input => String(input.value || "").trim())
          .filter(Boolean)
      );
      if (!idsEsperados.size) {
        return await original.call(this, event);
      }

      // Guardamos la línea base para que el respaldo nunca reenvíe hojas antiguas.
      let idsPrevios;
      try {
        const anteriores = await sync.obtenerPlantillas({ coleccion: "hojas" });
        idsPrevios = new Set(anteriores.map(x => String(x.id)));
      } catch (error) {
        const guardado = original.call(this, event);
        if (guardado && typeof guardado.then === "function") await guardado;
        estado.textContent = "La hoja se guardó en el ordenador central, pero no se pudo verificar la línea base para sincronizar: " + (error.message || "error");
        return;
      }

      // Captura las escrituras confirmadas por el adaptador durante el guardado.
      const hojasGuardadas = new Map();
      capturarHoja = event => {
        const d = event?.detail;
        if (d?.coleccion === "hojas" && d?.data &&
            idsEsperados.has(String(d.data.pid || "")) &&
            !idsPrevios.has(String(d.id))) {
          hojasGuardadas.set(String(d.id), { id: String(d.id), data: d.data });
        }
      };
      window.addEventListener("alega:document-written", capturarHoja);

      let resultadoOriginal;
      try {
        resultadoOriginal = original.call(this, event);
        if (resultadoOriginal && typeof resultadoOriginal.then === "function") await resultadoOriginal;
      } catch (error) {
        estado.textContent = "No se completó la asignación del ordenador central: " + (error.message || "error");
        return;
      }

      window.removeEventListener("alega:document-written", capturarHoja);
      try {
        let nuevas = [...hojasGuardadas.values()];
        // Respaldo paginado/reintentado: el Artifact puede terminar su handler
        // antes de que el snapshot REST refleje todas las hojas recién guardadas.
        if (new Set(nuevas.map(x => String(x?.data?.pid || "")).filter(Boolean)).size < idsEsperados.size) {
          estado.textContent = "Guardado confirmado; esperando las hojas nuevas…";
          for (let intento = 0; intento < 40; intento++) {
            const despues = await sync.obtenerPlantillas({ coleccion: "hojas" });
            const porId = new Map(nuevas.map(x => [String(x.id), x]));
            for (const x of despues) {
              if (!idsPrevios.has(String(x.id)) &&
                  idsEsperados.has(String(x?.data?.pid || ""))) {
                porId.set(String(x.id), x);
              }
            }
            nuevas = [...porId.values()];
            const encontrados = new Set(nuevas.map(x => String(x?.data?.pid || "")));
            if ([...idsEsperados].every(pid => encontrados.has(pid))) break;
            await new Promise(resolve => setTimeout(resolve, 250));
          }
        }
        const hojasPorJugador = new Map();
        for (const item of nuevas) {
          const pid = String(item?.data?.pid || "");
          if (!hojasPorJugador.has(pid)) hojasPorJugador.set(pid, []);
          hojasPorJugador.get(pid).push(item);
        }
        const pidsEncontrados = new Set(hojasPorJugador.keys());
        const pidsFaltantes = [...idsEsperados].filter(pid => !pidsEncontrados.has(pid));
        const pidsDuplicados = [...hojasPorJugador.entries()]
          .filter(([pid, items]) => idsEsperados.has(pid) && items.length > 1)
          .map(([pid]) => pid);
        if (!nuevas.length) {
          estado.textContent = "La asignación terminó, pero el adaptador no confirmó ninguna escritura nueva de hojas. No se ha enviado ninguna tarea a Alega Player.";
          return;
        }

        let enviadas = 0;
        const fallos = [];
        for (const item of nuevas) {
          const hoja = item?.data;
          const pid = String(hoja?.pid || "");
          // Si una misma asignación produjo más de una hoja nueva para un
          // jugador, no elegir arbitrariamente ni crear tareas duplicadas.
          if (pidsDuplicados.includes(pid)) continue;
          if (!hoja || typeof hoja.pid !== "string" || !hoja.pid.trim()) {
            fallos.push("Hoja " + item.id + ": falta el identificador del jugador.");
            continue;
          }
          try {
            await bridge.enviarHoja({
              hoja: { id: item.id, data: hoja },
              jugadores: [hoja.pid],
              fecha: hoja.f,
              tipo: "Fuerza"
            });
            enviadas++;
          } catch (error) {
            fallos.push((hoja.name || item.id) + ": " + (error.message || "no se pudo enviar"));
          }
        }

        const avisos = [];
        if (pidsFaltantes.length) avisos.push("No se detectaron hojas para los jugadores: " + pidsFaltantes.join(", ") + ".");
        if (pidsDuplicados.length) avisos.push("Se detectaron varias hojas nuevas para " + pidsDuplicados.join(", ") + "; no se enviaron para evitar duplicados.");
        if (fallos.length) avisos.push(fallos.join(" | "));
        if (avisos.length) {
          estado.textContent = "Asignación parcial. Enviadas a Alega Player: " + enviadas + "/" + idsEsperados.size + " jugadores seleccionados. " + avisos.join(" ");
        } else {
          estado.textContent = "Asignación guardada y enviada a Alega Player: " + enviadas + "/" + idsEsperados.size + " jugadores seleccionados.";
        }
      } catch (error) {
        estado.textContent = "La asignación se guardó, pero no se pudo sincronizar: " + (error.message || "error");
      }
      } finally {
        window.removeEventListener("alega:document-written", capturarHoja);
        ejecutando = false;
      }
    };
  }

  if (document.readyState === "complete") instalar();
  else window.addEventListener("load", instalar, { once: true });
})();
