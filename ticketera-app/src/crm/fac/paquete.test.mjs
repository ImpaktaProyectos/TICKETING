import assert from "node:assert/strict";
import { crearPaquete, csv } from "./paquete.js";
const f = (x) => ({ tipo: "recibida", estado: "pendiente", fecha: "2027-02-01", contacto: { nombre: "Prov", nif: "B1" }, base: 100, cuota_iva: 21, cuota_irpf: 0, total: 121, desglose: [{ tipo: 21, base: 100, cuota: 21 }], ...x });
const facturas = [f({ id: "1", archivo_path: "u/a.pdf", num_proveedor: "1" }), f({ id: "2", archivo_path: "u/roto.jpg", num_proveedor: "2" }), f({ id: "3" }), f({ id: "4", archivo_path: "u/b.pdf", num_proveedor: "1" }),
  f({ id: "5", tipo: "emitida", estado: "emitida", codigo: "F2027-0001", contacto: { nombre: "=1+1" } }), f({ id: "6", tipo: "emitida", estado: "borrador" })];
let av; const p = await crearPaquete({ facturas, anio: 2027, tri: 1, bajar: async (x) => { if (/roto/.test(x)) throw new Error(); return new Blob(["x"]); }, generar: async () => new Blob(["pdf"]), pdfResumen: async (x) => { av = x; return new Blob(["r"]); } });
const t = await p.zip.text();
assert.equal(p.ingresos, 1); assert.equal(p.gastos, 4); assert.equal(p.faltan.length, 2);
assert.match(p.faltan.join(), /sin archivo adjunto/); assert.match(p.faltan.join(), /no se ha podido descargar/); assert.equal(av.avisos.length, 2);
["Ingresos/F2027-0001_", "Gastos/2027-02-01_Prov_1.pdf", "Gastos/2027-02-01_Prov_1_2.pdf", "Libro_de_gastos.csv", "Resumen.pdf"].forEach(x => assert.ok(t.includes(x), x));
assert.ok(t.includes("'=1+1")); assert.equal(csv([["-5,00", "-cmd", 'a"b;c']]).slice(1), `-5,00;'-cmd;"a""b;c"`);
assert.equal(Object.fromEntries(av.resumen)["Gastos · base"], 400);
console.log("✓ paquete para la gestoría: completo y avisa de lo que falta");
