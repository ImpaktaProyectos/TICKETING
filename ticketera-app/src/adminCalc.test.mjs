import assert from "node:assert/strict";
import { formularioACodigo, estadoCodigo, descuentoTxt, precioCon, codigoAlAzar, limpiarCodigo, porHacer, resumenNegocio } from "./adminCalc.js";
let n = 0; const ok = (t, f) => { f(); n++; console.log("✓", t); };
const HOY = new Date("2026-12-29T12:00:00Z").getTime();
ok("código de descuento: del formulario al servidor", () => {
  const f = { codigo: "verano 25!", tipo: "pct", valor: "20", meses: 3, plan: "", max: "", caduca: "", nuevos: true };
  assert.deepEqual(formularioACodigo(f, HOY), { errores: [], datos: { codigo: "VERANO25", pct: 20, euros: null, meses: 3, plan: null, max: null, caduca: null, nuevos: true } });
  assert.equal(formularioACodigo({ ...f, tipo: "eur", valor: "4,50" }, HOY).datos.euros, 4.5);
  for (const mal of [{ codigo: "A" }, { valor: "" }, { valor: "101" }, { valor: "0" }, { valor: "x" }, { max: "0" }, { max: "1,5" }, { caduca: "2026-12-28" }]) assert.equal(formularioACodigo({ ...f, ...mal }, HOY).errores.length, 1, JSON.stringify(mal));
  assert.equal(limpiarCodigo("Ñandú-10"), "NANDU10"); assert.match(codigoAlAzar(), /^TIX[A-HJKMNP-Z2-9]{5}$/);
});
ok("código de descuento: estado, texto y precio final", () => {
  const c = { activo: true, usos: 2, max: null, caduca: null, pct: 20, meses: 3 };
  assert.equal(estadoCodigo(c, HOY).t, "Activo"); assert.equal(estadoCodigo({ ...c, max: 2, activo: false }, HOY).t, "Agotado");
  assert.equal(estadoCodigo({ ...c, caduca: "2026-12-01", activo: false }, HOY).t, "Caducado"); assert.equal(estadoCodigo({ ...c, activo: false }, HOY).t, "Desactivado");
  assert.equal(descuentoTxt(c), "20 % durante 3 meses"); assert.equal(descuentoTxt({ euros: 5, meses: 0 }), "5 € para siempre"); assert.equal(descuentoTxt({ pct: 50, meses: 1 }), "50 % el primer mes");
  assert.equal(precioCon(29.9, c), 23.92); assert.equal(precioCon(10, { euros: 15 }), 0);
});
ok("por hacer: solo avisa de lo que se sabe, y lo urgente va primero", () => {
  assert.deepEqual(porHacer({}), []);
  const plan = { id: "pro", nombre: "Pro", publico: true, precio_mes: 30, stripe_price_id: "p", stripe_price_importe: 25 };
  const l = porHacer({ resumen: { por_estado: { impagada: 1 }, errores_24h: 0, cancelan_al_final: 2 }, planes: [plan], stripe: { conectado: true, modo: "real" }, comisiones: { ajustes: { nif: "" }, facturas: [{ estado: "falta_emisor" }] }, crecimiento: { riesgo: [] } });
  assert.deepEqual(l.map(x => x.k), ["impago", "precio", "fiscal", "cancelan"]); assert.equal(l[0].t, "1 cliente con un pago fallido"); assert.equal(l[2].sub, "1 factura espera para salir");
  assert.deepEqual(porHacer({ planes: [], stripe: { conectado: false } }).map(x => x.k), ["stripe", "venta"]);
});
ok("resumen del negocio: valores puestos o, si faltan, para qué sirve", () => {
  const r = resumenNegocio({ planes: [{ publico: true, precio_mes: 30 }, { publico: true, precio_mes: 19.9 }], codigos: [{ activo: true, usos: 0 }], comisiones: { ajustes: { comision_pct: 5, comision_min: .5 } }, crecimiento: { config: { secuencias: { a: { activo: true }, b: {} }, oferta_retencion: { descuento: 50, meses: 3 } } } });
  assert.equal(r.planes, "2 planes a la venta, desde 19,90 € al mes"); assert.equal(r.descuentos, "1 código activo"); assert.equal(r.comisiones, "5 % por entrada, mínimo 0,50 €"); assert.equal(r.automaticos, "1 de 2 en marcha"); assert.equal(r.ofertas, "50 % durante 3 meses a quien va a cancelar");
  assert.equal(resumenNegocio({}).planes, "Qué se vende y a qué precio");
});
console.log(`\n${n} pruebas del panel de administración correctas`);
