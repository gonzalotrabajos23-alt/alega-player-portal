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

      let anteriores;
      try {
        anteriores = await sync.obtenerPlantillas({ coleccion: "hojas" });
      } catch (error) {
        try {
          const intento = original.call(this, event);
          if (intento && typeof intento.then === "function") await intento;
          estado.textContent = "Asignación guardada en el ordenador central, pero no se pudo preparar la sincronización: " + (error.message || "error de lectura");
        } catch (guardadoError) {
          estado.textContent = "No se pudo completar la asignación: " + (guardadoError.message || "error");
        }
        return;
      }

      let resultadoOriginal;
      try {
        resultadoOriginal = original.call(this, event);
        if (resultadoOriginal && typeof resultadoOriginal.then === "function") await resultadoOriginal;
      } catch (error) {
        estado.textContent = "No se completó la asignación del ordenador central: " + (error.message || "error");
        return;
      }

      try {
        // Aísla las hojas de los jugadores marcados en #who. Así no se envían
        // documentos creados en paralelo por otra acción o por otro jugador.
        const idsPrevios = new Set(anteriores.map(x => x.id));
        let nuevas = [];
        estado.textContent = "Guardando en el ordenador central y esperando las hojas para sincronizar…";
        for (let intento = 0; intento < 80; intento++) {
          const despues = await sync.obtenerPlantillas({ coleccion: "hojas" });
          const actuales = despues.filter(x =>
            !idsPrevios.has(x.id) && idsEsperados.has(String(x?.data?.pid || ""))
          );
          if (actuales.length > 0) {
            nuevas = actuales;
            // La asignación original procesa secuencialmente los jugadores.
            // Terminamos en cuanto aparece una hoja nueva para cada selección;
            // si alguna escritura falla, el límite permite informar del parcial.
            const pidsEncontrados = new Set(actuales.map(x => String(x.data.pid)));
            if ([...idsEsperados].every(pid => pidsEncontrados.has(pid))) break;
          }
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        const pidsEncontrados = new Set(nuevas.map(x => String(x?.data?.pid || "")));
        const pidsFaltantes = [...idsEsperados].filter(pid => !pidsEncontrados.has(pid));
        if (!nuevas.length) {
          estado.textContent = "La asignación se guardó en el ordenador central, pero no se detectaron nuevas hojas para sincronizar.";
          return;
        }

        let enviadas = 0;
        const fallos = [];
        for (const item of nuevas) {
          const hoja = item?.data;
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
        ejecutando = false;
      }
    };
  }

  if (document.readyState === "complete") instalar();
  else window.addEventListener("load", instalar, { once: true });
})();
