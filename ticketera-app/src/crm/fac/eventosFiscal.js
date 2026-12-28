// ===================== IMPUESTOS · LOS EVENTOS =====================
// Ventas cobradas y gastos con factura de cada evento, con el IVA de Ajustes › Comisiones e IVA (mismo cálculo que el Panel).
// Nada se suma hasta que se revisa: lo que ya está en Facturación contaría dos veces.
import { fiscalEvento, ivaGasto, ivaDe } from "../fiscal.js";
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

// eventos: [{ id, name, fecha, puntos:[{id,name}], style }] · ventas: [{ evento_id, punto_id, total }]
export function eventosFiscales({ eventos = [], ventas = [], ingresos = [], gastos = [], fuentes = {}, ajustes = {}, senales = {}, decisiones = {} }) {
  return eventos.filter(ev => ev.fecha).map(ev => {
    const sales = ventas.filter(v => v.evento_id === ev.id).map(v => ({ eventId: ev.id, puntoId: v.punto_id, price: Number(v.total) || 0, pago: "" }));
    const F = fiscalEvento({ ev: { ...ev, puntos: ev.puntos || [] }, sales, ingresos: ingresos.filter(i => i.eventoId === ev.id), gastos: [], fuentes, ajustes, senales: senales[ev.id] || 0 });
    const grupos = F.iva.ventas.map(v => ({ k: v.k, t: v.t, total: v.total, pct: v.pct, base: r2(v.total - v.iva), iva: v.iva }));
    // Solo gastos con importe real y con factura: lo previsto no se declara
    const gs = gastos.filter(g => g.eventoId === ev.id && g.real != null && Number(g.real) !== 0 && ivaGasto(g).factura).map(g => { const p = ivaGasto(g).pct, iva = ivaDe(g.real, p); return { id: g.id, concepto: g.concepto || g.categoria, categoria: g.categoria, proveedor: g.proveedor || "", fecha: g.fecha || ev.fecha, total: r2(g.real), pct: p, iva, base: r2(g.real - iva), archivoPath: g.archivoPath || null }; });
    const [a, m] = ev.fecha.split("-").map(Number);
    return aplicarDecision({ id: ev.id, nombre: ev.name, fecha: ev.fecha, anio: a, tri: Math.floor((m - 1) / 3) + 1, grupos, gastosTodos: gs }, decisiones[ev.id]);
  }).filter(v => v.grupos.length || v.gastosTodos.length).sort((x, y) => x.fecha.localeCompare(y.fecha));
}

// decision: { grupos: { barra: true, entradas: false }, fuera: [ids de gastos que ya están en Facturación] }
// Si después aparece un tipo de venta o un gasto nuevo, el evento vuelve a «por revisar».
export function aplicarDecision(v, d) {
  const visto = new Set(d?.vistos || []);
  const completo = !!d && v.grupos.every(g => typeof d.grupos?.[g.k] === "boolean") && v.gastosTodos.every(g => visto.has(g.id));
  const fuera = new Set(d?.fuera || []);
  return { ...v, decision: d || null, estado: completo ? "listo" : "revisar", ventas: completo ? v.grupos.filter(g => d.grupos[g.k]) : [], gastos: completo ? v.gastosTodos.filter(g => !fuera.has(g.id)) : [] };
}

// ¿Este gasto del evento parece estar ya en Facturación? Mismo total y fechas a menos de 31 días.
export function parecido(g, facturas) {
  return facturas.find(f => f.tipo === "recibida" && Math.abs((Number(f.base) || 0) + (Number(f.cuota_iva) || 0) - g.total) < 0.02 && Math.abs(new Date(f.fecha) - new Date(g.fecha)) <= 31 * 864e5) || null;
}
