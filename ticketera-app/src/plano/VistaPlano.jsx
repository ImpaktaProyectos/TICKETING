// ===================== RESERVADOS · VISTA PLANO =====================
// El plano de la sala con cada mesa coloreada según su estado (libre, pagando online, reservado,
// ha llegado, no vino). Tocar una mesa abre su ficha. El administrador puede editar el plano.
import { Icono } from "../iconos";
import React, { useMemo, useState } from "react";
import { Visor } from "./Visor";
import { EditorPlano } from "./EditorPlano";
import { enlazar, COLOR_ESTADO, sinColocar } from "./modelo";

const LEYENDA = [["libre", "Libre"], ["pendiente", "Pagando online"], ["reservado", "Reservado"], ["llegado", "Ha llegado"], ["novino", "No vino"]];

export default function VistaPlano({ vista, cfg, res, role, isMobile, nombreEvento, onAbrir, onGuardarPlano, onCrearReservado, editarYa = false, onEditado }) {
  const [editar, setEditar] = useState(editarYa);
  const plano = useMemo(() => (cfg.plano ? enlazar(cfg.plano, res.reservados) : null), [cfg.plano, res.reservados]);
  const mesas = useMemo(() => Object.fromEntries(res.reservados.map(r => [r.id, { nombre: r.nombre, estado: r.estado, cliente: r.cliente, personas: r.personas }])), [res.reservados]);
  const cuenta = (e) => res.reservados.filter(r => r.estado === e).length;
  const admin = role === "admin";
  const faltan = plano ? sinColocar(plano, res.reservados).length : 0;
  const editarBtn = admin && <button type="button" onClick={() => setEditar(true)} style={{ minHeight: 48, padding: "0 14px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontWeight: 680, fontSize: 13.5, cursor: "pointer" }}><Icono n="lapiz" s={15} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />Editar plano</button>;

  return (<div>
    {plano ? <>
      <Visor plano={plano} mesas={mesas} modo="ver" vista={vista} altura={isMobile ? "clamp(300px, calc(100dvh - 430px), 520px)" : "clamp(380px, calc(100dvh - 400px), 760px)"} alTocar={(e) => e.reservadoId && onAbrir(e.reservadoId)} />
      <div style={{ display: "flex", alignItems: "center", gap: "6px 14px", flexWrap: "wrap", margin: "10px 2px 0", fontSize: 12.5, fontWeight: 640, color: "var(--muted)" }}>
        {LEYENDA.filter(([k]) => k !== "pendiente" && k !== "novino" || cuenta(k)).map(([k, t]) => <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          <span style={{ width: 11, height: 11, borderRadius: 4, background: COLOR_ESTADO[k] }} />{t} <b style={{ color: "var(--text)" }}>{cuenta(k)}</b></span>)}
        <span style={{ flex: 1 }} />{editarBtn}
      </div>
      {admin && faltan > 0 && <div style={{ fontSize: 13, color: "var(--amber)", marginTop: 8 }}>Hay {faltan} {faltan === 1 ? "reservado que no está" : "reservados que no están"} en el plano. Colócalos desde «Editar plano».</div>}
    </> : (
      <div style={{ background: "var(--surface)", border: "1px dashed var(--line)", borderRadius: 16, padding: "26px 18px", textAlign: "center" }}>
        <div style={{ width: 60, height: 60, borderRadius: 18, margin: "0 auto", display: "grid", placeItems: "center", background: "rgba(255,90,60,.12)", color: "var(--accent)" }}><Icono n="mapa" s={30} /></div>
        <div style={{ fontWeight: 740, fontSize: 18, marginTop: 4 }}>Aún no hay plano de la sala</div>
        <div style={{ color: "var(--muted)", fontSize: 14, marginTop: 4, maxWidth: 440, marginInline: "auto" }}>Dibuja la sala con sus medidas, la cabina, la pista, las barras y tus mesas VIP. Verás de un vistazo qué está reservado y qué está libre.</div>
        {admin ? <button type="button" onClick={() => setEditar(true)} style={{ marginTop: 14, minHeight: 48, padding: "0 20px", borderRadius: 14, border: "none", background: "var(--accent)", color: "#fff", fontWeight: 740, fontSize: 15.5, cursor: "pointer" }}>Diseñar el plano</button>
          : <div style={{ color: "var(--muted)", fontSize: 13, marginTop: 10 }}>Lo puede diseñar el administrador.</div>}
      </div>)}
    {editar && <EditorPlano plano={plano} reservados={res.reservados} isMobile={isMobile} nombreSugerido={nombreEvento} onCrearReservado={onCrearReservado} onGuardar={onGuardarPlano} onCerrar={() => { setEditar(false); onEditado?.(); }} />}
  </div>);
}
