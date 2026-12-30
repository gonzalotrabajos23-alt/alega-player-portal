"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");

const root=path.resolve(__dirname,"../..");
const panelScript=fs.readFileSync(path.join(root,"integracion/central-player-panel.js"));
const fixture=`<!doctype html><html><body>
<script>
window.currentTasks=[{
 id:"tarea-1",fecha:"2026-12-29",nombre:"Fuerza A",cancelada:false,
 ejercicios:[{ejercicio:"Sentadilla",series:[{kg:70,reps:8,rir:2,percent_rm:80,rest:90,tempo:"3-1-1"}]}],
 registro:{estado:"completada",series:[{orden:0,serie:1,realizado:true,kg:80,reps:8,rir:2}],
 comentario:"Bien",molestias:"Tirantez leve",motivo:"",plan:[{ejercicio:"Sentadilla",series:[{kg:70,reps:8,rir:2,percent_rm:80,rest:90,tempo:"3-1-1"}]}]}
},{
 id:"tarea-2",fecha:"2026-12-30",nombre:"Fuerza B",cancelada:false,
 ejercicios:[{ejercicio:"Peso muerto",series:[{kg:100,reps:5,rir:3}]}],
 registro:{estado:"en_curso",series:[{orden:0,serie:1,realizado:null,kg:100,reps:5,rir:3}],comentario:"En ejecución"}
}];
window.stopRealtimeCalled=false;
window.realtimeCallback=null;
window.alegaSync={async obtenerJugadores(){return [{id:"jugador-1",nombre:"Jugador Uno",dorsal:7}]}};
window.alegaCentralBridge={
 async consultar(){return window.currentTasks},
 async escuchar(cb){window.realtimeCallback=cb;return ()=>{window.stopRealtimeCalled=true}}
};
</script>
<script src="/central-player-panel.js"></script>
</body></html>`;

test("el panel central muestra registros y se actualiza por Realtime en solo lectura",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 const frame=page.locator("#alega-player-monitor");
 await frame.locator("button.launcher").click();
 await frame.getByRole("combobox").selectOption("jugador-1");
 await frame.getByText("Completada").waitFor();
 let visible=await frame.locator(".content").innerText();
 assert.match(visible,/Sentadilla/);
 assert.match(visible,/80 kg/);
 assert.match(visible,/8 rep/);
 assert.match(visible,/RIR 2/);
 assert.match(visible,/80 % RM/);
 assert.match(visible,/Previsto: 70 kg/);
 assert.match(visible,/Real: 80 kg/);
 assert.match(visible,/descanso 90 s/);
 assert.match(visible,/tempo 3-1-1/);
 assert.match(visible,/Tirantez leve/);
 assert.match(visible,/En curso/);
 assert.match(visible,/Fuerza B/);
 await page.evaluate(()=>{
  window.currentTasks[0].registro.comentario="Actualizado por Realtime";
  window.realtimeCallback({tabla:"registros",payload:{}});
 });
 await frame.getByText("Actualizado por Realtime").waitFor();
 await frame.locator("button.launcher").click();
 assert.equal(await page.evaluate(()=>window.stopRealtimeCalled),true);
});


test("una respuesta de seguimiento que llega después del logout no restaura datos del jugador",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.evaluate(()=>{
  window.pendingConsultation=null;
  window.alegaCentralBridge.consultar=()=>new Promise(resolve=>{window.pendingConsultation=resolve});
 });
 const panel=page.locator("#alega-player-monitor");
 await panel.locator("button.launcher").click();
 await panel.getByRole("combobox").selectOption("jugador-1");
 await page.waitForFunction(()=>typeof window.pendingConsultation==="function");
 await page.evaluate(()=>{
  window.alegaCentralBridge=null;
  window.dispatchEvent(new Event("alega:central-logout"));
  window.pendingConsultation([{id:"private-task",fecha:"2026-12-30",nombre:"Dato privado tras logout",ejercicios:[],registro:null}]);
 });
 await page.waitForTimeout(100);
 assert.match(await panel.locator(".content").innerText(),/Inicia sesión como preparador/);
 assert.doesNotMatch(await panel.locator(".content").innerText(),/Dato privado tras logout/);
 assert.equal(await panel.locator(".panel").evaluate(el=>el.classList.contains("open")),false);
});

test("una carga de jugadores pendiente no restaura nombres privados después del logout",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 const panel=page.locator("#alega-player-monitor");
 await page.evaluate(()=>{
  window.pendingPlayers=null;
  window.alegaSync.obtenerJugadores=()=>new Promise(resolve=>{window.pendingPlayers=resolve});
 });
 await panel.locator("button.launcher").click();
 await page.waitForFunction(()=>typeof window.pendingPlayers==="function");
 await page.evaluate(()=>{
  window.alegaSync=null;
  window.alegaCentralBridge=null;
  window.dispatchEvent(new Event("alega:central-logout"));
  window.pendingPlayers([{id:"private-player",nombre:"Jugador privado",dorsal:99}]);
 });
 await page.waitForTimeout(100);
 const selector=panel.locator("select");
 const selectorText=await selector.evaluate(el=>el.textContent);
 assert.match(selectorText,/Inicia sesión como preparador/);
 assert.doesNotMatch(selectorText,/Jugador privado/);
 assert.equal(await panel.locator(".panel").evaluate(el=>el.classList.contains("open")),false);
});


test("libera una suscripción Realtime antigua si se cierra y reabre antes de conectar",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.evaluate(()=>{
  window.subscriptionResolvers=[];
  window.stoppedSubscriptions=[];
  window.alegaCentralBridge.escuchar=()=>new Promise(resolve=>window.subscriptionResolvers.push(resolve));
 });
 const panel=page.locator("#alega-player-monitor");
 const launcher=panel.locator("button.launcher");
 await launcher.click();
 await page.waitForFunction(()=>window.subscriptionResolvers.length===1);
 await launcher.click();
 await launcher.click();
 await page.waitForFunction(()=>window.subscriptionResolvers.length===2);
 await page.evaluate(()=>{
  window.subscriptionResolvers[0](()=>window.stoppedSubscriptions.push("old"));
  window.subscriptionResolvers[1](()=>window.stoppedSubscriptions.push("current"));
 });
 await page.waitForFunction(()=>window.stoppedSubscriptions.includes("old"));
 assert.deepEqual(await page.evaluate(()=>window.stoppedSubscriptions),["old"]);
 await launcher.click();
 assert.deepEqual(await page.evaluate(()=>window.stoppedSubscriptions),["old","current"]);
});


test("un error tardío al cargar jugadores no pisa el estado de sesión cerrada",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.evaluate(()=>{
  window.rejectPlayers=null;
  window.alegaSync.obtenerJugadores=()=>new Promise((resolve,reject)=>{window.rejectPlayers=reject});
 });
 const panel=page.locator("#alega-player-monitor");
 await panel.locator("button.launcher").click();
 await page.waitForFunction(()=>typeof window.rejectPlayers==="function");
 await page.evaluate(()=>{
  window.alegaSync=null;
  window.alegaCentralBridge=null;
  window.dispatchEvent(new Event("alega:central-logout"));
  window.rejectPlayers(new Error("error privado de consulta tardía"));
 });
 await page.waitForTimeout(100);
 assert.match(await panel.locator(".content").innerText(),/Inicia sesión como preparador/);
 assert.doesNotMatch(await panel.locator(".content").innerText(),/error privado de consulta tardía/);
 assert.match(await panel.locator(".hint").innerText(),/Sesión cerrada/);
});


test("errores tardíos de suscripción Realtime no pisan el estado tras logout",async t=>{
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(fixture)}
  if(req.url==="/central-player-panel.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(panelScript)}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve))});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.evaluate(()=>{
  window.rejectSubscription=null;
  window.subscriptionError=null;
  window.alegaCentralBridge.escuchar=(onChange,onError)=>{
   window.subscriptionError=onError;
   return new Promise((resolve,reject)=>{window.rejectSubscription=reject});
  };
 });
 const panel=page.locator("#alega-player-monitor");
 await panel.locator("button.launcher").click();
 await page.waitForFunction(()=>typeof window.rejectSubscription==="function");
 await page.evaluate(()=>{
  window.alegaSync=null;
  window.alegaCentralBridge=null;
  window.dispatchEvent(new Event("alega:central-logout"));
  window.rejectSubscription(new Error("fallo tardío de suscripción"));
  window.subscriptionError(new Error("fallo tardío del canal"));
 });
 await page.waitForTimeout(100);
 assert.match(await panel.locator(".hint").innerText(),/Sesión cerrada/);
 assert.doesNotMatch(await panel.locator(".hint").innerText(),/fallo tardío/);
 assert.match(await panel.locator(".content").innerText(),/Inicia sesión como preparador/);
});
