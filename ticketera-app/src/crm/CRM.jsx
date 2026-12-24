// ===================== TIXFAST · MODO CRM (fase 1: ingresos y socios) =====================
// Separado del TPV: se carga solo al abrirlo y solo escribe en tablas ticket_crm_*.
// Lo vendido en las barras se LEE de las ventas que ya tiene la app (nunca se copia ni se modifica).
import { vidrio, NAV_FLOTANTE, HUECO_NAV } from "../vidrio";
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import * as crm from "./crmdb";
import { money, r2, hoy, fechaCorta, parseImporte, isInvite, useIsMobile, Dot, C, Icon, Avatar, Head, Tile, TEMAS, useTema, HOJA_CSS } from "./ui";
import { Gastos, totalesGastos } from "./Gastos";
import { Liquidacion, calcularLiquidacion } from "./Liquidacion";
import { GRUPOS_VISTA, grupoVistaIngreso, fuenteAuto, setCategorias, TICKETERA_CAT } from "./categorias";
import { fiscalEvento } from "./fiscal";
import { Dashboard } from "./Dashboard";
import { Ingresos, IngresoForm, esExterno } from "./Ingresos";
import { VentaEntradasForm } from "./DineroEntradas";
import { Ajustes, ImportarCSV } from "./Ajustes";
import { Rentabilidad } from "./Rentabilidad";
import { Prevision } from "./Prevision";
import { Entradas } from "./Entradas";
import { Stock } from "./Stock";
import { useReservados, resCfg } from "../reservados";
import { DineroSocios } from "./DineroSocios";
import { CambioSocios } from "./CambioSocios";
import { aplicarCaja } from "../gastosPrevistos";
import { Cajas } from "./Cajas";
import { movsComoGastosCaja, arqueoCaja } from "./cajasCalc";
import { NuevoEvento } from "../NuevoEvento";
import { estadoFecha } from "../eventos";
import { SelectorEvento, BotonApuntar, Apuntar } from "./Rapidos";
import { useAcceso, puede } from "../cuenta";
import { Candado } from "../Bloqueado";
import { Escaparate } from "../Escaparate";

// Pestañas que son funciones de pago (si el plan no las incluye, se ve el aviso en su lugar)
// Entradas (la ticketera) es siempre gratuita; Ajustes también se puede abrir siempre.
const FUNC_TAB = { dashboard: "crm", ingresos: "crm", cajas: "crm", gastos: "crm", rentabilidad: "crm", liquidacion: "crm", socios: "crm", facturacion: "facturacion", stock: "stock", prevision: "prevision" };
const Facturacion = lazy(() => import("./fac/Facturacion"));   // módulo aparte: no toca los números de los eventos
const RRPP = lazy(() => import("./RRPP"));                      // relaciones públicas: enlaces, efectivo, comisión y liquidación

const COLORES = ["#ff5a3c", "#a855f7", "#3b82f6", "#22d3a6", "#ffb400", "#ec4899", "#14b8a6", "#f97316"];

// Menú del CRM agrupado (opción A). Las pestañas y lo que hacen no cambian.
const NAV_GRUPOS = [
  ["Resumen", [["dashboard", "chart", "Panel"]]],
  ["Dinero", [["ingresos", "wallet", "Ingresos"], ["gastos", "receipt", "Gastos"], ["cajas", "cash", "Cajas"], ["entradas", "ticket", "Entradas"], ["rentabilidad", "trend", "Rentabilidad"], ["liquidacion", "scale", "Liquidación"]]],
  ["Planificar", [["prevision", "trend", "Previsión"], ["stock", "box", "Stock"]]],
  ["Equipo", [["socios", "users", "Socios"], ["rrpp", "megaphone", "RRPP"]]],
  ["Empresa", [["facturacion", "file", "Facturación"]]],
];
const NAV_TODO = NAV_GRUPOS.flatMap(g => g[1]);
// Móvil: las fechas no se salen del ancho (iPhone), nada se desplaza de lado y el scroll no «se engancha»
const CRM_CSS = `
.crm-raiz input[type=date],.crm-raiz input[type=datetime-local],.crm-raiz input[type=time],#crm-capas input[type=date],#crm-capas input[type=datetime-local],#crm-capas input[type=time]{-webkit-appearance:none;appearance:none;display:block;min-width:0;max-width:100%;width:100%;box-sizing:border-box;min-height:44px;text-align:left}
.crm-raiz input::-webkit-date-and-time-value,#crm-capas input::-webkit-date-and-time-value{text-align:left}
.crm-raiz main,#crm-capas [data-scroll]{overscroll-behavior:contain;overflow-x:hidden}
`;
const NAV_MOVIL = NAV_TODO.filter(n => ["dashboard", "ingresos", "gastos", "cajas"].includes(n[0]));
const NAV_MAS = NAV_TODO.filter(n => !NAV_MOVIL.includes(n));

export default function CRM({ events, sales, gastosCaja: gastosCajaTPV = [], closures = [], ev, onSelectEvent, onExit, flash, onEventoCreado, onCrearPuntoTPV }) {
  const [nuevoEv, setNuevoEv] = useState(false);
  const isMobile = useIsMobile();
  const acc = useAcceso();
  const [tab, setTab] = useState("dashboard");
  const [data, setData] = useState(null);      // { socios, participacion, ingresos, fuentes }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editVenta, setEditVenta] = useState(null);
  const [editIng, setEditIng] = useState(null); // ingreso en edición (o {} para nuevo)
  const [ajSeccion, setAjSeccion] = useState("conexiones");
  const [volverA, setVolverA] = useState("dashboard");
  const [importar, setImportar] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const autoSync = useRef(new Set());

  const cargar = async () => {
    setError(null);
    try { const d = await crm.loadCRM(ev.id); setCategorias(d.ajustes?.categorias); setData(d); }
    catch (e) { setError(navigator.onLine ? "No se han podido cargar los datos del CRM." : "El CRM necesita conexión a internet."); }
  };
  useEffect(() => { setData(null); if (ev?.id) cargar(); }, [ev?.id]);
  // ---- Cajas sin tickets (de toda la cuenta: el Panel de varios eventos también cuenta sus gastos) ----
  // undefined = cargando · null = la base de datos aún no tiene las cajas (el resto del CRM sigue igual)
  const [cajasData, setCajasData] = useState(undefined);
  const cargarCajas = async () => { try { setCajasData(await crm.loadCajasCuenta()); } catch { setCajasData(v => v || { cajas: [], movs: [] }); } };
  useEffect(() => { cargarCajas(); }, [ev?.id]);
  // Lo que sale de las cajas sin tickets cuenta igual que lo que sale de las cajas del TPV
  // (en «Caja de las barras», o dentro del gasto del CRM que salda; las retiradas no son gasto)
  const gastosCaja = useMemo(() => cajasData?.movs?.length ? [...gastosCajaTPV, ...movsComoGastosCaja(cajasData.movs, cajasData.cajas)] : gastosCajaTPV, [gastosCajaTPV, cajasData]);
  const run = async (fn, okMsg) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); if (okMsg) flash(okMsg); await Promise.all([cargar(), cargarCajas()]); return true; }
    catch (e) { const m = String(e?.message || ""); flash(m.startsWith("TIXFAST: ") ? m.slice(9) : e?.mostrar ? e.message : navigator.onLine ? "No se ha podido guardar" : "Sin conexión: no se ha guardado", "warn"); return false; }
    finally { setBusy(false); }
  };
  const aviso = (msg) => { const e = new Error(msg); e.mostrar = true; return e; };
  const bloq = (k) => !!FUNC_TAB[k] && !puede(acc, FUNC_TAB[k], ev, hoy());
  const abrirAjustes = (sec) => { if (tab !== "ajustes") setVolverA(tab); setAjSeccion(sec || "conexiones"); setTab("ajustes"); };

  // ---- Ticketera: sincronizar ventas (el servidor habla con Fourvenues) ----
  const sincronizar = async (eventoId = ev.id, silencioso = false) => {
    if (sincronizando) return false;
    setSincronizando(true);
    try {
      const r = await crm.ticketera("sincronizar", { evento_id: eventoId, categoria: TICKETERA_CAT });
      if (!silencioso) flash(`Ticketera externa: ${r.entradas} entradas · ${money(r.total)}`);
      await cargar(); return true;
    } catch (e) { if (!silencioso) flash(e.message || "No se ha podido sincronizar", "warn"); await cargar(); return false; }
    finally { setSincronizando(false); }
  };
  const vinculo = (data?.vinculos || []).find(v => v.eventoId === ev.id) || null;
  // Al abrir un evento vinculado, se actualiza solo si hace más de 10 minutos (una vez por sesión)
  useEffect(() => {
    if (!data || !vinculo || !data.conexion || autoSync.current.has(ev.id)) return;
    autoSync.current.add(ev.id);
    if (!vinculo.ultimaSync || Date.now() - new Date(vinculo.ultimaSync).getTime() > 10 * 60000) sincronizar(ev.id, true);
  }, [data, ev.id]);

  // ---- Barras del TPV (solo lectura, en directo) ----
  const resv = useReservados(ev.id);
  const barras = useMemo(() => {
    const ss = sales.filter(s => s.eventId === ev.id);
    const filas = ev.puntos.map(p => {
      const v = ss.filter(s => s.puntoId === p.id && !s.voided && !isInvite(s));
      const inv = ss.filter(s => s.puntoId === p.id && !s.voided && isInvite(s)).length;
      return { punto: p, fuente: (data?.fuentes || {})[p.id] || fuenteAuto(p), tickets: v.length, total: r2(v.reduce((t, s) => t + s.price, 0)),
        efectivo: r2(v.filter(s => s.pago === "efectivo").reduce((t, s) => t + s.price, 0)), tarjeta: r2(v.filter(s => s.pago === "tarjeta").reduce((t, s) => t + s.price, 0)), invitaciones: inv };
    }).filter(b => !b.punto.archivado || b.tickets > 0);
    // Señales de reservados: se cobran antes de la fiesta (las tiene quien las cobró) y en taquilla ya se descuentan,
    // así que aquí se suman para que el total del reservado cuadre. Van al mismo tipo que la taquilla de reservados.
    const cfgR = resCfg(ev);
    const conSenal = (resv.reservados || []).filter(r => r.estado !== "libre" && Number(r.senal) > 0);
    if (conSenal.length) {
      const pRes = ev.puntos.find(p => cfgR.puntos.includes(p.id));
      const por = (m) => r2(conSenal.filter(r => r.senalMetodo === m).reduce((t, r) => t + Number(r.senal), 0));
      const quien = {};
      conSenal.forEach(r => { const p = cfgR.promotores.find(x => x.id === r.promotorId); const k = p?.nombre || ""; quien[k] = r2((quien[k] || 0) + Number(r.senal)); });
      filas.push({ punto: { id: "__senales_reservados", name: "Señales de reservados" }, senal: true, fuente: pRes ? ((data?.fuentes || {})[pRes.id] || fuenteAuto(pRes)) : "otros",
        tickets: conSenal.length, total: r2(conSenal.reduce((t, r) => t + Number(r.senal), 0)), efectivo: por("efectivo"), tarjeta: por("tarjeta"), bizum: por("bizum"), transferencia: por("transferencia"),
        invitaciones: 0, quien: Object.entries(quien).map(([nombre, v]) => ({ nombre, v })) });
    }
    return filas;
  }, [sales, ev, data?.fuentes, resv.reservados]);

  const socios = data?.socios || [];
  const socioById = (id) => socios.find(s => s.id === id);
  const ingresos = data?.ingresos || [];

  // ---- Totales ----
  const T = useMemo(() => {
    const porGrupo = Object.fromEntries(GRUPOS_VISTA.map(g => [g.k, 0]));
    barras.forEach(b => { porGrupo.tpv += b.total; });
    ingresos.forEach(i => { porGrupo[grupoVistaIngreso(i)] += i.importe; });
    const tpv = r2(barras.reduce((t, b) => t + b.total, 0));
    const ticketera = r2(ingresos.filter(esExterno).reduce((t, i) => t + i.importe, 0));
    const manual = r2(ingresos.filter(i => !esExterno(i) && i.origen !== "caja").reduce((t, i) => t + i.importe, 0));
    const cajas = r2(ingresos.filter(i => i.origen === "caja").reduce((t, i) => t + i.importe, 0));   // cajas sin tickets cerradas
    const pendiente = r2(ingresos.filter(i => i.estado === "pendiente").reduce((t, i) => t + i.importe, 0));
    const enSocios = {};
    ingresos.filter(i => i.cobradoPor && !i.entregado && i.estado === "cobrado").forEach(i => { enSocios[i.cobradoPor] = r2((enSocios[i.cobradoPor] || 0) + i.importe); });
    Object.keys(porGrupo).forEach(k => { porGrupo[k] = r2(porGrupo[k]); });
    return { porGrupo, tpv, ticketera, manual, cajas, pendiente, total: r2(tpv + ticketera + manual + cajas), enSocios };
  }, [barras, ingresos, data?.ajustes]);
  // Comisiones e IVA (según Ajustes) → entran como gastos automáticos
  // Gastos del CRM con lo ya pagado desde la caja del TPV (importe real y «pagado»)
  const gastosEv = useMemo(() => aplicarCaja(data?.gastos || [], gastosCaja, ev.id), [data?.gastos, gastosCaja, ev.id]);
  const fiscal = (ajustes) => fiscalEvento({ ev, sales, ingresos, gastos: gastosEv, fuentes: data?.fuentes, ajustes, senales: barras.find(b => b.senal)?.total || 0 });
  const F = useMemo(() => fiscal(data?.ajustes), [ev, sales, ingresos, gastosEv, data?.fuentes, data?.ajustes]);
  const G = useMemo(() => totalesGastos(ev, gastosEv, gastosCaja, F.auto), [ev, gastosEv, gastosCaja, F]);
  const senalesQuien = useMemo(() => barras.find(b => b.senal)?.quien || [], [barras]);
  const L = useMemo(() => calcularLiquidacion({ ev, tpv: T.tpv, ingresos, G, participacion: data?.participacion || [], socios, senales: senalesQuien }), [ev, T.tpv, ingresos, G, data?.participacion, socios, senalesQuien]);

  // Lo comparten la pestaña Gastos y el botón «＋»
  const guardarGasto = (x) => run(async () => { const g = await crm.saveGasto({ ...x, eventoId: ev.id }); for (const e of x.__extras || []) if (e.id) await crm.setGastoImporte(e.id, e.campo, e.importe); else await crm.saveGasto({ eventoId: ev.id, tipo: "normal", padreId: g.id, categoria: "Artistas", concepto: e.concepto, previsto: e.previsto, estado: "previsto" }); if (x.__foto) { const { subirFotoGasto } = await import("../fotosGasto"); await crm.setGastoArchivo(g.id, await subirFotoGasto(ev.id, g.id, x.__foto)); } }, x.id ? "Gasto actualizado" : "Gasto añadido");
  const marcarPagado = (g, v, importe) => run(() => crm.setGastoPagado(g.id, v, importe), v ? `✓ ${g.proveedor || g.concepto || g.categoria}: pagado${importe != null ? ` ${money(importe)}` : ""}` : `${g.proveedor || g.concepto || g.categoria}: pendiente de pago`);
  const verFoto = async (path) => { const w = window.open("", "_blank"); try { const { verFotoGasto } = await import("../fotosGasto"); const u = await verFotoGasto(path); if (w) w.location.href = u; else window.location.assign(u); } catch (e) { w?.close(); flash(e?.mostrar ? e.message : "No se ha podido abrir", "warn"); } };
  const [apuntar, setApuntar] = useState(false);
  const [tema, cambiarTema] = useTema();
  // Las variables de color del tema se aplican a todo el CRM (y a sus ventanas, que cuelgan de aquí)
  const [mas, setMas] = useState(false);
  const irA = (k) => { setMas(false); if (k === "ajustes") abrirAjustes(); else setTab(k); };
  const titulo = (NAV_TODO.find(n => n[0] === tab) || [null, null, "Ajustes"])[2];
  const fechaEv = (() => { try { const d = new Date(ev.startsAt || (ev.date + "T12:00:00")); return d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }); } catch { return ""; } })();
  const subEv = tab === "facturacion" ? "" : [fechaEv, ev.venue].filter(Boolean).join(" · ");
  // Opción A: barra lateral clara agrupada (ordenador) / barra inferior con «Más» (móvil). Solo cambia el marco.
  const wrap = { position: "absolute", inset: 0, overflow: "hidden", display: "flex", flexDirection: isMobile ? "column" : "row", ...TEMAS[tema], background: "var(--fondo)", color: "var(--text)" };
  const navBtn = (on) => ({ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "0 10px", minHeight: 44, boxSizing: "border-box", borderRadius: 14, border: "none", cursor: "pointer", textAlign: "left", font: "inherit", fontSize: 14.5, fontWeight: on ? 680 : 650, background: on ? "var(--activo)" : "transparent", boxShadow: on ? "var(--sombra)" : "none", color: on ? "color-mix(in srgb, var(--accent) 76%, var(--text))" : "var(--text)" });
  const casilla = { position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 96, padding: "12px 6px", borderRadius: 22, border: "1px solid var(--line)", background: "var(--surface2)", boxShadow: "var(--sombra)", color: "var(--text)", cursor: "pointer", font: "inherit", fontSize: 13, fontWeight: 640 };
  const puedeApuntar = !!data && !bloq("gastos");
  const conBoton = isMobile && puedeApuntar && !["stock", "entradas", "rrpp", "facturacion", "ajustes"].includes(tab);   // esas pantallas ya tienen su propio botón abajo
  const enMas = NAV_MAS.some(n => n[0] === tab) || tab === "ajustes";
  return (
    <div className="crm-raiz" style={wrap}>
      {!isMobile && (
        <aside aria-label="Menú del CRM" style={{ width: 248, flexShrink: 0, display: "flex", flexDirection: "column", gap: 16, background: "var(--barra)", border: "1px solid var(--line)", borderRadius: 26, boxShadow: "var(--sombra-alta)", ...vidrio, margin: "calc(12px + env(safe-area-inset-top)) 0 calc(12px + env(safe-area-inset-bottom)) 12px", padding: "18px 12px 14px", boxSizing: "border-box", overflowY: "auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 6px" }}>
            <img src="/brand/tixfast_isotipo_app.svg" alt="" width={32} height={32} style={{ flexShrink: 0 }} />
            <div style={{ fontWeight: 740, fontSize: 16, letterSpacing: -0.2 }}>TIXFAST <span style={{ color: "var(--muted)", fontWeight: 640 }}>CRM</span></div>
          </div>
          <div style={{ display: "block", background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 18, padding: "10px 12px 11px" }}>
            <span style={{ display: "block", fontSize: 11, fontWeight: 680, color: "var(--muted)", padding: "0 2px" }}>Evento</span>
            <SelectorEvento lateral ev={ev} events={events} onElegir={onSelectEvent} />
            {subEv && <span style={{ display: "block", fontSize: 12, color: "var(--muted)", padding: "0 2px", textTransform: "capitalize" }}>{subEv}</span>}
            {(() => { const x = estadoFecha(ev); return <span style={{ display: "inline-block", marginTop: 6, fontSize: 11, fontWeight: 740, letterSpacing: .5, color: x.c, border: `1px solid ${x.c}`, borderRadius: 999, padding: "1px 8px" }}>{x.t}</span>; })()}
          </div>
          {onEventoCreado && <button onClick={() => setNuevoEv(true)} style={{ ...navBtn(false), border: "1px dashed var(--line)", justifyContent: "center", marginTop: -8 }}><Icon n="plus" s={16} c="currentColor" w={2.4} />Nuevo evento</button>}
          {puedeApuntar && <BotonApuntar lateral onClick={() => setApuntar(true)} />}
          <nav aria-label="Secciones del CRM" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {NAV_GRUPOS.map(([g, items]) => (
              <div key={g} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontSize: 11, fontWeight: 680, color: "var(--muted)", padding: "0 10px 4px" }}>{g}</div>
                {items.map(([k, ico, l]) => <button key={k} onClick={() => irA(k)} aria-current={tab === k ? "page" : undefined} style={navBtn(tab === k)}><Icon n={ico} s={18} c="currentColor" /><span style={{ flex: 1, textAlign: "left" }}>{l}</span>{bloq(k) && <Candado />}</button>)}
              </div>))}
          </nav>
          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 2, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
            <button onClick={() => (tab === "ajustes" ? setTab(volverA) : abrirAjustes())} aria-current={tab === "ajustes" ? "page" : undefined} style={navBtn(tab === "ajustes")}><Icon n="gear" s={18} c="currentColor" />Ajustes</button>
            <button onClick={cambiarTema} role="switch" aria-checked={tema === "claro"} style={navBtn(false)}><Icon n={tema === "claro" ? "moon" : "sun"} s={18} c="currentColor" />{tema === "claro" ? "Modo oscuro" : "Modo claro"}</button>
            <button onClick={onExit} style={{ ...navBtn(false), color: "var(--accent)", fontWeight: 680 }}>← Volver al TPV</button>
          </div>
        </aside>
      )}

      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>   {/* minHeight 0: el contenido largo hace scroll dentro y la barra de abajo no se sale de la pantalla */}
        {isMobile && (
          <header style={{ ...C.head, flexDirection: "column", alignItems: "stretch", gap: 8, padding: "max(10px, env(safe-area-inset-top)) 12px 10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <img src="/brand/tixfast_isotipo_app.svg" alt="TIXFAST" width={30} height={30} style={{ flexShrink: 0 }} />
              <SelectorEvento ev={ev} events={events} onElegir={onSelectEvent} />
              {onEventoCreado && <button onClick={() => setNuevoEv(true)} style={C.backBtn} aria-label="Nuevo evento">＋</button>}
              <button onClick={onExit} style={C.backBtn}>← TPV</button>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, padding: "0 2px" }}>
              <h1 style={{ margin: 0, fontSize: 21, fontWeight: 740, letterSpacing: -0.3 }}>{titulo}</h1>
              {subEv && <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 640, textTransform: "capitalize", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{subEv}</span>}
            </div>
          </header>
        )}

      <main key={tab} className="tx-vista" style={{ flex: 1, minHeight: 0, overflow: "auto", padding: isMobile ? "14px 12px" : "26px 34px 40px", ...(isMobile ? { paddingBottom: conBoton ? "calc(152px + env(safe-area-inset-bottom))" : HUECO_NAV } : {}), WebkitOverflowScrolling: "touch" }}>
        <Escaparate activo={bloq(tab)} funcion={FUNC_TAB[tab]}>
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          {!isMobile && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 13, color: "var(--muted)", fontWeight: 640 }}>{tab === "facturacion" ? "Facturas de tu empresa · aparte de los eventos" : <>{ev.name}{subEv ? ` · ${subEv}` : ""} {(() => { const x = estadoFecha(ev); return <span style={{ fontSize: 11, fontWeight: 740, letterSpacing: .5, color: x.c, border: `1px solid ${x.c}`, borderRadius: 999, padding: "1px 8px", textTransform: "none", marginLeft: 4 }}>{x.t}</span>; })()}</>}</div>
              <h1 style={{ margin: "4px 0 0", fontSize: 28, fontWeight: 740, letterSpacing: -0.5 }}>{titulo}</h1>
            </div>
          )}
          {error && tab !== "facturacion" && <div style={{ ...C.panel, borderColor: "var(--amber)", color: "var(--amber)", fontWeight: 640, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="alert" s={18} />{error}</span><button onClick={cargar} style={C.ghost}>Reintentar</button></div>}
          {!data && !error && tab !== "facturacion" && tab !== "rrpp" && <Esqueleto />}
          {tab === "facturacion" && <Suspense fallback={<div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Cargando facturación…</div>}><Facturacion flash={flash} /></Suspense>}
          {data && tab === "dashboard" && (
            <Dashboard ev={ev} events={events} sales={sales} gastosCaja={gastosCaja} ajustes={data.ajustes} onSelectEvent={onSelectEvent} refreshKey={data} onIr={irA} onIrTPV={onExit} flash={flash} />
          )}
          {data && tab === "ingresos" && (
            <Ingresos ev={ev} T={T} F={F} barras={barras} ingresos={ingresos} socios={socios} socioById={socioById} isMobile={isMobile}
              conexion={data.conexion} vinculo={vinculo} sincronizando={sincronizando}
              onSync={() => sincronizar(ev.id)} onImportar={() => setImportar(true)} onAjustes={() => abrirAjustes("conexiones")}
              onNuevo={() => setEditIng({})} onEditar={(i) => setEditIng(i)} onVentaEntradas={(i) => setEditVenta(i)} ajustes={data.ajustes} flash={flash} onIrFacturacion={() => setTab("facturacion")}
              onIrCajas={() => irA("cajas")} onPuntosVenta={() => { try { localStorage.setItem("tixfast_entradas_modo", "pv"); } catch {} setTab("entradas"); }}
              onFuente={(pid, f) => run(() => crm.setFuentePunto(pid, f), "Tipo de ingreso actualizado")}
              onEntregar={(socioId) => run(() => crm.setEntregado(ingresos.filter(i => i.cobradoPor === socioId && !i.entregado && i.estado === "cobrado").map(i => i.id), true), "Marcado como entregado")} />
          )}
          {data && tab === "gastos" && (
            <Gastos ev={ev} events={events} gastos={gastosEv} G={G} F={F} onAjustes={() => abrirAjustes("fiscal")} socios={socios} socioById={socioById} ingresosTotal={T.total} isMobile={isMobile} busy={busy}
              onSave={guardarGasto}
              onPagado={marcarPagado}
              onFoto={(g, file) => run(async () => { const F = await import("../fotosGasto"); if (!file) { await crm.setGastoArchivo(g.id, null); await F.borrarFotoGasto(g.archivoPath); return; } const path = await F.subirFotoGasto(ev.id, g.id, file); await crm.setGastoArchivo(g.id, path); if (g.archivoPath) await F.borrarFotoGasto(g.archivoPath); }, file ? "Foto guardada" : "Foto quitada")}
              onVerFoto={verFoto}
              onDelete={(x) => run(() => crm.deleteGasto(x.id), "Gasto borrado")}
              onCopiar={(desde) => run(async () => { const nn = await crm.copiarPresupuesto(desde.id, ev.id); if (!nn) throw new Error("vacío"); }, `Presupuesto de ${desde.name} copiado`)} />
          )}
          {data && tab === "cajas" && (
            <Cajas ev={ev} sales={sales} closures={closures} esInvitacion={isInvite} socios={socios} gastosCRM={data.gastos || []} gastosCajaTodos={gastosCaja}
              cajasData={cajasData === undefined ? { cajas: [], movs: [] } : cajasData} ingresos={ingresos} flash={flash}
              onRecargar={() => Promise.all([cargar(), cargarCajas()])} onCrearPuntoTPV={onCrearPuntoTPV} onIrTPV={onExit} onIrIngresos={() => irA("ingresos")} onIrGastos={() => irA("gastos")} />
          )}
          {data && tab === "entradas" && (
            <Entradas ajustes={data.ajustes} onIrFacturacion={() => setTab("facturacion")} onTicketera={() => abrirAjustes("conexiones")} ev={ev} events={events} onSelectEvent={onSelectEvent} flash={flash} ingresos={ingresos} barras={barras} onVentaEntradas={(i) => setEditVenta(i)} onEditarIngreso={(i) => setEditIng(i)} />
          )}
          {data && tab === "prevision" && (
            <Prevision ev={ev} events={events} ingresos={ingresos} gastos={gastosEv} G={G} F={F} ajustes={data.ajustes || {}}
              vinculo={vinculo} conexion={data.conexion} sincronizando={sincronizando} flash={flash}
              onSync={() => sincronizar(ev.id)} onIrGastos={() => setTab("gastos")}
              onGuardarDefecto={async (pv) => { await crm.saveAjustes({ ...(data.ajustes || {}), prevision: pv }); await cargar(); }} />
          )}
          {data && tab === "rentabilidad" && (
            <Rentabilidad ev={ev} events={events} sales={sales} ajustes={data.ajustes || {}} fuentes={data.fuentes || {}} flash={flash} onIrStock={() => setTab("stock")}
              onGuardarAjustes={async (datos) => { await crm.saveAjustes(datos); await cargar(); }} />
          )}
          {data && tab === "stock" && (
            <Stock ev={ev} events={events} sales={sales} ajustes={data.ajustes || {}} flash={flash} onRecargarCRM={cargar}
              cajas={(cajasData?.cajas || []).filter(c => c.eventoId === ev.id && c.estado === "cerrada").map(c => ({ nombre: c.nombre, recaudado: arqueoCaja(c, cajasData.movs).recaudado || 0 }))}
              onGuardarAjustes={async (datos) => { await crm.saveAjustes(datos); await cargar(); }} />
          )}
          {data && tab === "liquidacion" && (
            <Liquidacion L={L} guardada={data.liquidacion} busy={busy}
              onIrSocios={() => setTab("socios")} onIrIngresos={() => setTab("ingresos")}
              onCerrar={(datos) => run(() => crm.cerrarLiquidacion(ev.id, datos), "Liquidación cerrada")}
              onReabrir={() => run(() => crm.reabrirLiquidacion(ev.id), "Liquidación reabierta")}
              onMarcarPagado={(socioId, v) => run(() => crm.actualizarLiquidacion(ev.id, { ...data.liquidacion.datos, filas: data.liquidacion.datos.filas.map(f => f.socioId === socioId ? { ...f, pagado: v } : f) }), v ? "Marcado como hecho" : "Desmarcado")} />
          )}
          {data && tab === "ajustes" && (
            <Ajustes flash={flash} ev={ev} events={events} ajustes={data.ajustes || {}} conexion={data.conexion} vinculos={data.vinculos || []} busy={busy || sincronizando}
              seccion={ajSeccion} setSeccion={setAjSeccion} preview={fiscal} onVolver={() => setTab(volverA)}
              onGuardarAjustes={(datos) => run(() => crm.saveAjustes(datos), "Ajustes guardados")}
              onRenombrar={(ambito, viejo, nuevo) => run(() => crm.renombrarCategoria(ambito, viejo, nuevo))}
              onGuardarClave={async (entorno, clave) => {
                const ok = await run(async () => { try { await crm.guardarConexion(entorno, clave); } catch (e) { throw aviso("No se ha podido guardar la clave. Revisa que esté completa."); } });
                if (!ok) return false;
                try { await crm.ticketera("probar"); flash("Ticketera externa conectada"); } catch (e) { flash(e.message, "warn"); }
                await cargar(); return true;
              }}
              onProbar={() => run(async () => { try { await crm.ticketera("probar"); } catch (e) { throw aviso(e.message); } }, "La conexión funciona")}
              onDesconectar={() => run(() => crm.borrarConexion(), "Ticketera externa desconectada")}
              onCargarEventos={async () => (await crm.ticketera("eventos")).eventos}
              onVincular={async (eventoId, extId, extNombre) => { const ok = await run(() => crm.vincular(eventoId, extId, extNombre), "Evento vinculado"); if (ok) sincronizar(eventoId); return ok; }}
              onDesvincular={(eventoId) => run(() => crm.desvincular(eventoId), "Vínculo quitado")}
              onSync={(eventoId) => sincronizar(eventoId)}
              onImportar={() => setImportar(true)} />
          )}
          {tab === "rrpp" && <Suspense fallback={<div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Cargando RRPP…</div>}><RRPP ev={ev} isMobile={isMobile} flash={flash} onDatos={() => cargar()} /></Suspense>}
          {data && tab === "socios" && (
            <Socios ev={ev} data={data} T={T} G={G} isMobile={isMobile} busy={busy} flash={flash}
              onGuardarSocio={(s) => run(() => crm.saveSocio(s), s.id ? "Socio actualizado" : "Socio añadido")}
              onActivo={(s, a) => run(() => crm.setSocioActivo(s.id, a), a ? "Socio reactivado" : "Socio quitado")}
              onReparto={(lista) => run(() => crm.saveParticipacion(ev.id, lista), "Reparto guardado")} />
          )}
        </div>
        </Escaparate>
      </main>
        {conBoton && <div style={{ position: "relative", height: 0, flexShrink: 0 }}><BotonApuntar onClick={() => setApuntar(true)} /></div>}

        {isMobile && (
          <nav aria-label="Secciones del CRM" style={NAV_FLOTANTE}>
            {[...NAV_MOVIL, ["__mas", "dots", "Más"]].map(([k, ico, l]) => { const on = k === "__mas" ? enMas : tab === k; return (
              <button key={k} onClick={() => (k === "__mas" ? setMas(true) : irA(k))} aria-current={on && k !== "__mas" ? "page" : undefined} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "5px 0 0", background: "transparent", border: "none", cursor: "pointer", font: "inherit", fontSize: 11.5, fontWeight: on ? 680 : 650, color: on ? "var(--accent)" : "var(--muted)" }}>
                <span style={{ display: "grid", placeItems: "center", width: 48, height: 30, borderRadius: 15, background: on ? "color-mix(in srgb, var(--accent) 18%, transparent)" : "transparent", transition: "background-color 180ms ease" }}><Icon n={ico} s={21} c="currentColor" /></span><span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l}</span>
              </button>); })}
          </nav>
        )}
      </div>

      {mas && (
        <div className="hoja-fondo" onClick={() => setMas(false)} style={{ ...C.modalWrap, alignItems: "flex-end" }}>
          <div className="hoja movil" role="dialog" aria-label="Más secciones" onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 520, maxHeight: "92dvh", overflow: "auto", background: "var(--hoja)", border: "1px solid var(--line)", borderBottom: "none", borderRadius: "30px 30px 0 0", boxShadow: "var(--sombra-alta)", padding: "10px 14px", paddingBottom: "calc(14px + env(safe-area-inset-bottom))", boxSizing: "border-box" }}>
            <div style={{ width: 40, height: 5, borderRadius: 5, background: "color-mix(in srgb, var(--text) 26%, transparent)", margin: "2px auto 12px" }} />
            {/* Mismas secciones y grupos que el menú lateral del ordenador; las cuatro primeras ya están en la barra de abajo */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
              {[...NAV_MAS, ["ajustes", "gear", "Ajustes"]].map(([k, ico, l]) => { const on = tab === k; return (
                <button key={k} onClick={() => irA(k)} aria-current={on ? "page" : undefined} style={{ ...casilla, ...(on ? { borderColor: "color-mix(in srgb, var(--accent) 60%, transparent)", color: "var(--accent)" } : {}) }}>
                  <Tile n={ico} s={42} c={on ? "var(--accent)" : "var(--text)"} /><span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l}</span>
                  {bloq(k) && <span style={{ position: "absolute", top: 8, right: 8 }}><Candado s={14} /></span>}
                </button>); })}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
              <button onClick={cambiarTema} role="switch" aria-checked={tema === "claro"} style={C.ghost}><Icon n={tema === "claro" ? "moon" : "sun"} s={18} c="currentColor" style={{ display: "inline-block", verticalAlign: -4, marginRight: 8 }} />{tema === "claro" ? "Modo oscuro" : "Modo claro"}</button>
              <button onClick={() => setMas(false)} style={C.ghost}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {nuevoEv && <NuevoEvento events={events} ev={ev} flash={flash} onCerrar={() => setNuevoEv(false)} onCreado={(e) => { setNuevoEv(false); onEventoCreado(e); }} />}
      {importar && <ImportarCSV ev={ev} busy={busy} onClose={() => setImportar(false)}
        onImportar={async (ticketera, grupos) => { const ok = await run(() => crm.importarCSV(ev.id, ticketera, TICKETERA_CAT, grupos), `Importadas las ventas de ${ticketera}`); if (ok) setImportar(false); }} />}
      {editVenta && <VentaEntradasForm ingreso={editVenta} socios={socios.filter(s => s.activo || s.id === editVenta.cobradoPor)} busy={busy}
        onClose={() => setEditVenta(null)}
        onSave={async (x) => { const ok = await run(() => crm.saveIngreso({ ...x, eventoId: ev.id }), x.id ? "Ventas actualizadas" : `${x.unidades} entradas añadidas`); if (ok) setEditVenta(null); }}
        onDelete={async (x) => { const ok = await run(() => crm.deleteIngreso(x.id), "Ventas borradas"); if (ok) setEditVenta(null); }} />}
      {apuntar && <Apuntar ev={ev} gastos={gastosEv} socios={socios.filter(s => s.activo)} ivaOn={!!F?.iva?.activo} busy={busy} onGasto={guardarGasto} onPagado={marcarPagado} onVerFoto={verFoto}
        onIngreso={() => { setApuntar(false); setEditIng({}); }} onCerrar={() => setApuntar(false)} />}
      {editIng && <IngresoForm ev={ev} ingreso={editIng} socios={socios.filter(s => s.activo || s.id === editIng.cobradoPor)} usadas={ingresos.map(i => i.categoria)} busy={busy}
        onClose={() => setEditIng(null)}
        onSave={async (x) => { const ok = await run(() => crm.saveIngreso({ ...x, eventoId: ev.id }), x.id ? "Ingreso actualizado" : "Ingreso añadido"); if (ok) setEditIng(null); }}
        onDelete={async (x) => { const ok = await run(() => crm.deleteIngreso(x.id), "Ingreso borrado"); if (ok) setEditIng(null); }} />}
      {/* Capa de ventanas del CRM (encima de la barra de abajo y del scroll; conserva el tema) */}
      <div id="crm-capas" />
      <style>{CRM_CSS + HOJA_CSS}</style>
    </div>
  );
}

/* ===================== SOCIOS ===================== */
function Socios({ ev, data, T, G, isMobile, busy, flash, onGuardarSocio, onActivo, onReparto }) {
  const [tpv, setTpv] = useState({});   // lo que debe cada socio del TPV (por nombre), para verlo en su fila
  const [cambio, setCambio] = useState({}); // lo que hay que devolver a cada socio del cambio que puso (por nombre)
  const activos = data.socios.filter(s => s.activo);
  const inactivos = data.socios.filter(s => !s.activo);
  const inicial = () => Object.fromEntries(data.participacion.map(p => [p.socioId, String(p.porcentaje).replace(".", ",")]));
  const [rep, setRep] = useState(inicial);
  useEffect(() => { setRep(inicial()); }, [data.participacion, ev.id]);
  const [nuevo, setNuevo] = useState({ nombre: "", telefono: "" });
  const [edit, setEdit] = useState(null);
  const [verInactivos, setVerInactivos] = useState(false);

  const participan = Object.keys(rep).filter(id => rep[id] != null && data.socios.some(s => s.id === id));
  const suma = r2(participan.reduce((t, id) => t + parseImporte(rep[id]), 0));
  const cambiado = JSON.stringify(Object.entries(rep).sort()) !== JSON.stringify(Object.entries(inicial()).sort());
  const toggle = (id) => setRep(r => { const x = { ...r }; if (x[id] != null) delete x[id]; else x[id] = "0"; return x; });
  const iguales = () => { const ids = participan.length ? participan : activos.map(s => s.id); if (!ids.length) return; const base = Math.floor(10000 / ids.length) / 100; const x = {}; ids.forEach((id, i) => { x[id] = String(i === ids.length - 1 ? r2(100 - base * (ids.length - 1)) : base).replace(".", ","); }); setRep(x); };
  const guardarReparto = () => onReparto(participan.map(id => ({ socioId: id, porcentaje: parseImporte(rep[id]) })));
  const color = () => COLORES[data.socios.length % COLORES.length];

  return (
    <div>
      <DineroSocios ev={ev} socios={data.socios} flash={flash} onTotales={(d) => { const m = {}; d.forEach(x => { const k = x.socio.trim().toLowerCase(); m[k] = r2((m[k] || 0) + x.pendiente); }); setTpv(m); }} />
      <CambioSocios ev={ev} socios={data.socios} flash={flash} onTotales={(d) => { const m = {}; d.filter(a => !a.devueltoEn).forEach(a => { const k = a.socio.trim().toLowerCase(); m[k] = r2((m[k] || 0) + a.importe); }); setCambio(m); }} />
      {/* Reparto del evento */}
      <div style={{ ...C.panel, marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Tile n="users" s={32} /><b style={{ fontSize: 15.5 }}>Socios en {ev.name}</b></div>
          <button onClick={iguales} disabled={!activos.length} style={C.btnSm}><Icon n="scale" s={15} />A partes iguales</button>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>Marca quién participa en este evento y con qué porcentaje. Puede cambiar de un evento a otro.</div>
        {activos.length === 0 && <div style={C.empty}>Primero añade los socios aquí abajo.</div>}
        {activos.map(s => { const on = rep[s.id] != null; const tiene = T.enSocios[s.id] || 0; const pago = (G?.pagadoSocio || {})[s.id] || 0; return (
          <div key={s.id} style={{ ...C.row, opacity: on ? 1 : .6 }}>
            <button onClick={() => toggle(s.id)} style={{ ...C.check, ...(on ? C.checkOn : {}) }} aria-label={on ? "Quitar del evento" : "Añadir al evento"}>{on ? <Icon n="check" s={16} w={2.8} c="#fff" style={{ margin: "auto" }} /> : null}</button>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 680 }}><Avatar nombre={s.nombre} c={s.color} s={26} />{s.nombre}</span>
              {tiene > 0 && <span style={{ display: "block", fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 2 }}>Tiene {money(tiene)} del evento</span>}
              {pago > 0 && <span style={{ display: "block", fontSize: 12, color: "var(--blue)", fontWeight: 640, marginTop: 2 }}>Ha adelantado {money(pago)} de su bolsillo</span>}
              {cambio[s.nombre.trim().toLowerCase()] > 0 && <span style={{ display: "block", fontSize: 12, color: "#3b82f6", fontWeight: 640, marginTop: 2 }}>Hay que devolverle {money(cambio[s.nombre.trim().toLowerCase()])} de cambio</span>}
              {tpv[s.nombre.trim().toLowerCase()] > 0 && <span style={{ display: "block", fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 2 }}>Debe {money(tpv[s.nombre.trim().toLowerCase()])} del TPV (señales y ventas sin ticket)</span>}
            </span>
            {on && <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
              <input inputMode="decimal" value={rep[s.id]} onChange={e => setRep(r => ({ ...r, [s.id]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 7) }))} style={{ ...C.input, width: 82, textAlign: "right", fontWeight: 740, fontSize: 16, padding: "8px 10px" }} aria-label={`Porcentaje de ${s.nombre}`} />
              <b style={{ color: "var(--muted)" }}>%</b></span>}
          </div>); })}
        {activos.length > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <span style={{ fontWeight: 740, color: participan.length === 0 ? "var(--muted)" : Math.abs(suma - 100) < 0.01 ? "var(--green)" : "var(--amber)" }}>
              {participan.length === 0 ? "Nadie marcado" : Math.abs(suma - 100) < 0.01 ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon n="check" s={16} w={2.6} />Suma 100 %</span> : <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon n="alert" s={16} />Suma {String(suma).replace(".", ",")} % (debe ser 100 %)</span>}
            </span>
            <button onClick={guardarReparto} disabled={busy || !cambiado || (participan.length > 0 && Math.abs(suma - 100) >= 0.01)} style={{ ...C.primary, opacity: busy || !cambiado || (participan.length > 0 && Math.abs(suma - 100) >= 0.01) ? .45 : 1 }}>Guardar reparto</button>
          </div>
        )}
      </div>

      {/* Socios de la cuenta */}
      <div style={C.panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}><Tile n="user" c="#3b82f6" s={32} /><b style={{ fontSize: 15.5 }}>Socios de la cuenta</b></div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>Se crean una vez y se eligen en cada evento.</div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr auto", gap: 8, marginBottom: 12 }}>
          <input value={nuevo.nombre} maxLength={80} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre del socio" style={C.input} onKeyDown={e => { if (e.key === "Enter" && nuevo.nombre.trim()) { onGuardarSocio({ ...nuevo, color: color() }); setNuevo({ nombre: "", telefono: "" }); } }} />
          <input value={nuevo.telefono} maxLength={30} inputMode="tel" onChange={e => setNuevo({ ...nuevo, telefono: e.target.value })} placeholder="Teléfono (opcional)" style={C.input} />
          <button disabled={!nuevo.nombre.trim() || busy} onClick={() => { onGuardarSocio({ ...nuevo, color: color() }); setNuevo({ nombre: "", telefono: "" }); }} style={{ ...C.btnPrimary, opacity: nuevo.nombre.trim() ? 1 : .45 }}><Icon n="plus" s={17} w={2.4} />Añadir</button>
        </div>
        {activos.map(s => (
          <div key={s.id} style={C.row}>
            {edit?.id === s.id ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%" }}>
                <input autoFocus value={edit.nombre} maxLength={80} onChange={e => setEdit({ ...edit, nombre: e.target.value })} style={{ ...C.input, flex: "1 1 160px" }} />
                <input value={edit.telefono} maxLength={30} onChange={e => setEdit({ ...edit, telefono: e.target.value })} placeholder="Teléfono" style={{ ...C.input, flex: "1 1 140px" }} />
                <div style={{ display: "flex", gap: 4 }}>{COLORES.map(c => <button key={c} onClick={() => setEdit({ ...edit, color: c })} style={{ width: 26, height: 26, borderRadius: "50%", background: c, border: edit.color === c ? "3px solid #fff" : "2px solid transparent" }} aria-label="Color" />)}</div>
                <button onClick={() => { if (edit.nombre.trim()) { onGuardarSocio(edit); setEdit(null); } }} style={{ ...C.small, color: "var(--green)", borderColor: "var(--green)" }}>Guardar</button>
                <button onClick={() => setEdit(null)} style={C.small} aria-label="Cancelar"><Icon n="x" s={14} /></button>
              </div>
            ) : (<>
              <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}><Avatar nombre={s.nombre} c={s.color} s={30} /><b>{s.nombre}</b>{s.telefono && <a href={`tel:${s.telefono.replace(/[^\d+]/g, "")}`} style={{ color: "var(--muted)", fontSize: 12.5 }}>{s.telefono}</a>}</span>
              <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button onClick={() => setEdit({ ...s })} style={C.btnSm} aria-label="Editar"><Icon n="edit" s={15} /></button>
                <button onClick={() => onActivo(s, false)} style={{ ...C.btnSm, color: "var(--muted)" }}>Quitar</button>
              </span>
            </>)}
          </div>
        ))}
        {inactivos.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <button onClick={() => setVerInactivos(v => !v)} style={{ ...C.small, color: "var(--muted)" }}>{verInactivos ? "Ocultar" : "Ver"} socios quitados ({inactivos.length})</button>
            {verInactivos && inactivos.map(s => <div key={s.id} style={{ ...C.row, opacity: .6 }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Avatar nombre={s.nombre} c={s.color} s={24} />{s.nombre}</span><button onClick={() => onActivo(s, true)} style={C.small}>Recuperar</button></div>)}
          </div>
        )}
      </div>
    </div>
  );
}

/* Carga: bloques grises con la forma de lo que va a salir (la pantalla no «salta») */
function Esqueleto() {
  const b = (h, w = "100%") => <div style={{ height: h, width: w, borderRadius: 14, background: "linear-gradient(90deg, var(--surface) 0%, var(--surface2) 50%, var(--surface) 100%)", backgroundSize: "200% 100%", animation: "crmShimmer 1.2s ease-in-out infinite" }} />;
  return (
    <div aria-busy="true" aria-label="Cargando" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <style>{"@keyframes crmShimmer{0%{background-position:100% 0}100%{background-position:-100% 0}}"}</style>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>{b(92)}{b(92)}{b(92)}{b(92)}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12 }}>{b(220)}{b(220)}</div>
      {b(160)}
    </div>
  );
}
