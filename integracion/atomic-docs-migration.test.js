const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationPath = path.join(__dirname, "migrations", "20261230_atomic_docs_writes.sql");
const adapterPath = path.join(__dirname, "claude-db-read-compat.js");
const sql = fs.readFileSync(migrationPath, "utf8");
const adapter = fs.readFileSync(adapterPath, "utf8");

test("las RPC de escritura declaran SECURITY INVOKER y no SECURITY DEFINER", () => {
  for (const name of ["alega_jsonb_deep_merge", "alega_docs_set_merge", "alega_docs_update"]) {
    const start = sql.indexOf("function public." + name);
    assert.notEqual(start, -1, "Falta la función " + name);
    const block = sql.slice(start, sql.indexOf("as $$", start));
    assert.match(block, /security invoker/i, name + " debe ejecutarse con permisos del invocador");
    assert.doesNotMatch(block, /security definer/i);
  }
});

test("la migración restringe las colecciones al mismo allowlist que el adaptador", () => {
  const match = adapter.match(/new Set\(opciones\.colecciones \|\| \[([\s\S]*?)\]\)/);
  assert.ok(match, "No se encontró el allowlist del adaptador");
  const allowed = [...match[1].matchAll(/"([^"]+)"/g)].map(x => x[1]).sort();
  const sqlMatch = sql.match(/p_coleccion not in \(([^)]+)\)/);
  assert.ok(sqlMatch, "No se encontró la lista permitida SQL");
  const sqlAllowed = [...sqlMatch[1].matchAll(/'([^']+)'/g)].map(x => x[1]).sort();
  assert.deepEqual(sqlAllowed, allowed);
});

test("las RPC validan argumentos nulos y exigen patches JSON objeto", () => {
  assert.match(sql, /p_coleccion is null[\s\S]*?p_patch is null or jsonb_typeof\(p_patch\) <> 'object'/i);
  assert.match(sql, /p_id is null or btrim\(p_id\) = ''/i);
  assert.match(sql, /p_patch is null or jsonb_typeof\(p_patch\) <> 'object'/i);
});

test("el merge atómico usa la clave única (coleccion,id) y no construye SQL dinámico", () => {
  assert.match(sql, /on conflict \(coleccion, id\) do update/i);
  assert.match(sql, /alega_jsonb_deep_merge\(public\.docs\.data, excluded\.data\)/i);
  assert.doesNotMatch(sql, /execute\s+format\s*\(/i);
});

test("solo authenticated puede ejecutar las RPC de escritura y el helper", () => {
  for (const signature of [
    "alega_jsonb_deep_merge(jsonb,jsonb)",
    "alega_docs_set_merge(text,text,jsonb)",
    "alega_docs_update(text,text,jsonb)"
  ]) {
    assert.match(sql, new RegExp("revoke all on function public\\." + signature.replace(/[(),]/g, "\\$&") + " from public, anon", "i"));
    assert.match(sql, new RegExp("grant execute on function public\\." + signature.replace(/[(),]/g, "\\$&") + " to authenticated", "i"));
  }
});
