// ===================== FACTURACIÓN · GOOGLE DRIVE =====================
// Cada factura con archivo se copia sola al Drive del organizador. La clave de Google solo vive en el servidor.
import React, { useState } from "react";
import { confirmar } from "../../confirmar";
import { C, Icon } from "../ui";
import * as fdb from "./facdb";

export default function Drive({ estado, recargar, flash }) {
  const [busy, setBusy] = useState(false);
  if (!estado?.disponible) return null;   // sin configurar en el servidor: no se enseña nada que no funcione
  const hacer = async (f) => { setBusy(true); try { await f(); } catch (e) { flash(e.message, "warn"); } finally { setBusy(false); } };
  const conectar = () => hacer(async () => { const { url } = await fdb.drive("conectar"); window.location.href = url; });
  const E = estado, conectado = E.conectado && !E.reconectar;
  return <section style={C.panel}>
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Icon n="upload" s={20} c={conectado ? "var(--green)" : "var(--muted)"} /><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>Google Drive</b><div style={{ fontSize: 13, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis" }}>{conectado ? `Conectado${E.email ? ` · ${E.email}` : ""}` : "Una copia de cada factura, ordenada por año y trimestre"}</div></div></div>
    {!conectado ? <>
      {E.reconectar && <div role="alert" style={{ fontSize: 13.5, color: "var(--amber)", marginTop: 10 }}>Google ha dejado de dar acceso. Vuelve a conectar para seguir copiando.</div>}
      <button onClick={conectar} disabled={busy} style={{ ...C.btnPrimary, width: "100%", marginTop: 14 }}>{busy ? "Abriendo Google…" : E.reconectar ? "Volver a conectar" : "Conecta con tu Google Drive"}</button>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8, lineHeight: 1.5 }}>TIXFAST solo puede ver y cambiar los archivos que crea; el resto de tu Drive no es accesible.</div>
    </> : <>
      <div style={{ fontSize: 13.5, marginTop: 12 }}>{E.pendientes ? `${E.pendientes} ${E.pendientes === 1 ? "archivo pendiente" : "archivos pendientes"} de copiar` : `${E.copiados} ${E.copiados === 1 ? "archivo copiado" : "archivos copiados"}`}{E.fallidos > 0 && <span style={{ color: "var(--amber)" }}> · {E.fallidos} sin copiar</span>}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {E.enlace && <a href={E.enlace} target="_blank" rel="noopener noreferrer" style={{ ...C.btnSm, textDecoration: "none" }}><Icon n="link" s={15} />Abrir carpeta</a>}
        <button disabled={busy} onClick={() => hacer(async () => { await fdb.drive("copiar_todo"); await fdb.drive("sincronizar").catch(() => {}); await recargar(); flash("Copiando a Google Drive"); })} style={C.btnSm}><Icon n="refresh" s={15} />{E.fallidos ? "Reintentar" : "Copiar lo que ya tengo"}</button>
        <button disabled={busy} onClick={async () => { if (!await confirmar("¿Desconectar Google Drive? Los archivos ya copiados se quedan en tu Drive.")) return; hacer(async () => { await fdb.drive("desconectar"); await recargar(); flash("Google Drive desconectado"); }); }} style={C.btnSm}>Desconectar</button>
      </div>
    </>}
  </section>;
}
