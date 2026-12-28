// TIXFAST · copia de las facturas en el Google Drive del organizador
// Con la sesión del usuario (POST { accion, origen }):
//   estado · conectar → { url } · terminar { code, estado } · sincronizar · copiar_todo · desconectar
// GET: vuelta de Google. No conecta nada: devuelve a la app, que termina con la sesión abierta. Así nadie puede
//   enlazar el Drive de otra persona enviándole un enlace.
// Tarea automática: POST { accion: "cola", clave }.
// Secretos: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, DRIVE_CLAVE. Se publica sin verificación de JWT (Google y la tarea no la envían).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { cifrar, copiarArchivo, descifrar, esperaMin, hex, huella } from "../_shared/drive.js";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "", SECRETO = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "", CLAVE = Deno.env.get("DRIVE_CLAVE") ?? "";
const VUELTA = `${URL_SB}/functions/v1/drive`, disponible = !!(ID && SECRETO && CLAVE.length >= 24);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Aviso extends Error {}            // mensajes que sí puede leer el usuario
class Permiso extends Error {}          // Google ha retirado el acceso

const DOMINIOS = ["somostixfast.vercel.app", "tixfast.app"];
function origenValido(o: unknown) {
  try {
    const u = new URL(String(o));
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return u.origin;
    if (u.protocol === "https:" && DOMINIOS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))) return u.origin;
  } catch { /* nada */ }
  return null;
}
async function usuario(req: Request) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t || t.startsWith("sb_")) return null;
  return (await admin.auth.getUser(t)).data?.user ?? null;
}
const bien = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

async function token(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: ID, client_secret: SECRETO, ...params }) });
  const d = await r.json().catch(() => ({}));
  if (d.error === "invalid_grant") throw new Permiso();
  if (!r.ok) throw new Error(`Google ${r.status}`);
  return d;
}
const google = (acceso: string) => async (metodo: string, ruta: string, o: any = {}) => {
  const p = new URLSearchParams({ ...(o.params || {}), ...(o.subida ? { uploadType: "multipart" } : {}) });
  const r = await fetch(`https://www.googleapis.com/${o.subida ? "upload/" : ""}drive/v3/${ruta}?${p}`, {
    method: metodo, headers: { Authorization: `Bearer ${acceso}`, ...(o.subida ? { "Content-Type": o.subida.tipo } : o.json ? { "Content-Type": "application/json" } : {}) },
    body: o.subida ? o.subida.cuerpo : o.json ? JSON.stringify(o.json) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error(`Drive ${r.status}`), { estado: r.status });
  return r.status === 204 ? {} : await r.json();
};

async function copiarPendientes(owner: string, hasta: number) {
  if (!bien(await admin.rpc("fac_drive_ocupar", { p_owner: owner }))) return 0;
  let hechos = 0;
  try {
    const D: any = bien(await admin.from("ticket_fac_drive").select("*").eq("owner_id", owner).single());
    const api = google((await token({ grant_type: "refresh_token", refresh_token: await descifrar(D.permiso, CLAVE, owner) })).access_token);
    const cache = new Map<string, string>();
    const hija = async (nombre: string, clave: string, padre?: string) => {
      if (cache.has(clave)) return cache.get(clave)!;
      const q = `appProperties has { key='tixfast_carpeta' and value='${clave}' } and trashed=false${padre ? ` and '${padre}' in parents` : ""}`;
      let id = (await api("GET", "files", { params: { q, fields: "files(id)", orderBy: "createdTime", pageSize: "1" } })).files?.[0]?.id;
      if (!id) id = (await api("POST", "files", { params: { fields: "id" }, json: { name: nombre, mimeType: "application/vnd.google-apps.folder", appProperties: { tixfast_carpeta: clave }, ...(padre ? { parents: [padre] } : {}) } })).id;
      cache.set(clave, id); return id as string;
    };
    const raiz = await hija("TIXFAST Facturas", "raiz");
    if (raiz !== D.carpeta_id) await admin.from("ticket_fac_drive").update({ carpeta_id: raiz }).eq("owner_id", owner);
    const carpeta = async (r: string[]) => { let p = raiz, k = ""; for (const x of r) { k = k ? `${k}/${x}` : x; p = await hija(x, k, p); } return p; };
    while (Date.now() < hasta) {
      const cola: any[] = bien(await admin.from("ticket_fac_drive_archivos").select("*").eq("owner_id", owner).eq("estado", "pendiente").lte("proximo_en", new Date().toISOString()).order("proximo_en").limit(10)) || [];
      if (!cola.length) break;
      for (const a of cola) {
        if (Date.now() >= hasta) break;
        try {
          const f: any = bien(await admin.from("ticket_fac_facturas").select("id, tipo, fecha, fecha_operacion, fecha_declaracion, archivo_path").eq("id", a.factura_id).eq("owner_id", owner).maybeSingle());
          const borrar = a.borrar || !f?.archivo_path;
          // Solo archivos de la carpeta de su propia cuenta
          if (!borrar && !f.archivo_path.startsWith(`${owner}/`)) throw new Error("Ruta no válida");
          let bytes: Uint8Array | undefined, tipo = "application/pdf";
          if (!borrar) { const b = bien(await admin.storage.from("facturas").download(f.archivo_path))!; bytes = new Uint8Array(await b.arrayBuffer()); tipo = b.type || tipo; }
          const id = await copiarArchivo({ api, carpeta, factura: f || { id: a.factura_id }, driveId: a.drive_id, borrar, nombre: f?.archivo_path?.split("/").pop(), bytes, tipo });
          // «version»: si la factura ha cambiado mientras se copiaba, la fila sigue pendiente y se repite
          if (borrar) await admin.from("ticket_fac_drive_archivos").delete().eq("factura_id", a.factura_id).eq("version", a.version);
          else {
            await admin.from("ticket_fac_drive_archivos").update({ drive_id: id }).eq("factura_id", a.factura_id);
            await admin.from("ticket_fac_drive_archivos").update({ archivo_path: f.archivo_path, estado: "copiado", intentos: 0, actualizado_en: new Date().toISOString() }).eq("factura_id", a.factura_id).eq("version", a.version);
          }
          hechos++;
        } catch (e) {
          if (e instanceof Permiso || (e as any)?.estado === 401) throw new Permiso();
          const min = esperaMin(a.intentos);
          await admin.from("ticket_fac_drive_archivos").update(min === null ? { estado: "fallido" } : { intentos: a.intentos + 1, proximo_en: new Date(Date.now() + min * 6e4).toISOString() }).eq("factura_id", a.factura_id).eq("version", a.version);
        }
      }
    }
  } catch (e) {
    if (e instanceof Permiso) await admin.from("ticket_fac_drive").update({ reconectar: true }).eq("owner_id", owner); else throw e;
  } finally { await admin.from("ticket_fac_drive").update({ ocupado_hasta: new Date().toISOString() }).eq("owner_id", owner); }
  return hechos;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams, estado = q.get("state") || "";
      const o = origenValido(estado.split("|")[1]) || `https://${DOMINIOS[0]}`;
      const u = new URL("/", o); u.searchParams.set("drive", "1");
      if (q.get("code")) { u.searchParams.set("codigo", q.get("code")!); u.searchParams.set("estado", estado); }
      return new Response(null, { status: 302, headers: { Location: u.toString(), "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
    }
    const c = await req.json().catch(() => ({}));
    if (c.accion === "cola") {
      const k = (await admin.from("ticket_pago_config").select("valor").eq("clave", "cron_clave").maybeSingle()).data?.valor;
      if (!k || c.clave !== k) return json({ error: "No autorizado" }, 401);
      if (!disponible) return json({ ok: true });
      const filas: any[] = bien(await admin.from("ticket_fac_drive_archivos").select("owner_id").eq("estado", "pendiente").lte("proximo_en", new Date().toISOString()).order("proximo_en").limit(500)) || [];
      const fin = Date.now() + 45000; let n = 0;
      for (const o of new Set(filas.map((x) => x.owner_id as string))) { if (Date.now() >= fin) break; try { n += await copiarPendientes(o, Math.min(fin, Date.now() + 15000)); } catch (e) { console.error("drive", (e as Error)?.message); } }
      return json({ ok: true, copiados: n });
    }
    const u = await usuario(req);
    if (!u) return json({ error: "Vuelve a iniciar sesión" }, 200);
    if (!disponible) return json(c.accion === "estado" ? { disponible: false } : { error: "Google Drive aún no está disponible" });

    if (c.accion === "conectar") {
      const o = origenValido(c.origen); if (!o) throw new Aviso("Abre TIXFAST desde su dirección habitual");
      const estado = `${hex(crypto.getRandomValues(new Uint8Array(24)).buffer)}|${o}`;
      await admin.from("ticket_fac_drive_estados").delete().eq("owner_id", u.id);
      bien(await admin.from("ticket_fac_drive_estados").insert({ huella: await huella(estado), owner_id: u.id, caduca_en: new Date(Date.now() + 6e5).toISOString() }));
      return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: ID, redirect_uri: VUELTA, response_type: "code", scope: "https://www.googleapis.com/auth/drive.file", access_type: "offline", prompt: "consent", state: estado })}` });
    }
    if (c.accion === "terminar") {
      const s: any = bien(await admin.from("ticket_fac_drive_estados").delete().eq("huella", await huella(String(c.estado || ""))).eq("owner_id", u.id).gt("caduca_en", new Date().toISOString()).select("huella").maybeSingle());
      if (!s) throw new Aviso("La conexión ha caducado. Vuelve a pulsar «Conecta con tu Google Drive»");
      let t: any; try { t = await token({ grant_type: "authorization_code", code: String(c.code || ""), redirect_uri: VUELTA }); } catch { throw new Aviso("Google no ha completado la conexión. Inténtalo de nuevo"); }
      if (!t.refresh_token || !String(t.scope || "").includes("drive.file")) throw new Aviso("Falta el permiso de Google Drive. Vuelve a conectar y marca la casilla");
      const email = (await google(t.access_token)("GET", "about", { params: { fields: "user(emailAddress)" } }).catch(() => null))?.user?.emailAddress || null;
      const antes: any = (await admin.from("ticket_fac_drive").select("email").eq("owner_id", u.id).maybeSingle()).data;
      // Otra cuenta de Google: lo copiado en la anterior se copia también en la nueva
      if (antes && antes.email !== email) await admin.from("ticket_fac_drive_archivos").delete().eq("owner_id", u.id);
      bien(await admin.from("ticket_fac_drive").upsert({ owner_id: u.id, permiso: await cifrar(t.refresh_token, CLAVE, u.id), email, carpeta_id: null, reconectar: false, ocupado_hasta: new Date().toISOString() }));
      bien(await admin.rpc("fac_drive_encolar_todo", { p_owner: u.id }));
      return json({ ok: true });
    }
    if (c.accion === "sincronizar") return json({ ok: true, copiados: await copiarPendientes(u.id, Date.now() + 25000) });
    if (c.accion === "copiar_todo") return json({ ok: true, pendientes: bien(await admin.rpc("fac_drive_encolar_todo", { p_owner: u.id })) });
    if (c.accion === "desconectar") {
      const D: any = (await admin.from("ticket_fac_drive").select("permiso").eq("owner_id", u.id).maybeSingle()).data;
      if (D) { try { await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: await descifrar(D.permiso, CLAVE, u.id) }) }); } catch { /* se borra igualmente */ } }
      bien(await admin.from("ticket_fac_drive").delete().eq("owner_id", u.id)); await admin.from("ticket_fac_drive_archivos").delete().eq("owner_id", u.id);
      return json({ ok: true });
    }
    if (c.accion === "estado") {
      const D: any = bien(await admin.from("ticket_fac_drive").select("email, carpeta_id, reconectar").eq("owner_id", u.id).maybeSingle());
      if (!D) return json({ disponible: true, conectado: false });
      const cuantos = async (e: string) => (await admin.from("ticket_fac_drive_archivos").select("factura_id", { count: "exact", head: true }).eq("owner_id", u.id).eq("estado", e)).count || 0;
      const [pendientes, copiados, fallidos] = await Promise.all(["pendiente", "copiado", "fallido"].map(cuantos));
      return json({ disponible: true, conectado: true, email: D.email, reconectar: D.reconectar, enlace: D.carpeta_id ? `https://drive.google.com/drive/folders/${D.carpeta_id}` : null, pendientes, copiados, fallidos });
    }
    return json({ error: "Acción no válida" });
  } catch (e) {
    if (!(e instanceof Aviso)) console.error("drive", (e as Error)?.message);
    return json({ error: e instanceof Aviso ? e.message : "No se ha podido completar. Inténtalo de nuevo en unos minutos" });
  }
});
