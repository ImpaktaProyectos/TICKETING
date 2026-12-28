// ===================== FACTURACIÓN · TRIMESTRE =====================
// Cuánto llevamos facturado y gastado y qué saldría a pagar. SOLO facturas: los eventos se suman en Impuestos.
import React, { useMemo, useState } from "react";
import { C, Icon, Seg, Sheet, useIsMobile } from "../ui";
import { calcular, eur, fechaES, num, diasVencida } from "./calculo";
import { resumen, modelos, reserva } from "./impuestos";
import { revisar } from "./revision";
import { hoyISO, FilaFactura, CADA, proximaDe } from "./piezas";

export function SelectorPeriodo({ d, anio, tri, setAnio, setTri, conAnio, children }) {
  const act = +hoyISO().slice(0, 4), anios = [...new Set([act, anio, ...d.facturas.map(f => +String(f.fecha).slice(0, 4))])].filter(Boolean).sort((a, b) => b - a);
  return (
    <section style={{ ...C.panel, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <select value={anio} onChange={e => setAnio(+e.target.value)} aria-label="Año" style={{ ...C.miniSelect, fontSize: 16, minHeight: 44, padding: "9px 28px 9px 12px" }}>{anios.map(a => <option key={a} value={a}>{a}</option>)}</select>
      <div style={{ overflowX: "auto", maxWidth: "100%" }}><Seg size="sm" valor={tri} onChange={setTri} opciones={[1, 2, 3, 4].map(k => ({ k, t: `${k}T` })).concat(conAnio ? [{ k: 0, t: "Año" }] : [])} /></div>
      <div style={{ flex: 1 }} />{children}
    </section>);
}

export const plazoCorto = (p) => (p ? `hasta el ${new Date(p + "T12:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })}` : "");
export const fila = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 52, padding: "9px 4px", background: "transparent", border: "none", borderTop: "1px solid var(--line)", color: "var(--text)", textAlign: "left", font: "inherit" };

export default function Trimestre({ d, anio, tri, setAnio, setTri, onVer, onRecordar, onRecurrente, onImpuestos, onGestoria }) {
  const isMobile = useIsMobile(), hoy = hoyISO();
  const [lista, setLista] = useState(null);
  const R = useMemo(() => resumen(d.facturas, anio, tri), [d.facturas, anio, tri]);
  const ctx = { facturas: d.facturas, trimestres: d.trimestres, emisor: d.emisor, ajustes: d.ajustes, eventos: [], anio };
  const M = useMemo(() => (tri ? modelos({ ...ctx, tri }) : null), [d, anio, tri]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rev = useMemo(() => (tri ? revisar({ facturas: d.facturas, anio, tri }) : []), [d.facturas, anio, tri]);
  const corregir = rev.filter(x => x.nivel === "corregir").length;
  const s = (xs) => xs.reduce((t, f) => t + num(f.total), 0);
  const porCobrar = d.facturas.filter(f => f.tipo === "emitida" && f.estado === "emitida");
  const vencidas = porCobrar.filter(f => diasVencida(f, hoy) > 0).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  const borradores = d.facturas.filter(f => f.tipo === "emitida" && f.estado === "borrador");
  const enCurso = tri && anio === +hoy.slice(0, 4) && tri === Math.floor((+hoy.slice(5, 7) - 1) / 3) + 1;
  const bloque = (t, x, color) => (
    <button onClick={() => setLista({ t, xs: x.facturas })} style={{ ...C.card, textAlign: "left", color: "var(--text)", cursor: "pointer", font: "inherit" }}>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13, color: "var(--muted)", fontWeight: 640 }}>{t}<Icon n="right" s={16} /></span>
      <span style={{ display: "block", fontSize: isMobile ? 20 : 28, fontWeight: 740, letterSpacing: -.5, marginTop: 4, fontVariantNumeric: "tabular-nums", color }}>{eur(x.base)}</span>
      <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginTop: 3 }}>IVA {eur(x.iva)}</span>
      <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>{x.facturas.length} {x.facturas.length === 1 ? "factura" : "facturas"}</span>
    </button>);
  return (<>
    <SelectorPeriodo {...{ d, anio, tri, setAnio, setTri }} conAnio><button onClick={onGestoria} style={{ ...C.btnGhost, flex: isMobile ? "1 1 100%" : undefined }}><Icon n="download" s={17} />Preparar para la gestoría</button></SelectorPeriodo>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>{bloque("Ingresos sin IVA", R.ingresos)}{bloque("Gastos sin IVA", R.gastos)}</div>

    {tri ? (!d.hayImpuestos ? null : !M ? <section style={{ ...C.panel, color: "var(--muted)" }}>Todavía no hay reglas de impuestos para {anio}. Las sumas de arriba sí son correctas.</section> : (
      <section style={C.panel}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div><div style={{ fontWeight: 740, fontSize: 16 }}>Reserva para Hacienda</div><div style={{ fontSize: 12.5, color: "var(--muted)" }}>Estimación {enCurso ? "con lo registrado hasta hoy" : `del ${tri}T ${anio}`}</div></div>
          <b style={{ fontSize: isMobile ? 26 : 32, letterSpacing: -.6, fontVariantNumeric: "tabular-nums" }}>{eur(reserva(M))}</b>
        </div>
        <div style={{ marginTop: 10 }}>{M.map(m => (
          <button key={m.k} onClick={() => onImpuestos(m.k)} style={{ ...fila, cursor: "pointer" }}>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>{m.t}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Modelo {m.k} · {plazoCorto(m.plazo)}</span></span>
            <span style={{ textAlign: "right" }}><b style={{ fontVariantNumeric: "tabular-nums", color: m.compensar > 0 ? "var(--green)" : "var(--text)" }}>{eur(m.presentado ? m.presentado.importe : m.compensar > 0 && !m.pagar ? m.compensar : m.pagar)}</b><span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{m.presentado ? "presentado" : m.compensar > 0 && !m.pagar ? "a compensar" : "a pagar"}</span></span>
            <Icon n="right" s={16} c="var(--muted)" />
          </button>))}</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 10, lineHeight: 1.5 }}>Solo incluye facturas. Las ventas de los eventos sin factura no están sumadas aquí: se añaden en <button onClick={() => onImpuestos()} style={{ background: "none", border: "none", padding: 0, color: "var(--accent)", font: "inherit", fontWeight: 680, cursor: "pointer" }}>Impuestos</button>. Es una estimación: la cifra final la confirma tu gestoría.</div>
      </section>)) : (
      <section style={C.panel}><div style={{ fontWeight: 740, marginBottom: 6 }}>Los cuatro trimestres</div>
        {[1, 2, 3, 4].map(t => { const r = resumen(d.facturas, anio, t), m = d.hayImpuestos && modelos({ ...ctx, tri: t }); return (
          <button key={t} onClick={() => setTri(t)} style={{ ...fila, cursor: "pointer" }}><b style={{ width: 34 }}>{t}T</b><span style={{ flex: 1, minWidth: 0, fontSize: 13, color: "var(--muted)" }}>Ingresos {eur(r.ingresos.base)} · Gastos {eur(r.gastos.base)}</span>{m && <span style={{ textAlign: "right" }}><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(reserva(m))}</b><span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{m.every(x => x.presentado) ? "presentado" : "estimado"}</span></span>}<Icon n="right" s={16} c="var(--muted)" /></button>); })}
      </section>)}

    {tri > 0 && <button onClick={() => setLista({ t: "Revisión del trimestre", rev })} style={{ ...C.panel, display: "flex", alignItems: "center", gap: 12, color: "var(--text)", textAlign: "left", font: "inherit", cursor: "pointer", width: "100%" }}>
      <Icon n={corregir ? "alert" : "check"} s={20} c={corregir ? "var(--amber)" : "var(--green)"} />
      <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block" }}>{corregir ? `${corregir} ${corregir === 1 ? "cosa" : "cosas"} por completar` : "Facturas en orden"}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{corregir ? "Archivos, NIF, números o duplicados" : rev.length ? `${rev.length} ${rev.length === 1 ? "punto" : "puntos"} para comprobar` : "No falta nada para la gestoría"}</span></span><Icon n="right" s={16} c="var(--muted)" />
    </button>}

    {vencidas.length > 0 && <section style={{ ...C.panel, borderColor: "color-mix(in srgb, var(--red) 45%, var(--line))" }}>
      <div style={{ fontWeight: 740, marginBottom: 2, display: "flex", alignItems: "center", gap: 8 }}><Icon n="alert" s={18} c="var(--red)" />Vencidas sin cobrar <span style={{ color: "var(--muted)", fontWeight: 640 }}>· {vencidas.length} · {eur(s(vencidas))}</span></div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>Manda un recordatorio por correo o WhatsApp con un toque.</div>
      {vencidas.slice(0, 10).map(f => { const dv = diasVencida(f, hoy); return (
        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)" }}>
          <div style={{ flex: 1, minWidth: 0 }}><FilaFactura f={f} onClick={() => onVer(f)} extra={`hace ${dv} ${dv === 1 ? "día" : "días"}${f.recordada_en ? ` · avisado el ${fechaES(f.recordada_en.slice(0, 10))}` : ""}`} sinBorde /></div>
          <button onClick={() => onRecordar(f)} aria-label="Recordar el pago" style={{ ...C.btnSm, flexShrink: 0 }}><Icon n="mail" s={15} />{isMobile ? "" : "Recordar"}</button>
        </div>); })}
    </section>}
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gap: 14 }}>
      <section style={C.panel}><div style={{ fontWeight: 740, marginBottom: 8 }}>Pendiente de cobro <span style={{ color: "var(--muted)", fontWeight: 640 }}>· {eur(s(porCobrar))}</span></div>
        {porCobrar.length ? porCobrar.slice(0, 8).map(f => <FilaFactura key={f.id} f={f} onClick={() => onVer(f)} />) : <div style={C.empty}>Todo cobrado.</div>}</section>
      <section style={C.panel}><div style={{ fontWeight: 740, marginBottom: 8 }}>Borradores <span style={{ color: "var(--muted)", fontWeight: 640 }}>· {borradores.length}</span></div>
        {borradores.length ? borradores.slice(0, 8).map(f => <FilaFactura key={f.id} f={f} onClick={() => onVer(f)} />) : <div style={C.empty}>Sin borradores.</div>}</section>
    </div>
    {d.hayRecurrentes && <section style={C.panel}>
      <div style={{ fontWeight: 740, marginBottom: 2, display: "flex", alignItems: "center", gap: 8 }}><Icon n="refresh" s={17} />Facturas que se repiten <span style={{ color: "var(--muted)", fontWeight: 640 }}>· {d.recurrentes.filter(r => r.activa).length}</span></div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>Cuotas, alquileres, igualas… Cada periodo se prepara un borrador para que lo revises y lo emitas. Se crean desde una factura emitida con «Repetir».</div>
      {d.recurrentes.length ? d.recurrentes.map(r => { const t = calcular(r.lineas || [], r.irpf_pct); return (
        <button key={r.id} onClick={() => onRecurrente(r)} style={{ ...C.listBtn, padding: "11px 4px", opacity: r.activa ? 1 : .55 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 680, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nombre}</span>
            <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>{r.contacto?.nombre} · {CADA[r.cada_meses] || `cada ${r.cada_meses} meses`} · {r.activa ? `próxima ${fechaES(proximaDe(r))}` : "en pausa"}</span>
          </span>
          <b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(t.total)}</b>
        </button>); }) : <div style={C.empty}>Ninguna todavía.</div>}
    </section>}
    {lista && <Sheet title={lista.t} onClose={() => setLista(null)}>
      {lista.rev ? <ListaRevision items={lista.rev} onVer={(f) => { setLista(null); onVer(f); }} /> : lista.xs.length ? lista.xs.map(f => <FilaFactura key={f.id} f={f} onClick={() => { setLista(null); onVer(f); }} />) : <div style={C.empty}>No hay facturas en este periodo.</div>}
    </Sheet>}
  </>);
}

export function ListaRevision({ items, onVer, onEvento }) {
  if (!items.length) return <div style={C.empty}>Todo en orden.</div>;
  return ["corregir", "comprobar"].map(nv => { const xs = items.filter(x => x.nivel === nv); return xs.length ? <div key={nv} style={{ marginBottom: 14 }}>
    <div style={C.label}>{nv === "corregir" ? "Por completar" : "Para comprobar"} · {xs.length}</div>
    {xs.slice(0, 100).map((x, i) => { const abrir = x.f ? () => onVer?.(x.f) : x.evento && onEvento ? () => onEvento(x.evento) : null; return (
      <button key={i} disabled={!abrir} onClick={abrir || undefined} style={{ ...fila, cursor: abrir ? "pointer" : "default" }}><Icon n={nv === "corregir" ? "alert" : "eye"} s={17} c={nv === "corregir" ? "var(--amber)" : "var(--muted)"} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14 }}>{x.texto}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{x.que}</span></span>{abrir && <Icon n="right" s={16} c="var(--muted)" />}</button>); })}
    {xs.length > 100 && <div style={{ fontSize: 12.5, color: "var(--muted)", paddingTop: 8 }}>Y {xs.length - 100} más.</div>}
  </div> : null; });
}
