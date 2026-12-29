// Cálculos de la configuración de reservados (sin React, probados en reservasCalculo.test.mjs)
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Nombres para mesas nuevas: siguen al «R» más alto, así nunca se repiten aunque se haya quitado una de en medio
export function nombresLibres(reservados, cuantos) {
  const max = Math.max(0, ...(reservados || []).map(r => Number((/^R(\d+)$/i.exec(String(r.nombre || "").trim()) || [])[1]) || 0));
  return Array.from({ length: cuantos }, (_, i) => `R${max + i + 1}`);
}

// Tarifa o extra listo para guardar: nombre en mayúsculas (si no tiene, uno claro), precio y botellas válidos
export function limpiarTarifa(t, tipo) {
  const botellas = Math.max(0, Math.min(50, parseInt(t.botellas, 10) || 0));
  const def = tipo === "tarifas" ? `MESA ${t.tamano === "grande" ? "GRANDE" : "PEQUEÑA"}${botellas ? ` ${botellas} BOT.` : ""}` : "EXTRA";
  return { ...t, nombre: String(t.nombre || "").trim().toUpperCase() || def, precio: r2(Math.max(0, num(t.precio))), botellas };
}

// Qué hay y qué falta en cada apartado
export function resumenReservados(cfg, reservados, puntos) {
  const n = reservados.length, g = reservados.filter(r => r.tamano === "grande").length, p = n - g;
  const mesas = n ? { t: [plural(n, "mesa", "mesas"), g && plural(g, "grande", "grandes"), p && plural(p, "pequeña", "pequeñas")].filter(Boolean).join(" · ") } : { t: "Aún no hay mesas", falta: true };
  const sinPrecio = cfg.tarifas.filter(t => !(Number(t.precio) > 0)).length;
  const precios = !cfg.tarifas.length ? { t: "Falta poner los precios", falta: true }
    : sinPrecio ? { t: `${plural(sinPrecio, "tarifa", "tarifas")} sin precio`, falta: true }
    : { t: [plural(cfg.tarifas.length, "tarifa", "tarifas"), cfg.extras.length && plural(cfg.extras.length, "extra", "extras")].filter(Boolean).join(" · ") };
  const donde = puntos.filter(x => cfg.puntos.includes(x.id)).map(x => x.name);
  const cobro = donde.length ? { t: donde.join(", ") } : { t: "Falta elegir dónde se cobra", falta: true };
  const equipo = { t: [cfg.promotores.length && plural(cfg.promotores.length, "promotor", "promotores"), cfg.socios.length && plural(cfg.socios.length, "socio", "socios")].filter(Boolean).join(" · ") || "Opcional: promotores y socios" };
  const ids = new Set(reservados.map(r => r.id)), puestas = (cfg.plano?.elementos || []).filter(e => ids.has(e.reservadoId)).length;
  return { mesas, precios, cobro, equipo, online: { t: "Enlace para tus clientes" }, faltan: [mesas, precios, cobro].filter(x => x.falta).length,
    plano: !cfg.plano ? "Aún sin dibujar" : `${puestas} de ${plural(n, "mesa colocada", "mesas colocadas")}` };
}
