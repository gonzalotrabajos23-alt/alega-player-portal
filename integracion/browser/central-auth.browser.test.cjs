"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const files = {
  "/integracion/cargar-ordenador-central.html": "cargar-ordenador-central.html",
  "/integracion/claude-db-read-compat.js": "claude-db-read-compat.js",
  "/integracion/alega-sync.js": "alega-sync.js",
  "/integracion/central-player-bridge.js": "central-player-bridge.js",
  "/integracion/central-auth.js": "central-auth.js",
  "/integracion/central-session-guard.js": "central-session-guard.js",
  "/integracion/central-assignment-hook.js": "central-assignment-hook.js",
  "/integracion/central-player-panel.js": "central-player-panel.js"
};
const fixture = '<!doctype html><html><head><title>Auth fixture</title></head><body><main>Prueba de autenticación</main><script>(async()=>{try{const db=await window.claude.use("db");await db.doc("hojas/browser-auth-test").set({name:"Guardado de prueba",rows:[]});window.fixtureWriteDone=true;}catch(e){window.fixtureWriteError=e.message;}})();</script></body></html>';

const mockSupabase = `
window.__writes=[];
window.__taskRows=[];
window.supabase={createClient:function(){
 const user={id:"staff-browser-test"};
 const profile={rol:"preparador",activo:true,debe_cambiar_password:false,recovery_required:false,op_id:null};
 const client={
  auth:{
   async getSession(){return {data:{session:null},error:null};},
   async getUser(){return {data:{user},error:null};},
   async signInWithPassword(){return {data:{user,session:{access_token:"test-token"}},error:null};},
   async signOut(){return window.__signOutError?{error:{message:"fallo simulado"}}:{error:null};},
   onAuthStateChange(callback){window.__authStateCallback=callback;return {data:{subscription:{unsubscribe(){}}}};}
  },
  from:function(table){
   let row=null,filters={},mode="read";
   const q={
    select(){return q;},
    eq(k,v){filters[k]=v;return q;},
    order(){return q;},
    upsert(value){row=value;mode="write";if(table==="docs")window.__writes.push(value);if(table==="tareas")window.__taskRows.push(...(Array.isArray(value)?value:[value]));return q;},
    async maybeSingle(){
     if(table==="perfiles"){if(window.__deferProfile)return new Promise(resolve=>{window.__resolveProfile=()=>resolve({data:profile,error:null});});return {data:profile,error:null};}
     if(table==="docs"&&mode==="write")return {data:{coleccion:row.coleccion,id:row.id,updated_at:row.updated_at},error:null};
     return {data:null,error:null};
    },
    then(resolve,reject){const data=table==="tareas"?window.__taskRows.filter(x=>!filters.solicitud_id||x.solicitud_id===filters.solicitud_id):[];return Promise.resolve({data,error:null}).then(resolve,reject);},
    delete(){mode="delete";return q;}
   };
   return q;
  },
  channel:function(){const ch={on(){return ch;},subscribe(cb){queueMicrotask(()=>cb("SUBSCRIBED"));return ch;}};return ch;},
  async removeChannel(){return "ok";}
 };
 return client;
}};
`;

async function frameAuthLoginAgain(page){
 const frame=page.frameLocator("#app");
 await frame.locator('input[name="usuario"]').fill("preparador");
 await frame.locator('input[name="password"]').fill("password-de-prueba");
 await frame.locator("#alega-central-auth form").evaluate(form=>form.requestSubmit());
 await page.waitForFunction(()=>document.querySelector("#app")?.contentDocument?.querySelector("#alega-central-auth")?.hidden===true);
}

test("autentica un preparador y ejecuta una escritura mediante el shim original", async t => {
 const server=http.createServer((req,res)=>{
  if(req.url==="/index.html"){
   res.writeHead(200,{"content-type":"text/html; charset=utf-8"});
   return res.end(fs.readFileSync(path.join(root,"index.html")));
  }
  const rel=files[req.url];
  if(rel){
   res.writeHead(200,{"content-type":rel.endsWith(".html")?"text/html; charset=utf-8":"application/javascript; charset=utf-8"});
   return res.end(fs.readFileSync(path.join(root,"integracion",rel)));
  }
  res.writeHead(404);res.end("not found");
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage();
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://cdn.jsdelivr.net/**",route=>route.fulfill({status:200,contentType:"application/javascript",body:mockSupabase}));
 await page.goto("http://127.0.0.1:"+server.address().port+"/integracion/cargar-ordenador-central.html");
 await page.locator("#htmlFile").setInputFiles({name:"central-auth-fixture.html",mimeType:"text/html",buffer:Buffer.from(fixture)});
 await page.getByRole("button",{name:"Cargar ordenador central"}).click();
 const frame=page.frameLocator("#app");
 await frame.locator("#alega-central-auth").waitFor();
 await frame.locator('input[name="usuario"]').fill("preparador");
 await frame.locator('input[name="password"]').fill("password-de-prueba");
 await frame.locator("#alega-central-auth form").evaluate(form=>form.requestSubmit());
 await page.waitForFunction(()=>document.querySelector("#app")?.contentWindow?.fixtureWriteDone===true);
 const result=await page.locator("#app").evaluate(f=>({
  authenticated:f.contentWindow.AlegaCentralAuthInstance.autenticado,
  writes:f.contentWindow.__writes,
  error:f.contentWindow.fixtureWriteError
 }));
 assert.equal(result.authenticated,true);
 assert.equal(result.error,undefined);
 assert.equal(result.writes.length,1);
 assert.equal(result.writes[0].coleccion,"hojas");
 assert.equal(result.writes[0].id,"browser-auth-test");
 const jsonDownloadPromise=page.waitForEvent("download");
 await page.locator("#app").evaluate(async f=>{
  const downloads=await f.contentWindow.claude.use("downloads");
  downloads.save({filename:"copia-central-test.json",data:'{"ok":true}'});
 });
 const jsonDownload=await jsonDownloadPromise;
 assert.equal(jsonDownload.suggestedFilename(),"copia-central-test.json");
 const jsonStream=await jsonDownload.createReadStream();
 let jsonContent="";
 for await (const chunk of jsonStream) jsonContent+=chunk.toString("utf8");
 assert.equal(jsonContent,'{"ok":true}');
 const pdfDownloadPromise=page.waitForEvent("download");
 await page.locator("#app").evaluate(async f=>{
  const downloads=await f.contentWindow.claude.use("downloads");
  downloads.save({filename:"plan-central-test.pdf",data:new f.contentWindow.Blob(["%PDF-test"],{type:"application/pdf"})});
 });
 const pdfDownload=await pdfDownloadPromise;
 assert.equal(pdfDownload.suggestedFilename(),"plan-central-test.pdf");
 const pdfStream=await pdfDownload.createReadStream();
 let pdfContent="";
 for await (const chunk of pdfStream) pdfContent+=chunk.toString("utf8");
 assert.equal(pdfContent,"%PDF-test");
 await page.locator("#app").evaluate(f=>{
  f.contentWindow.__mcpPromise=f.contentWindow.claude.use("mcp").then(mcp=>
   mcp.callTool("Google Sheets","get_values",{
    spreadsheetId:"1qHNV9HE6L1FrA_ldLUjV8YILUJwjO9XHypCYtngj_BI",
    range:"'RPE Alega'!A:H"
   })
  );
 });
 const importDialog=page.frameLocator("#app").locator("#alega-sheets-import");
 await importDialog.getByRole("heading",{name:"Importar bienestar desde Google Sheets"}).waitFor();
 await importDialog.locator("textarea").fill("28/12/2026\tJugador Panel\t7\t6\t5\tSí\tPiernas\t35\n29/12/2026\tJugador Panel\t8\t7\t6\tNo\tGeneral\t40");
 await importDialog.getByRole("button",{name:"Importar datos"}).evaluate(button=>button.click());
 const mcpResult=await page.locator("#app").evaluate(async f=>await f.contentWindow.__mcpPromise);
 const imported=JSON.parse(mcpResult.payload);
 assert.equal(imported.values.length,2);
 assert.equal(imported.values[0][0],"28/12/2026");
 assert.equal(imported.values[0][5],"Sí");

 assert.equal(imported.values[1][7],"40");
 await page.locator("#app").evaluate(f=>{
  f.contentWindow.__mcpQuotedPromise=f.contentWindow.claude.use("mcp").then(mcp=>
   mcp.callTool("Google Sheets","get_values",{
    spreadsheetId:"1qHNV9HE6L1FrA_ldLUjV8YILUJwjO9XHypCYtngj_BI",
    range:"'RPE Alega'!A:H"
   })
  );
 });
 await importDialog.locator("textarea").fill('30/12/2026\t"Jugador ""Panel"""\t9\t4\t3\tSí\tTren inferior\t25\r\n');
 await importDialog.getByRole("button",{name:"Importar datos"}).evaluate(button=>button.click());
 const quoted=await page.locator("#app").evaluate(async f=>await f.contentWindow.__mcpQuotedPromise);
 const quotedValues=JSON.parse(quoted.payload).values;
 assert.equal(quotedValues.length,1);
 assert.equal(quotedValues[0][1],'Jugador "Panel"');
 assert.equal(quotedValues[0][7],"25");
 await page.locator("#app").evaluate(f=>{
  const sync=f.contentWindow.alegaSync;
  f.contentWindow.alegaSync={...sync,obtenerJugadores:async()=>[{id:"jugador-panel",nombre:"Jugador Panel",dorsal:9}]};
  const bridge=f.contentWindow.alegaCentralBridge;
  f.contentWindow.alegaCentralBridge={
   ...bridge,
   async consultar(){return [{id:"tarea-panel",fecha:"2026-12-29",nombre:"Fuerza panel",ejercicios:[{ejercicio:"Sentadilla"}],registro:{estado:"completada",series:[],comentario:"Integración visible"}}];},
   async escuchar(){return ()=>{};}
  };
 });
 const panel=page.frameLocator("#app").locator("#alega-player-monitor");
 await panel.locator("button.launcher").evaluate(button=>button.click());
 await panel.getByRole("combobox").selectOption("jugador-panel");
 await panel.getByText("Integración visible").waitFor();
 const sent=await page.locator("#app").evaluate(async f=>{
  return await f.contentWindow.alegaCentralBridge.enviarHoja({
   hoja:{id:"hoja-browser",name:"Fuerza test",rows:[
    {b:"Coadyuvante"},
    {e:"Sentadilla",o:"Control",s:[{v:["8","2","80","","","90",""]}]}
   ]},
   jugadores:["jugador-prueba"],
   fecha:"2026-12-29",
   tipo:"Fuerza"
  });
 });
 assert.equal(sent.confirmada,true);
 assert.deepEqual(sent.jugadores,["jugador-prueba"]);
 const tasks=await page.locator("#app").evaluate(f=>f.contentWindow.__taskRows);
 assert.equal(tasks.length,1);
 assert.equal(tasks[0].nombre,"Fuerza test");
 assert.equal(tasks[0].ejercicios[0].ejercicio,"Sentadilla");
 assert.equal(tasks[0].ejercicios[0].series[0].kg,"80");

 // Si Supabase rechaza signOut, se conserva la sesión y no se limpia el estado.
 await page.locator("#app").evaluate(async frame=>{
  frame.contentWindow.__signOutError=true;
  frame.contentWindow.__logoutRejected=false;
  try { await frame.contentWindow.AlegaCentralAuthInstance.salir(); }
  catch(e) { frame.contentWindow.__logoutRejected=/fallo simulado/.test(e.message); }
 });
 const rejected=await page.locator("#app").evaluate(frame=>({
  rejected:frame.contentWindow.__logoutRejected,
  authenticated:frame.contentWindow.AlegaCentralAuthInstance.autenticado,
  sync:!!frame.contentWindow.alegaSync,
  bridge:!!frame.contentWindow.alegaCentralBridge,
  supabase:!!frame.contentWindow.alegaSupabase,
  authHidden:frame.contentDocument.querySelector("#alega-central-auth").hidden
 }));
 assert.equal(rejected.rejected,true);
 assert.equal(rejected.authenticated,true);
 assert.equal(rejected.sync,true);
 assert.equal(rejected.bridge,true);
 assert.equal(rejected.supabase,true);
 assert.equal(rejected.authHidden,true);

 // Cerrar sesión correctamente reconstruye el iframe y destruye el estado
 // léxico, el DOM y los seis listeners Realtime del Artifact original.
 const logoutReload=page.locator("#app").evaluate(frame=>new Promise(resolve=>frame.addEventListener("load",resolve,{once:true})));
 await page.locator("#app").evaluate(async frame=>{
  frame.contentWindow.__signOutError=false;
  await frame.contentWindow.AlegaCentralAuthInstance.salir();
 });
 await logoutReload;
 const logout=await page.locator("#app").evaluate(frame=>({
  sync:(frame.contentWindow.alegaSync ?? null),
  bridge:(frame.contentWindow.alegaCentralBridge ?? null),
  supabase:(frame.contentWindow.alegaSupabase ?? null),
  authVisible:!frame.contentDocument.querySelector("#alega-central-auth").hidden,
  panelOpen:frame.contentDocument.querySelector("#alega-player-monitor").shadowRoot.querySelector(".panel").classList.contains("open"),
  panelText:frame.contentDocument.querySelector("#alega-player-monitor").shadowRoot.querySelector(".content").innerText,
  fixtureWriteDone:frame.contentWindow.fixtureWriteDone
 }));
 assert.equal(logout.sync,null);
 assert.equal(logout.bridge,null);
 assert.equal(logout.supabase,null);
 assert.equal(logout.authVisible,true);
 assert.equal(logout.panelOpen,false);
 assert.match(logout.panelText,/Inicia sesión como preparador/);
 assert.equal(logout.fixtureWriteDone,undefined);

 // Una revocación/expiración comunicada por Supabase también reconstruye
 // el documento y deja una pantalla limpia de inicio de sesión.
 await frameAuthLoginAgain(page);
 const externalReload=page.locator("#app").evaluate(frame=>new Promise(resolve=>frame.addEventListener("load",resolve,{once:true})));
 await page.locator("#app").evaluate(frame=>frame.contentWindow.__authStateCallback("SIGNED_OUT",null));
 await externalReload;
 const externalLogout=await page.locator("#app").evaluate(frame=>({
  authenticated:frame.contentWindow.AlegaCentralAuthInstance.autenticado,
  sync:(frame.contentWindow.alegaSync ?? null),
  bridge:(frame.contentWindow.alegaCentralBridge ?? null),
  supabase:(frame.contentWindow.alegaSupabase ?? null),
  authVisible:!frame.contentDocument.querySelector("#alega-central-auth").hidden,
  fixtureWriteDone:frame.contentWindow.fixtureWriteDone
 }));
 assert.equal(externalLogout.authenticated,false);
 assert.equal(externalLogout.sync,null);
 assert.equal(externalLogout.bridge,null);
 assert.equal(externalLogout.supabase,null);
 assert.equal(externalLogout.authVisible,true);
 assert.equal(externalLogout.fixtureWriteDone,undefined);

 // Si SIGNED_OUT llega mientras la consulta de perfil sigue pendiente, el
 // documento antiguo se destruye; su respuesta tardía no puede restaurar datos.
 await frameAuthLoginAgain(page);
 await page.locator("#app").evaluate(frame=>{
  frame.contentWindow.__deferProfile=true;
  const form=frame.contentDocument.querySelector("#alega-central-auth form");
  form.querySelector('input[name="usuario"]').value="preparador";
  form.querySelector('input[name="password"]').value="password-de-prueba";
  form.requestSubmit();
 });
 await page.waitForFunction(()=>typeof document.querySelector("#app")?.contentWindow?.__resolveProfile==="function");
 const staleReload=page.locator("#app").evaluate(frame=>new Promise(resolve=>frame.addEventListener("load",resolve,{once:true})));
 await page.locator("#app").evaluate(frame=>{
  frame.contentWindow.__authStateCallback("SIGNED_OUT",null);
  frame.contentWindow.__resolveProfile();
 });
 await staleReload;
 const staleAuth=await page.locator("#app").evaluate(frame=>({
  authenticated:frame.contentWindow.AlegaCentralAuthInstance.autenticado,
  sync:(frame.contentWindow.alegaSync ?? null),
  bridge:(frame.contentWindow.alegaCentralBridge ?? null),
  supabase:(frame.contentWindow.alegaSupabase ?? null),
  authVisible:!frame.contentDocument.querySelector("#alega-central-auth").hidden
 }));
 assert.equal(staleAuth.authenticated,false);
 assert.equal(staleAuth.sync,null);
 assert.equal(staleAuth.bridge,null);
 assert.equal(staleAuth.supabase,null);
 assert.equal(staleAuth.authVisible,true);

 assert.deepEqual(errors,[]);

 // Una cuenta autenticada que no sea preparador no debe acceder al ordenador central.
 const deniedPage=await browser.newPage();
 deniedPage.on("pageerror",e=>errors.push(e.message));
 await deniedPage.route("https://cdn.jsdelivr.net/**",route=>route.fulfill({
  status:200,contentType:"application/javascript",body:mockSupabase.replace('rol:"preparador"','rol:"jugador"')
 }));
 await deniedPage.goto("http://127.0.0.1:"+server.address().port+"/integracion/cargar-ordenador-central.html");
 await deniedPage.locator("#htmlFile").setInputFiles({name:"central-auth-denied.html",mimeType:"text/html",buffer:Buffer.from(fixture)});
 await deniedPage.getByRole("button",{name:"Cargar ordenador central"}).click();
 const deniedFrame=deniedPage.frameLocator("#app");
 await deniedFrame.locator("#alega-central-auth").waitFor();
 await deniedFrame.locator('input[name="usuario"]').fill("jugador");
 await deniedFrame.locator('input[name="password"]').fill("password-de-prueba");
 await deniedFrame.locator("#alega-central-auth form").evaluate(form=>form.requestSubmit());
 await deniedFrame.getByText("La cuenta no tiene permisos de preparador o requiere completar una operación.").waitFor();
 const denied=await deniedPage.locator("#app").evaluate(f=>({
  authenticated:f.contentWindow.AlegaCentralAuthInstance.autenticado,
  writes:f.contentWindow.__writes
 }));
 assert.equal(denied.authenticated,false);
 assert.equal(denied.writes.length,0);
 assert.deepEqual(errors,[]);
 await deniedPage.close();
});
