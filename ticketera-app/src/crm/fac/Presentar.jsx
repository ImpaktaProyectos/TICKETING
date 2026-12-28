// ===================== FACTURACIÓN · PRESENTAR: ficheros para Hacienda y resúmenes del año =====================
import React, { useMemo, useState } from "react";
import { C, Icon, Seg, Sheet, Field, Badge } from "../ui";
import { eur } from "./calculo";
import { fichero347, ficheroModelo, formas, impedimentos } from "./ficheros";
import { anuales } from "./anuales";
import { fila, plazoCorto } from "./Trimestre";
import { descargarBlob } from "./piezas";

const nota = { fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 };
const Aviso = ({ children, c = "var(--amber)" }) => <div role="alert" style={{ display: "flex", gap: 8, fontSize: 13.5, lineHeight: 1.5, marginTop: 10 }}><Icon n="alert" s={17} c={c} /><span>{children}</span></div>;
const partir = (s) => { const p = String(s || "").trim().split(/\s+/); return p.length < 2 ? { nombre: "", apellidos: p[0] || "" } : { nombre: p[0], apellidos: p.slice(1).join(" ") }; };
const bajar = (r) => descargarBlob(new Blob([r.bytes], { type: "application/octet-stream" }), r.nombre);
const Titular = ({ op, set }) => <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}><Field l="Nombre"><input value={op.nombre} onChange={e => set("nombre", e.target.value)} style={C.input} /></Field><Field l="Apellidos"><input value={op.apellidos} onChange={e => set("apellidos", e.target.value)} style={C.input} /></Field></div>;

// Fichero de un modelo trimestral
export function Fichero({ m, d, anio, tri, flash, onCerrar }) {
  const F = formas(m, tri), no = impedimentos(m, { emisor: d.emisor, anio }), aut = d.emisor?.tipo === "autonomo";
  const [op, setOp] = useState(() => ({ forma: F[0].k, iban: d.emisor?.iban || "", ...partir(d.emisor?.razon_social) })), [error, setError] = useState("");
  const set = (k, v) => { setOp(o => ({ ...o, [k]: v })); setError(""); };
  const hacer = () => { const r = ficheroModelo(m, { emisor: d.emisor, anio, tri, op }); if (r.error) return setError(r.error); bajar(r); flash("Fichero descargado"); onCerrar(); };
  return <Sheet title={`Fichero del modelo ${m.k}`} onClose={onCerrar} footer={<button disabled={no.length > 0} onClick={hacer} style={{ ...C.btnPrimary, width: "100%", opacity: no.length ? .45 : 1 }}><Icon n="download" s={17} />Descargar fichero</button>}>
    {no.length > 0 ? <><div style={{ fontWeight: 640 }}>Este trimestre hay que rellenarlo a mano en la web de Hacienda.</div>{no.map(x => <Aviso key={x}>{x}</Aviso>)}</> : <>
      <p style={{ ...nota, fontSize: 14, marginTop: 0 }}>El fichero lleva los datos y las casillas ya rellenas. En la web de Hacienda, abre el modelo {m.k}, importa el fichero y revisa los importes antes de firmar.</p>
      {m.avisos.map(a => <Aviso key={a}>{a}</Aviso>)}
      <div style={{ marginTop: 16 }}><Field l={F[0].k === "I" ? "Forma de pago" : "Resultado"}><Seg full size="sm" valor={op.forma} onChange={v => set("forma", v)} opciones={F} /></Field></div>
      {F.find(f => f.k === op.forma)?.iban && <Field l="IBAN"><input value={op.iban} onChange={e => set("iban", e.target.value)} placeholder="ES00 0000 0000 0000 0000 0000" autoComplete="off" style={C.input} /></Field>}
      {aut && <Titular op={op} set={set} />}
      {error && <Aviso c="var(--red)">{error}</Aviso>}
      <div style={{ ...nota, marginTop: 12 }}>Descargar el fichero no presenta el impuesto. Cuando esté presentado, márcalo aquí para que los siguientes trimestres salgan bien.</div>
    </>}
  </Sheet>;
}

export function ResumenesAnio({ d, anio, eventos, flash }) {
  const [abierto, setAbierto] = useState(null);
  const A = useMemo(() => anuales({ facturas: d.facturas, trimestres: d.trimestres, emisor: d.emisor, ajustes: d.ajustes, eventos: eventos || [], anio }), [d, eventos, anio]);
  if (!A) return null; const m = A.find(x => x.k === abierto);
  const dato = (x) => (x.k === "390" ? x.casillas.find(c => c.n === "108").v : x.casillas.find(c => c.total).v), que = (x) => (x.k === "390" ? "ventas del año" : x.k === "347" ? `${x.filas.length} ${x.filas.length === 1 ? "persona" : "personas"}` : "retenciones");
  return <section style={C.panel}>
    <div style={{ fontWeight: 740, fontSize: 16 }}>Resúmenes del año {anio}</div><div style={{ ...nota, marginBottom: 6 }}>Se presentan una vez, al terminar el año. Hasta entonces muestran lo registrado.</div>
    {A.map(x => <button key={x.k} onClick={() => setAbierto(x.k)} style={{ ...fila, cursor: "pointer", minHeight: 60 }}><b style={{ width: 42, fontSize: 17, fontVariantNumeric: "tabular-nums" }}>{x.k}</b><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>{x.t}</b><span style={nota}>{plazoCorto(x.plazo)} de {anio + 1}</span></span><span style={{ textAlign: "right" }}><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(dato(x))}</b><span style={{ ...nota, display: "block" }}>{que(x)}</span></span><Icon n="right" s={16} c="var(--muted)" /></button>)}
    {m && <Resumen m={m} d={d} anio={anio} flash={flash} onCerrar={() => setAbierto(null)} />}
  </section>;
}

function Resumen({ m, d, anio, flash, onCerrar }) {
  const [pide, setPide] = useState(false), [error, setError] = useState(""), aut = d.emisor?.tipo === "autonomo", p = partir(d.emisor?.razon_social);
  const [op, setOp] = useState({ ...p, telefono: d.emisor?.telefono || "", contacto: aut ? d.emisor?.razon_social || "" : "" }), set = (k, v) => { setOp(o => ({ ...o, [k]: v })); setError(""); };
  const hacer = () => { const r = fichero347(m.filas, { emisor: d.emisor, anio, telefono: op.telefono, contacto: op.contacto, op }); if (r.error) return setError(r.error); bajar(r); flash("Fichero descargado"); setPide(false); };
  const copiar = async (t, v) => { try { await navigator.clipboard.writeText(v); flash(`${t}: copiado`); } catch { flash("No se ha podido copiar", "warn"); } };
  const val = (c) => (c.unidades ? String(c.v) : eur(c.v));
  return <Sheet title={`Modelo ${m.k} · ${anio}`} libre onClose={onCerrar} footer={m.k === "347" && m.filas.length > 0 ? pide ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setPide(false)} style={{ ...C.btnGhost, flex: 1 }}>Volver</button><button onClick={hacer} style={{ ...C.btnPrimary, flex: 1.6 }}>Descargar</button></div> : <button onClick={() => setPide(true)} style={{ ...C.btnPrimary, width: "100%" }}><Icon n="download" s={17} />Fichero para Hacienda</button> : undefined}>
    {pide ? <>
      <p style={{ ...nota, fontSize: 14, marginTop: 0 }}>Hacienda pide una persona de contacto. Al subir el fichero, su web comprueba los datos antes de presentarlo.</p>
      {aut && <Titular op={op} set={set} />}
      <Field l="Persona de contacto"><input value={op.contacto} onChange={e => set("contacto", e.target.value)} style={C.input} /></Field>
      <Field l="Teléfono"><input type="tel" value={op.telefono} onChange={e => set("telefono", e.target.value)} style={C.input} /></Field>
      {error && <Aviso c="var(--red)">{error}</Aviso>}
    </> : <>
      <div style={{ fontWeight: 640 }}>{m.t}</div><div style={nota}>Plazo: {plazoCorto(m.plazo)} de {anio + 1}. Revisa las cifras con tu gestoría antes de presentarlo.</div>
      {m.avisos.map(a => <Aviso key={a} c="var(--muted)">{a}</Aviso>)}
      <div style={{ marginTop: 14 }}>{m.casillas.filter(c => c.v || c.total).map((c, i) => <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)", minHeight: 48 }}>
        {m.k === "390" && <span style={{ width: 34, fontSize: 12.5, fontWeight: 680, color: "var(--muted)" }}>{c.n}</span>}<span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: c.total ? 740 : 500 }}>{c.t}</span><b style={{ fontSize: 14.5, fontVariantNumeric: "tabular-nums" }}>{val(c)}</b>
        {m.k === "390" && <button onClick={() => copiar(c.t, Number(c.v).toFixed(2).replace(".", ","))} aria-label={`Copiar ${c.t}`} style={{ width: 44, height: 44, display: "grid", placeItems: "center", background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><Icon n="copy" s={16} /></button>}</div>)}</div>
      {m.filas?.length > 0 && <div style={{ marginTop: 16 }}>{m.filas.map((f, i) => <div key={i} style={{ ...C.card, padding: 12, marginBottom: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ minWidth: 0, overflowWrap: "anywhere" }}>{f.nombre}</b><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(m.k === "347" ? f.total : f.base)}</b></div>
        <div style={nota}>{f.nif || "Sin NIF"}{m.k === "347" ? ` · ${f.clave === "A" ? "Compras" : "Ventas"} con IVA` : ` · Retención ${eur(f.retencion)}`}</div>
        {m.k === "347" && <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "2px 14px", marginTop: 6, fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>{f.tris.map((v, j) => <span key={j} style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>{j + 1}T</span>{eur(v)}</span>)}</div>}
        {f.faltas?.map(x => <div key={x} style={{ marginTop: 6 }}><Badge c="var(--amber)">{x}</Badge></div>)}</div>)}</div>}
    </>}
  </Sheet>;
}
