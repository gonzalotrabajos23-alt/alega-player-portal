"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");

test("todos los bloques JavaScript inline tienen sintaxis válida", () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length >= 2, "se esperaban los bloques de aplicación y filtros");
  scripts.forEach((source, index) => {
    assert.doesNotThrow(() => new Function(source), "bloque JavaScript " + (index + 1));
  });
});

test("el documento no contiene identificadores HTML duplicados", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  assert.deepEqual(duplicates, []);
});

test("se conservan Carga, filtros y navegación móvil", () => {
  for (const id of [
    "jtab-ent", "jtab-carga", "jview-ent", "jview-carga",
    "carga-ejercicio", "carga-chart", "carga-tabla",
    "reg-jugador", "reg-desde", "reg-hasta", "reg-estado", "reg-limpiar", "reg-resumen"
  ]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /#jugador>\.tabs\s*\{[^}]*position:fixed/s);
  assert.match(html, /@media\s*\(max-width:\s*620px\)/);
  assert.match(html, /@media\s*\(max-width:\s*380px\)/);
});

test("el panel preparador filtra por jugador, fechas y estado", () => {
  assert.match(html, /d\.dataset\.jugador=a\.jugador_id/);
  assert.match(html, /d\.dataset\.fecha=a\.fecha/);
  assert.match(html, /d\.dataset\.estado=a\.cancelada\?"cancelada":g\?\.estado\|\|"pendiente"/);
  assert.match(html, /const rangoInvalido=!!\(desde&&hasta&&desde>hasta\)/);
  assert.match(html, /reg-limpiar/);
});

test("el conversor conserva el tempo de las prescripciones actuales", () => {
  const start = html.indexOf("const plano=");
  const end = html.indexOf("const leer=", start);
  assert.ok(start >= 0 && end > start, "no se encontró el conversor de prescripciones");
  const { plano, previsto } = new Function(html.slice(start, end) + ";return {plano,previsto};")();
  const actual = plano([
    { b: "Principal" },
    { e: "Sentadilla", s: [{ v: ["5", "2", "80", "", "75", "90", "3-1-1"] }] }
  ]);
  assert.equal(actual[0].series[0].tempo, "3-1-1");
  assert.equal(actual[0].series[0].percent_rm, "75");
  assert.match(previsto(actual[0].series[0]), /75 % RM/);
  assert.match(previsto(actual[0].series[0]), /tempo 3-1-1/);

  const cero = plano([
    { e: "Salto", s: [{ v: [0, 0, 0, 0, 0, 0, 0] }] }
  ]);
  assert.equal(previsto(cero[0].series[0]), "0 reps · 0 kg · RIR 0 · 0 s · 0 % RM · descanso 0 · tempo 0");

  const legacy = plano([{ c: ["Peso muerto", "5", "2", "100", "", "70", "120", "Notas"] }]);
  assert.equal(legacy[0].series[0].percent_rm, "70");
  assert.equal(legacy[0].series[0].tempo, "");
});

test("los filtros móviles normalizan estados persistidos y no leen el texto visible", () => {
  const normalizerStart = html.indexOf("function estadoFiltro(");
  const normalizerEnd = html.indexOf("\n", normalizerStart);
  const start = html.indexOf("const grupoEstadoMovil=");
  const end = html.indexOf("function pintar", start);
  assert.ok(normalizerStart >= 0 && normalizerEnd > normalizerStart && start >= 0 && end > start, "no se encontraron los clasificadores");
  const grupoEstadoMovil = new Function(html.slice(normalizerStart, normalizerEnd) + ";" + html.slice(start, end) + ";return grupoEstadoMovil;")();
  assert.equal(grupoEstadoMovil("pendiente"), "pend");
  assert.equal(grupoEstadoMovil("en curso"), "pend");
  assert.equal(grupoEstadoMovil("completado"), "hecha");
  assert.equal(grupoEstadoMovil("completada"), "hecha");
  assert.equal(grupoEstadoMovil("no realizado"), "no");
  assert.equal(grupoEstadoMovil("no_realizada"), "no");
  assert.equal(grupoEstadoMovil("cancelado"), "no");
  assert.equal(grupoEstadoMovil("cancelada"), "no");
  assert.match(html, /d\.dataset\.estado=tarea\.cancelada\?"cancelado":reg\?\.estado\|\|"pendiente"/);
  assert.match(html, /d\.dataset\.fin=!tarea\.cancelada&&cerrado\(\)/);
  assert.doesNotMatch(html, /s\.textContent\.split\(" · "\)/);
});

test("la evolución de carga incluye exclusivamente series realizadas", () => {
  const start = html.indexOf("function numeroCarga(");
  const end = html.indexOf("function dibujarCarga(", start);
  assert.ok(start >= 0 && end > start, "no se encontraron las funciones de carga");
  const prepararCarga = new Function(html.slice(start, end) + ";return prepararCarga;")();
  const rows = prepararCarga(
    [{ id: "t1", fecha: "2026-12-30", nombre: "Fuerza", ejercicios: [{ ejercicio: "Sentadilla" }, { ejercicio: "Press" }] }],
    [{ tarea_id: "t1", series: [
      { orden: 0, serie: 1, realizado: true, kg: "80", reps: "5", rir: "2" },
      { orden: 0, serie: 2, realizado: false, kg: "80", reps: "4", rir: "1" },
      { orden: 1, serie: 1, realizado: null, kg: "40", reps: "8", rir: "3" },
      { orden: 1, serie: 2, realizado: true, kg: "40", reps: "8", rir: "3" }
    ] }]
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.ejercicio), ["Sentadilla", "Press"]);
  assert.deepEqual(rows.map(row => row.kg), [80, 40]);
  assert.ok(rows.every(row => row.tareaId === "t1"));
});

test("el entrenamiento admite foto y vídeo del mismo ejercicio", () => {
  assert.match(html, /cat\\?\.foto/);
  assert.match(html, /cat\\?\.v/);
  assert.match(html, /className="exercise-video"/);
  assert.match(html, /frame\.allowFullscreen=true/);
  assert.match(html, /media\.controls=true/);
});
