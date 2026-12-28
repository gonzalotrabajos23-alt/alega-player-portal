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
        { reps: "4", rir: "2", kg: "80", segs: "", rest: "120" },
        { reps: "4", rir: "2", kg: "85", segs: "", rest: "120" }
      ]
    },
    {
      bloque: "Optimizador",
      ejercicio: "Peso muerto rumano",
      obs: "",
      series: [
        { reps: "3", rir: "", kg: "43", segs: " tempo ", rest: "90" }
      ]
    }
  ]);
});

test("admite filas antiguas con c cuando no existe s", () => {
  const resultado = sync.convertirFilas([
    { b: "Principal" },
    { c: ["Sentadilla", "5", "2", "100", "", "", "150", "Sin dolor"] }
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
      rest: "150"
    }]
  }]);
});

test("devuelve una lista vacía si no hay ejercicios", () => {
  assert.deepEqual(sync.convertirFilas([{ b: "Principal" }]), []);
});
