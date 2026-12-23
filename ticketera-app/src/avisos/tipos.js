// TIXFAST · avisos en el móvil: qué avisos hay, sus mensajes de fábrica y cómo se rellenan.
// Lo usan la app (src/avisos/tipos.js) y el servidor (supabase/functions/_shared/avisos.js). Son el MISMO archivo:
// si cambias uno, copia el otro (avisos.test.mjs lo comprueba). Los valores de fábrica están también en la migración.

export const euros = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100, [e, d] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${e.replace(/\B(?=(\d{3})+$)/g, ".")}${d === "00" ? "" : "," + d} €`;
};
export const miles = (v) => String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+$)/g, ".");
const cuantos = (n, uno, varios) => (Number(n) > 0 ? `${miles(n)} ${Number(n) === 1 ? uno : varios}` : "");

// vars: datos que se pueden escribir entre llaves en el mensaje · ej: datos de ejemplo para la prueba y la vista previa
export const TIPOS = [
  { k: "reservado", nombre: "Nuevo reservado", sub: "En cuanto se apunta o se paga por la web", icono: "armchair", ir: "reservados",
    titulo: "Nuevo reservado: {reservado}", texto: "{cliente} · {personas} · {senal} · {evento}", vars: ["reservado", "cliente", "personas", "senal", "evento"],
    ej: { reservado: "Mesa 4", cliente: "Lucía", personas: 8, senal: 100 } },
  { k: "barras", nombre: "Facturación en barras", sub: "Cada vez que se llega a una cantidad", icono: "euro", ir: "barras", cada: 1000, unidad: "€", opciones: [250, 500, 1000, 2000, 5000],
    titulo: "Ya has facturado {importe} en las barras", texto: "{evento} · Total ahora: {total}", vars: ["importe", "total", "evento"], ej: { importe: 3000, total: 3042.5 } },
  { k: "record", nombre: "Récord en barras", sub: "Cuando un evento supera a tu mejor evento", icono: "award", ir: "barras",
    titulo: "¡Récord de facturación en barras!", texto: "{evento} lleva {total} y supera a {anterior} ({record})", vars: ["total", "evento", "anterior", "record"], ej: { total: 10920, anterior: "tu mejor evento", record: 10857 } },
  { k: "entradas", nombre: "Entradas vendidas", sub: "Cada cierto número de entradas", icono: "ticket", ir: "entradas", cada: 50, unidad: "entradas", opciones: [10, 25, 50, 100, 250],
    titulo: "Ya se han vendido {entradas} entradas", texto: "{evento} · Total ahora: {total}", vars: ["entradas", "total", "evento"], ej: { entradas: 150, total: 152 } },
  { k: "tramo", nombre: "Entradas agotadas", sub: "Cuando se acaba un tipo de entrada", icono: "ticket", ir: "entradas",
    titulo: "Agotadas: {tramo}", texto: "Se han vendido las {entradas} de {evento}", vars: ["tramo", "entradas", "evento"], ej: { tramo: "Anticipada", entradas: 100 } },
  { k: "dentro", nombre: "Gente dentro del evento", sub: "Según las entradas leídas en la puerta", icono: "users", ir: "entradas", porcentajes: [50, 90], opciones: [25, 50, 75, 90, 100],
    titulo: "Ya ha entrado el {porcentaje} de la gente", texto: "{evento} · {dentro} de {total} personas dentro", vars: ["porcentaje", "dentro", "total", "evento"], ej: { porcentaje: 50, dentro: 212, total: 420 } },
  { k: "cierre", nombre: "Barra cerrada", sub: "Al hacer el cierre Z, con lo que falta o sobra", icono: "lock", ir: "barras",
    titulo: "{barra} cerrada: {facturacion}", texto: "{tickets} · {descuadre} · {evento}", vars: ["barra", "facturacion", "tickets", "descuadre", "evento"], ej: { barra: "Barra 1", facturacion: 2140, tickets: 386, descuadre: -5 } },
  { k: "anulados", nombre: "Tickets anulados", sub: "Para controlar las anulaciones", icono: "alert", ir: "barras", apagado: true,
    titulo: "Tickets anulados: {nuevos}", texto: "{evento} · {total} en total en este evento", vars: ["nuevos", "total", "evento"], ej: { nuevos: 2, total: 7 } },
];
export const METRICAS = [
  { k: "barras_importe", nombre: "Dinero en barras", icono: "euro", unidad: "€", barra: true, titulo: "{aviso}: {nivel}", texto: "{barra} · Total ahora: {valor} · {evento}" },
  { k: "barras_tickets", nombre: "Tickets vendidos", icono: "receipt", unidad: "tickets", barra: true, titulo: "{aviso}: {nivel} tickets", texto: "{barra} · Total ahora: {valor} · {evento}" },
  { k: "producto", nombre: "Un producto concreto", icono: "glass", unidad: "unidades", barra: true, titulo: "{producto}: {nivel} vendidos", texto: "{barra} · Total ahora: {valor} · {evento}" },
  { k: "entradas", nombre: "Entradas vendidas", icono: "ticket", unidad: "entradas", titulo: "{aviso}: {nivel} entradas", texto: "{evento} · Total ahora: {valor}" },
  { k: "dentro", nombre: "Personas dentro", icono: "users", unidad: "personas", titulo: "Ya hay {nivel} personas dentro", texto: "{evento}" },
  { k: "reservados", nombre: "Reservados ocupados", icono: "armchair", unidad: "reservados", titulo: "{aviso}: {nivel} reservados", texto: "{evento}" },
  { k: "fecha", nombre: "A una hora concreta", icono: "clock", titulo: "{aviso}", texto: "{evento}" },
];
export const tipoDe = (k) => TIPOS.find((t) => t.k === k);
export const metricaDe = (k) => METRICAS.find((m) => m.k === k) || METRICAS[0];

// Lo que ha elegido el usuario sobre los valores de fábrica
export function ajusteDe(ajustes, k) {
  const t = tipoDe(k), a = (ajustes && ajustes[k]) || {}, cada = Number(a.cada);
  return { on: typeof a.on === "boolean" ? a.on : !t.apagado, cada: Number.isInteger(cada) && cada > 0 && cada < 1e7 ? cada : t.cada,
    porcentajes: Array.isArray(a.porcentajes) ? a.porcentajes : t.porcentajes, titulo: String(a.titulo || "").trim() || t.titulo, texto: typeof a.texto === "string" ? a.texto.trim() : t.texto };
}

// Cada dato, escrito como se lee en el mensaje. Si no hay dato queda vacío y su hueco desaparece.
function valores(tipo, d) {
  const dinero = tipo === "barras" || tipo === "record" || d.metrica === "barras_importe";
  const num = (v) => (v == null ? "" : dinero ? euros(v) : miles(v));
  const s = (v) => String(v ?? "").trim();
  const dif = d.descuadre == null ? "" : Math.abs(d.descuadre) < 0.01 ? "la caja cuadra" : `${d.descuadre < 0 ? "faltan" : "sobran"} ${euros(Math.abs(d.descuadre))}`;
  return {
    evento: s(d.evento), reservado: s(d.reservado), cliente: s(d.cliente), personas: cuantos(d.personas, "persona", "personas"), senal: Number(d.senal) > 0 ? `señal de ${euros(d.senal)}` : "",
    importe: euros(d.importe), total: num(d.total), anterior: s(d.anterior), record: euros(d.record), entradas: miles(d.entradas), tramo: s(d.tramo), porcentaje: `${miles(d.porcentaje)} %`, dentro: miles(d.dentro),
    barra: s(d.barra), facturacion: euros(d.facturacion), tickets: cuantos(d.tickets, "ticket", "tickets"), descuadre: dif, nuevos: miles(d.nuevos), aviso: s(d.aviso), producto: s(d.producto), nivel: num(d.nivel), valor: num(d.valor),
  };
}
export function rellenar(plantilla, tipo, datos) {
  const v = valores(tipo, datos || {});
  return String(plantilla || "").split(" · ").map((trozo) => {
    const claves = [...trozo.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k in v);
    if (claves.length && claves.every((k) => !v[k])) return "";
    return trozo.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)).replace(/\s+/g, " ").trim();
  }).filter(Boolean).join(" · ");
}
// El mensaje final de un aviso: { titulo, texto }
export function mensaje(tipo, datos, ajustes) {
  let t;
  if (tipo === "regla") { const m = metricaDe(datos.metrica); t = { titulo: String(datos.plantilla_titulo || "").trim() || m.titulo, texto: String(datos.plantilla_texto || "").trim() || m.texto }; }
  else t = ajusteDe(ajustes, tipo);
  return { titulo: (rellenar(t.titulo, tipo, datos) || "TIXFAST").slice(0, 120), texto: rellenar(t.texto, tipo, datos).slice(0, 240) };
}
export const ejemplo = (k, ajustes, evento) => mensaje(k, { ...tipoDe(k).ej, evento: evento || "Tu evento", ...(tipoDe(k).cada ? { [k === "barras" ? "importe" : "entradas"]: ajusteDe(ajustes, k).cada * 3, total: ajusteDe(ajustes, k).cada * 3 + 2 } : {}) }, ajustes);
