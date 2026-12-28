// ===================== FACTURACIÓN · PRESUPUESTOS =====================
// Numeración propia (P2027-0001), fuera de las facturas y de los impuestos. Al aceptarlo pasa a borrador de factura.
import React, { useState } from "react";
import { confirmar } from "../../confirmar";
import { C, Icon, Badge, Seg, Sheet } from "../ui";
import { eur, fechaES, num } from "./calculo";
import { hoyISO, descargarBlob, telWa } from "./piezas";

export const estadoPres = (p) => p.factura_id ? ["Facturado", "var(--green)"] : p.estado === "aceptado" ? ["Aceptado", "var(--green)"] : p.estado === "rechazado" ? ["Rechazado", "var(--red)"] : p.validez && p.validez < hoyISO() ? ["Caducado", "var(--amber)"] : p.estado === "enviado" ? ["Enviado", "var(--amber)"] : ["Borrador", "var(--muted)"];

export default function Presupuestos({ d, onNuevo, onAbrir }) {
  const [q, setQ] = useState(""), [filtro, setFiltro] = useState("todos");
  const k = q.trim().toLowerCase();
  const xs = d.presupuestos.filter(p => { const [t] = estadoPres(p); return (filtro === "todos" || (filtro === "abiertos" ? ["Borrador", "Enviado", "Caducado"] : ["Aceptado", "Facturado"]).includes(t)) && (!k || [p.codigo, p.contacto?.nombre, p.contacto?.nif, ...(p.lineas || []).map(l => l.concepto)].some(v => String(v || "").toLowerCase().includes(k))); });
  return <section style={C.panel}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 6 }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por cliente, número o concepto…" aria-label="Buscar" style={{ ...C.input, flex: "1 1 220px", width: "auto" }} />
      <Seg size="sm" valor={filtro} onChange={setFiltro} opciones={[{ k: "todos", t: "Todos" }, { k: "abiertos", t: "Abiertos" }, { k: "aceptados", t: "Aceptados" }]} />
      <button onClick={onNuevo} style={C.btnPrimary}><Icon n="plus" s={16} w={2.4} />Presupuesto</button>
    </div>
    {!d.presupuestos.length ? <div style={{ ...C.empty, marginTop: 10 }}><div style={{ fontWeight: 680, color: "var(--text)", marginBottom: 6 }}>Aún no hay presupuestos</div>Prepara uno, envíalo y, cuando lo acepten, conviértelo en factura con un toque.</div>
      : xs.length ? xs.map(p => { const [t, c] = estadoPres(p); return <button key={p.id} onClick={() => onAbrir(p)} style={{ ...C.listBtn, minHeight: 60 }}><span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 680, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.contacto?.nombre || "Sin cliente"}</span><span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>{p.codigo} · {fechaES(p.fecha)}</span></span><span style={{ textAlign: "right" }}><b style={{ display: "block", fontVariantNumeric: "tabular-nums" }}>{eur(p.total)}</b><Badge c={c}>{t}</Badge></span></button>; }) : <div style={{ ...C.empty, marginTop: 10 }}>Nada coincide con la búsqueda.</div>}
  </section>;
}

export function VerPresupuesto({ p, d, E, busy, flash, onCerrar, onEditar, onDuplicar, onEstado, onFacturar, onBorrar, onVerFactura }) {
  const [pdf, setPdf] = useState(false), [t, c] = estadoPres(p), fac = d.facturas.find(f => f.id === p.factura_id);
  const ct = d.contactos.find(x => x.id === p.contacto_id) || {}, email = p.contacto?.email || ct.email || "", tel = ct.telefono || "", quien = E?.nombre_comercial || E?.razon_social || "";
  const texto = `Hola:\n\nTe enviamos el presupuesto ${p.codigo} por ${eur(p.total)}${p.validez ? `, válido hasta el ${fechaES(p.validez)}` : ""}.\n\nSi te parece bien, responde a este mensaje y lo ponemos en marcha.\n\nUn saludo${quien ? `,\n${quien}` : "."}`;
  const enviado = () => { if (p.estado === "borrador") onEstado(p, "enviado"); };
  const sacar = async (modo) => {
    setPdf(true);
    try {
      const { pdfFactura } = await import("./pdfFactura"), blob = (await pdfFactura(p, E, { presupuesto: true })).output("blob"), nombre = `Presupuesto_${p.codigo}.pdf`;
      if (modo === "compartir") { const file = new File([blob], nombre, { type: "application/pdf" }); if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `Presupuesto ${p.codigo}`, text: texto }); enviado(); return; } }
      descargarBlob(blob, nombre);
      if (modo === "correo") { window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Presupuesto ${p.codigo}`)}&body=${encodeURIComponent(texto)}`; enviado(); }
      if (modo === "whatsapp") { window.open(`https://wa.me/${telWa(tel)}?text=${encodeURIComponent(texto)}`, "_blank"); enviado(); }
    } catch (e) { if (e?.name !== "AbortError") flash("No se ha podido preparar el PDF", "warn"); } finally { setPdf(false); }
  };
  return <Sheet title={`Presupuesto ${p.codigo}`} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8 }}>
    <button onClick={() => sacar("compartir")} disabled={pdf} style={{ ...C.btnGhost, flex: 1 }}><Icon n="share" s={17} />{pdf ? "Preparando…" : "Enviar PDF"}</button>
    {p.factura_id ? <button onClick={() => fac && onVerFactura(fac)} disabled={!fac} style={{ ...C.btnPrimary, flex: 1.3 }}>Ver factura</button> : <button onClick={() => onFacturar(p)} disabled={busy} style={{ ...C.btnPrimary, flex: 1.3 }}><Icon n="file" s={17} />Pasar a factura</button>}
  </div>}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}><div><b style={{ fontSize: 17 }}>{p.contacto?.nombre || "Sin cliente"}</b><div style={{ fontSize: 13, color: "var(--muted)" }}>{fechaES(p.fecha)}{p.validez ? ` · válido hasta el ${fechaES(p.validez)}` : ""}</div></div><Badge c={c}>{t}</Badge></div>
    <div style={{ fontSize: 32, fontWeight: 740, letterSpacing: -.6, margin: "12px 0 4px" }}>{eur(p.total)}</div>
    <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Base {eur(p.base)} · IVA {eur(p.cuota_iva)}{num(p.cuota_irpf) ? ` · IRPF −${eur(p.cuota_irpf)}` : ""}</div>
    {(p.lineas || []).map((l, i) => <div key={i} style={{ ...C.row, fontSize: 14 }}><span style={{ flex: 1, minWidth: 0 }}>{l.concepto || "—"}<span style={{ color: "var(--muted)" }}> · {String(l.cantidad).replace(".", ",")} × {eur(l.precio)}</span></span></div>)}
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
      <button onClick={() => sacar("correo")} disabled={pdf} style={C.btnSm}><Icon n="mail" s={15} />Correo</button>
      {tel && <button onClick={() => sacar("whatsapp")} disabled={pdf} style={C.btnSm}><Icon n="whatsapp" s={15} />WhatsApp</button>}
      <button onClick={() => sacar("descargar")} disabled={pdf} style={C.btnSm}><Icon n="download" s={15} />Descargar</button>
      {!p.factura_id && <button onClick={() => onEditar(p)} style={C.btnSm}><Icon n="edit" s={15} />Editar</button>}
      <button onClick={() => onDuplicar(p)} style={C.btnSm}><Icon n="copy" s={15} />Duplicar</button>
      {!p.factura_id && p.estado !== "aceptado" && <button onClick={() => onEstado(p, "aceptado")} disabled={busy} style={C.btnSm}><Icon n="check" s={15} />Aceptado</button>}
      {!p.factura_id && p.estado !== "rechazado" && <button onClick={() => onEstado(p, "rechazado")} disabled={busy} style={C.btnSm}><Icon n="x" s={15} />Rechazado</button>}
      {!p.factura_id && <button onClick={async () => { if (!await confirmar(`¿Borrar el presupuesto ${p.codigo}?`)) return; onBorrar(p); }} style={{ ...C.btnSm, color: "var(--red)" }}><Icon n="trash" s={15} />Borrar</button>}
    </div>
    <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12, lineHeight: 1.5 }}>Con correo o WhatsApp se descarga el PDF y se abre el mensaje ya escrito para adjuntarlo. Un presupuesto no cuenta en los impuestos hasta que se convierte en factura y se emite.</div>
  </Sheet>;
}
