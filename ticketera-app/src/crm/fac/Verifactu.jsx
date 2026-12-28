// ===================== FACTURACIÓN · VERI*FACTU =====================
// Envío de cada factura a la Agencia Tributaria al emitirla. El certificado se guarda cifrado en el servidor y nunca vuelve a la app.
import React, { useState } from "react";
import { confirmar } from "../../confirmar";
import { C, Icon, Field } from "../ui";
import { fechaES } from "./calculo";
import * as fdb from "./facdb";

const nota = { fontSize: 12.5, color: "var(--muted)", marginTop: 8, lineHeight: 1.5 };
const DIA = 864e5;
// Cómo está una factura en Hacienda, por su último registro
const TEXTOS = {
  pendiente: ["Pendiente de enviar a Hacienda", "var(--amber)"], aceptado: ["Registrada en Hacienda", "var(--green)"],
  con_errores: ["Registrada en Hacienda con avisos", "var(--amber)"], rechazado: ["Hacienda no la ha aceptado", "var(--red)"],
};
export const ultimosRegistros = (rs) => { const m = {}; rs.forEach(r => { if (!m[r.factura_id] || r.id > m[r.factura_id].id) m[r.factura_id] = r; }); return m; };
export const porCorregir = (rs) => Object.values(ultimosRegistros(rs)).filter(r => r.estado === "rechazado" || r.estado === "con_errores");

const leer = (file) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => mal(new Error("No se ha podido leer el archivo")); r.readAsDataURL(file); });

export default function Verifactu({ estado: V, poner, recargar, flash }) {
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState(null), [clave, setClave] = useState(""), [cambiar, setCambiar] = useState(false);
  if (!V?.disponible) return null;        // sin configurar en el servidor: no se enseña nada que no funcione
  const hacer = async (accion, ok, extra) => {
    setBusy(accion);
    try { poner(await fdb.verifactu(accion, extra)); if (ok) flash(ok); return true; } catch (e) { flash(e.message, "warn"); return false; } finally { setBusy(""); }
  };
  const subir = async () => {
    if (file.size > 60000) { flash("El archivo es demasiado grande para ser un certificado digital", "warn"); return; }
    let archivo; try { archivo = await leer(file); } catch (e) { flash(e.message, "warn"); return; }
    if (await hacer("certificado", "Certificado guardado", { archivo, clave })) { setFile(null); setClave(""); setCambiar(false); }
  };
  const dias = V.caduca_en ? Math.floor((new Date(V.caduca_en) - Date.now()) / DIA) : null;
  const formulario = <div style={{ marginTop: 14 }}>
    <Field l="Certificado digital (.p12 o .pfx)">
      <label style={{ ...C.btnGhost, width: "100%", minHeight: 48, borderStyle: "dashed", boxSizing: "border-box", whiteSpace: "normal" }}><Icon n="upload" s={17} />{file ? file.name : "Elegir archivo"}
        <input type="file" accept=".p12,.pfx,application/x-pkcs12" onChange={e => setFile(e.target.files?.[0] || null)} style={{ display: "none" }} /></label></Field>
    <Field l="Contraseña del certificado" mb={12}><input type="password" value={clave} autoComplete="off" onChange={e => setClave(e.target.value)} style={C.input} /></Field>
    <div style={{ display: "flex", gap: 8 }}>
      {cambiar && <button onClick={() => { setCambiar(false); setFile(null); setClave(""); }} style={{ ...C.btnGhost, flex: 1 }}>Cancelar</button>}
      <button onClick={subir} disabled={!file || !!busy} style={{ ...C.btnPrimary, flex: 1.5, opacity: file ? 1 : .45 }}>{busy === "certificado" ? "Comprobando…" : "Guardar certificado"}</button></div>
    <div style={nota}>El certificado se guarda cifrado y solo se usa para enviar tus facturas a Hacienda. La contraseña no se guarda.</div>
  </div>;
  return <section style={C.panel}>
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Icon n="shield" s={20} c={V.activo ? "var(--green)" : "var(--muted)"} /><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>VERI*FACTU</b>
      <div style={{ fontSize: 13, color: "var(--muted)" }}>{V.activo ? `Activo desde el ${fechaES(V.activado_en)}` : "Envía cada factura a Hacienda al emitirla"}</div></div></div>
    {!V.conectado && <div style={{ fontSize: 13.5, marginTop: 12, lineHeight: 1.55 }}>Será obligatorio antes del 6 de octubre de 2028. Se puede empezar antes: hace falta el certificado digital del titular de las facturas.</div>}
    {V.conectado && <div style={{ ...C.card, padding: 12, marginTop: 12, fontSize: 13.5, overflowWrap: "anywhere" }}><b>{V.titular || V.nif}</b><div style={{ color: dias < 30 ? "var(--amber)" : "var(--muted)", marginTop: 2 }}>{dias < 0 ? "El certificado ha caducado: sube el nuevo para seguir enviando" : `Certificado válido hasta el ${fechaES(V.caduca_en)}`}</div></div>}
    {V.error && <div role="alert" style={{ fontSize: 13.5, color: "var(--amber)", marginTop: 10, overflowWrap: "anywhere" }}>El último envío no se ha completado: {V.error.replace(/\.$/, "")}. Se volverá a intentar automáticamente.</div>}
    {V.activo && <div style={{ fontSize: 13.5, marginTop: 12 }}>{V.pendientes ? `${V.pendientes} ${V.pendientes === 1 ? "factura pendiente" : "facturas pendientes"} de enviar` : "Todas las facturas están enviadas"}</div>}
    {!V.conectado || cambiar ? formulario : <>
      {!V.activo && <>
        <button onClick={() => hacer("probar", "Prueba correcta")} disabled={!!busy} style={{ ...(V.probado ? C.btnGhost : C.btnPrimary), width: "100%", marginTop: 14 }}><Icon n={V.probado ? "check" : "refresh"} s={17} />{busy === "probar" ? "Probando…" : V.probado ? "Conexión comprobada" : "Probar conexión"}</button>
        {V.probado && <button disabled={!!busy} style={{ ...C.btnPrimary, width: "100%", marginTop: 8 }} onClick={async () => {
          if (!await confirmar("¿Activar VERI*FACTU? Desde ahora cada factura que emitas se enviará a Hacienda. Una vez enviada la primera, la ley obliga a seguir hasta el 31 de diciembre.")) return;
          if (await hacer("activar", "VERI*FACTU activado")) recargar(); }}>{busy === "activar" ? "Activando…" : "Activar VERI*FACTU"}</button>}
        <div style={nota}>La prueba envía una factura inventada al servicio de pruebas de Hacienda. Las facturas ya emitidas no se envían.</div></>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {V.activo && V.error && <button disabled={!!busy} onClick={async () => { await hacer("reintentar"); recargar(); }} style={C.btnSm}><Icon n="refresh" s={15} />Reintentar ahora</button>}
        <button disabled={!!busy} onClick={() => setCambiar(true)} style={C.btnSm}><Icon n="upload" s={15} />Cambiar certificado</button>
        {V.activo ? <button disabled={!!busy} style={C.btnSm} onClick={async () => { if (!await confirmar("¿Desactivar VERI*FACTU? Las próximas facturas no se enviarán a Hacienda.")) return; if (await hacer("desactivar", "VERI*FACTU desactivado")) recargar(); }}>Desactivar</button>
          : <button disabled={!!busy} style={C.btnSm} onClick={async () => { if (await confirmar("¿Quitar el certificado? Se borra del servidor.")) hacer("quitar", "Certificado quitado"); }}>Quitar certificado</button>}
      </div></>}
  </section>;
}

// Dentro de la factura: cómo está en Hacienda y, si no la ha aceptado, cómo corregirlo
export function EstadoHacienda({ f, r, busy, onCorregir }) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState(r.datos?.destinatario?.nombre || f.contacto?.nombre || ""), [nif, setNif] = useState(r.datos?.destinatario?.nif || f.contacto?.nif || "");
  const [t, color] = TEXTOS[r.estado], mal = r.estado === "rechazado" || r.estado === "con_errores";
  return <div style={{ ...C.card, marginTop: 12, padding: 12, ...(mal ? { borderColor: `color-mix(in srgb, ${color} 50%, var(--line))` } : null) }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}><Icon n={mal ? "alert" : r.estado === "aceptado" ? "check" : "clock"} s={17} c={color} /><b>{t}</b></div>
    {mal && <>
      {r.mensaje && <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6, overflowWrap: "anywhere" }}>{r.mensaje}{r.error ? ` (${r.error})` : ""}</div>}
      {!abierto ? <button onClick={() => setAbierto(true)} style={{ ...C.btnSm, marginTop: 10 }}><Icon n="edit" s={15} />Corregir y volver a enviar</button> : <div style={{ marginTop: 12 }}>
        <Field l="Nombre del cliente, como consta en Hacienda"><input value={nombre} maxLength={120} onChange={e => setNombre(e.target.value)} style={C.input} /></Field>
        <Field l="NIF del cliente" mb={10}><input value={nif} maxLength={20} onChange={e => setNif(e.target.value.toUpperCase())} style={C.input} /></Field>
        <button disabled={busy || !nombre.trim() || !nif.trim()} onClick={async () => { if (await onCorregir(f, nombre, nif)) setAbierto(false); }} style={{ ...C.btnPrimary, width: "100%" }}>Volver a enviar</button></div>}
      <div style={nota}>Esto solo cambia los datos enviados a Hacienda. Si la factura tiene mal el NIF, el importe, la fecha o los conceptos, usa «Rectificar».</div></>}
  </div>;
}
