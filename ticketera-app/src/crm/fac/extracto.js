// ===================== LECTOR DE EXTRACTOS DEL BANCO =====================
// Norma 43, CSV, Excel (.xlsx) y las tablas web que algunos bancos descargan como .xls. Todo en el dispositivo.
// Devuelve { cuenta, lineas: [{ fecha, concepto, importe, saldo }] } o lanza un error con un texto claro.
const llano = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const espacios = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export const MAX_ARCHIVO = 8 * 1024 * 1024;
const MAX_HOJA = 60 * 1024 * 1024;

export async function leerExtracto(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!b.length) throw new Error("El archivo está vacío");
  if (b.length > MAX_ARCHIVO) throw new Error("El archivo es demasiado grande. Descarga un periodo más corto");
  if (b[0] === 0x50 && b[1] === 0x4b) return deFilas(await filasXlsx(b));
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error("Este Excel es de un formato antiguo. Ábrelo y guárdalo como .xlsx o CSV, o descarga el extracto en Norma 43");
  if (b[0] === 0x25 && b[1] === 0x50) throw new Error("Un PDF no se puede leer con seguridad. Descarga el extracto en Norma 43, Excel o CSV");
  const t = texto(b);
  if (/^11[0-9A-Z]{18}\d{12}[12]/.test(t)) return norma43(t);
  if (/<t[dh][\s>]/i.test(t)) return deFilas(filasHtml(t));
  return deFilas(filasCsv(t));
}
function texto(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b).replace(/^\ufeff/, ""); } catch { return new TextDecoder("windows-1252").decode(b); }
}

// ---------- Norma 43 (AEB): registros de 80 posiciones ----------
export function norma43(t) {
  const out = []; let cuentas = new Set(), C = null, m = null;
  const f = (s) => { const x = `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`; if (!fechaValida(x)) throw new Error("El extracto tiene una fecha que no se entiende"); return x; };
  for (const l of t.split(/\r?\n/)) {
    const k = l.slice(0, 2);
    if (k === "11") { if (l.slice(47, 50).trim() && l.slice(47, 50) !== "978") throw new Error("El extracto no está en euros"); C = { id: l.slice(2, 20), n: 0, c: 0 }; cuentas.add(C.id); m = null; }
    else if (k === "22") {
      if (!C) throw new Error("El extracto está incompleto"); const v = l.slice(28, 42); if (!/^\d{14}$/.test(v) || !/[12]/.test(l[27])) throw new Error("El extracto tiene un importe que no se entiende");
      const c = Number(v) * (l[27] === "1" ? -1 : 1); C.n++; C.c += c; m = { fecha: f(l.slice(10, 16)), c, refs: [l.slice(52, 64), l.slice(64, 80)], textos: [] }; out.push(m);
    } else if (k === "23" && m) m.textos.push(l.slice(4, 42), l.slice(42, 80));
    else if (k === "33" && C) {
      const n = Number(l.slice(20, 25)) + Number(l.slice(39, 44)), c = Number(l.slice(44, 58)) - Number(l.slice(25, 39));
      if (n !== C.n || c !== C.c) throw new Error("El extracto no cuadra con sus propios totales. Descárgalo otra vez"); C = null; m = null;
    }
  }
  if (cuentas.size > 1) throw new Error("El archivo tiene varias cuentas. Descarga una cada vez");
  if (!out.length) throw new Error("El extracto no tiene movimientos");
  return { cuenta: [...cuentas][0] || "", lineas: out.filter(x => x.c).map(x => ({ fecha: x.fecha, importe: x.c / 100, saldo: null, concepto: (espacios(x.textos.map(espacios).filter(Boolean).join(" ")) || espacios(x.refs.filter(r => /[A-Z]|[1-9]/i.test(r)).join(" "))).slice(0, 500) })) };
}

// ---------- Tablas ----------
export function filasCsv(t) {
  const cab = t.split(/\r?\n/).slice(0, 30).join("\n"), sep = [";", "\t", ",", "|"].map(s => [s, cab.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = []; let fila = [], v = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
    else if (c === '"' && !v.trim()) { q = true; v = ""; }
    else if (c === sep) { fila.push(v); v = ""; }
    else if (c === "\n") { fila.push(v.replace(/\r$/, "")); filas.push(fila); fila = []; v = ""; }
    else v += c;
  }
  if (v || fila.length) { fila.push(v.replace(/\r$/, "")); filas.push(fila); }
  return filas;
}
const entidades = (s) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => { const k = e.toLowerCase(); if (k[0] === "#") { const n = k[1] === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; } return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[k]; });
const filasHtml = (t) => [...t.matchAll(/<tr[\s>][\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[dh](?:\s[^>]*)?>([\s\S]*?)<\/t[dh]>/gi)].map(c => espacios(entidades(c[1].replace(/<[^>]*>/g, " ")))));

export async function filasXlsx(b) {
  const Z = indiceZip(b), leer = async (n) => (Z[n] ? new TextDecoder().decode(await abrir(b, Z[n])) : "");
  const hojas = Object.keys(Z).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((x, y) => x.length - y.length || x.localeCompare(y));
  if (!hojas.length) throw new Error("No parece un archivo de Excel válido");
  const tx = (s) => entidades([...s.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(""));
  const comunes = [...(await leer("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => tx(m[1]));
  for (const h of hojas) {
    const filas = [...(await leer(h)).matchAll(/<row[\s>][\s\S]*?<\/row>/g)].map(r => { const fila = []; let i = 0;
      for (const c of r[0].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = c[1] || "", ref = at.match(/\br="([A-Z]+)\d+"/)?.[1]; if (ref) i = [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1; if (i > 200) continue;
        const tipo = at.match(/\bt="(\w+)"/)?.[1], v = c[2]?.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1];
        fila[i++] = tipo === "s" ? comunes[Number(v)] ?? "" : tipo === "inlineStr" ? tx(c[2] || "") : tipo === "str" ? entidades(v || "") : v == null || v === "" ? "" : Number(v);
      } return Array.from(fila, x => x ?? ""); });
    if (cabecera(filas)) return filas;
  }
  throw new Error(SIN_CABECERA);
}
function indiceZip(b) {
  const D = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && D.getUint32(e, true) !== 0x06054b50) e--;
  const mal = () => { throw new Error("El archivo de Excel está dañado"); }; if (e < 0) mal();
  const Z = {}; let p = D.getUint32(e + 16, true);
  for (let i = D.getUint16(e + 10, true); i > 0; i--) {
    if (p + 46 > b.length || D.getUint32(p, true) !== 0x02014b50) mal(); const n = D.getUint16(p + 28, true);
    Z[new TextDecoder().decode(b.subarray(p + 46, p + 46 + n))] = { metodo: D.getUint16(p + 10, true), largo: D.getUint32(p + 20, true), pos: D.getUint32(p + 42, true) };
    p += 46 + n + D.getUint16(p + 30, true) + D.getUint16(p + 32, true);
  }
  return Z;
}
async function abrir(b, z) {
  const D = new DataView(b.buffer, b.byteOffset, b.byteLength), i = z.pos + 30 + D.getUint16(z.pos + 26, true) + D.getUint16(z.pos + 28, true), d = b.subarray(i, i + z.largo);
  if (z.metodo === 0) return d; if (z.metodo !== 8) throw new Error("El archivo de Excel no se puede abrir. Guárdalo como CSV");
  const r = new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), partes = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX_HOJA) { r.cancel(); throw new Error("El archivo es demasiado grande. Descarga un periodo más corto"); } partes.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const x of partes) { out.set(x, o); o += x.length; } return out;
}

// ---------- De tabla a movimientos ----------
const SIN_CABECERA = "No se encuentran las columnas de fecha, concepto e importe. Descarga el extracto en Norma 43 o revisa el archivo";
const ES = { fecha: /^(fecha|f)( de)?( la)?( operacion| oper| contable| movimiento| mov)?$|^(date|dia|started date|completed date)$/, valor: /^(fecha|f)( de)? valor$/, importe: /^(importe|cantidad|amount|importe eur|importe euros|importe movimiento|importe operacion|importe en euros|importe de la operacion)$/, cargo: /^(cargo|cargos|debe|gastos?|pagos?|adeudos?|importe debe)( eur| euros)?$/, abono: /^(abono|abonos|haber|ingresos?|importe haber)( eur| euros)?$/, saldo: /^(saldo|balance|disponible)\b/, concepto: /concepto|descripcion|movimiento|detalle|observaciones|beneficiario|ordenante|referencia|comercio|mas datos|description|informacion/ };
function cabecera(filas) {
  for (let i = 0; i < Math.min(filas.length, 40); i++) {
    const h = filas[i].map(llano), una = (r) => h.findIndex(x => r.test(x)), c = { i, fecha: una(ES.fecha), importe: una(ES.importe), cargo: una(ES.cargo), abono: una(ES.abono), saldo: una(ES.saldo) };
    if (c.fecha < 0) c.fecha = una(ES.valor);
    c.conceptos = h.map((x, j) => (ES.concepto.test(x) && ![c.fecha, c.importe, c.cargo, c.abono, c.saldo].includes(j) && !ES.valor.test(x) && !/fecha|importe|divisa/.test(x) ? j : -1)).filter(j => j >= 0);
    c.divisa = una(/^(divisa|moneda|currency)$/);
    if (c.fecha >= 0 && (c.importe >= 0 || (c.cargo >= 0 && c.abono >= 0)) && c.conceptos.length) return c;
  }
  return null;
}
const fechaValida = (s) => { const d = new Date(s + "T12:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };
export function leerFecha(v) {
  if (typeof v === "number") return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10) : null;
  const s = String(v ?? "").trim(); let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/), r;
  if (m) r = [m[1], m[2], m[3]]; else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\D|$)/))) r = [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]]; else return null;
  const x = `${r[0]}-${r[1].padStart(2, "0")}-${r[2].padStart(2, "0")}`; return fechaValida(x) ? x : null;
}
// El separador decimal se decide mirando toda la columna: «1.234» solo es ambiguo si está solo
const decimal = (vs) => { const t = vs.filter(v => typeof v !== "number").map(v => String(v).replace(/[^\d.,]/g, "")); return t.some(x => /,\d{1,2}$/.test(x)) ? "," : t.some(x => /\.\d{1,2}$/.test(x)) ? "." : ","; };
export function leerImporte(v, dec = ",") {
  if (typeof v === "number") return Math.round(v * 100) / 100;
  let s = String(v ?? "").replace(/[\u2212\u2013]/g, "-").replace(/\s|\u00a0|€|EUR(OS)?/gi, ""); if (!s) return null;
  const neg = /^-|-$|^\(.*\)$/.test(s); s = s.replace(/^[-+(]|[-+)]$/g, "");
  s = dec === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  return /^\d+(\.\d+)?$/.test(s) ? (Math.round(Number(s) * 100) / 100) * (neg ? -1 : 1) : null;
}
export function deFilas(filas) {
  const c = cabecera(filas); if (!c) throw new Error(SIN_CABECERA);
  const F = filas.slice(c.i + 1).filter(f => f.some(x => String(x ?? "").trim())), dos = c.importe < 0, D = decimal(F.flatMap(f => (dos ? [f[c.cargo], f[c.abono]] : [f[c.importe]]))), DS = decimal(F.map(f => f[c.saldo])), lineas = []; let mal = 0;
  for (const f of F) {
    const fecha = leerFecha(f[c.fecha]); let importe;
    if (dos) { const g = leerImporte(f[c.cargo], D), a = leerImporte(f[c.abono], D); importe = g || a ? (a ? Math.abs(a) : 0) - (g ? Math.abs(g) : 0) : null; } else importe = leerImporte(f[c.importe], D);
    if (!fecha || importe == null) { if (fecha || importe) mal++; continue; }       // títulos y totales sueltos se ignoran; media fila, no
    if (c.divisa >= 0 && f[c.divisa] && !/^(eur|euros?|€)$/i.test(String(f[c.divisa]).trim())) throw new Error("El extracto tiene movimientos que no están en euros");
    if (importe) lineas.push({ fecha, importe: Math.round(importe * 100) / 100, saldo: c.saldo >= 0 ? leerImporte(f[c.saldo], DS) : null, concepto: [...new Set(c.conceptos.map(j => espacios(f[j])).filter(Boolean))].join(" · ").slice(0, 500) });
  }
  if (!lineas.length) throw new Error("El archivo no tiene movimientos");
  const iban = filas.slice(0, c.i).flat().map(x => String(x ?? "").replace(/\s/g, "").match(/ES\d{22}/)?.[0]).find(Boolean);
  return { cuenta: iban || "", lineas, ilegibles: mal };
}
