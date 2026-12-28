// ===================== FACTURACIÓN · ENVIAR A LA GESTORÍA =====================
import React, { useState } from "react";
import { C, Icon, Sheet, Field } from "../ui";
import * as fdb from "./facdb";
import { eur, num } from "./calculo";
import { crearPaquete } from "./paquete";
import { modelos } from "./impuestos";
import { revisar } from "./revision";
import { descargarBlob } from "./piezas";

const n = (x, t) => `${x} ${t}${x === 1 ? "" : "s"}`;
// Todo el periodo en un archivo. Tras prepararlo se comparte (móvil) o se descarga y se abre el correo ya escrito.
export default function Gestoria({ d, anio, tri, eventos, errorEventos, flash, onCerrar, onAjustes }) {
  const [paso, setPaso] = useState(null), [listo, setListo] = useState(null), [email, setEmail] = useState(d.ajustes.gestoria_email || "");
  const per = tri ? `${tri}T ${anio}` : `Año ${anio}`, nombre = `Facturacion_${anio}${tri ? `_${tri}T` : ""}.zip`;
  const preparar = async () => {
    setPaso("Preparando…");
    try {
      const { pdfImpuestos } = await import("./pdfImpuestos"), { pdfFactura } = await import("./pdfFactura");
      const M = tri && d.hayImpuestos ? modelos({ facturas: d.facturas, trimestres: d.trimestres, emisor: d.emisor, ajustes: d.ajustes, eventos: eventos || [], anio, tri }) : null;
      const x = await crearPaquete({ facturas: d.facturas, eventos: eventos || [], anio, tri, revision: revisar({ facturas: d.facturas, eventos: eventos || [], anio, tri }), bajar: fdb.bajarArchivo,
        generar: async (f) => (await pdfFactura({ ...f, rectifica_codigo: d.facturas.find(z => z.id === f.rectifica_id)?.codigo }, d.emisor)).output("blob"),
        pdfResumen: async (r) => pdfImpuestos({ ...r, modelos: M || [], anio, tri, emisor: d.emisor }).output("blob"), progreso: (a, b) => setPaso(`Reuniendo archivos: ${a} de ${b}`) });
      setListo(x);
    } catch (e) { flash(e?.message || "No se ha podido preparar el archivo", "warn"); } finally { setPaso(null); }
  };
  const compartir = async () => {
    const file = new File([listo.zip], nombre, { type: "application/zip" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: `Facturación ${per}` }); return; } catch (e) { if (e?.name === "AbortError") return; } }
    descargarBlob(listo.zip, nombre);
  };
  const correo = () => {
    if (email.trim() !== (d.ajustes.gestoria_email || "") && d.hayImpuestos) onAjustes({ ...d.ajustes, gestoria_email: email.trim() });
    descargarBlob(listo.zip, nombre);
    const txt = `Hola:\n\nAdjunto los ingresos y gastos de ${per}${d.emisor ? ` de ${d.emisor.razon_social}` : ""}.\n\nIncluye ${listo.ingresos === 1 ? "1 factura emitida" : `${listo.ingresos} facturas emitidas`}, ${n(listo.gastos, "gasto")}${listo.eventos ? ` y ${n(listo.eventos, "evento")}` : ""}, con los libros y un resumen.\n\nUn saludo.`;
    window.location.href = `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(`Facturación ${per}${d.emisor ? ` · ${d.emisor.razon_social}` : ""}`)}&body=${encodeURIComponent(txt)}`;
  };
  const esperando = d.hayImpuestos && !eventos && !errorEventos;
  return <Sheet title={`Para la gestoría · ${per}`} libre onClose={() => { if (!paso) onCerrar(); }} footer={!listo ? <button onClick={preparar} disabled={!!paso || esperando || !!errorEventos} style={{ ...C.btnPrimary, width: "100%" }}>{paso || (esperando ? "Cargando eventos…" : "Preparar archivo")}</button>
    : <div style={{ display: "flex", gap: 8 }}><button onClick={compartir} style={{ ...C.btnGhost, flex: 1 }}><Icon n="share" s={17} />Compartir</button><button onClick={correo} style={{ ...C.btnPrimary, flex: 1.3 }}><Icon n="mail" s={17} />Enviar por correo</button></div>}>
    {!listo ? <>
      <p style={{ marginTop: 0, fontSize: 14.5, lineHeight: 1.55 }}>Se prepara un archivo ZIP con:</p>
      {["Todas las facturas emitidas en PDF", "Todos los gastos con su factura o ticket", "Las ventas y los gastos de los eventos", "Los libros de ingresos y gastos para Excel", "Un resumen con los importes y lo que falta"].map(t => <div key={t} style={{ display: "flex", gap: 10, padding: "8px 0", fontSize: 14.5 }}><Icon n="check" s={18} c="var(--green)" />{t}</div>)}
      {errorEventos && <div role="alert" style={{ color: "var(--amber)", fontSize: 13.5, marginTop: 8 }}>No se han podido cargar los eventos. Cierra esta ventana y vuelve a intentarlo para que el archivo salga completo.</div>}
    </> : <>
      <div style={{ fontWeight: 740, fontSize: 17 }}>Archivo preparado</div>
      <div style={{ color: "var(--muted)", fontSize: 13.5, margin: "2px 0 12px" }}>{listo.ingresos === 1 ? "1 factura emitida" : `${listo.ingresos} facturas emitidas`} · {n(listo.gastos, "gasto")}{listo.eventos ? ` · ${n(listo.eventos, "evento")}` : ""}</div>
      {listo.faltan.length > 0 && <div style={{ ...C.card, padding: 12, fontSize: 13.5, marginBottom: 12, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}><b>{listo.faltan.length === 1 ? "Falta 1 archivo" : `Faltan ${listo.faltan.length} archivos`}</b>{listo.faltan.slice(0, 6).map(x => <div key={x} style={{ marginTop: 5, color: "var(--muted)" }}>{x}</div>)}{listo.faltan.length > 6 && <div style={{ marginTop: 5, color: "var(--muted)" }}>Y {listo.faltan.length - 6} más, detallados en el resumen.</div>}</div>}
      {listo.resumen.filter(([, v]) => num(v)).map(([t, v]) => <div key={t} style={{ ...C.row, fontSize: 14 }}><span>{t}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(v)}</b></div>)}
      <div style={{ marginTop: 16 }}><Field l="Correo de la gestoría" mb={0}><input type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="gestoria@ejemplo.com" style={C.input} /></Field></div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8, lineHeight: 1.5 }}>«Enviar por correo» descarga el archivo y abre el correo ya escrito: solo queda adjuntarlo. «Compartir» lo adjunta directamente en los móviles compatibles.</div>
    </>}
  </Sheet>;
}
