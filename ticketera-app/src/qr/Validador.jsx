import React, { useEffect, useRef, useState } from "react";
import { useSonido, useCamaraQR } from "./lector";
import { leerToken, verificarToken } from "./token";
import * as Q from "./qrdb";
import { scopedKey } from "../db";
import { Icono } from "../iconos";
import { Capa, FUENTE_APP } from "../Capa";
import { vidrio } from "../vidrio";

/* ============================================================================
   VALIDADOR DE TICKETS CON QR (un móvil por barra)
   - Lee el QR con la cámara (Android: lector nativo; iPhone: lector en segundo plano).
   - Con internet: el servidor decide (comprueba la firma y marca el canje a la vez → nunca dos veces).
   - Sin internet: comprueba la firma en el propio móvil, mira lo ya canjeado que conoce,
     acepta con aviso naranja y lo sube al volver la red (las copias aparecen en el informe).
   ========================================================================== */

const hora = (t) => { try { return new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const diaHora = (t) => { try { return new Date(t).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const kHist = (ev) => scopedKey("tixfast_qr_hist_" + ev);
const leerHist = (ev) => { try { const h = JSON.parse(localStorage.getItem(kHist(ev)) || "[]"); return Array.isArray(h) ? h : []; } catch { return []; } };
const guardarHist = (ev, h) => { try { localStorage.setItem(kHist(ev), JSON.stringify(h.slice(0, 60))); } catch {} };

// Contadores del evento en este móvil (el historial solo guarda los últimos 60, así que se cuentan aparte)
const kCont = (ev) => scopedKey("tixfast_qr_cont_" + ev);
const leerCont = (ev) => {
  try { const c = JSON.parse(localStorage.getItem(kCont(ev)) || "null"); if (c) return { ok: +c.ok || 0, mal: +c.mal || 0 }; } catch {}
  const h = leerHist(ev); return { ok: h.filter(x => x.tipo === "ok").length, mal: h.filter(x => x.tipo === "mal").length };
};
const guardarCont = (ev, c) => { try { localStorage.setItem(kCont(ev), JSON.stringify(c)); } catch {} };

// Qué ve la persona que valida: a = qué hacer · t = motivo, en grande · d = detalle
function explicar(r) {
  const donde = [r.barra, r.dispositivo || r.disp].filter(Boolean).join(" · ");
  const no = r.web ? "No dejar pasar" : "No servir", cosa = r.web ? "Esta entrada" : "Este ticket";
  const aLas = `a las ${hora(r.canjeado_en || r.t)}${donde ? " en " + donde : ""}`;
  switch (r.motivo) {
    case "ya_canjeado": return r.web ? { a: no, t: "Ya ha entrado", d: `Esta entrada se escaneó ${aLas}.` } : { a: no, t: "Ya canjeado", d: `Se sirvió ${aLas}.` };
    case "falso": return { a: no, t: r.web ? "Entrada no válida" : "Ticket no válido", d: "El código está manipulado o es falso." };
    case "otro_evento": return { a: no, t: "De otro evento", d: `${cosa} es de «${r.evento || "otro evento"}».` };
    case "anulado": return { a: no, t: r.web ? "Entrada anulada" : "Ticket anulado", d: r.web ? "Esta entrada se anuló." : "La venta se anuló en caja." };
    case "caducado": return { a: no, t: "Evento terminado", d: `El evento terminó${r.fin ? " el " + diaHora(r.fin) : ""}.` };
    case "repetido_aqui": return { a: r.web ? "Ya ha pasado" : "No volver a servir", t: "Ya escaneado", d: `Se validó en este móvil a las ${hora(r.t)}.` };
    case "otro_dia": return { a: no, t: "Entrada de otro día", d: `Solo vale el ${r.dia ? new Date(r.dia + "T12:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }) : "día indicado en la entrada"}.` };
    case "temprano": return { a: no, t: "Aún no es la hora", d: `Vale desde el ${diaHora(r.desde)}.` };
    case "reemitida": return { a: no, t: "QR sustituido", d: "La entrada se volvió a emitir. Hay que mostrar el QR nuevo." };
    case "prueba_ok": return { a: "No dejar pasar", t: "Entrada de prueba", d: "El QR funciona, pero no vale para entrar al evento." };
    case "prueba": return { a: no, t: "Ticket de prueba", d: "Se imprimió en modo prueba y no vale para servir." };
    case "no_encontrado": return { a: "Revisar el código", t: "Código no encontrado", d: "Si la venta se hizo sin internet, puede no haber subido todavía. Escanea el QR." };
    case "falta_vale": return { a: "Revisar el código", t: "Falta el número del vale", d: "Es un bono: añade el número del ticket (·1, ·2…)." };
    case "sin_red_folio": return { a: "No se puede comprobar", t: "Sin internet", d: "Sin conexión solo se puede validar escaneando el QR." };
    case "error": return { a: "No se puede comprobar", t: "Inténtalo de nuevo", d: "El servidor no ha podido comprobar el código." };
    case "ilegible": case "no_tixfast": default: return { a: no, t: "Código no reconocido", d: "No es un ticket de TIXFAST. Vuelve a escanear o escribe el código." };
  }
}

// El texto grande se ajusta para que la palabra más larga quepa entera en la ficha
function tamTexto(t) {
  const x = String(t || ""), larga = Math.max(1, ...x.split(/\s+/).map(p => p.length));
  const ancho = Math.min(typeof window === "undefined" ? 402 : window.innerWidth, 484) - 160;
  return Math.round(Math.max(24, Math.min(x.length > 24 ? 32 : x.length > 11 ? 40 : 56, ancho / (larga * 0.7))));
}
const TONO = {   // fondo de la ficha (texto blanco legible encima) y luz del borde
  ok: { fondo: "#0b8060", luz: "var(--green)", icono: "M5 12.5l4.5 4.5L19 7.5" },
  aviso: { fondo: "#8f5600", luz: "var(--amber)", icono: "M12 6v8M12 18h.01" },
  mal: { fondo: "#c62828", luz: "var(--red)", icono: "M6 6l12 12M18 6L6 18" },
};
const Trazo = ({ d, s, w = 3 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d={d} /></svg>;

export default function Validador({ ev, punto, events = [], sales = [], onExit }) {
  const ocupado = useRef(false);
  const recientes = useRef({});           // tickets canjeados aquí hace un momento (no se repite el aviso)
  const ultimoMalo = useRef({ t: "", at: 0 });
  const [res, setRes] = useState(null);             // resultado en pantalla
  const [hist, setHist] = useState(() => leerHist(ev.id));
  const [online, setOnline] = useState(navigator.onLine);
  const [cont, setCont] = useState(() => leerCont(ev.id));
  const [verUltimos, setVerUltimos] = useState(false);
  const [cola, setCola] = useState(() => Q.colaCanjes(ev.id).length);
  const [folioAbierto, setFolioAbierto] = useState(false);
  const [folio, setFolio] = useState("");
  const [comprobando, setComprobando] = useState(false);
  const snd = useSonido();
  const cam = useCamaraQR((t) => procesarRef.current?.(t), { alArrancar: () => snd.activar() });
  const { video, empezado, camErr, linterna, arrancar, toggleLinterna } = cam;
  const evRef = useRef(ev); evRef.current = ev;
  const folioRef = useRef(false); folioRef.current = folioAbierto || verUltimos;   // con una ventana abierta no se valida nada
  const procesarRef = useRef(null);
  const timerRes = useRef(null);
  const salesRef = useRef(sales); salesRef.current = sales;

  const nombreProducto = (prod6) => { for (const p of ev.puntos || []) for (const x of p.products || []) if (String(x.id).replace(/-/g, "").slice(0, 12) === prod6) return x.name; return ""; };

  // Conexión + sincronización: sube la cola y descarga lo canjeado por las otras barras
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    let vivo = true;
    const ciclo = async () => {
      if (!navigator.onLine) return;
      try { await Q.subirCola(ev.id, punto.id); } catch {}
      try { await Q.descargarCanjes(ev.id, ev.puntos); } catch {}
      try { await Q.descargarWeb(ev.id); } catch {}
      if (vivo) setCola(Q.colaCanjes(ev.id).length);
    };
    ciclo();
    const t = setInterval(ciclo, 15000);
    window.addEventListener("online", ciclo);
    return () => { vivo = false; clearInterval(t); window.removeEventListener("online", on); window.removeEventListener("offline", off); window.removeEventListener("online", ciclo); };
  }, [ev.id, punto.id]);

  const mostrar = (r) => {
    setRes({ ...r, n: Date.now() });
    if (r.tipo === "ok") snd.bien(); else if (r.tipo === "aviso") snd.aviso(); else snd.mal();
    const c = leerCont(ev.id);
    const h = [{ tipo: r.tipo, t: Date.now(), nombre: r.nombre || "", titulo: r.tipo === "ok" ? (r.asistente || r.nombre || "Ticket válido") : explicar(r).t, offline: !!r.sinConexion }, ...leerHist(ev.id)];
    guardarHist(ev.id, h); setHist(h.slice(0, 60));
    if (r.tipo !== "aviso") { c[r.tipo] += 1; guardarCont(ev.id, c); setCont(c); }
    clearTimeout(timerRes.current);
    timerRes.current = setTimeout(() => setRes(null), r.tipo === "ok" ? 1200 : 2600);
  };
  const cerrarRes = () => { clearTimeout(timerRes.current); setRes(null); };

  // Decide si un QR vale. Con internet manda el servidor; sin internet, el móvil.
  const decidir = async (tk) => {   // (el resultado se pinta en cuanto llega; la cámara nunca se para)
    const e = evRef.current;
    if (!tk) return { tipo: "mal", motivo: "no_tixfast" };
    const local = verificarToken(tk, e.qrClave);
    if (!local) {
      const otro = events.find(x => x.id !== e.id && x.qrClave && verificarToken(tk, x.qrClave));
      if (navigator.onLine) Q.canjearQR({ eventoId: e.id, puntoId: punto.id, hex: tk.hex, ms: 4000 }).catch(() => {});   // queda registrado el intento
      return { tipo: "mal", motivo: otro ? "otro_evento" : "falso", evento: otro?.name };
    }
    if (tk.ver === 2) return { tipo: "aviso", motivo: "prueba" };
    const nombre = nombreProducto(tk.prod);
    const venta = salesRef.current.find(s => s.clientUuid === tk.ventaUuid || s.id === tk.ventaUuid);
    const usado = Q.usadosLocales(e.id)[tk.clave];
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    if (navigator.onLine) {
      try {
        // Rapidez: si el servidor tarda más de 2,5 s, decide el móvil. El canje sube después con el
        // MISMO id, así que si el servidor sí llegó a apuntarlo, no sale como copia.
        const r = await Q.canjearQR({ eventoId: e.id, puntoId: punto.id, hex: tk.hex, canjeId: id, ms: 2500 });
        if (r?.ok) { Q.marcarUsado(e.id, tk.clave, { barra: punto.name, disp: "este móvil" }); return { ...r, tipo: "ok", nombre: r.nombre || nombre, unidades: r.unidades || 1 }; }
        if (r?.motivo === "ya_canjeado") Q.marcarUsado(e.id, tk.clave, { barra: r.barra, disp: r.dispositivo, t: new Date(r.canjeado_en).getTime() });
        return { tipo: "mal", ...r, nombre: r?.nombre || nombre };
      } catch (err) {
        if (!Q.esErrorDeRed(err)) return { tipo: "mal", motivo: "error", nombre };
        // sin respuesta: seguimos sin internet
      }
    }
    // ===== Sin internet =====
    if (tk.web) {
      const W = Q.webLocal(e.id), w = W.entradas[tk.ventaUuid];
      const extra = w ? { web: true, asistente: w.n, nombre: w.t, numero: w.num, prueba: !!w.p } : { web: true, prueba: tk.prueba };
      if (usado) return { tipo: "mal", motivo: "ya_canjeado", t: usado.t, barra: usado.barra, disp: usado.disp, ...extra };
      if (w?.a) return { tipo: "mal", motivo: "anulado", ...extra };
      if (w && tk.idx !== w.e - 1) return { tipo: "mal", motivo: "reemitida", ...extra };
      const ini = e.startsAt ? new Date(e.startsAt).getTime() : null;   // hora local del evento
      if (ini && Date.now() < ini - (W.horas ?? 24) * 3600000) return { tipo: "mal", motivo: "temprano", desde: new Date(ini - (W.horas ?? 24) * 3600000).toISOString(), ...extra };
      if (e.endsAt && Date.now() > new Date(e.endsAt).getTime()) return { tipo: "mal", motivo: "caducado", fin: e.endsAt, ...extra };
      if (w?.d && !Q.diaVale(w.d)) return { tipo: "mal", motivo: "otro_dia", dia: w.d, ...extra };   // entrada de día: solo su jornada
      const idw = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      Q.encolarCanje(e.id, { id: idw, hex: tk.hex, t: Date.now(), punto: punto.id, nombre: extra.nombre || "" });
      Q.marcarUsado(e.id, tk.clave, { barra: punto.name, disp: "este móvil", local: true });
      setCola(Q.colaCanjes(e.id).length);
      return { tipo: "ok", unidades: 1, sinConexion: true, desconocida: !w, ...extra };
    }
    if (usado) return { tipo: "mal", motivo: "ya_canjeado", t: usado.t, barra: usado.barra, disp: usado.disp, nombre };
    if (venta?.voided) return { tipo: "mal", motivo: "anulado", nombre };
    if (e.endsAt && Date.now() > new Date(e.endsAt).getTime()) return { tipo: "mal", motivo: "caducado", fin: e.endsAt, nombre };
    Q.encolarCanje(e.id, { id, hex: tk.hex, t: Date.now(), punto: punto.id, nombre });
    Q.marcarUsado(e.id, tk.clave, { barra: punto.name, disp: "este móvil", local: true });
    setCola(Q.colaCanjes(e.id).length);
    return { tipo: "ok", nombre, unidades: 1, sinConexion: true };
  };

  const procesar = async (texto) => {
    if (ocupado.current || folioRef.current) return;
    const now = Date.now();
    const tk = leerToken(texto);
    // El mismo ticket sigue delante de la cámara (se lee ~10 veces por segundo): no se repite el aviso.
    // Si se retira y vuelve a aparecer más tarde, sí se comprueba (así una copia nunca pasa en silencio).
    if (tk) { const visto = recientes.current[tk.clave]; recientes.current[tk.clave] = now; if (visto && now - visto < 2000) return; }
    if (!tk && ultimoMalo.current.t === texto && now - ultimoMalo.current.at < 4000) return;
    ocupado.current = true;
    const previo = tk ? Q.usadosLocales(evRef.current.id)[tk.clave] : null;   // antes de que el servidor lo sobrescriba
    const lento = setTimeout(() => setComprobando(true), 250);
    try {
      let r = await decidir(tk);
      if (r.tipo === "ok" && r.web && r.prueba) r = { ...r, tipo: "aviso", motivo: "prueba_ok" };
      if (tk?.web && !r.web) r = { ...r, web: true };   // para decir «No dejar pasar» en vez de «No servir»
      if (tk) recientes.current[tk.clave] = Date.now(); else ultimoMalo.current = { t: texto, at: Date.now() };
      // Lo acaba de servir este mismo móvil: aviso ámbar claro en vez de «copia»
      if (tk && r.motivo === "ya_canjeado") { const u = previo; if (u && u.disp === "este móvil" && Date.now() - (u.t || 0) < 60000) { mostrar({ ...r, tipo: "aviso", motivo: "repetido_aqui", t: u.t }); return; } }
      mostrar(r);
    } finally { clearTimeout(lento); setComprobando(false); setTimeout(() => { ocupado.current = false; }, 250); }
  };

  procesarRef.current = procesar;

  const enviarFolio = async () => {
    const f = folio.trim(); if (!f) return;
    snd.activar();
    if (!navigator.onLine) { mostrar({ tipo: "mal", motivo: "sin_red_folio" }); return; }
    ocupado.current = true;
    try {
      const r = await Q.canjearFolio({ eventoId: ev.id, puntoId: punto.id, folio: f });
      setFolioAbierto(false); setFolio("");
      mostrar(r?.ok ? { tipo: "ok", nombre: r.nombre, unidades: 1 } : { tipo: r?.motivo === "falta_vale" || r?.motivo === "no_encontrado" ? "aviso" : "mal", ...r });
    } catch (e) {
      mostrar({ tipo: "mal", motivo: Q.esErrorDeRed(e) ? "sin_red_folio" : "error" });
    } finally { setTimeout(() => { ocupado.current = false; }, 600); }
  };

  const terminado = !!ev.endsAt && Date.now() > new Date(ev.endsAt).getTime();
  const conexion = online ? (cola ? `${cola} por subir` : "En línea") : `Sin conexión${cola ? ` · ${cola} por subir` : ""}`;
  const tono = res ? TONO[res.tipo] : null;
  const exp = !res ? null : res.tipo !== "ok" ? explicar(res) : {
    a: res.web ? "Adelante" : "Servir",
    t: res.web ? (res.asistente || "Entrada válida") : (res.nombre || "Ticket válido"),
    d: res.web ? [res.nombre, res.numero ? `nº ${res.numero}` : null].filter(Boolean).join(" · ") : `${res.unidades || 1} ${(res.unidades || 1) === 1 ? "unidad" : "unidades"}`,
  };
  const nota = res?.tipo === "ok" ? [res.sinConexion && "Sin conexión: se subirá automáticamente", res.desconocida && "Aún no estaba en la lista de este móvil"].filter(Boolean).join(" · ") : [res?.asistente, res?.nombre].filter(Boolean).join(" · ");
  const camara = empezado && !camErr;

  return (
    <div style={V.wrap}>
      <video ref={video} muted playsInline style={{ ...V.video, opacity: camara ? 1 : 0 }} />
      {camara && !res && <div style={V.marco} aria-hidden="true">
        <span style={{ ...V.esq, top: 0, left: 0, borderWidth: "5px 0 0 5px", borderTopLeftRadius: 30 }} /><span style={{ ...V.esq, top: 0, right: 0, borderWidth: "5px 5px 0 0", borderTopRightRadius: 30 }} />
        <span style={{ ...V.esq, bottom: 0, left: 0, borderWidth: "0 0 5px 5px", borderBottomLeftRadius: 30 }} /><span style={{ ...V.esq, bottom: 0, right: 0, borderWidth: "0 5px 5px 0", borderBottomRightRadius: 30 }} />
      </div>}
      {res && <div key={"b" + res.n} className="qr-borde" aria-hidden="true" style={{ ...V.borde, boxShadow: `inset 0 0 0 10px ${tono.luz}, inset 0 0 90px ${tono.luz}` }} />}

      {/* Cabecera */}
      <div style={V.arriba}>
        <header style={V.cab}>
          <button onClick={onExit} aria-label="Salir del lector" style={V.redondo}><Icono n="atras" s={22} w={2.2} /></button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...V.linea, fontWeight: 700, fontSize: 16 }}>{punto.name}</div>
            <div style={{ ...V.linea, fontSize: 13, color: "var(--muted)" }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 8, marginRight: 6, background: online && !cola ? "var(--green)" : "var(--amber)" }} />
              {conexion} · {terminado ? <b style={{ color: "var(--red)" }}>Evento terminado</b> : ev.name}
            </div>
          </div>
          <button onClick={() => { snd.activar(); snd.alternarMudo(); }} aria-pressed={snd.mudo} aria-label={snd.mudo ? "Activar el sonido" : "Silenciar el sonido"} style={{ ...V.redondo, ...(snd.mudo ? { color: "var(--red)" } : {}) }}>
            <Trazo s={22} w={2} d={"M4 9h4l5-4v14l-5-4H4z" + (snd.mudo ? "M17 9l5 6M22 9l-5 6" : "M16.5 8.5a5 5 0 0 1 0 7M19.5 5.5a9 9 0 0 1 0 13")} />
          </button>
        </header>
        {!snd.mudo && !snd.listo && <button onClick={snd.probar} style={V.sonido}><Icono n="altavoz" s={18} />Activar el sonido</button>}
        {comprobando && !res && <div style={V.comprobando} role="status">Comprobando…</div>}
      </div>

      {/* Antes de empezar, o si la cámara no se puede abrir */}
      {!camara && (
        <div style={V.centro}>
          <div style={V.icoCentro}><Icono n={camErr ? "prohibido" : "camara"} s={34} w={1.7} /></div>
          <div style={{ fontWeight: 720, fontSize: 22, letterSpacing: "-.02em", marginBottom: 6 }}>{!empezado ? "Validar tickets y entradas" : camErr === "permiso" ? "Falta el permiso de la cámara" : camErr === "nocam" ? "No se encuentra la cámara" : camErr === "nosoporta" ? "Este navegador no permite usar la cámara" : "No se pudo abrir la cámara"}</div>
          <div style={{ fontSize: 14.5, color: "var(--muted)", maxWidth: 320, marginBottom: 18, lineHeight: 1.45 }}>
            {!empezado ? <>Escanea el QR: verde es válido y rojo no lo es. Cada código vale una sola vez{ev.endsAt && !terminado ? `, hasta el ${diaHora(ev.endsAt)}` : ""}.</>
              : camErr === "permiso" ? "Pulsa el candado de la barra de direcciones y permite la cámara. En iPhone: Ajustes › Safari › Cámara › Permitir." : "Abre la aplicación en Chrome (Android) o Safari (iPhone). Mientras tanto, se puede validar escribiendo el código."}
          </div>
          <button onClick={arrancar} style={V.principal}>{empezado ? "Reintentar" : "Empezar a validar"}</button>
        </div>
      )}

      {/* Contadores y acciones */}
      <div style={V.pie}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 0 8px 6px", fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap" }}>
          <span><b style={V.num}>{cont.ok}</b> {cont.ok === 1 ? "validado" : "validados"}</span>
          <span><b style={V.num}>{cont.mal}</b> {cont.mal === 1 ? "rechazado" : "rechazados"}</span>
          <button onClick={() => { cerrarRes(); setVerUltimos(true); }} style={V.enlace}>Últimos<Trazo d="M9 5l7 7-7 7" s={15} w={2.4} /></button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => { snd.activar(); cerrarRes(); setFolioAbierto(true); }} style={V.btn}><Trazo d="M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM7 10h.01M11 10h.01M15 10h.01M8 14h8" s={22} w={2} />Escribir código</button>
          {linterna !== null && <button onClick={toggleLinterna} aria-pressed={!!linterna} style={{ ...V.btn, ...(linterna ? { background: "var(--amber)", color: "#1a1300", borderColor: "transparent" } : {}) }}><Icono n="linterna" s={22} />Linterna</button>}
        </div>
      </div>

      {/* Resultado: sube sobre los botones y la cámara queda a la vista para el siguiente */}
      <div aria-live="assertive">
        {res && (
          <button key={res.n} className="qr-ficha" onClick={cerrarRes} style={{ ...V.ficha, background: tono.fondo }}>
            <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ ...V.icoRes, color: tono.fondo }}><Trazo d={tono.icono} s={52} w={3.2} /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: "block", fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{exp.a}</span>
                <span style={{ display: "block", fontSize: tamTexto(exp.t), fontWeight: 760, letterSpacing: "-.025em", lineHeight: 1.06, overflowWrap: "anywhere" }}>{exp.t}</span>
              </span>
            </span>
            {(exp.d || nota) && <span style={V.detalle}>
              {res.tipo !== "ok" && nota && <b style={{ display: "block", fontWeight: 740 }}>{nota}</b>}
              {exp.d}
              {res.tipo === "ok" && nota && <span style={{ display: "block", fontSize: 14, marginTop: exp.d ? 3 : 0 }}>{nota}</span>}
            </span>}
          </button>
        )}
      </div>

      {/* Escribir el código: arriba, para que el teclado del móvil no tape el botón */}
      {folioAbierto && (
        <Capa><div style={{ ...V.velo, alignItems: "flex-start" }} onClick={() => setFolioAbierto(false)}>
          <div role="dialog" aria-modal="true" aria-label="Escribir el código" style={V.hoja} onClick={e => e.stopPropagation()}>
            <div style={V.titulo}>Escribir el código</div>
            <div style={{ fontSize: 14, color: "var(--muted)", marginBottom: 12 }}>Está impreso junto al QR. En los bonos, añade el número del vale: <b style={{ color: "var(--text)" }}>BAR-0012·2</b></div>
            <input autoFocus aria-label="Código del ticket" value={folio} onChange={e => setFolio(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === "Enter") enviarFolio(); }} placeholder="BAR-0012" autoCapitalize="characters" autoCorrect="off" spellCheck={false} style={V.input} />
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button onClick={() => setFolioAbierto(false)} style={V.btn}>Cancelar</button>
              <button onClick={enviarFolio} disabled={!folio.trim()} style={{ ...V.principal, flex: 1.6, opacity: folio.trim() ? 1 : .5 }}>Validar</button>
            </div>
          </div>
        </div></Capa>
      )}

      {/* Últimos escaneados en este móvil */}
      {verUltimos && (
        <Capa><div style={{ ...V.velo, alignItems: "flex-end" }} onClick={() => setVerUltimos(false)}>
          <div role="dialog" aria-modal="true" aria-label="Últimos escaneados" style={{ ...V.hoja, display: "flex", flexDirection: "column", maxHeight: "76%" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={V.titulo}>Últimos escaneados</span>
              <button onClick={() => setVerUltimos(false)} aria-label="Cerrar" style={{ ...V.redondo, width: 44, height: 44 }}><Icono n="cerrar" s={19} /></button>
            </div>
            <div style={{ overflowY: "auto", WebkitOverflowScrolling: "touch" }}>
              {hist.map((h, i) => {
                const k = TONO[h.tipo] || TONO.mal;
                return (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 0", borderTop: i ? "1px solid var(--line)" : 0 }}>
                    <span style={{ width: 32, height: 32, borderRadius: 16, display: "grid", placeItems: "center", flexShrink: 0, color: k.luz, background: `color-mix(in srgb, ${k.luz} 17%, transparent)` }}><Trazo d={k.icono} s={17} w={2.8} /></span>
                    <b style={{ ...V.linea, flex: 1, fontWeight: 680 }}>{h.titulo}</b>
                    {h.offline && <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Sin conexión</span>}
                    <span style={{ fontSize: 13.5, color: "var(--muted)" }}>{hora(h.t)}</span>
                  </div>
                );
              })}
              {!hist.length && <div style={{ padding: "18px 0", color: "var(--muted)" }}>Todavía no se ha escaneado ningún código.</div>}
            </div>
          </div>
        </div></Capa>
      )}
    </div>
  );
}

// Panel de vidrio sobre la cámara: denso, para que se lea aunque detrás haya mucha luz
const PANEL = { background: "var(--hoja)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)", ...vidrio };
const ABAJO = "max(12px, env(safe-area-inset-bottom))";
const V = {
  wrap: { position: "fixed", inset: 0, zIndex: 60, overflow: "hidden", background: "var(--fondo)", color: "var(--text)", fontFamily: FUENTE_APP, fontSize: 15, lineHeight: 1.4 },
  video: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  marco: { position: "absolute", left: "50%", top: "46%", width: "min(66vw, 40vh, 320px)", height: "min(66vw, 40vh, 320px)", transform: "translate(-50%,-50%)", pointerEvents: "none" },
  esq: { position: "absolute", width: 58, height: 58, borderStyle: "solid", borderColor: "#fff" },
  borde: { position: "absolute", inset: 0, pointerEvents: "none" },
  arriba: { position: "absolute", top: "calc(10px + env(safe-area-inset-top))", left: 12, right: 12, maxWidth: 460, margin: "0 auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
  cab: { ...PANEL, width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, padding: 7, borderRadius: 24 },
  linea: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  redondo: { width: 48, height: 48, borderRadius: 17, border: 0, padding: 0, display: "grid", placeItems: "center", flexShrink: 0, background: "var(--surface2)", color: "inherit", cursor: "pointer" },
  sonido: { minHeight: 44, padding: "0 18px", borderRadius: 22, border: 0, display: "flex", alignItems: "center", gap: 8, background: "var(--amber)", color: "#1a1300", font: "inherit", fontWeight: 700, cursor: "pointer" },
  comprobando: { ...PANEL, borderRadius: 20, padding: "8px 16px", fontWeight: 680 },
  centro: { position: "absolute", left: 0, right: 0, top: "calc(76px + env(safe-area-inset-top))", bottom: 150, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 24px" },
  icoCentro: { width: 72, height: 72, borderRadius: 24, display: "grid", placeItems: "center", marginBottom: 14, color: "var(--accent)", background: "color-mix(in srgb, var(--accent) 16%, transparent)" },
  principal: { minHeight: 54, padding: "0 26px", borderRadius: 18, border: 0, background: "var(--accent)", color: "#fff", font: "inherit", fontWeight: 720, fontSize: 16.5, cursor: "pointer" },
  pie: { ...PANEL, position: "absolute", left: 12, right: 12, bottom: ABAJO, maxWidth: 460, margin: "0 auto", boxSizing: "border-box", borderRadius: 30, padding: 12 },
  num: { fontSize: 21, fontWeight: 740, color: "var(--text)", fontVariantNumeric: "tabular-nums" },
  enlace: { minHeight: 44, padding: "0 6px", border: 0, background: "transparent", color: "var(--text)", font: "inherit", fontSize: 14, fontWeight: 660, display: "flex", alignItems: "center", gap: 3, cursor: "pointer" },
  btn: { flex: 1, minHeight: 54, padding: "0 10px", borderRadius: 18, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", font: "inherit", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 9, whiteSpace: "nowrap", cursor: "pointer" },
  ficha: { position: "absolute", left: 12, right: 12, bottom: ABAJO, width: "calc(100% - 24px)", maxWidth: 460, minHeight: 176, margin: "0 auto", boxSizing: "border-box", padding: 18, borderRadius: 32, border: "1px solid rgba(255,255,255,.28)", color: "#fff", font: "inherit", textAlign: "left", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14, boxShadow: "var(--sombra-alta)", cursor: "pointer" },
  icoRes: { width: 80, height: 80, borderRadius: 40, background: "#fff", display: "grid", placeItems: "center", flexShrink: 0 },
  detalle: { display: "block", background: "rgba(0,0,0,.2)", borderRadius: 18, padding: "11px 15px", fontSize: 16.5, fontWeight: 600, lineHeight: 1.35 },
  velo: { position: "fixed", inset: 0, zIndex: 130, display: "flex", justifyContent: "center", background: "var(--velo)", padding: `calc(76px + env(safe-area-inset-top)) 12px ${ABAJO}`, boxSizing: "border-box", ...vidrio },
  hoja: { width: "100%", maxWidth: 460, boxSizing: "border-box", padding: 18, borderRadius: 28, background: "var(--hoja)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)" },
  titulo: { fontWeight: 720, fontSize: 20, letterSpacing: "-.02em" },
  input: { width: "100%", boxSizing: "border-box", minHeight: 58, background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 18, padding: "0 16px", font: "inherit", fontSize: 22, fontWeight: 700, letterSpacing: ".02em" },
};
