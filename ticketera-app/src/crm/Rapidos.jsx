// ===================== CRM · ACCESOS RÁPIDOS =====================
//  · Elegir evento con tarjetas (cartel, fecha y si es hoy, próximo o pasado) para no apuntar cosas en la fiesta equivocada
//  · Botón «＋»: apuntar un gasto, un artista, personal o un ingreso, o marcar un pago, sin salir de la pantalla en la que estás
import React, { useEffect, useMemo, useState } from "react";
import * as crm from "./crmdb";
import { money, C, Icon, Tile, Sheet } from "./ui";
import { GastoForm } from "./Gastos";
import { gcatInfo } from "./categorias";
import { importe } from "./fiscal";
import { ConfirmarPago } from "../ConfirmarPago";
import { estadoFecha, ordenarEventos } from "../eventos";

const fechaLarga = (ev) => { try { const d = new Date(ev.startsAt || ev.date + "T12:00:00"); return isNaN(d) ? "Sin fecha" : d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); } catch { return "Sin fecha"; } };
const sinTildes = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const Estado = ({ ev }) => { const x = estadoFecha(ev); return <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 740, letterSpacing: .3, color: x.c, border: `1px solid ${x.c}`, borderRadius: 999, padding: "1px 8px", whiteSpace: "nowrap" }}>{x.t}</span>; };

/* ---------- Elegir evento ---------- */
export function SelectorEvento({ ev, events, onElegir, lateral }) {
  const [abierto, setAbierto] = useState(false);
  return (<>
    <button type="button" onClick={() => setAbierto(true)} aria-haspopup="dialog" aria-label={`Evento: ${ev.name}. Cambiar`} style={{ ...C.headSelect, display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", textAlign: "left", cursor: "pointer", fontFamily: "inherit", ...(lateral ? { width: "100%", minHeight: 52 } : {}) }}>
      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
        <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 680, fontSize: 15 }}>{ev.name}</span>
        {!lateral && <span style={{ display: "block", fontSize: 11.5, fontWeight: 680, color: estadoFecha(ev).c }}>{estadoFecha(ev).t}</span>}
      </span>
      <Icon n="chev" s={16} c="var(--muted)" w={2.2} />
    </button>
    {abierto && <ListaEventos actual={ev.id} events={events} onCerrar={() => setAbierto(false)} onElegir={(id) => { setAbierto(false); if (id !== ev.id) onElegir(id); }} />}
  </>);
}
// actual: el que sale marcado · también la usa el Panel para elegir con qué evento comparar
export function ListaEventos({ titulo = "¿En qué evento estás?", vacio = "Ningún evento con ese nombre.", actual, events, onElegir, onCerrar }) {
  const [q, setQ] = useState("");
  const [flyers, setFlyers] = useState({});
  useEffect(() => { let vivo = true; crm.flyersEventos().then(f => vivo && setFlyers(f)).catch(() => {}); return () => { vivo = false; }; }, []);   // sin internet: se ve el icono
  const grupos = useMemo(() => {
    const lista = ordenarEventos(events).filter(e => !q || sinTildes(`${e.name} ${e.venue || ""}`).includes(sinTildes(q)));
    const de = (e) => { const k = estadoFecha(e).k; return k === "curso" || k === "hoy" ? "Hoy" : k === "pasado" ? "Pasados" : k === "sin" ? "Sin fecha" : "Próximos"; };
    return ["Hoy", "Próximos", "Sin fecha", "Pasados"].map(t => [t, lista.filter(e => de(e) === t)]).filter(g => g[1].length);
  }, [events, q]);
  return (
    <Sheet title={titulo} onClose={onCerrar}>
      {events.length > 6 && <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar evento" aria-label="Buscar evento" style={{ ...C.input, marginBottom: 12 }} />}
      {!grupos.length && <div style={C.empty}>{q ? "Ningún evento con ese nombre." : vacio}</div>}
      {grupos.map(([t, l]) => (
        <div key={t} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 680, color: "var(--muted)", margin: "0 2px 8px" }}>{t}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {l.map(e => { const on = e.id === actual, url = flyers[e.id]; return (
              <button key={e.id} type="button" onClick={() => onElegir(e.id)} aria-current={on ? "true" : undefined} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 76, padding: 8, borderRadius: 14, border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, background: "var(--surface2)", color: "var(--text)", font: "inherit", textAlign: "left", cursor: "pointer" }}>
                <span style={{ width: 58, height: 58, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: "var(--surface)", display: "grid", placeItems: "center" }}>
                  {url ? <img src={url} alt="" loading="lazy" onError={() => setFlyers(f => ({ ...f, [e.id]: null }))} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon n="calendar" s={24} c="var(--muted)" />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: 15.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name}</b>
                  <span style={{ display: "block", fontSize: 13, color: "var(--muted)", margin: "2px 0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fechaLarga(e)}{e.venue ? ` · ${e.venue}` : ""}</span>
                  <Estado ev={e} />
                </span>
                {on && <Icon n="check" s={22} c="var(--accent)" w={2.6} />}
              </button>); })}
          </div>
        </div>))}
    </Sheet>
  );
}

/* ---------- Botón «＋» ---------- */
export function BotonApuntar({ onClick, lateral }) {
  return lateral
    ? <button type="button" onClick={onClick} style={{ ...C.btnPrimary, width: "100%", minHeight: 46 }}><Icon n="plus" s={18} c="currentColor" w={2.6} />Apuntar</button>
    : <button type="button" onClick={onClick} aria-label="Apuntar un gasto, un ingreso o un pago" style={{ position: "absolute", right: 14, bottom: "calc(84px + env(safe-area-inset-bottom))", zIndex: 17, width: 58, height: 58, borderRadius: 29, border: "none", background: "var(--accent)", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "inset 0 1px 0 rgba(255,255,255,.35), 0 14px 30px -8px rgba(255,90,60,.7)" }}><Icon n="plus" s={28} c="currentColor" w={2.6} /></button>;
}
// gastos: los del evento, con lo pagado desde la caja ya aplicado
export function Apuntar({ ev, gastos, socios, ivaOn, busy, onGasto, onIngreso, onPagado, onVerFoto, onCerrar }) {
  const [paso, setPaso] = useState("menu");   // menu · pagos · normal · artista · personal
  const [pagar, setPagar] = useState(null);
  const conHijos = new Set(gastos.filter(g => g.padreId).map(g => g.padreId));
  const pendientes = gastos.filter(g => g.estado !== "pagado" && !(conHijos.has(g.id) && !(importe(g) > 0)))   // la cabecera sin caché de un artista no se paga
    .sort((a, b) => String(a.fecha || "9999").localeCompare(String(b.fecha || "9999")) || importe(b) - importe(a));
  const nombre = (g) => { const p = g.padreId ? gastos.find(x => x.id === g.padreId) : null; return `${p ? (p.proveedor || p.concepto) + " · " : ""}${g.proveedor || g.concepto || g.categoria}`; };
  const total = pendientes.reduce((t, g) => t + importe(g), 0);
  if (["normal", "artista", "personal"].includes(paso)) return (
    <GastoForm tipo={paso} gasto={{}} hijos={[]} socios={socios} usadas={gastos.map(g => g.categoria)} ivaOn={ivaOn} busy={busy} onVerFoto={onVerFoto} onFoto={async () => {}}
      onClose={onCerrar} onDelete={() => {}} onSave={async (x) => { if (await onGasto(x)) onCerrar(); }} />);
  if (paso === "pagos") return (<>
    <Sheet title="Marcar un pago" onClose={onCerrar}>
      {!pendientes.length ? <div style={C.empty}>No queda nada por pagar en este evento.</div> : <>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 8 }}><span style={{ color: "var(--muted)", fontSize: 14 }}>{pendientes.length === 1 ? "Queda 1 pago" : `Quedan ${pendientes.length} pagos`}</span><b style={{ fontSize: 20 }}>{money(total)}</b></div>
        {pendientes.map(g => { const ci = gcatInfo(g.categoria); return (
          <button key={g.id} type="button" disabled={busy} onClick={() => setPagar(g)} style={{ ...C.listBtn, minHeight: 60 }}>
            <Tile n={ci.i} c={ci.c} s={36} />
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nombre(g)}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{g.fecha ? `Para el ${new Date(g.fecha + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })}` : g.categoria}</span></span>
            <b style={{ fontSize: 15.5 }}>{money(importe(g))}</b>
            <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 9, border: "2px solid var(--line)", flexShrink: 0 }} />
          </button>); })}
      </>}
    </Sheet>
    {pagar && <ConfirmarPago g={pagar} nombre={nombre(pagar)} onCerrar={() => setPagar(null)} onConfirmar={async (v) => { const ok = await onPagado(pagar, true, v); if (ok !== false) setPagar(null); }} />}
  </>);
  const ops = [
    ["normal", "receipt", "Gasto", "var(--accent)"], ["artista", "mic", "Artista", "#a855f7"],
    ["personal", "users", "Personal", "#3b82f6"], ["ingreso", "wallet", "Ingreso", "var(--green)"],
  ];
  return (
    <Sheet title="¿Qué quieres apuntar?" onClose={onCerrar}>
      <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 12 }}>Se guarda en <b style={{ color: "var(--text)" }}>{ev.name}</b></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
        {ops.map(([k, i, t, c]) => <button key={k} type="button" onClick={() => (k === "ingreso" ? onIngreso() : setPaso(k))} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12, minHeight: 104, padding: 14, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", font: "inherit", fontWeight: 680, fontSize: 16.5, cursor: "pointer" }}><Tile n={i} c={c} s={42} />{t}</button>)}
      </div>
      <button type="button" onClick={() => setPaso("pagos")} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 66, marginTop: 10, padding: 12, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", font: "inherit", textAlign: "left", cursor: "pointer" }}>
        <Tile n="check" c="var(--green)" s={42} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 16.5 }}>Marcar un pago</b><span style={{ fontSize: 13, color: "var(--muted)" }}>{pendientes.length ? `${pendientes.length === 1 ? "Queda 1" : `Quedan ${pendientes.length}`} por ${money(total)}` : "No queda nada por pagar"}</span></span><Icon n="right" s={18} c="var(--muted)" />
      </button>
    </Sheet>
  );
}
