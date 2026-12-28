// Google Drive · piezas sin red: se prueban con Node (ticketera-app/src/crm/fac/drive.test.mjs)
const b64 = (u8) => btoa(String.fromCharCode(...u8)), de64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const huella = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const llave = async (secreto) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secreto)), "AES-GCM", false, ["encrypt", "decrypt"]);
// El texto va ligado a la cuenta (dato adicional): copiado en otra fila no se puede descifrar
export async function cifrar(texto, secreto, cuenta) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(cuenta) }, await llave(secreto), new TextEncoder().encode(texto));
  return `v1.${b64(iv)}.${b64(new Uint8Array(c))}`;
}
export async function descifrar(dato, secreto, cuenta) {
  const [v, iv, c] = String(dato).split("."); if (v !== "v1") throw new Error("Formato desconocido");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: de64(iv), additionalData: new TextEncoder().encode(cuenta) }, await llave(secreto), de64(c)));
}
// Misma regla que periodo() en la app: ventas por fecha de operación, gastos por el trimestre en que se declaran
export function rutaDrive(f) {
  const d = f.tipo === "recibida" ? f.fecha_declaracion || f.fecha : f.fecha_operacion || f.fecha, [a, m] = String(d).split("-");
  return [a, `T${Math.floor((Number(m) - 1) / 3) + 1}`, f.tipo === "recibida" ? "Gastos" : "Ingresos"];
}
// Espera creciente; a las 24 horas se deja como fallido hasta pulsar «Reintentar»
const ESPERAS = [15, 30, 60, 120, 240, 480, 495];
export const esperaMin = (intentos) => ESPERAS[intentos] ?? null;
export function cuerpoSubida(meta, bytes, tipo, corte = "tixfast" + crypto.randomUUID()) {
  return { tipo: `multipart/related; boundary=${corte}`, cuerpo: new Blob([`--${corte}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${corte}\r\nContent-Type: ${tipo}\r\n\r\n`, bytes, `\r\n--${corte}--`]) };
}

// Copia (o manda a la papelera) un archivo. api(metodo, ruta, { params, json, subida }) → respuesta de Google.
// Se busca siempre por el identificador de la factura: repetir la operación no crea copias.
export async function copiarArchivo({ api, carpeta, factura, driveId, borrar, nombre, bytes, tipo }) {
  const existe = async (id) => { if (!id) return null; try { const x = await api("GET", `files/${id}`, { params: { fields: "id,parents,trashed" } }); return x.trashed ? null : x; } catch (e) { if (e.estado === 404) return null; throw e; } };
  const busca = async () => (await api("GET", "files", { params: { q: `appProperties has { key='tixfast_factura' and value='${factura.id}' } and trashed=false`, fields: "files(id,parents)", pageSize: "1" } })).files?.[0] || null;
  const actual = (await existe(driveId)) || (await busca());
  if (borrar) { if (actual) await api("PATCH", `files/${actual.id}`, { json: { trashed: true } }); return null; }
  const destino = await carpeta(rutaDrive(factura)), meta = { name: nombre, appProperties: { tixfast_factura: factura.id } };
  if (!actual) return (await api("POST", "files", { subida: cuerpoSubida({ ...meta, parents: [destino] }, bytes, tipo), params: { fields: "id" } })).id;
  const otros = (actual.parents || []).filter((p) => p !== destino);
  await api("PATCH", `files/${actual.id}`, { subida: cuerpoSubida(meta, bytes, tipo), params: { fields: "id", ...((actual.parents || []).includes(destino) ? {} : { addParents: destino, ...(otros.length ? { removeParents: otros.join(",") } : {}) }) } });
  return actual.id;
}
