// TIXFAST · avisos en el móvil
//   clave   {}                    → clave pública para que el navegador se apunte
//   probar  { tipo?, endpoint? }  → con sesión: manda un aviso de ejemplo a ese móvil (o a todos los de la cuenta)
//   enviar  { clave }             → lo llama la base de datos cuando hay avisos preparados
// Las claves de firma las crea la propia función la primera vez y se quedan en la base de datos (nadie las ve ni las escribe).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { ejemplo, mensaje, tipoDe } from "../_shared/avisos.js";
import { enviarPush, nuevasClaves } from "../_shared/webpush.js";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CONTACTO = "https://somostixfast.vercel.app";

let claves: { publica: string; privada: JsonWebKey } | null = null;
async function misClaves() {
  if (claves) return claves;
  const leer = async () => { const { data, error } = await admin.from("ticket_pago_config").select("valor").eq("clave", "avisos_vapid").maybeSingle(); if (error) throw error; return data?.valor; };
  let v = await leer();
  if (!v) {
    await admin.from("ticket_pago_config").upsert({ clave: "avisos_vapid", valor: JSON.stringify(await nuevasClaves()) }, { onConflict: "clave", ignoreDuplicates: true });
    v = await leer();   // si dos llamadas las crean a la vez, valen las primeras
  }
  return (claves = JSON.parse(v!));
}

type Movil = { id: string; owner_id: string; endpoint: string; p256dh: string; auth: string; fallos: number };
async function mandar(moviles: Movil[], datos: unknown) {
  const k = await misClaves(); let ok = 0, reintentar = false;
  await Promise.all(moviles.map(async (m) => {
    let s = 0; try { s = await enviarPush(m, datos, k, CONTACTO); } catch (e) { console.error("push", (e as Error).message); }
    if (s >= 200 && s < 300) { ok++; await admin.from("ticket_avisos_moviles").update({ ultimo_ok: new Date().toISOString(), fallos: 0 }).eq("id", m.id); }
    else if (s === 404 || s === 410) await admin.from("ticket_avisos_moviles").delete().eq("id", m.id);   // desinstaló la app o quitó el permiso
    else { if (s === 0 || s === 429 || s >= 500) reintentar = true; await admin.from("ticket_avisos_moviles").update({ fallos: m.fallos + 1 }).eq("id", m.id); }
  }));
  return { ok, reintentar };
}
const destino = (tipo: string, evento?: string) => `/?${new URLSearchParams({ aviso: tipoDe(tipo)?.ir || "app", ...(evento ? { evento } : {}) })}`;

async function enviar() {
  const { data, error } = await admin.rpc("avisos_reclamar", { p_limite: 200 });
  if (error) throw error;
  const filas = data || []; if (!filas.length) return 0;
  const cuentas = [...new Set(filas.map((f: { owner_id: string }) => f.owner_id))];
  const [{ data: mov }, { data: conf }] = await Promise.all([
    admin.from("ticket_avisos_moviles").select("id, owner_id, endpoint, p256dh, auth, fallos").in("owner_id", cuentas),
    admin.from("ticket_avisos_config").select("owner_id, ajustes").in("owner_id", cuentas)]);
  for (const f of filas) {
    const m = mensaje(f.tipo, f.datos, conf?.find((c) => c.owner_id === f.owner_id)?.ajustes);
    const r = await mandar((mov || []).filter((x) => x.owner_id === f.owner_id) as Movil[], { ...m, id: f.id, url: destino(f.tipo, f.datos?.evento_id) });
    const otra = !r.ok && r.reintentar && f.intentos < 3;
    await admin.from("ticket_avisos_envios").update({ titulo: m.titulo, texto: m.texto, moviles: r.ok, ...(otra ? { enviado_en: null } : {}) }).eq("id", f.id);
  }
  return filas.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    if (b.accion === "clave") return json({ ok: true, clave: (await misClaves()).publica });
    if (b.accion === "enviar") {
      const { data: k } = await admin.from("ticket_pago_config").select("valor").eq("clave", "cron_clave").maybeSingle();
      if (!k?.valor || b.clave !== k.valor) return json({ ok: false, motivo: "clave" }, 403);
      return json({ ok: true, avisos: await enviar() });
    }
    if (b.accion === "probar") {
      const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = t && !t.startsWith("sb_") ? await admin.auth.getUser(t) : { data: null };
      if (!u?.user) return json({ ok: false, motivo: "sesion" }, 401);
      const owner = u.user.id, hora = new Date(Date.now() - 3600e3).toISOString();
      const { count } = await admin.from("ticket_avisos_envios").select("id", { count: "exact", head: true }).eq("owner_id", owner).like("tipo", "prueba%").gt("creado_en", hora);
      if ((count || 0) >= 40) return json({ ok: false, motivo: "muchas" }, 429);
      let q = admin.from("ticket_avisos_moviles").select("id, owner_id, endpoint, p256dh, auth, fallos").eq("owner_id", owner);
      if (typeof b.endpoint === "string") q = q.eq("endpoint", b.endpoint);
      const [{ data: mov }, { data: conf }, { data: ev }] = await Promise.all([q, admin.from("ticket_avisos_config").select("ajustes").eq("owner_id", owner).maybeSingle(),
        admin.from("ticket_eventos").select("nombre").eq("owner_id", owner).is("borrado_en", null).order("fecha", { ascending: false, nullsFirst: false }).limit(1).maybeSingle()]);
      if (!mov?.length) return json({ ok: false, motivo: "sin_movil" }, 404);
      const tipo = tipoDe(b.tipo)?.k;
      const m = tipo ? ejemplo(tipo, conf?.ajustes, ev?.nombre) : { titulo: "¡Avisos activados!", texto: "A partir de ahora te avisaremos aquí de lo importante de tus eventos." };
      if (tipo) m.titulo = `Prueba · ${m.titulo}`;
      const r = await mandar(mov as Movil[], { ...m, id: crypto.randomUUID(), url: "/?aviso=app" });
      await admin.from("ticket_avisos_envios").insert({ owner_id: owner, tipo: tipo ? `prueba_${tipo}` : "prueba", titulo: m.titulo, texto: m.texto, enviado_en: new Date().toISOString(), moviles: r.ok });
      return json(r.ok ? { ok: true, moviles: r.ok } : { ok: false, motivo: "no_llega" }, r.ok ? 200 : 502);
    }
    return json({ ok: false, motivo: "accion" }, 400);
  } catch (e) {
    console.error((e as Error).message);
    try { await admin.from("ticket_errores").insert({ owner_id: null, origen: "avisos", mensaje: String((e as Error).message).slice(0, 500) }); } catch { /* nada */ }
    return json({ ok: false, motivo: "error" }, 500);
  }
});
