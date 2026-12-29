// ===================== PANEL DE ADMINISTRACIÓN DE TIXFAST =====================
// Solo lo ven los administradores de la plataforma (tabla ticket_superadmins). Los datos los dan funciones del servidor
// que comprueban el permiso: aunque alguien abriera esta pantalla sin serlo, no recibiría nada.
// Cinco zonas (ZONAS). En el ordenador, menú lateral con todo a la vista; en el móvil, barra de abajo y pestañas.
// Para añadir un apartado: una línea en ZONAS y su pantalla en «Pantalla».
import React, { useEffect, useMemo, useRef, useState } from "react";
import { confirmar } from "./confirmar";
import { Capa } from "./Capa";
import { vidrio, NAV_FLOTANTE } from "./vidrio";
import { Titulo, Grupo, Fila, Pestanas, Vacio } from "./ajustes";
import { eurosTxt } from "./cuenta";
import { Icono } from "./iconos";
import { porHacer, resumenNegocio } from "./adminCalc";
import { K, Badge, Cargando, NoCarga, ESTADOS, fecha, haySinGuardar, olvidar, rpc, servidor, useDatos } from "./adminPiezas";
import { Planes } from "./AdminPlanes";
import { Descuentos } from "./AdminDescuentos";
import { Comisiones } from "./AdminComisiones";
import { Clientes, ACCIONES } from "./AdminClientes";
import { Crecimiento } from "./AdminCrecimiento";

const ZONAS = [
  { k: "inicio", t: "Inicio", ico: "tarjetas", subs: [["inicio", "Inicio", "tarjetas"]] },
  { k: "clientes", t: "Clientes", ico: "personas", subs: [["clientes", "Todos", "personas"], ["riesgo", "En riesgo", "aviso"], ["bajas", "Bajas", "salida"]] },
  { k: "negocio", t: "Negocio", ico: "dinero", subs: [["planes", "Planes", "tarjeta"], ["descuentos", "Códigos", "regalo"], ["ofertas", "Ofertas", "estrella"], ["comisiones", "Comisión", "ticket"], ["facturas", "Facturas", "recibo"]] },
  { k: "correos", t: "Correos", ico: "correo", subs: [["automaticos", "Automáticos", "rayo"], ["campanas", "Campaña", "megafono"], ["enviados", "Enviados", "correo"]] },
  { k: "sistema", t: "Sistema", ico: "ajustes", subs: [["errores", "Errores", "aviso"], ["registro", "Registro", "lista"]] },
];
const zonaDe = (s) => ZONAS.find(z => z.subs.some(x => x[0] === s));

const CSS = `
.ad{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;background:var(--fondo)}
.ad-cab{display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top)) 12px 8px;background:var(--barra);border-bottom:1px solid var(--line);z-index:14}
.ad-lado{display:none}
.ad-main{flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:14px 12px calc(96px + env(safe-area-inset-bottom))}
.ad-ancho{max-width:1040px;margin:0 auto}
.ad-guardar{position:sticky;bottom:0;z-index:13;display:flex;align-items:center;gap:8px;margin-top:16px;padding:9px 9px 9px 16px;border-radius:22px;background:var(--solido);border:1px solid var(--line);box-shadow:var(--sombra-alta)}
.ad-kpi{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:22px}
.ad-dos{display:block}
.ad-pest .aj-pestana{padding-left:2px!important;padding-right:2px!important;flex:1 1 auto!important}
@media(max-width:420px){.ad-pest .aj-pestana{font-size:13px!important}}
@media(min-width:960px){
  .ad{flex-direction:row}
  .ad-cab,.ad-abajo,.ad-pest{display:none!important}
  .ad-lado{display:flex;flex-direction:column;width:236px;flex-shrink:0;box-sizing:border-box;padding:20px 12px 14px;background:var(--barra);border-right:1px solid var(--line);overflow-y:auto}
  .ad-main{padding:30px 34px 40px}
  .ad-kpi{grid-template-columns:repeat(4,minmax(0,1fr))}
  .ad-dos{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:22px;align-items:start}
}`;

export default function AdminPlataforma({ onCerrar }) {
  const [sec, setSec] = useState("inicio"), [filtro, setFiltro] = useState("todas"), [aviso, setAviso] = useState(null);
  const main = useRef(null), reloj = useRef(0), zona = zonaDe(sec);
  const avisar = (t, mal) => { clearTimeout(reloj.current); setAviso({ t, mal }); reloj.current = setTimeout(() => setAviso(null), 4000); };
  useEffect(() => () => { clearTimeout(reloj.current); olvidar(); }, []);
  const seguro = async () => !haySinGuardar() || await confirmar("¿Salir sin guardar los cambios?");
  const ir = async (s, f = "todas") => { if ((s === sec && f === filtro) || !await seguro()) return; setFiltro(f); setSec(s); if (main.current) main.current.scrollTop = 0; };
  const cerrar = async () => { if (await seguro()) onCerrar(); };
  return (<Capa><style>{CSS}</style>
    <div className="ad tx-pantalla">
      <header className="ad-cab" style={vidrio}>
        <img src="/brand/tixfast_isotipo_app.svg" alt="" width="32" height="32" /><b style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700 }}>Panel TIXFAST</b><button onClick={cerrar} style={{ ...K.btn, minHeight: 44 }}>Cerrar</button>
      </header>
      <aside className="ad-lado" style={vidrio}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 4px 14px 8px" }}><img src="/brand/tixfast_isotipo_app.svg" alt="" width="32" height="32" /><b style={{ flex: 1, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap" }}>Panel TIXFAST</b><button onClick={cerrar} aria-label="Cerrar el panel" title="Cerrar el panel" style={{ ...K.btn, width: 44, flexShrink: 0, minHeight: 44, padding: 0, display: "grid", placeItems: "center" }}><Icono n="cerrar" s={16} /></button></div>
        <nav aria-label="Apartados del panel" style={{ flex: 1 }}>{ZONAS.map(z => <div key={z.k} style={{ marginBottom: 12 }}>
          {z.subs.length > 1 && <div style={{ fontSize: 13, fontWeight: 640, color: "var(--muted)", padding: "4px 12px" }}>{z.t}</div>}
          {z.subs.map(([k, t, ico]) => <button key={k} type="button" aria-current={sec === k ? "page" : undefined} onClick={() => ir(k)} style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", minHeight: 44, padding: "0 12px", borderRadius: 14, border: "none", background: sec === k ? "var(--activo)" : "transparent", boxShadow: sec === k ? "var(--sombra)" : "none", color: sec === k ? "var(--text)" : "var(--muted)", font: "inherit", fontSize: 15, fontWeight: sec === k ? 680 : 600, cursor: "pointer", textAlign: "left" }}><Icono n={ico} s={18} style={{ color: sec === k ? "var(--accent)" : "inherit" }} />{t}</button>)}
        </div>)}</nav>
      </aside>
      <main ref={main} data-scroll className="ad-main">
        <div className="ad-ancho">
          {zona.subs.length > 1 && <div className="ad-pest" style={{ position: "sticky", top: 0, zIndex: 12 }}><Pestanas label={zona.t} items={zona.subs.map(([k, t]) => [k, t])} valor={sec} onCambio={ir} /></div>}
          <div key={sec + filtro} className="tx-vista"><Pantalla sec={sec} filtro={filtro} ir={ir} avisar={avisar} /></div>
        </div>
      </main>
      <nav aria-label="Zonas del panel" className="ad-abajo" style={NAV_FLOTANTE}>{ZONAS.map(z => { const on = z === zona; return (
        <button key={z.k} type="button" aria-current={on ? "page" : undefined} onClick={() => ir(z.subs[0][0])} style={{ flex: 1, minWidth: 0, border: "none", borderRadius: 22, background: on ? "var(--activo)" : "transparent", color: on ? "var(--accent)" : "var(--muted)", font: "inherit", fontSize: 11.5, fontWeight: 640, display: "grid", placeItems: "center", alignContent: "center", gap: 3, padding: 0, cursor: "pointer" }}><Icono n={z.ico} s={21} />{z.t}</button>); })}</nav>
    </div>
    {aviso && <div role="status" className="tx-aviso" style={{ position: "fixed", left: "50%", transform: "translateX(-50%)", top: "calc(14px + env(safe-area-inset-top))", zIndex: 400, width: "max-content", maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", padding: "13px 18px", borderRadius: 18, background: "var(--solido)", border: `1px solid ${aviso.mal ? "var(--red)" : "var(--green)"}`, boxShadow: "var(--sombra-alta)", color: aviso.mal ? "var(--red)" : "var(--text)", fontWeight: 660 }}>{aviso.t}</div>}
  </Capa>);
}

function Pantalla({ sec, filtro, ir, avisar }) {
  if (sec === "inicio") return <Inicio ir={ir} />;
  if (sec === "clientes") return <Clientes avisar={avisar} filtroInicial={filtro} />;
  if (sec === "planes") return <Planes avisar={avisar} />;
  if (sec === "descuentos") return <Descuentos avisar={avisar} />;
  if (sec === "comisiones" || sec === "facturas") return <Comisiones key={sec} vista={sec} avisar={avisar} />;
  if (sec === "errores") return <Errores avisar={avisar} />;
  if (sec === "registro") return <Registro />;
  return <Crecimiento key={sec} vista={sec} avisar={avisar} />;
}

/* ---------- Inicio: cómo va, qué falta por hacer y todo lo que se puede configurar ---------- */
function Inicio({ ir }) {
  const [resumen, cargar] = useDatos("resumen", () => rpc("admin_resumen"));
  const [planes] = useDatos("planes", () => rpc("admin_planes"));
  const [stripe] = useDatos("stripe", () => servidor({ accion: "estado_stripe" }));
  const [codigos] = useDatos("codigos", () => servidor({ accion: "codigos" }).then(r => r.codigos));
  const [comisiones] = useDatos("comisiones", () => servidor({ accion: "comisiones" }));
  const [crecimiento] = useDatos("crecimiento", () => rpc("admin_crecimiento"));
  const [todas, setTodas] = useState(false);
  const datos = { resumen, planes, stripe, codigos, comisiones, crecimiento };
  const tareas = porHacer(datos), R = resumenNegocio(datos), e = resumen?.por_estado || {};
  if (resumen === null) return <Cargando filas={4} />;
  if (resumen === false) return <NoCarga onReintentar={cargar}>Solo pueden verlo los administradores de TIXFAST.</NoCarga>;
  const kpi = [
    ["Ingresos al mes", eurosTxt(resumen.ingreso_mensual || 0), `${resumen.pagando || 0} pagando`, "clientes", "activa"],
    ["En prueba", e.prueba || 0, "Aún no pagan", "clientes", "prueba"],
    ["Cuentas", resumen.registrados || 0, `${resumen.altas_7d || 0} nuevas esta semana`, "clientes", "todas"],
    ["Activas", resumen.activos_7d || 0, "Han entrado en 7 días", "clientes", "todas"],
  ];
  const apartado = (k, ico, t) => <Fila ico={<Icono n={ico} s={18} />} t={t} sub={R[k]} onClick={() => ir(k)} />;
  const situacion = [["activa", "Pagando", resumen.pagando || 0, ESTADOS.activa.c], ["prueba", "En prueba", e.prueba || 0, ESTADOS.prueba.c], ["impagada", "Pago fallido", e.impagada || 0, "var(--red)"], ["cortesia", "Regaladas", e.cortesia || 0, ESTADOS.cortesia.c], ["fundador", "Fundador", e.fundador || 0, ESTADOS.fundador.c], ["sin_suscripcion", "Sin suscripción", (e.pendiente || 0) + (e.cancelada || 0) + (e.suspendida || 0), "var(--muted)"]];
  return (<>
    <Titulo t="Inicio" sub="Cómo va el negocio, qué falta por hacer y todo lo que se puede configurar." />
    <div className="ad-kpi">{kpi.map(([t, n, sub, s, f]) => <button key={t} type="button" onClick={() => ir(s, f)} style={{ ...K.card, font: "inherit", color: "var(--text)", textAlign: "left", cursor: "pointer" }}>
      <span style={{ display: "block", fontSize: 13.5, fontWeight: 640, color: "var(--muted)" }}>{t}</span>
      <span style={{ display: "block", fontSize: 28, fontWeight: 740, letterSpacing: "-.03em", fontVariantNumeric: "tabular-nums", lineHeight: 1.25, overflowWrap: "anywhere" }}>{n}</span>
      <span style={{ display: "block", fontSize: 13, color: "var(--muted)" }}>{sub}</span></button>)}</div>
    <div className="ad-dos">
      <div>
        <Grupo titulo={tareas.length ? `Por hacer (${tareas.length})` : "Por hacer"}>
          {tareas.length ? (todas || tareas.length <= 4 ? tareas : tareas.slice(0, 3)).map(x => <Fila key={x.k} ico={<Icono n={x.ico} s={18} style={{ color: x.tono === "rojo" ? "var(--red)" : "var(--amber)" }} />} t={x.t} sub={x.sub} onClick={() => ir(x.ir)} />) : <Fila ico={<Icono n="ok" s={18} style={{ color: "var(--green)" }} />} t="Todo en orden" sub="No hay nada pendiente ahora mismo" />}
          {!todas && tareas.length > 4 && <Fila t={`Ver ${tareas.length - 3} más`} onClick={() => setTodas(true)} sinFlecha />}
        </Grupo>
        <Grupo titulo="Configurar el negocio">
          {apartado("planes", "tarjeta", "Planes y precios")}
          {apartado("descuentos", "regalo", "Códigos de descuento")}
          {apartado("ofertas", "estrella", "Ofertas para retener")}
          {apartado("comisiones", "ticket", "Comisión por entrada")}
          {apartado("facturas", "recibo", "Datos fiscales y facturas")}
          {apartado("automaticos", "rayo", "Correos automáticos")}
        </Grupo>
      </div>
      <div>
        <Grupo titulo="Cuentas por situación">{situacion.map(([f, t, n, c]) => <Fila key={f} t={<span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><i aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 9, background: c }} />{t}</span>} valor={n} onClick={() => ir("clientes", f)} />)}</Grupo>
        {Object.keys(resumen.por_plan || {}).length > 0 && <Grupo titulo="Cuentas con acceso por plan">{Object.entries(resumen.por_plan).sort((a, b) => b[1] - a[1]).map(([t, n]) => <Fila key={t} t={t} valor={n} />)}</Grupo>}
        <Grupo titulo="Uso de la aplicación">
          <Fila t="Eventos creados" valor={resumen.eventos || 0} /><Fila t="Tickets en 30 días" valor={(resumen.ventas_30d || 0).toLocaleString("es-ES")} /><Fila t="Registros en 30 días" valor={resumen.altas_30d || 0} />
        </Grupo>
      </div>
    </div>
  </>);
}

/* ---------- Sistema: errores y registro ---------- */
function Errores({ avisar }) {
  const [lista, cargar] = useDatos("errores", () => rpc("admin_errores", { p_limite: 200 }).then(x => x || []));
  const [abierto, setAbierto] = useState(null);
  const grupos = useMemo(() => {
    const m = new Map();
    (lista || []).forEach(x => { const k = x.origen + "|" + x.mensaje, g = m.get(k) || { ...x, k, n: 0, cuentas: new Set() }; g.n++; if (x.email) g.cuentas.add(x.email); m.set(k, g); });
    return [...m.values()];
  }, [lista]);
  const limpiar = async () => { if (!await confirmar("¿Borrar los errores de hace más de 90 días?")) return; try { const n = await rpc("admin_limpiar_errores"); avisar(`✓ ${n} errores antiguos borrados`); cargar(); } catch (e) { avisar(e.message, true); } };
  return (<>
    <Titulo t="Errores" sub="Fallos de la aplicación, agrupados. Toca uno para ver el detalle.">{grupos.length > 0 && <button onClick={limpiar} style={K.btn}>Borrar los antiguos</button>}</Titulo>
    {lista === null && <Cargando />}{lista === false && <NoCarga onReintentar={cargar} />}
    {lista && !grupos.length && <Vacio ico={<Icono n="ok" s={28} />} t="Sin errores" sub="La aplicación funciona con normalidad." />}
    {grupos.length > 0 && <Grupo>{grupos.map(g => <div key={g.k}>
      <Fila t={g.mensaje} sub={`${g.origen} · último ${fecha(g.fecha, true)} · ${g.cuentas.size} ${g.cuentas.size === 1 ? "cuenta" : "cuentas"}`} onClick={() => setAbierto(abierto === g.k ? null : g.k)}><Badge e={{ t: `${g.n} ${g.n === 1 ? "vez" : "veces"}`, c: g.n > 5 ? "var(--red)" : "var(--amber)" }} /></Fila>
      {abierto === g.k && <div style={{ padding: "0 16px 14px", fontSize: 13, color: "var(--muted)", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{[...g.cuentas].slice(0, 10).join(", ")}{"\n"}Versión {g.version || "?"} · {g.ruta || ""}{"\n"}{g.agente || ""}{g.detalle ? "\n\n" + g.detalle : ""}</div>}
    </div>)}</Grupo>}
  </>);
}
function Registro() {
  const [lista, cargar] = useDatos("registro", () => rpc("admin_registro", { p_limite: 200 }).then(x => x || []));
  const detalle = (x) => { const d = x.detalle || {}; return x.accion === "precio" ? `: ${d.antes ?? "—"} → ${d.ahora} €` : d.codigo ? `: ${d.codigo}` : d.nombre && x.accion?.startsWith("plan_") ? `: ${d.nombre}` : x.accion === "plan_stripe" && d.plan ? `: ${d.plan}` : ""; };
  return (<>
    <Titulo t="Registro" sub="Todo lo que se ha cambiado desde este panel, y quién lo hizo." />
    {lista === null && <Cargando />}{lista === false && <NoCarga onReintentar={cargar} />}
    {lista && !lista.length && <Vacio t="Aún no hay cambios" />}
    {lista && lista.length > 0 && <Grupo>{lista.map((x, i) => <Fila key={i} t={(ACCIONES[x.accion] || x.accion) + detalle(x)} sub={`${fecha(x.fecha, true)} · ${x.cuenta || "plataforma"} · por ${x.admin || "—"}`} />)}</Grupo>}
  </>);
}
