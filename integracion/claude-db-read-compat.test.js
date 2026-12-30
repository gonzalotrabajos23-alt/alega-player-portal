const test = require("node:test");
const assert = require("node:assert/strict");

global.window = {};
require("./claude-db-read-compat.js");

function fakeSupabase(seed = [], queryError = null) {
  const calls = [];
  let handler = null;
  let removed = false;

  const sb = {
    from(table) {
      const state = { table, filters: [], max: null };
      const q = {
        select(columns) { state.columns = columns; return q; },
        eq(key, value) { state.filters.push([key, value]); return q; },
        order(key) { state.order = key; return q; },
        limit(n) { state.max = n; return q; },
        range(from, to) { state.range = [from, to]; return q; },
        then(resolve) {
          calls.push(state);
          if (queryError) return resolve({ data: null, error: queryError });
          let rows = seed.filter(row => state.filters.every(([k, v]) => row[k] === v));
          if (state.max !== null) rows = rows.slice(0, state.max);
          else if (state.range) rows = rows.slice(state.range[0], state.range[1] + 1);
          resolve({ data: rows, error: null });
        }
      };
      return q;
    },
    channel(name) {
      const channel = {
        name,
        on(type, filter, cb) {
          assert.equal(type, "postgres_changes");
          handler = cb;
          channel.filter = filter;
          return channel;
        },
        subscribe(cb) {
          queueMicrotask(() => cb("SUBSCRIBED"));
          return channel;
        }
      };
      return channel;
    },
    async removeChannel() { removed = true; },
    _emit() { if (handler) handler({ eventType: "UPDATE" }); },
    _calls: calls,
    _removed: () => removed
  };
  return sb;
}

test("lee una colección y devuelve documentos estilo Firestore", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Jugador 1" } },
    { id: "p2", coleccion: "jugadores", data: { nom: "Jugador 2" } },
    { id: "e1", coleccion: "ejercicios", data: { nom: "Sentadilla" } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const snap = await db.collection("jugadores").get();

  assert.equal(snap.size, 2);
  assert.equal(snap.empty, false);
  assert.equal(snap.metadata.fromCache, false);
  assert.deepEqual(snap.docs.map(d => d.id), ["p1", "p2"]);
  assert.equal(snap.docs[0].data().nom, "Jugador 1");
  assert.equal(snap.docs[0].exists, true);
  assert.equal(typeof snap.forEach, "function");
});

test("data() entrega copias y no permite alterar los datos originales", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Original", meta: { dorsal: 4 } } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const primera = await db.collection("jugadores").get();
  const copia = primera.docs[0].data();
  copia.nom = "Modificado";
  copia.meta.dorsal = 99;

  const segunda = await db.collection("jugadores").get();
  assert.equal(segunda.docs[0].data().nom, "Original");
  assert.equal(segunda.docs[0].data().meta.dorsal, 4);
});

test("aplica limit(n) a la consulta", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: {} },
    { id: "p2", coleccion: "jugadores", data: {} }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const snap = await db.collection("jugadores").limit(1).get();

  assert.equal(snap.size, 1);
  assert.equal(sb._calls[0].max, 1);
});

test("rechaza colecciones no incluidas en la lista permitida", () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase());
  assert.throws(() => db.collection("perfiles"), /no habilitada/);
});

test("rechaza límites inválidos", () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase());
  assert.throws(() => db.collection("jugadores").limit(-1), /entero no negativo/);
  assert.throws(() => db.collection("jugadores").limit(1.5), /entero no negativo/);
});

test("propaga errores de lectura", async () => {
  const db = window.AlegaDbCompat.crear(fakeSupabase([], { message: "permiso denegado" }));
  await assert.rejects(db.collection("jugadores").get(), /permiso denegado/);
});

test("onSnapshot emite lectura inicial y recargas por cambios; permite cancelar", async () => {
  const sb = fakeSupabase([
    { id: "p1", coleccion: "jugadores", data: { nom: "Jugador 1" } }
  ]);
  const db = window.AlegaDbCompat.crear(sb);
  const sizes = [];
  const stop = db.collection("jugadores").onSnapshot(s => sizes.push(s.size));

  await new Promise(resolve => setTimeout(resolve, 10));
  sb._emit();
  await new Promise(resolve => setTimeout(resolve, 10));
  stop();
  sb._emit();
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.deepEqual(sizes, [1, 1]);
  assert.equal(sb._removed(), true);
});

test("onSnapshot entrega los errores al callback de fallo", async () => {
  const sb = fakeSupabase([], { message: "lectura fallida" });
  const db = window.AlegaDbCompat.crear(sb);
  const errores = [];
  const stop = db.collection("jugadores").onSnapshot(() => {}, e => errores.push(e.message));

  await new Promise(resolve => setTimeout(resolve, 10));
  stop();
  assert.deepEqual(errores, ["Error leyendo jugadores: lectura fallida"]);
});


function fakeWriteSupabase(profile = {
  rol: "preparador",
  activo: true,
  debe_cambiar_password: false,
  recovery_required: false,
  op_id: null
}) {
  const writes = [];
  const docs = new Map();
  const rpc = async (name, args) => {
    const key = args.p_coleccion + "/" + args.p_id;
    const existing = docs.get(key);
    if (name === "alega_docs_set_merge") {
      const merge = (oldValue, patch) => {
        const out = { ...(oldValue && typeof oldValue === "object" && !Array.isArray(oldValue) ? oldValue : {}) };
        for (const [k,v] of Object.entries(patch)) {
          out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k]) ? merge(out[k],v) : JSON.parse(JSON.stringify(v));
        }
        return out;
      };
      const row = { coleccion:args.p_coleccion,id:args.p_id,data:merge(existing?.data||{},args.p_patch),updated_at:new Date().toISOString() };
      docs.set(key,row); return {data:row,error:null};
    }
    if (name === "alega_docs_update") {
      if (!existing) return {data:null,error:{message:"not found"}};
      const row = {...existing,data:{...existing.data,...args.p_patch},updated_at:new Date().toISOString()};
      docs.set(key,row); return {data:row,error:null};
    }
    return {data:null,error:{message:"RPC inesperada: "+name}};
  };
  return {
    rpc,
    auth: {
      async getUser() {
        return { data: { user: { id: "staff-1" } }, error: null };
      }
    },
    channel() {
      const ch = { on() { return ch; }, subscribe() { return ch; } };
      return ch;
    },
    async removeChannel() {},
    from(table) {
      if (table === "perfiles") {
        const q = {
          select() { return q; },
          eq() { return q; },
          async maybeSingle() { return { data: profile, error: null }; }
        };
        return q;
      }
      if (table === "docs") {
        const filters = {};
        const q = {
          upsert(row, options) {
            writes.push({ row, options });
            q.row = row;
            docs.set(row.coleccion + "/" + row.id, row);
            return q;
          },
          delete() { q.deleting = true; return q; },
          select() { return q; },
          eq(key, value) { filters[key] = value; return q; },
          async maybeSingle() {
            if (q.row) return { data: { coleccion: q.row.coleccion, id: q.row.id, updated_at: q.row.updated_at }, error: null };
            return { data: docs.get(filters.coleccion + "/" + filters.id) || null, error: null };
          },
          then(resolve) {
            if (q.deleting) docs.delete(filters.coleccion + "/" + filters.id);
            resolve({ data: null, error: null });
          }
        };
        return q;
      }
      throw new Error("Tabla inesperada: " + table);
    },
    writes
  };
}

test("put guarda una plantilla en docs con clave compuesta y confirma el resultado", async () => {
  const sb = fakeWriteSupabase();
  const mensajes = [];
  const db = window.AlegaDbCompat.crear(sb, { onMessage: m => mensajes.push(m) });
  const result = await db.put("hojas/plantilla-1", { name: "Fuerza", rows: [] }, "Guardado.");

  assert.equal(result.coleccion, "hojas");
  assert.equal(result.id, "plantilla-1");
  assert.equal(sb.writes.length, 1);
  assert.equal(sb.writes[0].row.data.name, "Fuerza");
  assert.equal(sb.writes[0].options.onConflict, "coleccion,id");
  assert.deepEqual(mensajes, ["Guardado."]);
});

test("write actualiza el documento de la ficha del jugador", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  await db.write("jugador-7", { nom: "Jugador", ses: [] });

  assert.equal(sb.writes[0].row.coleccion, "jugadores");
  assert.equal(sb.writes[0].row.id, "jugador-7");
});

test("bloquea escritura si la cuenta no es preparador activo", async () => {
  const sb = fakeWriteSupabase({ rol: "jugador", activo: true });
  const db = window.AlegaDbCompat.crear(sb);
  await assert.rejects(db.put("hojas/h1", { rows: [] }), /no tiene permisos/);
  assert.equal(sb.writes.length, 0);
});

test("valida rutas y colecciones antes de escribir", async () => {
  const db = window.AlegaDbCompat.crear(fakeWriteSupabase());
  await assert.rejects(db.put("hojas", { rows: [] }), /formato coleccion\/id/);
  await assert.rejects(db.put("perfiles/u1", { rol: "preparador" }), /no habilitada/);
});


test("doc(id).set, get y update conservan el estilo de referencias Firestore", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("jugadores").doc("j-9");

  const antes = await ref.get();
  assert.equal(antes.exists, false);

  await ref.set({ nom: "Jugador", dor: 9 });
  const despues = await ref.get();
  assert.equal(despues.exists, true);
  assert.equal(despues.data().nom, "Jugador");

  await ref.update({ dor: 10 });
  const actualizado = await ref.get();
  assert.equal(actualizado.data().nom, "Jugador");
  assert.equal(actualizado.data().dor, 10);
  assert.equal(sb.writes.length, 1);
});

test("doc(id).set sustituye el documento completo si no se solicita merge", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("jugadores").doc("j-replace");

  await ref.set({ nom: "Jugador", foto: "data:image/png;base64,abc", dor: 8 });
  await ref.set({ nom: "Jugador actualizado", dor: 8 });

  const doc = await ref.get();
  assert.equal(doc.data().nom, "Jugador actualizado");
  assert.equal(doc.data().foto, undefined);
});

test("doc(id).set con merge conserva los campos no enviados", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("hojas").doc("h-2");

  await ref.set({ name: "Fuerza", rows: [1] });
  await ref.set({ rows: [2] }, { merge: true });

  const doc = await ref.get();
  assert.equal(doc.data().name, "Fuerza");
  assert.deepEqual(doc.data().rows, [2]);
});


test("put(path, null) elimina el documento como en el Artifact original", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  await db.put("jugadores/j-10", { nom: "Temporal" });
  const result = await db.put("jugadores/j-10", null, "Eliminado.");

  assert.equal(result.deleted, true);
  assert.equal(result.coleccion, "jugadores");
  assert.equal(sb.writes.length, 1);
  const doc = await db.collection("jugadores").doc("j-10").get();
  assert.equal(doc.exists, false);
});

test("doc(id).delete elimina un documento", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("hojas").doc("h-delete");
  await ref.set({ name: "Temporal" });
  const result = await ref.delete();

  assert.equal(result.deleted, true);
  assert.equal((await ref.get()).exists, false);
});


test("db.doc(path) reproduce el acceso a documentos del Artifact", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.doc("jugadores/j-11");

  await ref.set({ nom: "Jugador 11", ses: [] });
  assert.equal((await ref.get()).data().nom, "Jugador 11");

  await ref.delete();
  assert.equal((await ref.get()).exists, false);
});


test("get() recupera colecciones completas aunque superen el límite REST de 1.000 filas", async () => {
  const seed = Array.from({ length: 1205 }, (_, i) => ({
    id: "p" + String(i).padStart(4, "0"),
    coleccion: "jugadores",
    data: { nom: "Jugador " + i }
  }));
  const sb = fakeSupabase(seed);
  const db = window.AlegaDbCompat.crear(sb);
  const snap = await db.collection("jugadores").get();

  assert.equal(snap.size, 1205);
  assert.equal(snap.docs[0].id, "p0000");
  assert.equal(snap.docs.at(-1).id, "p1204");
  assert.deepEqual(sb._calls.map(call => call.range), [[0, 999], [1000, 1999]]);
});


test("doc(id).set con merge usa RPC atómica y conserva cambios concurrentes", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("jugadores").doc("j-atomic-merge");
  await ref.set({ seguimiento: { fuerza: { sentadilla: 100, banca: 70 }, salto: 45 }, etiquetas: ["A"] });
  await Promise.all([
    ref.set({ seguimiento: { fuerza: { sentadilla: 105 } } }, { merge: true }),
    ref.set({ seguimiento: { fuerza: { banca: 75 } } }, { merge: true })
  ]);
  const data = (await ref.get()).data();
  assert.deepEqual(data.seguimiento, { fuerza: { sentadilla: 105, banca: 75 }, salto: 45 });
  assert.equal(sb.writes.length, 1);
});

test("doc(id).update usa RPC atómica y no hace lectura previa", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("jugadores").doc("j-atomic-update");
  await ref.set({ nom: "Jugador", dorsal: 4 });
  await ref.update({ dorsal: 9 });
  assert.deepEqual((await ref.get()).data(), { nom: "Jugador", dorsal: 9 });
  assert.equal(sb.writes.length, 1);
});

test("doc(id).set con merge conserva campos anidados y sustituye arrays", async () => {
  const sb = fakeWriteSupabase();
  const db = window.AlegaDbCompat.crear(sb);
  const ref = db.collection("jugadores").doc("j-nested-merge");

  await ref.set({
    nom: "Jugador",
    seguimiento: { fuerza: { sentadilla: 100, banca: 70 }, salto: 45 },
    etiquetas: ["A", "B"]
  });
  await ref.set({
    seguimiento: { fuerza: { sentadilla: 105 } },
    etiquetas: ["C"]
  }, { merge: true });

  const data = (await ref.get()).data();
  assert.equal(data.nom, "Jugador");
  assert.deepEqual(data.seguimiento, {
    fuerza: { sentadilla: 105, banca: 70 },
    salto: 45
  });
  assert.deepEqual(data.etiquetas, ["C"]);
});
