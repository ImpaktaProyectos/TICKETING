import { reconocer, normalizar } from "./marcas.js";
// ===================== CRM · STOCK · modelo y cálculos =====================
// Consumo real       = entradas − devoluciones − recuento final
// Consumo justificado = ventas TPV × receta + invitaciones × receta + mermas + consumo interno
// Diferencia          = real − justificado   (se muestra a coste; nunca se llama "robo")
// Sin depender de la interfaz (se puede probar con node)
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const isInvite = (s) => !!(s && (s.invite || /^invitacion/.test(s.pago || "")));

export const FAMILIAS = [
  { k: "destilado", t: "Destilados y licores", corto: "Destilados", i: "bottle", c: "#a855f7", medida: "ml" },
  { k: "refresco", t: "Refrescos", corto: "Refrescos", i: "soda", c: "#ff5a3c", medida: "ml" },
  { k: "cerveza", t: "Cerveza", corto: "Cerveza", i: "beer", c: "#eab308", medida: "ud" },
  { k: "agua", t: "Agua", corto: "Agua", i: "drop", c: "#0ea5e9", medida: "ud" },
  { k: "energetica", t: "Energéticas", corto: "Energéticas", i: "bolt", c: "#22d3a6", medida: "ud" },
  { k: "vaso", t: "Vasos", corto: "Vasos", i: "cup", c: "#94a3b8", medida: "ud" },
  { k: "envase", t: "Envases retornables", corto: "Envases", i: "crate", c: "#64748b", medida: "ud", noAudita: true },
  { k: "otros", t: "Otros", corto: "Otros", i: "dots", c: "#838aa0", medida: "ud" },
];
export const famInfo = (k) => FAMILIAS.find(f => f.k === k) || FAMILIAS[FAMILIAS.length - 1];
// ===== Clasificación por tipo de bebida (para buscar y ordenar: rones juntos, ginebras juntas…) =====
// Se deduce del nombre. El orden de la lista es el orden en que se enseñan los grupos.
// Los chupitos se miran antes que el resto: «Tequila de fresa» o «Whisky Fireball» van a Chupitos.
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const SUBTIPOS = {
  destilado: [
    { k: "chupito", t: "Chupitos y licores", re: /\b(jager\w*|jaeger\w*|fireball|chupito|licor|crema de|baileys|orujo|hierbas|pacharan|ruavieja|sambuca|absenta|cazalla|piruleta|melocoton|manzana verde|limoncello|amaretto|tia maria|kalhua|kahlua|malibu|de fresa|fresa|sabores?|shot)\b/ },
    { k: "ginebra", t: "Ginebras", re: /\b(ginebra|gin|beefeater|bombay|tanqueray|larios|master'?s|seagram'?s|hendrick'?s|puerto de indias|nordes|brockmans|gordon'?s|bulldog|citadelle|g'?vine)\b/ },
    { k: "ron", t: "Rones", re: /\b(ron|rum|bacardi|barcelo|brugal|havana|negrita|cacique|matusalem|legendario|santa teresa|captain morgan|zacapa|diplomatico|pampero|kraken)\b/ },
    { k: "vodka", t: "Vodkas", re: /\b(vodka|absolut|smirnoff|eristoff|grey goose|belvedere|stolichnaya|ciroc|moskovskaya)\b/ },
    { k: "whisky", t: "Whiskies", re: /\b(whisky|whiskey|ballantine'?s|j ?& ?b|johnnie walker|jameson|jack daniel'?s|cutty sark|dyc|chivas|dewar'?s|white label|bold crew|four roses|jim beam|famous grouse|glenfiddich|macallan)\b/ },
    { k: "tequila", t: "Tequilas", re: /\b(tequila|mezcal|jose cuervo|patron|olmeca|sierra)\b/ },
    { k: "brandy", t: "Brandy y coñac", re: /\b(brandy|cognac|conac|veterano|soberano|torres|carlos i|magno|terry)\b/ },
    { k: "vino", t: "Vermut, vinos y cava", re: /\b(vermut|vermouth|martini|vino|cava|champagne|champan|moet|lambrusco|sangria|tinto|blanco|rosado)\b/ },
  ],
  refresco: [
    { k: "tonica", t: "Tónicas", re: /\b(tonica|tonic|fever)\b/ },
    { k: "cola", t: "Colas", re: /\b(cola|pepsi)\b/ },
    { k: "limalimon", t: "Lima-limón", re: /\b(sprite|7 ?up|seven ?up|lima)\b/ },
    { k: "limon", t: "Limón", re: /\b(limon|lemon)\b/ },
    { k: "naranja", t: "Naranja", re: /\b(naranja|orange|kas)\b/ },
    { k: "ginger", t: "Ginger ale", re: /\b(ginger)\b/ },
    { k: "zumo", t: "Zumos", re: /\b(zumo|juice|granini|pina|melocoton|tomate)\b/ },
  ],
};
const OTRO_SUB = { destilado: "Otros destilados", refresco: "Otros refrescos" };
// Orden en pantalla (el de arriba es el orden en que se buscan; los chupitos se enseñan al final de los destilados)
const ORDEN_SUB = { destilado: ["ginebra", "ron", "vodka", "whisky", "tequila", "brandy", "vino", "chupito"] };
// Tipo de bebida de un artículo: { k, t, orden }. Las familias sin subtipos (cerveza, agua…) devuelven un único grupo.
export function subtipoDe(a) {
  const lista = SUBTIPOS[a?.familia];
  if (!lista) return { k: a?.familia || "otros", t: "", orden: 0 };
  const n = sinTildes(a.nombre);
  const i = lista.findIndex(x => x.re.test(n));
  const ord = (k, j) => { const o = ORDEN_SUB[a.familia]; return o ? o.indexOf(k) : j; };
  return i >= 0 ? { k: lista[i].k, t: lista[i].t, orden: ord(lista[i].k, i) } : { k: "otro", t: OTRO_SUB[a.familia], orden: lista.length };
}
const ordenFam = (k) => { const i = FAMILIAS.findIndex(f => f.k === k); return i < 0 ? FAMILIAS.length : i; };
const porNombre = (x, y) => String(x || "").localeCompare(String(y || ""), "es", { numeric: true, sensitivity: "base" });
// Compara dos artículos: familia → tipo de bebida → nombre de la A a la Z
export function compararArticulos(a, b) {
  return ordenFam(a?.familia) - ordenFam(b?.familia) || subtipoDe(a).orden - subtipoDe(b).orden || porNombre(a?.nombre, b?.nombre);
}
// Ordena cualquier lista (artículos, apuntes, filas…) diciendo cómo sacar el artículo de cada elemento
export const ordenarPorBebida = (items, art = (x) => x) => [...items].sort((x, y) => compararArticulos(art(x), art(y)));
// Agrupa: [{ fam, subs: [{ sub, items }] }] ya ordenado
export function agruparPorBebida(items, art = (x) => x) {
  const out = [];
  ordenarPorBebida(items, art).forEach(it => {
    const a = art(it), fam = famInfo(a?.familia), sub = subtipoDe(a);
    let g = out[out.length - 1];
    if (!g || g.fam.k !== fam.k) { g = { fam, subs: [], n: 0 }; out.push(g); }
    let s = g.subs[g.subs.length - 1];
    if (!s || s.sub.k !== sub.k) { s = { sub, items: [] }; g.subs.push(s); }
    s.items.push(it); g.n++;
  });
  return out;
}
// Lo que entró de cada bebida en la noche, separando el stock inicial de las reposiciones (sin lo anulado)
// → { [articuloId]: { inicial, repuesto, total, devuelto, merma, interno } }
export function entradasNoche(movimientos = []) {
  const anul = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const o = {};
  movimientos.forEach(m => {
    if (m.tipo === "anulacion" || anul.has(m.id)) return;
    const x = o[m.articuloId] || (o[m.articuloId] = { inicial: 0, repuesto: 0, total: 0, devuelto: 0, merma: 0, interno: 0 });
    const q = Number(m.cantidad) || 0;
    if (m.tipo === "entrada" && m.origen === "reposicion") x.repuesto = r2(x.repuesto + q);
    else if (m.tipo === "entrada" || m.tipo === "traspaso_entrada") x.inicial = r2(x.inicial + q);
    else if (m.tipo === "devolucion" || m.tipo === "traspaso_salida") x.devuelto = r2(x.devuelto + q);
    else if (m.tipo === "merma") x.merma = r2(x.merma + q);
    else if (m.tipo === "interno") x.interno = r2(x.interno + q);
    x.total = r2(x.inicial + x.repuesto);
  });
  return o;
}
// ===== Recuento por vacíos =====
// En refrescos, cervezas, aguas y energéticas se puede contar lo que queda (cajas llenas) o lo gastado (cajas y botellas vacías).
export const POR_VACIOS = new Set(["refresco", "cerveza", "agua", "energetica"]);
// De cada artículo: lo que debería haber delante entre llenas y vacías = entró − devuelto antes del recuento − roto
export function entreLlenasYVacias(movimientos = []) {
  const anul = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId)), o = {};
  movimientos.forEach(m => {
    if (m.tipo === "anulacion" || anul.has(m.id)) return;
    const q = Number(m.cantidad) || 0;
    const signo = m.tipo === "entrada" || m.tipo === "traspaso_entrada" ? 1 : m.tipo === "merma" || ((m.tipo === "devolucion" || m.tipo === "traspaso_salida") && !m.trasRecuento) ? -1 : 0;
    o[m.articuloId] = r2((o[m.articuloId] || 0) + signo * q);
  });
  return o;
}
// Las líneas contadas por vacíos pasan a «lo que queda» (total, cajas y sueltas llenas), siempre con las entradas al día:
// si después se apunta una reposición, lo gastado no cambia y lo que queda sube.
export function aplicarVacias(lineas = [], movimientos = [], articulos = []) {
  if (!lineas.some(l => l.vacias != null)) return lineas;
  const hay = entreLlenasYVacias(movimientos), porCaja = Object.fromEntries(articulos.map(a => [a.id, a.porCaja || 1]));
  return lineas.map(l => {
    if (l.vacias == null) return l;
    const queda = r2((hay[l.articuloId] || 0) - l.vacias), total = Math.max(0, queda), pc = porCaja[l.articuloId] || 1;
    const cajas = pc > 1 ? Math.floor(total / pc + 1e-9) : 0;
    return { ...l, cajasVacias: l.cajas, sueltasVacias: l.sueltas, total, cajas, sueltas: r2(total - cajas * pc), abierta: 0, vaciasDeMas: queda < -0.001 ? r2(-queda) : 0 };
  });
}
// ===== Bebidas repetidas =====
// Dos artículos son la MISMA bebida si son el mismo producto (marca + variedad, o el mismo nombre sin medidas),
// del mismo tamaño (ml) y del mismo envase (lata, PET, retornable, brik). «Ron Negrita 70 cl» = «Negrita 700 ml»;
// «Larios 1 L» ≠ «Larios 70 cl»; «Estrella lata» ≠ «Estrella retornable».
const envaseDe = (n) => { const t = String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); return /\blatas?\b/.test(t) ? "lata" : /\bpet\b/.test(t) ? "pet" : /\bbrik\b/.test(t) ? "brik" : /retornable|\bvidrio\b|\bcristal\b/.test(t) ? "retornable" : ""; };
const mlNombre = (n) => { const m = String(n || "").toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|l|lt|litros?)\b/); if (!m) return null; const v = parseFloat(m[1].replace(",", ".")); return Math.round(m[2] === "ml" ? v : m[2] === "cl" ? v * 10 : v * 1000); };
export function claveBebida(a) {
  if (!a) return "";
  const r = reconocer(a.nombre || "");
  const p = r.producto;
  // Las palabras que sobran («vanilla» en «Absolut Vanilla») distinguen: no se juntan con «Absolut»
  const extra = (r.sobran || []).filter(w => !/^(botellas?|retornable|lata|pet|brik|vidrio|cristal|ml|cl|l|lt|litros?|de|del|la|el)$/.test(w)).sort().join(" ");
  const base = p && !p.generico ? p.id + (extra ? "+" + extra : "") : normalizar(a.nombre || "").replace(/\b(botella|botellas|retornable|lata|pet|brik|vidrio|cristal)\b/g, " ").replace(/\s+/g, " ").trim();
  const ml = a.ml != null && a.ml !== "" ? Math.round(Number(a.ml)) : mlNombre(a.nombre);
  return `${a.familia || ""}|${base}|${ml ?? ""}|${envaseDe(a.nombre) || (a.unidad === "lata" ? "lata" : "")}`;
}
// Grupos de artículos activos repetidos: [[a, b], …] (el primero es el que se queda: el que más se usa o el del proveedor)
export function bebidasRepetidas(articulos = [], usos = {}) {
  const g = {};
  articulos.filter(a => a.activo !== false && a.familia !== "envase").forEach(a => { (g[claveBebida(a)] ||= []).push(a); });
  return Object.values(g).filter(x => x.length > 1).map(x => [...x].sort((a, b) => (usos[b.id] || 0) - (usos[a.id] || 0) || (b.codigo ? 1 : 0) - (a.codigo ? 1 : 0) || String(a.nombre).length - String(b.nombre).length));
}
// ¿Ya existe esta bebida? (para no crear una repetida)
export const bebidaExistente = (nueva, articulos = []) => articulos.find(a => a.id !== nueva.id && a.activo !== false && claveBebida(a) === claveBebida(nueva)) || null;
// Tras unir dos artículos: los precios y las elecciones de cada fiesta (sala) pasan del que sobra al que queda.
// Si el que queda ya tenía precio en esa fiesta, se respeta el suyo.
export function pasarSala(salaPorEvento = {}, sobraId, quedaId) {
  const out = {};
  Object.entries(salaPorEvento || {}).forEach(([evId, s]) => {
    if (!s || typeof s !== "object") { out[evId] = s; return; }
    const n = { ...s };
    if (s.precios && s.precios[sobraId] !== undefined) {
      const { [sobraId]: viejo, ...resto } = s.precios;
      n.precios = { ...resto, [quedaId]: resto[quedaId] !== undefined ? resto[quedaId] : viejo };
    }
    if (s.alias && Object.values(s.alias).includes(sobraId)) n.alias = Object.fromEntries(Object.entries(s.alias).map(([k, v]) => [k, v === sobraId ? quedaId : v]));
    out[evId] = n;
  });
  return out;
}
// Búsqueda sin tildes ni mayúsculas: por nombre, código, tipo de bebida («ron», «ginebras») o familia («refrescos»)
export function buscaArticulo(a, q) {
  const t = sinTildes(q).trim();
  if (!t) return true;
  const sub = subtipoDe(a), fam = famInfo(a?.familia);
  const texto = sinTildes(`${a?.nombre || ""} ${a?.codigo || ""} ${sub.t || ""} ${sub.k} ${fam.t} ${fam.corto}`);
  return t.split(/\s+/).every(p => texto.includes(p));
}
export const UNIDADES = [{ k: "botella", t: "Botella", pl: "botellas" }, { k: "lata", t: "Lata", pl: "latas" }, { k: "unidad", t: "Unidad", pl: "unidades" }, { k: "caja", t: "Caja", pl: "cajas" }, { k: "brik", t: "Brik", pl: "briks" }, { k: "barril", t: "Barril", pl: "barriles" }];
export const uniTxt = (k, n) => { const u = UNIDADES.find(x => x.k === k) || UNIDADES[2]; return Math.abs(n) === 1 ? u.t.toLowerCase() : u.pl; };
// Cantidad para leer de un vistazo. Refrescos, cervezas, aguas y energéticas: en cajas (grande) y en botellas (pequeño).
// 144 de cajas de 24 → { g: "6 cajas", p: "144 botellas" }; 126 → { g: "5 cajas + 6", p: "126 botellas" }. Lo demás, solo botellas.
export function enCajas(a, v) {
  const q = Number(v) || 0, pc = a?.porCaja || 1, uds = `${num(q)} ${uniTxt(a?.unidad, q)}`;
  if (pc <= 1 || q < pc || !POR_VACIOS.has(a?.familia)) return { g: uds, p: "" };
  const cajas = Math.floor(q / pc + 1e-9), sueltas = r2(q - cajas * pc);
  return { g: `${cajas} ${cajas === 1 ? "caja" : "cajas"}${sueltas ? ` + ${num(sueltas)}` : ""}`, p: uds };
}
export const enCajasTxt = (a, v) => { const x = enCajas(a, v); return x.p ? `${x.g} · ${x.p}` : x.g; };
// Los cuatro pasos del stock y en cuál se está (actual = -1 cuando ya está todo). Reponer es opcional: no frena si ya se está contando.
export function pasosStock({ sala = false, hayStock = false, repuesto = false, conteo = false, sellado = false, cerrado = false }) {
  const pasos = [
    { k: "entradas", t: "Empezar", hecho: hayStock },
    { k: "reponer", t: "Reponer", hecho: hayStock && (repuesto || conteo || sellado) },
    { k: "recuento", t: "Contar", hecho: sellado },
    { k: sala ? "consumido" : "sobrante", t: sala ? "Pagar" : "Lo que sobra", hecho: sellado && cerrado },
  ];
  return { pasos, actual: pasos.findIndex(p => !p.hecho) };
}
export const TIPOS_MOV = [
  { k: "entrada", t: "Entrada", largo: "Entrada de mercancía", i: "plus", c: "var(--green)", ink: "#04241b" },
  // Reposición: bebida que se mete en las barras durante la noche (almacén de la sala, otra barra…).
  // En la base de datos es una entrada con origen «reposicion»: cuenta exactamente igual que una entrada.
  { k: "reposicion", t: "Reposición", largo: "Reposición durante la noche", i: "box", c: "#14b8a6", ink: "#fff" },
  { k: "devolucion", t: "Devolución", largo: "Devolución al proveedor", i: "truck", c: "#3b82f6", ink: "#fff" },
  { k: "merma", t: "Merma", largo: "Merma o rotura", i: "alert", c: "var(--amber)", ink: "#1a1205" },
  { k: "interno", t: "Consumo interno", largo: "Consumo interno (personal, artistas)", i: "users", c: "#a855f7", ink: "#fff" },
];
const TIPOS_EXTRA = [
  { k: "traspaso_entrada", t: "Del almacén", largo: "Traído del almacén", i: "box", c: "#14b8a6", ink: "#fff" },
  { k: "traspaso_salida", t: "Al almacén", largo: "Guardado en el almacén", i: "box", c: "#64748b", ink: "#fff" },
];
// Clase de un apunte para enseñarlo (una entrada con origen «reposicion» se ve como Reposición)
export const claseMov = (m) => (m && m.origen === "reposicion" ? "reposicion" : m?.tipo);
export const tipoInfo = (k) => TIPOS_MOV.find(t => t.k === k) || TIPOS_EXTRA.find(t => t.k === k) || TIPOS_MOV[0];
// toleranciaPct: diferencia que se da por normal al cuadrar (goteo, espuma, botellas «casi vacías»). Mínimo media botella.
export const STOCK_DEF = { copaMl: 50, chupitoMl: 30, refrescoMl: 200, botellaMl: 700, toleranciaPct: 3 };
export const stockCfg = (ajustes) => ({ ...STOCK_DEF, ...((ajustes || {}).stock || {}) });

// Formato legible de un número (coma decimal, sin ceros sobrantes)
export const num = (v, d = 2) => { const x = r2(Number(v) || 0); return x.toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" }); };
// Cantidad de una familia en su medida (ml → litros)
export const medidaTxt = (fam, v) => (famInfo(fam).medida === "ml" ? `${num(v / 1000, 1)} L` : `${num(v, 1)} ud`);
// Cantidad de un artículo en cajas + sueltas: "30 cajas = 720 botellas"
export function cantTxt(a, unidades) {
  const u = Number(unidades) || 0;
  if (!a || a.porCaja <= 1) return `${num(u, 2)} ${uniTxt(a?.unidad, u)}`;
  const cajas = Math.floor(u / a.porCaja + 1e-9), sueltas = r2(u - cajas * a.porCaja);
  const partes = [cajas ? `${num(cajas, 0)} ${cajas === 1 ? "caja" : "cajas"}` : null, sueltas ? `${num(sueltas, 2)} sueltas` : null].filter(Boolean).join(" + ");
  return `${partes || "0"} = ${num(u, 2)} ${uniTxt(a.unidad, u)}`;
}
// Medida de un artículo en su familia: ml por unidad (familias en ml) o 1
export const factor = (a) => (famInfo(a.familia).medida === "ml" ? (Number(a.ml) || 0) : 1);
// Envase de un artículo: cristal retornable (con fianza), cristal, plástico (PET), lata o brik. Sale de cómo se cuenta y del nombre.
export function materialDe(a) {
  if (!a) return null;
  const n = String(a.nombre || "").toUpperCase(), f = a.familia;
  if (f === "envase" || f === "vaso" || f === "otros") return null;
  if (a.unidad === "lata" || /\bLATA\b/.test(n)) return "lata";
  if (a.unidad === "brik" || /\bBRIK\b|TETRA/.test(n)) return "brik";
  if (a.unidad === "barril" || /BARRIL|\bKEG\b/.test(n)) return "barril";
  if (/\bPET\b|PL[AÁ]STICO/.test(n)) return "plástico (PET)";
  if (a.retornable) return "cristal retornable";
  if (f === "destilado" || /CRISTAL|VIDRIO|\bNR\b|NO RETORN/.test(n)) return "cristal";
  return null;
}
export const formato = (a) => [a.ml ? (a.ml >= 1000 ? `${num(a.ml / 1000, 2)} L` : `${a.ml} ml`) : null, materialDe(a), a.porCaja > 1 ? `caja de ${a.porCaja}` : null].filter(Boolean).join(" · ");

// Formatos habituales en hostelería en España, para dar de alta un artículo con un toque.
// (Se pueden cambiar después: cada proveedor tiene los suyos.)
export const FORMATOS_TIPICOS = {
  destilado: [
    { t: "Botella 70 cl", unidad: "botella", ml: 700, porCaja: 1 }, { t: "Botella 1 L", unidad: "botella", ml: 1000, porCaja: 1 },
    { t: "Botella 1,5 L", unidad: "botella", ml: 1500, porCaja: 1 }, { t: "Caja de 6 × 70 cl", unidad: "botella", ml: 700, porCaja: 6 },
  ],
  refresco: [
    { t: "20 cl cristal retornable · caja 24", unidad: "botella", ml: 200, porCaja: 24, retornable: true },
    { t: "23,7 cl cristal retornable · caja 24", unidad: "botella", ml: 237, porCaja: 24, retornable: true },
    { t: "Lata 33 cl · pack 24", unidad: "lata", ml: 330, porCaja: 24 },
    { t: "PET 1 L · pack 12", unidad: "botella", ml: 1000, porCaja: 12, pet: true },
    { t: "PET 2 L · pack 6", unidad: "botella", ml: 2000, porCaja: 6, pet: true },
  ],
  cerveza: [
    { t: "Tercio (1/3) cristal retornable · caja 24", unidad: "botella", ml: 330, porCaja: 24, retornable: true },
    { t: "Quinto (1/5) cristal retornable · caja 24", unidad: "botella", ml: 200, porCaja: 24, retornable: true },
    { t: "Lata 33 cl · pack 24", unidad: "lata", ml: 330, porCaja: 24 },
    { t: "Botellín 25 cl cristal · pack 24", unidad: "botella", ml: 250, porCaja: 24 },
  ],
  agua: [
    { t: "33 cl cristal · caja 12", unidad: "botella", ml: 330, porCaja: 12 }, { t: "50 cl PET · pack 24", unidad: "botella", ml: 500, porCaja: 24, pet: true },
    { t: "1,5 L PET · pack 6", unidad: "botella", ml: 1500, porCaja: 6, pet: true },
  ],
  energetica: [{ t: "Lata 25 cl · pack 24", unidad: "lata", ml: 250, porCaja: 24 }, { t: "Lata 50 cl · pack 12", unidad: "lata", ml: 500, porCaja: 12 }],
};

// ---- Recetas: sugerencia por el nombre del producto del TPV ----
export function sugerirReceta(nombre, cfg = STOCK_DEF) {
  const n = String(nombre || "").toLowerCase();
  if (/entrada|ticket|taquilla|guardarropa|pulsera|reserva|acceso|parking|consumici[oó]n|bono/.test(n)) return [];
  if (/chupit|shot|chupi/.test(n)) return [{ familia: "destilado", cantidad: cfg.chupitoMl }];
  if (/copa|cubata|combinad|gin|\bron\b|whisk|vodka|tequila|premium|c[oó]ctel|cocktail|mojito/.test(n)) return [{ familia: "destilado", cantidad: cfg.copaMl }, { familia: "refresco", cantidad: cfg.refrescoMl }];
  if (/cerve|ca[ñn]a|tercio|botell[ií]n|estrella|mahou|heineken|alhambra|amstel|cruzcampo|lata/.test(n)) return [{ familia: "cerveza", cantidad: 1 }];
  if (/agua/.test(n)) return [{ familia: "agua", cantidad: 1 }];
  if (/red ?bull|energ|monster|contact|burn/.test(n)) return [{ familia: "energetica", cantidad: 1 }];
  if (/refresc|coca|fanta|sprite|t[oó]nica|schweppes|nestea|aquarius|zumo/.test(n)) return [{ familia: "refresco", cantidad: cfg.refrescoMl }];
  return null; // no sabemos: hay que decirlo
}
export const recetaTxt = (items, articulos = []) => !items ? "Sin receta" : items.length === 0 ? "No gasta stock" : items.map(it => {
  const f = famInfo(it.familia), a = it.articuloId ? articulos.find(x => x.id === it.articuloId) : null;
  const qty = f.medida === "ml" ? `${num(it.cantidad, 0)} ml` : `${num(it.cantidad, 2)}`;
  return `${qty} ${a ? a.nombre : f.corto.toLowerCase()}`;
}).join(" + ");

// ---- Reservados VIP: cada tarifa o extra sabe cuántas botellas lleva (configuración del evento) ----
export function botellasReservados(ev) {
  const c = ev?.style?.reservados || {};
  const out = {};
  [...(Array.isArray(c.tarifas) ? c.tarifas : []), ...(Array.isArray(c.extras) ? c.extras : [])].forEach(it => {
    const k = String(it?.nombre || "").trim().toUpperCase(); if (k) out[k] = Math.max(0, Number(it.botellas) || 0);
  });
  return out;
}
// Botellas de una venta de reservado por su nombre: tarifa exacta, «TARIFA · 3 BOT.» o «RESERVADO 3 BOT.» (reserva apuntada a mano)
export function botellasDeNombre(nombre, resBot) {
  const k = String(nombre || "").trim().toUpperCase();
  if (resBot[k] !== undefined) return resBot[k];
  const m = k.match(/^(.*) · (\d+) BOT\.$/); if (m && resBot[m[1]] !== undefined) return Number(m[2]);
  const q = k.match(/^RESERVADO(?: (\d+) BOT\.)?$/); if (q) return Number(q[1] || 0);
  return null;
}
export const recetaReservado = (botellas, cfg) => botellas > 0 ? [{ familia: "destilado", cantidad: botellas * (Number(cfg.botellaMl) || STOCK_DEF.botellaMl) }] : [];

// ---- Productos del TPV del evento con lo vendido (los bonos se descomponen en sus productos) ----
export function productosEvento(ev, sales) {
  const out = {};
  const add = (name, campo, q) => { const k = String(name || "").trim().toUpperCase(); if (!k) return; const x = out[k] = out[k] || { nombre: k, vendidas: 0, invitaciones: 0, color: null }; x[campo] += q; };
  ev.puntos.forEach(p => (p.products || []).forEach(pr => { add(pr.name, "vendidas", 0); const k = String(pr.name || "").trim().toUpperCase(); if (out[k] && !out[k].color) out[k].color = pr.color || null; }));
  (sales || []).filter(s => s.eventId === ev.id && !s.voided).forEach(s => {
    const campo = isInvite(s) ? "invitaciones" : "vendidas";
    if (s.productId) { add(s.name, campo, 1); return; }
    const punto = ev.puntos.find(p => p.id === s.puntoId);
    const combo = (punto?.combos || []).find(c => c.name === s.name);
    if (combo) (combo.items || []).forEach(it => { const pr = punto.products.find(x => x.id === it.productId); if (pr) add(pr.name, campo, it.qty || 1); });
    else add(s.name, campo, 1);
  });
  return Object.values(out).sort((a, b) => (b.vendidas + b.invitaciones) - (a.vendidas + a.invitaciones) || a.nombre.localeCompare(b.nombre));
}

// ---- Cálculo completo del stock de un evento ----
export function calcularStock({ ev, sales, articulos, movimientos, recetas, conteo, lineas, cfg }) {
  const artById = Object.fromEntries(articulos.map(a => [a.id, a]));
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const validos = movimientos.filter(m => m.tipo !== "anulacion" && !anulados.has(m.id));
  const porArt = {};
  const art = (id) => porArt[id] = porArt[id] || { entrada: 0, devolucion: 0, devolTras: 0, merma: 0, interno: 0, costeEntrada: 0 };
  validos.forEach(m => {
    const x = art(m.articuloId);
    // Traspasos con el almacén: entrar desde el almacén = entrada; guardar en el almacén = salida como una devolución
    const tipo = m.tipo === "traspaso_entrada" ? "entrada" : m.tipo === "traspaso_salida" ? "devolucion" : m.tipo;
    if (tipo === "devolucion" && m.trasRecuento) { x.devolTras = r2(x.devolTras + m.cantidad); return; } // sale de lo ya contado: no cambia el consumo
    x[tipo] = r2(x[tipo] + m.cantidad);
    if (tipo === "entrada") { const a = artById[m.articuloId]; x.costeEntrada += m.cantidad * (m.costeUnidad ?? a?.coste ?? 0); }
  });
  const contadoArt = Object.fromEntries((lineas || []).map(l => [l.articuloId, l]));
  const recetaMap = Object.fromEntries((recetas || []).map(r => [r.producto, r.items]));
  const resBot = botellasReservados(ev);

  // Productos vendidos → consumo por familia (y por artículo cuando la receta lo nombra)
  const productos = productosEvento(ev, sales).map(p => {
    const guardada = recetaMap[p.nombre];
    // Reservados: la sugerencia sale de sus botellas (un reservado con 2 botellas gasta 2 botellas de destilado)
    const nb = botellasDeNombre(p.nombre, resBot);
    const items = guardada !== undefined ? guardada : nb !== null ? recetaReservado(nb, cfg) : sugerirReceta(p.nombre, cfg);
    return { ...p, items, estado: guardada !== undefined ? (guardada.length ? "confirmada" : "nogasta") : items === null ? "sinreceta" : items.length ? "sugerida" : "nogasta-sugerida" };
  });
  const tpvFam = {}, tpvArt = {};
  productos.forEach(p => (p.items || []).forEach(it => {
    const q = (p.vendidas + p.invitaciones) * (Number(it.cantidad) || 0);
    tpvFam[it.familia] = (tpvFam[it.familia] || 0) + q;
    if (it.articuloId && artById[it.articuloId]) { const f = factor(artById[it.articuloId]) || 1; tpvArt[it.articuloId] = (tpvArt[it.articuloId] || 0) + q / f; }
  }));
  const famUsadas = new Set(productos.flatMap(p => (p.items || []).map(it => it.familia)));

  // Por artículo
  const filas = articulos.map(a => {
    const x = porArt[a.id] || { entrada: 0, devolucion: 0, devolTras: 0, merma: 0, interno: 0, costeEntrada: 0 };
    const l = contadoArt[a.id];
    const tiene = x.entrada > 0 || x.devolucion > 0 || x.devolTras > 0 || x.merma > 0 || x.interno > 0;
    const final = l ? Number(l.total) : null;
    const real = final == null ? null : r2(x.entrada - x.devolucion - final);
    const deberia = r2(x.entrada - x.devolucion - x.merma - x.interno - (tpvArt[a.id] || 0));
    const costeU = x.entrada > 0 ? x.costeEntrada / x.entrada : (a.coste ?? 0);
    return { a, ...x, tiene, final, real, deberia, costeU };
  });
  const enJuego = filas.filter(f => f.tiene || f.final != null);

  // Por familia
  const familias = FAMILIAS.map(F => {
    const fs = enJuego.filter(f => f.a.familia === F.k);
    if (!fs.length && !tpvFam[F.k]) return null;
    const m = (f) => factor(f.a) || (F.medida === "ml" ? 0 : 1);
    const entra = r2(fs.reduce((t, f) => t + f.entrada * m(f), 0));
    const devuelto = r2(fs.reduce((t, f) => t + (f.devolucion + (F.noAudita ? f.devolTras : 0)) * m(f), 0));
    const devueltoTras = r2(fs.reduce((t, f) => t + f.devolTras * m(f), 0));
    const merma = r2(fs.reduce((t, f) => t + (f.merma + f.interno) * m(f), 0));
    const sinContar = fs.filter(f => f.final == null && (f.entrada - f.devolucion) > 0);
    const contados = fs.filter(f => f.final != null);
    const final = r2(contados.reduce((t, f) => t + f.final * m(f), 0));
    const tpv = r2(tpvFam[F.k] || 0);
    const justificado = r2(tpv + merma);
    const hayRecuento = contados.length > 0;
    const real = hayRecuento ? r2(entra - devuelto - final) : null;
    const dif = hayRecuento ? r2(real - justificado) : null;
    const unidadesEntra = fs.reduce((t, f) => t + f.entrada, 0);
    const medidaMedia = unidadesEntra > 0 ? entra / unidadesEntra : (F.medida === "ml" ? 700 : 1);
    const costeMedida = entra > 0 ? fs.reduce((t, f) => t + f.costeEntrada, 0) / entra : 0;
    // Antes: 5 % o 2 botellas (escondía casi 2 botellas por familia). Ahora: el % de Medidas de la casa o media botella.
    const tolPct = Number.isFinite(Number(cfg?.toleranciaPct)) ? Number(cfg.toleranciaPct) : STOCK_DEF.toleranciaPct;
    const tolerancia = Math.max(Math.abs(real || 0) * tolPct / 100, 0.5 * medidaMedia);
    const usada = famUsadas.has(F.k);
    let estado = "pendiente";
    if (F.noAudita) estado = "info";
    else if (conteo && sinContar.length) estado = "incompleto"; // con artículos sin contar no se puede saber si cuadra
    else if (!hayRecuento) estado = "pendiente";
    else if (!usada) estado = "sinreceta";
    else if (Math.abs(dif) <= tolerancia) estado = "cuadra";
    else estado = dif > 0 ? "falta" : "sobra";
    return {
      ...F, entra, devuelto, devueltoTras, merma, tpv, justificado, final, real, dif, tolerancia, costeMedida, usada, estado, sinContar, medidaMedia,
      deberia: r2(entra - devuelto - justificado), difCoste: dif != null ? r2(dif * costeMedida) : null,
      consumidoCoste: real != null ? r2(real * costeMedida) : null, valorEntrada: r2(fs.reduce((t, f) => t + f.costeEntrada, 0)),
    };
  }).filter(Boolean);

  // Fiabilidad del dato
  const conEntrada = enJuego.filter(f => (f.entrada - f.devolucion) > 0 && famInfo(f.a.familia).noAudita !== true);
  const contadosPct = conEntrada.length ? Math.round(conEntrada.filter(f => f.final != null).length / conEntrada.length * 100) : 0;
  const ventas = productos.reduce((t, p) => t + p.vendidas + p.invitaciones, 0);
  const conRecetaOk = productos.filter(p => p.estado === "confirmada" || p.estado === "nogasta").reduce((t, p) => t + p.vendidas + p.invitaciones, 0);
  const sinReceta = productos.filter(p => p.estado === "sinreceta" && (p.vendidas + p.invitaciones) > 0);
  const recetaPct = ventas ? Math.round(conRecetaOk / ventas * 100) : 100;
  const sellado = conteo?.estado === "sellado";
  const nivel = sellado && contadosPct === 100 && recetaPct >= 90 ? "alta" : contadosPct >= 80 && recetaPct >= 60 ? "media" : "baja";

  const auditables = familias.filter(f => !f.noAudita);
  const faltaCoste = r2(auditables.filter(f => f.estado === "falta").reduce((t, f) => t + f.difCoste, 0));
  const sobraCoste = r2(auditables.filter(f => f.estado === "sobra").reduce((t, f) => t + f.difCoste, 0));
  const valorEntrada = r2(familias.reduce((t, f) => t + f.valorEntrada, 0));
  const consumidoCoste = r2(auditables.filter(f => f.estado !== "incompleto").reduce((t, f) => t + (f.consumidoCoste || 0), 0));
  const incompletas = auditables.filter(f => f.estado === "incompleto");
  return { filas, enJuego, familias, productos, fiabilidad: { contadosPct, recetaPct, sellado, nivel, sinReceta, conEntrada: conEntrada.length }, faltaCoste, sobraCoste, valorEntrada, consumidoCoste, incompletas, nMovs: validos.length };
}

// ---- Catálogo de partida: Distribuciones Monteagudo (códigos y costes por unidad sacados de sus facturas, sin IVA) ----
export const CATALOGO_MONTEAGUDO = [
  ["3675", "Ginebra Larios Rosé 70 cl", "destilado", "botella", 700, 1, 12.014],
  ["1013", "Ginebra Larios 1 L", "destilado", "botella", 1000, 1, 10.3572],
  ["1660", "Ron Barceló Añejo 70 cl", "destilado", "botella", 700, 1, 12.365],
  ["1686", "Ron Negrita 70 cl", "destilado", "botella", 700, 1, 7.9],
  ["2015", "Vodka Absolut 70 cl", "destilado", "botella", 700, 1, 11.4558],
  ["2028", "Vodka Smirnoff 70 cl", "destilado", "botella", 700, 1, 9.5567],
  ["2054", "Whisky J&B 70 cl", "destilado", "botella", 700, 1, 10.573],
  ["2032", "Whisky Ballantine's 70 cl", "destilado", "botella", 700, 1, 11.3493],
  ["2038", "Whisky Cutty Sark 70 cl", "destilado", "botella", 700, 1, 10.4359],
  ["1822", "Tequila José Cuervo Reposado 70 cl", "destilado", "botella", 700, 1, 13.14],
  ["4577", "Tequila Maxica Fresa 70 cl", "destilado", "botella", 700, 1, 7.1933],
  ["97", "Jägermeister 70 cl", "destilado", "botella", 700, 1, 11.5733],
  ["3246", "Coca-Cola 237 ml retornable", "refresco", "botella", 237, 24, 0.8544, true, "784"],
  ["4346", "Fanta Limón 237 ml retornable", "refresco", "botella", 237, 24, 0.7471, true, "784"],
  ["4345", "Fanta Naranja 237 ml retornable", "refresco", "botella", 237, 24, 0.7471, true, "784"],
  ["1787", "Sprite 200 ml retornable", "refresco", "botella", 200, 24, 0.6232, true, "784"],
  ["2169", "Schweppes Tónica 200 ml", "refresco", "botella", 200, 24, 0.6875],
  ["2143", "Schweppes Tónica 1 L PET", "refresco", "botella", 1000, 12, 1.5042],
  ["707994", "Schweppes Limón 1,5 L PET", "refresco", "botella", 1500, 6, 2.2507],
  ["640", "Coca-Cola 2 L PET", "refresco", "botella", 2000, 6, 1.7229],
  ["924", "Fanta Naranja 2 L PET", "refresco", "botella", 2000, 6, 1.4633],
  ["916", "Fanta Limón 2 L PET", "refresco", "botella", 2000, 6, 1.4633],
  ["1785", "Sprite 2 L PET", "refresco", "botella", 2000, 6, 1.3375],
  ["0210", "Estrella Galicia 1/3 retornable", "cerveza", "botella", 330, 24, 0.8734, true, "707662"],
  ["700198", "Estrella Galicia lata 33 cl", "cerveza", "lata", 330, 24, 0.6354],
  ["701732", "Agua Fontarel 33 cl", "agua", "botella", 330, 12, 0.1879],
  ["708057", "Contact energética 25 cl", "energetica", "lata", 250, 1, 0.37],
  ["1898", "Vaso chupito (paquete)", "vaso", "unidad", null, 1, 0.89, false, null, true],
  ["1911", "Vaso tubo irrompible (paquete)", "vaso", "unidad", null, 1, 0.79, false, null, true],
  ["6523", "Vaso cristal tubo 31 cl", "vaso", "unidad", null, 1, 0.5849, false, null, true],
  ["784", "Envase Coca-Cola / Fanta / Sprite", "envase", "caja", null, 1, 4.8049, true],
  ["707662", "Envase Estrella Galicia 1/3", "envase", "caja", null, 1, 2.57, true],
].map(([codigo, nombre, familia, unidad, ml, porCaja, coste, retornable = false, envaseCodigo = null, confirmar = false], i) =>
  ({ codigo, nombre, familia, unidad, ml, porCaja, coste, retornable, envaseCodigo, confirmar, proveedor: "Monteagudo", orden: i }));

// ---- Artículo sugerido a partir de la descripción de una línea de factura ----
export function articuloDesdeLinea(desc, codigo, proveedor) {
  const d = String(desc || "").toUpperCase();
  const familia = /ENVASE|CASCO|FIANZA/.test(d) ? "envase" : /VASO|COPA PL|CHUPITO TRANSP/.test(d) ? "vaso"
    : /GINEBRA|\bGIN\b|\bRON\b|WHISK|VODKA|TEQUILA|LICOR|JAGER|BRANDY|CO[ÑN]AC|ANIS|PACHAR|BAILEYS|MARTINI|VERMUT/.test(d) ? "destilado"
    : /CERVEZA|ESTRELLA|MAHOU|HEINEKEN|ALHAMBRA|AMSTEL|CRUZCAMPO|DAMM|1\/3/.test(d) ? "cerveza"
    : /AGUA/.test(d) ? "agua" : /ENERG|RED ?BULL|MONSTER|CONTACT|BURN/.test(d) ? "energetica"
    : /COCA|FANTA|SPRITE|SCHWEPPES|T[OÓ]NICA|NESTEA|AQUARIUS|REFRESCO|LIM[OÓ]N|NARANJA|7UP|PEPSI|ZUMO|MOSTO|BITTER|GINGER|LIMONADA|KAS\b|TRINARANJUS|SEVEN ?UP|CASERA|GASEOSA/.test(d) ? "refresco" : "otros";
  // Pack: «24X33CL» / «24 X 33 CL» → 24 (el número de delante de la medida); «*24», «X24», «C/24», «CJ 24», «PACK 6», «24 UDS»
  const packMedida = d.match(/\b(\d{1,3})\s*X\s*\d+(?:[.,]\d+)?\s*(?:CL|ML|L\b|LITROS?)/);
  const pack = packMedida || d.match(/\*\s*(\d{1,3})\b/) || d.match(/\bX\s*(\d{1,3})\b(?!\s*(?:[.,]\d+)?\s*(?:CL|ML|L\b|LITROS?))/)
    || d.match(/\bC\s*\/\s*(\d{1,3})\b/) || d.match(/\bCJ\.?\s*(\d{1,3})\b/) || d.match(/\bPACK\s*(?:DE\s*)?(\d{1,3})\b/) || d.match(/\b(\d{1,3})\s*(?:UDS|UNID(?:ADES)?)\b/);
  let ml = null;
  const mL = d.match(/(\d+(?:[.,]\d+)?)\s*(?:L\b|LITROS?)/), mCl = d.match(/(\d+(?:[.,]\d+)?)\s*CL/), mMl = d.match(/(\d{2,4})\s*ML/), m07 = d.match(/\b0[.,]70\b/);
  const fr = d.match(/\b1\/([2345])\b/);                         // 1/3 tercio, 1/5 quinto, 1/4, 1/2
  if (mMl) ml = Number(mMl[1]); else if (mCl) ml = Math.round(parseFloat(mCl[1].replace(",", ".")) * 10); else if (mL) ml = Math.round(parseFloat(mL[1].replace(",", ".")) * 1000);
  else if (fr) ml = { 2: 500, 3: 330, 4: 250, 5: 200 }[fr[1]]; else if (/TERCIO/.test(d)) ml = 330; else if (/QUINTO/.test(d)) ml = 200; else if (m07) ml = 700;
  if (familia === "envase" || familia === "vaso") ml = null;
  const unidad = familia === "envase" ? "caja" : /BARRIL|\bKEG\b/.test(d) ? "barril" : /LATA/.test(d) || (familia === "energetica" && !/BOT|PET|VIDRIO/.test(d)) ? "lata" : /BRIK|TETRA/.test(d) ? "brik" : familia === "vaso" || familia === "otros" ? "unidad" : "botella";
  // Destilados: se facturan por botella salvo que diga claramente «6X70CL»
  const porCaja = familia === "envase" || familia === "vaso" || unidad === "barril" ? 1 : familia === "destilado" ? (packMedida ? Math.max(1, Number(packMedida[1])) : 1) : pack ? Math.max(1, Number(pack[1])) : 1;
  const nombre = d.replace(/\s+/g, " ").replace(/[."]+$/g, "").trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).slice(0, 80);
  // Retornable: «RETORNABLE», «RET.», «RET», «VR» (vidrio retornable) o «CASCO»; nunca si es lata, PET, brik o «NO RETORNABLE»/«NR»
  const retornable = /RETORN|\bRET\b\.?|\bVR\b|CASCO/.test(d) && !/NO RETORN|\bNR\b|\bPET\b|LATA|BRIK/.test(d) && familia !== "envase";
  return { nombre, familia, unidad, ml, porCaja, codigo: String(codigo || ""), proveedor: proveedor || "", retornable, confirmar: familia === "vaso" || familia === "otros", activo: true };
}

// ---- Propuesta de devolución del sobrante (lo que queda CERRADO en el recuento, menos lo ya devuelto) ----
export function propuestaDevolucion({ articulos, lineas, movimientos }) {
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const yaDevuelto = {};
  movimientos.filter(m => (m.tipo === "devolucion" || m.tipo === "traspaso_salida") && m.trasRecuento && !anulados.has(m.id)).forEach(m => { yaDevuelto[m.articuloId] = (yaDevuelto[m.articuloId] || 0) + m.cantidad; });
  return (lineas || []).map(l => {
    const a = articulos.find(x => x.id === l.articuloId);
    if (!a || famInfo(a.familia).noAudita) return null;
    const cerradas = r2(l.cajas * (a.porCaja || 1) + l.sueltas);
    const pendiente = r2(Math.max(0, cerradas - (yaDevuelto[a.id] || 0)));
    return { a, cerradas, yaDevuelto: yaDevuelto[a.id] || 0, pendiente };
  }).filter(x => x && (x.cerradas > 0));
}

// ---- Cuentas del pedido: lo que entró, lo que vuelve (bebida y envases), lo que se guarda y lo que de verdad cuesta el evento ----
// Todo sin IVA, a precio de coste (el de cada entrada; si no lo tiene, el del catálogo).
// plan: lo decidido en «Qué hacer con lo que sobra» y aún no confirmado: [{ articuloId, destino: "devolver"|"almacen", unidades }]
// vacios: cajas vacías de envases que se van a devolver: { articuloId: unidades }
export function cuentasPedido({ articulos = [], movimientos = [], plan = [], vacios = {} }) {
  const artById = Object.fromEntries(articulos.map(a => [a.id, a]));
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const validos = movimientos.filter(m => m.tipo !== "anulacion" && !anulados.has(m.id));
  const esEnvase = (id) => !!famInfo(artById[id]?.familia).noAudita;
  // Coste medio de entrada por artículo (para valorar lo que vuelve)
  const ent = {};
  validos.filter(m => m.tipo === "entrada" || m.tipo === "traspaso_entrada").forEach(m => {
    const x = ent[m.articuloId] = ent[m.articuloId] || { u: 0, v: 0 };
    const c = m.costeUnidad ?? artById[m.articuloId]?.coste ?? 0; x.u += m.cantidad; x.v += m.cantidad * c;
  });
  const costeDe = (id) => (ent[id]?.u ? ent[id].v / ent[id].u : artById[id]?.coste ?? 0);
  const val = (m) => m.cantidad * (m.costeUnidad ?? costeDe(m.articuloId));
  const suma = (xs) => r2(xs.reduce((t, m) => t + val(m), 0));
  const entradas = validos.filter(m => m.tipo === "entrada" || m.tipo === "traspaso_entrada");
  const out = {
    entroBebida: suma(entradas.filter(m => !esEnvase(m.articuloId))),
    entroEnvases: suma(entradas.filter(m => esEnvase(m.articuloId))),
    devueltoBebida: suma(validos.filter(m => m.tipo === "devolucion" && !esEnvase(m.articuloId))),
    devueltoEnvases: suma(validos.filter(m => m.tipo === "devolucion" && esEnvase(m.articuloId))),
    guardado: suma(validos.filter(m => m.tipo === "traspaso_salida")),
    devolverAhora: r2(plan.filter(p => p.destino === "devolver").reduce((t, p) => t + (p.unidades || 0) * costeDe(p.articuloId), 0)),
    guardarAhora: r2(plan.filter(p => p.destino === "almacen").reduce((t, p) => t + (p.unidades || 0) * costeDe(p.articuloId), 0)),
    envasesAhora: r2(Object.entries(vacios).reduce((t, [id, u]) => t + (Number(u) || 0) * costeDe(id), 0)),
  };
  out.entro = r2(out.entroBebida + out.entroEnvases);
  out.vuelve = r2(out.devueltoBebida + out.devueltoEnvases + out.devolverAhora + out.envasesAhora);   // abono (lo ya devuelto + lo que vas a devolver)
  out.almacen = r2(out.guardado + out.guardarAhora);
  // Fianza de envases que sigue en juego: cargada y aún sin devolver (se recupera al devolver las cajas)
  out.fianzaPendiente = r2(Math.max(0, out.entroEnvases - out.devueltoEnvases - out.envasesAhora));
  // Lo que te cuesta el evento de verdad: lo consumido (incluye mermas e invitaciones) + la fianza que aún no has recuperado
  out.coste = r2(out.entro - out.vuelve - out.almacen);
  out.consumido = r2(out.coste - out.fianzaPendiente);
  return out;
}

// ---- Mezcla de la copa: qué destilado se sirve en cada «COPA» genérica ----
// En el TPV se vende «COPA», no «RON COLA»: para saber cuánto ron o ginebra se gasta (y cuánto cuesta la copa)
// se usa un reparto en % por botella. La app lo recomienda con lo que se consumió de verdad y se puede cambiar.
// Guardado en los ajustes del CRM: stock.mezclas = { general: { artId: % }, eventos: { eventoId: { artId: % } } }
export function normalizarMezcla(m) {
  const xs = Object.entries(m || {}).map(([k, v]) => [k, Math.max(0, Number(v) || 0)]).filter(([, v]) => v > 0);
  const t = xs.reduce((s, [, v]) => s + v, 0);
  if (!t) return {};
  const out = Object.fromEntries(xs.map(([k, v]) => [k, Math.round(v / t * 1000) / 10]));
  return out;
}
export function mezclaDe(stockAjustes, eventoId) {
  const M = stockAjustes?.mezclas || {};
  const ev = eventoId ? M.eventos?.[eventoId] : null;
  if (ev && Object.keys(ev).length) return { pct: normalizarMezcla(ev), de: "evento" };
  if (M.general && Object.keys(M.general).length) return { pct: normalizarMezcla(M.general), de: "general" };
  return { pct: {}, de: null };
}
// Consumo real de cada destilado (en ml) en eventos con recuento sellado: entró − devuelto antes del recuento − lo que quedó.
// historico: [{ eventoId, recinto, sellado, movimientos, lineas }]
export function consumoDestilados(historico = [], articulos = []) {
  const dest = Object.fromEntries(articulos.filter(a => a.familia === "destilado" && Number(a.ml) > 0).map(a => [a.id, a]));
  return historico.map(h => {
    const anulados = new Set((h.movimientos || []).filter(m => m.tipo === "anulacion").map(m => m.anulaId));
    const v = (h.movimientos || []).filter(m => m.tipo !== "anulacion" && !anulados.has(m.id) && dest[m.articuloId]);
    const neto = {};
    v.forEach(m => {
      const t = m.tipo === "traspaso_entrada" ? "entrada" : m.tipo === "traspaso_salida" ? "devolucion" : m.tipo;
      if (t === "entrada") neto[m.articuloId] = (neto[m.articuloId] || 0) + m.cantidad;
      else if (t === "devolucion" && !m.trasRecuento) neto[m.articuloId] = (neto[m.articuloId] || 0) - m.cantidad;
    });
    const contado = Object.fromEntries((h.lineas || []).map(l => [l.articuloId, Number(l.total) || 0]));
    const real = {}, compras = {};
    Object.entries(neto).forEach(([id, u]) => {
      compras[id] = Math.max(0, u) * dest[id].ml;
      if (h.sellado && contado[id] !== undefined) real[id] = Math.max(0, u - contado[id]) * dest[id].ml;
    });
    return { eventoId: h.eventoId, recinto: h.recinto || "", real, compras, conRecuento: Object.keys(real).length > 0 };
  });
}
// Mezcla recomendada: el consumo real de los recuentos sellados (primero los del mismo recinto); si no hay, lo comprado
export function recomendarMezcla({ historico = [], articulos = [], recinto = "" }) {
  const c = consumoDestilados(historico, articulos);
  const mismo = (x) => recinto && x.recinto && x.recinto.trim().toLowerCase() === recinto.trim().toLowerCase();
  const suma = (xs, k) => { const o = {}; xs.forEach(x => Object.entries(x[k]).forEach(([id, ml]) => { o[id] = (o[id] || 0) + ml; })); return o; };
  const conR = c.filter(x => x.conRecuento);
  const opciones = [
    [conR.filter(mismo), "real", true], [conR, "real", false],
    [c.filter(mismo).filter(x => Object.keys(x.compras).length), "compras", true], [c.filter(x => Object.keys(x.compras).length), "compras", false],
  ];
  for (const [xs, k, delRecinto] of opciones) {
    if (!xs.length) continue;
    const pct = normalizarMezcla(suma(xs, k));
    if (Object.keys(pct).length) return { pct, fuente: k === "real" ? "recuentos" : "compras", eventos: xs.length, delRecinto };
  }
  return { pct: {}, fuente: null, eventos: 0, delRecinto: false };
}
// Coste medio de 1 ml de destilado con una mezcla (solo cuenta botellas con coste y medida)
export function costeMlMezcla(pct = {}, articulos = []) {
  let t = 0, w = 0;
  articulos.forEach(a => { const p = pct[a.id]; if (!p || a.coste == null || !(Number(a.ml) > 0)) return; t += p * Number(a.coste) / Number(a.ml); w += p; });
  return w ? t / w : null;
}
// Botellas de cada destilado que se gastan para unos ml de destilado (por ejemplo, copas × ml por copa)
export function botellasPorMezcla(mlTotal, pct = {}, articulos = []) {
  return articulos.filter(a => pct[a.id] > 0 && Number(a.ml) > 0)
    .map(a => ({ a, pct: pct[a.id], ml: mlTotal * pct[a.id] / 100, botellas: Math.round(mlTotal * pct[a.id] / 100 / Number(a.ml) * 10) / 10 }))
    .sort((x, y) => y.pct - x.pct);
}

// ---- Reparto de lo que sobra tras el recuento: qué se puede devolver y qué va al almacén ----
// Devolver: solo lo cerrado y lleno (botellas llenas; en packs, las cajas completas, aunque se pueden añadir sueltas llenas).
// Almacén: lo abierto (¼, ½, ¾) y los packs incompletos, que el proveedor no recoge. Todo a precio de compra.
export function repartoSobrante({ articulos = [], lineas = [], movimientos = [] }) {
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const salido = (tipo) => { const o = {}; movimientos.filter(m => m.tipo === tipo && m.trasRecuento && !anulados.has(m.id)).forEach(m => { o[m.articuloId] = (o[m.articuloId] || 0) + m.cantidad; }); return o; };
  const yaDev = salido("devolucion"), yaAlm = salido("traspaso_salida");
  return lineas.map(l => {
    const a = articulos.find(x => x.id === l.articuloId);
    if (!a || famInfo(a.familia).noAudita) return null;
    const pc = a.porCaja || 1;
    const cajas = Number(l.cajas) || 0, sueltas = Number(l.sueltas) || 0, abierta = Number(l.abierta) || 0;
    const total = r2(cajas * pc + sueltas + abierta);
    const llenas = r2(cajas * pc + sueltas);                       // cerradas y llenas
    const yaDevuelto = yaDev[a.id] || 0, yaAlmacen = yaAlm[a.id] || 0;
    const pendiente = r2(Math.max(0, total - yaDevuelto - yaAlmacen));
    // Lo guardado en el almacén se entiende que fue primero lo abierto; lo abierto nunca se devuelve. Solo unidades enteras.
    const abiertaQueda = Math.max(0, abierta - yaAlmacen);
    const devolverMax = Math.floor(Math.max(0, Math.min(llenas - yaDevuelto, pendiente - abiertaQueda)) + 1e-9);
    // Propuesta: cajas completas (o botellas llenas si se cuentan sueltas); los vasos y lo de «otros», al almacén
    const completas = pc > 1 ? cajas * pc : sueltas;
    const propDevolver = ["vaso", "otros"].includes(a.familia) ? 0 : Math.max(0, Math.min(Math.floor(completas - yaDevuelto + 1e-9), devolverMax));
    return { a, cajas, sueltas, abierta, total, llenas, yaDevuelto, yaAlmacen, pendiente, devolverMax, propDevolver };
  }).filter(x => x && x.total > 0);
}

// Cantidad legible con la botella abierta: 4,5 → «4 botellas + ½»; 0,25 → «¼ de botella»
const FRAC = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
export function cantAbierta(a, u) {
  const x = r2(Number(u) || 0), ent = Math.floor(x + 1e-9), fr = r2(x - ent), f = FRAC[fr];
  const pc = a?.porCaja || 1;
  // «2 cajas de 24 + 10 latas» / «10 latas» (sin el «= …» del recuento)
  const enteras = (n) => { if (pc <= 1) return `${num(n, 0)} ${uniTxt(a?.unidad, n)}`; const c = Math.floor(n / pc + 1e-9), s = n - c * pc;
    return [c ? `${num(c, 0)} ${c === 1 ? "caja" : "cajas"} de ${pc}` : null, s ? `${num(s, 0)} ${uniTxt(a?.unidad, s)}` : null].filter(Boolean).join(" + ") || `0 ${uniTxt(a?.unidad, 0)}`; };
  if (!f) return fr ? cantTxt(a, x) : enteras(ent);
  if (!ent) return `${f} de ${uniTxt(a?.unidad, 1)}`;
  return `${enteras(ent)} + ${f}`;
}

// ---- Lo consumido, artículo a artículo (eventos en los que la bebida la pone la sala y se paga lo consumido) ----
// Consumo = lo que entró (stock inicial + reposiciones + traído del almacén) − lo devuelto antes del recuento − lo que queda.
// Lo devuelto DESPUÉS del recuento no se resta: ya estaba dentro de lo que quedaba (así no se cuenta dos veces).
// Precio = precio medio de sus entradas (el de cada albarán; si un albarán no trae precio, el del catálogo). Sin IVA.
// Cada artículo se valora con SU precio (nunca con la media de la familia). Los envases retornables no entran.
// ivaDe: { articuloId: % } sacado de las facturas; si no, el IVA habitual de la familia.
// precioFijo (fiestas en las que la pone la sala): precio de ESA noche por artículo. Manda sobre el del albarán y nunca se usa
// el del catálogo, para que no se cuele el precio de otra fiesta.
export function consumoPorArticulo({ articulos = [], movimientos = [], lineas = [], ivaDe = {}, precioFijo = null }) {
  const anulados = new Set(movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const validos = movimientos.filter(m => m.tipo !== "anulacion" && !anulados.has(m.id));
  const contado = Object.fromEntries(lineas.map(l => [l.articuloId, Number(l.total) || 0]));
  const filas = articulos.filter(a => !famInfo(a.familia).noAudita).map(a => {
    const ms = validos.filter(m => m.articuloId === a.id);
    const ent = ms.filter(m => m.tipo === "entrada" || m.tipo === "traspaso_entrada");
    const entro = r2(ent.reduce((t, m) => t + m.cantidad, 0));
    const devuelto = r2(ms.filter(m => (m.tipo === "devolucion" || m.tipo === "traspaso_salida") && !m.trasRecuento).reduce((t, m) => t + m.cantidad, 0));
    const final = contado[a.id] !== undefined ? contado[a.id] : null;
    if (!(entro > 0) && final == null) return null;
    // Precio medio de las entradas, cada una con su precio (o el del catálogo si no lo trae)
    const fijo = precioFijo ? (precioFijo[a.id] ?? null) : undefined;
    const conPrecio = ent.map(m => ({ q: m.cantidad, p: fijo != null ? fijo : precioFijo ? (m.costeUnidad ?? null) : (m.costeUnidad ?? a.coste ?? null) }));
    const sinPrecio = entro > 0 && conPrecio.some(x => x.p == null);
    const precio = entro > 0 && !sinPrecio ? Math.round(conPrecio.reduce((t, x) => t + x.q * x.p, 0) / entro * 10000) / 10000 : (entro > 0 ? null : precioFijo ? fijo : (a.coste ?? null));
    const precios = [...new Set(conPrecio.filter(x => x.p != null).map(x => Math.round(x.p * 10000) / 10000))];
    const consumo = final == null ? null : r2(entro - devuelto - final);
    const negativo = consumo != null && consumo < -0.001;
    const total = consumo != null && !negativo && precio != null ? r2(consumo * precio) : null;
    const iva = Number.isFinite(Number(ivaDe[a.id])) ? Number(ivaDe[a.id]) : (IVA_FAMILIA[a.familia] ?? 21);
    const suma = (k) => r2(ms.filter(m => m.tipo === k).reduce((t, m) => t + m.cantidad, 0));
    return { a, entro, devuelto, merma: suma("merma"), interno: suma("interno"), final, consumo, precio, precios, total, iva, sinContar: final == null, sinPrecio: precio == null, negativo };
  }).filter(Boolean).sort((x, y) => (y.total || 0) - (x.total || 0) || x.a.nombre.localeCompare(y.a.nombre));
  const sinContar = filas.filter(f => f.sinContar), sinPrecio = filas.filter(f => !f.sinContar && f.sinPrecio), negativos = filas.filter(f => f.negativo);
  const ok = filas.filter(f => f.total != null);
  const porIva = {};
  ok.forEach(f => { porIva[f.iva] = r2((porIva[f.iva] || 0) + f.total); });
  const ivas = Object.entries(porIva).map(([pct, base]) => ({ pct: Number(pct), base, cuota: r2(base * Number(pct) / 100) })).sort((x, y) => y.pct - x.pct);
  const base = r2(ok.reduce((t, f) => t + f.total, 0));
  const cuota = r2(ivas.reduce((t, v) => t + v.cuota, 0));
  return { filas, base, ivas, cuota, conIva: r2(base + cuota), sinContar, sinPrecio, negativos, completo: filas.length > 0 && !sinContar.length && !sinPrecio.length && !negativos.length };
}

// IVA habitual de venta de cada familia (para valorar lo que se lleva un socio con IVA)
export const IVA_FAMILIA = { destilado: 21, cerveza: 21, refresco: 10, agua: 10, energetica: 10, vaso: 21, envase: 21, otros: 21 };
// Valor de lo que hay (o se lleva alguien) del almacén, a precio de compra
export function valorAlmacen(lineas = []) {
  const out = { base: 0, iva: 0 };
  lineas.forEach(({ a, q, coste }) => { const b = Math.max(0, q) * (coste || 0); out.base += b; out.iva += b * (IVA_FAMILIA[a.familia] ?? 21) / 100; });
  return { base: r2(out.base), iva: r2(out.iva), total: r2(out.base + out.iva) };
}

// ===== Medias de la noche: copas, refresco y hielo que salen del alcohol consumido =====
// Copa típica de discoteca o festival, en vaso de unos 350 ml: 60 ml de alcohol + 200 ml de refresco + 2 hielos de unos 40 g.
// Cada camarero sirve distinto: por eso cada cifra lleva su horquilla (copa cargada, 10 ml más; copa corta, 10 ml menos).
// Chupitos, licores y tequila se cuentan en chupitos (sin refresco ni hielo); vermut y vino, en copas de vino.
export const COPA = { copaMl: 60, margenMl: 10, chupitoMl: 30, margenChupitoMl: 5, vinoMl: 120, refrescoMl: 200, copasBotellin: 1, hielos: 2, hieloG: 40, sacoKg: 2 };
// El vaso manda en el refresco (si se sirve de botella grande) y en el hielo que caben
export const VASOS = [{ k: "tubo", t: "Tubo", refrescoMl: 150, hielos: 2 }, { k: "ancho", t: "Plástico o sidra", refrescoMl: 200, hielos: 2 }, { k: "balon", t: "Balón", refrescoMl: 200, hielos: 5 }];
export const HIELO_DERRITE = 0.25;   // lo que se derrite o se pierde en las cubiteras, además del que va en los vasos
const COMO_CHUPITO = new Set(["chupito", "tequila"]);
const div = (ml, m) => (ml > 0 && m > 0 ? Math.round(ml / m) : 0);
export function alcoholConsumido(filas = [], opts = {}) {
  const o = { ...COPA, ...opts };
  const res = { botellas: 0, ml: 0, mlCopas: 0, mlChupitos: 0, mlVino: 0, rotas: 0, sinContar: [], negativos: [], tipos: [], tamanos: [], sinTamano: [] };
  const cobrar = { copa: 0, chupito: 0, vino: 0 };   // ml que se han podido cobrar (sin lo roto ni el consumo interno)
  const porTipo = {}, porMl = {};
  filas.filter(f => f.a?.familia === "destilado").forEach(f => {
    if (f.final == null || f.consumo == null) { res.sinContar.push(f.a); return; }
    if (f.consumo < -0.001) { res.negativos.push(f.a); return; }
    const q = Math.max(0, f.consumo), porBot = Number(f.a.ml) || 700;
    const rota = Math.min(q, f.merma || 0), servida = q - rota, ml = servida * porBot;   // lo roto no se ha servido
    const st = subtipoDe(f.a), como = COMO_CHUPITO.has(st.k) ? "chupito" : st.k === "vino" ? "vino" : "copa";
    res.botellas += q; res.ml += q * porBot; res.rotas += rota;
    if (como === "chupito") res.mlChupitos += ml; else if (como === "vino") res.mlVino += ml; else res.mlCopas += ml;
    cobrar[como] += Math.max(0, servida - (f.interno || 0)) * porBot;
    if (q > 0) { const g = (porMl[porBot] ||= { ml: porBot, botellas: 0 }); g.botellas += q; if (!(Number(f.a.ml) > 0)) res.sinTamano.push(f.a); }
    const t = (porTipo[st.k] ||= { k: st.k, t: st.t || "Otros", orden: st.orden, como, botellas: 0, ml: 0 });
    t.botellas += q; t.ml += ml;
  });
  res.botellas = r2(res.botellas); res.ml = Math.round(res.ml); res.rotas = r2(res.rotas);
  const rango = (ml, m, margen) => [div(ml, m), div(ml, m + margen), div(ml, Math.max(5, m - margen))];
  [res.copas, res.copasMin, res.copasMax] = rango(res.mlCopas, o.copaMl, o.margenMl);
  [res.chupitos, res.chupitosMin, res.chupitosMax] = rango(res.mlChupitos, o.chupitoMl, o.margenChupitoMl);
  res.vinos = div(res.mlVino, o.vinoMl);
  res.cobrar = { copas: rango(cobrar.copa, o.copaMl, o.margenMl), chupitos: rango(cobrar.chupito, o.chupitoMl, o.margenChupitoMl), vinos: div(cobrar.vino, o.vinoMl) };
  res.tipos = Object.values(porTipo).sort((x, y) => x.orden - y.orden).map(t => ({ ...t, botellas: r2(t.botellas), ml: Math.round(t.ml),
    uds: div(t.ml, t.como === "chupito" ? o.chupitoMl : t.como === "vino" ? o.vinoMl : o.copaMl) }));
  res.tamanos = Object.values(porMl).sort((x, y) => x.ml - y.ml).map(g => ({ ...g, botellas: r2(g.botellas), copasBotella: Math.round(g.ml / o.copaMl * 10) / 10 }));
  res.medidas = o;
  return res;
}
// Refresco y hielo que tocan a esas copas, SIEMPRE en los formatos que hubo en esta fiesta (nunca en otros):
// - botellín o lata (hasta 350 ml): se abre uno por copa (o uno cada dos), sea de 200 o de 237 ml
// - botella grande (1 L, 2 L…): salen tantas copas como ml de refresco lleve cada una
// Con formatos mezclados, las copas se reparten según lo gastado de cada uno (o según lo que entró, si falta contar).
export const BOTELLIN_MAX = 350;
export function mediasNoche(filas = [], opts = {}) {
  const r = alcoholConsumido(filas, opts), o = r.medidas;
  const mezcla = filas.filter(f => (f.a?.familia === "refresco" || f.a?.familia === "energetica") && ((f.entro || 0) - (f.devuelto || 0) > 0 || f.consumo > 0));
  const copasUd = (a) => a.ml <= BOTELLIN_MAX ? o.copasBotellin : a.ml / o.refrescoMl;
  const conMl = mezcla.filter(f => f.a.ml > 0), sinMl = mezcla.filter(f => !(f.a.ml > 0)).map(f => f.a);
  const contado = (f) => f.final != null && f.consumo != null && f.consumo > -0.001;
  const servido = (f) => Math.max(0, f.consumo - (f.merma || 0));
  const todo = conMl.length > 0 && conMl.every(contado);
  const lineas = conMl.map(f => ({ a: f.a, uds: contado(f) ? r2(servido(f)) : null })).sort((x, y) => (y.uds ?? -1) - (x.uds ?? -1));
  const grupos = {};
  conMl.forEach(f => {
    const peq = f.a.ml <= BOTELLIN_MAX, k = peq ? "botellin" : `${f.a.unidad}-${f.a.ml}`;
    const g = (grupos[k] ||= { k, peq, ml: f.a.ml, unidades: new Set(), cajas: new Set(), copasUd: copasUd(f.a), entro: 0, uds: 0 });
    g.unidades.add(f.a.unidad); g.cajas.add(f.a.porCaja || 1);
    g.entro += Math.max(0, (f.entro || 0) - (f.devuelto || 0)); if (contado(f)) g.uds += servido(f);
  });
  let gs = Object.values(grupos);
  const pesoReal = todo && gs.some(g => g.uds > 0);
  const peso = (g) => (pesoReal ? g.uds : g.entro) * g.copasUd, pesos = gs.reduce((t, g) => t + peso(g), 0);
  gs = gs.map(g => {
    const parte = pesos > 0 ? peso(g) / pesos : 0, toca = (copas) => Math.ceil(copas * parte / g.copasUd - 1e-9);
    const us = [...g.unidades], cs = [...g.cajas];
    return { ...g, unidades: us, uds: r2(g.uds), unidad: us.length === 1 ? us[0] : null, porCaja: cs.length === 1 ? cs[0] : 1, toca: toca(r.copas), min: toca(r.copasMin), max: toca(r.copasMax) };
  }).filter(g => g.toca > 0).sort((x, y) => y.toca - x.toca);
  const refresco = { grupos: gs, lineas, hay: mezcla.length > 0, sinMl, sinContar: conMl.filter(f => !contado(f)).map(f => f.a), repartoReal: pesoReal, veredicto: null, copas: null };
  // Solo se compara con todo contado: con algo sin contar, la diferencia no significa nada
  if (r.copas > 0 && todo && !sinMl.length && !r.sinContar.length && !r.negativos.length) {
    const real = conMl.reduce((t, f) => t + servido(f) * copasUd(f.a), 0);
    refresco.copas = Math.round(real);
    refresco.veredicto = real > r.copasMax * 1.05 ? "mas" : real < r.copasMin * 0.95 ? "menos" : "cuadra";
    refresco.alcoholPorCopa = real > 0 ? Math.round(r.mlCopas / real) : null;   // ml de alcohol que ha llevado de media cada copa, según el refresco gastado
  }
  const kg = r.copas * o.hielos * o.hieloG / 1000, compra = kg * (1 + HIELO_DERRITE);
  const hielo = { cubitos: r.copas * o.hielos, kg: Math.round(kg * 10) / 10, compra: Math.round(compra * 10) / 10, sacos: Math.ceil(compra / o.sacoKg - 1e-9),
    apuntado: filas.filter(f => /\bhielos?\b/i.test(f.a?.nombre || "") && f.consumo != null && f.consumo > 0).map(f => ({ a: f.a, q: f.consumo })) };
  return { ...r, refresco, hielo };
}
// Lo que se ha podido vender: copas, chupitos, vino, cervezas y aguas × su precio de venta. Sin lo roto ni el consumo interno.
// Las líneas sin precio no suman y se avisan. coste = lo que cuesta la bebida consumida.
export function posibleVenta(medias, filas = [], precios = {}, coste = 0) {
  const p = (k) => (precios[k] == null || precios[k] === "" || !(Number(precios[k]) >= 0) ? null : Number(precios[k]));
  const uds = (fam) => Math.floor(filas.filter(f => f.a?.familia === fam && f.consumo > 0).reduce((t, f) => {
    const q = Math.max(0, f.consumo - (f.merma || 0) - (f.interno || 0));
    return t + (f.a.unidad === "barril" && f.a.ml ? q * f.a.ml / 250 : q);   // del barril salen cañas de 25 cl
  }, 0) + 1e-9);
  const c = medias.cobrar, fijo = (v) => [v, v, v];
  const lineas = [["copa", "Copas", c.copas], ["chupito", "Chupitos", c.chupitos], ["vino", "Copas de vino", fijo(c.vinos)], ["cerveza", "Cervezas", fijo(uds("cerveza"))], ["agua", "Aguas", fijo(uds("agua"))]]
    .filter(([, , q]) => q[2] > 0).map(([k, t, q]) => { const precio = p(k); return { k, t, uds: q[0], precio, total: precio == null ? null : q.map(v => r2(v * precio)) }; });
  const con = lineas.filter(l => l.total), sum = (i) => r2(con.reduce((t, l) => t + l.total[i], 0));
  const venta = con.length ? { media: sum(0), min: sum(1), max: sum(2) } : null;
  return { lineas, sinPrecio: lineas.filter(l => l.precio == null), venta, coste: r2(coste), queda: venta ? { media: r2(venta.media - coste), min: r2(venta.min - coste), max: r2(venta.max - coste) } : null };
}
