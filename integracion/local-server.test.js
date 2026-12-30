"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const script = fs.readFileSync(path.resolve(__dirname, "../SERVIDOR-LOCAL.ps1"), "utf8");

test("el servidor local solo escucha en loopback", () => {
  assert.match(script, /TcpListener\]::new\(\[System\.Net\.IPAddress\]::Loopback/);
});

test("el servidor local impide escapar del directorio del proyecto", () => {
  assert.match(script, /\$rootPrefix\s*=\s*\$root\.TrimEnd/);
  assert.match(script, /StartsWith\(\$rootPrefix,\s*\[StringComparison\]::OrdinalIgnoreCase\)/);
  assert.doesNotMatch(script, /StartsWith\(\$root,/);
});

test("el servidor local no habilita CORS wildcard", () => {
  assert.doesNotMatch(script, /Access-Control-Allow-Origin:\s*\*/i);
});
