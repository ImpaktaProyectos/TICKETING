// ===================== CRM · CAJAS (cálculo puro, sin pantallas ni base de datos) =====================
// Dos clases de caja en un evento:
//   · con tickets (TPV): sus números salen solos de las ventas y de las Z del TPV.
//   · sin tickets: el camarero cobra directamente (efectivo y datáfono, solo datáfono o solo efectivo).
//     Al cierre se teclea lo contado; aquí se calcula el arqueo. La base de datos repite la misma cuenta
//     al cerrar (ticket_crm_caja_cerrar) y deja los ingresos en el CRM: estas funciones solo enseñan y comprueban.
//
// Cuentas de una caja sin tickets (todo en euros, redondeado al céntimo):
//   efectivo que ha entrado = contado − fondo + lo que ya había salido del cajón AL CONTAR
//       · se cuenta antes de pagar (lo normal): lo que había salido es 0 → entrado = contado − fondo
//       · se cuenta después de pagar: se suman esos pagos, porque ese dinero ya no estaba en el cajón
//       · cajas antiguas sin ese dato (salidasAntes null): se tomó todo lo apuntado como ya pagado
//   tarjeta            = total del datáfono
//   recaudado          = efectivo que ha entrado + tarjeta      → es lo que entra en Ingresos
//   beneficio          = recaudado − gastos pagados de la caja  (las retiradas no son gasto)
//   queda en el cajón  = fondo + efectivo que ha entrado − gastos − retiradas
//   efectivo que queda = lo contado al cerrar (si se contó) o, si no, «queda en el cajón»
//                        (negativo = se pagó más efectivo del que entró en esa caja)
//   descuadre          = recaudado − facturado (solo si se sabe lo facturado; si no, «sin dato para comparar»)
// Los gastos de la caja cuentan en Gastos; las retiradas no son gasto (el dinero sigue siendo del evento).

export const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const num = (v) => (v == null || v === "" || !isFinite(Number(v)) ? null : Number(v));

export const COBROS = [
  { k: "mixto", t: "Efectivo y datáfono", corto: "Efectivo + datáfono", i: "cash" },
  { k: "datafono", t: "Solo datáfono", corto: "Solo datáfono", i: "card" },
  { k: "efectivo", t: "Solo efectivo", corto: "Solo efectivo", i: "cash" },
];
export const cobroInfo = (k) => COBROS.find(c => c.k === k) || COBROS[0];
export const usaEfectivo = (cobro) => cobro !== "datafono";
export const usaDatafono = (cobro) => cobro !== "efectivo";
// ¿Se contó la caja antes de cerrarla? (entonces al cerrar solo se pide lo que queda)
export const conRecuento = (caja) => !!(caja && caja.contadoEn && caja.estado !== "cerrada");

// Pasos de una caja sin tickets: abrir → pagos → contar → cerrar (sin «Pagos» si solo hay datáfono: de ahí no se paga nada)
export function pasosCaja(caja) {
  const contada = conRecuento(caja), cerrada = caja?.estado === "cerrada";
  const pasos = [{ k: "abrir", t: "Abrir", hecho: true }, ...(usaEfectivo(caja?.cobro) ? [{ k: "pagos", t: "Pagos", hecho: true }] : []), { k: "contar", t: "Contar", hecho: contada || cerrada }, { k: "cerrar", t: "Cerrar", hecho: cerrada }];
  return { pasos, actual: pasos.findIndex(p => !p.hecho) };
}
export const CAT_INGRESO_CAJA = "Barras sin tickets";
export const refCaja = (id, metodo) => `caja:${id}:${metodo === "tarjeta" ? "tarjeta" : "efectivo"}`;

// Lo que ha salido de una caja (movimientos vigentes)
export function salidasCaja(movs = [], cajaId) {
  const v = movs.filter(m => m.cajaId === cajaId && !m.anulado);
  const gastos = r2(v.filter(m => m.tipo === "gasto").reduce((t, m) => t + Number(m.importe || 0), 0));
  const retiradas = r2(v.filter(m => m.tipo === "retirada").reduce((t, m) => t + Number(m.importe || 0), 0));
  return { gastos, retiradas, n: v.length, items: v };
}

// Arqueo de una caja sin tickets. `valores` son los números tecleados (si no se pasan, los guardados en la caja).
export function arqueoCaja(caja, movs = [], valores = null) {
  const v = valores || caja;
  const cobro = caja.cobro || "mixto";
  const fondo = usaEfectivo(cobro) ? r2(num(v.fondo ?? caja.fondo) || 0) : 0;
  const contado = usaEfectivo(cobro) ? num(v.efectivo) : null;
  const datafono = usaDatafono(cobro) ? num(v.datafono) : null;
  const facturado = num(v.facturado);
  const { gastos, retiradas } = salidasCaja(movs, caja.id);
  const faltan = [];
  if (usaEfectivo(cobro) && contado == null) faltan.push("efectivo");
  if (usaDatafono(cobro) && datafono == null) faltan.push("datafono");
  const salidas = r2(gastos + retiradas);
  // Lo que ya había salido del cajón cuando se contó (nunca más de lo apuntado)
  const sa = v.salidasAntes !== undefined ? v.salidasAntes : caja.salidasAntes;
  const antes = !usaEfectivo(cobro) ? 0 : num(sa) == null ? salidas : r2(Math.min(Math.max(0, num(sa)), salidas));
  const efectivo = usaEfectivo(cobro) ? r2((contado || 0) - fondo + antes) : 0;
  const tarjeta = usaDatafono(cobro) ? r2(datafono || 0) : 0;
  const recaudado = r2(efectivo + tarjeta);
  const beneficio = r2(recaudado - gastos);
  const quedaCajon = usaEfectivo(cobro) && contado != null ? r2(fondo + efectivo - salidas) : null;
  const pagadoDeMas = quedaCajon != null && quedaCajon < -0.004;
  // Al cerrar después de un recuento: lo que queda de verdad frente a lo que debería quedar
  const queda = usaEfectivo(cobro) ? num(v.queda !== undefined ? v.queda : caja.cierreEfectivo) : null;
  const cuadreCaja = queda != null && quedaCajon != null ? r2(queda - quedaCajon) : null;
  const negativo = usaEfectivo(cobro) && contado != null && efectivo < 0;
  const descuadre = facturado == null || faltan.length ? null : r2(recaudado - facturado);
  // Lo que debería haber en el cajón si se sabe lo facturado (para orientar al contar)
  const esperadoCajon = facturado == null || !usaEfectivo(cobro) || datafono == null && usaDatafono(cobro) ? null
    : r2(fondo + facturado - tarjeta - gastos - retiradas);
  // Efectivo que queda en la caja: lo contado al cerrar si se contó; si no, lo que sale de las cuentas
  const quedaEfectivo = !usaEfectivo(cobro) ? null : queda != null ? r2(queda) : quedaCajon;
  return { cobro, fondo, contado, datafono, facturado, gastos, retiradas, salidas, antes, quedaEfectivo, legado: usaEfectivo(cobro) && num(sa) == null, efectivo, tarjeta, recaudado, beneficio, quedaCajon, pagadoDeMas, queda, cuadreCaja, descuadre, negativo, faltan, listo: !faltan.length && !negativo, esperadoCajon };
}

// Conteo de billetes y monedas: { "50": 3, "20": 7, … } → total en euros
export const BILLETES = [500, 200, 100, 50, 20, 10, 5];
export const MONEDAS = [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
export function totalBilletes(b = {}) {
  return r2([...BILLETES, ...MONEDAS].reduce((t, d) => t + d * Math.max(0, Math.floor(Number(b[String(d)]) || 0)), 0));
}

// Los movimientos de las cajas sin tickets, con la misma forma que los gastos de caja del TPV:
// así Gastos, Rentabilidad y Liquidación los cuentan con la misma regla (y un gasto enlazado a uno
// del CRM cuenta dentro de ese gasto, nunca dos veces). Las retiradas llevan la categoría «retirada» (no es gasto).
export function movsComoGastosCaja(movs = [], cajas = []) {
  const nombre = Object.fromEntries(cajas.map(c => [c.id, c.nombre]));
  return movs.map(m => ({
    id: m.id, eventId: m.eventoId, puntoId: null, cajaId: m.cajaId, cajaNombre: nombre[m.cajaId] || "Caja",
    tipo: "gasto", categoria: m.tipo === "retirada" ? "retirada" : (m.categoria || ""), importe: Number(m.importe || 0),
    concepto: m.concepto || (m.tipo === "retirada" ? "Retirada de efectivo" : "Gasto de caja"),
    crmGastoId: m.tipo === "gasto" ? (m.crmGastoId || null) : null, por: m.creadoPor || "", ts: m.creadoEn ? new Date(m.creadoEn).getTime() : 0,
    voided: !!m.anulado, closureId: null, synced: true, origen: "cajas",
  }));
}
export const esRetirada = (g) => g && g.categoria === "retirada";

// Cajas con tickets: lo que dicen las ventas y las Z del TPV de cada punto de venta
export function cajaTPV(punto, sales = [], closures = [], esInvitacion = () => false) {
  const v = sales.filter(s => s.puntoId === punto.id && !s.voided && !esInvitacion(s));
  const total = r2(v.reduce((t, s) => t + Number(s.price || 0), 0));
  const efectivo = r2(v.filter(s => s.pago === "efectivo").reduce((t, s) => t + Number(s.price || 0), 0));
  const tarjeta = r2(v.filter(s => s.pago === "tarjeta").reduce((t, s) => t + Number(s.price || 0), 0));
  const zs = closures.filter(c => c.puntoId === punto.id && !c.revertidoEn);
  const abiertas = v.filter(s => !s.closureId).length;
  const conContado = zs.filter(z => z.descuadre != null || (z.contado != null && z.esperado != null));
  const descuadre = conContado.length ? r2(conContado.reduce((t, z) => t + (z.descuadre != null ? Number(z.descuadre) : Number(z.contado) - Number(z.esperado)), 0)) : null;
  const gastos = r2(zs.reduce((t, z) => t + Number(z.gastos || 0), 0));
  return { punto, tickets: v.length, total, efectivo, tarjeta, otros: r2(total - efectivo - tarjeta), zetas: zs.length, abiertas, cerrada: zs.length > 0 && abiertas === 0, descuadre, gastos };
}

// Comprobación: lo que dicen las Cajas cerradas tiene que estar en Ingresos, al céntimo y sin duplicados
export function comprobarCajas(cajas = [], movs = [], ingresos = []) {
  const deCaja = ingresos.filter(i => i.origen === "caja");
  const problemas = [];
  let esperado = 0;
  cajas.forEach(c => {
    const refs = [refCaja(c.id, "efectivo"), refCaja(c.id, "tarjeta")];
    const filas = deCaja.filter(i => refs.includes(i.refExterna));
    if (c.estado !== "cerrada") {
      if (filas.length) problemas.push({ cajaId: c.id, t: `${c.nombre}: está abierta pero tiene ingresos en el CRM` });
      return;
    }
    const a = arqueoCaja(c, movs);
    esperado = r2(esperado + a.recaudado);
    [["efectivo", a.efectivo], ["tarjeta", a.tarjeta]].forEach(([m, debe]) => {
      const f = filas.filter(i => i.refExterna === refCaja(c.id, m));
      const hay = r2(f.reduce((t, i) => t + Number(i.importe || 0), 0));
      if (f.length > 1) problemas.push({ cajaId: c.id, t: `${c.nombre}: el ${m === "tarjeta" ? "datáfono" : "efectivo"} está apuntado ${f.length} veces` });
      else if (Math.abs(hay - debe) > 0.004) problemas.push({ cajaId: c.id, t: `${c.nombre}: en Ingresos hay ${hay.toFixed(2).replace(".", ",")} € de ${m === "tarjeta" ? "datáfono" : "efectivo"} y la caja dice ${debe.toFixed(2).replace(".", ",")} €` });
    });
  });
  const ids = new Set(cajas.map(c => c.id));
  deCaja.filter(i => !ids.has(String(i.refExterna || "").split(":")[1])).forEach(i => problemas.push({ cajaId: null, t: `«${i.concepto}» viene de una caja que ya no existe` }));
  const enIngresos = r2(deCaja.reduce((t, i) => t + Number(i.importe || 0), 0));
  return { ok: problemas.length === 0 && Math.abs(enIngresos - esperado) < 0.005, esperado, enIngresos, problemas };
}

// Resumen de la noche: todas las cajas juntas
export function resumenNoche({ cajas = [], movs = [], tpv = [] }) {
  const manual = cajas.map(c => ({ caja: c, a: arqueoCaja(c, movs) }));
  // Cajas con efectivo ya contado (cerradas o contadas): de ellas se sabe cuánto efectivo queda
  const conEfectivo = manual.filter(x => x.a.quedaEfectivo != null && (x.caja.estado === "cerrada" || x.caja.contadoEn));
  const cerr = manual.filter(x => x.caja.estado === "cerrada");
  const sum = (l, f) => r2(l.reduce((t, x) => t + f(x), 0));
  // Descuadre de una caja: con lo facturado si se sabe; si no, lo que quedaba al cerrar frente a lo que debía quedar
  const descs = [...cerr.map(x => x.a.descuadre != null ? x.a.descuadre : x.a.cuadreCaja).filter(d => d != null), ...tpv.filter(t => t.descuadre != null).map(t => t.descuadre)];
  return {
    sinTickets: { n: manual.length, cerradas: cerr.length, recaudado: sum(cerr, x => x.a.recaudado), efectivo: sum(cerr, x => x.a.efectivo), tarjeta: sum(cerr, x => x.a.tarjeta), gastos: sum(manual, x => x.a.gastos), retiradas: sum(manual, x => x.a.retiradas), beneficio: sum(cerr, x => x.a.beneficio),
      quedaEfectivo: conEfectivo.length ? sum(conEfectivo, x => x.a.quedaEfectivo) : null, cajasEfectivo: conEfectivo.length, fondo: sum(conEfectivo, x => x.a.fondo) },
    conTickets: { n: tpv.length, cerradas: tpv.filter(t => t.cerrada).length, recaudado: sum(tpv, t => t.total), efectivo: sum(tpv, t => t.efectivo), tarjeta: sum(tpv, t => t.tarjeta) },
    total: r2(sum(cerr, x => x.a.recaudado) + sum(tpv, t => t.total)),
    descuadre: descs.length ? r2(descs.reduce((t, d) => t + d, 0)) : null,
    abiertas: manual.length - cerr.length + tpv.filter(t => !t.cerrada && t.tickets > 0).length,
  };
}

// ¿Una caja sin tickets se llama igual que un punto del TPV con ventas? (probable doble apunte)
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export function choqueConTPV(nombre, puntosConVentas = []) {
  const n = norm(nombre);
  return n ? puntosConVentas.find(p => norm(p.name) === n) || null : null;
}
