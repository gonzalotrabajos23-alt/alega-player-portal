const test = require("node:test");
const assert = require("node:assert/strict");

global.window = {};
require("./claude-db-read-compat.js");

function fakeSupabase(seed = [], queryError = null) {
  const calls = [];
  let handler = null;
  let removed = false;

  const sb = {
    from(table) {
      const state = { table, filters: [], max: null };
      const q = {
        select(columns) { state.columns = columns; return q; },
        eq(key, value) { state.filters.push([key, value]); return q; },
        order(key) { state.order = key; return q; },
        limit(n) { state.max = n; return q; },
        then(resolve) {
          calls.push(state);
          if (queryError) return resolve({ data: null, error: queryError });
          let rows = seed.filter(row => state.filters.every(([k, v]) => row[k] === v));
          if (state.max !== null) rows = rows.slice(0, state.max);
          resolve({ data: rows, error: null });
        }
      };
      return q;
    },
    channel(name) {
      const channel = {
        name,
        on(type, filter, cb) {
          assert.equal(type, "postgres_changes");
          handler = cb;
          channel.filter = filter;
          return channel;
        },
        subscribe(cb) {
          queueMicrotask(() => cb("SUBSCRIBED"));
          return channel;
        }
      };
      return channel;
    },
    async removeChannel() { removed = true; },
    _emit() { if (handler) handler({ eventType: "UPDATE" }); },
    _calls: calls,
    _removed: () => removed
  };
  return sb;
}

test("lee una colección y devuelve documentos estilo Firestore", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Jugador 1" } },
    { id: "p2", coleccion: "jugadores", data: { nom: "Jugador 2" } },
    { id: "e1", coleccion: "ejercicios", data: { nom: "Sentadilla" } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const snap = await db.collection("jugadores").get();

  assert.equal(snap.size, 2);
  assert.equal(snap.empty, false);
  assert.deepEqual(snap.docs.map(d => d.id), ["p1", "p2"]);
  assert.equal(snap.docs[0].data().nom, "Jugador 1");
  assert.equal(snap.docs[0].exists, true);
  assert.equal(typeof snap.forEach, "function");
});

test("data() entrega copias y no permite alterar los datos originales", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Original", meta: { dorsal: 4 } } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const primera = await db.collection("jugadores").get();
  const copia = primera.docs[0].data();
  copia.nom = "Modificado";
  copia.meta.dorsal = 99;

  const segunda = await db.collection("jugadores").get();
  assert.equal(segunda.docs[0].data().nom, "Original");
  assert.equal(segunda.docs[0].data().meta.dorsal, 4);
});

test("aplica limit(n) a la consulta", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: {} },
    { id: "p2", coleccion: "jugadores", data: {} }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const snap = await db.collection("jugadores").limit(1).get();

  assert.equal(snap.size, 1);
  assert.equal(sb._calls[0].max, 1);
});

test("rechaza colecciones no incluidas en la lista permitida", () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase());
  assert.throws(() => db.collection("perfiles"), /no habilitada/);
});

test("rechaza límites inválidos", () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase());
  assert.throws(() => db.collection("jugadores").limit(-1), /entero no negativo/);
  assert.throws(() => db.collection("jugadores").limit(1.5), /entero no negativo/);
});

test("propaga errores de lectura", async () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase([], { message: "permiso denegado" }));
  await assert.rejects(db.collection("jugadores").get(), /permiso denegado/);
});

test("onSnapshot emite lectura inicial y recargas por cambios; permite cancelar", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Jugador 1" } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const sizes = [];
  const stop = db.collection("jugadores").onSnapshot(s => sizes.push(s.size));

  await new Promise(resolve => setTimeout(resolve, 10));
  sb._emit();
  await new Promise(resolve => setTimeout(resolve, 10));
  stop();
  sb._emit();
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.deepEqual(sizes, [1, 1]);
  assert.equal(sb._removed(), true);
});

test("onSnapshot entrega los errores al callback de fallo", async () => {
  const sb = fakeSupabase([], { message: "lectura fallida" });
  const db = window.AlegaDbCompat.crear(sb);
  const errores = [];
  const stop = db.collection("jugadores").onSnapshot(() => {}, e => errores.push(e.message));

  await new Promise(resolve => setTimeout(resolve, 10));
  stop();
  assert.deepEqual(errores, ["Error leyendo jugadores: lectura fallida"]);
});
