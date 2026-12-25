// ===================== CRM · DASHBOARD (fase 4) =====================
// Cuánto ha dejado cada evento y la evolución por meses y años, con los datos de toda la cuenta.
import React, { useEffect, useMemo, useState } from "react";
import * as crm from "./crmdb";
import { money, r2, fechaCorta, useIsMobile, C, Icon, Tile } from "./ui";
import { GRUPOS_VISTA, resumenEvento } from "./modelo";
import { gcatInfo } from "./Gastos";
import { estadoFecha } from "../eventos";
import { ListaEventos } from "./Rapidos";
import { useFlyers, Flyer } from "../flyers";
import { useDatosOnline, AvisosEvento, VentaOnline, RankingRRPP } from "./PanelExtra";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const mesDe = (iso) => (iso && /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : null);
const mesTxt = (k) => `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`;
const compact = (v) => { const a = Math.abs(v); return (v < 0 ? "−" : "") + (a >= 1000 ? (Math.round(a / 100) / 10).toString().replace(".", ",") + "k" : Math.round(a).toString()); };
const pct = (a, b) => (b ? Math.round((a - b) / Math.abs(b) * 100) : null);

const K_COMP = "tixfast_comparar_";
export function Dashboard({ ev, events, sales, gastosCaja, ajustes, onSelectEvent, refreshKey, onIr = () => {}, onIrTPV = () => {}, flash }) {
  const isMobile = useIsMobile();
  const [modo, setModo] = useState("evento");       // evento | todos
  const [periodo, setPeriodo] = useState("anio");   // anio | pasado | 12m | todo
  const [cuenta, setCuenta] = useState(null);
  const [error, setError] = useState(false);
  const online = useDatosOnline(ev);
  const flyers = useFlyers();
  const [comparar, setCompararV] = useState(null);
  const [eligiendo, setEligiendo] = useState(false);
  useEffect(() => { try { setCompararV(localStorage.getItem(K_COMP + ev.id)); } catch { setCompararV(null); } setEligiendo(false); }, [ev.id]);
  const setComparar = (id) => { setCompararV(id); try { id ? localStorage.setItem(K_COMP + ev.id, id) : localStorage.removeItem(K_COMP + ev.id); } catch {} };
  useEffect(() => { let vivo = true; setError(false); crm.loadCuenta().then(d => vivo && setCuenta(d)).catch(() => vivo && setError(true)); return () => { vivo = false; }; }, [refreshKey]);

  const resumenes = useMemo(() => {
    if (!cuenta) return [];
    return events.map(e => resumenEvento(e, sales, gastosCaja, cuenta.ingresos.filter(i => i.eventoId === e.id), cuenta.gastos.filter(g => g.eventoId === e.id), cuenta.fuentes, ajustes, (cuenta.senales || {})[e.id] || 0))
      .sort((a, b) => String(b.ev.date || "").localeCompare(String(a.ev.date || "")));
  }, [cuenta, events, sales, gastosCaja, ajustes]);

  if (error) return <div style={{ ...C.panel, color: "var(--amber)", fontWeight: 640 }}><Icon n="alert" s={16} c="currentColor" style={{ verticalAlign: "-3px", marginRight: 6 }} />No se han podido cargar los datos del dashboard. Revisa la conexión.</div>;
  if (!cuenta) return <div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Calculando…</div>;

  const R = resumenes.find(r => r.ev.id === ev.id);
  const conDatos = resumenes.filter(r => r.ingresos > 0 || r.gastos > 0);
  // Solo se compara si se elige un evento (se recuerda en este equipo hasta que se quita)
  const anterior = R && comparar ? conDatos.find(r => r.ev.id === comparar && r.ev.id !== ev.id) || null : null;

  return (
    <div>
      {modo === "evento" && flyers[ev.id] && <FichaEvento ev={ev} url={flyers[ev.id]} isMobile={isMobile} />}
      <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
        <button onClick={() => setModo("evento")} style={{ ...C.seg, padding: "10px 16px", fontSize: 14, maxWidth: "100%", minWidth: 0, ...(modo === "evento" ? C.segOn : {}) }}><Icon n="calendar" s={16} c="currentColor" style={{ flexShrink: 0 }} /><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>Este evento</span></button>
        <button onClick={() => setModo("todos")} style={{ ...C.seg, padding: "10px 16px", fontSize: 14, ...(modo === "todos" ? C.segOn : {}) }}><Icon n="chart" s={16} c="currentColor" style={{ verticalAlign: "-3px", marginRight: 6 }} />Todos los eventos</button>
      </div>
      {modo === "evento" && R && <VistaEvento R={R} anterior={anterior} isMobile={isMobile} ev={ev} sales={sales} online={online} onIr={onIr} onIrTPV={onIrTPV} flash={flash} onComparar={() => setEligiendo(true)} onQuitarComp={() => setComparar(null)} />}
      {eligiendo && <ListaEventos titulo="¿Con qué evento comparas?" vacio="No hay otros eventos con ingresos o gastos para comparar." actual={comparar} events={conDatos.filter(r => r.ev.id !== ev.id).map(r => r.ev)} onCerrar={() => setEligiendo(false)} onElegir={(id) => { setComparar(id); setEligiendo(false); }} />}
      {modo === "todos" && <VistaTodos resumenes={resumenes} flyers={flyers} periodo={periodo} setPeriodo={setPeriodo} isMobile={isMobile} onAbrir={(id) => { onSelectEvent(id); setModo("evento"); }} />}
    </div>
  );
}

/* ---------- El evento con su flyer, arriba del todo (solo si lo tiene) ---------- */
function FichaEvento({ ev, url, isMobile }) {
  const x = estadoFecha(ev), d = ev.startsAt || ev.date ? new Date(ev.startsAt || ev.date + "T12:00:00") : null;
  const fecha = d && !isNaN(d) ? d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }) : "Sin fecha";
  return (
    <section aria-label="Evento" style={{ ...C.hero, padding: isMobile ? 12 : 16, marginBottom: 14, display: "flex", alignItems: "center", gap: isMobile ? 14 : 20 }}>
      <Flyer url={url} w={isMobile ? 92 : 120} radio={16} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "inline-block", fontSize: 12, fontWeight: 740, color: x.c, border: `1px solid ${x.c}`, borderRadius: 999, padding: "2px 9px" }}>{x.t}</span>
        <div style={{ fontSize: isMobile ? 21 : 27, fontWeight: 740, letterSpacing: "-.02em", lineHeight: 1.15, margin: "7px 0 5px", overflowWrap: "anywhere" }}>{ev.name}</div>
        <div style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.4 }}>{fecha[0].toUpperCase() + fecha.slice(1)}{ev.venue ? ` · ${ev.venue}` : ""}</div>
      </div>
    </section>
  );
}

/* ---------- Lo primero que se quiere saber: ¿se gana o se pierde? ---------- */
function ResumenGrande({ R, anterior, isMobile, onComparar, onQuitarComp }) {
  const b = R.beneficio, k = estadoFecha(R.ev).k, vacio = !R.ingresos && !R.gastos;
  const gana = b >= 0, max = Math.max(1, R.ingresos, R.gastos);
  const frase = vacio ? "Aún no hay nada apuntado" : k === "pasado" ? (gana ? "Has ganado" : "Has perdido") : k === "curso" || k === "hoy" ? (gana ? "Vas ganando" : "Vas perdiendo") : gana ? "Con lo apuntado, ganas" : "Con lo apuntado, faltan";
  const Linea = ({ t, v, c }) => (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 15, marginBottom: 5 }}><span style={{ color: "var(--muted)", fontWeight: 640 }}>{t}</span><b>{money(v)}</b></div>
      <div style={{ height: 14, borderRadius: 7, background: "var(--surface2)", overflow: "hidden" }}><div style={{ width: `${Math.max(0, v) / max * 100}%`, height: "100%", borderRadius: 7, background: c }} /></div>
    </div>);
  return (
    <section aria-label="Resultado del evento" style={{ ...C.hero, padding: isMobile ? 18 : 24, marginBottom: 14, display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gap: isMobile ? 18 : 32, alignItems: "center" }}>
      <div>
        <div style={{ fontSize: 16, fontWeight: 640, color: "var(--muted)" }}>{frase}</div>
        <div style={{ fontSize: isMobile ? 44 : 56, fontWeight: 740, letterSpacing: "-.03em", lineHeight: 1.1, marginTop: 2, color: vacio ? "var(--muted)" : gana ? "var(--green)" : "var(--red)", whiteSpace: "nowrap" }}>{money(Math.abs(b))}</div>
        {!vacio && <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6, lineHeight: 1.5 }}>
          {R.margen != null && gana && <>De cada 100 € que entran, te quedan <b style={{ color: "var(--text)" }}>{R.margen} €</b>. </>}Cuenta también lo pendiente de cobrar y de pagar.
        </div>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Linea t="Entra" v={R.ingresos} c="var(--green)" />
        <Linea t="Sale" v={R.gastos} c="var(--accent)" />
      </div>
      <div style={{ gridColumn: "1 / -1", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        {!anterior ? <button type="button" onClick={onComparar} style={C.btnSm}><Icon n="scale" s={16} />Comparar con otro evento</button> : <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: "var(--muted)", overflowWrap: "anywhere" }}>Comparado con <b style={{ color: "var(--text)" }}>{anterior.ev.name}</b></span>
            <button type="button" onClick={onComparar} style={C.btnSm}>Cambiar</button>
            <button type="button" onClick={onQuitarComp} aria-label="Quitar la comparación" style={{ ...C.btnSm, minWidth: 44, justifyContent: "center" }}><Icon n="x" s={16} /></button>
          </div>
          {[["Entra", R.ingresos, anterior.ingresos, true], ["Sale", R.gastos, anterior.gastos, false], ["Resultado", b, anterior.beneficio, true]].map(([t, v, o, masEsBueno]) => { const dif = r2(v - o), igual = Math.abs(dif) < 0.01; return (
            <div key={t} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "7px 0", fontSize: 14.5 }}>
              <span style={{ flex: 1, color: "var(--muted)" }}>{t} <span style={{ fontSize: 13 }}>(allí {money(o)})</span></span>
              <b style={{ whiteSpace: "nowrap", color: igual ? "var(--muted)" : (dif > 0) === masEsBueno ? "var(--green)" : "var(--red)" }}>{igual ? "Igual" : `${money(Math.abs(dif))} ${dif > 0 ? "más" : "menos"}`}</b>
            </div>); })}
        </>}
      </div>
    </section>
  );
}

/* ---------- Un evento ---------- */
function VistaEvento({ R, anterior, isMobile, ev, sales, online, onIr, onIrTPV, flash, onComparar, onQuitarComp }) {
  const grupos = GRUPOS_VISTA.map(g => ({ ...g, v: R.porGrupo[g.k] || 0 })).filter(g => g.v > 0);
  const cats = Object.entries(R.G.porCat).sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  const maxCat = Math.max(1, ...cats.map(([, v]) => Math.max(v.total, v.previsto)));
  // La noche va de la tarde a la madrugada: se ordena desde las 12:00 (23h antes que 0h)
  // Eje con las horas del evento (de inicio a fin), aunque haya pocas ventas: así una sola hora no pinta un bloque enorme
  const ord = (h) => (h + 12) % 24;          // posición en la noche (12:00 → 0)
  const conVentas = Array.from({ length: 24 }, (_, i) => (i + 12) % 24).filter(h => R.horas[h]);
  const hDe = (t) => { if (!t) return null; const d = new Date(t); return isNaN(d) ? null : d.getHours(); };   // hora local
  const lim = [hDe(R.ev?.startsAt), hDe(R.ev?.endsAt), ...conVentas].filter(h => h != null).map(ord);
  let desde = lim.length ? Math.min(...lim) : 0, hasta = lim.length ? Math.max(...lim) : -1;
  while (hasta >= 0 && hasta - desde < 5) { if (hasta < 23) hasta++; else desde--; }
  const horas = conVentas.length ? Array.from({ length: hasta - desde + 1 }, (_, i) => (desde + i + 12) % 24) : [];
  const maxH = Math.max(1, ...Object.values(R.horas));
  const pico = horas.reduce((a, h) => (R.horas[h] > (R.horas[a] || 0) ? h : a), horas[0]);
  return (
    <div>
      <ResumenGrande R={R} anterior={anterior} isMobile={isMobile} onComparar={onComparar} onQuitarComp={onQuitarComp} />
      <AvisosEvento R={R} anterior={anterior} ev={ev} sales={sales} online={online} onIr={onIr} onIrTPV={onIrTPV} />
      {(online.web || (online.rrpp || []).length > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gap: 12, marginBottom: 12 }}>
          <VentaOnline online={online} flash={flash} />
          <RankingRRPP online={online} onIr={onIr} />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gap: 12, marginBottom: 12 }}>
        <div style={C.panel}>
          <div style={{ fontWeight: 740, display: "flex", alignItems: "center", marginBottom: 10 }}><Icon n="wallet" s={17} c="var(--accent)" style={{ verticalAlign: "-3px", marginRight: 6 }} />De dónde viene el dinero</div>
          {grupos.length === 0 ? <div style={C.empty}>Sin ingresos todavía.</div> : (<>
            <div style={{ display: "flex", height: 18, borderRadius: 9, overflow: "hidden", marginBottom: 12, background: "var(--surface2)" }}>
              {grupos.map(g => <div key={g.k} title={`${g.t}: ${money(g.v)}`} style={{ width: `${g.v / R.ingresos * 100}%`, background: g.c }} />)}
            </div>
            {grupos.map(g => <div key={g.k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid var(--line)", fontSize: 14 }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Tile n={g.i} c={g.c} s={26} />{g.t}</span><span><b>{money(g.v)}</b> <span style={{ color: "var(--muted)", fontSize: 12 }}>{Math.round(g.v / R.ingresos * 100)} %</span></span></div>)}
          </>)}
        </div>
        <div style={C.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
            <div style={{ fontWeight: 740, display: "flex", alignItems: "center", gap: 8 }}><Icon n="receipt" s={17} c="var(--accent)" />En qué se va</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>▏ marca = previsto</div>
          </div>
          {cats.length === 0 ? <div style={C.empty}>Sin gastos todavía.</div> : cats.map(([k, v]) => (
            <div key={k} style={{ padding: "6px 0", borderTop: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13.5, marginBottom: 4 }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Tile n={gcatInfo(k).i} c={gcatInfo(k).c} s={24} />{k}</span><b>{money(v.total)}</b></div>
              <div style={{ position: "relative", height: 8, borderRadius: 4, background: "var(--surface2)" }}>
                <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(0, v.total) / maxCat * 100}%`, borderRadius: 4, background: v.previsto && v.total > v.previsto + 0.005 ? "var(--red)" : "var(--accent)" }} />
                {v.previsto > 0 && <div style={{ position: "absolute", top: -3, bottom: -3, width: 2, left: `calc(${v.previsto / maxCat * 100}% - 1px)`, background: "#fff", opacity: .85 }} />}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 2fr) minmax(0, 1fr)", gap: 12 }}>
        <div style={C.panel}>
          <div style={{ fontWeight: 740, marginBottom: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Icon n="clock" s={17} c="var(--accent)" />Ventas del TPV por hora {pico != null && <span style={{ color: "var(--muted)", fontWeight: 600, fontSize: 12.5 }}>· pico a las {String(pico).padStart(2, "0")}:00</span>}</div>
          {horas.length === 0 ? <div style={C.empty}>Sin ventas en el TPV.</div> : (
            <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
              {horas.map((h, i) => <div key={h} style={{ flex: 1, textAlign: "center", minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center" }} title={`${h}:00 · ${R.horas[h] || 0} tickets`}>
                <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 2, minHeight: 15, ...(horas.length > 10 && isMobile ? { fontSize: 11, letterSpacing: "-.04em" } : {}) }}>{R.horas[h] || ""}</div>
                <div style={{ width: "100%", maxWidth: 28, height: R.horas[h] ? Math.max(4, R.horas[h] / maxH * 86) : 2, background: !R.horas[h] ? "var(--line)" : h === pico ? "var(--accent)" : "rgba(255,90,60,.35)", borderRadius: 4 }} />
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3, whiteSpace: "nowrap", visibility: horas.length > 10 && isMobile && i % 3 ? "hidden" : "visible" }}>{h}h</div>
              </div>)}
            </div>
          )}
        </div>
        <div style={C.panel}>
          <div style={{ fontWeight: 740, display: "flex", alignItems: "center", marginBottom: 10 }}><Icon n="scale" s={17} c="var(--accent)" style={{ verticalAlign: "-3px", marginRight: 6 }} />Presupuesto</div>
          <Fila l="Previsto" v={money(R.G.previsto)} />
          <Fila l="Gastado real" v={money(R.G.real)} />
          <Fila l="Pendiente de pagar" v={money(R.G.pendiente)} c={R.G.pendiente ? "var(--amber)" : undefined} />
          <Fila l="Tickets del TPV" v={R.tickets} />
          {R.tickets > 0 && <Fila l="Ticket medio" v={money(R.ventasTpv / R.tickets)} />}
        </div>
      </div>
    </div>
  );
}

/* ---------- Todos los eventos ---------- */
function VistaTodos({ flyers, resumenes, periodo, setPeriodo, isMobile, onAbrir }) {
  const hoy = new Date(); const y = hoy.getFullYear();
  const desde12 = new Date(hoy.getFullYear(), hoy.getMonth() - 11, 1).toISOString().slice(0, 7);
  const dentro = (r) => {
    const m = mesDe(r.ev.date);
    if (periodo === "todo") return true;
    if (!m) return false;
    if (periodo === "anio") return m.startsWith(String(y));
    if (periodo === "pasado") return m.startsWith(String(y - 1));
    return m >= desde12;
  };
  const lista = resumenes.filter(dentro);
  const T = lista.reduce((t, r) => ({ ing: t.ing + r.ingresos, gas: t.gas + r.gastos, ben: t.ben + r.beneficio }), { ing: 0, gas: 0, ben: 0 });
  const conMov = lista.filter(r => r.ingresos > 0 || r.gastos > 0);
  const ranking = [...conMov].sort((a, b) => b.beneficio - a.beneficio);

  // Por mes
  const porMes = {};
  lista.forEach(r => { const m = mesDe(r.ev.date); if (!m) return; porMes[m] = porMes[m] || { ing: 0, gas: 0, ben: 0, n: 0 }; porMes[m].ing += r.ingresos; porMes[m].gas += r.gastos; porMes[m].ben += r.beneficio; porMes[m].n++; });
  let meses = Object.keys(porMes).sort();
  if (meses.length) { const all = []; let [yy, mm] = meses[0].split("-").map(Number); const fin = meses[meses.length - 1]; while (true) { const k = `${yy}-${String(mm).padStart(2, "0")}`; all.push(k); if (k >= fin || all.length > 60) break; mm++; if (mm > 12) { mm = 1; yy++; } } meses = all; }

  const csv = () => {
    const filas = [["Evento", "Fecha", "Ingresos", "Gastos", "Resultado previsto", "Margen %"], ...ranking.map(r => [r.ev.name, r.ev.date || "", r.ingresos.toFixed(2), r.gastos.toFixed(2), r.beneficio.toFixed(2), r.margen ?? ""])];
    const cell = (x) => { let v = String(x ?? "").replace(/[;\r\n]+/g, " "); if (/^[=+\-@\t]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v)) v = "'" + v; return v; };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + filas.map(f => f.map(cell).join(";")).join("\n")], { type: "text/csv;charset=utf-8;" })); a.download = `TIXFAST_resultados_${periodo}.csv`; a.click();
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        {[["anio", `Este año (${y})`], ["pasado", `${y - 1}`], ["12m", "Últimos 12 meses"], ["todo", "Todo"]].map(([k, l]) => <button key={k} onClick={() => setPeriodo(k)} style={{ ...C.seg, ...(periodo === k ? C.segOn : {}) }}>{l}</button>)}
        <span style={{ flex: 1 }} />
        {ranking.length > 0 && <button onClick={csv} style={C.small}>⬇ CSV</button>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: 10, marginBottom: 14 }}>
        <Big l="Ingresos" v={money(T.ing)} />
        <Big l="Gastos" v={money(T.gas)} />
        <Big l="Resultado previsto" v={money(T.ben)} c={T.ben >= 0 ? "var(--green)" : "var(--red)"} sub={T.ing ? `Margen ${Math.round(T.ben / T.ing * 100)} %` : null} />
        <Big l="Eventos" v={conMov.length} sub={conMov.length ? `${money(T.ben / conMov.length)} de media` : null} />
      </div>

      <div style={{ ...C.panel, marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
          <div style={{ fontWeight: 740, display: "flex", alignItems: "center" }}><Icon n="trend" s={17} c="var(--accent)" style={{ verticalAlign: "-3px", marginRight: 6 }} />Por mes</div>
          <div style={{ display: "flex", gap: 12, fontSize: 12, color: "var(--muted)" }}><Ley c="var(--accent)" t="Ingresos" /><Ley c="#5b6275" t="Gastos" /><Ley c="var(--green)" t="Resultado" linea /></div>
        </div>
        {meses.length === 0 ? <div style={C.empty}>No hay eventos con fecha en este periodo.</div> : <GraficoMeses meses={meses} porMes={porMes} isMobile={isMobile} />}
      </div>

      <div style={C.panel}>
        <div style={{ fontWeight: 740, marginBottom: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Icon n="award" s={17} c="var(--accent)" />Ranking de eventos <span style={{ color: "var(--muted)", fontWeight: 600, fontSize: 12.5 }}>· toca uno para verlo</span></div>
        {ranking.length === 0 && <div style={C.empty}>Aún no hay eventos con ingresos o gastos en este periodo.</div>}
        {ranking.map((r, i) => (
          <button key={r.ev.id} onClick={() => onAbrir(r.ev.id)} style={{ ...C.ingRow, flexWrap: isMobile ? "wrap" : "nowrap" }}>
            <span style={{ width: 28, fontWeight: 740, color: "var(--muted)", flexShrink: 0 }}>{i < 3 ? <span style={{ width: 24, height: 24, borderRadius: 8, display: "inline-grid", placeItems: "center", background: ["#ffb400", "#cbd5e1", "#d97706"][i], color: "#1a1206", fontSize: 13 }}>{i + 1}</span> : i + 1}</span>
            <Flyer url={flyers[r.ev.id]} w={44} />
            <span style={{ flex: 1, minWidth: 120, textAlign: "left" }}><b style={{ display: "block", overflowWrap: "anywhere" }}>{r.ev.name}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{r.ev.date ? fechaCorta(r.ev.date) + " " + r.ev.date.slice(0, 4) : "Sin fecha"}</span></span>
            <span style={{ display: "flex", gap: isMobile ? 10 : 18, fontSize: 13, textAlign: "right", flexShrink: 0 }}>
              <span><span style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>Ingresos</span>{money(r.ingresos)}</span>
              <span><span style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>Gastos</span>{money(r.gastos)}</span>
              <span style={{ minWidth: 96 }}><span style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>Resultado{r.margen != null ? ` · ${r.margen} %` : ""}</span><b style={{ color: r.beneficio >= 0 ? "var(--green)" : "var(--red)", fontSize: 15 }}>{money(r.beneficio)}</b></span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Barras de ingresos y gastos por mes, con el beneficio como línea
function GraficoMeses({ meses, porMes, isMobile }) {
  const W = isMobile ? 360 : 720, H = isMobile ? 220 : 250, L = isMobile ? 40 : 46, R = 10, T = 14, B = 30;
  const vals = meses.flatMap(m => { const v = porMes[m] || { ing: 0, gas: 0, ben: 0 }; return [v.ing, v.gas, v.ben]; });
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const y = (v) => T + (max - v) / (max - min) * (H - T - B);
  const step = (W - L - R) / meses.length, bw = Math.min(26, step * 0.32);
  const x = (i) => L + step * i + step / 2;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => min + (max - min) * f);
  const pts = meses.map((m, i) => `${x(i)},${y((porMes[m] || { ben: 0 }).ben)}`).join(" ");
  const cadaN = Math.max(1, Math.ceil(meses.length / (isMobile ? 6 : 12)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Ingresos, gastos y resultado por mes">
      {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill="var(--muted)">{compact(t)}</text></g>)}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--muted)" strokeWidth="1" />
      {meses.map((m, i) => { const v = porMes[m] || { ing: 0, gas: 0 }; return (
        <g key={m}>
          <rect x={x(i) - bw - 1} y={y(Math.max(0, v.ing))} width={bw} height={Math.max(0, y(0) - y(v.ing))} rx="3" fill="var(--accent)"><title>{`${mesTxt(m)} · ingresos ${money(v.ing)}`}</title></rect>
          <rect x={x(i) + 1} y={y(Math.max(0, v.gas))} width={bw} height={Math.max(0, y(0) - y(v.gas))} rx="3" fill="#5b6275"><title>{`${mesTxt(m)} · gastos ${money(v.gas)}`}</title></rect>
          {i % cadaN === 0 && <text x={x(i)} y={H - 12} textAnchor="middle" fontSize="10.5" fill="var(--muted)">{mesTxt(m)}</text>}
        </g>); })}
      {meses.length > 1 && <polyline points={pts} fill="none" stroke="var(--green)" strokeWidth="2.5" strokeLinejoin="round" />}
      {meses.map((m, i) => { const b = (porMes[m] || { ben: 0 }).ben; return <circle key={m} cx={x(i)} cy={y(b)} r="4" fill={b >= 0 ? "var(--green)" : "var(--red)"} stroke="var(--surface)" strokeWidth="1.5"><title>{`${mesTxt(m)} · beneficio ${money(b)}`}</title></circle>; })}
    </svg>
  );
}

const Big = ({ l, v, c, sub }) => <div style={C.card}><div style={C.label}>{l}</div><div style={{ fontSize: "clamp(17px, 5.4vw, 24px)", fontWeight: 740, color: c || "var(--text)", lineHeight: 1.1 }}>{v}</div>{sub && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{sub}</div>}</div>;
const Fila = ({ l, v, c }) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: "1px solid var(--line)", fontSize: 14 }}><span style={{ color: "var(--muted)" }}>{l}</span><b style={{ color: c || "var(--text)" }}>{v}</b></div>;
const Ley = ({ c, t, linea }) => <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: linea ? 14 : 10, height: linea ? 3 : 10, borderRadius: 2, background: c }} />{t}</span>;
