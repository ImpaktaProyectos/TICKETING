import assert from "node:assert/strict";
import { asientos, informes, mayor, anioInicial, cuentaGasto, tablas } from "./contabilidad.js";
let i = 0; const f = (tipo, fecha, base, x = {}) => { const iva = x.iva ?? 21, q = Math.round(base * iva) / 100, r = Math.round(base * (x.irpf || 0)) / 100; return { id: `f${++i}`, tipo, estado: tipo === "emitida" ? "emitida" : "pendiente", fecha, base, cuota_iva: q, cuota_irpf: r, total: Math.round((base + q - r) * 100) / 100, codigo: `F${i}`, contacto: { nombre: "X" }, documento: "factura", regimen: "nacional", iva_deducible: 100, irpf_deducible: 100, ...x }; };
const S = (I, k) => I.saldos.find(s => s.cuenta === k)?.saldo || 0, SOC = { tipo: "sociedad" };
const cuadra = (x, a = 2026) => { asientos(x).forEach(q => assert.equal(q.lineas.reduce((t, l) => t + l.v, 0), 0, q.concepto)); const I = informes(x, a); assert.ok(I.balance.cuadra, "el balance cuadra"); return I; };
const ev = { id: "e", nombre: "Fiesta", fecha: "2026-02-10", anio: 2026, tri: 1, estado: "listo", ventas: [{ base: 1000, iva: 210 }], gastos: [{ id: "g", concepto: "DJ", categoria: "Artistas", fecha: "2026-02-10", base: 100, iva: 21 }] };
{ // Facturas, retenciones, gasto deducible en parte, compra a la UE y evento
  const x = { emisor: SOC, facturas: [f("emitida", "2026-01-10", 1000, { irpf: 15 }), f("recibida", "2026-01-12", 100, { iva_deducible: 50, categoria: "Transporte" }), f("recibida", "2026-01-13", 200, { iva: 0, regimen: "ue", categoria: "Publicidad y marketing" }), f("recibida", "2026-01-14", 500, { irpf: 19, categoria: "Alquiler" }), f("emitida", "2026-01-15", 9, { estado: "borrador" })], eventos: [ev, { ...ev, id: "z", estado: "revisar" }] };
  const I = cuadra(x); assert.equal(S(I, "430"), 106000); assert.equal(S(I, "473"), 15000); assert.equal(S(I, "624"), 11050); assert.equal(S(I, "477"), -(21000 + 4200 + 21000)); assert.equal(S(I, "4751"), -9500); assert.equal(S(I, "410"), -(12100 + 20000 + 51000)); assert.equal(S(I, "570"), 108900);
  assert.equal(I.pyg.resultado, 100000 + 100000 - 11050 - 20000 - 50000 - 10000); assert.ok(I.avisos.some(a => /eventos por revisar/.test(a)));
}
{ // Banco: un cobro emparejado no se cuenta dos veces; lo marcado a mano sin emparejar queda por aclarar
  const a = f("emitida", "2026-01-10", 1000, { estado: "pagada", pagada_en: "2026-02-01" }), b = f("emitida", "2026-01-11", 100, { estado: "pagada", pagada_en: "2026-02-03" }), g = f("recibida", "2026-01-20", 50, { estado: "pagada", pagada_en: "2025-12-31" }), ab = f("emitida", "2026-01-12", -10, { estado: "pagada" });
  const m = (id, fecha, importe, tipo = null) => ({ id, fecha, importe, tipo, concepto: id }), x = { emisor: SOC, facturas: [a, b, g, ab], movimientos: [m("1", "2026-02-01", 1197.9), m("2", "2026-02-03", 121), m("3", "2026-02-28", -5, "comision"), m("4", "2026-02-20", -300, "socios")], conciliaciones: [{ movimiento_id: "1", factura_id: a.id, importe: 1210 }, { movimiento_id: "1", factura_id: ab.id, importe: 12.1 }] };
  let I = cuadra(x); assert.equal(S(I, "430"), 0); assert.equal(S(I, "572"), 119790 + 12100 - 500 - 30000 - 6050); assert.equal(S(I, "555"), 0, "el movimiento y la marca a mano se compensan"); assert.equal(S(I, "551"), 30000);
  I = informes({ ...x, movimientos: [], conciliaciones: [] }, 2026); assert.ok(I.balance.cuadra); assert.equal(S(I, "430"), 0); assert.equal(S(I, "572"), 121000 + 12100 - 1210 - 6050);
  assert.equal(mayor(cuadra(x), "572").filas.at(-1).saldo, S(cuadra(x), "572"));
}
{ // IVA presentado: a compensar y después a pagar. Las cuentas de IVA quedan a cero
  const fs = [f("recibida", "2026-01-10", 1000), f("emitida", "2026-04-10", 3000)], t = (tri, p) => ({ anio: 2026, tri, otros: {}, presentados: { 303: p } }), x = { emisor: SOC, facturas: fs, trimestres: [t(1, { importe: 0, compensar: 210 }), t(2, { importe: 420, compensar: 0 })] }, I = cuadra(x);
  ["477", "472", "4700", "555"].forEach(k => assert.equal(S(I, k), 0, k)); assert.equal(S(I, "4750"), -42000);
}
{ // Años anteriores y saldos iniciales
  const x = { emisor: SOC, facturas: [f("emitida", "2025-06-01", 100), f("emitida", "2026-06-01", 200)] }; assert.equal(anioInicial(x, 2026), 2025); let I = cuadra(x); assert.equal(I.balance.patrimonio.find(p => /anteriores/.test(p.t)).v, 10000); assert.equal(I.pyg.resultado, 20000); assert.equal(I.saldos.find(s => s.cuenta === "430").antes, 12100);
  I = cuadra({ ...x, manuales: [{ id: "a", tipo: "apertura", fecha: "2026-01-01", lineas: [{ cuenta: "572", debe: 500 }, { cuenta: "100", haber: 500 }] }] }); assert.equal(I.inicio, 2026); assert.equal(S(I, "430"), 24200); assert.equal(I.diario[0].origen.t, "apertura"); assert.ok(!I.balance.patrimonio.some(p => /anteriores/.test(p.t)));
}
assert.equal(cuentaGasto("Bebidas"), "600"); assert.equal(cuentaGasto("Rarezas"), "629"); assert.equal(tablas(informes({ emisor: SOC, facturas: [f("emitida", "2026-01-01", 10)] }, 2026)).diario.length, 4);
console.log("✓ Contabilidad: asientos, banco sin duplicar, IVA presentado, años anteriores y balance que cuadra");
