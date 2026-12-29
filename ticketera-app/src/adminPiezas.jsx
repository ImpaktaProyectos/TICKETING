// ===================== PANEL TIXFAST: piezas y llamadas comunes a todos sus apartados =====================
import React, { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ESTADO_CUENTA } from "./cuenta";
import { Icono, enTexto } from "./iconos";

export const fecha = (iso, conHora) => iso ? new Date(iso).toLocaleString("es-ES", conHora ? { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" }) : "—";
export const hace = (iso) => { if (!iso) return "nunca"; const d = Math.floor((Date.now() - new Date(iso)) / 86400000); return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`; };
export const ESTADOS = { ...ESTADO_CUENTA, activa: { t: "Pagando", c: "var(--green)" }, prueba: { t: "En prueba", c: "var(--amber)" }, impagada: { t: "Pago fallido", c: "var(--red)" }, cortesia: { t: "Regalada", c: "#c084fc" }, fundador: { t: "Fundador", c: "var(--green)" } };
export const estadoDe = (c) => c.plan_id === "fundador" ? ESTADOS.fundador : ESTADOS[c.estado || "pendiente"] || ESTADOS.pendiente;

const base = { boxSizing: "border-box", font: "inherit", color: "var(--text)" };
export const K = {
  btn: { ...base, minHeight: 46, padding: "0 16px", borderRadius: 15, border: "1px solid var(--line)", background: "var(--surface2)", fontWeight: 640, fontSize: 15, cursor: "pointer" },
  prim: { ...base, minHeight: 50, padding: "0 20px", borderRadius: 17, border: "none", background: "var(--accent)", color: "#fff", fontWeight: 700, fontSize: 16, cursor: "pointer" },
  card: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, padding: 16, boxSizing: "border-box", boxShadow: "var(--sombra)", minWidth: 0 },
  input: { ...base, width: "100%", minHeight: 50, padding: "0 14px", borderRadius: 15, border: "1px solid var(--line)", background: "var(--surface2)", fontSize: 16 },
  lbl: { display: "block", fontSize: 13.5, fontWeight: 640, color: "var(--muted)", margin: "0 2px 6px" },
  h: { margin: 0, fontWeight: 700, fontSize: 17, letterSpacing: "-.01em" },
  sub: { fontSize: 13.5, color: "var(--muted)", margin: "3px 0 14px", lineHeight: 1.45 },
  chip: (on) => ({ ...base, minHeight: 44, padding: "0 16px", borderRadius: 22, border: `1px solid ${on ? "var(--accent)" : "var(--line)"}`, background: on ? "color-mix(in srgb, var(--accent) 14%, var(--surface2))" : "var(--surface2)", fontWeight: 640, fontSize: 14.5, cursor: "pointer", flexShrink: 0 }),
  badge: (c) => ({ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 680, color: c, background: `color-mix(in srgb, ${c} 14%, transparent)`, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap", flexShrink: 0 }),
  rejilla: (min) => ({ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`, gap: 12 }),
};
export const Badge = ({ e }) => <span style={K.badge(e.c)}>{e.t}</span>;
export const Campo = ({ l, pie, children, style }) => <label style={{ display: "block", minWidth: 0, ...style }}><span style={K.lbl}>{l}</span>{children}{pie && <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", margin: "5px 2px 0", lineHeight: 1.4 }}>{pie}</span>}</label>;
export const Chips = ({ label, items, valor, onElegir, corrido }) => <div role="group" aria-label={label} className={corrido ? "aj-chips" : undefined} style={corrido ? undefined : { display: "flex", flexWrap: "wrap", gap: 8 }}>{items.map(([k, t]) => <button key={k} type="button" aria-pressed={valor === k} onClick={() => onElegir(k)} style={K.chip(valor === k)}>{t}</button>)}</div>;
export const Nota = ({ children }) => <p style={{ color: "var(--amber)", fontSize: 13.5, fontWeight: 600, lineHeight: 1.45, margin: "10px 2px" }}><Icono n="aviso" s={14} style={enTexto} />{children}</p>;

// Mientras llega la información y cuando no llega
export const Cargando = ({ filas = 3 }) => <div role="status" aria-label="Cargando" style={{ display: "grid", gap: 12 }}>{Array.from({ length: filas }, (_, i) => <div key={i} style={{ ...K.card, height: 76, opacity: 1 - i * .25 }} />)}</div>;
export const NoCarga = ({ onReintentar, children }) => <div role="alert" style={{ ...K.card, textAlign: "center", padding: 28 }}><div style={{ fontWeight: 640 }}>No se ha podido cargar</div><p style={{ ...K.sub, marginBottom: 16 }}>{children || "Comprueba la conexión e inténtalo de nuevo."}</p>{onReintentar && <button onClick={onReintentar} style={K.btn}>Reintentar</button>}</div>;

/* ---------- Cambios sin guardar: barra siempre a la vista y aviso al salir ---------- */
let sucio = false;
export const haySinGuardar = () => sucio;
export function BarraGuardar({ visible, busy, onGuardar, onDescartar }) {
  useEffect(() => { sucio = visible; return () => { sucio = false; }; }, [visible]);
  if (!visible) return null;
  return (<div role="region" aria-label="Cambios sin guardar" className="ad-guardar">
    <span style={{ flex: 1, minWidth: 0, fontWeight: 640, fontSize: 14 }}>Cambios sin guardar</span>
    <button type="button" disabled={busy} onClick={onDescartar} style={{ ...K.btn, padding: "0 12px" }}>Descartar</button>
    <button type="button" disabled={busy} onClick={onGuardar} style={{ ...K.prim, minHeight: 46 }}>{busy ? "Guardando…" : "Guardar"}</button>
  </div>);
}
// Datos de un apartado: null = cargando, false = no ha llegado. Al volver a entrar se enseña lo último mientras se actualiza.
const memoria = new Map();
export const olvidar = () => memoria.clear();
export function useDatos(clave, pedir) {
  const [d, setD] = useState(memoria.get(clave) ?? null);
  const poner = (x) => { memoria.set(clave, x); setD(x); };
  const cargar = () => pedir().then(x => { poner(x); return x; }).catch(() => setD(a => a || false));
  useEffect(() => { cargar(); }, []);
  return [d, cargar, poner];
}

/* ---------- Servidor ---------- */
const MOTIVOS = {
  sin_suscripcion: "Esa cuenta no tiene suscripción en Stripe.", sin_pasarela: "Stripe no está conectado: falta su clave secreta en Supabase.", permiso: "No tienes permiso.", propia: "No puedes bloquear tu propia cuenta.",
  sesion: "La sesión ha caducado. Vuelve a entrar.", plan: "Ese plan no es válido.", valores: "Algún dato no es válido.", nif: "El NIF no es válido: solo letras y números.", serie: "La serie son de 1 a 4 letras.",
  sin_migracion: "Falta actualizar la base de datos.", codigo_existe: "Ya hay un código activo con ese nombre. Elige otro.", contenido: "Escribe un asunto y un texto.", sin_promo: "Esa cuenta no quiere recibir correos comerciales.", no_prueba: "Esa cuenta ya no está en prueba.",
};
const limpio = (m) => String(m || "").startsWith("TIXFAST: ") ? String(m).slice(9) : "No se ha podido completar";
export async function rpc(nombre, args) { const { data, error } = await supabase.rpc(nombre, args); if (error) throw new Error(limpio(error.message)); return data; }
export async function servidor(body) {
  const { data, error } = await supabase.functions.invoke("admin-plataforma", { body });
  let r = data;
  if (error && !r) { try { r = await error.context?.json?.(); } catch { /* sin detalle */ } }
  if (!r?.ok) throw new Error(MOTIVOS[r?.motivo] || "No se ha podido completar");
  return r;
}
