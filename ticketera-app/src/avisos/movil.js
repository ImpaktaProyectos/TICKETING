// Avisos en ESTE móvil: saber si se puede, activarlos, probarlos y quitarlos.
// En iPhone los avisos web solo existen con la app en la pantalla de inicio (iOS 16.4 o posterior): lo decide Apple.
import { supabase } from "../supabase";

const K = "tixfast_avisos_movil";   // { u: cuenta, e: dirección del móvil }
const leer = () => { try { return JSON.parse(localStorage.getItem(K) || "null"); } catch { return null; } };
const apuntar = (v) => { try { v ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K); } catch {} };
const ua = () => navigator.userAgent || "";
export const esIOS = () => /iPhone|iPad|iPod/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);
export const esMovil = () => esIOS() || /Android/.test(ua());
export const instalada = () => navigator.standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches;
const puede = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const miCuenta = async () => (await supabase.auth.getSession()).data?.session?.user?.id || null;
const registro = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("La app aún se está preparando. Ciérrala, ábrela y prueba otra vez.")), 10000))]);
const etiqueta = () => `${/iPhone/.test(ua()) ? "iPhone" : esIOS() ? "iPad" : /Android/.test(ua()) ? (ua().match(/Android [\d.]+; ([^;)]+)/)?.[1] || "Android") : /Mac/.test(ua()) ? "Mac" : "Ordenador"}`.replace(/ Build.*/, "").replace(/^K$/, "Android").slice(0, 60);
const claveBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const igual = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

const MOTIVO = { sin_movil: "Este móvil ya no tiene los avisos activados. Actívalos otra vez.", no_llega: "No se ha podido enviar el aviso. Prueba otra vez en un momento.", muchas: "Has hecho muchas pruebas seguidas. Espera un rato.", sesion: "Vuelve a iniciar sesión y prueba otra vez." };
async function llamar(cuerpo) {
  const { data, error } = await supabase.functions.invoke("avisos", { body: cuerpo });
  if (error) { let m = null; try { m = (await error.context.json()).motivo; } catch {} throw new Error(MOTIVO[m] || "No se ha podido conectar. Comprueba internet y prueba otra vez."); }
  return data;
}
const mensajeDe = (error) => new Error(String(error.message || "").startsWith("TIXFAST: ") ? error.message.slice(9) : "No se ha podido guardar. Prueba otra vez.");
export const lanza = ({ data, error }) => { if (error) throw mensajeDe(error); return data; };

// activo · apagado · instalar (iPhone sin instalar) · antiguo (iOS viejo) · bloqueado (permiso denegado) · no (navegador sin avisos)
export async function estadoMovil() {
  if (esIOS() && !instalada()) return "instalar";
  if (!puede()) return esIOS() ? "antiguo" : "no";
  if (Notification.permission === "denied") return "bloqueado";
  const m = leer(); if (!m || Notification.permission !== "granted") return "apagado";
  return m.u === await miCuenta() ? "activo" : "apagado";
}
async function apuntarse(u) {
  const reg = await registro(), { clave } = await llamar({ accion: "clave" }), bytes = claveBytes(clave);
  let s = await reg.pushManager.getSubscription();
  if (s && s.options?.applicationServerKey && !igual(s.options.applicationServerKey, bytes)) { await s.unsubscribe(); s = null; }
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  const j = s.toJSON();
  lanza(await supabase.rpc("avisos_alta_movil", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_etiqueta: etiqueta() }));
  apuntar({ u, e: j.endpoint });
  return j.endpoint;
}
// Tiene que llamarse directamente al tocar el botón: el móvil solo enseña la pregunta del permiso si es respuesta a un toque
export async function activar() {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") throw Object.assign(new Error(permiso === "denied" ? "Has dicho que no al permiso de avisos." : "Falta tu permiso para enviarte avisos."), { permiso });
  const u = await miCuenta(); if (!u) throw new Error(MOTIVO.sesion);
  const endpoint = await apuntarse(u);
  await llamar({ accion: "probar", endpoint });
}
export const probar = (tipo) => llamar({ accion: "probar", tipo, endpoint: leer()?.e });
export const esteMovil = () => leer()?.e || null;
export async function desactivar() {
  const m = leer(); apuntar(null);
  let s = null; try { s = await (await registro()).pushManager.getSubscription(); } catch {}
  const e = s?.endpoint || m?.e;
  if (e) await supabase.rpc("avisos_baja_movil", { p_endpoint: e }).then(() => {}, () => {});
  if (s) await s.unsubscribe().catch(() => {});
}
// Al cerrar sesión este móvil deja de recibir avisos de la cuenta. No retrasa la salida más de 3 segundos.
export const alSalir = () => (leer() ? Promise.race([desactivar().catch(() => {}), new Promise(r => setTimeout(r, 3000))]) : Promise.resolve());
// Al abrir la app: el móvil puede haber cambiado de dirección, o los avisos haberse quitado desde otro móvil
export async function repasar() {
  const m = leer(); if (!m || !puede() || !navigator.onLine) return;
  try {
    const u = await miCuenta(); if (!u) return;
    if (m.u !== u || Notification.permission !== "granted") { apuntar(null); const s = await (await registro()).pushManager.getSubscription(); await s?.unsubscribe(); return; }
    const s = await (await registro()).pushManager.getSubscription();
    if (s && s.endpoint === m.e) {
      const { data, error } = await supabase.from("ticket_avisos_moviles").select("id").eq("endpoint", m.e).maybeSingle();
      if (!error && !data) { apuntar(null); await s.unsubscribe(); }
    } else await apuntarse(u);
  } catch {}
}
