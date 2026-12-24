// Reglas de la impresión a distancia (sin red ni pantalla: se prueban solas en impresion.test.mjs)
// Móviles y tabletas no recogen tickets de otros salvo que se active a mano: suelen no tener impresora
export const esMovilOTableta = (ua = navigator.userAgent, toques = navigator.maxTouchPoints || 0) => /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && toques > 1);
// ¿Recoge tickets este equipo? Lo elegido a mano manda; si no se ha elegido, solo los ordenadores que están en «Vender»
export const debeRecoger = ({ elegido, role, movil }) => elegido === "si" || (elegido !== "no" && role === "cajero" && !movil);
// Cada equipo lleva su cuenta de tickets. Si se vende desde un móvil en una caja que ya tiene su ordenador, el móvil usa
// su propia serie (BAR-0042 el ordenador, BARM7K2-0001 el móvil) para que no salgan dos tickets con el mismo número.
export const serieMovil = ({ prefijo, movil, role, remoto, equipo }) => movil && (role !== "cajero" || remoto) ? `${prefijo}M${(equipo || "").replace(/^Equipo /, "").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 3)}` : prefijo;
// Lo justo para dibujar el ticket (sin iconos, colores ni costes)
export const aligerar = (job) => {
  const prod = (p) => p && ({ id: p.id, name: p.name, subtitle: p.subtitle, price: p.price });
  const { n, ...j } = job;
  return JSON.parse(JSON.stringify({ ...j, ...(j.product ? { product: prod(j.product) } : {}), ...(j.tickets ? { tickets: j.tickets.map(t => ({ ...t, product: prod(t.product) })) } : {}) }));
};
