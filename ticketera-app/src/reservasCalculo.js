// ===================== RESERVA ONLINE · cálculo del precio (sin red, probado en reservasCalculo.test.mjs) =====================
// Mismas reglas que la base de datos (reservas_crear) para enseñar el precio antes de pagar.
// El precio que se cobra lo calcula SIEMPRE el servidor; esto solo lo anticipa en pantalla.
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

// Pack + botellas extra
export function totalReserva(tarifa, nBotellas, precioExtra) {
  if (!tarifa) return null;
  const incl = Math.max(0, parseInt(tarifa.botellas, 10) || 0);
  const extra = Math.max(0, (nBotellas || 0) - incl);
  if (extra > 0 && precioExtra == null) return null;
  return r2(Number(tarifa.precio) + extra * (Number(precioExtra) || 0));
}
// Gastos de gestión: misma fórmula que las entradas (pago_gastos en la base de datos)
export function gastosGestion(importe) {
  const p = Number(importe) || 0;
  if (p <= 0) return 0;
  return Math.min(Math.ceil(((0.25 + 0.0475 * p) / (1 / 1.21 - 0.015)) * 100 - 1e-9) / 100, Math.floor(p * 10) / 100);
}
export function importes(tarifa, nBotellas, precioExtra, pct) {
  const total = totalReserva(tarifa, nBotellas, precioExtra);
  if (total == null) return null;
  const adelanto = r2((total * Math.max(0, Math.min(100, Number(pct) || 0))) / 100);
  const gastos = gastosGestion(adelanto);
  return { total, adelanto, gastos, hoy: r2(adelanto + gastos), resto: r2(Math.max(0, total - adelanto)) };
}
// Packs que valen para una mesa en la web: los que dice el servidor (condiciones de la mesa) o, si no los dice, los de su tamaño
export const packsDeMesa = (tarifas, mesa) => (tarifas || []).filter(t => (Array.isArray(mesa?.tarifas) ? mesa.tarifas.includes(t.id) : !t.tamano || !mesa || t.tamano === mesa.tamano));

// ---------- Condiciones de cada mesa (cfg.reglas[idMesa]) ----------
// Sin regla: cualquier tarifa. «minimo»: desde una tarifa (minTarifa) o un importe (minimo). «tarifas»: solo esas.
// «propia»: solo su tarifa, que vive en cfg.tarifas con «mesaId». Misma regla en la base de datos: reservas_tarifa_vale.
const precio = (t) => { const n = parseFloat(String(t?.precio ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
export const reglaDe = (cfg, id) => { const r = cfg?.reglas?.[id]; return r && ["minimo", "tarifas", "propia"].includes(r.modo) ? r : null; };
export const tarifasComunes = (cfg) => (cfg?.tarifas || []).filter(t => !t.mesaId);
export function minimoDeRegla(cfg, regla) {
  const t = regla?.minTarifa && tarifasComunes(cfg).find(x => x.id === regla.minTarifa);
  return t ? precio(t) : Number(regla?.minimo) > 0 ? Number(regla.minimo) : null;
}
// porTamano: en la web una mesa sin regla solo ofrece las tarifas de su tamaño; en el TPV se ofrecen todas
export function tarifasDeMesa(cfg, mesa, porTamano = false) {
  const regla = reglaDe(cfg, mesa?.id), comunes = tarifasComunes(cfg), talla = (t) => !t.tamano || t.tamano === mesa?.tamano;
  if (!regla) return porTamano ? comunes.filter(talla) : comunes;
  if (regla.modo === "propia") return (cfg.tarifas || []).filter(t => t.mesaId === mesa.id);
  if (regla.modo === "tarifas") return comunes.filter(t => (regla.tarifas || []).includes(t.id));
  const min = minimoDeRegla(cfg, regla);
  return min == null ? [] : comunes.filter(t => talla(t) && precio(t) != null && precio(t) >= min);
}
const eur = (n) => (Number(n) || 0).toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: "always" }) + " €";
// Condición de la mesa en pocas palabras (null si no tiene)
export function condicionMesa(cfg, mesa) {
  const regla = reglaDe(cfg, mesa?.id); if (!regla) return null;
  const ts = tarifasDeMesa(cfg, mesa);
  if (regla.modo === "minimo") { const min = minimoDeRegla(cfg, regla); return min == null ? "falta el mínimo" : `desde ${eur(min)}`; }
  if (!ts.length) return "falta elegir la tarifa";
  return regla.modo === "propia" ? `tarifa propia de ${eur(precio(ts[0]))}` : ts.length === 1 ? `solo ${ts[0].nombre}` : `${ts.length} tarifas elegidas`;
}
// Quitar una tarifa: el mínimo ligado a ella se queda en su precio y las mesas que la usaban dejan de ofrecerla
export function sinTarifa(cfg, id) {
  const t = (cfg.tarifas || []).find(x => x.id === id);
  const reglas = Object.fromEntries(Object.entries(cfg.reglas || {}).map(([m, r]) => [m, r.minTarifa === id ? { ...r, minTarifa: "", minimo: precio(t) || 0 } : r.tarifas ? { ...r, tarifas: r.tarifas.filter(x => x !== id) } : r]));
  return { ...cfg, tarifas: (cfg.tarifas || []).filter(x => x.id !== id), reglas };
}
// Poner (o quitar, con null) la regla de una mesa. Con «propia», su tarifa se crea o se actualiza
export function conRegla(cfg, mesaId, regla, propia) {
  const reglas = { ...(cfg.reglas || {}) }, tarifas = (cfg.tarifas || []).filter(t => t.mesaId !== mesaId);
  if (regla) reglas[mesaId] = regla; else delete reglas[mesaId];
  if (regla?.modo === "propia" && propia) tarifas.push({ ...propia, mesaId });
  return { ...cfg, reglas, tarifas };
}
// Evento duplicado: las reglas y las tarifas propias pasan a las mesas nuevas (mapa: id viejo → id nuevo)
export const reglasCopiadas = (c, mapa) => ({ ...c,
  tarifas: (c.tarifas || []).filter(t => !t.mesaId || mapa[t.mesaId]).map(t => (t.mesaId ? { ...t, mesaId: mapa[t.mesaId] } : t)),
  reglas: Object.fromEntries(Object.entries(c.reglas || {}).filter(([m]) => mapa[m]).map(([m, r]) => [mapa[m], r])) });
export const telefonoValido = (t) => String(t || "").replace(/\D/g, "").length >= 9;
export const emailValido = (e) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e).trim());
