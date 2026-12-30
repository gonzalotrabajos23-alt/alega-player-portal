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
    // Los IDs de reintento se conservan para que un envío cuyo resultado
    // quedó incierto siga siendo idempotente tras volver a autenticarse.
    // central-player-bridge guarda únicamente una huella SHA-256, no filas
    // ni identificadores de jugador en claro dentro de sessionStorage.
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
