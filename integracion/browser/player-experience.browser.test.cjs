"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const script = fs.readFileSync(path.join(root, "integracion/player-experience.js"), "utf8");
const fixture = `<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body>
<nav>
<button id="tab-entrenamientos" aria-pressed="true">Entrenamientos</button>
<button id="tab-carga" aria-pressed="false">Carga</button>
</nav>
<section id="panel-entrenamientos"><div id="mis"></div></section>
<section id="panel-carga" hidden>
<label>Ejercicio<select id="carga-ejercicio"></select></label>
<label>Periodo<select id="carga-periodo"><option value="4s">4 semanas</option><option value="3m">3 meses</option><option value="6m">6 meses</option><option value="todo">Todo</option></select></label>
<div id="carga-contenido"></div>
</section>
<div id="media"></div>
<script src="/player-experience.js"></script>
</body></html>`;

test("las pestañas, los gráficos y el historial usan solo series realmente realizadas", async t => {
  const server = http.createServer((req, res) => {
    if (req.url === "/fixture.html") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(fixture);
    }
    if (req.url === "/player-experience.js") {
      res.writeHead(200, { "content-type": "application/javascript" });
      return res.end(script);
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
  await page.goto("http://127.0.0.1:" + server.address().port + "/fixture.html");
  await page.evaluate(() => {
    const hoy = new Date();
    const dia = offset => {
      const d = new Date(hoy);
      d.setDate(d.getDate() - offset);
      return d.toISOString().slice(0, 10);
    };
    const tareas = [
      { id: "t1", fecha: dia(10), nombre: "Fuerza A", ejercicios: [{ ejercicio: "Sentadilla", series: [] }, { ejercicio: "Peso muerto", series: [] }] },
      { id: "t2", fecha: dia(3), nombre: "Fuerza B", ejercicios: [{ ejercicio: "Sentadilla", series: [] }] },
      { id: "t3", fecha: dia(45), nombre: "Fuerza antigua", ejercicios: [] }
    ];
    const registros = [
      { tarea_id: "t1", plan: [{ ejercicio: "Sentadilla" }, { ejercicio: "Peso muerto" }], series: [
        { orden: 0, serie: 1, realizado: true, kg: "60", reps: "8", rir: "2" },
        { orden: 0, serie: 2, realizado: true, kg: "65", reps: "6", rir: "1" },
        { orden: 1, serie: 1, realizado: false, kg: "100", reps: "5", rir: "2" }
      ] },
      { tarea_id: "t2", plan: [{ ejercicio: "Sentadilla" }], series: [
        { orden: 0, serie: 1, realizado: true, kg: "70", reps: "8", rir: "2" },
        { orden: 0, serie: 2, realizado: true, kg: "75", reps: "6", rir: "1" }
      ] },
      { tarea_id: "t3", series: [
        { ejercicio: "Sentadilla", serie: 1, realizado: true, kg: "55", reps: "10", rir: "3" }
      ] }
    ];
    window.testTasks = tareas;
    window.testRecords = registros;
    document.getElementById("carga-periodo").value = "todo";
    window.experiencia = window.AlegaPlayerExperience.crear();
    window.experiencia.establecerDatos(tareas, registros);
  });
  assert.equal(await page.locator("#carga-ejercicio option").count(), 1);
  assert.equal(await page.locator("#carga-ejercicio").inputValue(), "sentadilla");
  await page.locator("#tab-carga").click();
  assert.equal(await page.locator("#panel-carga").isVisible(), true);
  assert.equal(await page.locator("#panel-entrenamientos").isVisible(), false);
  const estado = await page.evaluate(() => ({
    ejercicio: document.getElementById("carga-ejercicio").value,
    periodo: document.getElementById("carga-periodo").value,
    contenido: document.getElementById("carga-contenido").innerText,
    historial: window.AlegaPlayerExperience.construirHistorial(window.testTasks, window.testRecords).map(x => ({
      nombre: x.nombre, series: x.series.length, fechas: x.series.map(s => s.fechaMs)
    }))
  }));
  assert.match(estado.contenido, /Peso máximo utilizado por sesión/, JSON.stringify(estado));
  assert.equal(await page.locator("#carga-contenido .load-chart").count(), 2);
  assert.match(await page.locator("#carga-contenido").innerText(), /75 kg/);
  assert.match(await page.locator("#carga-contenido").innerText(), /Sentadilla/);
  assert.equal(await page.locator("#carga-contenido tbody tr").count(), 5);
  await page.locator("#carga-periodo").selectOption("4s");
  assert.equal(await page.locator("#carga-contenido tbody tr").count(), 4);
  await page.locator("#carga-periodo").selectOption("todo");
  assert.equal(await page.locator("#carga-contenido tbody tr").count(), 5);
});

test("las fotos y los vídeos compatibles se muestran dentro del ejercicio y se rechazan protocolos inseguros", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/fixture.html") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(fixture);
    }
    if (req.url === "/player-experience.js") {
      res.writeHead(200, { "content-type": "application/javascript" });
      return res.end(script);
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port + "/fixture.html");
    const result = await page.evaluate(() => {
      const root = document.getElementById("media");
      window.AlegaPlayerExperience.renderMedia({
        foto: "data:image/png;base64,iVBORw0KGgo=",
        v: "https://cdn.example.com/demo.mp4"
      }, "Sentadilla", root);
      const safeCount = root.querySelectorAll("img,video").length;
      const videoSrc = root.querySelector("video")?.getAttribute("src");
      const bad = document.createElement("div");
      window.AlegaPlayerExperience.renderMedia({
        foto: "javascript:alert(1)",
        v: "javascript:alert(2)"
      }, "Ejercicio inseguro", bad);
      return { safeCount, videoSrc, unsafeCount: bad.children.length };
    });
    assert.equal(result.safeCount, 2);
    assert.equal(result.videoSrc, "https://cdn.example.com/demo.mp4");
    assert.equal(result.unsafeCount, 0);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("los enlaces de YouTube se convierten en reproductores privacy-enhanced", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/fixture.html") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(fixture);
    }
    if (req.url === "/player-experience.js") {
      res.writeHead(200, { "content-type": "application/javascript" });
      return res.end(script);
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port + "/fixture.html");
    const src = await page.evaluate(() => {
      const root = document.getElementById("media");
      window.AlegaPlayerExperience.renderMedia({ v: "https://youtu.be/abc123" }, "Salto", root);
      return root.querySelector("iframe")?.getAttribute("src");
    });
    assert.equal(src, "https://www.youtube-nocookie.com/embed/abc123");
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
