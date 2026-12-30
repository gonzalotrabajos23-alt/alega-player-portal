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
  assert.match(html, /d\.dataset\.estado=a\.cancelada\?"cancelada":estadoFiltro\(g\?\.estado\)/);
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

test("los filtros móviles clasifican todos los estados del registro", () => {
  const normalizerStart = html.indexOf("function estadoFiltro(");
  const normalizerEnd = html.indexOf("\\n", normalizerStart);
  const start = html.indexOf("const grupoEstadoMovil=");
  const end = html.indexOf("function pintar", start);
  assert.ok(normalizerStart >= 0 && normalizerEnd > normalizerStart && start >= 0 && end > start, "no se encontraron los clasificadores de estado");
  const grupoEstadoMovil = new Function(html.slice(normalizerStart, normalizerEnd) + ";" + html.slice(start, end) + ";return grupoEstadoMovil;")();
  assert.equal(grupoEstadoMovil("pendiente"), "pend");
  assert.equal(grupoEstadoMovil("en curso"), "pend");
  assert.equal(grupoEstadoMovil("completado"), "hecha");
  assert.equal(grupoEstadoMovil("completada"), "hecha");
  assert.equal(grupoEstadoMovil("no realizado"), "no");
  assert.equal(grupoEstadoMovil("no_realizada"), "no");
  assert.equal(grupoEstadoMovil("cancelado"), "no");
});

test("el filtro del preparador normaliza los estados persistidos", () => {
  const start = html.indexOf("function estadoFiltro(");
  const end = html.indexOf("\n", start);
  assert.ok(start >= 0 && end > start, "no se encontró el normalizador de estados");
  const estadoFiltro = new Function(html.slice(start, end) + ";return estadoFiltro;")();
  assert.equal(estadoFiltro("completado"), "completada");
  assert.equal(estadoFiltro("completada"), "completada");
  assert.equal(estadoFiltro("no realizado"), "no_realizada");
  assert.equal(estadoFiltro("no_realizada"), "no_realizada");
  assert.equal(estadoFiltro("en curso"), "en_curso");
  assert.equal(estadoFiltro("en_curso"), "en_curso");
  assert.equal(estadoFiltro("cancelado"), "cancelada");
  assert.equal(estadoFiltro("cancelada"), "cancelada");
  assert.equal(estadoFiltro("pendiente"), "pendiente");
  assert.equal(estadoFiltro(null), "pendiente");
  assert.equal(estadoFiltro("  COMPLETADO "), "completada");
  assert.equal(estadoFiltro("constructor"), "constructor");
  assert.match(html, /grupoEstadoMovil=estado=>\{const e=estadoFiltro\(estado\)/);
  assert.equal(estadoFiltro("  NO REALIZADO "), "no_realizada");
  assert.equal(estadoFiltro(" CANCELADO "), "cancelada");
});

test("los filtros móviles no dependen del texto visible del entrenamiento", () => {
  assert.match(html, /d\.dataset\.estado=tarea\.cancelada\?"cancelado":reg\?\.estado\|\|"pendiente"/);
  assert.match(html, /d\.dataset\.fin=!tarea\.cancelada&&cerrado\(\)/);
  assert.match(html, /e=d\.dataset\.estado\|\|"pendiente",fin=d\.dataset\.fin\|\|""/);
  assert.doesNotMatch(html, /s\.textContent\.split\(" · "\)/);
});
