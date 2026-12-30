const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const loader = fs.readFileSync(path.join(__dirname, "cargar-ordenador-central.html"), "utf8");
const portal = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("el JavaScript del cargador tiene sintaxis válida", () => {
  const scripts = [...loader.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, "debe existir un único script inline");
  assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
});

test("el cargador usa la configuración pública actual y no necesita CORS al portal", () => {
  const configPattern = /const CFG=\{url:"([^"]+)",key:"([^"]+)",dominio:"([^"]+)"\}/;
  const config = portal.match(configPattern);
  assert.ok(config, "index.html debe conservar el formato CFG esperado");
  assert.ok(loader.includes(JSON.stringify({ url: config[1], key: config[2], dominio: config[3] })),
    "la configuración pública embebida debe coincidir con la del portal");
  assert.ok(loader.includes("https://alega-player-portal.onrender.com/"));
  assert.ok(loader.includes("https://alega-player-preview.onrender.com/"));
  assert.ok(loader.includes("comparteOrigenConPortal()"));
  assert.doesNotMatch(loader, /fetch\(PLAYER_PORTAL_URL/);
});

test("el bootstrap carga los adaptadores antes del código original", () => {
  const expected = [
    "claude-db-read-compat.js",
    "alega-sync.js",
    "central-player-bridge.js",
    "central-auth.js",
    "central-session-guard.js"
  ];
  let previous = -1;
  for (const file of expected) {
    const position = loader.indexOf(file);
    assert.ok(position > previous, file + " debe respetar el orden de carga");
    previous = position;
  }
  assert.match(loader, /insertarAntesDelCodigoOriginal\(original, bootstrap\)/);
});

test("el cargador limita el tamaño y exige un documento HTML completo", () => {
  assert.match(loader, /5 \* 1024 \* 1024/);
  assert.match(loader, /<html\b/);
  assert.match(loader, /<body\b/);
});


test("el cargador no anuncia que está listo antes del evento load del iframe", () => {
  assert.match(loader, /frame\.addEventListener\("load"/);
  assert.match(loader, /Abriendo el ordenador central…/);
  assert.match(loader, /Documento abierto\. Inicia sesión/);
});


test("el bootstrap del iframe genera cierres script HTML reales", () => {
  assert.match(loader, /const closeScript = "<\/scr" \+ "ipt>"/);
  assert.equal((loader.match(/\+ closeScript/g) || []).length, 9);
  assert.doesNotMatch(loader, /<\\\/script>/);
});
