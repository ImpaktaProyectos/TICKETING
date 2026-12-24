// ===================== AVISOS EN EL MÓVIL =====================
// Activar los avisos en este móvil, elegir cuáles, cambiar sus mensajes, probarlos y crear avisos a medida.
// Se abre desde el menú del TPV y desde Ajustes del CRM.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { confirmar } from "../confirmar";
import { C, Icon, Tile, Sheet, Field, Seg, parseImporte } from "../crm/ui";
import { TIPOS, METRICAS, metricaDe, ajusteDe, ejemplo, mensaje, euros, miles } from "./tipos";
import { estadoMovil, activar, desactivar, probar, esteMovil, lanza, esIOS, esMovil, instalada } from "./movil";

const cuando = (iso) => new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const VAR_TXT = { reservado: "reservado", cliente: "cliente", personas: "personas", senal: "señal", evento: "evento", importe: "importe", total: "total", anterior: "evento anterior", record: "récord", entradas: "entradas", tramo: "tipo de entrada", porcentaje: "porcentaje", dentro: "dentro", barra: "barra", facturacion: "facturación", tickets: "tickets", descuadre: "falta o sobra", nuevos: "anulados", aviso: "nombre del aviso", nivel: "cantidad", valor: "total ahora", producto: "producto" };

function Interruptor({ on, onClick, disabled, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick} style={{ width: 60, height: 48, border: "none", background: "transparent", padding: 0, display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}>
    <span style={{ ...C.switch, width: 48, height: 28, display: "block", background: on ? "var(--green)" : "var(--line)" }}><span style={{ ...C.knob, width: 24, height: 24, transform: on ? "translateX(22px)" : "translateX(2px)" }} /></span>
  </button>;
}
// Así se verá el aviso en la pantalla del móvil
function Vista({ m }) {
  return (
    <div style={{ display: "flex", gap: 11, alignItems: "center", padding: 12, borderRadius: 18, background: "var(--surface2)", border: "1px solid var(--line)" }}>
      <img src="/icon-192.png" alt="" width="38" height="38" style={{ borderRadius: 9, flexShrink: 0 }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <b style={{ display: "block", fontSize: 15, lineHeight: 1.3, overflowWrap: "anywhere" }}>{m.titulo}</b>
        {m.texto && <span style={{ display: "block", fontSize: 14, lineHeight: 1.35, overflowWrap: "anywhere" }}>{m.texto}</span>}
      </div>
    </div>);
}
const Paso = ({ n, children }) => <li style={{ display: "flex", gap: 11, alignItems: "flex-start", fontSize: 15, lineHeight: 1.45 }}><span style={{ width: 26, height: 26, borderRadius: 13, background: "var(--accent)", color: "#fff", fontWeight: 740, fontSize: 14, display: "grid", placeItems: "center", flexShrink: 0 }}>{n}</span><span style={{ paddingTop: 2 }}>{children}</span></li>;
const Pasos = ({ children }) => <ol style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 11 }}>{children}</ol>;

/* ---------- Este móvil: activar, probar, quitar ---------- */
export function EsteMovil({ estado, onCambio, flash }) {
  const [busy, setBusy] = useState(false), [fallo, setFallo] = useState(null);
  const hacer = async (f, okMsg) => { if (busy) return; setBusy(true); setFallo(null); try { await f(); if (okMsg) flash?.(okMsg); } catch (e) { setFallo(e.message); } setBusy(false); onCambio(); };
  const aqui = esMovil() ? "este móvil" : "este equipo";
  if (!estado) return <div style={{ ...C.panel, color: "var(--muted)" }}>Comprobando {aqui}…</div>;
  const activo = estado === "activo";
  return (
    <section style={C.panel}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Tile n="bell" c={activo ? "var(--green)" : "var(--accent)"} s={46} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 740, fontSize: 18 }}>{activo ? `Avisos activados en ${aqui}` : estado === "bloqueado" ? "Los avisos están bloqueados" : `Recibe avisos en ${aqui}`}</div>
          <div style={{ fontSize: 14, color: "var(--muted)", marginTop: 2, lineHeight: 1.4 }}>{activo ? "Llegan aunque la app esté cerrada." : "Ventas, reservados y entradas al momento, aunque la app esté cerrada."}</div>
        </div>
      </div>
      {estado === "instalar" && <>
        <Pasos>
          <Paso n="1">Abre esta página en <b>Safari</b> y toca <b>Compartir</b> <Icon n="share" s={17} style={{ verticalAlign: "-3px" }} /></Paso>
          <Paso n="2">Elige <b>Añadir a pantalla de inicio</b> y toca <b>Añadir</b>.</Paso>
          <Paso n="3">Abre TIXFAST desde el <b>icono nuevo</b> y vuelve aquí para activar los avisos.</Paso>
        </Pasos>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 12 }}>El iPhone solo permite avisos a las apps de la pantalla de inicio.</div>
      </>}
      {estado === "antiguo" && <div style={{ fontSize: 15, marginTop: 12, lineHeight: 1.5 }}>Tu iPhone necesita <b>iOS 16.4 o posterior</b>. Actualízalo en Ajustes → General → Actualización de software.</div>}
      {estado === "no" && <div style={{ fontSize: 15, marginTop: 12, lineHeight: 1.5 }}>Este navegador no permite avisos. En Android usa <b>Chrome</b>; en iPhone, <b>Safari</b>.</div>}
      {estado === "bloqueado" && (esIOS()
        ? <Pasos><Paso n="1">Abre <b>Ajustes</b> del iPhone → <b>Notificaciones</b>.</Paso><Paso n="2">Busca <b>TIXFAST</b> y activa <b>Permitir notificaciones</b>.</Paso><Paso n="3">Vuelve aquí y activa los avisos.</Paso></Pasos>
        : <Pasos><Paso n="1">Abre los ajustes de la página o de la app TIXFAST en tu móvil.</Paso><Paso n="2">En <b>Notificaciones</b>, elige <b>Permitir</b>.</Paso><Paso n="3">Vuelve aquí y activa los avisos.</Paso></Pasos>)}
      {estado === "apagado" && <button type="button" disabled={busy} onClick={() => hacer(activar, "Avisos activados: te hemos enviado uno de prueba")} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, marginTop: 14, opacity: busy ? .6 : 1 }}>{busy ? "Activando…" : "Activar avisos"}</button>}
      {activo && <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button type="button" disabled={busy} onClick={() => hacer(() => probar(), "Aviso de prueba enviado")} style={{ ...C.btnGhost, flex: 1, minHeight: 48 }}>{busy ? "Enviando…" : "Enviar una prueba"}</button>
        <button type="button" disabled={busy} onClick={async () => { if (await confirmar(`¿Quitar los avisos de ${aqui}? Puedes volver a activarlos cuando quieras.`)) hacer(desactivar, "Avisos quitados"); }} style={{ ...C.btnGhost, minHeight: 48, color: "var(--muted)" }}>Quitar</button>
      </div>}
      {fallo && <div role="alert" style={{ marginTop: 12, fontSize: 14, fontWeight: 640, color: "var(--red)" }}>{fallo}</div>}
    </section>
  );
}

/* ---------- Escribir el mensaje, con los datos que se pueden poner ---------- */
function Mensaje({ titulo, texto, setTitulo, setTexto, vars, pistaT, pistaX }) {
  const [foco, setFoco] = useState("texto");
  const poner = (v) => { const t = `{${v}}`; if (foco === "titulo") setTitulo(`${titulo}${titulo && !titulo.endsWith(" ") ? " " : ""}${t}`.slice(0, 80)); else setTexto(`${texto}${texto && !texto.endsWith(" ") ? " " : ""}${t}`.slice(0, 200)); };
  return (<>
    <Field l="Título"><input style={C.input} maxLength={80} value={titulo} placeholder={pistaT} aria-label="Título del aviso" onFocus={() => setFoco("titulo")} onChange={e => setTitulo(e.target.value)} /></Field>
    <Field l="Mensaje" mb={8}><textarea rows={2} style={{ ...C.input, resize: "vertical", fontFamily: "inherit", lineHeight: 1.4 }} maxLength={200} value={texto} placeholder={pistaX} aria-label="Mensaje del aviso" onFocus={() => setFoco("texto")} onChange={e => setTexto(e.target.value)} /></Field>
    <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>Toca un dato para añadirlo al {foco === "titulo" ? "título" : "mensaje"}. Se rellena solo.</div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>{vars.map(v => <button key={v} type="button" onClick={() => poner(v)} style={{ ...C.btnSm, minHeight: 44 }}><Icon n="plus" s={13} />{VAR_TXT[v]}</button>)}</div>
  </>);
}

function EditarTipo({ t, ajustes, evento, activo, onGuardar, onCerrar, flash }) {
  const a = ajusteDe(ajustes, t.k);
  const [cada, setCada] = useState(String(a.cada || "")), [pcts, setPcts] = useState(a.porcentajes || []);
  const [titulo, setTitulo] = useState(a.titulo), [texto, setTexto] = useState(a.texto), [busy, setBusy] = useState(false);
  const n = Math.round(parseImporte(cada)), mal = t.cada ? !(n > 0 && n < 1e7) : t.porcentajes ? !pcts.length : false;
  const nuevo = { on: a.on, ...(t.cada ? { cada: n } : {}), ...(t.porcentajes ? { porcentajes: [...pcts].sort((x, y) => x - y) } : {}), ...(titulo.trim() && titulo.trim() !== t.titulo ? { titulo: titulo.trim() } : {}), ...(texto.trim() !== t.texto ? { texto: texto.trim() } : {}) };
  const guardar = async (prueba) => { if (busy || mal) return; setBusy(true); const ok = await onGuardar({ ...nuevo, on: true }); if (ok && prueba) { try { await probar(t.k); flash?.("Prueba enviada con este mensaje"); } catch (e) { flash?.(e.message, "warn"); } } setBusy(false); if (ok) onCerrar(); };
  const Chip = ({ on, children, onClick }) => <button type="button" aria-pressed={on} onClick={onClick} style={{ ...C.seg, minHeight: 46, padding: "0 16px", fontSize: 15, fontWeight: 680, cursor: "pointer", ...(on ? C.segOn : {}) }}>{children}</button>;
  return (
    <Sheet title={t.nombre} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8 }}>
      {activo && <button type="button" disabled={busy || mal} onClick={() => guardar(true)} style={{ ...C.btnGhost, minHeight: 50 }}>Guardar y probar</button>}
      <button type="button" disabled={busy || mal} onClick={() => guardar(false)} style={{ ...C.btnPrimary, flex: 1, minHeight: 50, opacity: busy || mal ? .5 : 1 }}>{busy ? "Guardando…" : "Guardar"}</button></div>}>
      {t.cada && <Field l={`Avisar cada (${t.unidad})`}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 8 }}>{t.opciones.map(o => <Chip key={o} on={n === o} onClick={() => setCada(String(o))}>{t.unidad === "€" ? euros(o) : miles(o)}</Chip>)}</div>
        <input style={C.input} inputMode="numeric" value={cada} onChange={e => setCada(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} aria-label={`Otra cantidad (${t.unidad})`} />
      </Field>}
      {t.porcentajes && <Field l="Avisar al llegar al">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>{t.opciones.map(o => <Chip key={o} on={pcts.includes(o)} onClick={() => setPcts(p => p.includes(o) ? p.filter(x => x !== o) : [...p, o])}>{o} %</Chip>)}</div>
      </Field>}
      <Field l="Así lo verás"><Vista m={ejemplo(t.k, { [t.k]: nuevo }, evento)} /></Field>
      <Mensaje {...{ titulo, texto, setTitulo, setTexto, vars: t.vars, pistaT: t.titulo, pistaX: "" }} />
      {(titulo !== t.titulo || texto !== t.texto) && <button type="button" onClick={() => { setTitulo(t.titulo); setTexto(t.texto); }} style={{ ...C.btnSm, marginBottom: 8 }}><Icon n="refresh" s={15} />Volver al mensaje original</button>}
    </Sheet>
  );
}

/* ---------- Avisos a medida ---------- */
const localISO = (d) => { const x = new Date(d); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export function resumenRegla(r, events) {
  const m = metricaDe(r.metrica), ev = events.find(e => e.id === r.evento_id), p = ev?.puntos?.find(x => x.id === r.punto_id);
  if (r.metrica === "fecha") return `El ${cuando(r.cuando)}`;
  const cant = m.unidad === "€" ? euros(r.umbral) : `${miles(r.umbral)} ${r.metrica === "producto" ? r.producto : m.unidad}`;
  return `${r.repetir ? "Cada" : "Al llegar a"} ${cant} · ${ev ? ev.name : "Todos los eventos"}${p ? ` · ${p.name}` : ""}`;
}
function EditarRegla({ r, ev, events, onGuardar, onBorrar, onCerrar }) {
  const [f, setF] = useState(() => ({ nombre: "", metrica: "barras_importe", repetir: false, evento_id: ev?.id || null, punto_id: null, producto: "", titulo: "", texto: "", ...r, umbral: r.umbral ? String(r.umbral).replace(".", ",") : "", cuando: r.cuando ? localISO(r.cuando) : "" }));
  const [msg, setMsg] = useState(!!(r.titulo || r.texto)), [busy, setBusy] = useState(false);
  const set = (x) => setF(o => ({ ...o, ...x }));
  const m = metricaDe(f.metrica), num = parseImporte(f.umbral), evSel = events.find(e => e.id === f.evento_id), puntos = (evSel?.puntos || []).filter(p => !p.archivado);
  const productos = [...new Set((f.punto_id ? puntos.filter(p => p.id === f.punto_id) : puntos).flatMap(p => (p.products || []).map(x => String(x.name || "").trim())))].filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
  const falta = !f.nombre.trim() ? "Ponle un nombre" : f.metrica === "fecha" ? (!f.cuando ? "Elige día y hora" : new Date(f.cuando) <= new Date() && !r.id ? "Esa hora ya ha pasado" : null) : !(num > 0 && num < 1e9) ? "Escribe la cantidad" : f.metrica === "producto" && !f.producto ? "Elige el producto" : null;
  const guardar = async () => {
    if (falta || busy) return; setBusy(true);
    const ok = await onGuardar({ ...(r.id ? { id: r.id } : {}), nombre: f.nombre.trim(), metrica: f.metrica, activo: r.activo ?? true, repetir: f.metrica !== "fecha" && f.repetir, umbral: f.metrica === "fecha" ? null : m.unidad === "€" ? num : Math.max(1, Math.round(num)), cuando: f.metrica === "fecha" ? new Date(f.cuando).toISOString() : null,
      evento_id: f.evento_id || null, punto_id: m.barra ? f.punto_id || null : null, producto: f.metrica === "producto" ? f.producto : null, titulo: msg ? f.titulo?.trim() || null : null, texto: msg ? f.texto?.trim() || null : null });
    setBusy(false); if (ok) onCerrar();
  };
  const v = mensaje("regla", { metrica: f.metrica, aviso: f.nombre || "Tu aviso", evento: evSel?.name || "Tu evento", barra: puntos.find(p => p.id === f.punto_id)?.name, producto: f.producto || "Producto", nivel: num > 0 ? num : 100, valor: (num > 0 ? num : 100) + 2, plantilla_titulo: msg ? f.titulo : "", plantilla_texto: msg ? f.texto : "" });
  return (
    <Sheet title={r.id ? "Cambiar aviso" : "Nuevo aviso a medida"} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8 }}>
      {r.id && <button type="button" disabled={busy} aria-label="Borrar aviso" onClick={async () => { if (await confirmar(`¿Borrar el aviso «${r.nombre}»?`)) { await onBorrar(r); onCerrar(); } }} style={{ ...C.btnGhost, minHeight: 50, color: "var(--red)" }}><Icon n="trash" s={18} /></button>}
      <button type="button" disabled={!!falta || busy} onClick={guardar} style={{ ...C.btnPrimary, flex: 1, minHeight: 50, opacity: falta || busy ? .5 : 1 }}>{busy ? "Guardando…" : falta || "Guardar aviso"}</button></div>}>
      <Field l="¿Qué quieres vigilar?">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>{METRICAS.map(x => { const on = x.k === f.metrica; return (
          <button key={x.k} type="button" aria-pressed={on} onClick={() => set({ metrica: x.k, ...(x.k === "producto" && !f.evento_id ? { evento_id: ev?.id || null } : {}) })} style={{ display: "flex", alignItems: "center", gap: 9, minHeight: 54, padding: "8px 11px", borderRadius: 13, border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, background: "var(--surface2)", color: "var(--text)", font: "inherit", fontWeight: 640, fontSize: 14, textAlign: "left", cursor: "pointer" }}><Icon n={x.icono} s={19} c={on ? "var(--accent)" : "var(--muted)"} />{x.nombre}</button>); })}</div>
      </Field>
      <Field l="Evento"><select style={{ ...C.input, cursor: "pointer" }} value={f.evento_id || ""} onChange={e => set({ evento_id: e.target.value || null, punto_id: null, producto: "" })}>{f.metrica !== "producto" && <option value="">{f.metrica === "fecha" ? "Ninguno en concreto" : "Todos los eventos"}</option>}{events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
      {m.barra && puntos.length > 0 && <Field l="Barra"><select style={{ ...C.input, cursor: "pointer" }} value={f.punto_id || ""} onChange={e => set({ punto_id: e.target.value || null, producto: "" })}><option value="">Todas las barras</option>{puntos.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
      {f.metrica === "producto" && <Field l="Producto"><select style={{ ...C.input, cursor: "pointer" }} value={f.producto || ""} onChange={e => set({ producto: e.target.value })}><option value="">Elige un producto</option>{f.producto && !productos.includes(f.producto) && <option>{f.producto}</option>}{productos.map(p => <option key={p}>{p}</option>)}</select>{!productos.length && <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>Este evento todavía no tiene productos.</div>}</Field>}
      {f.metrica === "fecha"
        ? <Field l="Día y hora"><input type="datetime-local" style={{ ...C.input, fontFamily: "inherit", WebkitAppearance: "none", appearance: "none" }} value={f.cuando} onChange={e => set({ cuando: e.target.value })} /></Field>
        : <>
          <Field l="¿Cuándo aviso?"><Seg full valor={f.repetir ? "cada" : "una"} onChange={k => set({ repetir: k === "cada" })} opciones={[{ k: "una", t: "Al llegar a" }, { k: "cada", t: "Cada vez que sume" }]} /></Field>
          <Field l={`Cantidad (${m.unidad})`}><input style={C.input} inputMode="decimal" value={f.umbral} onChange={e => set({ umbral: e.target.value.replace(/[^\d.,]/g, "").slice(0, 10) })} placeholder={m.unidad === "€" ? "2000" : "100"} aria-label={`Cantidad (${m.unidad})`} /></Field></>}
      <Field l="Nombre del aviso"><input style={C.input} maxLength={60} value={f.nombre} onChange={e => set({ nombre: e.target.value })} placeholder={f.metrica === "fecha" ? "Abrir la segunda barra" : "Objetivo de la noche"} /></Field>
      <Field l="Así lo verás"><Vista m={v} /></Field>
      {msg ? <Mensaje {...{ titulo: f.titulo || "", texto: f.texto || "", setTitulo: (x) => set({ titulo: x }), setTexto: (x) => set({ texto: x }), vars: f.metrica === "fecha" ? ["aviso", "evento"] : ["nivel", "valor", "aviso", "evento", ...(m.barra ? ["barra"] : []), ...(f.metrica === "producto" ? ["producto"] : [])], pistaT: m.titulo, pistaX: m.texto }} />
        : <button type="button" onClick={() => { setMsg(true); set({ titulo: f.titulo || m.titulo, texto: f.texto || m.texto }); }} style={C.btnSm}><Icon n="edit" s={15} />Escribir mi propio mensaje</button>}
    </Sheet>
  );
}

/* ---------- Pantalla completa de avisos ---------- */
export function AvisosPanel({ ev, events = [], flash }) {
  const [estado, setEstado] = useState(null), [d, setD] = useState(null), [fallo, setFallo] = useState(false);
  const [edit, setEdit] = useState(null), [regla, setRegla] = useState(null), [mas, setMas] = useState(false);
  const cargar = useCallback(async () => {
    estadoMovil().then(setEstado, () => setEstado("no"));
    try {
      const [c, r, m, h] = await Promise.all([
        supabase.from("ticket_avisos_config").select("ajustes").maybeSingle(), supabase.from("ticket_avisos_reglas").select("*").order("creado_en"),
        supabase.from("ticket_avisos_moviles").select("id, endpoint, etiqueta, creado_en").order("creado_en"),
        supabase.from("ticket_avisos_envios").select("id, titulo, texto, creado_en, moviles").not("titulo", "is", null).order("creado_en", { ascending: false }).limit(20)]);
      setD({ ajustes: lanza(c)?.ajustes || {}, reglas: lanza(r) || [], moviles: lanza(m) || [], envios: lanza(h) || [] }); setFallo(false);
    } catch { setFallo(true); }
  }, []);
  useEffect(() => { cargar(); const v = () => document.visibilityState === "visible" && cargar(); document.addEventListener("visibilitychange", v); return () => document.removeEventListener("visibilitychange", v); }, [cargar]);
  const intenta = async (p) => { try { lanza(await p); return true; } catch (e) { flash?.(e.message, "warn"); return false; } };
  const guardarTipo = async (k, x) => {
    const antes = d.ajustes, ajustes = { ...antes, [k]: x }; setD(o => ({ ...o, ajustes }));
    const { data } = await supabase.auth.getSession();
    const ok = await intenta(supabase.from("ticket_avisos_config").upsert({ owner_id: data?.session?.user?.id, ajustes, actualizado_en: new Date().toISOString() }, { onConflict: "owner_id" }));
    if (!ok) setD(o => ({ ...o, ajustes: antes }));
    return ok;
  };
  const guardarRegla = async (x) => { const { id, ...resto } = x; const ok = await intenta(id ? supabase.from("ticket_avisos_reglas").update(resto).eq("id", id) : supabase.from("ticket_avisos_reglas").insert(resto)); if (ok) { flash?.(id ? "Aviso cambiado" : "Aviso creado"); await cargar(); } return ok; };
  const detalle = (t) => { const a = ajusteDe(d.ajustes, t.k); return t.cada ? `Cada ${t.unidad === "€" ? euros(a.cada) : `${miles(a.cada)} ${t.unidad}`}` : t.porcentajes ? `Al llegar al ${a.porcentajes.join(", ").replace(/, (\d+)$/, " y $1")} %` : t.sub; };
  const Titulo = ({ children, sub }) => <div style={{ marginBottom: 6 }}><div style={{ fontWeight: 740, fontSize: 17 }}>{children}</div>{sub && <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 2, lineHeight: 1.4 }}>{sub}</div>}</div>;
  const Fila = ({ icono, c, t, sub, onClick, on, onOn }) => (
    <div style={{ display: "flex", alignItems: "center", borderTop: "1px solid var(--line)" }}>
      <button type="button" onClick={onClick} style={{ ...C.listBtn, borderTop: "none", flex: 1, minWidth: 0, minHeight: 66, opacity: on ? 1 : .6 }}>
        <Tile n={icono} c={c} s={38} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 15.5 }}>{t}</b><span style={{ display: "block", fontSize: 13.5, color: "var(--muted)", overflowWrap: "anywhere" }}>{sub}</span></span><Icon n="right" s={16} c="var(--muted)" />
      </button>
      <Interruptor on={on} onClick={onOn} label={t} />
    </div>);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, color: "var(--text)" }}>
      <EsteMovil estado={estado} onCambio={cargar} flash={flash} />
      {fallo && !d && <div style={C.empty}>No se han podido cargar tus avisos.<br /><button type="button" onClick={cargar} style={{ ...C.btnSm, marginTop: 10 }}>Probar otra vez</button></div>}
      {d && <>
        <section style={C.panel}>
          <Titulo sub="Toca uno para cambiar cuándo avisa y qué dice.">Qué quieres saber</Titulo>
          {TIPOS.map(t => { const a = ajusteDe(d.ajustes, t.k); return <Fila key={t.k} icono={t.icono} t={t.nombre} sub={detalle(t)} on={a.on} onClick={() => setEdit(t)} onOn={() => guardarTipo(t.k, { ...(d.ajustes[t.k] || {}), on: !a.on })} />; })}
        </section>
        <section style={C.panel}>
          <Titulo sub="Un objetivo, un producto, una barra o un recordatorio a una hora.">Avisos a medida</Titulo>
          {d.reglas.map(r => <Fila key={r.id} icono={metricaDe(r.metrica).icono} c="var(--blue, #60a5fa)" t={r.nombre} sub={resumenRegla(r, events)} on={r.activo} onClick={() => setRegla(r)} onOn={async () => { if (await intenta(supabase.from("ticket_avisos_reglas").update({ activo: !r.activo }).eq("id", r.id))) cargar(); }} />)}
          <button type="button" onClick={() => setRegla({})} style={{ ...C.btnGhost, width: "100%", minHeight: 50, marginTop: 8 }}><Icon n="plus" s={18} />Crear un aviso</button>
        </section>
        {d.moviles.length > 0 && <section style={C.panel}>
          <Titulo sub="Todos reciben los mismos avisos.">Dispositivos con avisos</Titulo>
          {d.moviles.map(m => <div key={m.id} style={{ ...C.row, minHeight: 44 }}><span style={{ minWidth: 0 }}><b>{m.etiqueta}</b>{m.endpoint === esteMovil() && <span style={{ color: "var(--green)", fontWeight: 640, fontSize: 13.5 }}> · este</span>}<span style={{ display: "block", fontSize: 13, color: "var(--muted)" }}>Desde el {cuando(m.creado_en)}</span></span>
            {m.endpoint !== esteMovil() && <button type="button" onClick={async () => { if (await confirmar(`¿Quitar los avisos de «${m.etiqueta}»?`) && await intenta(supabase.from("ticket_avisos_moviles").delete().eq("id", m.id))) cargar(); }} style={C.btnSm}>Quitar</button>}</div>)}
        </section>}
        {d.envios.length > 0 && <section style={C.panel}>
          <Titulo>Últimos avisos</Titulo>
          {d.envios.slice(0, mas ? 20 : 5).map(x => <div key={x.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ fontSize: 14.5, minWidth: 0, overflowWrap: "anywhere" }}>{x.titulo}</b><span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap" }}>{cuando(x.creado_en)}</span></div>{x.texto && <div style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 1 }}>{x.texto}</div>}{x.moviles === 0 && <div style={{ fontSize: 13, color: "var(--amber)", fontWeight: 640, marginTop: 2 }}>No llegó a ningún dispositivo</div>}</div>)}
          {!mas && d.envios.length > 5 && <button type="button" onClick={() => setMas(true)} style={{ ...C.btnSm, marginTop: 6 }}>Ver más</button>}
        </section>}
      </>}
      {edit && <EditarTipo t={edit} ajustes={d.ajustes} evento={ev?.name} activo={estado === "activo"} flash={flash} onGuardar={(x) => guardarTipo(edit.k, x)} onCerrar={() => setEdit(null)} />}
      {regla && <EditarRegla r={regla} ev={ev} events={events} onGuardar={guardarRegla} onBorrar={async (r) => { if (await intenta(supabase.from("ticket_avisos_reglas").delete().eq("id", r.id))) await cargar(); }} onCerrar={() => setRegla(null)} />}
    </div>
  );
}
export const AvisosHoja = ({ onCerrar, ...p }) => <Sheet title="Avisos en el móvil" onClose={onCerrar}><AvisosPanel {...p} /></Sheet>;

/* ---------- Invitación al entrar como administrador (solo móvil; si se dice que no, vuelve a salir a los 7 días) ---------- */
const K_NO = "tixfast_avisos_luego";
export function InvitarAvisos({ flash }) {
  const [estado, setEstado] = useState(null);
  const mirar = () => estadoMovil().then(setEstado, () => {});
  useEffect(() => {
    if (!esMovil()) return;
    let n = 0; try { n = Number(localStorage.getItem(K_NO)) || 0; } catch {}
    if (Date.now() - n < 7 * 86400000) return;
    const t = setTimeout(mirar, 1500); return () => clearTimeout(t);
  }, []);
  if (!["instalar", "apagado"].includes(estado)) return null;
  const luego = () => { try { localStorage.setItem(K_NO, String(Date.now())); } catch {} setEstado(null); };
  return <Sheet title="¿Te avisamos al momento?" onClose={luego}>
    <EsteMovil estado={estado} onCambio={mirar} flash={flash} />
    <button type="button" onClick={luego} style={{ ...C.btnGhost, width: "100%", minHeight: 48, marginTop: 12 }}>{estado === "instalar" && !instalada() ? "Entendido" : "Ahora no"}</button>
  </Sheet>;
}
