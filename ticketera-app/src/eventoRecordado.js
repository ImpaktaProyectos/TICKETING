// El evento elegido en este equipo: la app lo recuerda al volver a abrirse (cada cuenta, el suyo).
import { scopedKey } from "./db";

const clave = () => scopedKey("tixfast_evento");
export const eventoRecordado = () => { try { return localStorage.getItem(clave()); } catch { return null; } };
export function recordarEvento(id) { try { localStorage.setItem(clave(), id); } catch {} }
