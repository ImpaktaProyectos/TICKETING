// TIXFAST · VERI*FACTU: envío de las facturas a la Agencia Tributaria
// Con la sesión del usuario (POST { accion }):
//   estado · certificado { archivo, clave } · probar · activar · desactivar · quitar · enviar · reintentar
// Tarea automática: POST { accion: "cola", clave }.
// Secretos: VERIFACTU_CLAVE (24 caracteres o más), VERIFACTU_PRODUCTOR_NIF, VERIFACTU_PRODUCTOR_NOMBRE.
// Se publica sin verificación de JWT (la tarea automática no lo envía). El certificado nunca vuelve a la app ni a los registros.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import forge from "npm:node-forge@1.4.5";
import { cifrar, descifrar } from "../_shared/drive.js";
import { leerCertificado } from "../_shared/certificado.js";
import { casar, cuerpoEnvio, huellaAlta, leerRespuesta, registroAlta, SERVICIO, sobre } from "../_shared/verifactu.js";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CLAVE = Deno.env.get("VERIFACTU_CLAVE") ?? "", SIF = { nif: Deno.env.get("VERIFACTU_PRODUCTOR_NIF") ?? "", nombre: Deno.env.get("VERIFACTU_PRODUCTOR_NOMBRE") ?? "" };
const disponible = CLAVE.length >= 24 && !!SIF.nif && !!SIF.nombre;
const LOTE = 500;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Aviso extends Error {}            // mensajes que sí puede leer el usuario
const bien = <T>(r: { data: T; error: any }) => { if (r.error) throw r.error.code === "P0001" ? new Aviso(r.error.message) : r.error; return r.data; };
const T = "ticket_fac_verifactu", R = "ticket_fac_vf_registros";

async function usuario(req: Request) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t || t.startsWith("sb_")) return null;
  return (await admin.auth.getUser(t)).data?.user ?? null;
}
const conexion = async (owner: string): Promise<any> => bien(await admin.from(T).select("*").eq("owner_id", owner).maybeSingle());

async function llamar(V: any, xml: string, real: boolean) {
  const crear = (Deno as any).createHttpClient;
  if (!crear) throw new Aviso("La conexión con Hacienda no está disponible en este momento");
  const { cert, key } = JSON.parse(await descifrar(V.certificado, CLAVE, V.owner_id));
  const client = crear({ cert, key, certChain: cert, privateKey: key });   // los dos nombres: cambian según la versión del servidor
  try {
    const r = await fetch(SERVICIO[`${real ? "real" : "pruebas"}${V.sello ? "_sello" : ""}` as keyof typeof SERVICIO], { method: "POST", headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' }, body: sobre(xml), signal: AbortSignal.timeout(40000), redirect: "error", client } as any);
    const t = await r.text();
    if (!r.ok && !/Fault/.test(t)) throw new Error(`Hacienda ${r.status}`);
    return leerRespuesta(t);
  } finally { client.close?.(); }
}

// Un solo envío por llamada: Hacienda marca cuánto hay que esperar hasta el siguiente
async function enviar(owner: string) {
  if (!bien(await admin.rpc("fac_vf_ocupar", { p_owner: owner }))) return 0;
  const cambio: any = { ocupado_hasta: new Date().toISOString() };
  let fallos = 0;
  try {
    const V = await conexion(owner); fallos = V.fallos;
    const filas: any[] = bien(await admin.from(R).select("id, codigo, datos, creado_en").eq("owner_id", owner).eq("estado", "pendiente").order("id").limit(LOTE)) || [];
    if (!filas.length) return 0;
    const registros = await Promise.all(filas.map((f) => registroAlta(f.datos, SIF)));
    const ult = filas.at(-1).datos, incidencia = Date.now() - Date.parse(filas[0].creado_en) > 5 * 6e4;
    const res: any = await llamar(V, cuerpoEnvio({ emisor: { razon: ult.razon, nif: ult.nif }, registros, incidencia }), true);
    if (res.fallo) throw new Aviso(res.fallo);
    const enviado_en = new Date().toISOString(); let n = 0;
    for (const { registro, linea } of casar(filas, res.lineas)) {
      if (!linea) continue;                                  // sin respuesta para esta: sigue pendiente
      bien(await admin.from(R).update({ estado: linea.estado, error: linea.error, mensaje: linea.mensaje?.slice(0, 500) ?? null, csv: res.csv, enviado_en }).eq("id", registro.id)); n++;
    }
    if (!n) throw new Aviso("Hacienda no ha confirmado ninguna factura del envío");
    Object.assign(cambio, { fallos: 0, error: null, proximo_envio: new Date(Date.now() + res.espera * 1000).toISOString() });
    return n;
  } catch (e) {
    console.error("verifactu", (e as Error)?.message);
    // 2, 4, 8… minutos y como mucho una hora: no se deja de intentar
    Object.assign(cambio, { fallos: fallos + 1, error: (e instanceof Aviso ? e.message : "No se ha podido conectar con Hacienda").slice(0, 500), proximo_envio: new Date(Date.now() + Math.min(60, 2 ** Math.min(fallos + 1, 6)) * 6e4).toISOString() });
    return 0;
  } finally { await admin.from(T).update(cambio).eq("owner_id", owner); }
}

const emisorDe = async (owner: string): Promise<any> => { const e = bien(await admin.from("ticket_fac_emisor").select("nif, razon_social").eq("owner_id", owner).maybeSingle()); if (!e) throw new Aviso("Primero rellena tus datos fiscales"); return e; };
// Factura inventada al servicio de pruebas: comprueba el certificado y el formato sin tocar ninguna factura
async function probar(owner: string) {
  const V = await conexion(owner), E = await emisorDe(owner);
  if (!V) throw new Aviso("Primero sube tu certificado digital");
  if (E.nif !== V.nif) throw new Aviso("El certificado no corresponde al NIF de tus datos fiscales");
  const ahora = new Date(), p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset" }).formatToParts(ahora).map((x) => [x.type, x.value]));
  const fecha = `${p.year}-${p.month}-${p.day}`;
  const d: any = { nif: E.nif, razon: E.razon_social, codigo: `PRUEBA-${ahora.getTime()}`, fecha, tipo: "F1", descripcion: "Prueba de conexión", destinatario: { nombre: SIF.nombre, nif: SIF.nif, pais: "ES" }, desglose: [{ tipo: 21, base: 1, cuota: 0.21 }], cuota: 0.21, importe: 1.21, fecha_hora: `${fecha}T${p.hour}:${p.minute}:${p.second}${p.timeZoneName.replace("GMT", "")}`, instalacion: `prueba-${V.instalacion}`, anterior: null };
  d.huella = await huellaAlta(d);
  let r: any; try { r = await llamar(V, cuerpoEnvio({ emisor: { razon: E.razon_social, nif: E.nif }, registros: [await registroAlta(d, SIF)], incidencia: false }), false); }
  catch (e) { if (e instanceof Aviso) throw e; console.error("verifactu prueba", (e as Error)?.message); throw new Aviso("No se ha podido conectar con Hacienda. Comprueba que el certificado está vigente e inténtalo de nuevo"); }
  if (r.fallo) throw new Aviso(`Hacienda ha respondido: ${r.fallo}`);
  if (!["aceptado", "con_errores"].includes(r.lineas[0]?.estado)) throw new Aviso(`Hacienda no ha aceptado la prueba: ${r.lineas[0]?.mensaje || "sin explicación"}`);
  bien(await admin.from(T).update({ prueba_ok_en: new Date().toISOString(), error: null }).eq("owner_id", owner).eq("certificado", V.certificado));
}

async function guardarCertificado(owner: string, c: any) {
  const b64 = String(c.archivo || ""); if (!b64 || b64.length > 100000) throw new Aviso("El archivo no parece un certificado digital");
  let k: any; try { k = leerCertificado(forge, atob(b64), String(c.clave || "")); } catch (e) { throw new Aviso((e as Error).message.length < 120 ? (e as Error).message : "No se puede leer el certificado"); }
  const E = await emisorDe(owner), V = await conexion(owner);
  if (k.hasta <= new Date()) throw new Aviso("Este certificado ha caducado. Renuévalo y súbelo de nuevo");
  if (k.desde > new Date()) throw new Aviso("Este certificado todavía no es válido");
  if (!k.nifs.includes(E.nif)) throw new Aviso(`El certificado no corresponde al NIF de tus datos fiscales (${E.nif})`);
  if (V?.activo && V.nif !== E.nif) throw new Aviso("Con VERI*FACTU activo, el certificado debe ser del mismo NIF");
  const fila: any = { owner_id: owner, nif: E.nif, certificado: await cifrar(JSON.stringify({ cert: k.cert, key: k.key }), CLAVE, owner), titular: k.titular, sello: k.sello, caduca_en: k.hasta.toISOString(), error: null, fallos: 0, actualizado_en: new Date().toISOString() };
  if (!V?.activo) fila.prueba_ok_en = null;
  if (V && V.nif !== E.nif) fila.instalacion = crypto.randomUUID();   // otro titular: otra cadena
  bien(await admin.from(T).upsert(fila));
}

async function estado(owner: string) {
  const V = await conexion(owner); if (!V) return { disponible: true, conectado: false };
  const pendientes = (await admin.from(R).select("id", { count: "exact", head: true }).eq("owner_id", owner).eq("estado", "pendiente")).count || 0;
  return { disponible: true, conectado: true, activo: V.activo, titular: V.titular, nif: V.nif, caduca_en: V.caduca_en, probado: !!V.prueba_ok_en, activado_en: V.activado_en, pendientes, error: V.error };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const c = await req.json().catch(() => ({}));
    if (c.accion === "cola") {
      const k = (await admin.from("ticket_pago_config").select("valor").eq("clave", "cron_clave").maybeSingle()).data?.valor;
      if (!k || c.clave !== k) return json({ error: "No autorizado" }, 401);
      if (!disponible) return json({ ok: true });
      const fin = Date.now() + 45000; let n = 0;
      for (const o of (bien(await admin.rpc("fac_vf_cola")) || []) as string[]) { if (Date.now() >= fin) break; try { n += await enviar(o); } catch (e) { console.error("verifactu", (e as Error)?.message); } }
      return json({ ok: true, enviados: n });
    }
    const u = await usuario(req);
    if (!u) return json({ error: "Vuelve a iniciar sesión" });
    if (!disponible) return json(c.accion === "estado" ? { disponible: false } : { error: "VERI*FACTU aún no está disponible" });
    switch (c.accion) {
      case "estado": break;
      case "certificado": await guardarCertificado(u.id, c); break;
      case "probar": await probar(u.id); break;
      case "activar": bien(await admin.rpc("fac_vf_activar", { p_owner: u.id })); break;
      case "desactivar": bien(await admin.rpc("fac_vf_desactivar", { p_owner: u.id })); break;
      case "quitar": if ((await conexion(u.id))?.activo) throw new Aviso("Primero desactiva VERI*FACTU"); bien(await admin.from(T).delete().eq("owner_id", u.id).eq("activo", false)); break;
      case "reintentar": bien(await admin.from(T).update({ proximo_envio: new Date().toISOString() }).eq("owner_id", u.id).gt("fallos", 0)); await enviar(u.id); break;
      case "enviar": await enviar(u.id); break;
      default: return json({ error: "Acción no válida" });
    }
    return json(await estado(u.id));
  } catch (e) {
    if (!(e instanceof Aviso)) console.error("verifactu", (e as Error)?.message);
    return json({ error: e instanceof Aviso ? e.message : "No se ha podido completar. Inténtalo de nuevo en unos minutos" });
  }
});
