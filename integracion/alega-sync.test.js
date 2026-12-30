const test = require("node:test");
const assert = require("node:assert/strict");

global.window = {};
require("./alega-sync.js");

const sync = window.AlegaSync.crear({
  auth: {},
  from() {
    throw new Error("No se esperaba acceso a Supabase en esta prueba.");
  }
});

test("convierte bloques y ejercicios al formato de tareas", () => {
  const filas = [
    { b: "Coadyuvante" },
    {
      e: "Peso muerto",
      o: "Controlar la bajada",
      s: [
        { v: ["4", "2", "80", "", "", "120"] },
        { v: ["4", "2", "85", "", "", "120"] }
      ]
    },
    { b: "Optimizador" },
    {
      e: "Peso muerto rumano",
      o: "",
      s: [{ v: ["3", "", "43", " tempo ", "", "90"] }]
    }
  ];

  assert.deepEqual(sync.convertirFilas(filas), [
    {
      bloque: "Coadyuvante",
      ejercicio: "Peso muerto",
      obs: "Controlar la bajada",
      series: [
        { reps: "4", rir: "2", kg: "80", segs: "", percent_rm: "", rest: "120", tempo: "" },
        { reps: "4", rir: "2", kg: "85", segs: "", percent_rm: "", rest: "120", tempo: "" }
      ]
    },
    {
      bloque: "Optimizador",
      ejercicio: "Peso muerto rumano",
      obs: "",
      series: [
        { reps: "3", rir: "", kg: "43", segs: " tempo ", percent_rm: "", rest: "90", tempo: "" }
      ]
    }
  ]);
});

test("admite filas antiguas con c cuando no existe s", () => {
  const resultado = sync.convertirFilas([
    { b: "Principal" },
    { c: ["Sentadilla", "5", "2", "100", "", "80", "150", "Sin dolor"] }
  ]);

  assert.deepEqual(resultado, [{
    bloque: "Principal",
    ejercicio: "Sentadilla",
    obs: "Sin dolor",
    series: [{
      reps: "5",
      rir: "2",
      kg: "100",
      segs: "",
      percent_rm: "80",
      rest: "150",
      tempo: ""
    }]
  }]);
});

test("mantiene la conversión de series de siete posiciones usada por Alega Player", () => {
  const resultado = sync.convertirFilas([
    { b: "Principal" },
    {
      e: "Sentadilla",
      o: "Rango completo",
      s: [{ v: ["5", "2", "100", "3", "80", "120", "3-1-1"] }]
    }
  ]);

  assert.deepEqual(resultado, [{
    bloque: "Principal",
    ejercicio: "Sentadilla",
    obs: "Rango completo",
    series: [{
      reps: "5",
      rir: "2",
      kg: "100",
      segs: "3",
      percent_rm: "80",
      rest: "120",
      tempo: "3-1-1"
    }]
  }]);
});

test("devuelve una lista vacía si no hay ejercicios", () => {
  assert.deepEqual(sync.convertirFilas([{ b: "Principal" }]), []);
});


function fakeRealtimeStaff() {
  const handlers = [];
  let removed = false;
  return {
    auth: {
      async getUser() {
        return { data: { user: { id: "staff-1" } }, error: null };
      }
    },
    from(table) {
      if (table !== "perfiles") throw new Error("Tabla inesperada: " + table);
      const q = {
        select() { return q; },
        eq() { return q; },
        async maybeSingle() {
          return {
            data: {
              rol: "preparador",
              activo: true,
              debe_cambiar_password: false,
              recovery_required: false,
              op_id: null
            },
            error: null
          };
        }
      };
      return q;
    },
    channel() {
      const ch = {
        on(type, filter, callback) {
          handlers.push({ type, filter, callback });
          return ch;
        },
        subscribe(callback) {
          queueMicrotask(() => callback("SUBSCRIBED"));
          return ch;
        }
      };
      return ch;
    },
    async removeChannel() { removed = true; },
    emit(table, payload) {
      handlers.filter(h => h.filter.table === table).forEach(h => h.callback(payload));
    },
    handlers,
    wasRemoved: () => removed
  };
}

test("escucharCambios recibe tareas y registros y permite cancelar", async () => {
  const sb = fakeRealtimeStaff();
  const api = window.AlegaSync.crear(sb);
  const eventos = [];
  const stop = await api.escucharCambios({ onChange: e => eventos.push(e) });

  sb.emit("tareas", { eventType: "INSERT" });
  sb.emit("registros", { eventType: "UPDATE" });
  stop();
  sb.emit("tareas", { eventType: "DELETE" });

  assert.deepEqual(eventos.map(e => [e.tabla, e.payload.eventType]), [
    ["tareas", "INSERT"],
    ["registros", "UPDATE"]
  ]);
  assert.equal(sb.handlers.length, 2);
  assert.equal(sb.wasRemoved(), true);
});

test("escucharCambios solo permite tablas de operación autorizadas", async () => {
  const api = window.AlegaSync.crear(fakeRealtimeStaff());
  await assert.rejects(
    api.escucharCambios({ tablas: ["perfiles"], onChange() {} }),
    /Solo se pueden escuchar cambios/
  );
});


function fakeValidationStaff() {
  let writes = 0;
  return {
    auth: {
      async getUser() { return { data: { user: { id: "staff-1" } }, error: null }; }
    },
    from(table) {
      if (table === "perfiles") {
        const q = {
          select() { return q; },
          eq() { return q; },
          async maybeSingle() {
            return {
              data: {
                rol: "preparador",
                activo: true,
                debe_cambiar_password: false,
                recovery_required: false,
                op_id: null
              },
              error: null
            };
          }
        };
        return q;
      }
      if (table === "tareas") {
        writes++;
        throw new Error("No debía llegar a la escritura.");
      }
      throw new Error("Tabla inesperada: " + table);
    },
    get writes() { return writes; }
  };
}

test("rechaza fechas imposibles antes de escribir tareas", async () => {
  const sb = fakeValidationStaff();
  const api = window.AlegaSync.crear(sb);
  await assert.rejects(api.enviarTarea({
    jugadores: ["jugador-1"],
    nombre: "Fuerza",
    fecha: "2026-02-30",
    ejercicios: [{ ejercicio: "Sentadilla", series: [] }]
  }), /fecha indicada no existe/);
  assert.equal(sb.writes, 0);
});

test("rechaza identificadores duplicados o no textuales", async () => {
  const api = window.AlegaSync.crear(fakeValidationStaff());
  const base = {
    nombre: "Fuerza",
    fecha: "2026-12-28",
    ejercicios: [{ ejercicio: "Sentadilla", series: [] }]
  };
  await assert.rejects(api.enviarTarea({ ...base, jugadores: ["j1", "j1"] }), /jugadores duplicados/);
  await assert.rejects(api.enviarTarea({ ...base, jugadores: [null] }), /deben ser textos/);
});


function fakeTaskWriteStaff(existingRows = []) {
  const state = { writes: [], rows: existingRows };
  return {
    state,
    auth: {
      async getUser() { return { data: { user: { id: "staff-1" } }, error: null }; }
    },
    from(table) {
      if (table === "perfiles") {
        const q = {
          select() { return q; },
          eq() { return q; },
          async maybeSingle() {
            return { data: {
              rol: "preparador", activo: true,
              debe_cambiar_password: false, recovery_required: false, op_id: null
            }, error: null };
          }
        };
        return q;
      }
      if (table !== "tareas") throw new Error("Tabla inesperada: " + table);
      let mode = "write";
      const q = {
        upsert(rows, options) {
          state.writes.push({ rows, options });
          mode = "write";
          return q;
        },
        select() { mode = "read"; return q; },
        eq(column, value) {
          if (mode === "read" && column === "solicitud_id") {
            state.filter = value;
          }
          return q;
        },
        then(resolve, reject) {
          if (mode === "write") {
            if (!state.rows.length) state.rows = state.writes.at(-1).rows;
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          return Promise.resolve({
            data: state.rows.filter(row => row.solicitud_id === state.filter),
            error: null
          }).then(resolve, reject);
        }
      };
      return q;
    }
  };
}

test("confirma un reintento idempotente solo si el contenido coincide", async () => {
  const sb = fakeTaskWriteStaff();
  const api = window.AlegaSync.crear(sb);
  const input = {
    jugadores: ["j1"],
    nombre: "Fuerza",
    fecha: "2026-12-29",
    tipo: "Fuerza",
    observaciones: "Control técnico",
    ejercicios: [{ bloque: "Principal", ejercicio: "Sentadilla", series: [{ reps: "5", kg: "80" }] }],
    solicitud_id: "33333333-3333-4333-8333-333333333333"
  };
  const result = await api.enviarTarea(input);
  assert.equal(result.confirmada, true);
  assert.deepEqual(result.jugadores, ["j1"]);
  assert.equal(sb.state.writes.length, 1);
});

test("rechaza reutilizar un solicitud_id con una sesión diferente", async () => {
  const requestId = "44444444-4444-4444-8444-444444444444";
  const sb = fakeTaskWriteStaff([{
    solicitud_id: requestId,
    jugador_id: "j1",
    tipo: "Fuerza",
    nombre: "Sesión antigua",
    fecha: "2026-12-28",
    observaciones: "",
    ejercicios: [{ ejercicio: "Press banca", series: [] }]
  }]);
  const api = window.AlegaSync.crear(sb);
  await assert.rejects(api.enviarTarea({
    jugadores: ["j1"],
    nombre: "Sesión nueva",
    fecha: "2026-12-29",
    ejercicios: [{ ejercicio: "Sentadilla", series: [] }],
    solicitud_id: requestId
  }), /ya existe con otra sesión/);
});



function fakeMultiTaskWriteStaff(seed = []) {
  const state = { writes: [], rows: new Map(seed.map(row => [row.solicitud_id + "|" + row.jugador_id, row])) };
  return {
    state,
    auth: { async getUser() { return { data: { user: { id: "staff-1" } }, error: null }; } },
    from(table) {
      if (table === "perfiles") {
        const q = { select() { return q; }, eq() { return q; }, async maybeSingle() {
          return { data: { rol: "preparador", activo: true, debe_cambiar_password: false, recovery_required: false, op_id: null }, error: null };
        }};
        return q;
      }
      if (table !== "tareas") throw new Error("Tabla inesperada: " + table);
      let mode = "write", requestId = null;
      const q = {
        upsert(rows, options) {
          state.writes.push({ rows, options });
          for (const row of rows) {
            const key = row.solicitud_id + "|" + row.jugador_id;
            if (!state.rows.has(key)) state.rows.set(key, row);
          }
          mode = "write";
          return q;
        },
        select() { mode = "read"; return q; },
        eq(key, value) { if (mode === "read" && key === "solicitud_id") requestId = value; return q; },
        then(resolve, reject) {
          const data = mode === "read"
            ? [...state.rows.values()].filter(row => row.solicitud_id === requestId)
            : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
      };
      return q;
    }
  };
}

test("enviarTarea admite asignación múltiple y completa un reintento parcial sin duplicar", async () => {
  const requestId = "55555555-5555-4555-8555-555555555555";
  const base = {
    solicitud_id: requestId,
    nombre: "Fuerza tren inferior",
    fecha: "2026-12-30",
    tipo: "Fuerza",
    observaciones: "",
    ejercicios: [{ bloque: "Principal", ejercicio: "Sentadilla", series: [{ reps: "5", kg: "80" }] }]
  };
  const existing = { ...base, jugador_id: "j1" };
  const sb = fakeMultiTaskWriteStaff([existing]);
  const api = window.AlegaSync.crear(sb);

  const first = await api.enviarTarea({ ...base, jugadores: ["j2", "j1"] });
  assert.equal(first.confirmada, true);
  assert.deepEqual(first.jugadores, ["j1", "j2"]);
  assert.equal(sb.state.rows.size, 2);
  assert.deepEqual(sb.state.writes[0].rows.map(row => row.jugador_id), ["j1", "j2"]);
  assert.ok(sb.state.writes[0].rows.every(row => row.solicitud_id === requestId));
  assert.deepEqual(sb.state.writes[0].options, {
    onConflict: "solicitud_id,jugador_id",
    ignoreDuplicates: true
  });

  const retry = await api.enviarTarea({ ...base, jugadores: ["j1", "j2"] });
  assert.equal(retry.confirmada, true);
  assert.equal(sb.state.rows.size, 2);
});

function fakePaginatedStaff() {
  const datasets = {
    docs: [
      ...Array.from({ length: 1003 }, (_, i) => ({
        id: "p" + String(i).padStart(4, "0"), coleccion: "jugadores",
        data: { nom: "Jugador " + i }
      })),
      ...Array.from({ length: 1001 }, (_, i) => ({
        id: "h" + String(i).padStart(4, "0"), coleccion: "hojas",
        data: { name: "Hoja " + i }
      }))
    ],
    tareas: Array.from({ length: 1004 }, (_, i) => ({
      id: "t" + String(i).padStart(4, "0"), fecha: "2026-12-28",
      jugador_id: "j1", cancelada: false
    })),
    registros: Array.from({ length: 1002 }, (_, i) => ({
      tarea_id: "t" + String(i).padStart(4, "0"), jugador_id: "j1",
      updated_at: "2026-12-28T12:00:00Z"
    }))
  };
  return {
    auth: { async getUser() { return { data: { user: { id: "staff-1" } }, error: null }; } },
    from(table) {
      if (table === "perfiles") {
        const q = { select() { return q; }, eq() { return q; }, async maybeSingle() {
          return { data: { rol: "preparador", activo: true, debe_cambiar_password: false, recovery_required: false, op_id: null }, error: null };
        }};
        return q;
      }
      const state = { filters: [], offset: 0, end: 999 };
      const q = {
        select() { return q; },
        eq(key, value) { state.filters.push([key, value]); return q; },
        gte(key, value) { state.filters.push([key, v => v >= value]); return q; },
        lte(key, value) { state.filters.push([key, v => v <= value]); return q; },
        order() { return q; },
        range(from, to) { state.offset = from; state.end = to; return q; },
        then(resolve, reject) {
          const rows = (datasets[table] || []).filter(row => state.filters.every(([key, value]) =>
            typeof value === "function" ? value(row[key]) : row[key] === value
          ));
          return Promise.resolve({ data: rows.slice(state.offset, state.end + 1), error: null }).then(resolve, reject);
        }
      };
      return q;
    }
  };
}

test("las consultas del sincronizador recorren páginas y no truncan colecciones grandes", async () => {
  const api = window.AlegaSync.crear(fakePaginatedStaff());
  const jugadores = await api.obtenerJugadores();
  const hojas = await api.obtenerPlantillas({ coleccion: "hojas" });
  const tareas = await api.obtenerTareas({ jugador_id: "j1" });
  const registros = await api.obtenerRegistros({ jugador_id: "j1" });

  assert.equal(jugadores.length, 1003);
  assert.equal(hojas.length, 1001);
  assert.equal(tareas.length, 1004);
  assert.equal(registros.length, 1002);
  assert.equal(jugadores[0].id, "p0000");
  assert.ok(jugadores.some(j => j.id === "p1002"));
});


function fakeCancelStaff({ activo = true, autorizado = true } = {}) {
  const writes = [];
  const task = { id: "tarea-1", jugador_id: "jugador-1", nombre: "Fuerza", fecha: "2026-12-30", cancelada: !activo };
  return {
    writes,
    auth: {
      async getUser() { return { data: { user: { id: "staff-1" } }, error: null }; }
    },
    from(table) {
      if (table === "perfiles") {
        const q = {
          select() { return q; },
          eq() { return q; },
          async maybeSingle() {
            return {
              data: autorizado ? {
                rol: "preparador", activo: true, debe_cambiar_password: false,
                recovery_required: false, op_id: null
              } : {
                rol: "jugador", activo: true, debe_cambiar_password: false,
                recovery_required: false, op_id: null
              },
              error: null
            };
          }
        };
        return q;
      }
      if (table === "tareas") {
        const filtros = {};
        const q = {
          update(payload) { writes.push(payload); return q; },
          eq(key, value) { filtros[key] = value; return q; },
          select() { return q; },
          async maybeSingle() {
            if (filtros.id !== task.id || filtros.cancelada !== false || task.cancelada) {
              return { data: null, error: null };
            }
            task.cancelada = true;
            return { data: { ...task }, error: null };
          }
        };
        return q;
      }
      throw new Error("Tabla inesperada: " + table);
    }
  };
}

test("cancelarTarea solo marca como cancelada una tarea activa y confirma el resultado", async () => {
  const sb = fakeCancelStaff();
  const api = window.AlegaSync.crear(sb);
  const result = await api.cancelarTarea("tarea-1");
  assert.deepEqual(sb.writes, [{ cancelada: true }]);
  assert.equal(result.id, "tarea-1");
  assert.equal(result.cancelada, true);
});

test("cancelarTarea no permite cancelar de nuevo una tarea ya cancelada", async () => {
  const sb = fakeCancelStaff({ activo: false });
  const api = window.AlegaSync.crear(sb);
  await assert.rejects(api.cancelarTarea("tarea-1"), /No se encontró una tarea activa/);
  assert.deepEqual(sb.writes, [{ cancelada: true }]);
});

test("cancelarTarea rechaza cuentas que no son preparador antes de escribir", async () => {
  const sb = fakeCancelStaff({ autorizado: false });
  const api = window.AlegaSync.crear(sb);
  await assert.rejects(api.cancelarTarea("tarea-1"), /no tiene permisos de preparador/);
  assert.deepEqual(sb.writes, []);
});

test("conserva valores numéricos cero en la conversión de series", () => {
  const resultado = sync.convertirFilas([{
    e: "Sentadilla",
    s: [{ v: [5, 0, 0, 0, "", 0, 0] }]
  }]);

  assert.deepEqual(resultado, [{
    bloque: "",
    ejercicio: "Sentadilla",
    obs: "",
    series: [{ reps: 5, rir: 0, kg: 0, segs: 0, percent_rm: "", rest: 0, tempo: 0 }]
  }]);
});
