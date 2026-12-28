// ===================== CONTABILIDAD DE GESTIÓN =====================
// Los asientos no se guardan: se calculan cada vez desde facturas, eventos revisados, banco e impuestos presentados,
// así que nunca se desajustan de ellos. Solo se guardan los que se escriben a mano y los saldos iniciales.
// Todo en céntimos enteros. En cada apunte, positivo es «debe» y negativo es «haber».
import { num } from "./calculo.js";
import { partesGasto, periodo } from "./impuestos.js";
const c = (v) => { const x = num(v) * 100; return Math.sign(x) * Math.round(Math.abs(x) + 1e-7); };
const suma = (xs, f) => xs.reduce((t, x) => t + f(x), 0);

// Plan General de Contabilidad: solo las cuentas de uso habitual
export const CUENTAS = { 100: "Capital social", 102: "Capital", 112: "Reserva legal", 113: "Reservas voluntarias", 120: "Remanente", 121: "Resultados negativos de años anteriores", 129: "Resultado del ejercicio", 170: "Préstamos a largo plazo", 206: "Aplicaciones informáticas", 213: "Maquinaria", 214: "Utillaje", 215: "Otras instalaciones", 216: "Mobiliario", 217: "Equipos informáticos", 218: "Vehículos", 219: "Otro inmovilizado", 280: "Amortización acumulada (intangible)", 281: "Amortización acumulada (material)", 300: "Mercaderías",
  400: "Proveedores", 410: "Acreedores por servicios", 430: "Clientes", 440: "Deudores", 465: "Sueldos pendientes de pago", 4700: "Hacienda, IVA a compensar o devolver", 4709: "Hacienda, devolución de impuestos", 472: "IVA soportado", 473: "Retenciones y pagos a cuenta", 4750: "Hacienda, impuestos por pagar", 4751: "Hacienda, retenciones practicadas", 4752: "Hacienda, Impuesto sobre Sociedades", 476: "Seguridad Social por pagar", 477: "IVA repercutido",
  520: "Préstamos a corto plazo", 550: "Titular del negocio", 551: "Cuenta con socios", 555: "Pendiente de aclarar", 565: "Fianzas entregadas", 570: "Caja y cobros de eventos", 572: "Bancos", 5729: "Traspasos entre cuentas",
  600: "Compras", 607: "Trabajos de otras empresas", 610: "Variación de existencias", 621: "Alquileres", 622: "Reparaciones", 623: "Servicios profesionales", 624: "Transportes", 625: "Seguros", 626: "Servicios bancarios", 627: "Publicidad y marketing", 628: "Suministros", 629: "Otros servicios", 630: "Impuesto sobre beneficios", 631: "Otros tributos", 640: "Sueldos y salarios", 642: "Seguridad Social", 649: "Otros gastos de personal", 662: "Intereses de deudas", 669: "Otros gastos financieros", 678: "Gastos excepcionales", 681: "Amortización (material)", 680: "Amortización (intangible)", 700: "Ventas de eventos", 705: "Prestación de servicios", 740: "Subvenciones", 752: "Ingresos por alquileres", 759: "Otros ingresos", 769: "Ingresos financieros", 778: "Ingresos excepcionales" };
export const nombreDe = (k) => { let s = String(k); while (s.length > 2 && !CUENTAS[s]) s = s.slice(0, -1); return CUENTAS[s] || "Otra cuenta"; };

const GASTO = { "Proveedores y compras": 600, Alquiler: 621, "Sonido e iluminación": 607, "Artistas y DJ": 607, Personal: 640, "Publicidad y marketing": 627, Transporte: 624, Suministros: 628, "Software y suscripciones": 629, "Gestoría y asesoría": 623, Seguros: 625, "Bancos y comisiones": 626, "Cuota de autónomos": 642, "Nóminas y Seguridad Social": 640, Otros: 629 };
const PISTA = [[/artist|dj|sonido|luces|ilumin|escenario|seguridad|limpieza|montaje/, 607], [/bebid|compra|hielo|barra|comida|catering/, 600], [/alquil|recinto|sala|local/, 621], [/public|market|cartel|imprenta|redes/, 627], [/personal|camarer|sueldo/, 640], [/transp|gasolin|viaje|hotel/, 624], [/segur/, 625], [/luz|agua|suministr/, 628], [/licencia|tasa|permiso|sgae/, 631], [/gestor|abogad|asesor/, 623]];
export const cuentaGasto = (cat) => String(GASTO[cat] || PISTA.find(([r]) => r.test(String(cat || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()))?.[1] || 629);
const acreedor = (k) => (/^60/.test(k) ? "400" : "410");
const finTri = (a, t) => `${a}-${["03-31", "06-30", "09-30", "12-31"][t - 1]}`;
const TIPO_BANCO = { comision: "626", impuestos: "4750", seguridad_social: "642", nomina: "640", eventos: "570", efectivo: "570", traspaso: "5729", prestamo: "520" };

// x: { facturas, eventos, movimientos, conciliaciones, trimestres, manuales, emisor }
export function asientos(x) {
  const out = [], aut = x.emisor?.tipo === "autonomo", pon = (fecha, concepto, origen, ls) => { const l = ls.filter(([, v]) => v).map(([cuenta, v]) => ({ cuenta: String(cuenta), v })); if (l.length) out.push({ fecha, concepto, origen, lineas: l }); };
  const F = new Map(x.facturas.map(f => [f.id, f])), enl = new Map(), M = x.movimientos || [], iva = {}; const porTri = (a, t) => (iva[`${a}-${t}`] ||= { rep: 0, sop: 0 });
  (x.conciliaciones || []).forEach(k => enl.set(k.factura_id, (enl.get(k.factura_id) || 0) + c(k.importe)));
  const [b0, b1] = M.reduce(([a, b], m) => [m.fecha < a ? m.fecha : a, m.fecha > b ? m.fecha : b], ["9999", ""]);
  const cuentaDe = (f) => (f.tipo === "emitida" ? "430" : acreedor(cuentaGasto(f.categoria)));

  x.facturas.filter(f => f.tipo === "recibida" || f.estado !== "borrador").forEach(f => {
    const quien = f.contacto?.nombre || "Sin nombre", o = { t: "factura", id: f.id }, P = periodo(f), Q = porTri(P.anio, P.tri), fecha = f.tipo === "emitida" ? f.fecha_operacion || f.fecha : f.fecha, T = c(f.base) + c(f.cuota_iva) - c(f.cuota_irpf);
    if (f.tipo === "emitida") { Q.rep += c(f.cuota_iva); pon(fecha, `Factura ${f.codigo} · ${quien}`, o, [["430", T], ["473", c(f.cuota_irpf)], ["705", -c(f.base)], ["477", -c(f.cuota_iva)]]); }
    else { const p = partesGasto(f), k = cuentaGasto(f.categoria); Q.sop += c(p.ivaDeducible); Q.rep += c(p.autoIva); pon(fecha, `Gasto ${f.num_proveedor ? `${f.num_proveedor} · ` : ""}${quien}`, o, [[k, c(p.coste)], ["472", c(p.ivaDeducible)], ["477", -c(p.autoIva)], ["4751", -c(f.cuota_irpf)], [cuentaDe(f), -T]]); }
    // Marcada como pagada a mano: solo lo que no está emparejado con el banco. Si ya hay extracto de esas fechas,
    // el movimiento está importado sin emparejar: queda en «Pendiente de aclarar» para no contar el banco dos veces.
    const resto = f.estado === "pagada" ? Math.max(0, Math.abs(T) - (enl.get(f.id) || 0)) * Math.sign(T) : 0;
    if (resto) { const d = f.pagada_en || f.fecha, medio = f.forma_pago === "Efectivo" ? "570" : d >= b0 && d <= b1 ? "555" : "572", s = f.tipo === "emitida" ? 1 : -1; pon(d, `${s > 0 ? "Cobro" : "Pago"} · ${quien}`, o, [[medio, s * resto], [cuentaDe(f), -s * resto]]); }
  });
  (x.eventos || []).filter(v => v.estado === "listo").forEach(v => {
    const o = { t: "evento", id: v.id }, Q = porTri(v.anio, v.tri), b = suma(v.ventas, g => c(g.base)), i = suma(v.ventas, g => c(g.iva)); Q.rep += i;
    pon(v.fecha, `Ventas de ${v.nombre}`, o, [["570", b + i], ["700", -b], ["477", -i]]);
    v.gastos.forEach(g => { Q.sop += c(g.iva); pon(g.fecha || v.fecha, `${g.concepto} · ${v.nombre}`, o, [[cuentaGasto(g.categoria), c(g.base)], ["472", c(g.iva)], ["570", -c(g.base) - c(g.iva)]]); });
  });
  M.forEach(m => {
    const v = c(m.importe), xs = (x.conciliaciones || []).filter(k => k.movimiento_id === m.id && F.has(k.factura_id)), L = [["572", v]]; let r = v;
    xs.forEach(k => { const f = F.get(k.factura_id), s = c(k.importe) * Math.sign(num(f.total)) * (f.tipo === "emitida" ? 1 : -1); L.push([cuentaDe(f), -s]); r -= s; });
    L.push([m.tipo === "socios" ? (aut ? "550" : "551") : TIPO_BANCO[m.tipo] || "555", -r]); pon(m.fecha, m.concepto || "Movimiento del banco", { t: "banco", id: m.id }, L);
  });
  // Impuestos: solo los marcados como presentados, con el importe que se presentó de verdad
  const TR = [...(x.trimestres || [])].sort((a, b) => a.anio - b.anio || a.tri - b.tri), tr = (a, t) => TR.find(q => q.anio === a && q.tri === t);
  TR.forEach(t => Object.entries(t.presentados || {}).forEach(([k, p]) => {
    if (!p) return; const o = { t: "impuesto", id: k }, tit = `Modelo ${k} · ${t.tri}T ${t.anio}`, imp = c(p.importe), f = finTri(t.anio, t.tri);
    if (k === "303") {
      const Q = porTri(t.anio, t.tri), q = t.tri === 1 ? tr(t.anio - 1, 4) : tr(t.anio, t.tri - 1), ant = q?.presentados?.["303"], antes = (ant && !ant.devolucion ? c(ant.compensar) : 0) + c(t.otros?.iva_compensar), queda = c(p.compensar) - antes;
      pon(f, tit, o, [["477", Q.rep], ["472", -Q.sop], ["4700", queda], ["4750", -imp], ["555", -(Q.rep - Q.sop + queda - imp)]]);
    } else if (k === "111" || k === "115") pon(f, tit, o, [["4751", imp], ["4750", -imp]]);
    else if (k === "130") pon(p.fecha || f, tit, o, [["550", imp], ["4750", -imp]]);
    else if (k === "202") pon(p.fecha || f, tit, o, [["473", imp], ["4750", -imp]]);
  }));
  (x.manuales || []).forEach(m => pon(m.fecha, m.concepto || (m.tipo === "apertura" ? "Saldos iniciales" : "Asiento"), { t: m.tipo, id: m.id }, m.lineas.map(l => [l.cuenta, c(l.debe) - c(l.haber)])));
  return out.filter(a => a.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha) || (b.origen.t === "apertura") - (a.origen.t === "apertura"));
}

// Desde qué año hay que sumar: el de los últimos saldos iniciales o el primero con datos
export function anioInicial(x, anio) {
  const ap = (x.manuales || []).filter(m => m.tipo === "apertura" && +m.fecha.slice(0, 4) <= anio).map(m => +m.fecha.slice(0, 4));
  if (ap.length) return Math.max(...ap);
  const ys = [...x.facturas.filter(f => f.estado !== "borrador").flatMap(f => [f.fecha, f.pagada_en]), ...(x.movimientos || []).map(m => m.fecha), ...(x.manuales || []).map(m => m.fecha), ...(x.fechasEventos || [])].filter(Boolean).map(f => +f.slice(0, 4)).filter(y => y >= 2015);
  return Math.min(anio, ...ys);
}

export function informes(x, anio) {
  const ini = anioInicial(x, anio), hasta = `${anio}-12-31`, todos = asientos(x).filter(a => a.fecha >= `${ini}-01-01` && a.fecha <= hasta), diario = todos.filter(a => a.fecha >= `${anio}-01-01`).map((a, i) => ({ ...a, n: i + 1 }));
  const S = new Map(); let previos = 0; const fila = (k) => { if (!S.has(k)) S.set(k, { cuenta: k, nombre: nombreDe(k), antes: 0, debe: 0, haber: 0 }); return S.get(k); };
  todos.forEach(a => { const este = a.fecha >= `${anio}-01-01`; a.lineas.forEach(l => { const res = /^[67]/.test(l.cuenta); if (este) { const s = fila(l.cuenta); if (l.v > 0) s.debe += l.v; else s.haber -= l.v; } else if (res) previos -= l.v; else fila(l.cuenta).antes += l.v; }); });
  const saldos = [...S.values()].map(s => ({ ...s, saldo: s.antes + s.debe - s.haber })).sort((a, b) => a.cuenta.localeCompare(b.cuenta));
  const de = (r, sg) => saldos.filter(s => r.test(s.cuenta) && s.saldo).map(s => ({ cuenta: s.cuenta, t: s.nombre, v: sg * s.saldo })), tot = (xs) => suma(xs, q => q.v);
  const ingresos = de(/^7/, -1), gastos = de(/^6/, 1), resultado = tot(ingresos) - tot(gastos);
  const g = { activoFijo: de(/^2/, 1), existencias: de(/^3/, 1), corriente: [], dinero: de(/^57/, 1), patrimonio: de(x.emisor?.tipo === "autonomo" ? /^(1[0-3]|550)/ : /^1[0-3]/, -1), largo: de(/^1[4-9]/, -1), corto: [] };
  saldos.filter(s => /^[45]/.test(s.cuenta) && !/^57/.test(s.cuenta) && s.saldo && !(x.emisor?.tipo === "autonomo" && s.cuenta.startsWith("550"))).forEach(s => (s.saldo > 0 ? g.corriente : g.corto).push({ cuenta: s.cuenta, t: s.nombre, v: Math.abs(s.saldo) }));
  if (previos) g.patrimonio.push({ cuenta: "", t: "Resultados de años anteriores", v: previos }); g.patrimonio.push({ cuenta: "129", t: "Resultado del año", v: resultado });
  const activo = tot([...g.activoFijo, ...g.existencias, ...g.corriente, ...g.dinero]), pasivo = tot([...g.patrimonio, ...g.largo, ...g.corto]);
  const avisos = [], sal = (k) => S.get(k), dudas = todos.filter(a => a.lineas.some(l => l.cuenta === "555")).length;
  if (dudas && saldos.find(s => s.cuenta === "555")?.saldo) avisos.push("Hay movimientos del banco sin aclarar: están en «Pendiente de aclarar». Revísalos en Banco.");
  const caja = saldos.find(s => s.cuenta === "570"); if (caja?.saldo < 0) avisos.push("La caja sale en negativo: falta algún ingreso o algún gasto se pagó desde el banco.");
  if ((x.trimestres || []).some(t => t.anio >= ini && t.anio <= anio && Object.entries(t.otros || {}).some(([k, v]) => k !== "iva_compensar" && num(v)))) avisos.push("Los importes apuntados a mano en Impuestos (nóminas y otros) no están aquí: añádelos como asiento.");
  if ((x.eventos || []).some(v => v.estado === "revisar" && v.fecha >= `${ini}-01-01` && v.fecha <= hasta)) avisos.push("Hay eventos por revisar en Impuestos: todavía no están incluidos.");
  return { inicio: ini, diario, saldos, pyg: { ingresos, gastos, resultado, totalIngresos: tot(ingresos), totalGastos: tot(gastos) }, balance: { ...g, activo, pasivo, cuadra: activo === pasivo }, avisos };
}
export function mayor(I, cuenta) { let s = I.saldos.find(z => z.cuenta === cuenta)?.antes || 0; const antes = s; return { antes, filas: I.diario.flatMap(a => a.lineas.filter(l => l.cuenta === cuenta).map(l => ({ a, v: l.v, saldo: (s += l.v) }))) }; }

const n2 = (v) => (v / 100).toFixed(2).replace(".", ",");
export const tablas = (I) => ({
  diario: [["Asiento", "Fecha", "Cuenta", "Nombre", "Concepto", "Debe", "Haber"], ...I.diario.flatMap(a => a.lineas.map(l => [a.n, a.fecha.split("-").reverse().join("/"), l.cuenta, nombreDe(l.cuenta), a.concepto, l.v > 0 ? n2(l.v) : "", l.v < 0 ? n2(-l.v) : ""]))],
  saldos: [["Cuenta", "Nombre", "Saldo anterior", "Debe", "Haber", "Saldo"], ...I.saldos.map(s => [s.cuenta, s.nombre, n2(s.antes), n2(s.debe), n2(s.haber), n2(s.saldo)])],
  pyg: [["Cuenta", "Concepto", "Importe"], ...I.pyg.ingresos.map(q => [q.cuenta, q.t, n2(q.v)]), ["", "Total ingresos", n2(I.pyg.totalIngresos)], ...I.pyg.gastos.map(q => [q.cuenta, q.t, n2(q.v)]), ["", "Total gastos", n2(I.pyg.totalGastos)], ["", "Resultado", n2(I.pyg.resultado)]],
  balance: [["Bloque", "Cuenta", "Concepto", "Importe"], ...[["Inmovilizado", "activoFijo"], ["Existencias", "existencias"], ["Pendiente de cobro y otros", "corriente"], ["Dinero", "dinero"], ["Patrimonio", "patrimonio"], ["Deudas a largo plazo", "largo"], ["Deudas y pagos pendientes", "corto"]].flatMap(([t, k]) => I.balance[k].map(q => [t, q.cuenta, q.t, n2(q.v)])), ["Total activo", "", "", n2(I.balance.activo)], ["Total patrimonio y pasivo", "", "", n2(I.balance.pasivo)]],
});
