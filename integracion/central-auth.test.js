const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const auth = fs.readFileSync(path.join(__dirname, "central-auth.js"), "utf8");
const bridge = fs.readFileSync(path.join(__dirname, "central-player-bridge.js"), "utf8");
const sync = fs.readFileSync(path.join(__dirname, "alega-sync.js"), "utf8");

test("autenticación publica el puente con el mismo nombre que consume el ordenador central", () => {
  assert.match(bridge, /window\.AlegaCentralBridge\s*=\s*Object\.freeze\(\{\s*crear\s*\}\)/);
  assert.match(auth, /window\.AlegaCentralBridge\.crear\(sync\)/);
  assert.match(auth, /window\.alegaCentralBridge\s*=\s*window\.AlegaCentralBridge\.crear\(sync\)/);
});

test("el puente se inicializa solo después de crear AlegaSync", () => {
  const syncPosition = auth.indexOf("sync = window.AlegaSync.crear(sb)");
  const bridgePosition = auth.indexOf("window.AlegaCentralBridge.crear(sync)");
  assert.ok(syncPosition >= 0);
  assert.ok(bridgePosition > syncPosition);
  assert.match(sync, /window\.AlegaSync\s*=\s*Object\.freeze\(\{\s*crear\s*\}\)/);
});

test("la integración no incorpora una clave service_role", () => {
  for (const source of [auth, bridge, sync]) {
    assert.doesNotMatch(source, /service_role/i);
  }
});
