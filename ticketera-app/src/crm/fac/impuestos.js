// ===================== CÁLCULO DE IMPUESTOS (sin base de datos) =====================
// Estimación de los modelos 303, 130, 202, 111 y 115 a partir de las facturas, de los eventos confirmados y de
// los importes apuntados a mano. Se suma en céntimos enteros para que el total cuadre siempre.
import { num } from "./calculo.js";
import { reglas, plazo } from "./reglasFiscales.js";

const c = (v) => { const x = num(v) * 100; return Math.sign(x) * Math.round(Math.abs(x) + 1e-7); };
const e = (v) => (v === 0 ? 0 : v / 100);
const pct = (cent, p) => Math.sign(cent) * Math.round(Math.abs(cent) * p / 100 + 1e-7);
const suma = (xs, f) => xs.reduce((t, x) => t + f(x), 0);

// ---------- En qué trimestre cuenta cada factura (lo usan cálculos, libros, ZIP y Drive) ----------
export const fechaFiscal = (f) => (f.tipo === "recibida" ? f.fecha_declaracion || f.fecha : f.fecha_operacion || f.fecha);
export function periodo(f) { const [a, m] = String(fechaFiscal(f) || "").split("-").map(Number); return { anio: a, tri: Math.floor((m - 1) / 3) + 1 }; }
export const enPeriodo = (f, anio, tri) => { const p = periodo(f); return p.anio === anio && (!tri || p.tri === tri); };
const cuenta = (f) => f.tipo === "recibida" || f.estado !== "borrador";
const anterior = (anio, tri) => (tri === 1 ? { anio: anio - 1, tri: 4 } : { anio, tri: tri - 1 });

// ---------- Un gasto: qué IVA se recupera y qué cuenta como gasto ----------
function partes(g) {
  const base = c(g.base), iva = c(g.cuota_iva), pIva = g.documento && g.documento !== "factura" ? 0 : num(g.iva_deducible ?? 100), pIrpf = num(g.irpf_deducible ?? 100);
  const autoIva = g.regimen === "ue" || g.regimen === "isp" ? pct(base, 21) : 0;
  const ivaDeducible = pct(iva + autoIva, pIva), coste = base + iva + autoIva - ivaDeducible;
  return { base, iva, autoIva, ivaDeducible, coste, gastoIrpf: pct(coste, pIrpf) };
}
export const partesGasto = (g) => Object.fromEntries(Object.entries(partes(g)).map(([k, v]) => [k, e(v)]));

// ---------- Pantalla «Trimestre»: solo facturas ----------
export function resumen(facturas, anio, tri) {
  const xs = facturas.filter(f => cuenta(f) && enPeriodo(f, anio, tri)), V = xs.filter(f => f.tipo === "emitida"), G = xs.filter(f => f.tipo === "recibida");
  return {
    ingresos: { base: e(suma(V, f => c(f.base))), iva: e(suma(V, f => c(f.cuota_iva))), retenciones: e(suma(V, f => c(f.cuota_irpf))), facturas: V },
    gastos: { base: e(suma(G, f => c(f.base))), iva: e(suma(G, f => c(f.cuota_iva))), ivaDeducible: e(suma(G, f => { const p = partes(f); return p.ivaDeducible - p.autoIva; })), retenciones: e(suma(G, f => c(f.cuota_irpf))), facturas: G },
  };
}

// Gastos de difícil justificación (estimación directa simplificada)
export function gastosAcumulados(ingresos, gastos, estimacion, anio) {
  const R = reglas(anio), neto = c(ingresos) - c(gastos);
  const dificil = R && estimacion !== "normal" && neto > 0 ? Math.min(pct(neto, R.dificil), R.dificilTope * 100) : 0;
  return { dificil: e(dificil), rendimiento: e(neto - dificil) };
}

const trimestreDe = (x, anio, tri) => x.trimestres.find(t => t.anio === anio && t.tri === tri) || { otros: {}, presentados: {} };
const cas = (n, t, v, x = {}) => ({ n, t, v: e(v), ...x });
const ent = (n, t, v, x = {}) => ({ n, t, v, unidades: true, ...x });

// ---------- 303 · IVA ----------
function modelo303(x) {
  const { anio, tri } = x, T = trimestreDe(x, anio, tri), O = T.otros || {}, avisos = [], faltas = [];
  const V = x.facturas.filter(f => f.tipo === "emitida" && cuenta(f) && enPeriodo(f, anio, tri)), G = x.facturas.filter(f => f.tipo === "recibida" && enPeriodo(f, anio, tri));
  const evs = x.eventos.filter(v => v.anio === anio && v.tri === tri), listos = evs.filter(v => v.estado === "listo");
  const dev = {}; const mete = (tipo, base, iva) => { const d = dev[tipo] ||= { base: 0, iva: 0 }; d.base += base; d.iva += iva; };
  let rb = 0, ri = 0;
  V.forEach(f => { if (f.rectificativa) { rb += c(f.base); ri += c(f.cuota_iva); } else (f.desglose?.length ? f.desglose : [{ tipo: 0, base: f.base, cuota: 0 }]).forEach(d => mete(num(d.tipo), c(d.base), c(d.cuota))); });
  listos.forEach(v => v.ventas.forEach(d => mete(num(d.pct), c(d.base), c(d.iva))));
  const gp = G.map(g => ({ g, p: partes(g) })), ue = gp.filter(y => y.g.regimen === "ue"), isp = gp.filter(y => y.g.regimen === "isp"), nac = gp.filter(y => y.g.regimen !== "ue");
  const conDeduccion = nac.filter(y => y.p.ivaDeducible !== 0);
  const d = (t) => dev[t] || { base: 0, iva: 0 }, idsV = (t) => V.filter(f => !f.rectificativa && (f.desglose || []).some(q => num(q.tipo) === t)).map(f => f.id), evV = (t) => listos.filter(v => v.ventas.some(q => num(q.pct) === t)).map(v => v.id);
  const ob = c(O.iva_rep_base), oi = c(O.iva_rep), os = c(O.iva_sop), sb = c(O.iva_sop_base);
  const ueB = suma(ue, y => y.p.base), ueI = suma(ue, y => y.p.autoIva), ispB = suma(isp, y => y.p.base), ispI = suma(isp, y => y.p.autoIva);
  const devengado = d(4).iva + d(10).iva + d(21).iva + ueI + ispI + ri + oi;
  const evGb = suma(listos, v => suma(v.gastos, q => c(q.base))), evGi = suma(listos, v => suma(v.gastos, q => c(q.iva)));
  const sopB = suma(conDeduccion, y => pct(y.p.base, num(y.g.iva_deducible ?? 100))) + evGb + sb, sopI = suma(conDeduccion, y => y.p.ivaDeducible) + evGi + os;
  const ueD = suma(ue, y => y.p.ivaDeducible), deducible = sopI + ueD, res = devengado - deducible;
  // Lo pendiente de compensar: solo lo presentado en el trimestre anterior o lo apuntado a mano
  const p = anterior(anio, tri), ant = trimestreDe(x, p.anio, p.tri).presentados?.["303"];
  if (!ant && !x.sinCadena) { const m = modelo303({ ...x, ...p, sinCadena: true }); if (m.compensar > 0) avisos.push("El trimestre anterior sale a compensar. Márcalo como presentado para restarlo aquí."); }
  const pendiente = (ant && !ant.devolucion ? c(ant.compensar) : 0) + c(O.iva_compensar), aplicado = Math.min(pendiente, Math.max(0, res)), final = res - aplicado;
  const sinTipo = Object.keys(dev).map(Number).filter(t => ![0, 4, 10, 21].includes(t));
  if (sinTipo.length) faltas.push(`Hay ventas con un IVA poco habitual (${sinTipo.join(", ")} %): revísalo con la gestoría`);
  if (d(0).base) avisos.push("Hay ventas sin IVA. La gestoría debe indicar en qué casilla van según el motivo.");
  if (ueB) avisos.push("Hay compras a empresas de la UE: puede hacer falta el modelo 349.");
  const porRevisar = evs.filter(v => v.estado === "revisar"); if (porRevisar.length) faltas.push(porRevisar.length === 1 ? "1 evento por revisar" : `${porRevisar.length} eventos por revisar`);
  const linea = (t, a, b, m) => [cas(a, `Ventas al ${t} % · base`, d(t).base, { ids: idsV(t), eventos: evV(t) }), ent(b, `Tipo`, t, { oculta: true }), cas(m, `Ventas al ${t} % · IVA`, d(t).iva, { ids: idsV(t), eventos: evV(t) })];
  return {
    k: "303", t: "IVA", avisos, faltas, pagar: e(Math.max(0, final)), compensar: e(pendiente - aplicado + Math.max(0, -res)), calculado: e(final),
    casillas: [...linea(4, "01", "02", "03"), ...linea(10, "04", "05", "06"), ...linea(21, "07", "08", "09"),
      cas("10", "Compras a la UE · base", ueB, { ids: ue.map(y => y.g.id) }), cas("11", "Compras a la UE · IVA", ueI, { ids: ue.map(y => y.g.id) }),
      cas("12", "Otras compras con IVA a tu cargo · base", ispB, { ids: isp.map(y => y.g.id) }), cas("13", "Otras compras con IVA a tu cargo · IVA", ispI, { ids: isp.map(y => y.g.id) }),
      cas("14", "Facturas rectificativas · base", rb, { ids: V.filter(f => f.rectificativa).map(f => f.id) }), cas("15", "Facturas rectificativas · IVA", ri, { ids: V.filter(f => f.rectificativa).map(f => f.id) }),
      ...(ob || oi ? [cas("", "Otros importes apuntados · base", ob), cas("", "Otros importes apuntados · IVA", oi)] : []),
      cas("27", "Total IVA de las ventas", devengado, { total: true }),
      cas("28", "Gastos con IVA deducible · base", sopB, { ids: conDeduccion.map(y => y.g.id), eventos: listos.filter(v => v.gastos.length).map(v => v.id) }), cas("29", "Gastos con IVA deducible · IVA", sopI, { ids: conDeduccion.map(y => y.g.id), eventos: listos.filter(v => v.gastos.length).map(v => v.id) }),
      cas("36", "Compras a la UE deducibles · base", suma(ue, y => pct(y.p.base, y.p.ivaDeducible ? num(y.g.iva_deducible ?? 100) : 0)), { ids: ue.map(y => y.g.id) }), cas("37", "Compras a la UE deducibles · IVA", ueD, { ids: ue.map(y => y.g.id) }),
      cas("45", "Total IVA deducible", deducible, { total: true }), cas("46", "Resultado del trimestre", res, { total: true }),
      cas("110", "Pendiente de compensar de antes", pendiente), cas("78", "Se compensa ahora", aplicado), cas("87", "Queda para más adelante", pendiente - aplicado),
      cas("71", "Resultado", final, { total: true })],
  };
}

// ---------- 130 · IRPF de autónomos (acumulado del año) ----------
function modelo130(x) {
  const { anio, tri, ajustes = {} } = x, R = reglas(anio), hasta = (y) => y.anio === anio && y.tri <= tri;
  const F = x.facturas.filter(f => cuenta(f) && hasta(periodo(f))), V = F.filter(f => f.tipo === "emitida"), G = F.filter(f => f.tipo === "recibida");
  const evs = x.eventos.filter(hasta), listos = evs.filter(v => v.estado === "listo"), O = x.trimestres.filter(hasta).map(t => t.otros || {});
  const ing = suma(V, f => c(f.base)) + suma(listos, v => suma(v.ventas, q => c(q.base))) + suma(O, o => c(o.ingresos));
  const gas = suma(G, g => partes(g).gastoIrpf) + suma(listos, v => suma(v.gastos, q => c(q.base))) + suma(O, o => c(o.gastos));
  const { dificil } = gastosAcumulados(e(ing), e(gas), ajustes.estimacion, anio), dj = c(dificil), neto = ing - gas - dj;
  const tipo = R.pct130Reducido && ajustes.cifra_menor_250 ? R.pct130Reducido : R.pct130, cuota = pct(Math.max(0, neto), tipo);
  const ret = suma(V, f => c(f.cuota_irpf)) + suma(O, o => c(o.ret_soportadas));
  let pagos = suma(O, o => c(o.pagos_130)), estimado = false;
  for (let q = 1; q < tri; q++) { const pr = trimestreDe(x, anio, q).presentados?.["130"]; if (pr) pagos += c(pr.importe); else { const v = c(modelo130({ ...x, tri: q }).pagar); pagos += v; if (v) estimado = true; } }
  const final = Math.max(0, cuota - pagos - ret), avisos = [], faltas = [];
  if (estimado) avisos.push("Los pagos anteriores son estimados: marca esos trimestres como presentados para usar lo que pagaste.");
  const conRet = suma(V.filter(f => c(f.cuota_irpf) > 0), f => c(f.base)); if (ing > 0 && conRet >= ing * .7) avisos.push("Al menos el 70 % de lo facturado lleva retención. Consulta si estás exento de presentar este modelo.");
  const rev = evs.filter(v => v.estado === "revisar"); if (rev.length) faltas.push(rev.length === 1 ? "1 evento por revisar" : `${rev.length} eventos por revisar`);
  return { k: "130", t: "IRPF propio", avisos, faltas, pagar: e(final), calculado: e(final), casillas: [
    cas("01", "Ingresos desde enero", ing, { ids: V.map(f => f.id), eventos: listos.map(v => v.id) }),
    cas("02", "Gastos desde enero", gas + dj, { ids: G.filter(g => partes(g).gastoIrpf).map(g => g.id), eventos: listos.filter(v => v.gastos.length).map(v => v.id), nota: dj ? `Incluye ${e(dj).toFixed(2).replace(".", ",")} € de gastos de difícil justificación` : "" }),
    cas("03", "Rendimiento", neto, { total: true }), cas("04", `${tipo} % del rendimiento`, cuota), cas("05", "Pagos de trimestres anteriores", pagos), cas("06", "Retenciones que te han hecho", ret, { ids: V.filter(f => c(f.cuota_irpf)).map(f => f.id) }),
    cas("19", "Resultado", final, { total: true })] };
}

// ---------- 202 · pago a cuenta de sociedades ----------
function modelo202(x) {
  const T = trimestreDe(x, x.anio, x.tri), aj = x.ajustes || {}, R = reglas(x.anio), faltas = [];
  const porGestoria = aj.modo_202 === "gestoria"; let base = 0, final;
  if (porGestoria) { final = c(T.importe_202); if (T.importe_202 == null) faltas.push("Falta el importe que calcule la gestoría"); }
  else { base = c(aj.base_202); final = pct(base, R.pct202); if (aj.base_202 == null) faltas.push("Falta la cuota del último Impuesto sobre Sociedades (en Ajustes)"); }
  return { k: "202", t: "Pago a cuenta de Sociedades", avisos: [], faltas, pagar: e(final), calculado: e(final), manual: porGestoria, casillas: porGestoria ? [cas("", "Importe calculado por la gestoría", final, { total: true })]
    : [cas("01", "Cuota del último impuesto, menos deducciones y retenciones", base), cas("03", `${R.pct202} % a ingresar`, final, { total: true })] };
}

// ---------- 111 y 115 · retenciones que tú practicas ----------
const modeloRet = (g) => g.modelo_retencion || (g.categoria === "Alquiler" ? "115" : "111");
function retenciones(x, k) {
  const O = trimestreDe(x, x.anio, x.tri).otros || {};
  const G = x.facturas.filter(g => g.tipo === "recibida" && enPeriodo(g, x.anio, x.tri) && c(g.cuota_irpf) && modeloRet(g) === k), ids = G.map(g => g.id);
  const quien = new Set(G.map(g => g.contacto?.nif || g.contacto?.nombre || g.id)).size, base = suma(G, g => c(g.base)), ret = suma(G, g => c(g.cuota_irpf));
  const faltas = G.some(g => !g.contacto?.nif) ? ["Falta el NIF de algún proveedor"] : [];
  if (k === "115") return { k, t: "Retenciones de alquiler", avisos: [], faltas, pagar: e(Math.max(0, ret)), calculado: e(ret), casillas: [ent("01", "Número de arrendadores", quien, { ids }), cas("02", "Base de los alquileres", base, { ids }), cas("03", "Retenciones", ret, { ids, total: true })] };
  const nr = c(O.nominas_ret), total = ret + nr;
  return { k, t: "Retenciones a profesionales y nóminas", avisos: [], faltas, pagar: e(Math.max(0, total)), calculado: e(total), casillas: [
    ent("01", "Trabajadores", num(O.nominas_perceptores)), cas("02", "Nóminas · importe", c(O.nominas_base)), cas("03", "Nóminas · retenciones", nr),
    ent("07", "Profesionales", quien, { ids }), cas("08", "Profesionales · importe", base, { ids }), cas("09", "Profesionales · retenciones", ret, { ids }), cas("30", "Resultado", total, { total: true })] };
}

// x: { facturas, trimestres, eventos, emisor, ajustes, anio, tri }. Devuelve null si no hay reglas para ese año.
export function modelos(x) {
  if (!reglas(x.anio)) return null;
  const y = { trimestres: [], eventos: [], facturas: [], ...x, ajustes: x.ajustes || {} }, T = trimestreDe(y, y.anio, y.tri), autonomo = y.emisor?.tipo === "autonomo";
  const L = [modelo303(y)];
  if (autonomo && !y.ajustes.sin_130) L.push(modelo130(y));
  if (!autonomo && y.ajustes.modo_202 !== "no" && y.tri !== 2) L.push(modelo202(y));
  ["111", "115"].forEach(k => { const m = retenciones(y, k); if (m.casillas.some(q => q.v) || T.presentados?.[k]) L.push(m); });
  return L.map(m => { const p = T.presentados?.[m.k]; return { ...m, plazo: plazo(m.k, y.anio, y.tri), presentado: p || null, estado: p ? "presentado" : m.faltas.length ? "falta" : "listo", cambiado: !!p && p.calculado != null && c(p.calculado) !== c(m.calculado) }; });
}
export const reserva = (ms) => e(suma(ms || [], m => c(m.presentado ? m.presentado.importe : m.pagar)));

// ---------- NIF, NIE y CIF: letra o dígito de control ----------
export function validarNif(v) {
  const s = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), L = "TRWAGMYFPDXBNJZSQVHLCKE";
  if (/^\d{8}[A-Z]$/.test(s)) return L[+s.slice(0, 8) % 23] === s[8];
  if (/^[XYZ]\d{7}[A-Z]$/.test(s)) return L[+("XYZ".indexOf(s[0]) + s.slice(1, 8)) % 23] === s[8];
  if (/^[KLM]\d{7}[A-Z]$/.test(s)) return L[+s.slice(1, 8) % 23] === s[8] || cif(s);
  return /^[A-HJNPQRSUVW]\d{7}[0-9A-J]$/.test(s) && cif(s);
}
function cif(s) {
  const d = [...s.slice(1, 8)].map(Number), t = d.reduce((a, x, i) => a + (i % 2 ? x : Math.floor(x * 2 / 10) + (x * 2) % 10), 0), k = (10 - t % 10) % 10;
  if (/[ABEH]/.test(s[0])) return s[8] === String(k);
  if (/[KLMNPQRSW]/.test(s[0])) return s[8] === "JABCDEFGHI"[k];
  return s[8] === String(k) || s[8] === "JABCDEFGHI"[k];
}
