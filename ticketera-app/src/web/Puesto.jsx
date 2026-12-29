// ===================== /p/… · PANTALLA DEL PUESTO (food truck, caseta, proveedor) =====================
// Acceso (sin cuentas ni contraseñas largas):
//   1) La organización ACTIVA el móvil: QR que se escanea allí mismo (15 min) o enlace que envía (24 h).
//      Un solo uso.  →  /p/activar?c=<código>
//   2) La primera vez, el puesto CREA SU PROPIO PIN (6 cifras; la organización no lo ve).
//   3) El móvil queda desbloqueado 12 horas; luego pide el PIN del puesto para otras 12.
//   4) /p/sesion vuelve a abrir este móvil (icono en la pantalla de inicio).
// Con el móvil desbloqueado el puesto solo puede:
//   · escanear los tickets de los productos que la organización le ha permitido,
//   · ver lo que ha entregado y lo que factura (ya con la comisión de la organización quitada).
// MODO MOSTRADOR: el móvil mira a la cola (cámara delantera) y solo dice CORRECTO / NO VÁLIDO.
// No enseña facturación, historial ni pedidos; para salir hace falta el PIN del puesto.
// Con internet, cada canje lo decide el servidor. SIN internet (o si tarda) lo decide el móvil con lo que tiene
// descargado (../multipuesto/sinConexion.js): reconoce el ticket, lo entrega, lo guarda y lo sube solo al volver
// la red. Solo queda «pendiente de comprobar» lo que no se puede reconocer (por ejemplo, un ticket sin la segunda firma).
// Un ticket de un producto que este puesto no sirve sale «NO VÁLIDO AQUÍ» y sigue valiendo en su sitio.
// Rápido en cola: la cámara no se apaga, varios tickets seguidos se suman en un «pedido» y
// funciona con pistola lectora USB/Bluetooth.
import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { leerToken } from "../qr/token";
import { useSonido, useCamaraQR, useLectorTeclado } from "../qr/lector";
import { Capa, FUENTE_APP } from "../Capa";
import { confirmar } from "../confirmar";
import { decidirSinConexion, unirDatos, sumarPorSubir, repartirSubida, claveUsado, guardarHuellaPin, probarPin } from "../multipuesto/sinConexion";
import { Icono } from "../iconos";
import { VIDRIO_CSS, vidrio } from "../vidrio";

const eur = (n) => (Number(n) || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const hora = (t) => { try { return new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const horaExacta = (t) => { try { return new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch { return ""; } };
const limpio = (t) => String(t || "").trim();
const cap = (t) => { const x = limpio(t); return x.charAt(0).toUpperCase() + x.slice(1); };
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\D/g, "").padEnd(32, "0").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, "$1-$2-$3-$4-$5"));
const dispositivo = () => { const u = navigator.userAgent || ""; return /iPad/.test(u) ? "iPad" : /iPhone/.test(u) ? "iPhone" : /Android/.test(u) ? (/Mobile/.test(u) ? "Android" : "Tablet Android") : "Navegador"; };
const conTiempo = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { red: true })), ms))]);
const leer = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? def; } catch { return def; } };
const guardar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };   // false = no cabe

// Lo que ve el puesto en cada caso (corto y claro)
function explicar(r) {
  switch (r.motivo) {
    case "no_aqui": return { t: "Ticket no válido aquí", d: `Es de ${limpio(r.nombre) || "otro producto"} y aquí no se sirve. El ticket sigue valiendo${r.aceptan?.length ? `: que lo canjee en ${r.aceptan.join(", ")}` : " en su puesto"}.` };
    case "ya_canjeado": return { t: "Ya canjeado", d: `${r.canjeado_en ? `Se entregó a las ${hora(r.canjeado_en)}${r.barra ? ` en ${r.barra}` : ""}. ` : ""}Es una copia: no entregues.` };
    case "anulado": return { t: "Ticket anulado", d: "Esa venta se anuló en caja. No entregues." };
    case "caducado": return { t: "Evento terminado", d: "Los tickets de este evento ya no valen." };
    case "prueba": return { t: "Ticket de prueba", d: "Se imprimió en modo prueba. No vale." };
    case "falso": return { t: "Ticket no válido", d: "No es un ticket de este evento o está manipulado. No entregues." };
    case "memoria": return { t: "No se puede guardar", d: "Este móvil no tiene espacio. Usa otro móvil del puesto o espera a tener internet. No entregues." };
    case "error": return { t: "No se ha podido comprobar", d: "Vuelve a escanearlo. Si sigue fallando, avisa a la organización." };
    default: return { t: "No es un ticket", d: "Ese código no es un ticket de TIXFAST. Prueba otra vez." };
  }
}
// Modo mostrador: lo ve el cliente → solo correcto / no válido, sin datos internos
function explicarCliente(r) {
  if (r.motivo === "no_aqui") return { t: "No válido aquí", d: r.aceptan?.length ? `Este ticket es para: ${r.aceptan.join(", ")}. Sigue siendo válido allí.` : "Este ticket es de otro puesto. Sigue siendo válido allí." };
  if (r.motivo === "ya_canjeado") return { t: "Ya utilizado", d: "Este ticket ya se ha canjeado." };
  return { t: "No válido", d: "Este ticket no se puede canjear. Consulta en caja." };
}

// Este móvil recuerda su vínculo con el puesto (un puesto por móvil). Lo pendiente y el historial van con él.
const K_SES = "tixfast_puesto_ses", K_PEND = "tixfast_puesto_pend", K_HIST = "tixfast_puesto_hist", K_MOST = "tixfast_puesto_mostrador";
// Para trabajar sin internet: lo descargado, los tickets ya usados, las copias detectadas al subir, la huella del PIN y el último panel
const K_DATOS = "tixfast_puesto_datos", K_USADOS = "tixfast_puesto_usados", K_COPIAS = "tixfast_puesto_copias", K_PIN = "tixfast_puesto_pin", K_PANEL = "tixfast_puesto_panel";
const SUBIDO = "tixfast-puesto-subido";
const NO_VINCULADO = "Este móvil ya no está vinculado al puesto. Pide a la organización un código de activación.";
const entregasPorSubir = () => leer(K_PEND, []).filter(x => x.entregado).length;
// Al cambiar de puesto se borra lo suyo, menos las entregas sin subir: esas se conservan hasta que suban
const limpiarPuesto = () => { guardar(K_PEND, leer(K_PEND, []).filter(x => x.entregado)); [K_HIST, K_MOST, K_DATOS, K_USADOS, K_COPIAS, K_PIN, K_PANEL].forEach(k => guardar(k, null)); };

// Sube las entregas hechas sin internet, en cualquier pantalla del móvil (también si está pidiendo el PIN)
let subiendoEntregas = false;
async function subirEntregas() {
  if (subiendoEntregas || !navigator.onLine) return;
  subiendoEntregas = true;
  try {
    for (const ses of [...new Set(leer(K_PEND, []).filter(x => x.entregado).map(x => x.ses))]) {
      for (;;) {
        const lote = leer(K_PEND, []).filter(x => x.entregado && x.ses === ses).slice(0, 50);
        if (!lote.length) break;
        const { data, error } = await conTiempo(supabase.rpc("puesto_subir", { p_sesion: ses, p_lista: lote.map(x => ({ id: x.id, hex: x.hex, t: x.t })) }), 15000);
        if (error) return;                                  // se queda todo en el móvil y se vuelve a intentar
        if (!data?.ok) {   // vínculo anterior caducado: si el móvil se ha vuelto a activar en el MISMO puesto, sube con el nuevo
          const ahora = leer(K_SES, null)?.sesion, id = leer(K_DATOS, null)?.id;
          if (data?.motivo === "sesion" && ahora && ahora !== ses && id) guardar(K_PEND, leer(K_PEND, []).map(x => x.entregado && x.ses === ses && x.de === id ? { ...x, ses: ahora } : x));
          break;
        }
        const { quedan, rechazadas } = repartirSubida(lote, data.resultados);
        const fuera = new Set(lote.filter(x => !quedan.includes(x)).map(x => x.id));
        if (rechazadas.length) guardar(K_COPIAS, [...rechazadas, ...leer(K_COPIAS, [])].slice(0, 200));
        guardar(K_PEND, leer(K_PEND, []).filter(x => !fuera.has(x.id)));
        window.dispatchEvent(new Event(SUBIDO));
        if (quedan.length) break;
      }
    }
  } catch {} finally { subiendoEntregas = false; }
}
const sesionGuardada = () => { const x = leer(K_SES, null); return x?.sesion && new Date(x.caduca_en) > new Date() ? x : null; };

export default function PaginaPuesto({ token }) {
  return <><style>{VIDRIO_CSS}</style><Puesto token={token} /></>;
}
function Puesto({ token }) {
  const activar = token === "activar";
  const [ses, setSes] = useState(() => activar ? null : sesionGuardada());
  const [fase, setFase] = useState(activar ? "activando" : sesionGuardada() ? "cargando" : "sin");   // activando · cargando · crear_pin · pin · dentro · sin
  const [aviso, setAviso] = useState(null);
  const [porSubir, setPorSubir] = useState(entregasPorSubir);
  useEffect(() => {
    subirEntregas();
    const t = setInterval(subirEntregas, 6000), ver = () => setPorSubir(entregasPorSubir());
    window.addEventListener("online", subirEntregas); window.addEventListener(SUBIDO, ver);
    try { navigator.storage?.persist?.().catch(() => {}); } catch {}   // que el navegador no borre lo guardado
    return () => { clearInterval(t); window.removeEventListener("online", subirEntregas); window.removeEventListener(SUBIDO, ver); };
  }, []);
  const vincular = (r) => {   // móvil recién activado
    const x = { sesion: r.sesion, caduca_en: r.caduca_en, desbloqueado_hasta: r.desbloqueado_hasta, puesto: r.puesto, color: r.color, evento: r.evento };
    limpiarPuesto();   // nada de un puesto anterior
    guardar(K_SES, x); setSes(x); setAviso(null);
    setFase(r.necesita_pin ? "crear_pin" : "dentro");
  };
  const salir = (msg) => { guardar(K_SES, null); limpiarPuesto(); setPorSubir(entregasPorSubir()); setSes(null); setFase("sin"); setAviso(msg || null); };
  const desbloqueado = (hasta) => { const x = { ...leer(K_SES, {}), desbloqueado_hasta: hasta }; guardar(K_SES, x); setSes(x); setFase("dentro"); };
  // Activar con el código de la organización
  useEffect(() => {
    if (!activar) return;
    const c = new URLSearchParams(window.location.search).get("c") || "";
    try { window.history.replaceState(null, "", "/p/sesion"); } catch {}   // el código no se queda en el historial
    (async () => {
      try {
        const { data, error } = await conTiempo(supabase.rpc("puesto_activar", { p_codigo: c, p_dispositivo: dispositivo() }), 10000);
        if (error) throw error;
        if (data?.ok) vincular(data);
        else { setFase("sin"); setAviso("Este código de activación ya se ha usado o ha caducado. Pide otro a la organización."); }
      } catch { setFase("sin"); setAviso(navigator.onLine ? "No se ha podido activar. Vuelve a escanear el QR." : "Sin conexión: para activar el móvil hace falta internet."); }
    })();
  }, []);
  // Móvil ya vinculado: ¿sigue valiendo? ¿le falta crear el PIN? ¿han pasado las 12 h?
  useEffect(() => {
    if (fase !== "cargando" || !ses) return;
    (async () => {
      try {
        const { data, error } = await conTiempo(supabase.rpc("puesto_estado", { p_sesion: ses.sesion }), 5000);
        if (error) throw error;
        if (!data?.ok) return salir(NO_VINCULADO);
        const x = { ...ses, puesto: data.puesto, color: data.color, evento: data.evento, desbloqueado_hasta: data.desbloqueado_hasta };
        guardar(K_SES, x); setSes(x);
        setFase(data.necesita_pin ? "crear_pin" : data.desbloqueado ? "dentro" : "pin");
      } catch {   // sin conexión: se abre si seguía desbloqueado
        setFase(ses.desbloqueado_hasta && new Date(ses.desbloqueado_hasta) > new Date() ? "dentro" : "pin");
      }
    })();
  }, [fase]);

  if (fase === "dentro" && ses) return <Escaner sesion={ses.sesion} info={ses} onSalir={salir} onBloqueada={() => setFase("pin")} />;
  if (fase === "crear_pin" && ses) return <CrearPin info={ses} onHecho={() => setFase("dentro")} onSalir={salir} />;
  if (fase === "pin" && ses) return <Pantalla><Cabecera info={ses} /><PinPad titulo="Escribe el PIN del puesto" sub="Por seguridad, cada 12 horas" onPin={(pin) => desbloquearConPin(ses.sesion, pin, desbloqueado, salir)} /></Pantalla>;
  if (fase === "activando" || fase === "cargando") return <Pantalla><div style={{ fontWeight: 680, fontSize: 18 }}>{fase === "activando" ? "Activando este móvil…" : "Abriendo…"}</div></Pantalla>;
  return <Pantalla><Medalla n="movil" /><div style={{ fontWeight: 740, fontSize: 20, marginTop: 8 }}>{aviso ? "No se ha podido entrar" : "Este móvil no está activado"}</div>
    <div style={{ color: "var(--muted)", marginTop: 8, maxWidth: 330, lineHeight: 1.45 }}>{aviso || "Escanea el QR de activación que te enseña la organización, o abre el enlace de activación que te han enviado."}</div>
    {porSubir > 0 && <div role="status" style={{ ...V.avisoCaja, marginTop: 18, maxWidth: 330 }}>{porSubir === 1 ? "Queda 1 entrega" : `Quedan ${porSubir} entregas`} por subir. Deja esta pantalla abierta con internet. Si no suben, pide a la organización que vuelva a activar este mismo puesto en este móvil.</div>}</Pantalla>;
}

// Sin internet se comprueba con la huella que guardó el móvil la última vez que se escribió bien. Devuelve
async function pinSinConexion(pin, alOk) {
  const { r, quedan, hasta, guardado } = await probarPin(leer(K_PIN, null), pin);
  if (r === "sin_datos") return "Sin conexión: en este móvil todavía no se ha escrito el PIN, y la primera vez hace falta internet.";
  guardar(K_PIN, guardado);
  if (r === "bloqueado") return `Demasiados intentos. Espera hasta las ${hora(hasta)}.`;
  if (r === "pin") return `PIN incorrecto. ${quedan === 1 ? "Queda 1 intento" : `Quedan ${quedan} intentos`}.`;
  const tope = leer(K_SES, {}).caduca_en, en12 = Date.now() + 12 * 3600000;
  alOk(new Date(Math.min(en12, tope ? new Date(tope).getTime() : en12)).toISOString());
  return null;
}
// PIN del puesto → desbloquea 12 h. Devuelve el mensaje de error (o null si ha ido bien)
async function desbloquearConPin(sesion, pin, alOk, salir) {
  try {
    const { data, error } = await conTiempo(supabase.rpc("puesto_desbloquear", { p_sesion: sesion, p_pin: pin }), 10000);
    if (error) throw error;
    if (data?.ok) { guardarHuellaPin(pin).then(h => guardar(K_PIN, h)).catch(() => {}); alOk(data.desbloqueado_hasta); return null; }
    if (data?.motivo === "sesion") { salir(NO_VINCULADO); return null; }
    return data?.motivo === "pin" ? `PIN incorrecto. Te quedan ${data.quedan} ${data.quedan === 1 ? "intento" : "intentos"}.`
      : data?.motivo === "bloqueado" ? `Demasiados intentos. Espera 15 minutos${data.hasta ? ` (hasta las ${hora(data.hasta)})` : ""} o pide ayuda a la organización.`
      : "No se ha podido comprobar el PIN.";
  } catch (e) {
    if (e?.code) return "No se ha podido comprobar. Inténtalo otra vez.";
    return pinSinConexion(pin, alOk).catch(() => "No se ha podido comprobar. Inténtalo otra vez.");
  }
}

/* ---------- Crear el PIN del puesto (la primera vez) ---------- */
function CrearPin({ info, onHecho, onSalir }) {
  const [primero, setPrimero] = useState(null);
  return (<Pantalla>
    <Cabecera info={info} />
    {!primero
      ? <PinPad key="a" titulo="Crea el PIN de tu puesto" sub="6 cifras. Lo pedirá cada 12 horas y para salir del modo mostrador. No uses 123456 ni números repetidos." onPin={async (p) => {
          if (/^(\d)\1{5}$/.test(p) || ["123456", "654321", "012345"].includes(p)) return "Ese PIN es muy fácil. Elige otro.";
          setPrimero(p); return null; }} />
      : <PinPad key="b" titulo="Repite el PIN" sub="Para comprobar que es correcto" onPin={async (p) => {
          if (p !== primero) { setPrimero(null); return "No coinciden. Empieza otra vez."; }
          try {
            const { data, error } = await conTiempo(supabase.rpc("puesto_crear_pin", { p_sesion: info.sesion, p_pin: p }), 10000);
            if (error) throw error;
            if (data?.ok) guardarHuellaPin(p).then(h => guardar(K_PIN, h)).catch(() => {});
            if (data?.ok || data?.motivo === "ya_tiene") { onHecho(); return null; }
            if (data?.motivo === "sesion") { onSalir("Este móvil ya no está vinculado al puesto."); return null; }
            setPrimero(null); return data?.motivo === "pin_debil" ? "Ese PIN es muy fácil. Elige otro." : "No se ha podido guardar el PIN. Empieza otra vez.";
          } catch { return "Sin conexión: hace falta internet para guardar el PIN."; }
        }} />}
  </Pantalla>);
}

const Cabecera = ({ info }) => <>
  <div style={{ width: 12, height: 12, borderRadius: 12, background: info?.color || "var(--accent)", margin: "0 auto 8px" }} />
  <div style={{ fontWeight: 740, fontSize: 24 }}>{info?.puesto || "Puesto"}</div>
  <div style={{ color: "var(--muted)", marginTop: 2 }}>{info?.evento || ""}</div>
</>;

// Teclado de 6 cifras. onPin(pin) devuelve un mensaje de error o null
function PinPad({ titulo, sub, onPin, compacto = false }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const pulsar = async (d) => {
    if (busy) return;
    const n = (pin + d).slice(0, 6); setPin(n); setMsg(null);
    if (n.length < 6) return;
    setBusy(true);
    const e = await onPin(n);
    setBusy(false); setPin("");
    if (e) setMsg(e);
  };
  return (<div style={{ marginTop: compacto ? 0 : 22 }}>
    <div style={{ fontWeight: 740, fontSize: 18 }}>{titulo}</div>
    {sub && <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 4, maxWidth: 320, marginInline: "auto", lineHeight: 1.4 }}>{sub}</div>}
    <div aria-live="polite" aria-label={`${pin.length} de 6 cifras`} style={{ display: "flex", gap: 12, justifyContent: "center", margin: "14px 0 6px" }}>
      {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ width: 16, height: 16, borderRadius: 16, background: i < pin.length ? "#fff" : "transparent", border: "2px solid rgba(255,255,255,.6)" }} />)}
    </div>
    <div role="status" style={{ minHeight: 40, color: "var(--red)", fontWeight: 640, fontSize: 14, maxWidth: 320, margin: "0 auto", lineHeight: 1.35 }}>{busy ? <span style={{ color: "var(--muted)" }}>Comprobando…</span> : msg}</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 76px)", gap: 12, justifyContent: "center", marginTop: 4 }}>
      {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "←"].map((d, i) => d === "" ? <span key={i} /> :
        <button key={i} disabled={busy} onClick={() => d === "←" ? setPin(pin.slice(0, -1)) : pulsar(d)} aria-label={d === "←" ? "Borrar" : d}
          style={{ height: 66, borderRadius: 24, border: "1px solid var(--line)", background: "var(--surface2)", boxShadow: "var(--sombra)", color: "var(--text)", fontSize: 26, fontWeight: 640, cursor: "pointer", fontFamily: "inherit", display: "grid", placeItems: "center" }}>{d === "←" ? <Icono n="atras" s={24} /> : d}</button>)}
    </div>
  </div>);
}
const Medalla = ({ n, c = "var(--accent)" }) => <div aria-hidden="true" style={{ width: 68, height: 68, margin: "0 auto 16px", borderRadius: 24, display: "grid", placeItems: "center", color: c, background: `color-mix(in srgb, ${c} 15%, transparent)`, border: `1px solid color-mix(in srgb, ${c} 32%, transparent)` }}><Icono n={n} s={31} /></div>;
const Pantalla = ({ children }) => <div style={{ minHeight: "100dvh", background: "var(--fondo)", color: "var(--text)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "24px 16px", boxSizing: "border-box", fontFamily: FUENTE_APP }}>
  <img src="/brand/tixfast_isotipo_app.svg" alt="TIXFAST" width="40" height="40" style={{ marginBottom: 14 }} />{children}</div>;

/* ---------- Escanear ---------- */
function Escaner({ sesion, info, onSalir, onBloqueada }) {
  const kPend = K_PEND, kHist = K_HIST;
  const portada = info;
  const snd = useSonido();
  const procesarRef = useRef(null);
  const cam = useCamaraQR((t) => procesarRef.current?.(t), { alArrancar: () => snd.activar(), mantenerEncendida: true, claveCamara: "tixfast_puesto_camara" });
  useLectorTeclado((t) => procesarRef.current?.(t));   // pistola lectora USB/Bluetooth
  const [panelSrv, setPanel] = useState(() => leer(K_PANEL, null));   // lo último que dijo el servidor de este puesto
  const [res, setRes] = useState(null);
  const [comprobando, setComprobando] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [pend, setPend] = useState(() => leer(kPend, []));
  const [hist, setHist] = useState(() => leer(kHist, []));
  const [datos, setDatos] = useState(() => leer(K_DATOS, null));   // lo descargado para trabajar sin internet
  const [copias, setCopias] = useState(() => leer(K_COPIAS, []));
  const datosRef = useRef(datos), usados = useRef(null), sinRed = useRef(0);
  if (!usados.current) usados.current = new Map(leer(K_USADOS, []));
  const usarTicket = (tk, t = Date.now()) => { usados.current.set(claveUsado(tk), t); return guardar(K_USADOS, [...usados.current]); };
  const descargar = async () => {
    if (!navigator.onLine) return;
    try {
      const previo = datosRef.current;
      const { data, error } = await conTiempo(supabase.rpc("puesto_sin_conexion", { p_sesion: sesion, p_desde: previo?.ahora || null }), 15000);
      if (error || !data?.ok) return;
      if (previo && previo.id !== data.id) usados.current.clear();
      let nuevos = 0;
      (data.usados || []).forEach(k => { if (!usados.current.has(k)) { usados.current.set(k, 0); nuevos++; } });
      const cabe = !nuevos || guardar(K_USADOS, [...usados.current]);
      const d = unirDatos(previo, data);
      if (!cabe) d.ahora = previo?.ahora || null;   // no se ha podido guardar la lista: la próxima vez se vuelve a pedir
      guardar(K_DATOS, d); datosRef.current = d; setDatos(d);
    } catch {}
  };
  const [verVentas, setVerVentas] = useState(false);
  // Modo mostrador: de cara al público. Solo «correcto / no válido»; para salir, el PIN del puesto
  const [mostrador, setMostrador] = useState(() => !!leer(K_MOST, false));
  const [salirMostrador, setSalirMostrador] = useState(false);
  // Mientras hay una pregunta en pantalla no se canjea nada, aunque la cámara siga encendida
  const preguntando = useRef(false);
  const preguntarSi = async (t) => { preguntando.current = true; try { return await confirmar(t); } finally { preguntando.current = false; } };
  const entrarMostrador = async () => {
    if (!await preguntarSi("¿Poner el modo mostrador? El móvil mirará a la cola y solo dirá si el ticket es correcto o no. Para salir hará falta el PIN del puesto.")) return;
    setVerVentas(false); setPedido(null); guardar(K_MOST, true); setMostrador(true);
    if (cam.camara !== "user") await cam.cambiarCamara();   // cámara delantera
    if (!cam.empezado) cam.arrancar();
  };
  const dejarMostrador = async () => { guardar(K_MOST, null); setMostrador(false); setSalirMostrador(false); if (cam.camara === "user") await cam.cambiarCamara(); };
  // Pedido: los tickets escaneados seguidos se suman (el cliente da 3 tickets → «3 × Hamburguesa»)
  const [pedido, setPedido] = useState(null);       // { items: { nombre: n }, total, t }
  const timerPedido = useRef(null);
  const sumarPedido = (nombre, n = 1) => {
    setPedido(p => { const items = { ...(p?.items || {}) }; const k = limpio(nombre) || "Producto"; items[k] = (items[k] || 0) + n; return { items, total: (p?.total || 0) + n, t: Date.now() }; });
    clearTimeout(timerPedido.current);
    timerPedido.current = setTimeout(() => setPedido(null), 20000);   // 20 s sin escanear → pedido nuevo
  };
  const cerrarPedido = () => { clearTimeout(timerPedido.current); setPedido(null); };
  const ocupado = useRef(false), recientes = useRef({}), timerRes = useRef(null), subiendo = useRef(false);

  const cargarPanel = async () => {
    try {
      const { data, error } = await conTiempo(supabase.rpc("puesto_panel", { p_sesion: sesion, p_limite: 500 }), 10000);
      if (error) return;
      if (data && !data.ok && data.motivo === "sesion") return onSalir(NO_VINCULADO);
      if (data && !data.ok && data.motivo === "bloqueada") return onBloqueada();   // pasaron las 12 h: pide el PIN
      if (data?.ok) { sinRed.current = 0; setOnline(true); setPanel(data); guardar(K_PANEL, { ...data, historial: (data.historial || []).slice(0, 60) }); }
    } catch {}
  };
  // Tras un canje, el panel (resumen y facturación) se actualiza como mucho una vez cada 8 s:
  // con la cola a tope, recalcularlo en cada ticket era lo que más cargaba al servidor desde un puesto.
  // El pedido en curso («3 × Hamburguesa») se cuenta en el propio móvil, así que no se nota.
  const panelTimer = useRef(null), panelUltimo = useRef(0);
  const panelPronto = () => {
    if (panelTimer.current) return;
    const espera = Math.max(0, 8000 - (Date.now() - panelUltimo.current));
    panelTimer.current = setTimeout(() => { panelTimer.current = null; panelUltimo.current = Date.now(); cargarPanel(); }, espera);
  };
  useEffect(() => () => clearTimeout(panelTimer.current), []);
  useEffect(() => {
    cargarPanel(); descargar();
    const on = () => { sinRed.current = 0; setOnline(true); descargar(); }, off = () => setOnline(false);
    const subido = () => { setPend(leer(kPend, [])); setCopias(leer(K_COPIAS, [])); cargarPanel(); };
    window.addEventListener(SUBIDO, subido);
    const td = setInterval(descargar, 45000);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    const t = setInterval(() => { if (document.visibilityState === "visible") cargarPanel(); }, 20000);
    return () => { clearInterval(t); clearInterval(td); window.removeEventListener(SUBIDO, subido); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const apuntar = (r) => { const h = [{ tipo: r.tipo, t: Date.now(), titulo: r.tipo === "ok" ? limpio(r.nombre) || "Entregado" : r.tipo === "pend" ? "Pendiente de comprobar" : explicar(r).t }, ...leer(kHist, [])].slice(0, 60); guardar(kHist, h); setHist(h); };
  const mostrar = (r) => {
    setRes(r); apuntar(r);
    if (r.tipo === "ok") snd.bien(); else if (r.tipo === "pend") snd.aviso(); else snd.mal();
    clearTimeout(timerRes.current);
    timerRes.current = setTimeout(() => setRes(null), r.tipo === "ok" ? 900 : r.tipo === "pend" ? 4000 : 3500);   // verde breve: se sigue con el siguiente
  };
  const ponerPend = (q) => { const ok = guardar(kPend, q); if (ok) setPend(q); return ok; };

  // Pregunta al servidor. Devuelve el resultado, o null si no hay conexión (queda pendiente)
  const preguntar = async (hex, id, ms = 6000) => {
    try {
      const { data, error } = await conTiempo(supabase.rpc("puesto_canjear", { p_sesion: sesion, p_datos: hex, p_canje_id: id }), ms);
      if (error) { if (!error.code || /fetch|network/i.test(error.message || "")) return null; return { ok: false, motivo: "error" }; }
      return data;
    } catch { return null; }
  };
  const tratar = (r) => {
    if (r?.motivo === "sesion") { onSalir(NO_VINCULADO); return null; }
    if (r?.motivo === "bloqueada") { onBloqueada(); return null; }
    if (r?.ok) { if (!r.repetido) sumarPedido(r.nombre, r.unidades || 1); panelPronto(); return { ...r, tipo: "ok" }; }
    return { ...r, tipo: "mal" };
  };

  const procesar = async (texto) => {
    if (ocupado.current || preguntando.current || (verVentas && !mostrador) || salirMostrador) return;
    const ahora = Date.now();
    const tk = leerToken(texto);
    const clave = tk ? tk.clave : texto;
    const visto = recientes.current[clave]; recientes.current[clave] = ahora;
    if (visto && ahora - visto < 2500) return;   // el mismo ticket sigue delante de la cámara
    if (!tk) { mostrar({ tipo: "mal", motivo: "ilegible" }); return; }
    if (leer(kPend, []).some(p => !p.entregado && p.clave === tk.clave)) { mostrar({ tipo: "pend", repetido: true }); return; }
    ocupado.current = true;
    const lento = setTimeout(() => setComprobando(true), 250);
    try {
      const id = nuevoId();
      const local = decidirSinConexion({ tk, datos: datosRef.current, usados: usados.current });
      // Con internet manda el servidor. Si tarda más de 2,5 s y el móvil puede decidir, decide él; y durante
      // 20 s ya no se espera a una red que no contesta (wifi «conectado» sin internet).
      const probar = navigator.onLine && (!local || Date.now() > sinRed.current);
      const r = probar ? await preguntar(tk.hex, id, local ? 2500 : 6000) : null;
      if (probar) { sinRed.current = r === null ? Date.now() + 20000 : 0; setOnline(r !== null); }
      if (r === null && local) {
        if (!local.ok) { mostrar({ ...local, tipo: "mal" }); return; }
        // Primero se guarda la entrega y solo entonces se da por buena: así no se pierde aunque se cierre el móvil
        if (ponerPend([...leer(kPend, []), { id, hex: tk.hex, clave: tk.clave, t: Date.now(), entregado: true, ses: sesion, de: datosRef.current.id, nombre: local.nombre, unidades: local.unidades, neto: local.neto, valor: local.valor }])) {
          usarTicket(tk); sumarPedido(local.nombre, local.unidades); mostrar({ ...local, tipo: "ok" });
        } else mostrar({ tipo: "mal", motivo: "memoria" });
        return;
      }
      if (r?.ok) usarTicket(tk); else if (r?.motivo === "ya_canjeado") usarTicket(tk, r.canjeado_en ? new Date(r.canjeado_en).getTime() : 0);
      if (r === null || r?.motivo === "bloqueada") {   // sin respuesta (o falta el PIN): NO se entrega; se comprueba solo después
        ponerPend([...leer(kPend, []), { id, hex: tk.hex, clave: tk.clave, t: Date.now() }]);
        if (r?.motivo === "bloqueada") { onBloqueada(); return; }
        mostrar({ tipo: "pend" });
        return;
      }
      const x = tratar(r); if (x) mostrar(x);
    } finally { clearTimeout(lento); setComprobando(false); setTimeout(() => { ocupado.current = false; }, 300); }
  };
  procesarRef.current = procesar;

  // Pendientes: se comprueban solos en cuanto hay conexión (con el MISMO id: nunca cuentan dos veces)
  useEffect(() => {
    const ciclo = async () => {
      if (subiendo.current || !navigator.onLine) return;
      const q = leer(kPend, []).filter(x => !x.entregado); if (!q.length) return;
      subiendo.current = true;
      try {
        for (const it of q) {
          const r = await preguntar(it.hex, it.id);
          if (r === null) break;
          if (r?.motivo === "bloqueada" || r?.motivo === "sesion") { tratar(r); break; }
          ponerPend(leer(kPend, []).filter(x => x.id !== it.id));
          const x = tratar(r);
          if (x) mostrar({ ...x, comprobado: true });
          await new Promise(ok => setTimeout(ok, 1800));   // que se vea cada resultado
        }
      } finally { subiendo.current = false; }
    };
    ciclo();
    const t = setInterval(ciclo, 4000);
    window.addEventListener("online", ciclo);
    return () => { clearInterval(t); window.removeEventListener("online", ciclo); };
  }, []);

  const porComprobar = pend.filter(p => !p.entregado), porSubir = pend.length - porComprobar.length;
  const panel = sumarPorSubir(panelSrv, pend);
  const preparado = !!datos?.clave;
  const totalUds = (panel?.resumen || []).reduce((a, x) => a + (x.unidades || 0), 0);
  const totalNeto = (panel?.resumen || []).reduce((a, x) => a + Number(x.neto || 0), 0);
  const color = panel?.puesto?.color || portada?.color || "var(--accent)";
  const exp = res && res.tipo === "mal" ? (mostrador ? explicarCliente(res) : explicar(res)) : null;
  const fondo = res ? (res.tipo === "ok" ? "rgba(15,157,99,.94)" : res.tipo === "pend" ? "rgba(36,52,92,.97)" : "rgba(198,40,40,.96)") : null;

  return (
    <div style={V.wrap}>
      {mostrador ? <header style={{ ...V.top, borderTop: `4px solid ${color}` }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 740, fontSize: 18, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{panel?.puesto?.nombre || portada?.puesto || "Puesto"}</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Acerca tu ticket a la pantalla</div>
        </div>
        {!online && <span style={{ ...V.pill, background: "rgba(255,180,0,.2)", color: "var(--amber)" }}>Sin conexión</span>}
        <button onClick={() => setSalirMostrador(true)} aria-label="Salir del modo mostrador (pide el PIN)" style={{ ...V.btnTop, display: "flex", alignItems: "center", gap: 6, padding: "0 14px", fontSize: 14.5 }}><Icono n="candado" s={16} />Salir</button>
      </header> : <header style={{ ...V.top, borderTop: `4px solid ${color}` }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 740, fontSize: 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{panel?.puesto?.nombre || portada?.puesto || "Puesto"}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{panel?.evento?.nombre || portada?.evento || ""}</div>
        </div>
        {(() => { const c = online && !pend.length ? "var(--green)" : online || preparado ? "var(--amber)" : "var(--red)";
          return <span role="status" style={{ ...V.pill, background: `color-mix(in srgb, ${c} 17%, transparent)`, color: c }}><span style={{ width: 8, height: 8, borderRadius: 8, background: c }} />
            {!online ? `Sin conexión${porSubir ? `, ${porSubir}` : ""}` : porComprobar.length ? `${porComprobar.length} por comprobar` : porSubir ? `Subiendo ${porSubir}` : "En línea"}</span>; })()}
        <button onClick={() => { snd.activar(); snd.alternarMudo(); }} aria-pressed={snd.mudo} aria-label={snd.mudo ? "Activar el sonido" : "Silenciar"} style={{ ...V.btnTop, ...(snd.mudo ? { color: "var(--red)", borderColor: "rgba(255,77,77,.6)" } : {}) }}><span style={{ position: "relative", display: "grid", placeItems: "center" }}><Icono n="altavoz" s={20} />{snd.mudo && <span style={{ position: "absolute", width: 26, height: 2.5, borderRadius: 2, background: "currentColor", transform: "rotate(-45deg)" }} />}</span></button>
      </header>}
      {!mostrador && !snd.mudo && !snd.listo && <button onClick={snd.probar} style={V.avisoSonido}><Icono n="altavoz" s={17} />Toca para activar el sonido</button>}

      {!mostrador && !online && preparado && cam.empezado && <div role="status" style={V.bandaSin}><b>Sin internet, sigue entregando.</b> Quédate con cada ticket{porSubir ? `. Guardadas en este móvil: ${porSubir}` : ""}.</div>}
      {!mostrador && porComprobar.length > 0 && <div role="alert" style={V.bandaPend}>{porComprobar.length === 1 ? "1 ticket pendiente" : `${porComprobar.length} tickets pendientes`} de comprobar: <b>{porComprobar.length === 1 ? "no lo entregues" : "no los entregues"} todavía</b>. {porComprobar.length === 1 ? "Se comprueba solo" : "Se comprueban solos"} al volver internet.</div>}

      <div style={V.cam}>
        <video ref={cam.video} muted playsInline style={{ ...V.video, transform: cam.camara === "user" ? "scaleX(-1)" : "none" }} />
        {!cam.empezado && <div style={V.centro}>
          <Medalla n="camara" />
          <div style={{ fontWeight: 680, fontSize: 20, marginBottom: 6 }}>Escanea el QR de cada ticket</div>
          {mostrador ? <div style={{ height: 14 }} /> : <>
            <div style={{ width: "100%", maxWidth: 320, display: "grid", gap: 9, margin: "12px auto 18px", textAlign: "left" }}>
              {[["var(--green)", "Verde", "entrega el producto"], ["var(--red)", "Rojo", "no entregues"], ["#60a5fa", "Azul", "espera, falta comprobarlo"]].map(([c, t, d]) => <div key={t} style={{ display: "flex", alignItems: "center", gap: 11, fontSize: 15 }}><span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 7, background: c, flexShrink: 0 }} /><span><b style={{ fontWeight: 680 }}>{t}</b>: {d}</span></div>)}
            </div>
            {panel?.acepta?.length ? <div style={{ fontSize: 14.5, color: "var(--muted)", maxWidth: 320, marginBottom: 20, lineHeight: 1.45 }}>Este puesto entrega <b style={{ color: "var(--text)", fontWeight: 640 }}>{panel.acepta.map(cap).join(", ")}</b></div> : null}
            <Preparado si={preparado} style={{ marginBottom: 18 }} /></>}
          <button onClick={cam.arrancar} style={{ ...V.btnGrande, width: "100%", maxWidth: 320 }}>Empezar a escanear</button>
          {!mostrador && <button onClick={entrarMostrador} style={{ ...V.btn, width: "100%", maxWidth: 320, marginTop: 10 }}>Modo mostrador</button>}
        </div>}
        {cam.empezado && cam.camErr && <div style={V.centro}>
          <Medalla n="aviso" c="var(--amber)" />
          <div style={{ fontWeight: 680, fontSize: 18, marginBottom: 6 }}>{cam.camErr === "permiso" ? "Falta el permiso de la cámara" : "No se pudo abrir la cámara"}</div>
          <div style={{ fontSize: 13.5, color: "var(--muted)", maxWidth: 340, margin: "0 auto 18px", lineHeight: 1.45 }}>{cam.camErr === "permiso" ? "Permite la cámara para esta web. En iPhone: Ajustes › Safari › Cámara › Permitir." : "Ábrelo en Chrome (Android) o Safari (iPhone)."}</div>
          <button onClick={cam.arrancar} style={V.btnGrande}>Reintentar</button>
        </div>}
        {cam.empezado && !cam.camErr && <><div style={V.marco} /><div style={V.pista}>Acerca el QR del ticket al recuadro</div>
          {!mostrador && !res && <div style={V.sobreCam}><button onClick={entrarMostrador} style={V.btnCam}>Modo mostrador</button><button onClick={cam.cambiarCamara} aria-label={cam.camara === "user" ? "Usar la cámara trasera" : "Usar la cámara delantera"} style={{ ...V.btnCam, width: 48, padding: 0 }}><Icono n="recargar" s={20} /></button></div>}</>}
        {!mostrador && pedido && <div role="status" aria-live="polite" style={V.pedido}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 680, opacity: .8 }}>Entrega este pedido</div>
            <div style={{ fontSize: 20, fontWeight: 740, lineHeight: 1.2 }}>{Object.entries(pedido.items).map(([n, c]) => `${c} × ${n}`).join(", ")}</div>
          </div>
          <button onClick={cerrarPedido} style={V.btnListo}>Listo</button>
        </div>}
        {comprobando && !res && <div style={V.comprobando} role="status">Comprobando…</div>}
        {res && <button onClick={() => { clearTimeout(timerRes.current); setRes(null); }} style={{ ...V.res, background: fondo }} aria-live="assertive">
          {res.tipo === "ok" && <>
            {res.comprobado && <div style={V.etq}>Comprobado al volver la conexión</div>}
            <div style={{ fontSize: mostrador ? 30 : 20, fontWeight: 740, marginTop: 8 }}>{mostrador ? "Correcto" : "Entrega"}</div>
            <div style={{ fontSize: (n => n <= 7 ? 60 : n <= 10 ? 48 : n <= 14 ? 40 : 32)(limpio(res.nombre).length), fontWeight: 740, lineHeight: 1.05, margin: "8px 0", overflowWrap: "break-word", maxWidth: "100%" }}>{limpio(res.nombre) || "1 unidad"}</div>
            {res.unidades > 1 && <div style={{ fontSize: 30, fontWeight: 740 }}>× {res.unidades}</div>}
            {!mostrador && res.sinConexion && <div style={{ ...V.etq, marginBottom: 6 }}>Sin internet: quédate con el ticket</div>}
            {!mostrador && pedido?.total > 1 && <div style={V.etq}>Pedido: {pedido.total} en total</div>}
          </>}
          {res.tipo === "pend" && <>
            <Icono n="reloj" s={52} />
            {mostrador ? <>
              <div style={{ fontSize: 30, fontWeight: 740, lineHeight: 1.1, margin: "8px 0" }}>Un momento</div>
              <div style={{ fontSize: 17, fontWeight: 600, maxWidth: 420, lineHeight: 1.4 }}>Estamos comprobando tu ticket. Espera un momento, por favor.</div>
            </> : <>
              <div style={{ fontSize: 30, fontWeight: 740, lineHeight: 1.1, margin: "8px 0" }}>No entregues todavía</div>
              <div style={{ fontSize: 17, fontWeight: 600, maxWidth: 420, lineHeight: 1.4 }}>{res.repetido ? "Este ticket ya está esperando a comprobarse." : "Este ticket no se puede comprobar sin internet. Se comprobará solo al volver la red. Pide al cliente que espere."}</div>
            </>}
          </>}
          {res.tipo === "mal" && <>
            {res.comprobado && <div style={V.etq}>Comprobado al volver la conexión</div>}
            <div style={{ fontSize: 38, fontWeight: 740, lineHeight: 1.05, margin: "8px 0 12px" }}>{exp.t}</div>
            <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4, maxWidth: 440 }}>{exp.d}</div>
          </>}
          {!mostrador && <div style={{ position: "absolute", bottom: 18, left: 0, right: 0, fontSize: 14, fontWeight: 640, opacity: .85 }}>Escanea el siguiente: la cámara sigue activa</div>}
        </button>}
      </div>

      {mostrador && salirMostrador && <Capa><div style={V.hojaWrap}>
        <div role="dialog" aria-modal="true" aria-label="Salir del modo mostrador" style={{ ...V.hoja, padding: "18px 12px calc(16px + env(safe-area-inset-bottom))", textAlign: "center" }}>
          <PinPad compacto titulo="PIN del puesto para salir" sub="Solo el personal del puesto" onPin={(pin) => desbloquearConPin(sesion, pin, () => dejarMostrador(), onSalir)} />
          <button onClick={() => setSalirMostrador(false)} style={{ ...V.btn, width: "100%", marginTop: 14 }}>Cancelar</button>
        </div>
      </div></Capa>}
      {!mostrador && <div style={V.pie}>
        <button onClick={() => { setVerVentas(true); cargarPanel(); }} style={V.resumen}>
          <span style={{ textAlign: "left" }}><span style={{ display: "block", fontSize: 12, color: "var(--muted)", fontWeight: 640 }}>Entregadas</span><b style={{ fontSize: 24 }}>{panel ? totalUds : "…"}</b></span>
          <span style={{ textAlign: "right" }}><span style={{ display: "block", fontSize: 12, color: "var(--muted)", fontWeight: 640 }}>Tu facturación</span><b style={{ fontSize: 24, color: "var(--green)" }}>{panel ? eur(totalNeto) : "…"}</b></span>
          <span aria-hidden="true" style={{ fontSize: 13, color: "var(--muted)" }}><Icono n="flecha" s={18} /></span>
        </button>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", marginTop: 8, paddingBottom: 2 }}>
          {hist.slice(0, 10).map((h, i) => <div key={i} style={{ ...V.chip, borderColor: h.tipo === "ok" ? "rgba(34,211,166,.5)" : h.tipo === "pend" ? "rgba(96,165,250,.6)" : "rgba(255,77,77,.55)" }}>
            <span style={{ whiteSpace: "nowrap", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis" }}>{h.titulo}</span><span style={{ opacity: .6 }}>{hora(h.t)}</span></div>)}
        </div>
      </div>}

      {!mostrador && verVentas && <Ventas panel={panel} preparado={preparado} porSubir={porSubir} copias={copias} onCerrar={() => setVerVentas(false)} onSalir={async () => {
        if (entregasPorSubir()) { subirEntregas(); await preguntarSi("¿Seguir escaneando? Todavía hay entregas por subir. Este móvil se podrá desvincular cuando suban. Hace falta internet."); return; }
        if (!await preguntarSi("¿Desvincular este móvil del puesto? Para volver a usarlo hará falta un código de activación de la organización.")) return;
        try { await supabase.rpc("puesto_salir", { p_sesion: sesion }); } catch {}
        onSalir(null);
      }} />}
    </div>
  );
}

const Preparado = ({ si, style }) => <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, color: si ? "var(--green)" : "var(--amber)", ...style }}><Icono n={si ? "check" : "reloj"} s={17} />{si ? "Preparado para funcionar sin internet" : "Preparando el modo sin internet…"}</div>;

function Ventas({ panel, preparado, porSubir = 0, copias = [], onCerrar, onSalir }) {
  const res = panel?.resumen || [];
  const neto = res.reduce((a, x) => a + Number(x.neto || 0), 0), valor = res.reduce((a, x) => a + Number(x.valor || 0), 0);
  return (<Capa><div style={V.hojaWrap} onClick={onCerrar}>
    <div role="dialog" aria-modal="true" aria-label="Mis ventas" onClick={e => e.stopPropagation()} style={V.hoja}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 16px 10px" }}>
        <div style={{ flex: 1 }}><div style={{ fontWeight: 740, fontSize: 19 }}>Mis ventas</div><div style={{ fontSize: 12.5, color: "var(--muted)" }}>Con la comisión de la organización ya descontada</div></div>
        <button onClick={onCerrar} style={V.btnTop} aria-label="Cerrar"><Icono n="cerrar" s={17} /></button>
      </div>
      <div data-scroll style={{ flex: 1, overflow: "auto", overscrollBehavior: "contain", padding: "0 16px 12px" }}>
        {!panel && <div style={{ color: "var(--muted)" }}>Cargando…</div>}
        {panel && <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div style={V.tile}><div style={V.tileT}>Entregadas</div><b style={{ fontSize: 26 }}>{res.reduce((a, x) => a + x.unidades, 0)}</b></div>
            <div style={V.tile}><div style={V.tileT}>Tu facturación</div><b style={{ fontSize: 26, color: "var(--green)" }}>{eur(neto)}</b><div style={{ fontSize: 11.5, color: "var(--muted)" }}>de {eur(valor)} entregados</div></div>
          </div>
          <Preparado si={preparado} style={{ marginTop: 12 }} />
          {porSubir > 0 && <div role="status" style={{ ...V.avisoCaja, marginTop: 10 }}>{porSubir === 1 ? "1 entrega" : `${porSubir} entregas`} sin subir todavía. Ya {porSubir === 1 ? "está sumada" : "están sumadas"} aquí. No borres los datos del navegador hasta que {porSubir === 1 ? "suba" : "suban"}.</div>}
          {copias.length > 0 && <div style={{ ...V.avisoCaja, marginTop: 10 }}><b style={{ color: "var(--text)" }}>{copias.length === 1 ? "1 entrega sin internet no cuenta" : `${copias.length} entregas sin internet no cuentan`}</b>
            {copias.slice(0, 5).map(c => <span key={c.id} style={{ display: "block", marginTop: 4 }}>{hora(c.t)} {limpio(c.nombre)}: {c.motivo === "ya_canjeado" ? "ya se había canjeado" : explicar(c).t.toLowerCase()}</span>)}</div>}
          <div style={{ fontWeight: 680, margin: "16px 0 6px" }}>Por producto</div>
          {!res.length && <div style={{ color: "var(--muted)", fontSize: 14 }}>Aún no has entregado nada.</div>}
          {res.map((x, i) => <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <span style={{ flex: 1, minWidth: 0 }}><b>{limpio(x.nombre)}</b><span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>{x.unidades} {x.unidades === 1 ? "unidad" : "unidades"}</span></span>
            <b style={{ color: "var(--green)" }}>{eur(x.neto)}</b></div>)}
          <div style={{ fontWeight: 680, margin: "16px 0 6px" }}>Historial</div>
          {(panel.historial || []).map((h, i) => <div key={i} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--line)", fontSize: 14 }}>
            <span style={{ color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>{horaExacta(h.t)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{limpio(h.nombre)}{h.unidades > 1 ? ` ×${h.unidades}` : ""}{h.porSubir && <span style={{ color: "var(--amber)" }}> por subir</span>}</span>
            <span style={{ fontWeight: 680 }}>{eur(h.neto)}</span></div>)}
          {panel.rechazos > 0 && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 10 }}>{panel.rechazos} {panel.rechazos === 1 ? "ticket rechazado" : "tickets rechazados"} (no cuentan).</div>}
        </>}
      </div>
      <div style={{ padding: "10px 16px calc(12px + env(safe-area-inset-bottom))", borderTop: "1px solid var(--line)", display: "flex", gap: 8 }}>
        <button onClick={onSalir} style={{ ...V.btn, flex: 1, color: "var(--red)" }}>Desvincular</button>
        <button onClick={onCerrar} style={{ ...V.btnGrande, flex: 2, padding: "0 14px" }}>Seguir escaneando</button>
      </div>
    </div>
  </div></Capa>);
}

const V = {
  wrap: { position: "fixed", inset: 0, background: "var(--fondo)", color: "var(--text)", display: "flex", flexDirection: "column", fontFamily: FUENTE_APP },
  top: { display: "flex", alignItems: "center", gap: 8, padding: "calc(10px + env(safe-area-inset-top)) 14px 10px", background: "var(--barra)", ...vidrio, borderBottom: "1px solid var(--line)" },
  pill: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 640, padding: "7px 12px", borderRadius: 20, whiteSpace: "nowrap", flexShrink: 0 },
  btnTop: { minWidth: 44, minHeight: 44, display: "grid", placeItems: "center", background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 15, fontWeight: 640, fontSize: 16, cursor: "pointer", flexShrink: 0, fontFamily: "inherit" },
  avisoSonido: { display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", minHeight: 46, border: 0, borderBottom: "1px solid var(--line)", background: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)", padding: "8px 12px", fontSize: 14.5, fontWeight: 640, fontFamily: "inherit", cursor: "pointer" },
  bandaPend: { background: "var(--amber)", color: "#1a1300", padding: "10px 14px", fontSize: 14, fontWeight: 600, lineHeight: 1.35 },
  bandaSin: { background: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)", borderBottom: "1px solid var(--line)", padding: "9px 14px", fontSize: 13.5, fontWeight: 500, lineHeight: 1.4 },
  avisoCaja: { background: "color-mix(in srgb, var(--amber) 13%, transparent)", color: "var(--amber)", borderRadius: 18, padding: "12px 14px", fontSize: 13.5, lineHeight: 1.45 },
  cam: { position: "relative", flex: 1, overflow: "hidden", background: "#000" },
  video: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  centro: { position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "safe center", overflowY: "auto", textAlign: "center", padding: 20, background: "var(--fondo)" },
  btnGrande: { background: "var(--accent)", color: "#fff", border: 0, borderRadius: 18, padding: "0 24px", fontWeight: 680, fontSize: 17, cursor: "pointer", fontFamily: "inherit", minHeight: 54, flexShrink: 0 },
  marco: { position: "absolute", left: "50%", top: "44%", width: "min(64vw, 40dvh, 300px)", height: "min(64vw, 40dvh, 300px)", transform: "translate(-50%,-50%)", border: "3px solid rgba(255,255,255,.9)", borderRadius: 30, pointerEvents: "none" },
  pista: { position: "absolute", left: 0, right: 0, bottom: 76, textAlign: "center", fontSize: 14.5, fontWeight: 640, textShadow: "0 1px 4px rgba(0,0,0,.8)" },
  sobreCam: { position: "absolute", left: 14, right: 14, bottom: 14, display: "flex", justifyContent: "space-between" },
  btnCam: { minHeight: 48, display: "grid", placeItems: "center", padding: "0 18px", borderRadius: 24, border: "1px solid var(--line)", background: "var(--barra)", ...vidrio, color: "var(--text)", fontWeight: 640, fontSize: 14.5, fontFamily: "inherit", cursor: "pointer" },
  pedido: { position: "absolute", left: 10, right: 10, top: 10, zIndex: 2, display: "flex", alignItems: "center", gap: 10, padding: "10px 10px 10px 16px", borderRadius: 22, background: "rgba(15,157,99,.95)", color: "#fff", boxShadow: "var(--sombra-alta)" },
  btnListo: { minHeight: 48, padding: "0 18px", borderRadius: 16, border: 0, background: "rgba(255,255,255,.22)", color: "#fff", fontWeight: 680, fontSize: 16, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 },
  comprobando: { position: "absolute", left: "50%", top: 16, transform: "translateX(-50%)", background: "rgba(0,0,0,.7)", borderRadius: 20, padding: "8px 16px", fontSize: 15, fontWeight: 680 },
  res: { position: "absolute", inset: 0, zIndex: 3, border: 0, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "24px 22px", cursor: "pointer", fontFamily: "inherit" },
  etq: { background: "rgba(0,0,0,.25)", borderRadius: 20, padding: "6px 14px", fontSize: 14, fontWeight: 640 },
  pie: { padding: "10px 12px calc(10px + env(safe-area-inset-bottom))", background: "var(--barra)", ...vidrio, borderTop: "1px solid var(--line)" },
  resumen: { display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 64, padding: "8px 16px", borderRadius: 20, border: "1px solid var(--line)", background: "var(--surface2)", boxShadow: "var(--sombra)", color: "var(--text)", cursor: "pointer", fontFamily: "inherit", justifyContent: "space-between" },
  chip: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, padding: "6px 11px", borderRadius: 20, border: "1px solid", background: "var(--surface2)", flexShrink: 0 },
  btn: { minHeight: 50, background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 18, padding: "0 12px", fontWeight: 640, fontSize: 15, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 },
  hojaWrap: { position: "fixed", inset: 0, zIndex: 70, background: "var(--velo)", ...vidrio, display: "flex", alignItems: "flex-end", justifyContent: "center" },
  hoja: { width: "100%", maxWidth: 560, maxHeight: "92dvh", display: "flex", flexDirection: "column", background: "var(--hoja)", boxShadow: "var(--sombra-alta)", borderRadius: "30px 30px 0 0", border: "1px solid var(--line)", boxSizing: "border-box" },
  tile: { background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 20, padding: 14 },
  tileT: { fontSize: 13, fontWeight: 600, color: "var(--muted)" },
};
