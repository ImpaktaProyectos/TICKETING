// ===================== FICHEROS PARA LA AGENCIA TRIBUTARIA =====================
// Texto de posiciones fijas según los diseños de registro oficiales (303 v1.01 de 2026 y v1.00 de 2027, 111 v1.9, 115 v1.3, 130 v1.2 y 347).
// Regla: si un dato no cabe con certeza en su casilla, no se genera el fichero y se explica por qué.
import { num } from "./calculo.js";
import { disenoComprobado } from "./reglasFiscales.js";

const cent = (v) => { const x = num(v) * 100; return Math.sign(x) * Math.round(Math.abs(x) + 1e-7); };
// Solo letras, números y espacios; se conservan Ñ y Ç
export const alfa = (s, n) => String(s ?? "").toUpperCase().replace(/[ÑÇ]/g, c => (c === "Ñ" ? "\u0001" : "\u0002")).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " Y ").replace(/[.'’´`]/g, "").replace(/[^A-Z0-9\u0001\u0002]+/g, " ").replace(/\u0001/g, "Ñ").replace(/\u0002/g, "Ç").trim().slice(0, n).padEnd(n);
const limpio = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
class Falta extends Error {}
const entero = (v, n) => { const s = String(Math.round(num(v))); if (num(v) < 0 || s.length > n) throw new Falta("Hay una cantidad que no cabe en el fichero"); return s.padStart(n, "0"); };
const importe = (v, signo, que) => {
  const c = cent(v), s = String(Math.abs(c));
  if (c < 0 && !signo) throw new Falta(`${que} sale en negativo y esa casilla no lo admite`);
  if (s.length > 16) throw new Falta("Hay un importe demasiado grande");
  return c < 0 ? "N" + s.padStart(16, "0") : s.padStart(17, "0");
};
// Página de tamaño fijo: todo en blanco y cada dato en su posición (la primera es la 1)
function pagina(largo, abre, cierra) {
  const P = Array(largo).fill(" ");
  const pon = (pos, s) => { for (let i = 0; i < s.length; i++) P[pos - 1 + i] = s[i]; };
  pon(1, abre); pon(largo - cierra.length + 1, cierra);
  return { pon, ceros: (a, b) => pon(a, "0".repeat(b - a + 1)), eur: (pos, v, que, signo) => pon(pos, importe(v, signo, que)), texto: () => P.join("") };
}
const envolver = (k, anio, per, dentro, desarrollo) => `<T${k}0${anio}${per}0000><AUX>${" ".repeat(70)}0001${" ".repeat(4)}${(limpio(desarrollo) || "").slice(0, 9).padEnd(9)}${" ".repeat(213)}</AUX>${dentro}</T${k}0${anio}${per}0000>`;
export function ibanValido(v) {
  const s = limpio(v); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith("ES") && s.length !== 24)) return false;
  let r = 0; for (const ch of s.slice(4) + s.slice(0, 4)) r = Number(String(r) + (/\d/.test(ch) ? ch : ch.charCodeAt(0) - 55)) % 97;
  return r === 1;
}

// Formas de presentar según el resultado. La primera es la que se propone.
export function formas(m, tri) {
  const v = m.casillas.find(c => c.n === (m.k === "303" ? "71" : m.k === "130" ? "19" : m.k === "111" ? "30" : "03"))?.v || 0;
  if (v > 0) return [{ k: "I", t: "Pagar al presentar" }, { k: "U", t: "Domiciliar en cuenta", iban: true }];
  if (m.k === "303" && v < 0) return [{ k: "C", t: "Compensar después" }, ...(tri === 4 ? [{ k: "D", t: "Pedir la devolución", iban: true }] : [])];
  return [{ k: "N", t: "Sin importe" }];
}

// Motivos por los que este modelo no se puede preparar como fichero (vacío = se puede)
export function impedimentos(m, { emisor, anio }) {
  const out = [], v = (t) => m.casillas.some(c => c.t.startsWith(t) && num(c.v));
  if (!["303", "111", "115", "130"].includes(m.k)) return ["Este modelo no tiene fichero en TIXFAST"];
  if (!disenoComprobado(anio)) out.push(`El formato de Hacienda para ${anio} todavía no está incorporado`);
  if (!emisor?.nif || !emisor?.razon_social) out.push("Faltan tus datos fiscales, en Ajustes");
  m.faltas.forEach(f => out.push(f));
  if (m.k === "303") {
    if (m.avisos.some(a => a.startsWith("Hay ventas sin IVA"))) out.push("Hay ventas sin IVA: su casilla depende del motivo y se rellena en la web de Hacienda");
    if (v("Otros importes apuntados")) out.push("Hay ventas apuntadas a mano sin su tipo de IVA");
  }
  return [...new Set(out)];
}

// op: { forma, iban, apellidos, nombre } → { nombre, bytes } o { error }
export function ficheroModelo(m, { emisor, anio, tri, op = {}, desarrollo = "" }) {
  try {
    const no = impedimentos(m, { emisor, anio }); if (no.length) throw new Falta(no[0]);
    const F = formas(m, tri).find(f => f.k === op.forma) || formas(m, tri)[0], iban = limpio(op.iban), per = `${tri}T`;
    if (F.iban && !ibanValido(iban)) throw new Falta("El IBAN no es válido");
    if (F.iban && !iban.startsWith("ES")) throw new Falta("La cuenta debe ser española. Para otra cuenta, complétalo en la web de Hacienda");
    const persona = emisor.tipo === "autonomo";
    if (persona && (!alfa(op.apellidos, 60).trim() || !alfa(op.nombre, 20).trim())) throw new Falta("Faltan los apellidos o el nombre");
    const c = (n) => m.casillas.find(x => x.n === n)?.v || 0, nif = limpio(emisor.nif).padStart(9, "0");
    if (nif.length !== 9) throw new Falta("Tu NIF no es válido");
    const paginas = m.k === "303" ? p303(m, c, { F, iban, nif, anio, per, tri, quien: persona ? `${op.apellidos} ${op.nombre}` : emisor.razon_social }) : p1xx(m, c, { F, iban, nif, anio, per, ape: persona ? op.apellidos : emisor.razon_social, nom: persona ? op.nombre : "" });
    return { nombre: `${nif}_${anio}_${per}.${m.k}`, bytes: latin1(envolver(m.k, anio, per, paginas, desarrollo)) };
  } catch (e) { if (e instanceof Falta) return { error: e.message }; throw e; }
}
export const latin1 = (s) => Uint8Array.from(s, ch => { const c = ch.charCodeAt(0); if (c > 255) throw new Error("Carácter no admitido"); return c; });

function p303(m, c, { F, iban, nif, anio, per, tri, quien }) {
  const A = pagina(1581, "<T30301000>", "</T30301000>");
  A.pon(13, F.k); A.pon(14, nif); A.pon(23, alfa(quien, 80)); A.pon(103, String(anio)); A.pon(107, per);
  // 109-117: foral, devolución mensual, solo régimen general (3), conjunta, criterio de caja (2), prorrata especial (2) y concurso → no
  A.pon(109, "223222222"); A.pon(127, "2"); A.pon(128, tri === 4 ? "2" : "0"); A.pon(129, "0"); A.pon(130, "0");
  const n27 = anio >= 2027;   // en 2027 cambian de sitio varios datos de la página 3
  A.ceros(131, n27 ? 1036 : 1035);
  [[226, "00400"], [304, "01000"], [343, "02100"], [484, "00175"], [523, "00050"], [601, "00140"], [640, "00520"]].forEach(([p, s]) => A.pon(p, s));
  const q = (n) => `La casilla ${n} del 303`;
  [["01", 209], ["03", 231], ["04", 287], ["06", 309], ["07", 326], ["09", 348], ["10", 365], ["11", 382], ["12", 399], ["13", 416], ["28", 713], ["29", 730], ["36", 849], ["37", 866]].forEach(([n, p]) => A.eur(p, c(n), q(n)));
  [["14", 433], ["15", 450], ["27", 696], ["45", 1002], ["46", 1019]].forEach(([n, p]) => A.eur(p, c(n), q(n), true));
  const B = pagina(1017, "<T30303000>", "</T30303000>"); B.ceros(12, n27 ? 441 : 424);
  (n27 ? [[443, 526], [542, 558], [561, 611]] : [[441, 457]]).forEach(([a, b]) => B.ceros(a, b));
  B.eur(199, c("46"), q("64"), true); B.pon(216, "10000"); B.eur(221, c("46"), q("66"), true);
  B.eur(255, c("110"), q("110")); B.eur(272, c("78"), q("78")); B.eur(289, c("87"), q("87"));
  B.eur(340, c("71"), q("69"), true); B.eur(n27 ? 425 : 408, c("71"), q("71"), true);
  if (!m.casillas.some(x => !x.unidades && num(x.v))) B.pon(n27 ? 442 : 425, "X");
  if (!F.iban) return A.texto() + B.texto();
  const D = pagina(823, "<T303DID00>", "</T303DID00>"); D.pon(23, iban); D.pon(194, F.k === "D" ? "1" : "0");
  return A.texto() + B.texto() + D.texto();
}

function p1xx(m, c, { F, iban, nif, anio, per, ape, nom }) {
  const P = pagina({ 111: 1000, 115: 500, 130: 600 }[m.k], `<T${m.k}01000>`, `</T${m.k}01000>`), q = (n) => `La casilla ${n} del ${m.k}`;
  P.pon(13, F.k); P.pon(14, nif); P.pon(23, alfa(ape, 60)); P.pon(83, alfa(nom, 20)); P.pon(103, String(anio)); P.pon(107, per);
  if (m.k === "111") {
    P.ceros(109, 537);
    P.pon(109, entero(c("01"), 8)); P.eur(117, c("02"), q("02")); P.eur(134, c("03"), q("03"));
    P.pon(193, entero(c("07"), 8)); P.eur(201, c("08"), q("08")); P.eur(218, c("09"), q("09"));
    P.eur(487, c("30"), q("28")); P.eur(521, c("30"), q("30"));
    if (F.iban) P.pon(553, iban);
  } else if (m.k === "115") {
    P.ceros(109, 191); P.pon(109, entero(c("01"), 15)); P.eur(124, c("02"), q("02")); P.eur(141, c("03"), q("03")); P.eur(175, c("03"), q("05"));
    if (F.iban) P.pon(206, iban);
  } else {
    const siete = num(c("04")) - num(c("05")) - num(c("06"));
    P.ceros(109, 431);
    P.eur(109, c("01"), q("01")); P.eur(126, c("02"), q("02")); P.eur(143, c("03"), q("03"), true); P.eur(160, c("04"), q("04")); P.eur(177, c("05"), q("05")); P.eur(194, c("06"), q("06"));
    P.eur(211, siete, q("07"), true); P.eur(296, Math.max(0, siete), q("12")); [330, 381, 415].forEach(p => P.eur(p, c("19"), q("19"), true));
    if (F.iban) P.pon(446, iban);
  }
  return P.texto();
}

// ---------- 347 · operaciones con terceras personas (registros de 500 posiciones) ----------
// filas: las de anuales.js → { nif, nombre, provincia, clave, isp, total, tris:[4] }
export function fichero347(filas, { emisor, anio, telefono = "", contacto = "", op = {} }) {
  try {
    if (!disenoComprobado(anio)) throw new Falta(`El formato de Hacienda para ${anio} todavía no está incorporado`);
    if (!filas.length) throw new Falta("No hay clientes ni proveedores que superen el importe mínimo");
    const mal = filas.find(f => f.faltas?.length); if (mal) throw new Falta(`${mal.nombre}: ${mal.faltas[0].toLowerCase()}`);
    if (!emisor?.nif) throw new Falta("Faltan tus datos fiscales, en Ajustes");
    const persona = emisor.tipo === "autonomo"; if (persona && (!alfa(op.apellidos, 40).trim() || !alfa(op.nombre, 20).trim())) throw new Falta("Faltan los apellidos o el nombre");
    const tel = String(telefono).replace(/\D/g, "").slice(-9); if (tel.length !== 9) throw new Falta("Falta un teléfono de contacto de 9 cifras");
    if (!alfa(contacto, 40).trim()) throw new Falta("Falta la persona de contacto");
    const nif = limpio(emisor.nif).padStart(9, "0"), con = (v) => { const x = cent(v); return (x < 0 ? "N" : " ") + String(Math.abs(x)).padStart(15, "0"); };
    const reg = () => { const P = Array(500).fill(" "); return { pon: (p, s) => { for (let i = 0; i < s.length; i++) P[p - 1 + i] = s[i]; }, texto: () => P.join("") }; };
    const A = reg(); A.pon(1, `1347${anio}${nif}`); A.pon(18, alfa(persona ? `${op.apellidos} ${op.nombre}` : emisor.razon_social, 40)); A.pon(58, "T"); A.pon(59, tel); A.pon(68, alfa(contacto, 40));
    A.pon(108, `347${anio}000001`); A.pon(123, "0".repeat(13)); A.pon(136, String(filas.length).padStart(9, "0")); A.pon(145, con(filas.reduce((s, f) => s + cent(f.total), 0) / 100)); A.pon(161, "0".repeat(9)); A.pon(170, con(0));
    const R = filas.map(f => {
      const B = reg(); B.pon(1, `2347${anio}${nif}`); B.pon(18, limpio(f.nif).padStart(9, "0")); B.pon(36, alfa(f.nombre, 40)); B.pon(76, "D"); B.pon(77, f.provincia); B.pon(82, f.clave); B.pon(83, con(f.total));
      B.pon(101, "0".repeat(15)); B.pon(116, con(0)); B.pon(132, "0000");
      f.tris.forEach((v, i) => { B.pon(136 + i * 32, con(v)); B.pon(152 + i * 32, con(0)); });
      if (f.isp) B.pon(282, "X"); B.pon(284, con(0)); return B.texto();
    });
    return { nombre: `${nif}_${anio}.347`, bytes: latin1([A.texto(), ...R].join("\r\n") + "\r\n") };
  } catch (e) { if (e instanceof Falta) return { error: e.message }; throw e; }
}
