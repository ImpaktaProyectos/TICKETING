// ===================== CRM · STOCK · CATÁLOGO DE LA NOCHE =====================
// Para fiestas sin albarán: el stock inicial llega en un mensaje («9 eristoff, 15 jagger…») y los precios en una tarifa
// (PDF, Excel, CSV o columnas copiadas). Aquí se leen los dos y se unen con los productos de ESA fiesta (sin catálogo común).
import { unzipSync, strFromU8 } from "fflate";
import { reconocer, normalizar, nombreLibre, productoPorId, parecida } from "./marcas.js";

const r4 = (v) => Math.round(v * 10000) / 10000;
// Precios redondos: 12,000000001 de Excel se queda en 12
const limpio = (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.01 ? Math.round(v * 100) / 100 : r4(v);
// Número escrito a la española o a la inglesa: «11,50» «11.50» «1.234,5» «12» → número
export function numero(t) {
  let s = String(t ?? "").replace(/\s|€|eur(os)?/gi, "");
  if (!/^-?\d[\d.,]*$/.test(s)) return null;
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
}

/* ===================== 1) LISTA DE STOCK PEGADA ===================== */
// Separa en líneas: saltos de línea, «;» y comas que separan productos (no las de los decimales: «6,5»)
export function partirLista(texto) {
  return String(texto || "").split(/\r?\n|;|,(?=\s*[a-záéíóúüñ])|,\s+(?=\d)|\s+\/\s+/i).map(s => s.replace(/^[\s•*·\-–—>]+|\s+$/g, "").replace(/^\d+[.)]\s+(?=\D)/, "")).filter(s => /[a-záéíóúüñ]/i.test(s));
}
const RE_CAJA = /\b(cajas?|cjs?|packs?|paquetes?|fardos?|bandejas?)\b/i;
// Una línea → { texto, nombre, cantidad, cajas, precio }
export function leerLinea(linea) {
  let s = " " + String(linea).toLowerCase().replace(/\s+/g, " ") + " ";
  // Precio: «a 11,50», «11,50€», «11.50 eur», «@ 12», «precio 12»
  let precio = null;
  const mp = s.match(/(?:\ba\s+|@\s*|precio:?\s*)(\d+(?:[.,]\d+)?)\s*(?:€|eur(?:os)?)?|(\d+(?:[.,]\d+)?)\s*(?:€|eur(?:os)?\b)/i);
  if (mp) { precio = numero(mp[1] || mp[2]); s = s.replace(mp[0], " "); }
  const caja = RE_CAJA.test(s);
  // Medidas («70cl», «1,5 l») no son cantidades
  s = s.replace(/\b\d+(?:[.,]\d+)?\s*(?:cl|ml|l|lt|litros?|cc)\b/g, " ");
  let cantidad = null;
  const ini = s.match(/^\s*(?:x\s*)?(\d+(?:[.,]\d+)?)\s*(?:x\b|uds?\b|unidades\b|botellas?\b|bot\b)?/i);
  if (ini) { cantidad = numero(ini[1]); s = s.slice(ini[0].length); }
  else {
    // Al final: «eristoff: 9», «eristoff - 9», «eristoff x9», «eristoff 9»
    const fin = s.match(/(?:[:=\-x]\s*)?(\d+(?:[.,]\d+)?)\s*(?:uds?|unidades|botellas?|bot)?\s*$/i);
    if (fin) {
      const conNumero = reconocer(s);
      const sinNumero = reconocer(s.slice(0, fin.index));
      const sep = /[:=\-x]/.test(fin[0]);
      // «larios 12» sin cantidad delante: el 12 es la variedad, no la cantidad
      if (!sep && conNumero.producto && sinNumero.producto && conNumero.producto.id !== sinNumero.producto.id) cantidad = null;
      else { cantidad = numero(fin[1]); s = s.slice(0, fin.index); }
    }
  }
  const nombre = s.replace(/\b(de|del)\s*$/i, "").replace(/[:=\-–]+/g, " ").replace(/\s+/g, " ").trim();
  return { texto: String(linea).trim(), nombre, cantidad, cajas: caja, precio };
}

// Texto pegado → filas para revisar, ya unidas al diccionario y a los productos de la noche
// alias: elecciones hechas a mano en ESTA fiesta { textoNormalizado: articuloId }
export function interpretarLista(texto, { articulos = [], alias = {} } = {}) {
  return partirLista(texto).map((l, i) => {
    const x = leerLinea(l);
    const r = reconocer(x.nombre);
    const elegido = alias[normalizar(x.nombre)] ? articulos.find(a => a.id === alias[normalizar(x.nombre)]) : null;
    const p = r.producto;
    const art = elegido || (p ? articuloDe(p, articulos) : articuloPorNombre(x.nombre, articulos));
    const cajaDe = x.cajas ? (art?.porCaja > 1 ? art.porCaja : p?.cajaDe || 1) : 1;
    return {
      i, ...x, producto: p, confianza: elegido ? "alta" : r.confianza, opciones: r.opciones,
      articuloId: art?.id || null, nombreNuevo: art ? art.nombre : p ? p.nombre : nombreLibre(x.nombre),
      familia: art?.familia || p?.familia || null, unidad: art?.unidad || p?.unidad || "botella", ml: art?.ml ?? p?.ml ?? null,
      cajaDe, unidades: x.cantidad != null ? Math.round(x.cantidad * cajaDe * 1000) / 1000 : null,
      confirmarCaja: x.cajas && !(art?.porCaja > 1),
    };
  });
}

/* ===================== 2) TARIFA DE PRECIOS ===================== */
// Una fila de tarifa (texto o celdas) → { ref, nombre, precio, cajaDe }
const RE_REF = /^[A-Z]{0,3}\d{2,9}[A-Z]?$/i;
export function filaTarifa(celdas) {
  const cs = (Array.isArray(celdas) ? celdas : [celdas]).map(c => String(c ?? "").trim()).filter(Boolean);
  if (!cs.length) return null;
  let partes = cs;
  // Una sola celda con todo el texto («1660 RON BARCELO AÑEJO 70CL 12,50 €»): se trocea por espacios
  if (cs.length === 1) partes = cs[0].split(/\s{2,}|\t|\s\|\s|;/).flatMap(p => p.trim() ? [p.trim()] : []);
  if (partes.length === 1) {
    const m = partes[0].match(/^(?:([A-Z]{0,3}\d{2,9}[A-Z]?)\s+)?(.+?)\s+(\d+(?:[.,]\d{1,4})?)\s*(?:€|eur(?:os)?)?(?:\s+\d+(?:[.,]\d+)?\s*%)*$/i);
    if (!m) return null;
    partes = [m[1], m[2], m[3]].filter(Boolean);
  }
  // Precio: la ÚLTIMA celda numérica que parezca dinero (las anteriores pueden ser cantidad, % IVA…)
  const nums = partes.map((p, i) => ({ i, v: /%/.test(p) ? null : numero(p) })).filter(x => x.v != null);
  if (!nums.length) return null;
  const conDecimales = nums.filter(x => /[.,]\d{1,4}\s*(€|eur)?$/i.test(partes[x.i]) || /€/.test(partes[x.i]));
  const pc = (conDecimales.length ? conDecimales : nums).slice(-1)[0];
  const ref = partes.find((p, i) => i !== pc.i && RE_REF.test(p.replace(/\s/g, ""))) || "";
  const textos = partes.filter((p, i) => i !== pc.i && p !== ref && /[a-záéíóúüñ]{2}/i.test(p));
  const nombre = textos.sort((a, b) => b.length - a.length)[0];
  if (!nombre || !(pc.v > 0) || pc.v > 100000) return null;
  // Precio por caja («caja 24», «24x20cl», «pack 6»): se reparte por unidad
  // («24x20cl» solo describe el formato: no se divide)
  const mc = nombre.match(/\b(?:caja|cj|pack)\s*(?:de\s*)?(\d{1,3})\b/i);
  const cajaDe = mc ? Number(mc[1]) : 1;
  return { ref, nombre: nombre.replace(/\s+/g, " "), precio: limpio(pc.v), cajaDe: cajaDe > 1 ? cajaDe : 1 };
}
// Filas que son cabeceras o totales, no productos
const NO_PRODUCTO = /^(total|subtotal|base|iva|descripci[oó]n|producto|art[ií]culo|referencia|precio|importe|suma)\b/i;
// Cabeceras de la tabla: qué columna es el nombre, la referencia y el precio que hay que cargar
const sinAcentos = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const RE_CAB_NOMBRE = /\b(producto|productos|descripcion|articulo|articulos|nombre|concepto|denominacion|marca|item)\b/;
const RE_CAB_REF = /\b(ref|referencia|codigo|cod|sku|ean)\b/;
const RE_CAB_PRECIO = /\b(precio|precios|coste|costo|pvp|tarifa|importe|neto|compra|eur|euros)\b|€/;
const RE_POR_UNIDAD = /\b(unidad|unidades|unit|ud|uds|u|botella|botellas|bot)\b|\/\s*u\b/;
const RE_POR_CAJA = /\b(caja|cajas|pack|bulto|fardo|cj)\b/;
const RE_CAB_UDS_CAJA = /\b(uds?|unidades|botellas)\b.*\b(caja|pack|bulto)\b|\b(caja|pack)\b.*\b(uds?|unidades)\b|\bformato\b/;
// Puntuación de una cabecera de precio: manda «precio coste por unidad»
function puntosPrecio(h) {
  if (!RE_CAB_PRECIO.test(h) || RE_CAB_UDS_CAJA.test(h)) return 0;
  const coste = /\b(coste|costo|compra|neto)\b/.test(h), unidad = RE_POR_UNIDAD.test(h), caja = RE_POR_CAJA.test(h);
  const venta = /\b(pvp|venta|publico|recomendado)\b/.test(h), total = /\b(total|importe|subtotal)\b/.test(h);
  let p = 10;
  if (coste) p += 50;
  if (unidad) p += 40;
  if (caja && !unidad) p -= 25;
  if (venta) p -= 40;
  if (total) p -= 30;
  if (/con\s+iva|iva\s+incl/.test(h)) p -= 3;
  return Math.max(1, p);
}
export function cabeceraTarifa(filas) {
  for (let i = 0; i < Math.min(filas.length, 25); i++) {
    const f = filas[i];
    if (!Array.isArray(f)) continue;
    const hs = f.map(sinAcentos);
    const precios = hs.map((h, c) => ({ c, p: puntosPrecio(h) })).filter(x => x.p > 0);
    const nombre = hs.findIndex(h => RE_CAB_NOMBRE.test(h) && !RE_CAB_PRECIO.test(h));
    if (!precios.length || nombre < 0) continue;
    const mejor = precios.sort((a, b) => b.p - a.p || a.c - b.c)[0];
    const h = hs[mejor.c];
    return {
      fila: i, nombre, precio: mejor.c,
      ref: hs.findIndex((x, c) => c !== nombre && c !== mejor.c && RE_CAB_REF.test(x)),
      udsCaja: hs.findIndex((x, c) => c !== mejor.c && RE_CAB_UDS_CAJA.test(x)),
      porCaja: RE_POR_CAJA.test(h) && !RE_POR_UNIDAD.test(h),
      columna: String(f[mejor.c]).trim(),
    };
  }
  return null;
}
// Precios redondos: 12,000000001 de Excel se queda en 12
function filasConCabecera(filas, cab) {
  const out = [];
  for (const f of filas.slice(cab.fila + 1)) {
    if (!Array.isArray(f)) continue;
    const nombre = String(f[cab.nombre] ?? "").replace(/\s+/g, " ").trim();
    const txt = String(f[cab.precio] ?? "");
    const v = /%/.test(txt) ? null : numero(txt.replace(/€|eur(os)?/gi, "").trim());
    if (!nombre || !/[a-záéíóúüñ]{2}/i.test(nombre) || NO_PRODUCTO.test(nombre) || !(v > 0) || v > 100000) continue;
    let cajaDe = 1;
    if (cab.porCaja) {
      const u = cab.udsCaja >= 0 ? numero(String(f[cab.udsCaja] ?? "")) : null;
      const mc = nombre.match(/\b(?:caja|cj|pack|c\/)\s*(?:de\s*)?(\d{1,3})\b|\b(\d{1,3})\s*x\s*\d+(?:[.,]\d+)?\s*(?:cl|ml|l)\b/i);
      cajaDe = u > 1 ? Math.round(u) : mc ? Number(mc[1] || mc[2]) : 1;
    }
    out.push({ ref: cab.ref >= 0 ? String(f[cab.ref] ?? "").trim() : "", nombre, precio: limpio(v), cajaDe, columna: cab.columna });
  }
  return out;
}
export function filasTarifa(filas) {
  const cab = cabeceraTarifa(filas);
  if (cab) { const t = filasConCabecera(filas, cab); if (t.length) return t; }
  const out = [];
  for (const f of filas) {
    const t = filaTarifa(f);
    if (t && !NO_PRODUCTO.test(t.nombre)) out.push(t);
  }
  return out;
}
// Texto pegado (de Excel llega separado por tabuladores; de un mensaje, una línea por producto)
export function tarifaDeTexto(texto) {
  const lineas = String(texto || "").split(/\r?\n/).filter(l => l.trim());
  const sep = lineas.some(l => l.includes("\t")) ? "\t" : lineas.filter(l => l.split(";").length >= 2).length > lineas.length / 2 ? ";" : null;
  return filasTarifa(lineas.map(l => sep ? l.split(sep) : l));
}
// CSV (con «;» o «,» y comillas)
export function tarifaDeCsv(texto) {
  const lineas = String(texto || "").split(/\r?\n/).filter(l => l.trim());
  const sep = (lineas[0] || "").split(";").length > (lineas[0] || "").split(",").length ? ";" : ",";
  const celdas = (l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; };
  return filasTarifa(lineas.map(celdas));
}
// Excel .xlsx (es un zip de XML): primera hoja con datos → filas de celdas
const xmlTexto = (s) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
export function filasXlsx(bytes) {
  const z = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const leer = (n) => z[n] ? strFromU8(z[n]) : "";
  const compartidas = [...leer("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlTexto(m[1]));
  const hojas = Object.keys(z).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  for (const h of hojas) {
    const xml = leer(h);
    const filas = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
      const fila = [];
      for (const c of r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = c[1] || "", cuerpo = c[2] || "";
        // Excel no guarda las celdas vacías: la columna sale de la referencia («C7» → 3.ª)
        const letras = (at.match(/\br="([A-Z]+)\d+"/) || [])[1];
        const col = letras ? [...letras].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : fila.length;
        const v = (cuerpo.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val;
        if (/t="s"/.test(at)) val = compartidas[Number(v)] ?? "";
        else if (/t="inlineStr"/.test(at)) val = xmlTexto((cuerpo.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || "");
        // Números de Excel: se redondean (12,000000001 → 12) y se pasan a coma para que se lean como dinero
        else val = v != null ? (/^-?\d+(\.\d+)?(E-?\d+)?$/i.test(v) ? String(limpio(Number(v))).replace(".", ",") : xmlTexto(v)) : "";
        while (fila.length < col) fila.push("");
        fila[col] = val;
      }
      return fila;
    });
    if (filas.some(f => f.filter(Boolean).length >= 2)) return filas;
  }
  return [];
}
export const tarifaDeXlsx = (bytes) => filasTarifa(filasXlsx(bytes));
// PDF: el texto con posiciones (leerPdf) → una línea por altura
export function tarifaDePdf(paginas) {
  const filas = [];
  for (const pg of paginas) {
    const items = [...pg.items].sort((a, b) => b.y - a.y || a.x - b.x);
    let actual = [], y = null;
    for (const it of items) {
      if (y != null && Math.abs(it.y - y) > 2.5) { filas.push(actual.sort((a, b) => a.x - b.x).map(i => i.s)); actual = []; }
      actual.push(it); y = it.y;
    }
    if (actual.length) filas.push(actual.sort((a, b) => a.x - b.x).map(i => i.s));
  }
  return filasTarifa(filas.map(f => f.length > 1 ? f : f[0]));
}

/* ===================== 3) UNIR CON LOS PRODUCTOS DE LA NOCHE ===================== */
const claveDe = (nombre) => reconocer(nombre).producto;
// Artículo ya existente para un producto del diccionario (mismo marca+variedad), o por el mismo nombre
export function articuloDe(p, articulos) {
  return articulos.find(a => claveDe(a.nombre)?.id === p.id) || articulos.find(a => normalizar(a.nombre) === normalizar(p.nombre)) || null;
}
export function articuloPorNombre(nombre, articulos) { const n = normalizar(nombreLibre(nombre)); return n ? articulos.find(a => normalizar(a.nombre) === n) || null : null; }

// Parecido entre dos nombres desconocidos (palabras en común)
// Palabras que muchas marcas comparten y no identifican el producto
const COMUNES = new Set(["gran", "reserva", "anejo", "extra", "viejo", "especial", "original", "premium", "blanco", "dorado", "negro", "rosa", "rose", "pink", "black", "white", "gold", "silver",
  "ginebra", "whisky", "vodka", "tequila", "licor", "crema", "botella", "caja", "pack", "litro", "litros", "sabor", "classic", "clasico", "clasica", "london", "label"]);
function parecido(a, b) {
  const sig = (t) => new Set(normalizar(t).split(" ").filter(w => w.length > 3 && !COMUNES.has(w) && !/^\d+$/.test(w)));
  const A = sig(a), Bs = sig(b);
  if (!A.size || !Bs.size) return 0;
  let c = 0; A.forEach(w => { if (Bs.has(w)) c++; });
  return c / Math.min(A.size, Bs.size);
}

// Cada línea de la tarifa → el producto de la noche al que corresponde (o ninguno)
// noche: artículos de esta fiesta · alias: elecciones de esta fiesta
export function emparejarTarifa(lineas, noche, { alias = {} } = {}) {
  const info = noche.map(a => ({ a, p: claveDe(a.nombre) }));
  const out = lineas.map((l, i) => {
    const r = reconocer(l.nombre);
    const elegido = alias[normalizar(l.nombre)];
    if (elegido && noche.some(a => a.id === elegido)) return { ...l, i, producto: r.producto, articuloId: elegido, confianza: "alta" };
    const p = r.producto;
    let cand = [], conf = "duda";
    if (p && !p.generico) {
      cand = info.filter(x => x.p?.id === p.id); conf = "alta";
      // Lo pegado sin marca («tequila», «tónica»): casa con la línea de la tarifa que tenga su etiqueta
      if (!cand.length) { cand = info.filter(x => x.p?.generico && p.gen.includes(x.p.gen[0])); conf = "media"; }
    } else if (p?.generico) { cand = info.filter(x => x.p?.gen?.includes(p.gen[0])); conf = "media"; }
    if (!cand.length) {
      const sim = info.map(x => ({ x, s: parecido(l.nombre, x.a.nombre) })).filter(y => y.s >= 0.6).sort((a, b) => b.s - a.s);
      if (sim.length && (sim.length === 1 || sim[0].s > sim[1].s)) { cand = [sim[0].x]; conf = "media"; }
    }
    return { ...l, i, producto: p, articuloId: cand.length === 1 ? cand[0].a.id : null, confianza: cand.length === 1 ? conf : cand.length > 1 ? "duda" : "fuera", opciones: cand.map(x => x.a.id) };
  });
  // Un mismo producto no recibe dos precios sin preguntar: si dos líneas apuntan al mismo, se queda la más segura
  const rank = (l) => ({ alta: 2, media: 1 }[l.confianza] || 0);
  const mejor = {};
  out.forEach(l => { if (l.articuloId && (!mejor[l.articuloId] || rank(l) > rank(mejor[l.articuloId]))) mejor[l.articuloId] = l; });
  out.forEach(l => { if (l.articuloId && mejor[l.articuloId] !== l) { l.opciones = [l.articuloId]; l.articuloId = null; l.confianza = "duda"; } });
  return out;
}

/* ===================== 4) PRECIOS DE LA NOCHE ===================== */
// Precio sin IVA por unidad: si la tarifa lleva IVA se le quita el de la familia; si es por caja, se reparte
export function precioUnidad({ precio, cajaDe = 1, conIva = false, iva = 21 }) {
  const u = Number(precio) / (cajaDe > 1 ? cajaDe : 1);
  return r4(conIva ? u / (1 + (Number(iva) || 0) / 100) : u);
}
// Artículos de la noche: los que tienen stock apuntado en esta fiesta o precio de esta fiesta
export function articulosNoche({ articulos = [], movimientos = [], precios = {} }) {
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const conMov = new Set(movimientos.filter(m => m.tipo !== "anulacion" && !anulados.has(m.id)).map(m => m.articuloId));
  return articulos.filter(a => conMov.has(a.id) || precios[a.id]);
}
export { productoPorId };


/* ===================== 4) MENSAJE DURANTE LA NOCHE: REPOSICIÓN Y RECUENTO FINAL ===================== */
// El mensaje se cruza SOLO con las bebidas de esta fiesta (las que entraron o ya se contaron). Regla: nunca mezclar.
//  · Si el texto apunta a una sola bebida de la noche → esa.
//  · Si puede ser dos (p. ej. «larios» y en la noche hay Larios 1 L y Larios 12) → «¿Cuál es?» con esas opciones.
//  · Si no está en la noche pero sí en el catálogo → se propone, avisando de que no estaba en el stock inicial.
const SIN_SENTIDO = new Set(["de", "del", "la", "el", "los", "las", "y", "con", "botella", "botellas", "bot", "ud", "uds", "unidad", "unidades", "caja", "cajas", "lata", "latas", "cl", "ml", "l", "retornable", "pet", "cristal", "barra", "quedan", "queda", "hay", "mas", "repon", "repone", "reponer", "reposicion",
  "grande", "grandes", "pequena", "pequenas", "pequeno", "pequenos", "peque", "mini", "botellin", "botellines", "vidrio", "litro", "litros"]);
// «cocas» → «coca», «tonicas» → «tonica», «limones» → «limon»
const singular = (w) => w.length > 4 && w.endsWith("es") && !/[aeiou]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w;
const palabras = (t) => normalizar(t).split(" ").filter(w => w.length >= 3 && !/^\d+$/.test(w) && !SIN_SENTIDO.has(w));
// ¿Todas las palabras escritas están en el nombre del artículo? (exactas, empezando igual o con una falta)
export function casaPalabras(escrito, nombre) {
  const ws = palabras(escrito), ns = normalizar(nombre).split(" ").filter(Boolean);
  if (!ws.length) return false;
  return ws.every(w => { const v = singular(w); return ns.some(n => n === w || n.startsWith(w) || n.startsWith(v) || parecida(w, n) > 0 || parecida(v, n) > 0); });
}
const idProducto = (nombre) => reconocer(nombre).producto?.id || null;
// Tamaño en ml escrito en un nombre: «237 ml», «2 L», «33 cl», «1,5 L»
const mlDe = (t) => { const m = String(t).toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|l|lt|litros?)\b/); if (!m) return null; const v = parseFloat(m[1].replace(",", ".")); return m[2] === "ml" ? v : m[2] === "cl" ? v * 10 : v * 1000; };
// Entre varias bebidas parecidas, ¿el texto dice cuál? Por tamaño («237», «1l», «33cl»), «grande»/«pequeña», «lata», «pet», «retornable»
export function desempatar(texto, cands) {
  const t = " " + String(texto).toLowerCase().replace(/^\s*\d+(?:[.,]\d+)?\s*(?:x\s*)?/, "") + " ";
  const conMl = cands.map(a => ({ a, ml: mlDe(a.nombre) }));
  let quedan = cands;
  const escrito = mlDe(t);
  if (escrito != null) quedan = conMl.filter(x => x.ml != null && Math.abs(x.ml - escrito) < 1).map(x => x.a);
  else {
    const nums = [...t.matchAll(/\b(\d+(?:[.,]\d+)?)\b/g)].map(m => parseFloat(m[1].replace(",", ".")));
    if (nums.length) { const f = conMl.filter(x => nums.some(n => (x.ml != null && [n, n * 10, n * 1000].some(v => Math.abs(v - x.ml) < 1)) || new RegExp(`\\b${String(n).replace(".", "[.,]")}\\b`).test(x.a.nombre))).map(x => x.a); if (f.length) quedan = f; }
  }
  const tiene = (re) => re.test(sinTildes(t));
  const filtra = (re) => { const f = quedan.filter(a => re.test(sinTildes(a.nombre))); if (f.length) quedan = f; };
  if (tiene(/\blatas?\b/)) filtra(/\blata\b/);
  if (tiene(/\bpet\b/)) filtra(/\bpet\b/);
  if (tiene(/\b(retornables?|cristal|vidrio|botellin(es)?)\b/)) filtra(/retornable|cristal|vidrio/);
  const ord = (dir) => { const c = quedan.map(a => ({ a, ml: mlDe(a.nombre) })).filter(x => x.ml != null); if (c.length === quedan.length && c.length > 1) { c.sort((x, y) => dir * (x.ml - y.ml)); if (c[0].ml !== c[1].ml) quedan = [c[0].a]; } };
  if (tiene(/\b(grandes?|litro|litros)\b/)) ord(-1);
  else if (tiene(/\b(pequen[ao]s?|peque|mini|botellin(es)?)\b/)) ord(1);
  return quedan.length < cands.length ? quedan : cands;
}
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const marcaDe = (nombre) => reconocer(nombre).producto?.marca || null;

export function cruzarConNoche(texto, { articulos = [], enNoche = new Set(), alias = {} } = {}) {
  const noche = articulos.filter(a => enNoche.has(a.id));
  const conArt = (f, a, confianza, extra = {}) => ({ ...f, articuloId: a.id, nombreNuevo: a.nombre, familia: a.familia, unidad: a.unidad, ml: a.ml, confianza, candidatos: [], fueraNoche: !enNoche.has(a.id),
    cajaDe: f.cajas ? (a.porCaja > 1 ? a.porCaja : f.cajaDe) : 1, unidades: f.cantidad != null ? Math.round(f.cantidad * (f.cajas ? (a.porCaja > 1 ? a.porCaja : f.cajaDe) : 1) * 1000) / 1000 : null, ...extra });
  // Varias posibles: si el texto dice cuál (tamaño, lata…) se elige esa; si no, se pregunta
  const duda = (f, cands) => { const d = desempatar(f.texto, cands); if (d.length === 1) return conArt(f, d[0], "media", { desempate: true }); return { ...f, articuloId: null, confianza: "duda", candidatos: d, fueraNoche: false }; };
  // Las líneas que no nombran ninguna bebida («Barra 1:», «Quedan:», «Reposición») se saltan
  return interpretarLista(texto, { articulos, alias }).filter(f => palabras(f.nombre).length > 0 || f.producto).map(f => {
    const elegidoAntes = alias[normalizar(f.nombre)];
    if (elegidoAntes) { const a = articulos.find(x => x.id === elegidoAntes); if (a) return conArt(f, a, "alta"); }
    // 0) Escrito igual que el nombre de una bebida de la noche («tequila», «refresco de naranja»)
    const igual = (t) => palabras(t).map(singular).join(" ");
    const exacto = noche.filter(a => igual(a.nombre) === igual(f.nombre));
    if (exacto.length === 1) return conArt(f, exacto[0], "alta");
    const p = f.producto;
    // 1) Mismo producto exacto en la noche (marca + variedad)
    // (lo genérico, como «tónica», también casa con las de marca que son de ese tipo: Schweppes Tónica)
    const mismos = p ? noche.filter(a => { const q = reconocer(a.nombre).producto; return q && (q.id === p.id || (p.generico && (q.gen || []).includes(p.gen[0]))); }) : [];
    if (mismos.length > 1) return duda(f, mismos);
    // Marca escrita sin variedad clara («larios») y en la noche hay varias de esa marca → preguntar
    const marca = p?.marca || f.opciones?.[0]?.marca || null;
    const deMarca = marca ? noche.filter(a => marcaDe(a.nombre) === marca) : [];
    if (mismos.length === 1) {
      if (f.confianza !== "alta" && deMarca.length > 1) return duda(f, deMarca);
      return conArt(f, mismos[0], f.confianza === "alta" ? "alta" : "media");
    }
    if (deMarca.length === 1) return conArt(f, deMarca[0], "media");
    if (deMarca.length > 1) return duda(f, deMarca);
    // 2) Por palabras con los nombres de la noche («negrita», «tanque», «fresa»)
    const porPal = noche.filter(a => casaPalabras(f.nombre, a.nombre));
    if (porPal.length === 1) return conArt(f, porPal[0], "media");
    if (porPal.length > 1) return duda(f, porPal);
    // 3) Fuera de la noche: del catálogo, avisando
    if (f.articuloId) { const a = articulos.find(x => x.id === f.articuloId); if (a) return conArt(f, a, "media"); }
    return { ...f, candidatos: [], fueraNoche: true, confianza: f.confianza === "alta" ? "media" : f.confianza };
  });
}
// Varias líneas de la misma bebida (barra 1, barra 2…) → una por bebida, sumando
export function sumarPorArticulo(filas) {
  const m = new Map();
  filas.forEach(f => { if (!f.articuloId || !(f.unidades > 0)) return; const x = m.get(f.articuloId) || { articuloId: f.articuloId, nombre: f.nombreNuevo, unidades: 0, lineas: [] }; x.unidades = Math.round((x.unidades + f.unidades) * 1000) / 1000; x.lineas.push(f); m.set(f.articuloId, x); });
  return [...m.values()];
}
