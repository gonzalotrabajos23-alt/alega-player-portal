"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const guard = fs.readFileSync(path.resolve(__dirname, "../central-session-guard.js"), "utf8");

test("el cierre de sesión reconstruye el iframe y elimina el estado en memoria del Artifact", async t => {
  const server = http.createServer((req, res) => {
    if (req.url === "/host") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end('<!doctype html><iframe id="app" srcdoc="&lt;!doctype html&gt;&lt;script src=&quot;/integracion/central-session-guard.js&quot;&gt;&lt;/script&gt;&lt;main&gt;Ordenador central&lt;/main&gt;"></iframe>');
    }
    if (req.url === "/integracion/central-session-guard.js") {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      return res.end(guard);
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  });

  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + server.address().port + "/host");
  const frame = page.locator("#app");
  await frame.waitFor();
  await page.waitForFunction(() => {
    const child = document.querySelector("#app")?.contentWindow;
    return child?.document?.querySelector("main")?.textContent === "Ordenador central";
  });

  await frame.evaluate(el => {
    el.contentWindow.privatePlayerData = { name: "Dato privado de prueba" };
    el.contentWindow.sessionStorage.setItem("alega-central-pending:" + "a".repeat(64), "request-id");
    el.contentWindow.sessionStorage.setItem("other-session-setting", "preserve");
    const script = el.contentDocument.createElement("script");
    script.textContent = 'let privateLexicalData = { name: "Binding privado de prueba" };';
    el.contentDocument.head.append(script);
    el.contentWindow.document.body.dataset.beforeLogout = "true";
  });
  const lexicalBefore = await frame.evaluate(el => el.contentWindow.eval("typeof privateLexicalData"));
  assert.equal(lexicalBefore, "object");
  const reload = frame.evaluate(el => new Promise(resolve => {
    el.addEventListener("load", resolve, { once: true });
  }));
  await frame.evaluate(el => el.contentWindow.dispatchEvent(new Event("alega:central-logout")));
  await reload;

  const state = await frame.evaluate(el => ({
    privateData: el.contentWindow.privatePlayerData,
    oldDom: el.contentWindow.document.body.dataset.beforeLogout,
    text: el.contentWindow.document.querySelector("main")?.textContent
  }));
  assert.equal(state.privateData, undefined);
  assert.equal(state.oldDom, undefined);
  assert.equal(state.text, "Ordenador central");
  assert.equal(await frame.evaluate(el => el.contentWindow.eval("typeof privateLexicalData")), "undefined");
  const storage = await frame.evaluate(el => ({
    pending: el.contentWindow.sessionStorage.getItem("alega-central-pending:" + "a".repeat(64)),
    other: el.contentWindow.sessionStorage.getItem("other-session-setting")
  }));
  assert.equal(storage.pending, "request-id");
  assert.equal(storage.other, "preserve");
});
