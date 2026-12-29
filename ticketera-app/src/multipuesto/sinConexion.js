// ===================== MÓVIL DEL PUESTO · FUNCIONAR SIN INTERNET =====================
// Con internet decide siempre el servidor. Sin internet decide el móvil, con lo que descargó antes:
//   · la clave para reconocer tickets auténticos (no sirve para fabricar tickets que se paguen: ver qr/token.js),
//   · qué productos entrega este puesto y qué le queda por cada uno,
//   · los tickets ya entregados y las ventas anuladas que se conocían.
// Cada entrega se guarda en el móvil y se sube sola al volver la red, con el mismo identificador: nunca cuenta
// dos veces. Lo único que no se puede saber sin internet es si otro móvil acaba de canjear una copia: al subir,
// la primera entrega cuenta y la otra queda apuntada como copia.
import { comprobarSinConexion } from "../qr/token.js";

// Identificador corto de un ticket en la lista de ya entregados (el mismo que devuelve puesto_sin_conexion)
export const venta12 = (tk) => String(tk.ventaUuid).replace(/-/g, "").slice(0, 12);
export const claveUsado = (tk) => `${venta12(tk)}:${tk.idx}`;

// Decide un ticket sin preguntar a nadie. null = no se puede saber (queda pendiente y no se entrega).
export function decidirSinConexion({ tk, datos, usados, ahora = Date.now() }) {
  if (!tk || !datos?.clave) return null;
  const firma = comprobarSinConexion(tk, datos.clave);
  if (firma === null) return null;
  if (!firma) return { ok: false, motivo: "falso" };
  if (tk.prueba) return { ok: false, motivo: "prueba" };
  const pr = (datos.productos || []).find(x => x.p === tk.prod);
  const nombre = pr?.n || "";
  const usado = usados?.get(claveUsado(tk));
  if (usado !== undefined) return { ok: false, motivo: "ya_canjeado", nombre, canjeado_en: usado || null };
  if ((datos.anulados || []).includes(venta12(tk))) return { ok: false, motivo: "anulado", nombre };
  if (datos.fin && ahora > new Date(datos.fin).getTime()) return { ok: false, motivo: "caducado", nombre };
  if (!pr) return null;   // producto añadido después de la última descarga
  if (!pr.s) return { ok: false, motivo: "no_aqui", nombre, aceptan: pr.a || [] };
  return { ok: true, nombre, unidades: tk.unidades || 1, neto: Number(pr.t) || 0, valor: Number(pr.v) || 0, sinConexion: true };
}

// Une lo recién descargado con lo que ya tenía el móvil (el servidor solo manda lo nuevo desde la última vez)
export function unirDatos(previo, nuevo) {
  const mismo = previo && previo.id === nuevo.id;
  return {
    id: nuevo.id, clave: nuevo.clave, productos: nuevo.productos || [], fin: nuevo.fin || null, ahora: nuevo.ahora,
    anulados: [...new Set([...(mismo ? previo.anulados || [] : []), ...(nuevo.anulados || [])])],
  };
}

// Lo entregado que aún no ha subido, sumado al panel que dio el servidor la última vez
export function sumarPorSubir(panel, cola) {
  const ent = (cola || []).filter(x => x.entregado);
  if (!ent.length) return panel;
  const base = panel || { ok: true, resumen: [], historial: [], rechazos: 0 };
  const resumen = (base.resumen || []).map(x => ({ ...x }));
  const igual = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  ent.forEach(x => {
    let r = resumen.find(y => igual(y.nombre, x.nombre));
    if (!r) { r = { nombre: x.nombre, unidades: 0, valor: 0, neto: 0 }; resumen.push(r); }
    const u = x.unidades || 1;
    r.unidades += u; r.valor = Number(r.valor || 0) + (x.valor || 0) * u; r.neto = Number(r.neto || 0) + (x.neto || 0) * u;
  });
  const hist = ent.map(x => ({ t: new Date(x.t).toISOString(), nombre: x.nombre, unidades: x.unidades || 1, neto: (x.neto || 0) * (x.unidades || 1), porSubir: true })).reverse();
  return { ...base, resumen, historial: [...hist, ...(base.historial || [])] };
}

// Qué hacer con cada respuesta al subir. Solo sale de la cola lo que el servidor ha contestado con claridad.
export function repartirSubida(cola, resultados) {
  const por = new Map((resultados || []).map(r => [r.id, r]));
  const quedan = [], rechazadas = [];
  cola.forEach(it => {
    const r = por.get(it.id);
    if (!r || r.motivo === "error") quedan.push(it);
    else if (!r.ok) rechazadas.push({ id: it.id, t: it.t, nombre: it.nombre, motivo: r.motivo, canjeado_en: r.canjeado_en || null, barra: r.barra || null });
  });
  return { quedan, rechazadas };
}

/* ---------- PIN del puesto sin internet ----------
   Se guarda solo su huella (nunca el PIN), y tras 5 fallos hay que esperar 15 minutos. */
const aHex = (b) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");
const huella = async (pin, sal) => {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return aHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(sal), iterations: 310000 }, k, 256));
};
export async function guardarHuellaPin(pin) {
  const sal = aHex(crypto.getRandomValues(new Uint8Array(16)));
  return { sal, h: await huella(pin, sal), fallos: 0, hasta: 0 };
}
export async function probarPin(guardado, pin, ahora = Date.now()) {
  if (!guardado?.h) return { r: "sin_datos", guardado };
  if (guardado.hasta > ahora) return { r: "bloqueado", hasta: guardado.hasta, guardado };
  if (await huella(pin, guardado.sal) === guardado.h) return { r: "ok", guardado: { ...guardado, fallos: 0, hasta: 0 } };
  const fallos = (guardado.fallos || 0) + 1, fin = fallos >= 5;
  const g = { ...guardado, fallos: fin ? 0 : fallos, hasta: fin ? ahora + 15 * 60000 : 0 };
  return { r: fin ? "bloqueado" : "pin", quedan: 5 - fallos, hasta: g.hasta, guardado: g };
}
