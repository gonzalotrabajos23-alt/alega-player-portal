"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const loader = fs.readFileSync(path.join(root, "integracion/cargar-ordenador-central.html"));
const portal = fs.readFileSync(path.join(root, "index.html"));
const stubs = {
  "/integracion/claude-db-read-compat.js": 'window.loadOrder=(window.loadOrder||[]).concat("compat");',
  "/integracion/alega-sync.js": 'window.loadOrder=(window.loadOrder||[]).concat("sync");',
  "/integracion/central-player-bridge.js": 'window.loadOrder=(window.loadOrder||[]).concat("bridge");',
  "/integracion/central-auth.js": 'window.loadOrder=(window.loadOrder||[]).concat("auth");window.AlegaCentralAuth={iniciar:function(c){window.centralConfig=c;return {}}};',
  "/integracion/central-session-guard.js": 'window.loadOrder=(window.loadOrder||[]).concat("session-guard");',
  "/integracion/central-assignment-hook.js": 'window.loadOrder=(window.loadOrder||[]).concat("assignment-hook");',
  "/integracion/central-player-panel.js": 'window.loadOrder=(window.loadOrder||[]).concat("player-panel");'
};

test("el cargador abre el HTML seleccionado y ejecuta el bootstrap en el iframe", async t => {
  const server = http.createServer((req, res) => {
    if (req.url === "/integracion/cargar-ordenador-central.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(loader);
    }
    if (req.url === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(portal);
    }
    if (stubs[req.url]) {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" }); return res.end(stubs[req.url]);
    }
    if (req.url.includes("supabase-js")) {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" }); return res.end("window.supabase={};");
    }
    res.writeHead(404); res.end("not found");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise(resolve => server.close(resolve)); });

  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("https://cdn.jsdelivr.net/**", route => route.fulfill({ status: 200, contentType: "application/javascript", body: "window.supabase={};" }));
  await page.goto("http://127.0.0.1:" + server.address().port + "/integracion/cargar-ordenador-central.html");
  await page.locator("#htmlFile").setInputFiles({
    name: "central-fixture.html",
    mimeType: "text/html",
    buffer: Buffer.from('<!doctype html><html><head><title>Fixture</title></head><body><main id="fixture">HTML original ejecutado</main><script>window.originalRan=true;window.originalObservedOrder=(window.loadOrder||[]).join(",");</script></body></html>')
  });
  await page.getByRole("button", { name: "Cargar ordenador central" }).click();
  const frame = page.frameLocator("#app");
  await frame.locator("#fixture").waitFor();
  await assert.doesNotReject(() => frame.locator("#fixture").textContent());
  await page.waitForFunction(() => {
    const f = document.querySelector("#app");
    return f && f.contentWindow && f.contentWindow.originalRan === true;
  });
  const result = await page.locator("#app").evaluate(f => ({
    ran: f.contentWindow.originalRan,
    order: f.contentWindow.originalObservedOrder,
    configUrl: f.contentWindow.centralConfig?.url
  }));
  assert.equal(result.ran, true);
  assert.equal(result.order, "compat,sync,bridge,auth,session-guard,assignment-hook,player-panel");
  assert.match(result.configUrl, /^https:\/\//);
  assert.deepEqual(errors, []);
});


test("el cargador bloquea los orígenes de producción y preview de Alega Player", async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext();
  for (const origin of [
    "https://alega-player-portal.onrender.com",
    "https://alega-player-preview.onrender.com"
  ]) {
    await context.route(origin + "/**", route => route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: loader
    }));
    const page = await context.newPage();
    await page.goto(origin + "/integracion/cargar-ordenador-central.html");
    assert.equal(await page.locator("#htmlFile").isDisabled(), true, origin + " debe bloquear el selector");
    assert.equal(await page.getByRole("button", { name: "Cargar ordenador central" }).isDisabled(), true, origin + " debe bloquear la ejecución");
    assert.match(await page.locator("#status").textContent(), /Bloqueado por seguridad/);
    await page.close();
  }
  await context.close();
});
