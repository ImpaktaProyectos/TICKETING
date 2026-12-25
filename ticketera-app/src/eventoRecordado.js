// El evento elegido en este equipo: la app lo recuerda al volver a abrirse (cada cuenta, el suyo).
import { scopedKey } from "./db";

let ahora = null;   // elegido desde que se abrió la app
const clave = () => scopedKey("tixfast_evento");
export const eventoRecordado = () => { try { return localStorage.getItem(clave()); } catch { return ahora; } };
export const elegidoAhora = () => ahora;
export function recordarEvento(id) { ahora = id; try { localStorage.setItem(clave(), id); } catch {} }
