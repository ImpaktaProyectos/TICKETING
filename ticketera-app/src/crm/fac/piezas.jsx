// ===================== FACTURACIÓN · piezas compartidas por sus pantallas =====================
import React, { useEffect, useState } from "react";
import { C, Icon, Tile, Badge } from "../ui";
import { eur, fechaES, CATEGORIAS_GASTO } from "./calculo";

export const hoyISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export const masDias = (iso, n) => { const d = new Date(iso + "T12:00"); d.setDate(d.getDate() + (Number(n) || 0)); return d.toISOString().slice(0, 10); };
export const nuevoId = () => Math.random().toString(36).slice(2, 10);
export const lineaVacia = (iva = 21) => ({ id: nuevoId(), concepto: "", cantidad: 1, precio: "", descuento: "", iva });
export const gastoVacio = () => ({ tipo: "recibida", estado: "pendiente", fecha: hoyISO(), categoria: CATEGORIAS_GASTO[0], lineas: [{ id: nuevoId(), concepto: "", cantidad: 1, precio: "", iva: 21 }], irpf_pct: 0, contacto: {}, documento: "factura", regimen: "nacional", iva_deducible: 100, irpf_deducible: 100 });
export const PAGOS = ["Transferencia", "Bizum", "Tarjeta", "Efectivo", "Domiciliación"];
export const PLANTILLAS = [{ k: "clasica", t: "Clásica", sub: "Logo, línea de color y tabla limpia" }, { k: "moderna", t: "Moderna", sub: "Cabecera a color, muy de marca" }, { k: "minimal", t: "Minimal", sub: "Blanco y negro, sobria" }];
export const COLORES = ["#ff5a3c", "#15171c", "#2563eb", "#7c3aed", "#0e9f75", "#db2777", "#d97706"];
export const estadoDe = (f) => {
  if (f.tipo === "recibida") return f.estado === "pagada" ? ["Pagada", "var(--green)"] : ["Por pagar", "var(--amber)"];
  if (f.estado === "borrador") return ["Borrador", "var(--muted)"];
  if (f.estado === "pagada") return ["Cobrada", "var(--green)"];
  if (f.vencimiento && f.vencimiento < hoyISO()) return ["Vencida", "var(--red)"];
  return ["Pendiente", "var(--amber)"];
};
export async function cargarPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const w = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  return pdfjs;
}
export const descargarBlob = (blob, nombre) => { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); };


export const CADA = { 1: "cada mes", 2: "cada 2 meses", 3: "cada trimestre", 6: "cada semestre", 12: "cada año" };
// Misma regla que fac_generar_recurrentes: inicio + n × meses (si el día no existe, el último del mes)
export const proximaDe = (r) => { const [a, m, dd] = r.inicio.split("-").map(Number); const k = m - 1 + (r.generadas || 0) * (r.cada_meses || 1); const y = a + Math.floor(k / 12), mm = k % 12; const dim = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate(); return `${y}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(dd, dim)).padStart(2, "0")}`; };

export function FilaFactura({ f, onClick, extra, sinBorde }) {
  const [t, c] = estadoDe(f);
  return (
    <button onClick={onClick} style={{ ...C.listBtn, padding: "11px 4px", ...(sinBorde ? { borderTop: "none" } : null) }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 680, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.contacto?.nombre || <span style={{ color: "var(--muted)" }}>Sin {f.tipo === "recibida" ? "proveedor" : "cliente"}</span>}</span>
        <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>{f.tipo === "recibida" ? `${f.num_proveedor || "Sin nº"} · ${f.categoria || ""}` : f.codigo || "Borrador"}{f.rectificativa ? " · rectificativa" : ""} · {fechaES(f.fecha)}{extra ? ` · ${extra}` : ""}</span>
      </span>
      <span style={{ textAlign: "right", flexShrink: 0 }}>
        <b style={{ display: "block", fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{eur(f.total)}</b>
        <Badge c={c}>{t}</Badge>
      </span>
    </button>
  );
}


/* ---------------- Selector de contacto ---------------- */
export function ElegirContacto({ d, tipo, valor, onElegir, onNuevo }) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(!valor?.nombre);
  useEffect(() => { if (valor?.nombre) setAbierto(false); }, [valor?.nombre]);   // p. ej. al rellenarlo leyendo un PDF
  const lista = d.contactos.filter(c => (tipo === "cliente" ? c.tipo !== "proveedor" : c.tipo !== "cliente")).filter(c => !q.trim() || [c.nombre, c.nif, c.email].some(v => String(v || "").toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 8);
  if (valor?.nombre && !abierto) return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 12, padding: 12 }}>
      <Tile n={tipo === "cliente" ? "user" : "store"} s={36} />
      <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.45 }}>
        <div style={{ fontWeight: 740, fontSize: 15 }}>{valor.nombre}</div>
        <div style={{ color: valor.nif ? "var(--muted)" : "var(--red)", fontWeight: valor.nif ? 400 : 640 }}>{valor.nif ? `NIF ${valor.nif}` : "Falta el NIF"}</div>
        {(valor.direccion || valor.ciudad) && <div style={{ color: "var(--muted)" }}>{[valor.direccion, [valor.cp, valor.ciudad].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</div>}
      </div>
      <button onClick={() => setAbierto(true)} style={C.btnSm}>Cambiar</button>
    </div>);
  return (
    <div>
      <div style={{ position: "relative" }}>
        <span style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)" }}><Icon n="search" s={17} /></span>
        <input autoFocus={!valor?.nombre} value={q} onChange={e => setQ(e.target.value)} placeholder={tipo === "cliente" ? "Busca o escribe el cliente…" : "Busca o escribe el proveedor…"} aria-label={tipo === "cliente" ? "Cliente" : "Proveedor"} style={{ ...C.input, paddingLeft: 38 }} />
      </div>
      <div style={{ marginTop: 6, border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
        {lista.map(c => <button key={c.id} onClick={() => { onElegir(c); setAbierto(false); setQ(""); }} style={{ ...C.listBtn, borderTop: "none", borderBottom: "1px solid var(--line)", padding: "10px 12px" }}>
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block" }}>{c.nombre}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{c.nif || "Sin NIF"}{c.ciudad ? ` · ${c.ciudad}` : ""}</span></span><Icon n="right" s={16} c="var(--muted)" /></button>)}
        <button onClick={() => onNuevo(q.trim(), (c) => { onElegir(c); setAbierto(false); setQ(""); })} style={{ ...C.listBtn, borderTop: "none", padding: "11px 12px", color: "var(--accent)", fontWeight: 680 }}><Icon n="plus" s={16} w={2.4} />{q.trim() ? `Crear «${q.trim()}»` : `Nuevo ${tipo === "cliente" ? "cliente" : "proveedor"}`}</button>
      </div>
      {valor?.nombre && <button onClick={() => setAbierto(false)} style={{ ...C.btnSm, marginTop: 8 }}>Dejar {valor.nombre}</button>}
    </div>);
}


// Miniatura de cada plantilla (para elegir de un vistazo)
export function MiniPlantilla({ k, color = "#ff5a3c" }) {
  const g = "var(--line)";
  return (
    <div aria-hidden="true" style={{ height: 70, borderRadius: 8, background: "#fff", border: "1px solid #e6e8ec", overflow: "hidden", position: "relative" }}>
      {k === "moderna" ? <div style={{ height: 18, background: color }} /> : <div style={{ height: 4, margin: "14px 8px 0", background: k === "minimal" ? "#15171c" : color, borderRadius: 2 }} />}
      <div style={{ display: "flex", gap: 6, padding: "8px 8px 0" }}><div style={{ flex: 1, height: 5, background: "#e6e8ec", borderRadius: 2 }} /><div style={{ flex: 1, height: 5, background: "#e6e8ec", borderRadius: 2 }} /></div>
      <div style={{ height: 6, margin: "8px 8px 0", background: k === "clasica" ? `${color}33` : k === "moderna" ? color : "#15171c", borderRadius: 2, opacity: k === "minimal" ? .2 : 1 }} />
      <div style={{ position: "absolute", right: 8, bottom: 8, width: 30, height: 8, borderRadius: 2, background: k === "minimal" ? "#15171c" : color }} />
    </div>);
}


export const telWa = (t) => { let x = String(t || "").replace(/[^\d+]/g, ""); if (x.startsWith("+")) return x.slice(1); if (x.startsWith("00")) return x.slice(2); return x.length === 9 ? `34${x}` : x; };
