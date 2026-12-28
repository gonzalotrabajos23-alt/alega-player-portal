const test = require("node:test");
const assert = require("node:assert/strict");

global.window = {};
require("./central-player-bridge.js");

test("enviarHoja usa las filas de la hoja y conserva el resultado de asignación", async () => {
  let payload;
  const sync = {
    async enviarTarea(data) {
      payload = data;
      return { solicitud_id: "request-1", confirmada: true };
    },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  const hoja = { name: "Fuerza tren inferior", f: "2026-12-28", rows: [{ e: "Sentadilla" }] };
  const result = await bridge.enviarHoja({
    hoja,
    jugadores: ["j1", "j2"],
    fecha: "2026-12-29"
  });

  assert.equal(payload.nombre, "Fuerza tren inferior");
  assert.deepEqual(payload.filas, hoja.rows);
  assert.deepEqual(payload.jugadores, ["j1", "j2"]);
  assert.equal(payload.tipo, "Fuerza");
  assert.equal(result.confirmada, true);
});

test("enviarHoja permite pasar un solicitud_id estable para reintentos", async () => {
  let payload;
  const sync = {
    async enviarTarea(data) { payload = data; return { confirmada: true }; },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  await bridge.enviarHoja({
    hoja: { f: "2026-12-28", rows: [{ e: "Press banca" }] },
    jugadores: ["j1"],
    fecha: "2026-12-30",
    solicitud_id: "11111111-1111-4111-8111-111111111111"
  });
  assert.equal(payload.solicitud_id, "11111111-1111-4111-8111-111111111111");
});

test("consultar combina tareas con sus registros sin alterar las respuestas", async () => {
  const sync = {
    async enviarTarea() {},
    async obtenerTareas() { return [{ id: "t1", jugador_id: "j1" }, { id: "t2", jugador_id: "j2" }]; },
    async obtenerRegistros() { return [{ tarea_id: "t2", estado: "completada" }]; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  const result = await bridge.consultar();

  assert.deepEqual(result, [
    { id: "t1", jugador_id: "j1", registro: null },
    { id: "t2", jugador_id: "j2", registro: { tarea_id: "t2", estado: "completada" } }
  ]);
});

test("rechaza hojas sin filas", async () => {
  const sync = {
    async enviarTarea() {},
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  await assert.rejects(bridge.enviarHoja({ hoja: {}, jugadores: ["j1"], fecha: "2026-12-29" }), /hoja del Ordenador Central/);
});
