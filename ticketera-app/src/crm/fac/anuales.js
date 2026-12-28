// ===================== RESÚMENES ANUALES: 390, 190, 180 y 347 =====================
// Salen de las mismas facturas y de los mismos trimestres que los modelos, para que coincidan con lo presentado.
import { num } from "./calculo.js";
import { fechaFiscal, modelos, periodo, validarNif } from "./impuestos.js";
import { plazo } from "./reglasFiscales.js";
const c = (v) => { const x = num(v) * 100; return Math.sign(x) * Math.round(Math.abs(x) + 1e-7); };
const suma = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
const limpio = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const quienEs = (f) => limpio(f.contacto?.nif) || limpio(f.contacto?.nombre) || f.id;
export const MINIMO_347 = 3005.06;

const PROVINCIAS = ["", "araba alava", "albacete", "alicante alacant", "almeria", "avila", "badajoz", "illes balears islas baleares mallorca", "barcelona", "burgos", "caceres", "cadiz", "castellon castello", "ciudad real", "cordoba", "a coruna la coruna", "cuenca", "girona gerona", "granada", "guadalajara", "gipuzkoa guipuzcoa", "huelva", "huesca", "jaen", "leon", "lleida lerida", "la rioja", "lugo", "madrid", "malaga", "murcia", "navarra", "ourense orense", "asturias", "palencia", "las palmas", "pontevedra", "salamanca", "santa cruz de tenerife", "cantabria", "segovia", "sevilla", "soria", "tarragona", "teruel", "toledo", "valencia", "valladolid", "bizkaia vizcaya", "zamora", "zaragoza", "ceuta", "melilla"];
const llano = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").trim();
export function provincia(ct = {}) {
  const cp = String(ct.cp || "").trim(); if (/^\d{5}$/.test(cp) && +cp.slice(0, 2) >= 1 && +cp.slice(0, 2) <= 52) return cp.slice(0, 2);
  const p = llano(ct.provincia); if (p.length < 4) return null;
  const i = PROVINCIAS.findIndex(x => x && (x === p || ` ${x} `.includes(` ${p} `))); return i > 0 ? String(i).padStart(2, "0") : null;
}
const espanol = (ct) => !ct?.pais || llano(ct.pais) === "espana" || ct.pais === "ES";

// ---------- 347: por persona y tipo de operación, con el IVA incluido ----------
export function operaciones347(facturas, anio) {
  const g = new Map(), avisos = new Set(), fuera = { retencion: 0, ue: 0, sinNif: 0, extranjero: 0 };
  facturas.filter(f => (f.tipo === "recibida" || f.estado !== "borrador") && periodo(f).anio === anio).forEach(f => {
    const gasto = f.tipo === "recibida";
    if (gasto && f.regimen === "ue") { fuera.ue++; return; }                      // van en el 349
    if (gasto && c(f.cuota_irpf)) { fuera.retencion++; return; }                  // ya van en el 190 o en el 180
    if (gasto && f.documento && f.documento !== "factura") return;
    if (["Nóminas y Seguridad Social", "Cuota de autónomos"].includes(f.categoria)) return;
    if (!limpio(f.contacto?.nif)) { fuera.sinNif++; return; }
    if (!espanol(f.contacto)) { fuera.extranjero++; return; }
    if (!gasto && c(f.cuota_irpf)) avisos.add("Hay ventas con retención. Confirma con la gestoría si deben ir en el 347.");
    const isp = gasto && f.regimen === "isp", k = `${limpio(f.contacto.nif)}|${gasto ? "A" : "B"}|${isp}`;
    const x = g.get(k) || { nif: limpio(f.contacto.nif), clave: gasto ? "A" : "B", isp, cent: [0, 0, 0, 0], ids: [], ct: null, ult: "" };
    x.cent[periodo(f).tri - 1] += c(f.base) + c(f.cuota_iva); x.ids.push(f.id);
    if (!x.ct || fechaFiscal(f) >= x.ult) { x.ct = f.contacto; x.ult = fechaFiscal(f); }
    g.set(k, x);
  });
  const filas = [...g.values()].map(x => { const total = suma(x.cent, v => v), prov = provincia(x.ct); return { nif: x.nif, nombre: x.ct.nombre || "", clave: x.clave, isp: x.isp, provincia: prov, total: total / 100, tris: x.cent.map(v => v / 100), ids: x.ids,
    faltas: [!validarNif(x.nif) && "El NIF no parece válido", !prov && "Falta el código postal o la provincia"].filter(Boolean) }; })
    .filter(x => Math.abs(x.total) > MINIMO_347).sort((a, b) => a.clave.localeCompare(b.clave) || b.total - a.total);
  if (fuera.sinNif) avisos.add(fuera.sinNif === 1 ? "Hay 1 factura sin NIF que no se puede incluir." : `Hay ${fuera.sinNif} facturas sin NIF que no se pueden incluir.`);
  if (fuera.extranjero) avisos.add("Las operaciones con personas o empresas de fuera de España no se incluyen: revísalas con la gestoría.");
  return { filas, avisos: [...avisos] };
}

// ---------- 190 y 180: por perceptor ----------
function perceptores(facturas, anio, k) {
  const g = new Map(), de = (f) => f.modelo_retencion || (f.categoria === "Alquiler" ? "115" : "111");
  facturas.filter(f => f.tipo === "recibida" && c(f.cuota_irpf) && periodo(f).anio === anio && de(f) === k).forEach(f => {
    const x = g.get(quienEs(f)) || { nif: limpio(f.contacto?.nif), nombre: f.contacto?.nombre || "Sin nombre", b: 0, r: 0, ids: [] };
    x.b += c(f.base); x.r += c(f.cuota_irpf); x.ids.push(f.id); g.set(quienEs(f), x);
  });
  return [...g.values()].map(x => ({ nif: x.nif, nombre: x.nombre, base: x.b / 100, retencion: x.r / 100, ids: x.ids, faltas: validarNif(x.nif) ? [] : [x.nif ? "El NIF no parece válido" : "Falta el NIF"] })).sort((a, b) => b.base - a.base);
}

// x: lo mismo que modelos(), sin trimestre
export function anuales(x) {
  const Q = [1, 2, 3, 4].map(tri => modelos({ ...x, tri })); if (!Q[0]) return null;
  const de = (k) => Q.map(ms => ms.find(m => m.k === k)), T = de("303"), v = (n, i) => c(T[i].casillas.find(q => q.n === n)?.v), s = (n) => [0, 1, 2, 3].reduce((t, i) => t + v(n, i), 0);
  const O = x.trimestres?.filter(t => t.anio === x.anio) || [], cas = (n, t, cent, m = {}) => ({ n, t, v: cent === 0 ? 0 : cent / 100, ...m });
  const otros = suma(O, t => c(t.otros?.iva_rep)), res = T.map((m, i) => (m.presentado ? c(m.presentado.importe) : c(m.pagar))), ult = T[3], fin = ult.presentado || ult;
  const sinPresentar = T.map((m, i) => (m.presentado ? 0 : i + 1)).filter(Boolean), porRevisar = [...new Set(T.flatMap(m => m.faltas))];
  const cero = suma(x.facturas.filter(f => f.tipo === "emitida" && f.estado !== "borrador" && !f.rectificativa && periodo(f).anio === x.anio), f => suma((f.desglose || []).filter(d => !num(d.tipo)), d => c(d.base)));
  const vol = s("01") + s("04") + s("07") + s("14") + suma(O, t => c(t.otros?.iva_rep_base));
  const m390 = { k: "390", t: "Resumen anual del IVA", casillas: [
    cas("01", "Ventas al 4 % · base", s("01")), cas("02", "Ventas al 4 % · IVA", s("03")), cas("03", "Ventas al 10 % · base", s("04")), cas("04", "Ventas al 10 % · IVA", s("06")), cas("05", "Ventas al 21 % · base", s("07")), cas("06", "Ventas al 21 % · IVA", s("09")),
    cas("", "Compras a la UE · base", s("10")), cas("", "Compras a la UE · IVA", s("11")), cas("27", "Otras compras con IVA a tu cargo · base", s("12")), cas("28", "Otras compras con IVA a tu cargo · IVA", s("13")), cas("29", "Facturas rectificativas · base", s("14")), cas("30", "Facturas rectificativas · IVA", s("15")),
    ...(otros ? [cas("", "Otras ventas apuntadas · IVA", otros)] : []), cas("47", "Total IVA de las ventas", s("27"), { total: true }),
    cas("48", "Gastos corrientes · base", s("28")), cas("49", "Gastos corrientes · IVA deducible", s("29")), cas("", "Compras a la UE deducibles · IVA", s("37")), cas("64", "Total IVA deducible", s("45"), { total: true }), cas("65", "Resultado del año", s("46"), { total: true }),
    cas("85", "Pendiente de compensar del año anterior", v("110", 0)), cas("95", "Total pagado en los trimestres", suma(res, r => r)), cas(fin.devolucion ? "98" : "97", fin.devolucion ? "A devolver en el 4.º trimestre" : "A compensar en el 4.º trimestre", c(fin.compensar)),
    cas("99", "Ventas en régimen general", vol), ...(cero ? [cas("", "Ventas sin IVA (la casilla depende del motivo)", cero)] : []), cas("108", "Total de ventas del año", vol + cero, { total: true })],
    avisos: [sinPresentar.length && `Sin marcar como presentado: ${sinPresentar.map(q => `${q}T`).join(", ")}. El importe pagado es estimado.`, ...porRevisar, s("10") && "Las compras a la UE van en casillas distintas según el tipo de IVA y de compra.", "En Hacienda el IVA de los gastos se desglosa por tipos: el detalle está en el Libro de gastos del paquete para la gestoría."].filter(Boolean) };
  const nom = { base: suma(O, t => c(t.otros?.nominas_base)), ret: suma(O, t => c(t.otros?.nominas_ret)) };
  const P190 = perceptores(x.facturas, x.anio, "111"), P180 = perceptores(x.facturas, x.anio, "115"), op = operaciones347(x.facturas, x.anio);
  const lista = (k, t, filas, extra, avisos) => ({ k, t, filas, casillas: [cas("", "Personas o empresas", filas.length * 100, { unidades: true }), cas("", "Importe", suma(filas, f => c(f.base))), cas("", "Retenciones", suma(filas, f => c(f.retencion)), { total: true }), ...extra], avisos });
  return [m390,
    ...(P190.length || nom.ret || nom.base ? [lista("190", "Resumen anual de retenciones", P190, nom.base || nom.ret ? [cas("", "Nóminas · importe", nom.base), cas("", "Nóminas · retenciones", nom.ret)] : [], [(nom.base || nom.ret) && "Las nóminas se declaran trabajador por trabajador: ese detalle lo tiene quien prepara las nóminas.", "Los profesionales van con la clave G (subclave 01, o 03 si la retención es del 7 %)."].filter(Boolean))] : []),
    ...(P180.length ? [lista("180", "Resumen anual de alquileres", P180, [], ["Hacienda pide además la referencia catastral y la dirección de cada local."])] : []),
    { k: "347", t: "Operaciones con clientes y proveedores", filas: op.filas, casillas: [cas("", "Personas o empresas", op.filas.length * 100, { unidades: true }), cas("", "Importe total", suma(op.filas, f => c(f.total)), { total: true })], avisos: [...op.avisos, "Solo figuran quienes superan 3.005,06 € al año, con IVA.", "No incluye los cobros en efectivo de más de 6.000 € ni los alquileres de locales sin retención, que se marcan aparte."] },
  ].map(m => ({ ...m, plazo: plazo(m.k, x.anio) }));
}
