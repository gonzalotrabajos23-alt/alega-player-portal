"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const hook = fs.readFileSync(path.join(root, "integracion/central-assignment-hook.js"));
const fixture = `<!doctype html><html><head></head><body>
<div id="who">
  <input type="checkbox" value="jugador-1" checked>
  <input type="checkbox" value="jugador-2" checked>
</div>
<button id="assign">Asignar</button>
<script>
window.savedSheets=[];
window.sentTasks=[];
window.originalCalls=0;
window.alegaSync={
 async obtenerPlantillas(){
  return window.savedSheets.map(x=>({id:x.id,data:x.data}));
 }
};
window.alegaCentralBridge={
 async enviarHoja(args){window.sentTasks.push(args);return {confirmada:true};}
};
document.getElementById("assign").onclick=function(){
 window.originalCalls++;
 setTimeout(()=>window.savedSheets.push(
  {id:"hoja-uno",data:{pid:"jugador-1",f:"2026-12-29",name:"Fuerza A",rows:[{e:"Sentadilla"}]}}
 ),20);
 setTimeout(()=>window.savedSheets.push(
  {id:"hoja-ajena",data:{pid:"jugador-no-seleccionado",f:"2026-12-29",name:"Otra sesión",rows:[{e:"Press"}]}}
 ),120);
 setTimeout(()=>window.savedSheets.push(
  {id:"hoja-dos",data:{pid:"jugador-2",f:"2026-12-29",name:"Fuerza A",rows:[{e:"Sentadilla"}]}}
 ),900);
};
</script>
<script src="/central-assignment-hook.js"></script>
</body></html>`;

test("el botón Asignar envía solo las hojas nuevas, una por jugador", async t => {
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){res.writeHead(200,{"content-type":"text/html"});return res.end(fixture);}
  if(req.url==="/central-assignment-hook.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(hook);}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage();
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.locator("#assign").evaluate(button=>{button.click();button.click();});
 await page.waitForFunction(()=>document.querySelector("#alega-player-sync-status")?.textContent.includes("2/2 jugadores seleccionados"));
 const result=await page.evaluate(()=>({
  sent:window.sentTasks,
  originalCalls:window.originalCalls,
  status:document.querySelector("#alega-player-sync-status").textContent
 }));
 assert.equal(result.originalCalls,1);
 assert.equal(result.sent.length,2);
 assert.deepEqual(result.sent.map(x=>x.jugadores[0]),["jugador-1","jugador-2"]);
 assert.deepEqual(result.sent.map(x=>x.fecha),["2026-12-29","2026-12-29"]);
 assert.match(result.status,/2\/2 jugadores seleccionados/);
 assert.deepEqual(errors,[]);
});

test("captura la hoja en el momento de la escritura confirmada", async t => {
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){
   res.writeHead(200,{"content-type":"text/html"});
   return res.end(`<!doctype html><html><body>
   <div id="who"><input type="checkbox" value="jugador-1" checked></div>
   <button id="assign">Asignar</button>
   <script>
   window.sentTasks=[];
   window.alegaSync={async obtenerPlantillas(){return [];}};
   window.alegaCentralBridge={async enviarHoja(args){window.sentTasks.push(args);return {confirmada:true};}};
   document.getElementById("assign").onclick=async function(){
    await new Promise(resolve=>setTimeout(resolve,10));
    window.dispatchEvent(new CustomEvent("alega:document-written",{detail:{
     coleccion:"hojas",id:"hoja-evento",
     data:{pid:"jugador-1",f:"2026-12-29",name:"Fuerza",rows:[{e:"Sentadilla"}]}
    }}));
   };
   </script>
   <script src="/central-assignment-hook.js"></script>
   </body></html>`);
  }
  if(req.url==="/central-assignment-hook.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(hook);}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage();
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.locator("#assign").click();
 await page.waitForFunction(()=>document.querySelector("#alega-player-sync-status")?.textContent.includes("1/1 jugadores seleccionados"));
 const result=await page.evaluate(()=>({
  sent:window.sentTasks,
  status:document.querySelector("#alega-player-sync-status").textContent
 }));
 assert.equal(result.sent.length,1);
 assert.equal(result.sent[0].hoja.id,"hoja-evento");
 assert.match(result.status,/1\/1 jugadores seleccionados/);
 assert.deepEqual(errors,[]);
});


test("bloquea hojas duplicadas de un jugador y espera a los demás seleccionados", async t => {
 const server=http.createServer((req,res)=>{
  if(req.url==="/fixture.html"){
   res.writeHead(200,{"content-type":"text/html; charset=utf-8"});
   return res.end(`<!doctype html><html><body>
   <div id="who">
    <input type="checkbox" value="jugador-1" checked>
    <input type="checkbox" value="jugador-2" checked>
   </div>
   <button id="assign">Asignar</button>
   <script>
   window.sentTasks=[];
   window.alegaSync={async obtenerPlantillas(){return [];}};
   window.alegaCentralBridge={async enviarHoja(args){window.sentTasks.push(args);return {confirmada:true};}};
   document.getElementById("assign").onclick=async function(){
    for(const id of ["hoja-uno","hoja-dos"]){
     window.dispatchEvent(new CustomEvent("alega:document-written",{detail:{
      coleccion:"hojas",id,data:{pid:"jugador-1",f:"2026-12-29",name:"Fuerza",rows:[{e:"Sentadilla"}]}
     }}));
    }
    await new Promise(resolve=>setTimeout(resolve,100));
    window.dispatchEvent(new CustomEvent("alega:document-written",{detail:{
     coleccion:"hojas",id:"hoja-tres",
     data:{pid:"jugador-2",f:"2026-12-29",name:"Fuerza B",rows:[{e:"Press"}]}
    }}));
   };
   </script>
   <script src="/central-assignment-hook.js"></script>
   </body></html>`);
  }
  if(req.url==="/central-assignment-hook.js"){res.writeHead(200,{"content-type":"application/javascript"});return res.end(hook);}
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage();
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture.html");
 await page.locator("#assign").click();
 await page.waitForFunction(()=>document.querySelector("#alega-player-sync-status")?.textContent.includes("no se enviaron para evitar duplicados"));
 const result=await page.evaluate(()=>({
  sent:window.sentTasks,
  status:document.querySelector("#alega-player-sync-status").textContent
 }));
 assert.equal(result.sent.length,1);
 assert.equal(result.sent[0].jugadores[0],"jugador-2");
 assert.match(result.status,/1\/2 jugadores seleccionados/);
 assert.match(result.status,/jugador-1/);
 assert.deepEqual(errors,[]);
});
