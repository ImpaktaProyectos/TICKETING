import assert from "node:assert/strict";
import * as K from "./cajasCalc.js";
import { aplicarCaja, pagosDeCaja } from "../gastosPrevistos.js";
let n = 0; const ok = (name, f) => { f(); n++; console.log("✓", name); };

const caja = (o = {}) => ({ id: "c1", nombre: "Barra 1", cobro: "mixto", fondo: 200, efectivo: null, datafono: null, facturado: null, estado: "abierta", ...o });
const mov = (o = {}) => ({ id: "m" + Math.random(), cajaId: "c1", eventoId: "e1", tipo: "gasto", importe: 0, concepto: "", categoria: "", anulado: false, creadoEn: "2026-12-12T01:30:00Z", ...o });
const MOVS = [mov({ importe: 80, concepto: "Camarero", crmGastoId: "g1" }), mov({ importe: 25.5, concepto: "Hielo" }), mov({ tipo: "retirada", importe: 500 }), mov({ importe: 999, anulado: true })];

ok("arqueo mixto: efectivo = contado − fondo + gastos + retiradas; + datáfono", () => {
  const a = K.arqueoCaja(caja({ efectivo: 1020, datafono: 830.25, facturado: 2260 }), MOVS);
  assert.equal(a.gastos, 105.5); assert.equal(a.retiradas, 500);
  assert.equal(a.efectivo, 1425.5); assert.equal(a.tarjeta, 830.25); assert.equal(a.recaudado, 2255.75);
  assert.equal(a.descuadre, -4.25); assert.equal(a.listo, true);
});
ok("sin facturado: no hay descuadre (nunca un «cuadra» falso)", () => {
  const a = K.arqueoCaja(caja({ efectivo: 1020, datafono: 830.25 }), MOVS);
  assert.equal(a.descuadre, null); assert.equal(a.recaudado, 2255.75);
});
ok("lo que debería haber en el cajón, si se sabe lo facturado", () => {
  const a = K.arqueoCaja(caja({ efectivo: 1020, datafono: 830.25, facturado: 2260 }), MOVS);
  // 200 de fondo + 2260 facturado − 830,25 datáfono − 105,50 gastos − 500 retiradas = 1024,25 (faltan 4,25)
  assert.equal(a.esperadoCajon, 1024.25);
});
ok("faltan datos: no está lista y no hay descuadre", () => {
  const a = K.arqueoCaja(caja({ efectivo: 1020 }), MOVS);
  assert.deepEqual(a.faltan, ["datafono"]); assert.equal(a.listo, false); assert.equal(a.descuadre, null);
});
ok("menos efectivo que el fondo: negativo y bloqueado", () => {
  const a = K.arqueoCaja(caja({ cobro: "efectivo", fondo: 300, efectivo: 250 }), []);
  assert.equal(a.efectivo, -50); assert.equal(a.negativo, true); assert.equal(a.listo, false);
});
ok("solo datáfono: ni fondo ni efectivo cuentan", () => {
  const a = K.arqueoCaja(caja({ cobro: "datafono", fondo: 100, efectivo: 50, datafono: 99.9, facturado: 100 }), []);
  assert.equal(a.efectivo, 0); assert.equal(a.fondo, 0); assert.equal(a.recaudado, 99.9); assert.equal(a.descuadre, -0.1); assert.deepEqual(a.faltan, []);
});
ok("solo efectivo: el datáfono no se pide ni cuenta", () => {
  const a = K.arqueoCaja(caja({ cobro: "efectivo", fondo: 150, efectivo: 1650.4, datafono: 70 }), [mov({ importe: 30 })]);
  assert.equal(a.tarjeta, 0); assert.equal(a.efectivo, 1530.4); assert.deepEqual(a.faltan, []);
});
ok("céntimos: sin errores de coma flotante", () => {
  const a = K.arqueoCaja(caja({ fondo: 0.1, efectivo: 0.3, datafono: 0.2 }), [mov({ importe: 0.1 }), mov({ importe: 0.2 })]);
  assert.equal(a.efectivo, 0.5); assert.equal(a.recaudado, 0.7);
});
ok("movimientos como gastos de caja: misma forma que los del TPV; retirada no es gasto", () => {
  const g = K.movsComoGastosCaja(MOVS, [caja()]);
  assert.equal(g.length, 4);
  assert.equal(g[0].eventId, "e1"); assert.equal(g[0].crmGastoId, "g1"); assert.equal(g[0].cajaNombre, "Barra 1");
  assert.equal(g[2].categoria, "retirada"); assert.equal(K.esRetirada(g[2]), true); assert.equal(g[2].crmGastoId, null);
  assert.equal(g[3].voided, true);
});
ok("un gasto de caja enlazado a uno del CRM lo salda con el importe real (y cuenta una sola vez)", () => {
  const g = K.movsComoGastosCaja(MOVS, [caja()]);
  const crm = [{ id: "g1", previsto: 60, real: null, estado: "previsto" }, { id: "g2", previsto: 100, real: null, estado: "previsto" }];
  const out = aplicarCaja(crm, g, "e1");
  assert.equal(out[0].real, 80); assert.equal(out[0].estado, "pagado"); assert.equal(out[1].estado, "previsto");
  assert.equal(pagosDeCaja(g, "e1").size, 1);   // el anulado y la retirada no saldan nada
});
ok("caja del TPV: ventas, invitaciones fuera, Z revertidas fuera, descuadre sumado", () => {
  const p = { id: "p1", name: "Taquilla" };
  const sales = [
    { puntoId: "p1", price: 10, pago: "efectivo", closureId: "z1" }, { puntoId: "p1", price: 15, pago: "tarjeta", closureId: "z1" },
    { puntoId: "p1", price: 0, pago: "invitacion", invite: true, closureId: "z1" }, { puntoId: "p1", price: 99, voided: true }, { puntoId: "p2", price: 7 },
  ];
  const zs = [{ puntoId: "p1", descuadre: -2 }, { puntoId: "p1", descuadre: 50, revertidoEn: "x" }];
  const t = K.cajaTPV(p, sales, zs, s => !!s.invite);
  assert.equal(t.total, 25); assert.equal(t.efectivo, 10); assert.equal(t.tarjeta, 15); assert.equal(t.tickets, 2);
  assert.equal(t.zetas, 1); assert.equal(t.cerrada, true); assert.equal(t.descuadre, -2);
  const t2 = K.cajaTPV(p, [...sales, { puntoId: "p1", price: 5, pago: "efectivo" }], zs, s => !!s.invite);
  assert.equal(t2.cerrada, false); assert.equal(t2.abiertas, 1);
});
ok("comprobación Cajas = Ingresos: cuadra al céntimo", () => {
  const c = caja({ estado: "cerrada", efectivo: 1020, datafono: 830.25 });
  const ing = [
    { origen: "caja", refExterna: "caja:c1:efectivo", importe: 1425.5, concepto: "Barra 1 · efectivo" },
    { origen: "caja", refExterna: "caja:c1:tarjeta", importe: 830.25, concepto: "Barra 1 · datáfono" },
    { origen: "manual", importe: 300, concepto: "Guardarropa" },
  ];
  const r = K.comprobarCajas([c], MOVS, ing);
  assert.equal(r.ok, true); assert.equal(r.esperado, 2255.75); assert.equal(r.enIngresos, 2255.75);
});
ok("comprobación: detecta diferencia, duplicado, caja abierta con ingresos y caja borrada", () => {
  const c = caja({ estado: "cerrada", efectivo: 1020, datafono: 830.25 });
  let r = K.comprobarCajas([c], MOVS, [{ origen: "caja", refExterna: "caja:c1:efectivo", importe: 1400 }, { origen: "caja", refExterna: "caja:c1:tarjeta", importe: 830.25 }]);
  assert.equal(r.ok, false); assert.match(r.problemas[0].t, /1400,00 € de efectivo y la caja dice 1425,50/);
  r = K.comprobarCajas([c], MOVS, [{ origen: "caja", refExterna: "caja:c1:efectivo", importe: 1425.5 }, { origen: "caja", refExterna: "caja:c1:efectivo", importe: 1425.5 }, { origen: "caja", refExterna: "caja:c1:tarjeta", importe: 830.25 }]);
  assert.equal(r.ok, false); assert.match(r.problemas[0].t, /2 veces/);
  r = K.comprobarCajas([caja()], MOVS, [{ origen: "caja", refExterna: "caja:c1:efectivo", importe: 10 }]);
  assert.equal(r.ok, false); assert.match(r.problemas[0].t, /abierta/);
  r = K.comprobarCajas([], [], [{ origen: "caja", refExterna: "caja:zz:efectivo", importe: 10, concepto: "Barra X · efectivo" }]);
  assert.equal(r.ok, false); assert.match(r.problemas[0].t, /ya no existe/);
  r = K.comprobarCajas([caja({ estado: "cerrada", cobro: "efectivo", fondo: 300, efectivo: 300 })], [], []);
  assert.equal(r.ok, true);   // caja cerrada a cero: no tiene filas en Ingresos y está bien
});
ok("resumen de la noche: híbrido taquilla TPV + barras sin tickets", () => {
  const c1 = caja({ estado: "cerrada", efectivo: 1020, datafono: 830.25, facturado: 2260 });
  const c2 = caja({ id: "c2", nombre: "Barra 2", cobro: "datafono", datafono: 400, estado: "abierta" });
  const tpv = [{ punto: { id: "p1" }, total: 25, efectivo: 10, tarjeta: 15, tickets: 2, cerrada: true, descuadre: -2 }];
  const R = K.resumenNoche({ cajas: [c1, c2], movs: MOVS, tpv });
  assert.equal(R.sinTickets.recaudado, 2255.75);   // la abierta aún no cuenta
  assert.equal(R.conTickets.recaudado, 25); assert.equal(R.total, 2280.75);
  assert.equal(R.descuadre, -6.25); assert.equal(R.abiertas, 1);
});
ok("aviso: caja sin tickets con el mismo nombre que un punto del TPV con ventas", () => {
  assert.equal(K.choqueConTPV("  barra   1 ", [{ id: "p", name: "Barra 1" }]).id, "p");
  assert.equal(K.choqueConTPV("Bárra 1", [{ id: "p", name: "barra 1" }]).id, "p");
  assert.equal(K.choqueConTPV("Barra 2", [{ id: "p", name: "Barra 1" }]), null);
});

ok("RESERVADOS de hoy: 120 € contados antes de pagar, gasto 110 → entran 120, beneficio 10, quedan 10", () => {
  const a = K.arqueoCaja(caja({ fondo: 0, efectivo: 120, datafono: 0, salidasAntes: 0 }), [mov({ importe: 110 })]);
  assert.equal(a.efectivo, 120); assert.equal(a.recaudado, 120); assert.equal(a.beneficio, 10); assert.equal(a.quedaCajon, 10); assert.equal(a.pagadoDeMas, false);
});
ok("efectivo + datáfono − gastos = beneficio, al céntimo", () => {
  const a = K.arqueoCaja(caja({ fondo: 0, efectivo: 660, datafono: 1164, salidasAntes: 0 }), [mov({ importe: 280 }), mov({ importe: 230 }), mov({ importe: 200, anulado: true }), mov({ importe: 90 }), mov({ importe: 70 })]);
  assert.equal(a.recaudado, 1824); assert.equal(a.gastos, 670); assert.equal(a.beneficio, 1154); assert.equal(a.quedaCajon, -10); assert.equal(a.pagadoDeMas, true);
});
ok("con fondo: el fondo no es ingreso y vuelve a quedar en la caja", () => {
  const a = K.arqueoCaja(caja({ fondo: 200, efectivo: 1295.35, datafono: 831.5, salidasAntes: 0 }), [mov({ importe: 345 })]);
  assert.equal(a.efectivo, 1095.35); assert.equal(a.beneficio, 1581.85); assert.equal(a.quedaCajon, 950.35);
});
ok("contado después de pagar: se suman los pagos (mismo resultado que contar antes)", () => {
  const ms = [mov({ importe: 110 })];
  const antes = K.arqueoCaja(caja({ fondo: 0, efectivo: 120, datafono: 0, salidasAntes: 0 }), ms);
  const despues = K.arqueoCaja(caja({ fondo: 0, efectivo: 10, datafono: 0, salidasAntes: 110 }), ms);
  assert.equal(despues.recaudado, antes.recaudado); assert.equal(despues.beneficio, 10); assert.equal(despues.quedaCajon, 10);
});
ok("recuento a mitad: se había pagado una parte; lo pagado después no cambia lo que entró", () => {
  const ms = [mov({ importe: 50 }), mov({ importe: 30 })];
  const a = K.arqueoCaja(caja({ fondo: 0, efectivo: 400, datafono: 100, salidasAntes: 50 }), ms);
  assert.equal(a.efectivo, 450); assert.equal(a.beneficio, 470); assert.equal(a.quedaCajon, 370);
  // nunca se suma más de lo apuntado (si se anuló un pago después de contar)
  assert.equal(K.arqueoCaja(caja({ fondo: 0, efectivo: 400, salidasAntes: 999 }), ms).antes, 80);
});
ok("cajas antiguas sin el dato: siguen con la cuenta de antes (no cambian solas)", () => {
  const a = K.arqueoCaja(caja({ fondo: 0, efectivo: 120, datafono: 0 }), [mov({ importe: 110 })]);
  assert.equal(a.legado, true); assert.equal(a.recaudado, 230);
});
ok("conteo de billetes y monedas al céntimo", () => {
  assert.equal(K.totalBilletes({ "50": 3, "20": 7, "5": 1, "2": 4, "0.5": 3, "0.1": 7, "0.01": 3 }), 305.23);
  assert.equal(K.totalBilletes({ "500": 1, "0.05": 1, "x": 9, "10": -2 }), 500.05);
});
ok("resumen de la noche: beneficio de las cajas cerradas", () => {
  const cs = [caja({ id: "a", estado: "cerrada", fondo: 0, efectivo: 120, datafono: 30, salidasAntes: 0 }), caja({ id: "b", estado: "abierta", efectivo: 5 })];
  const R = K.resumenNoche({ cajas: cs, movs: [mov({ cajaId: "a", importe: 110 })] });
  assert.equal(R.sinTickets.recaudado, 150); assert.equal(R.sinTickets.beneficio, 40);
});

ok("contar → pagar → cerrar con lo que queda: cuadra al céntimo", () => {
  // Contado: 1.261,50 en efectivo (con 200 de fondo) y 831,50 de datáfono; después se paga 345 a la gente
  const c = caja({ fondo: 200, efectivo: 1261.5, datafono: 831.5, salidasAntes: 0, contadoEn: "2026-12-13T05:00:00Z" });
  const ms = [mov({ importe: 105 }), mov({ importe: 190 }), mov({ importe: 50 })];
  assert.equal(K.conRecuento(c), true);
  const a = K.arqueoCaja(c, ms, { ...c, queda: 916.5 });
  assert.equal(a.efectivo, 1061.5); assert.equal(a.recaudado, 1893); assert.equal(a.beneficio, 1548); assert.equal(a.quedaCajon, 916.5); assert.equal(a.cuadreCaja, 0);
  assert.equal(K.arqueoCaja(c, ms, { ...c, queda: 906.5 }).cuadreCaja, -10);   // faltan 10
  assert.equal(K.arqueoCaja(c, ms, { ...c, queda: 920 }).cuadreCaja, 3.5);      // sobran 3,50
});
ok("un pago cambiado o eliminado deja de contar (solo cuenta el vigente)", () => {
  const ms = [mov({ id: "a", importe: 90, anulado: true }), mov({ id: "b", importe: 110, sustituyeId: "a" }), mov({ id: "c", importe: 30, anulado: true })];
  const a = K.arqueoCaja(caja({ fondo: 0, efectivo: 120, datafono: 0, salidasAntes: 0, contadoEn: "x" }), ms, null);
  assert.equal(a.gastos, 110); assert.equal(a.beneficio, 10); assert.equal(a.quedaCajon, 10);
});
ok("sin recuento: al cerrar se pone lo que queda y se suman los pagos (no hay descuadre inventado)", () => {
  const c = caja({ fondo: 0 });
  const a = K.arqueoCaja(c, [mov({ importe: 110 })], { fondo: 0, efectivo: 10, datafono: 0, salidasAntes: 110, queda: 10 });
  assert.equal(a.recaudado, 120); assert.equal(a.beneficio, 10); assert.equal(a.cuadreCaja, 0);
});
ok("caja cerrada sin el efectivo final apuntado: no dice que sobra ni que falta", () => {
  const a = K.arqueoCaja(caja({ estado: "cerrada", fondo: 0, efectivo: 660, datafono: 1164, salidasAntes: 0, contadoEn: "x" }), [mov({ importe: 670 })]);
  assert.equal(a.cuadreCaja, null); assert.equal(a.recaudado, 1824); assert.equal(a.beneficio, 1154);
  const R = K.resumenNoche({ cajas: [caja({ estado: "cerrada", fondo: 0, efectivo: 660, datafono: 1164, salidasAntes: 0 })], movs: [mov({ importe: 670 })] });
  assert.equal(R.descuadre, null);
});
ok("efectivo que queda: por caja y en total (lo de anoche: se pagaron 15 € más del efectivo que entró)", () => {
  const d = [["a", 295, 345], ["b", 340, 305], ["c", 35, 35], ["d", 660, 670], ["e", 120, 110]];
  const cs = d.map(([id, ef]) => caja({ id, estado: "cerrada", fondo: 0, efectivo: ef, datafono: 0, salidasAntes: 0 }));
  const ms = d.map(([id, , p]) => mov({ cajaId: id, importe: p }));
  assert.deepEqual(cs.map(c => K.arqueoCaja(c, ms).quedaEfectivo), [-50, 35, 0, -10, 10]);
  assert.equal(K.resumenNoche({ cajas: cs, movs: ms }).sinTickets.quedaEfectivo, -15);
});
ok("efectivo que queda: con fondo y con lo contado al cerrar manda lo contado", () => {
  const c = caja({ estado: "cerrada", fondo: 200, efectivo: 1261.5, datafono: 0, salidasAntes: 0, cierreEfectivo: 910 });
  assert.equal(K.arqueoCaja(c, [mov({ importe: 345 })]).quedaEfectivo, 910);
  assert.equal(K.arqueoCaja({ ...c, cierreEfectivo: null }, [mov({ importe: 345 })]).quedaEfectivo, 916.5);
  assert.equal(K.arqueoCaja(caja({ cobro: "datafono", estado: "cerrada", datafono: 50 }), []).quedaEfectivo, null);
  const R = K.resumenNoche({ cajas: [caja({ id: "x", efectivo: 10 })], movs: [] });   // abierta y sin contar: no se sabe
  assert.equal(R.sinTickets.quedaEfectivo, null);
});

console.log(`\n${n} pruebas de cajas OK`);
