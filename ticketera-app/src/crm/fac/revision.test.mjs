import assert from "node:assert/strict";
import { eventosFiscales, parecido } from "./eventosFiscal.js";
import { revisar, duplicados } from "./revision.js";
let n = 0; const ok = (name, f) => { f(); n++; console.log("✓", name); };
const ev = { id: "e1", name: "Fiesta", fecha: "2027-02-10", puntos: [{ id: "p1", name: "Barra 1" }, { id: "p2", name: "Taquilla" }] };
const base = { eventos: [ev], ventas: [{ evento_id: "e1", punto_id: "p1", total: "1100.00" }, { evento_id: "e1", punto_id: "p2", total: 121 }],
  ingresos: [{ eventoId: "e1", categoria: "Patrocinio", importe: 242, estado: "cobrado" }, { eventoId: "e1", categoria: "Patrocinio", importe: 999, estado: "pendiente" }],
  gastos: [{ id: "g1", eventoId: "e1", categoria: "Artistas", real: 121, previsto: 500, iva: 21, factura: true, concepto: "DJ" }, { id: "g2", eventoId: "e1", categoria: "Artistas", real: null, previsto: 300, factura: true }, { id: "g3", eventoId: "e1", categoria: "Otros", real: 50, factura: false }] };
ok("evento: ventas cobradas por tipo de IVA y solo gastos reales con factura", () => {
  const [v] = eventosFiscales(base);
  assert.deepEqual(v.grupos.map(g => [g.k, g.base, g.iva]), [["barra", 1000, 100], ["entradas", 100, 21], ["patrocinio", 200, 42]]);
  assert.deepEqual(v.gastosTodos.map(g => [g.id, g.base, g.iva]), [["g1", 100, 21]]);
  assert.equal(v.estado, "revisar"); assert.deepEqual([v.ventas, v.gastos], [[], []]); assert.equal(v.tri, 1);
});
ok("evento revisado: solo suma lo elegido, y vuelve a revisar si aparece algo nuevo", () => {
  const d = { grupos: { barra: true, entradas: false, patrocinio: false }, fuera: [], vistos: ["g1"] };
  const [v] = eventosFiscales({ ...base, decisiones: { e1: d } });
  assert.equal(v.estado, "listo"); assert.deepEqual(v.ventas.map(g => g.k), ["barra"]); assert.equal(v.gastos.length, 1);
  assert.equal(eventosFiscales({ ...base, decisiones: { e1: { ...d, vistos: [] } } })[0].estado, "revisar");
  assert.equal(eventosFiscales({ ...base, decisiones: { e1: { ...d, fuera: ["g1"] } } })[0].gastos.length, 0);
});
const g = (x) => ({ id: "x", tipo: "recibida", fecha: "2027-02-01", documento: "factura", regimen: "nacional", num_proveedor: "A-1", archivo_path: "p", contacto: { nombre: "Prov", nif: "B12345674" }, base: 100, cuota_iva: 21, ...x });
ok("un gasto correcto no da avisos", () => { assert.deepEqual(revisar({ facturas: [g({})], anio: 2027, tri: 1 }), []); });
ok("avisa de lo que falta y de duplicados", () => {
  const r = revisar({ facturas: [g({ archivo_path: null, num_proveedor: "", contacto: { nombre: "P" } })], anio: 2027, tri: 1 }); assert.equal(r.length, 3);
  assert.equal(duplicados(g({ id: "y", num_proveedor: "a 1" }), [g({})]).length, 1); assert.equal(duplicados(g({}), [g({})]).length, 0);
  assert.equal(duplicados(g({ id: "y", num_proveedor: "Z", archivo_huella: "h" }), [g({ archivo_huella: "h" })]).length, 1);
  assert.equal(revisar({ facturas: [g({ documento: "ticket", num_proveedor: "", contacto: { nombre: "P" } })], anio: 2027, tri: 1 }).length, 0);
});
ok("salto de numeración", () => { const f = (k) => ({ id: k, tipo: "emitida", estado: "emitida", serie: "F", numero: k, codigo: `F${k}`, fecha: "2027-01-01", archivo_path: "p", contacto: { nif: "B12345674" }, desglose: [{ tipo: 21 }] }); assert.match(revisar({ facturas: [f(1), f(3)], anio: 2027, tri: 1 })[0].texto, /número 2/); });
ok("gasto de evento que parece estar en Facturación", () => { const gg = { total: 121, fecha: "2027-02-10" }; assert.ok(parecido(gg, [g({})])); assert.equal(parecido(gg, [g({ fecha: "2027-06-01" })]), null); });
console.log(`\n${n} pruebas de revisión correctas`);
