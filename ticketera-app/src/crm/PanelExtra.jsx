// ===================== CRM · PANEL: avisos, venta online en directo y ranking de RRPP =====================
// Lo que el Panel del evento añade para que, de un vistazo, se sepa qué hacer:
//   · Avisos: lo pendiente (cierre Z, pagos, RRPP…) con un botón que lleva a donde se arregla.
//   · Venta online: visitas de la página del evento (también en los últimos 15 minutos) y cuántas acaban comprando.
//   · Ranking de RRPP: quién vende más entradas en este evento.
import React, { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { money, C, Icon } from "./ui";

const pct = (a, b) => (b ? Math.round((a - b) / Math.abs(b) * 100) : null);
const terminado = (ev) => {
  const fin = ev?.endsAt ? new Date(ev.endsAt) : ev?.date ? new Date(`${ev.date}T23:59:59`) : null;
  return fin && !isNaN(fin) ? fin < new Date() : false;
};
const diasHasta = (ev) => {
  if (!ev?.date) return null;
  const d = new Date(`${ev.date}T12:00:00`); if (isNaN(d)) return null;
  return Math.round((d - new Date()) / 86400000);
};

// Datos online del evento: RRPP, visitas y estado de la web. Las visitas se refrescan cada 30 s.
export function useDatosOnline(ev) {
  const [d, setD] = useState({ rrpp: null, visitas: null, ventas: null, web: undefined });
  useEffect(() => {
    let vivo = true;
    const sinErr = (p) => p.then(r => (r.error ? null : r.data), () => null);
    // Entradas vendidas en la página (todas, no solo las de RRPP): sin pruebas, invitaciones, anuladas ni las cobradas en efectivo
    const ventas = () => supabase.from("ticket_web_entradas").select("id, ticket_web_pedidos!inner(estado)", { count: "exact", head: true })
      .eq("evento_id", ev.id).eq("estado", "valida").eq("prueba", false).in("ticket_web_pedidos.estado", ["pagado", "gratis"]).eq("ticket_web_pedidos.rrpp_efectivo", false)
      .then(r => vivo && setD(x => ({ ...x, ventas: r.error ? false : r.count ?? 0 })), () => vivo && setD(x => ({ ...x, ventas: false })));
    const visitas = () => sinErr(supabase.rpc("web_visitas_resumen", { p_evento: ev.id })).then(v => vivo && setD(x => ({ ...x, visitas: v || false })));
    setD({ rrpp: null, visitas: null, ventas: null, web: undefined });
    Promise.all([
      sinErr(supabase.rpc("rrpp_resumen", { p_evento: ev.id })),
      sinErr(supabase.from("ticket_web_eventos").select("slug, estado").eq("evento_id", ev.id).maybeSingle()),
    ]).then(([rrpp, web]) => vivo && setD(x => ({ ...x, rrpp: Array.isArray(rrpp) ? rrpp : null, web: web || null })));
    visitas(); ventas();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") { visitas(); ventas(); } }, 30000);
    return () => { vivo = false; clearInterval(t); };
  }, [ev.id]);
  return d;
}

const vendidasRP = (r) => (Number(r.online) || 0) + (Number(r.efectivo_n) || 0);

/* ---------- Avisos ---------- */
export function AvisosEvento({ R, anterior, ev, sales, online, onIr, onIrTPV }) {
  const lista = [];
  const fin = terminado(ev);
  const sinZ = sales.filter(s => s.eventId === ev.id && !s.voided && !s.closureId).length;
  if (fin && sinZ > 0) lista.push({ c: "var(--red)", i: "alert", t: `Hay ${sinZ} ${sinZ === 1 ? "venta" : "ventas"} en el TPV sin cierre Z`, sub: "Haz el cierre Z de cada barra para cuadrar la caja.", b: "Ir al TPV", f: onIrTPV });
  if (R.G.pendiente > 0.005) lista.push({ c: "var(--amber)", i: "receipt", t: `Quedan ${money(R.G.pendiente)} de gastos por pagar`, sub: "Márcalos como pagados cuando los pagues.", b: "Ver gastos", f: () => onIr("gastos") });
  const pasados = Object.values(R.G.porCat || {}).filter(v => v.previsto > 0 && v.total > v.previsto + 0.005).length;
  if (pasados > 0) lista.push({ c: "var(--amber)", i: "scale", t: `${pasados} ${pasados === 1 ? "partida de gasto se pasa" : "partidas de gasto se pasan"} de lo previsto`, sub: "Revisa en qué se ha gastado más de la cuenta.", b: "Ver gastos", f: () => onIr("gastos") });
  const rr = online.rrpp || [];
  const solicitudes = rr.filter(r => r.estado === "solicitada").length;
  if (solicitudes > 0) lista.push({ c: "var(--accent)", i: "users", t: `${solicitudes} ${solicitudes === 1 ? "persona quiere" : "personas quieren"} ser RRPP`, sub: "Acepta o rechaza su solicitud.", b: "Ver RRPP", f: () => onIr("rrpp") });
  const sinLiquidar = rr.filter(r => Number(r.comision) > 0 && !r.liquidacion).length;
  if (fin && sinLiquidar > 0) lista.push({ c: "var(--amber)", i: "cash", t: `${sinLiquidar} ${sinLiquidar === 1 ? "RRPP pendiente" : "RRPP pendientes"} de liquidar`, sub: "Págales su comisión y apúntalo.", b: "Ver RRPP", f: () => onIr("rrpp") });
  const dias = diasHasta(ev);
  if (online.web !== undefined && !fin && dias != null && dias >= 0 && dias <= 21 && online.web?.estado !== "publicado")
    lista.push({ c: "var(--amber)", i: "globe", t: online.web ? "La venta online no está publicada" : "Este evento aún no tiene venta online", sub: dias === 0 ? "El evento es hoy." : `Faltan ${dias} ${dias === 1 ? "día" : "días"} para el evento.`, b: "Ir a Entradas", f: () => onIr("entradas") });
  const personas = Number(online.visitas?.personas) || 0;
  const vendidasOnline = online.ventas;   // si no se sabe, no se avisa
  if (!fin && personas >= 50 && R.ingresos === 0 && vendidasOnline === 0)
    lista.push({ c: "var(--amber)", i: "eye", t: `${personas} personas han visto la página y nadie ha comprado`, sub: "Revisa el precio, las fotos o el texto de la venta.", b: "Ir a Entradas", f: () => onIr("entradas") });
  const d = anterior ? pct(R.ingresos, anterior.ingresos) : null;
  if (d != null && d <= -20) lista.push({ c: "var(--amber)", i: "trend", t: `Llevas un ${Math.abs(d)} % menos de ingresos que en ${anterior.ev.name}`, sub: fin ? "Compáralo en «Todos los eventos»." : "Aún estás a tiempo: comparte el enlace de venta y mueve a tus RRPP." });

  if (lista.length === 0) return (
    <div style={{ ...C.panel, display: "flex", alignItems: "center", gap: 10, marginBottom: 14, padding: "12px 16px" }}>
      <Icon n="check" s={18} c="var(--green)" /><span style={{ fontWeight: 680 }}>Todo en orden</span><span style={{ color: "var(--muted)", fontSize: 13.5 }}>· no hay nada pendiente en este evento</span>
    </div>
  );
  return (
    <div style={{ ...C.panel, marginBottom: 14, padding: "12px 16px" }}>
      <div style={{ fontWeight: 740, display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}><Icon n="alert" s={17} c="var(--accent)" />Pendiente <span style={{ color: "var(--muted)", fontWeight: 640, fontSize: 13 }}>· {lista.length}</span></div>
      {lista.map((a, k) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: k ? "1px solid var(--line)" : "none", flexWrap: "wrap" }}>
          <span style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0, background: `color-mix(in srgb, ${a.c} 15%, transparent)` }}><Icon n={a.i} s={17} c={a.c} /></span>
          <div style={{ flex: "1 1 180px", minWidth: 0 }}>
            <div style={{ fontWeight: 680, fontSize: 14.5 }}>{a.t}</div>
            <div style={{ color: "var(--muted)", fontSize: 13 }}>{a.sub}</div>
          </div>
          {a.f && <button onClick={a.f} style={C.btnSm}>{a.b} <Icon n="right" s={14} c="currentColor" /></button>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Venta online en directo: visitas, ventas y el enlace para compartir ---------- */
export function VentaOnline({ online, flash }) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { if (!copiado) return; const t = setTimeout(() => setCopiado(false), 2000); return () => clearTimeout(t); }, [copiado]);
  const v = online.visitas;
  if (!online.web) return null;
  const ventas = online.ventas, publicada = online.web.estado === "publicado";
  const personas = Number(v?.personas) || 0, ult = Number(v?.ultimos15) || 0;
  const conv = personas > 0 && ventas > 0 ? Math.round(ventas / personas * 1000) / 10 : null;
  const url = `${window.location.origin}/e/${online.web.slug}`;
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setCopiado(true); flash?.("Enlace copiado"); } catch { window.prompt("Copia el enlace", url); } };
  const cifra = (x) => (x === null ? "…" : x === false ? "—" : Number(x).toLocaleString("es-ES", { useGrouping: "always" }));
  const Grande = ({ i, c, n, l }) => (
    <div style={{ minWidth: 0, background: "var(--surface2)", borderRadius: 14, padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, fontWeight: 640, color: "var(--muted)" }}><Icon n={i} s={17} c={c} />{l}</div>
      <div style={{ fontSize: 36, fontWeight: 740, letterSpacing: "-.02em", lineHeight: 1.15, marginTop: 2 }}>{n}</div>
    </div>);
  return (
    <div style={C.panel}>
      <div style={{ fontWeight: 740, marginBottom: 12 }}>Página de venta</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
        <Grande i="eye" c="var(--blue)" n={cifra(v && Number(v.total ?? v.personas) || (v ? 0 : v))} l="Visitas" />
        <Grande i="ticket" c="var(--green)" n={cifra(ventas)} l="Ventas" />
      </div>
      {v && <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 10, fontSize: 14, color: "var(--muted)" }}>
        <span>Hoy <b style={{ color: "var(--text)" }}>{Number(v.hoy) || 0}</b></span>
        <span>Últimos 15 min <b style={{ color: ult > 0 ? "var(--green)" : "var(--text)" }}>{ult}</b></span>
      </div>}
      {conv != null && <div style={{ marginTop: 6, fontSize: 13.5, color: "var(--muted)" }}>Por cada 100 personas que entran, vendes <b style={{ color: "var(--text)" }}>{String(conv).replace(".", ",")}</b> entradas.</div>}
      <button type="button" onClick={copiar} aria-label={`Copiar el enlace de venta ${url}`} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 52, marginTop: 12, padding: "6px 6px 6px 14px", borderRadius: 12, border: "1px solid var(--line)", background: "transparent", color: "var(--text)", font: "inherit", textAlign: "left", cursor: "pointer" }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 640, color: copiado ? "var(--green)" : "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{copiado ? "Enlace copiado" : url.replace(/^https?:\/\//, "")}</span>
        <span style={{ width: 40, height: 40, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0, background: copiado ? "color-mix(in srgb, var(--green) 18%, transparent)" : "var(--surface2)" }}><Icon n={copiado ? "check" : "copy"} s={19} c={copiado ? "var(--green)" : "var(--accent)"} w={2.2} /></span>
      </button>
      {!publicada && <div style={{ marginTop: 8, fontSize: 13.5, color: "var(--amber)", fontWeight: 640 }}>La página todavía no está publicada: nadie puede comprar con este enlace.</div>}
    </div>
  );
}

/* ---------- Ranking de RRPP ---------- */
export function RankingRRPP({ online, onIr }) {
  const rr = (online.rrpp || []).filter(r => r.estado !== "solicitada" && (vendidasRP(r) > 0 || r.en_evento));
  if (!online.rrpp || rr.length === 0) return null;
  const visitasRP = online.visitas?.por_rrpp || {};
  const orden = [...rr].sort((a, b) => vendidasRP(b) - vendidasRP(a) || String(a.nombre).localeCompare(String(b.nombre))).slice(0, 5);
  const max = Math.max(1, ...orden.map(vendidasRP));
  const medalla = ["var(--amber)", "var(--muted)", "var(--accent)"];
  return (
    <div style={C.panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div style={{ fontWeight: 740, display: "flex", alignItems: "center", gap: 8 }}><Icon n="award" s={17} c="var(--accent)" />Quién vende más</div>
        <button onClick={() => onIr("rrpp")} style={C.btnSm}>Ver RRPP <Icon n="right" s={14} c="currentColor" /></button>
      </div>
      {orden.map((r, i) => {
        const n = vendidasRP(r), vis = Number(visitasRP[String(r.codigo || "").toUpperCase()]) || 0;
        return (
          <div key={r.rrpp_id} style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
              <span style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: "grid", placeItems: "center", fontSize: 12.5, fontWeight: 740, background: i < 3 && n > 0 ? `color-mix(in srgb, ${medalla[i]} 22%, transparent)` : "var(--surface2)", color: i < 3 && n > 0 ? medalla[i] : "var(--muted)" }}>{i + 1}</span>
              <span style={{ flex: 1, minWidth: 0, fontWeight: 640, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nombre}</span>
              <b>{n} {n === 1 ? "entrada" : "entradas"}</b>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 5, paddingLeft: 34 }}>
              <div style={{ flex: 1, height: 6, borderRadius: 3, background: "var(--surface2)" }}><div style={{ width: `${n / max * 100}%`, height: "100%", borderRadius: 3, background: "var(--accent)" }} /></div>
              <span style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>{vis} {vis === 1 ? "visita" : "visitas"}{Number(r.comision) > 0 ? ` · ${money(r.comision)}` : ""}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
