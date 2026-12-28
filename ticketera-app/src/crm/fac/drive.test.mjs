import assert from "node:assert/strict";
import { cifrar, descifrar, rutaDrive, esperaMin, copiarArchivo } from "../../../../supabase/functions/_shared/drive.js";
import { periodo } from "./impuestos.js";
const c = await cifrar("permiso-secreto", "clave", "cuenta1");
assert.ok(!c.includes("permiso")); assert.equal(await descifrar(c, "clave", "cuenta1"), "permiso-secreto");
await assert.rejects(descifrar(c, "clave", "cuenta2")); await assert.rejects(descifrar(c, "otra", "cuenta1"));
for (const f of [{ tipo: "emitida", fecha: "2027-01-02", fecha_operacion: "2026-12-30" }, { tipo: "recibida", fecha: "2027-03-31", fecha_declaracion: "2027-04-01" }, { tipo: "recibida", fecha: "2027-12-31" }]) { const p = periodo(f), r = rutaDrive(f); assert.deepEqual(r.slice(0, 2), [String(p.anio), `T${p.tri}`]); }
assert.equal([0, 1, 2, 3, 4, 5, 6].reduce((s, i) => s + esperaMin(i), 0), 1440); assert.equal(esperaMin(7), null);
// Google simulado
const g = new Map(); let n = 0; const llamadas = [];
const api = async (m, ruta, o = {}) => { llamadas.push(m); const id = ruta.split("/")[1];
  if (m === "GET" && id) { if (!g.has(id)) throw Object.assign(new Error(), { estado: 404 }); return g.get(id); }
  if (m === "GET") return { files: [...g.values()].filter(x => !x.trashed && o.params.q.includes(x.factura)) };
  if (m === "POST") { const meta = JSON.parse((await o.subida.cuerpo.text()).split("\r\n")[3]); const x = { id: `d${++n}`, parents: meta.parents, factura: meta.appProperties.tixfast_factura, trashed: false }; g.set(x.id, x); return x; }
  const x = g.get(id); if (o.json?.trashed) x.trashed = true; if (o.params?.addParents) x.parents = [o.params.addParents]; return x; };
const base = { api, carpeta: async (r) => r.join("/"), factura: { id: "f1", tipo: "recibida", fecha: "2027-02-01" }, nombre: "a.pdf", bytes: new Uint8Array([1]), tipo: "application/pdf" };
const id = await copiarArchivo(base); assert.deepEqual(g.get(id).parents, ["2027/T1/Gastos"]);
assert.equal(await copiarArchivo(base), id); assert.equal(g.size, 1);                                    // repetir no duplica, aunque se perdiera el identificador
await copiarArchivo({ ...base, driveId: id, factura: { ...base.factura, fecha_declaracion: "2027-04-01" } }); assert.deepEqual(g.get(id).parents, ["2027/T2/Gastos"]);
await copiarArchivo({ ...base, driveId: id, borrar: true }); assert.ok(g.get(id).trashed);
assert.notEqual(await copiarArchivo({ ...base, driveId: id }), id);                                      // si se borró en Drive, se vuelve a crear
console.log("✓ Google Drive: cifrado, carpetas y copia sin duplicados");
