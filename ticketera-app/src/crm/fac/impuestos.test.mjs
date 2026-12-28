import assert from "node:assert/strict";
import { reglas, plazo } from "./reglasFiscales.js";
import { periodo, partesGasto, resumen, modelos, validarNif, gastosAcumulados } from "./impuestos.js";
let n = 0; const ok = (name, f) => { f(); n++; console.log("✓", name); };

let id = 0;
const venta = (fecha, base, x = {}) => { const iva = x.iva ?? 21, cuota = Math.round(base * iva) / 100, ret = Math.round(base * (x.irpf || 0)) / 100; return { id: `v${++id}`, tipo: "emitida", estado: "emitida", fecha, base, cuota_iva: cuota, cuota_irpf: ret, irpf_pct: x.irpf || 0, total: base + cuota - ret, desglose: [{ tipo: iva, base, cuota }], contacto: { nif: "B12345674" }, ...x }; };
const gasto = (fecha, base, x = {}) => ({ ...venta(fecha, base, x), tipo: "recibida", estado: "pendiente", documento: "factura", regimen: "nacional", iva_deducible: 100, irpf_deducible: 100, ...x });
const AUT = { emisor: { tipo: "autonomo" }, ajustes: { estimacion: "simplificada" } }, SOC = { emisor: { tipo: "sociedad" }, ajustes: { modo_202: "cuota", base_202: 3000 } };
const ctx = (facturas, x = {}) => ({ facturas, trimestres: [], anio: 2026, tri: 1, eventos: [], ...AUT, ...x });
const mod = (c, k) => modelos(c).find(m => m.k === k);
const cas = (m, k) => m.casillas.find(c => c.n === k)?.v;

ok("trimestre: manda la fecha de operación en ventas y la de declaración en gastos", () => {
  assert.deepEqual(periodo(venta("2027-01-05", 1, { fecha_operacion: "2026-12-30" })), { anio: 2026, tri: 4 });
  assert.deepEqual(periodo(gasto("2026-03-31", 1)), { anio: 2026, tri: 1 });
  assert.deepEqual(periodo(gasto("2026-03-31", 1, { fecha_declaracion: "2026-04-01" })), { anio: 2026, tri: 2 });
});
ok("los borradores no cuentan y las rectificativas restan", () => {
  const r = resumen([venta("2026-01-10", 1000), venta("2026-01-11", 500, { estado: "borrador" }), venta("2026-02-01", -200), venta("2026-04-01", 9)], 2026, 1);
  assert.deepEqual([r.ingresos.base, r.ingresos.iva, r.ingresos.facturas.length], [800, 168, 2]);
});
ok("céntimos exactos al sumar muchas facturas", () => {
  const r = resumen(Array.from({ length: 3000 }, () => venta("2026-01-10", 0.1)), 2026, 1);
  assert.equal(r.ingresos.base, 300); assert.equal(r.ingresos.iva, 60);
});
ok("gasto: deducción parcial, ticket y compra a la UE", () => {
  assert.deepEqual(partesGasto(gasto("2026-01-01", 100, { iva_deducible: 50 })), { base: 100, iva: 21, ivaDeducible: 10.5, autoIva: 0, coste: 110.5, gastoIrpf: 110.5 });
  assert.equal(partesGasto(gasto("2026-01-01", 100, { documento: "ticket" })).ivaDeducible, 0);
  assert.equal(partesGasto(gasto("2026-01-01", 100, { documento: "ticket" })).gastoIrpf, 121);
  assert.equal(partesGasto(gasto("2026-01-01", 100, { irpf_deducible: 0 })).gastoIrpf, 0);
  const ue = partesGasto(gasto("2026-01-01", 100, { iva: 0, regimen: "ue" }));
  assert.deepEqual([ue.autoIva, ue.ivaDeducible, ue.gastoIrpf], [21, 21, 100]);
});
ok("303: repercutido − soportado, por casillas", () => {
  const m = mod(ctx([venta("2026-01-10", 1000), venta("2026-01-10", 500, { iva: 10 }), gasto("2026-02-01", 400)]), "303");
  assert.deepEqual(["04", "06", "07", "09", "27", "28", "29", "45", "46", "71"].map(k => cas(m, k)), [500, 50, 1000, 210, 260, 400, 84, 84, 176, 176]);
  assert.equal(m.pagar, 176);
});
ok("303: rectificativa en 14 y 15; en negativo sale a compensar, no a pagar", () => {
  const m = mod(ctx([venta("2026-01-10", -100, { rectificativa: true })]), "303");
  assert.deepEqual([cas(m, "14"), cas(m, "15"), cas(m, "46")], [-100, -21, -21]); assert.equal(m.pagar, 0); assert.equal(m.compensar, 21);
});
ok("303: compra a la UE suma y resta lo mismo", () => {
  const m = mod(ctx([gasto("2026-01-10", 1000, { iva: 0, regimen: "ue" })]), "303");
  assert.deepEqual([cas(m, "10"), cas(m, "11"), cas(m, "36"), cas(m, "37"), cas(m, "46")], [1000, 210, 1000, 210, 0]);
});
ok("303: arrastra lo pendiente solo si el trimestre anterior está presentado", () => {
  const fs = [gasto("2026-01-10", 1000), venta("2026-04-10", 500)];
  assert.equal(mod(ctx(fs, { tri: 2 }), "303").pagar, 105);
  assert.ok(mod(ctx(fs, { tri: 2 }), "303").avisos.some(a => /anterior/.test(a)));
  const m = mod(ctx(fs, { tri: 2, trimestres: [{ anio: 2026, tri: 1, otros: {}, presentados: { 303: { importe: 0, compensar: 210 } } }] }), "303");
  assert.deepEqual([cas(m, "110"), cas(m, "78"), cas(m, "87"), m.pagar, m.compensar], [210, 105, 105, 0, 105]);
});
ok("303: el 4T presentado pasa al 1T del año siguiente, salvo que se pidiera la devolución", () => {
  const t = (p) => [{ anio: 2026, tri: 4, otros: {}, presentados: { 303: p } }];
  assert.equal(mod(ctx([venta("2027-01-10", 1000)], { anio: 2027, trimestres: t({ importe: 0, compensar: 50 }) }), "303").pagar, 160);
  assert.equal(mod(ctx([venta("2027-01-10", 1000)], { anio: 2027, trimestres: t({ importe: 0, compensar: 50, devolucion: true }) }), "303").pagar, 210);
});
ok("130: acumulado, 5 % de difícil justificación, 20 %, retenciones y pagos anteriores", () => {
  const fs = [venta("2026-01-10", 10000, { irpf: 15 }), gasto("2026-02-01", 2000), venta("2026-04-10", 10000)];
  // 1T: (10000 − 2000) − 400 = 7600 → 1520 − 1500 = 20
  assert.equal(mod(ctx(fs), "130").pagar, 20);
  // 2T: 18000 − 900 = 17100 → 3420 − 1500 − 20 = 1900
  assert.equal(mod(ctx(fs, { tri: 2 }), "130").pagar, 1900);
  // Con el 1T presentado de verdad por 100 €, se resta lo pagado de verdad
  assert.equal(mod(ctx(fs, { tri: 2, trimestres: [{ anio: 2026, tri: 1, otros: {}, presentados: { 130: { importe: 100 } } }] }), "130").pagar, 1820);
});
ok("130: tope de 2.000 € y nunca negativo", () => {
  assert.equal(gastosAcumulados(100000, 0, "simplificada", 2026).dificil, 2000);
  assert.equal(gastosAcumulados(100000, 0, "normal", 2026).dificil, 0);
  assert.equal(mod(ctx([gasto("2026-01-01", 500)]), "130").pagar, 0);
});
ok("130: el 19 % solo desde 2027 y por debajo de 250.000 €", () => {
  const aj = (y) => mod(ctx([venta(`${y}-01-10`, 10000)], { anio: y, ajustes: { estimacion: "normal", cifra_menor_250: true } }), "130").pagar;
  assert.equal(aj(2026), 2000); assert.equal(aj(2027), 1900);
  assert.equal(mod(ctx([venta("2027-01-10", 10000)], { anio: 2027, ajustes: { estimacion: "normal" } }), "130").pagar, 2000);
});
ok("130: exento o sociedad, no aparece", () => {
  assert.equal(mod(ctx([], { ajustes: { sin_130: true } }), "130"), undefined); assert.equal(mod(ctx([], SOC), "130"), undefined);
});
ok("202: 18 % en 1T, 3T y 4T; nunca en 2T", () => {
  assert.equal(mod(ctx([], SOC), "202").pagar, 540); assert.equal(mod(ctx([], { ...SOC, tri: 2 }), "202"), undefined);
  assert.equal(mod(ctx([], { ...SOC, tri: 3 }), "202").plazo, "2026-10-20"); assert.equal(mod(ctx([], { ...SOC, tri: 4 }), "202").plazo, "2026-12-21");
  const g = mod(ctx([], { emisor: SOC.emisor, ajustes: { modo_202: "gestoria" } }), "202"); assert.equal(g.pagar, 0); assert.ok(g.faltas.length);
});
ok("111 y 115 según el modelo de cada gasto", () => {
  const c = ctx([gasto("2026-01-10", 1000, { irpf: 15 }), gasto("2026-01-11", 1000, { irpf: 7, contacto: { nif: "12345678Z" } }), gasto("2026-01-12", 800, { irpf: 19, modelo_retencion: "115" })], { trimestres: [{ anio: 2026, tri: 1, otros: { nominas_perceptores: 2, nominas_base: 3000, nominas_ret: 90 }, presentados: {} }] });
  const a = mod(c, "111"), b = mod(c, "115");
  assert.deepEqual([cas(a, "01"), cas(a, "03"), cas(a, "07"), cas(a, "08"), cas(a, "09"), a.pagar], [2, 90, 2, 2000, 220, 310]);
  assert.deepEqual([cas(b, "01"), cas(b, "02"), cas(b, "03"), b.pagar], [1, 800, 152, 152]);
});
ok("los eventos confirmados suman; los que están sin revisar no, y se avisa", () => {
  const ev = { id: "e", nombre: "Fiesta", fecha: "2026-02-01", anio: 2026, tri: 1, ventas: [{ pct: 10, base: 1000, iva: 100 }], gastos: [{ base: 100, iva: 21 }] };
  const m = mod(ctx([], { eventos: [{ ...ev, estado: "listo" }] }), "303"); assert.deepEqual([cas(m, "04"), cas(m, "06"), cas(m, "29"), m.pagar], [1000, 100, 21, 79]);
  const p = mod(ctx([], { eventos: [{ ...ev, estado: "revisar" }] }), "303"); assert.equal(p.pagar, 0); assert.equal(p.estado, "falta");
  assert.equal(mod(ctx([], { eventos: [{ ...ev, estado: "listo" }] }), "130").casillas.find(c => c.n === "01").v, 1000);
});
ok("otros importes del trimestre", () => {
  const m = mod(ctx([], { trimestres: [{ anio: 2026, tri: 1, otros: { iva_rep_base: 1000, iva_rep: 210, iva_sop: 10, iva_compensar: 50 }, presentados: {} }] }), "303");
  assert.equal(m.pagar, 150);
});
ok("presentado: guarda el estado y avisa si las sumas cambian después", () => {
  const t = (importe) => [{ anio: 2026, tri: 1, otros: {}, presentados: { 303: { importe, compensar: 0, calculado: 210 } } }];
  assert.equal(mod(ctx([venta("2026-01-10", 1000)], { trimestres: t(210) }), "303").estado, "presentado");
  assert.ok(mod(ctx([venta("2026-01-10", 2000)], { trimestres: t(210) }), "303").cambiado);
});
ok("un año sin reglas no se estima con las de otro", () => { assert.equal(reglas(2031), null); assert.equal(modelos(ctx([], { anio: 2031 })), null); });
ok("plazos: 4T distinto por modelo y fin de semana al lunes", () => {
  assert.equal(plazo("303", 2026, 4), "2027-02-01"); assert.equal(plazo("111", 2026, 4), "2027-01-20"); assert.equal(plazo("303", 2027, 1), "2027-04-20"); assert.equal(plazo("130", 2026, 2), "2026-07-20");
});
ok("NIF, NIE y CIF", () => {
  ["12345678Z", "X1234567L", "B12345674", "A58818501", "Q2826000H"].forEach(x => assert.ok(validarNif(x), x));
  ["12345678A", "B12345678", "", "HOLA"].forEach(x => assert.ok(!validarNif(x), x));
});
console.log(`\n${n} pruebas de impuestos correctas`);
