/* Reinicia el documento original al cerrar sesión.
 * El Artifact mantiene estado en bindings léxicos y no expone canceladores
 * para sus seis listeners Realtime. Una navegación completa del srcdoc
 * destruye DOM, variables, callbacks y canales en una sola operación.
 */
(() => {
  "use strict";
  let reinicioSolicitado = false;
  window.addEventListener("alega:central-logout", () => {
    if (reinicioSolicitado) return;
    reinicioSolicitado = true;
    // El puente de asignación guarda claves pendientes que incluyen
    // filas de entrenamiento e IDs de jugador. Limpiar solo ese namespace:
    // no tocar otras preferencias ni el almacenamiento del SDK de Auth.
    try {
      const pendientes = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key?.startsWith("alega-central-pending:")) pendientes.push(key);
      }
      pendientes.forEach(key => sessionStorage.removeItem(key));
    } catch {}
    const frame = window.frameElement;
    if (frame && "srcdoc" in frame) {
      // Reasignar el srcdoc al mismo iframe fuerza un documento nuevo sin
      // abandonar el origen aislado del cargador.
      const documento = frame.srcdoc;
      frame.srcdoc = documento;
    } else {
      window.location.reload();
    }
  });
})();
