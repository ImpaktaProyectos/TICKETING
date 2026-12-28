// ===================== BANCO: qué es nuevo, qué falta por emparejar y sugerencias =====================
// Las sugerencias solo se proponen: ningún movimiento se empareja sin que alguien lo confirme.
import { num } from "./calculo.js";
const c = (v) => Math.round(num(v) * 100 + Math.sign(num(v)) * 1e-7);
const llano = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const TIPOS = [
  { k: "comision", t: "Comisión del banco" }, { k: "impuestos", t: "Impuestos" }, { k: "seguridad_social", t: "Seguridad Social" }, { k: "nomina", t: "Nóminas" }, { k: "eventos", t: "Ventas de eventos" },
  { k: "efectivo", t: "Efectivo (ingreso o retirada)" }, { k: "traspaso", t: "Traspaso entre cuentas" }, { k: "socios", t: "Titular o socios" }, { k: "prestamo", t: "Préstamo" }, { k: "otros", t: "Otro" }];
export const nombreCuenta = (s) => { const x = String(s || ""), n = x.replace(/\s/g, ""); return /^(ES)?\d{12,}$/.test(n) ? `Cuenta ···${n.slice(-4)}` : x; };

// Quita lo ya importado. Dos movimientos iguales el mismo día son dos: se comparan por orden y, primero, por concepto.
export function separarNuevos(lineas, existentes, cuenta) {
  const k = (x) => `${x.fecha}|${c(x.importe)}`, H = new Map(), usadas = new Set(existentes.map(m => m.huella));
  existentes.filter(m => m.cuenta === cuenta).forEach(m => H.set(k(m), [...(H.get(k(m)) || []), m]));
  const quedan = [], out = [], igual = (a, b) => llano(a.concepto) === llano(b.concepto);
  lineas.forEach(l => { const xs = H.get(k(l)) || [], i = xs.findIndex(m => igual(m, l)); if (i >= 0) xs.splice(i, 1); else quedan.push(l); });
  quedan.forEach(l => { const xs = H.get(k(l)); if (xs?.length) { xs.pop(); return; } let n = 1, h; do h = `${cuenta}|${k(l)}|${n++}`; while (usadas.has(h)); usadas.add(h); out.push({ ...l, cuenta, huella: h }); });
  return { nuevos: out, repetidos: lineas.length - out.length };
}

const sentido = (f) => Math.sign(num(f.total)) * (f.tipo === "emitida" ? 1 : -1);
const agrupar = (xs, k) => { const m = new Map(); xs.forEach(x => { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); }); return m; };
export function situacion(movimientos, conciliaciones, facturas) {
  const porMov = agrupar(conciliaciones, "movimiento_id"), porFac = agrupar(conciliaciones, "factura_id"), F = new Map(facturas.map(f => [f.id, f]));
  const movs = movimientos.map(m => { const xs = (porMov.get(m.id) || []).map(x => ({ ...x, f: F.get(x.factura_id) })), suma = xs.reduce((t, x) => t + c(x.importe) * (x.f ? sentido(x.f) : Math.sign(num(m.importe))), 0); return { ...m, enlaces: xs, resto: (c(m.importe) - suma) / 100, hecho: !!m.tipo || c(m.importe) === suma }; });
  const pendiente = (f) => Math.max(0, Math.abs(c(f.total)) - (porFac.get(f.id) || []).reduce((t, x) => t + c(x.importe), 0)) / 100;
  return { movs, pendiente };
}

const dias = (a, b) => Math.round((new Date(b + "T12:00:00Z") - new Date(a + "T12:00:00Z")) / 864e5);
const COMUNES = new Set(["sociedad", "limitada", "anonima", "servicios", "transferencia", "factura", "pago", "recibo", "españa", "espana", "empresa", "grupo", "para", "cliente"]);
// Facturas y gastos que encajan con el movimiento, de más a menos probable
export function sugerir(m, facturas, pendiente) {
  const txt = llano(m.concepto), junto = txt.replace(/[^a-z0-9]/g, ""), pal = new Set(txt.split(/[^a-z0-9]+/)), falta = Math.abs(c(m.resto ?? m.importe));
  return facturas.filter(f => f.estado !== "borrador" && sentido(f) === Math.sign(num(m.importe)) && c(pendiente(f)) > 0).map(f => {
    const p = c(pendiente(f)), nro = llano(f.tipo === "emitida" ? f.codigo : f.num_proveedor).replace(/[^a-z0-9]/g, ""), d = dias(f.fecha, m.fecha), motivos = []; let s = 0;
    if (p === falta) { s += 50; motivos.push("mismo importe"); }
    if (nro.length >= 4 && junto.includes(nro)) { s += 40; motivos.push("número de factura"); }
    if (llano(f.contacto?.nombre).split(/[^a-z0-9]+/).some(w => w.length >= 4 && !COMUNES.has(w) && pal.has(w))) { s += 25; motivos.push("nombre"); }
    if (s && d >= -7 && d <= 120) s += 10; if (d < -60 || d > 400) s -= 30;
    return { f, puntos: s, motivos, importe: Math.min(p, falta) / 100 };
  }).filter(x => x.puntos >= 25).sort((a, b) => b.puntos - a.puntos || Math.abs(dias(a.f.fecha, m.fecha)) - Math.abs(dias(b.f.fecha, m.fecha))).slice(0, 5);
}
// Se destaca una sola propuesta: mismo importe y algo más, sin otra igual de buena
export const clara = (xs) => (xs[0]?.puntos >= 75 && !(xs[1]?.puntos >= xs[0].puntos) ? xs[0] : null);
const PISTAS = [["comision", /comision|mantenimiento cuenta|liquidacion intereses/], ["seguridad_social", /tgss|seguridad social|seg\. ?social/], ["impuestos", /aeat|agencia tributaria|impuesto|modelo ?(303|111|115|130|202)|hacienda/], ["nomina", /nomina/], ["efectivo", /cajero|reintegro|ingreso (en )?efectivo/], ["traspaso", /traspaso/], ["prestamo", /prestamo/]];
export const pista = (m) => { const t = llano(m.concepto); return PISTAS.find(([, r]) => r.test(t))?.[0] || null; };
