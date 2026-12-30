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

test("enviarHoja acepta plantillas con forma {id,data} de obtenerPlantillas", async () => {
  let payload;
  const sync = {
    async enviarTarea(data) { payload = data; return { confirmada: true }; },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  const rows = [{ b: "Principal" }, { e: "Sentadilla", s: [{ v: ["5", "2", "80", "", "", "90"] }] }];

  await bridge.enviarHoja({
    hoja: { id: "hoja-1", data: { name: "Fuerza tren inferior", rows } },
    jugadores: ["j1"],
    fecha: "2026-12-29"
  });

  assert.equal(payload.nombre, "Fuerza tren inferior");
  assert.deepEqual(payload.filas, rows);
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


test("reutiliza automáticamente el mismo solicitud_id tras un error y reintento", async () => {
  const previousStorage = global.sessionStorage;
  const previousCrypto = global.crypto;
  const values = new Map();
  global.sessionStorage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  if (!global.crypto?.randomUUID) {
    global.crypto = { randomUUID: () => "22222222-2222-4222-8222-222222222222" };
  }

  const ids = [];
  let calls = 0;
  const sync = {
    async enviarTarea(data) {
      ids.push(data.solicitud_id);
      calls++;
      if (calls === 1) throw new Error("Respuesta de red incierta");
      return { confirmada: true, solicitud_id: data.solicitud_id };
    },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };

  try {
    const bridge = window.AlegaCentralBridge.crear(sync);
    const input = {
      hoja: { id: "hoja-1", data: { model: "plantilla-1", name: "Fuerza", rows: [{ e: "Sentadilla" }] } },
      jugadores: ["j1", "j2"],
      fecha: "2026-12-30"
    };
    await assert.rejects(bridge.enviarHoja(input), /Respuesta de red incierta/);
    const [storedKey] = [...values.keys()];
    assert.match(storedKey, /^alega-central-pending:[a-f0-9]{64}$/);
    assert.doesNotMatch(storedKey, /Sentadilla|j1|j2|Fuerza/);
    // El Artifact crea un ID nuevo en hojas al repetir el clic; el modelo y
    // el contenido de la prescripción siguen identificando el mismo intento.
    const reintento = {
      ...input,
      hoja: { id: "hoja-2", data: { ...input.hoja.data } }
    };
    const result = await bridge.enviarHoja(reintento);

    assert.equal(ids.length, 2);
    assert.equal(ids[0], ids[1]);
    assert.equal(result.confirmada, true);
    assert.equal(values.size, 0);
  } finally {
    if (previousStorage === undefined) delete global.sessionStorage;
    else global.sessionStorage = previousStorage;
    if (previousCrypto === undefined) delete global.crypto;
    else global.crypto = previousCrypto;
  }
});


test("rechaza selección de jugadores vacía antes de generar la clave de reintento", async () => {
  const sync = {
    async enviarTarea() { throw new Error("No debe intentar enviar."); },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  await assert.rejects(bridge.enviarHoja({
    hoja: { id: "h1", rows: [{ e: "Sentadilla" }] },
    fecha: "2026-12-29"
  }), /Selecciona al menos un jugador válido/);
});

test("rechaza jugadores duplicados antes de enviar", async () => {
  const sync = {
    async enviarTarea() { throw new Error("No debe intentar enviar."); },
    async obtenerTareas() { return []; },
    async obtenerRegistros() { return []; },
    async cancelarTarea() {},
    async escucharCambios() {}
  };
  const bridge = window.AlegaCentralBridge.crear(sync);
  await assert.rejects(bridge.enviarHoja({
    hoja: { id: "h1", rows: [{ e: "Sentadilla" }] },
    jugadores: ["j1", "j1"],
    fecha: "2026-12-29"
  }), /jugadores duplicados/);
});
