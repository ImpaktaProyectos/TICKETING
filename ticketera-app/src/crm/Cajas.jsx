// ===================== CRM · CAJAS =====================
// Todas las cajas de la noche en un sitio:
//   · Con tickets (TPV): el punto de venta de siempre; sus números salen solos de las ventas y de la Z.
//   · Sin tickets: el camarero cobra directamente (efectivo y datáfono, solo datáfono o solo efectivo).
//     Durante la noche los socios apuntan desde el móvil lo que sale de cada caja (con hora y quién).
//     Al cierre se teclea lo contado y se ve el arqueo al momento; al cerrar, los ingresos entran solos
//     en Ingresos («Barras sin tickets») y los gastos ya están en Gastos. Nada se cuenta dos veces.
// Las cajas sin tickets no cuentan para el límite de barras del plan.
import { confirmar } from "../confirmar";
import React, { useMemo, useState } from "react";
import { money, r2, parseImporte, useIsMobile, C, Icon, Tile, Badge, Seg, Sheet, Field, MoneyInput, Seccion } from "./ui";
import { COBROS, cobroInfo, usaEfectivo, usaDatafono, conRecuento, arqueoCaja, salidasCaja, cajaTPV, comprobarCajas, resumenNoche, choqueConTPV, totalBilletes, BILLETES, MONEDAS } from "./cajasCalc";
import { CATS_GASTO, categoriaDe } from "../cierreNocheCalc";
import { previstosParaCaja } from "../gastosPrevistos";
import * as crm from "./crmdb";

const hora = (iso) => { try { return new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
const K_QUIEN = "tixfast_cajas_quien";
const quienGuardado = () => { try { return localStorage.getItem(K_QUIEN) || ""; } catch { return ""; } };
const guardarQuien = (q) => { try { localStorage.setItem(K_QUIEN, q || ""); } catch {} };
const txtImp = (v) => (v == null ? "" : String(v).replace(".", ","));
const signo = (v) => (v > 0 ? "+" : "") + money(v);
// Cada caja con su color (de los que ya usa la app; ni verde ni rojo, que son beneficio y pérdida)
const COLORES_CAJA = ["#3b82f6", "#a855f7", "#f97316", "#14b8a6", "#ec4899", "#eab308", "#6366f1", "#0ea5e9"];
const colorCaja = (i) => COLORES_CAJA[((i % COLORES_CAJA.length) + COLORES_CAJA.length) % COLORES_CAJA.length];
// Beneficio en verde, pérdida en rojo, cero en gris
const colorBen = (v) => (v == null ? "var(--muted)" : v > 0.004 ? "var(--green)" : v < -0.004 ? "var(--red)" : "var(--muted)");
const colorDesc = (d) => (d == null ? "var(--muted)" : Math.abs(d) < 0.005 ? "var(--green)" : d < 0 ? "var(--red)" : "var(--amber)");
const textoDesc = (d) => (d == null ? "Sin dato para comparar" : Math.abs(d) < 0.005 ? "Cuadra" : d < 0 ? `Faltan ${money(-d)}` : `Sobran ${money(d)}`);

export function Cajas({ ev, sales, closures, esInvitacion, socios = [], gastosCRM = [], gastosCajaTodos = [], cajasData, ingresos = [], flash, onRecargar, onCrearPuntoTPV, onIrTPV, onIrIngresos, onIrGastos }) {
  const isMobile = useIsMobile();
  const [nueva, setNueva] = useState(false);
  const [mov, setMov] = useState(null);        // caja en la que se apunta
  const [cierre, setCierre] = useState(null);  // caja que se cierra o se mira
  const [editar, setEditar] = useState(null);
  const [busy, setBusy] = useState(false);

  const cajas = useMemo(() => (cajasData?.cajas || []).filter(c => c.eventoId === ev.id), [cajasData, ev.id]);
  const movs = useMemo(() => (cajasData?.movs || []).filter(m => m.eventoId === ev.id), [cajasData, ev.id]);
  const ss = useMemo(() => sales.filter(s => s.eventId === ev.id), [sales, ev.id]);
  const tpv = useMemo(() => ev.puntos.map(p => cajaTPV(p, ss, (closures || []).filter(c => c.eventId === ev.id), esInvitacion)).filter(t => !t.punto.archivado || t.tickets > 0), [ev, ss, closures]);
  const R = useMemo(() => resumenNoche({ cajas, movs, tpv }), [cajas, movs, tpv]);
  const chk = useMemo(() => comprobarCajas(cajas, movs, ingresos), [cajas, movs, ingresos]);
  const conVentas = tpv.filter(t => t.tickets > 0).map(t => t.punto);

  const hacer = async (fn, okMsg) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); if (okMsg) flash(okMsg); await onRecargar(); return true; }
    catch (e) { flash(e?.mostrar ? e.message : navigator.onLine ? "No se ha podido guardar" : "Sin conexión: no se ha guardado", "warn"); return false; }
    finally { setBusy(false); }
  };

  if (cajasData === null) return (
    <section style={{ ...C.panel, textAlign: "center", padding: 26 }}>
      <Tile n="cash" c="var(--amber)" s={46} />
      <div style={{ fontWeight: 900, fontSize: 17, marginTop: 10 }}>Las cajas aún no están activadas</div>
      <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 6 }}>Falta un paso en la base de datos. Mientras tanto, el resto del CRM funciona como siempre.</div>
    </section>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* ===== Resumen de la noche ===== */}
      <section style={{ ...C.hero, padding: isMobile ? 16 : 22 }}>
        <div style={C.label}>Recaudado en las cajas</div>
        <div style={{ fontSize: isMobile ? 38 : 50, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, margin: "4px 0 6px" }}>{money(R.total)}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
          {R.abiertas > 0 ? `${R.abiertas} ${R.abiertas === 1 ? "caja abierta: cuenta" : "cajas abiertas: cuentan"} cuando se cierre${R.abiertas === 1 ? "" : "n"}.` : cajas.length + tpv.length ? "Todas las cajas cerradas." : "Aún no hay cajas en este evento."}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 8 }}>
          <Mini l="Con tickets (TPV)" v={money(R.conTickets.recaudado)} />
          <Mini l="Sin tickets" v={money(R.sinTickets.recaudado)} />
          <Mini l="Gastos de caja" v={money(R.sinTickets.gastos)} />
          {R.descuadre == null
            ? <Mini l="Beneficio sin tickets" v={money(R.sinTickets.beneficio)} c={colorBen(R.sinTickets.beneficio)} />
            : <Mini l="Descuadre" v={signo(R.descuadre)} c={colorDesc(R.descuadre)} />}
        </div>
        {R.sinTickets.quedaEfectivo != null && <QuedaEfectivo total v={R.sinTickets.quedaEfectivo}
          sub={`${R.sinTickets.cajasEfectivo === cajas.length ? "Todas las cajas" : `${R.sinTickets.cajasEfectivo} de ${cajas.length} cajas (las contadas o cerradas)`}${R.sinTickets.fondo > 0.004 ? ` · incluye ${money(R.sinTickets.fondo)} de fondo` : ""}`} />}
        {cajas.length > 0 && <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {cajas.map((c, i) => { const col = colorCaja(i); const a = arqueoCaja(c, movs); const ver = c.estado === "cerrada" || conRecuento(c); return (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 12, background: `color-mix(in srgb, ${col} 12%, var(--surface2))`, border: `1px solid color-mix(in srgb, ${col} 40%, var(--line))` }}>
              <span style={{ width: 10, height: 10, borderRadius: 99, background: col, flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nombre}</b>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>{c.estado === "cerrada" ? "Cerrada" : conRecuento(c) ? "Contada" : "Abierta"}{ver ? ` · entró ${money(a.recaudado)} · pagos ${money(a.gastos)}` : ""}{ver && a.quedaEfectivo != null ? ` · queda ${money(a.quedaEfectivo)} en efectivo` : ""}</span>
              </span>
              <b style={{ fontSize: 15, flexShrink: 0, color: ver ? colorBen(a.beneficio) : "var(--muted)" }}>{ver ? money(a.beneficio) : "—"}</b>
            </div>); })}
        </div>}
        <button onClick={() => setNueva(true)} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, marginTop: 14, fontSize: 15.5 }}><Icon n="plus" s={18} w={2.6} />Nueva caja</button>
      </section>

      {/* ===== Comprobación con Ingresos ===== */}
      {cajas.some(c => c.estado === "cerrada") || ingresos.some(i => i.origen === "caja") ? (
        <section style={{ ...C.panel, borderColor: chk.ok ? "color-mix(in srgb, var(--green) 45%, var(--line))" : "color-mix(in srgb, var(--red) 55%, var(--line))", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <Tile n={chk.ok ? "check" : "alert"} c={chk.ok ? "var(--green)" : "var(--red)"} s={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900 }}>{chk.ok ? "Cajas e Ingresos cuadran al céntimo" : "Cajas e Ingresos no cuadran"}</div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{chk.ok ? `Las cajas sin tickets cerradas suman ${money(chk.esperado)} y en Ingresos hay exactamente eso.` : `Las cajas dicen ${money(chk.esperado)} y en Ingresos hay ${money(chk.enIngresos)}.`}</div>
            {!chk.ok && chk.problemas.map((p, i) => <div key={i} style={{ fontSize: 13, color: "var(--red)", fontWeight: 700, marginTop: 4 }}>· {p.t}</div>)}
            {!chk.ok && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>Para arreglarlo: reabre esa caja y ciérrala otra vez (los ingresos se rehacen solos).</div>}
            {chk.ok && <button onClick={onIrIngresos} style={{ ...C.btnSm, marginTop: 8 }}><Icon n="wallet" s={14} />Ver en Ingresos</button>}
          </div>
        </section>
      ) : null}

      {/* ===== Sin tickets ===== */}
      <Seccion id="cajas-sin" i="cash" c="var(--amber)" t="Sin tickets" sub="El camarero cobra directamente. Se apunta lo que sale y se cuadra al cierre." total={money(R.sinTickets.recaudado)}>
        {cajas.length === 0 && <div style={C.empty}>Ninguna todavía. Toca «Nueva caja» y elige «Sin tickets».</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {cajas.map((c, i) => <CajaCard key={c.id} c={c} color={colorCaja(i)} movs={movs} isMobile={isMobile} busy={busy} gastosCRM={gastosCRM}
            onApuntar={() => setMov({ caja: c })} onCambiar={(m) => setMov({ caja: c, editar: m })} onEditar={() => setEditar(c)}
            onContar={() => setCierre({ id: c.id, modo: "contar" })} onCerrar={() => setCierre({ id: c.id, modo: c.estado === "cerrada" ? "ver" : "cerrar" })}
            onApuntarCerrada={async () => { if (await confirmar(`«${c.nombre}» está cerrada. Para apuntar o cambiar un pago hay que reabrirla: sus ingresos salen del CRM hasta que la vuelvas a cerrar (lo contado se conserva). ¿Reabrir?`)) hacer(() => crm.reabrirCaja(c.id), "Caja reabierta: apunta el pago y vuelve a cerrarla").then(ok => ok && setMov({ caja: { ...c, estado: "abierta" } })); }}
            onAnular={async (m) => { if (await confirmar(`¿Eliminar «${m.concepto || "este pago"}» de ${money(m.importe)}? Deja de contar, pero queda en la lista tachado con quién y cuándo lo eliminó.`)) hacer(() => crm.anularMovCaja(m.id, quienGuardado()), "Pago eliminado (queda en el historial)"); }} />)}
        </div>
      </Seccion>

      {/* ===== Con tickets (TPV) ===== */}
      <Seccion id="cajas-tpv" i="pos" t="Con tickets (TPV)" sub="Salen solas de las ventas y de la Z de cada punto de venta." total={money(R.conTickets.recaudado)}
        acciones={onIrTPV && <button onClick={onIrTPV} style={C.btnSm}><Icon n="pos" s={14} />Abrir el TPV</button>}>
        {tpv.length === 0 && <div style={C.empty}>Este evento no tiene puntos de venta en el TPV.</div>}
        {tpv.map(t => (
          <div key={t.punto.id} style={{ ...C.row, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <b style={{ display: "block" }}>{t.punto.name}</b>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{t.tickets} tickets · efectivo {money(t.efectivo)} · tarjeta {money(t.tarjeta)}{t.otros > 0.004 ? ` · otros ${money(t.otros)}` : ""}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {t.tickets === 0 ? <Badge>Sin ventas</Badge> : t.cerrada ? <Badge c="var(--green)">Z hecha</Badge> : <Badge c="var(--amber)">Sin Z</Badge>}
              {t.descuadre != null && <Badge c={colorDesc(t.descuadre)}>{textoDesc(t.descuadre)}</Badge>}
              <b style={{ minWidth: 80, textAlign: "right" }}>{money(t.total)}</b>
            </div>
          </div>
        ))}
        {tpv.some(t => t.tickets > 0 && !t.cerrada) && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>Las de «Sin Z» se cierran desde el TPV, con su cierre Z, como siempre.</div>}
      </Seccion>

      {nueva && <NuevaCaja ev={ev} conVentas={conVentas} busy={busy} onClose={() => setNueva(false)} onCrearPuntoTPV={onCrearPuntoTPV}
        onCrear={(x) => hacer(() => crm.saveCaja({ ...x, eventoId: ev.id, orden: cajas.length }), `Caja «${x.nombre}» creada`).then(ok => ok && setNueva(false))} />}
      {mov && <MovSheet caja={mov.caja} editar={mov.editar} ev={ev} socios={socios} gastosCRM={gastosCRM} gastosCajaTodos={gastosCajaTodos} busy={busy} onClose={() => setMov(null)}
        onGuardar={(x) => hacer(() => mov.editar
            ? crm.cambiarMovCaja({ id: mov.editar.id, nuevoId: x.id, importe: x.importe, concepto: x.concepto, categoria: x.categoria, crmGastoId: x.crmGastoId, por: x.por })
            : crm.apuntarMovCaja({ ...x, cajaId: mov.caja.id, eventoId: ev.id }),
          mov.editar ? `Pago cambiado: ${money(mov.editar.importe)} → ${money(x.importe)} (queda en el historial)` : x.tipo === "retirada" ? `Retirada apuntada · ${money(x.importe)}` : `Pago apuntado · ${money(x.importe)}`).then(ok => ok && setMov(null))} />}
      {cierre && cajas.find(c => c.id === cierre.id) && <CierreSheet caja={cajas.find(c => c.id === cierre.id)} color={colorCaja(cajas.findIndex(c => c.id === cierre.id))} modo={cierre.modo} movs={movs} socios={socios} busy={busy} onClose={() => setCierre(null)}
        onCerrar={async (v) => {
          const c = cajas.find(x => x.id === cierre.id);
          const ok = await hacer(async () => {
            if (usaEfectivo(c.cobro) && r2(v.fondo) !== r2(c.fondo)) await crm.saveCaja({ id: c.id, nombre: c.nombre, fondo: v.fondo });
            await crm.cerrarCaja(c.id, v);
          }, `Caja «${c.nombre}» cerrada · sus ingresos ya están en el CRM`);
          if (ok) setCierre(null);
        }}
        onRecuento={async (v) => {
          const c = cajas.find(x => x.id === cierre.id);
          const ok = await hacer(async () => {
            if (usaEfectivo(c.cobro) && r2(v.fondo) !== r2(c.fondo)) await crm.saveCaja({ id: c.id, nombre: c.nombre, fondo: v.fondo });
            await crm.guardarRecuento(c.id, v);
          }, `Recuento de «${c.nombre}» guardado · ya puedes ir pagando desde esta caja`);
          if (ok) setCierre(null);
        }}
        onReabrir={async () => { const c = cajas.find(x => x.id === cierre.id); if (await confirmar(`¿Reabrir «${c.nombre}»? Sus ingresos salen del CRM hasta que la vuelvas a cerrar. Lo contado se conserva para corregirlo.`)) hacer(() => crm.reabrirCaja(c.id), "Caja reabierta: corrige y vuelve a cerrarla").then(ok => ok && setCierre(null)); }} />}
      {editar && <EditarCaja caja={editar} nMovs={movs.filter(m => m.cajaId === editar.id).length} busy={busy} onClose={() => setEditar(null)}
        onGuardar={(x) => hacer(() => crm.saveCaja({ id: editar.id, ...x }), "Guardado").then(ok => ok && setEditar(null))}
        onBorrar={() => hacer(() => crm.deleteCaja(editar.id), "Caja borrada").then(ok => ok && setEditar(null))} />}
    </div>
  );
}

const Mini = ({ l, v, c }) => (
  <div style={{ padding: "9px 11px", borderRadius: 12, background: "var(--surface2)", border: "1px solid var(--line)", minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l}</div>
    <div style={{ fontWeight: 900, fontSize: 16.5, color: c || "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v}</div>
  </div>
);

// Efectivo que queda (en una caja o en todas). Negativo: se pagó más efectivo del que entró.
function QuedaEfectivo({ v, sub, total }) {
  const neg = v < -0.004;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: total ? 10 : 8, padding: total ? "12px 14px" : "10px 12px", borderRadius: 12, background: neg ? "color-mix(in srgb, var(--red) 12%, var(--surface2))" : "color-mix(in srgb, var(--green) 10%, var(--surface2))", border: `1px solid ${neg ? "var(--red)" : "color-mix(in srgb, var(--green) 40%, var(--line))"}` }}>
      <span style={{ minWidth: 0, fontWeight: 800, fontSize: total ? 14.5 : 13.5 }}>{total ? "Efectivo que queda en total" : "Efectivo que queda en la caja"}
        <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{neg ? `Se pagaron ${money(-v)} más del efectivo que entró${total ? "" : " en esta caja"}` : sub}</span>
        {neg && sub && <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{sub}</span>}
      </span>
      <b style={{ fontSize: total ? 22 : 19, flexShrink: 0, color: neg ? "var(--red)" : "var(--text)" }}>{money(v)}</b>
    </div>
  );
}

function CajaCard({ c, color, movs, isMobile, busy, gastosCRM, onApuntar, onCambiar, onContar, onCerrar, onEditar, onAnular, onApuntarCerrada }) {
  const [verTodo, setVerTodo] = useState(false);
  const cerrada = c.estado === "cerrada";
  const ef = usaEfectivo(c.cobro);
  const a = arqueoCaja(c, movs);
  const recuento = conRecuento(c);
  const lista = movs.filter(m => m.cajaId === c.id).slice().sort((x, y) => String(y.apuntadoEn || y.creadoEn).localeCompare(String(x.apuntadoEn || x.creadoEn)));
  const visibles = verTodo ? lista : lista.slice(0, 5);
  const porId = Object.fromEntries(lista.map(m => [m.id, m]));
  const sustituto = (id) => lista.find(m => m.sustituyeId === id);
  const nombreCRM = (id) => { const g = gastosCRM.find(x => x.id === id); return g ? (g.proveedor || g.concepto || g.categoria) : "gasto del CRM"; };
  // Pagado desde el recuento: lo que ha salido después de contar
  const pagadoDesde = recuento ? r2(a.salidas - a.antes) : 0;
  return (
    <div style={{ ...C.card, padding: isMobile ? 12 : 14, borderLeft: `5px solid ${color}`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 9%, transparent), transparent 55%), var(--surface)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Tile n={cobroInfo(c.cobro).i} c={color} s={38} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color }}>{c.nombre}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 3 }}>
            <Badge>{cobroInfo(c.cobro).corto}</Badge>
            {cerrada ? <Badge c="var(--green)">Cerrada{c.cerradaEn ? ` · ${hora(c.cerradaEn)}` : ""}</Badge> : recuento ? <Badge c="#3b82f6">Contada · {hora(c.contadoEn)}</Badge> : <Badge c="var(--amber)">Abierta</Badge>}
          </div>
        </div>
        <button onClick={onEditar} aria-label={`Opciones de ${c.nombre}`} style={{ ...C.btnSm, width: 44, justifyContent: "center", padding: 0 }}><Icon n="gear" s={16} /></button>
      </div>

      {cerrada ? (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(104px,1fr))", gap: 6, marginTop: 10 }}>
          <Mini l="Ha entrado" v={money(a.recaudado)} />
          <Mini l="Gastos" v={ef ? money(a.gastos) : "—"} />
          <Mini l={a.beneficio < -0.004 ? "Pérdida" : "Beneficio"} v={money(a.beneficio)} c={colorBen(a.beneficio)} />
        </div>
        {a.quedaEfectivo != null && <QuedaEfectivo v={a.quedaEfectivo}
          sub={a.queda != null ? "Contado al cerrar" : `${a.fondo > 0.004 ? `Fondo ${money(a.fondo)} + ` : ""}entró ${money(a.efectivo)} − pagado ${money(a.salidas)}`} />}
      </>) : recuento ? (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(104px,1fr))", gap: 6, marginTop: 10 }}>
          <Mini l="Contado" v={money(r2((ef ? a.contado || 0 : 0) + a.tarjeta))} />
          <Mini l="Pagado" v={ef ? money(pagadoDesde) : "—"} />
          <Mini l={a.beneficio < -0.004 ? "Pérdida" : "Beneficio"} v={money(a.beneficio)} c={colorBen(a.beneficio)} />
        </div>
        {ef && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginTop: 8, padding: "10px 12px", borderRadius: 12, background: a.pagadoDeMas ? "color-mix(in srgb, var(--red) 12%, var(--surface2))" : "color-mix(in srgb, var(--green) 10%, var(--surface2))", border: `1px solid ${a.pagadoDeMas ? "var(--red)" : "color-mix(in srgb, var(--green) 40%, var(--line))"}` }}>
          <span style={{ fontWeight: 800, fontSize: 13.5 }}>Efectivo que debe haber ahora<span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{a.pagadoDeMas ? "Se ha pagado más de lo contado" : `Contado ${money(a.contado || 0)} − pagado ${money(pagadoDesde)}`}</span></span>
          <b style={{ fontSize: 19, color: a.pagadoDeMas ? "var(--red)" : "var(--text)" }}>{money(a.quedaCajon)}</b>
        </div>}
      </>) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(104px,1fr))", gap: 6, marginTop: 10 }}>
          <Mini l="Fondo" v={ef ? money(c.fondo) : "—"} />
          <Mini l="Pagado" v={ef ? money(a.gastos) : "—"} />
          <Mini l="Beneficio" v="Al contar" c="var(--muted)" />
        </div>
      )}

      {lista.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {visibles.map(m => { const sus = m.anulado ? sustituto(m.id) : null; const orig = m.sustituyeId ? porId[m.sustituyeId] : null; return (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: "1px solid var(--line)" }}>
              <span style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 800, width: 42, flexShrink: 0, opacity: m.anulado ? .55 : 1 }}>{hora(m.apuntadoEn || m.creadoEn)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 14, textDecoration: m.anulado ? "line-through" : "none", opacity: m.anulado ? .55 : 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.concepto || (m.tipo === "retirada" ? "Retirada" : "Pago")}</b>
                <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
                  {m.tipo === "retirada" ? "Retirada · no es gasto" : categoriaDe(m).t}{m.creadoPor ? ` · ${m.creadoPor}` : ""}{m.crmGastoId ? ` · salda «${nombreCRM(m.crmGastoId)}»` : ""}
                </span>
                {m.anulado && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: sus ? "#3b82f6" : "var(--red)" }}>
                  {sus ? `Cambiado a ${money(sus.importe)}` : "Eliminado"}{m.anuladoPor ? ` por ${m.anuladoPor}` : ""}{m.anuladoEn ? ` a las ${hora(m.anuladoEn)}` : ""}</span>}
                {orig && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#3b82f6" }}>Corregido: antes {money(orig.importe)}</span>}
              </span>
              <b style={{ fontSize: 14.5, flexShrink: 0, opacity: m.anulado ? .55 : 1, textDecoration: m.anulado ? "line-through" : "none" }}>{m.tipo === "retirada" ? "" : "−"}{money(m.importe)}</b>
              {!m.anulado && !cerrada && <>
                <button disabled={busy} onClick={() => onCambiar(m)} aria-label={`Cambiar «${m.concepto || "pago"}»`} style={{ ...C.btnSm, width: 40, minHeight: 44, justifyContent: "center", padding: 0 }}><Icon n="edit" s={15} /></button>
                <button disabled={busy} onClick={() => onAnular(m)} aria-label={`Eliminar «${m.concepto || "pago"}»`} style={{ ...C.btnSm, width: 40, minHeight: 44, justifyContent: "center", padding: 0 }}><Icon n="trash" s={15} /></button>
              </>}
            </div>); })}
          {lista.length > 5 && <button onClick={() => setVerTodo(v => !v)} style={{ ...C.btnSm, marginTop: 4, width: "100%", justifyContent: "center" }}>{verTodo ? "Ver menos" : `Ver los ${lista.length}`}</button>}
        </div>
      )}

      {cerrada ? (
        <div style={{ display: "grid", gridTemplateColumns: ef ? "1fr 1fr" : "1fr", gap: 8, marginTop: 10 }}>
          {ef && <button disabled={busy} onClick={onApuntarCerrada} style={{ ...C.btnGhost, minHeight: 46 }}><Icon n="minus" s={16} w={2.4} />Apuntar pago</button>}
          <button disabled={busy} onClick={onCerrar} style={{ ...C.btnGhost, minHeight: 46 }}><Icon n="eye" s={16} />Ver cierre</button>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
          {ef && <button disabled={busy} onClick={onApuntar} style={{ ...C.btnGhost, minHeight: 46 }}><Icon n="minus" s={16} w={2.4} />Apuntar pago</button>}
          <button disabled={busy} onClick={onContar} style={{ ...C.btnGhost, minHeight: 46, gridColumn: ef ? "auto" : "1 / -1" }}><Icon n="cash" s={16} />{recuento ? "Volver a contar" : "Contar"}</button>
          <button disabled={busy} onClick={onCerrar} style={{ ...C.btnPrimary, minHeight: 46, gridColumn: "1 / -1" }}><Icon n="lock" s={16} />Cerrar caja</button>
        </div>
      )}
    </div>
  );
}

/* ---------- Nueva caja ---------- */
function NuevaCaja({ ev, conVentas, busy, onClose, onCrear, onCrearPuntoTPV }) {
  const [tipo, setTipo] = useState(null);        // "tpv" | "manual"
  const [cobro, setCobro] = useState("mixto");
  const [nombre, setNombre] = useState("");
  const [fondo, setFondo] = useState("");
  const choque = tipo === "manual" ? choqueConTPV(nombre, conVentas) : null;
  const crear = () => {
    const n = nombre.trim();
    if (!n) return;
    if (tipo === "tpv") { if (onCrearPuntoTPV(n)) onClose(); return; }
    onCrear({ nombre: n, cobro, fondo: usaEfectivo(cobro) ? parseImporte(fondo) : 0 });
  };
  const Opcion = ({ k, i, t, d }) => (
    <button type="button" onClick={() => setTipo(k)} aria-pressed={tipo === k} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", padding: 14, borderRadius: 14, cursor: "pointer", font: "inherit", color: "var(--text)",
      border: `2px solid ${tipo === k ? "var(--accent)" : "var(--line)"}`, background: tipo === k ? "color-mix(in srgb, var(--accent) 10%, var(--surface2))" : "var(--surface2)" }}>
      <Tile n={i} s={40} />
      <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 15.5 }}>{t}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{d}</span></span>
    </button>
  );
  return (
    <Sheet title="Nueva caja" onClose={onClose}
      footer={tipo && <button disabled={busy || !nombre.trim()} onClick={crear} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, opacity: nombre.trim() ? 1 : .5 }}>{tipo === "tpv" ? "Crear punto de venta en el TPV" : "Crear caja"}</button>}>
      <Field l="¿Cómo se cobra en esta caja?">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Opcion k="tpv" i="pos" t="Con tickets (TPV)" d="Se crea el punto de venta en el TPV. Al hacer su Z, los números salen solos." />
          <Opcion k="manual" i="cash" t="Sin tickets" d="El camarero cobra directamente. Al cierre apuntas lo contado." />
        </div>
      </Field>
      {tipo === "manual" && (
        <Field l="Forma de cobro">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {COBROS.map(o => (
              <button key={o.k} type="button" onClick={() => setCobro(o.k)} aria-pressed={cobro === o.k} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "8px 12px", borderRadius: 12, cursor: "pointer", font: "inherit", fontWeight: 800, color: "var(--text)", textAlign: "left",
                border: `2px solid ${cobro === o.k ? "var(--accent)" : "var(--line)"}`, background: cobro === o.k ? "color-mix(in srgb, var(--accent) 10%, var(--surface2))" : "var(--surface2)" }}>
                <Icon n={o.i} s={18} /><span style={{ flex: 1 }}>{o.t}</span>{cobro === o.k && <Icon n="check" s={18} c="var(--accent)" w={2.6} />}
              </button>
            ))}
          </div>
        </Field>
      )}
      {tipo && <Field l="Nombre">
        <input value={nombre} onChange={e => setNombre(e.target.value.slice(0, 60))} placeholder={tipo === "tpv" ? "Taquilla, Barra 1…" : "Barra 1, Barra VIP…"} style={C.input} />
        {choque && <div style={{ fontSize: 12.5, color: "var(--amber)", fontWeight: 700, marginTop: 6 }}>En el TPV ya hay «{choque.name}» con ventas. Si es la misma barra, no la crees aquí: lo vendido se contaría dos veces.</div>}
      </Field>}
      {tipo === "manual" && usaEfectivo(cobro) && <Field l="Fondo de cambio con el que empieza (opcional)"><MoneyInput value={fondo} onChange={setFondo} /></Field>}
      {tipo === "manual" && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Las cajas sin tickets no cuentan para el límite de barras de tu plan.</div>}
      {tipo === "tpv" && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Le pondrás los productos desde el TPV, como siempre. Cuenta para el límite de barras de tu plan.</div>}
    </Sheet>
  );
}

/* ---------- Apuntar lo que sale de una caja (desde el móvil, durante la noche) ---------- */
function MovSheet({ caja, editar, ev, socios, gastosCRM, gastosCajaTodos, busy, onClose, onGuardar }) {
  // editar: pago que se cambia (se anula y se apunta el nuevo enlazado: queda el historial)
  const gPrev = editar?.crmGastoId ? gastosCRM.find(g => g.id === editar.crmGastoId) : null;
  const [tipo, setTipo] = useState(editar?.tipo || "gasto");
  const [imp, setImp] = useState(editar ? txtImp(editar.importe) : "");
  const [concepto, setConcepto] = useState(editar && !gPrev ? editar.concepto : "");
  const [cat, setCat] = useState(editar && editar.tipo === "gasto" ? editar.categoria : "");
  const [prev, setPrev] = useState(gPrev ? { id: gPrev.id, nombre: gPrev.proveedor || gPrev.concepto || gPrev.categoria, cat: editar.categoria, previsto: gPrev.previsto } : null);   // gasto previsto del CRM que salda
  const [quien, setQuien] = useState(quienGuardado);
  const [id] = useState(uid);                   // el mismo id en cada reintento: nunca se apunta dos veces
  const importe = parseImporte(imp);
  const previstos = useMemo(() => {
    const l = previstosParaCaja(gastosCRM, gastosCajaTodos, ev.id).filter(p => p.estado === "pendiente");
    return prev && !l.some(p => p.id === prev.id) ? [prev, ...l] : l;
  }, [gastosCRM, gastosCajaTodos, ev.id]);
  const activos = socios.filter(s => s.activo !== false);
  const guardar = () => {
    if (!(importe > 0)) return;
    guardarQuien(quien);
    onGuardar({ id, tipo, importe, concepto: concepto.trim() || (prev ? prev.nombre : tipo === "retirada" ? "Retirada de efectivo" : ""), categoria: tipo === "retirada" ? "retirada" : (prev ? prev.cat : cat), crmGastoId: tipo === "gasto" && prev ? prev.id : null, por: quien });
  };
  return (
    <Sheet title={editar ? `Cambiar pago · ${caja.nombre}` : caja.nombre} onClose={onClose}
      footer={<button disabled={busy || !(importe > 0)} onClick={guardar} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, opacity: importe > 0 ? 1 : .5 }}>{editar ? "Guardar el cambio" : tipo === "retirada" ? "Apuntar retirada" : "Apuntar pago"}{importe > 0 ? ` · ${money(importe)}` : ""}</button>}>
      {editar
        ? <div style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.45 }}>Antes: <b style={{ color: "var(--text)" }}>{editar.concepto || "Pago"} · {money(editar.importe)}</b>{editar.creadoPor ? ` (apuntado por ${editar.creadoPor} a las ${hora(editar.creadoEn)})` : ""}. El pago anterior queda en la lista tachado, con quién y cuándo lo cambió.</div>
        : <Field l="¿Qué sale de la caja?"><Seg full opciones={[{ k: "gasto", t: "Un pago", i: "receipt" }, { k: "retirada", t: "Retirada", i: "cash" }]} valor={tipo} onChange={(k) => { setTipo(k); if (k === "retirada") setPrev(null); }} /></Field>}
      {tipo === "retirada" && <div style={{ fontSize: 12.5, color: "var(--muted)", margin: "-8px 0 14px" }}>Dinero que se saca para guardarlo (caja fuerte, banco…). No es un gasto: sigue siendo del evento y cuenta como recaudado.</div>}
      <Field l="Importe"><MoneyInput big autoFocus value={imp} onChange={setImp} /></Field>
      {tipo === "gasto" && previstos.length > 0 && (
        <Field l="¿Es un pago que ya estaba previsto en Gastos?">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {[{ id: null, nombre: "No, es un gasto nuevo" }, ...previstos].map(p => { const on = (prev?.id || null) === p.id; return (
              <button key={p.id || "no"} type="button" onClick={() => setPrev(p.id ? p : null)} aria-pressed={on} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 46, padding: "8px 12px", borderRadius: 12, cursor: "pointer", font: "inherit", color: "var(--text)", textAlign: "left",
                border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, background: on ? "color-mix(in srgb, var(--accent) 10%, var(--surface2))" : "var(--surface2)" }}>
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14 }}>{p.nombre}</b>{p.detalle && <span style={{ fontSize: 12, color: "var(--muted)" }}>{p.detalle}</span>}</span>
                {p.previsto != null && <b style={{ fontSize: 13.5, color: "var(--muted)" }}>{money(p.previsto)}</b>}
              </button>); })}
          </div>
          {prev && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>Quedará pagado en Gastos con el importe real{prev.previsto != null && importe > 0 && Math.abs(importe - prev.previsto) > 0.004 ? ` (${money(importe)} en vez de ${money(prev.previsto)})` : ""}. No se cuenta dos veces.</div>}
        </Field>
      )}
      {!prev && <Field l="Concepto"><input value={concepto} onChange={e => setConcepto(e.target.value.slice(0, 120))} placeholder={tipo === "retirada" ? "A la caja fuerte" : "Hielo, taxi del DJ…"} style={C.input} /></Field>}
      {tipo === "gasto" && !prev && (
        <Field l="Tipo de gasto">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {CATS_GASTO.filter(x => !x.noGasto).map(x => <button key={x.k} type="button" onClick={() => setCat(cat === x.k ? "" : x.k)} aria-pressed={cat === x.k} style={{ ...C.seg, ...(cat === x.k ? C.segOn : {}) }}>{x.t}</button>)}
          </div>
        </Field>
      )}
      <Field l="¿Quién lo apunta?" mb={6}>
        {activos.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {activos.map(s => <button key={s.id} type="button" onClick={() => setQuien(quien === s.nombre ? "" : s.nombre)} aria-pressed={quien === s.nombre} style={{ ...C.seg, ...(quien === s.nombre ? C.segOn : {}) }}>{s.nombre}</button>)}
          </div>
        ) : <input value={quien} onChange={e => setQuien(e.target.value.slice(0, 60))} placeholder="Tu nombre" style={C.input} />}
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>Se guarda con la hora exacta. Este móvil lo recuerda para la próxima vez.</div>
      </Field>
    </Sheet>
  );
}

/* ---------- Contar, cerrar y ver el cierre de una caja sin tickets ---------- */
// Al terminar la noche:
//   1. «Contar» (sigue abierta): efectivo y datáfono. Lo apuntado hasta entonces ya había salido de la caja.
//   2. Se paga a la gente desde la caja: cada pago se descuenta de lo contado.
//   3. «Cerrar»: se pone el efectivo que queda y se ve si cuadra con lo que debería quedar.
// Ingresos = efectivo que ha entrado (contado − fondo + lo pagado antes de contar) + datáfono.
// Beneficio = ingresos − pagos (gastos) de la caja. Si no se contó antes, al cerrar se pone lo que queda y se suman los pagos.
function ContarBilletes({ billetes, onCambio }) {
  const pon = (d, n) => {
    const b = { ...billetes, [String(d)]: Math.max(0, Math.min(9999, Math.floor(Number(String(n).replace(/\D/g, "")) || 0))) };
    if (!b[String(d)]) delete b[String(d)];
    onCambio(b, totalBilletes(b));
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 6, marginTop: 8 }}>
      {[...BILLETES, ...MONEDAS].map(d => (
        <label key={d} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface2)", minHeight: 44 }}>
          <span style={{ fontWeight: 900, fontSize: 13, minWidth: 40 }}>{d >= 1 ? `${d} €` : `${Math.round(d * 100)} c`}</span>
          <span style={{ color: "var(--muted)", fontSize: 12 }}>×</span>
          <input inputMode="numeric" aria-label={`Cantidad de ${d >= 1 ? d + " euros" : Math.round(d * 100) + " céntimos"}`} value={billetes[String(d)] || ""} onChange={e => pon(d, e.target.value)} placeholder="0"
            style={{ ...C.input, padding: "6px 4px", fontSize: 16, textAlign: "center", minWidth: 0, width: "100%" }} />
        </label>))}
      <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 800 }}>Total contado: {money(totalBilletes(billetes))}</div>
    </div>
  );
}

function CierreSheet({ caja, color = "var(--accent)", modo, movs, socios, busy, onClose, onCerrar, onRecuento, onReabrir }) {
  const cerrada = caja.estado === "cerrada";
  const m = cerrada ? "ver" : modo;                  // contar | cerrar | ver
  const ef = usaEfectivo(caja.cobro);
  const recuento = conRecuento(caja);
  const s = salidasCaja(movs, caja.id);
  const salidas = r2(s.gastos + s.retiradas);
  const fmt = (x) => (x == null ? "" : Number(x).toFixed(2).replace(".", ","));
  const [v, setV] = useState({
    fondo: txtImp(caja.fondo || ""), facturado: txtImp(caja.facturado),
    efectivo: m === "contar" ? fmt(caja.efectivo) : "", datafono: m === "contar" || !recuento ? fmt(caja.datafono) : "",
  });
  const [billetes, setBilletes] = useState(m === "contar" ? (caja.billetes || {}) : {});
  const [verBilletes, setVerBilletes] = useState(false);
  const [quien, setQuien] = useState(quienGuardado);
  const val = (k) => (v[k] === "" ? null : parseImporte(v[k]));
  const set = (k) => (x) => setV(o => ({ ...o, [k]: x }));

  // Lo que se calcula según el paso
  let vals;
  if (m === "ver") vals = null;
  else if (m === "contar") vals = { fondo: val("fondo") || 0, efectivo: val("efectivo"), datafono: val("datafono"), facturado: val("facturado"), salidasAntes: salidas, queda: null };
  else if (recuento) vals = { fondo: caja.fondo, efectivo: caja.efectivo, datafono: caja.datafono, facturado: caja.facturado, salidasAntes: caja.salidasAntes ?? 0, queda: ef ? val("efectivo") : null };
  else vals = { fondo: val("fondo") || 0, efectivo: val("efectivo"), datafono: val("datafono"), facturado: val("facturado"), salidasAntes: salidas, queda: ef ? val("efectivo") : null };
  const a = arqueoCaja(caja, movs, vals);
  const faltaQueda = m === "cerrar" && recuento && ef && a.queda == null;
  const listo = m === "contar" ? (a.contado != null || a.datafono != null) && !a.negativo : a.listo && !faltaQueda;
  const datos = vals && { ...vals, billetes: Object.keys(billetes).length ? billetes : null, por: quien };

  const Linea = ({ l, v: x, b, c, sub }) => (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: "1px solid var(--line)" }}>
      <span style={{ minWidth: 0 }}><span style={{ fontWeight: b ? 900 : 700 }}>{l}</span>{sub && <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{sub}</span>}</span>
      <b style={{ flexShrink: 0, fontSize: b ? 17 : 15, color: c || "var(--text)" }}>{x}</b>
    </div>
  );
  const campoEfectivo = (label, placeholder) => (
    <Field l={label}>
      <MoneyInput value={v.efectivo} onChange={(x) => { set("efectivo")(x); setBilletes({}); }} placeholder={placeholder} />
      <button type="button" onClick={() => setVerBilletes(x => !x)} style={{ ...C.btnSm, marginTop: 8 }}><Icon n="cash" s={14} />{verBilletes ? "Ocultar billetes" : "Contar billete a billete"}</button>
      {verBilletes && <ContarBilletes billetes={billetes} onCambio={(b, t) => { setBilletes(b); set("efectivo")(t.toFixed(2).replace(".", ",")); }} />}
    </Field>
  );
  const titulo = m === "contar" ? `Contar · ${caja.nombre}` : m === "cerrar" ? `Cerrar · ${caja.nombre}` : `Cierre · ${caja.nombre}`;
  const cuadre = a.facturado != null && a.descuadre != null ? a.descuadre : a.cuadreCaja;

  return (
    <Sheet title={titulo} onClose={onClose}
      footer={m === "ver"
        ? <button disabled={busy} onClick={onReabrir} style={{ ...C.btnGhost, width: "100%", minHeight: 50 }}><Icon n="refresh" s={16} />Reabrir para corregir</button>
        : m === "contar"
          ? <button disabled={busy || !listo} onClick={() => { guardarQuien(quien); onRecuento(datos); }} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, opacity: listo ? 1 : .5 }}>Guardar recuento · la caja sigue abierta</button>
          : <button disabled={busy || !listo} onClick={() => { guardarQuien(quien); onCerrar(datos); }} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, opacity: listo ? 1 : .5 }}>
              {faltaQueda ? "Pon el efectivo que queda" : a.faltan.length ? `Falta ${a.faltan.includes("efectivo") ? "el efectivo" : "el datáfono"}` : a.negativo ? "Revisa el efectivo" : "Cerrar caja"}
            </button>}>

      {/* Resumen en directo */}
      <div style={{ ...C.hero, padding: 14, marginBottom: 16, borderLeft: `5px solid ${color}` }}>
        <div style={C.label}>{a.beneficio < -0.004 ? "Pérdida de la caja" : "Beneficio de la caja"}</div>
        <div style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.05, color: colorBen(a.beneficio) }}>{money(a.beneficio)}</div>
        <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 6, color: "var(--muted)" }}>Ha entrado {money(a.recaudado)} − pagos {money(a.gastos)}</div>
        {cuadre != null && <div style={{ fontSize: 14, fontWeight: 900, marginTop: 4, color: colorDesc(cuadre) }}>{textoDesc(cuadre)}{a.facturado != null && a.descuadre != null ? ` respecto a lo facturado (${money(a.facturado)})` : " en la caja al cerrar"}</div>}
      </div>

      {m === "contar" && <>
        <div style={{ fontSize: 13, color: "var(--muted)", margin: "-4px 0 14px", lineHeight: 1.45 }}>Cuenta todo lo que hay ahora, antes de pagar a nadie. La caja sigue abierta: luego cada pago se descuenta de lo contado y al final la cierras con lo que quede.</div>
        {ef && <Field l="Fondo de cambio con el que empezó"><MoneyInput value={v.fondo} onChange={set("fondo")} /></Field>}
        {ef && campoEfectivo("Efectivo que hay ahora (billetes y monedas, con el fondo)", "0,00")}
        {usaDatafono(caja.cobro) && <Field l="Total del datáfono (su cierre)"><MoneyInput value={v.datafono} onChange={set("datafono")} placeholder="0,00" /></Field>}
        <Field l="Total facturado (opcional: lo que marca la caja registradora)"><MoneyInput value={v.facturado} onChange={set("facturado")} placeholder="Si lo tienes" /></Field>
        {ef && salidas > 0.004 && <div style={{ fontSize: 12.5, color: "var(--muted)", margin: "-6px 0 12px" }}>Los pagos ya apuntados ({money(salidas)}) cuentan como hechos antes de contar: ese dinero ya no está en la caja.</div>}
      </>}

      {m === "cerrar" && recuento && <>
        <div style={{ ...C.card, padding: 12, marginBottom: 14 }}>
          <div style={{ fontWeight: 900, marginBottom: 4 }}>Recuento de las {hora(caja.contadoEn)}{caja.contadoPor ? ` · ${caja.contadoPor}` : ""}</div>
          <div style={{ fontSize: 13.5, color: "var(--muted)" }}>{ef ? `Efectivo ${money(caja.efectivo || 0)}` : ""}{ef && usaDatafono(caja.cobro) ? " · " : ""}{usaDatafono(caja.cobro) ? `Datáfono ${money(caja.datafono || 0)}` : ""}</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>¿Está mal? Cierra esto y toca «Volver a contar».</div>
        </div>
        {ef && campoEfectivo("Efectivo que queda ahora en la caja (después de pagar)", "Obligatorio")}
        {ef && <div style={{ fontSize: 13, color: "var(--muted)", margin: "-6px 0 12px" }}>Debería quedar <b style={{ color: "var(--text)" }}>{money(a.quedaCajon)}</b>: contado {money(a.contado || 0)} − pagado después {money(r2(a.salidas - a.antes))}.</div>}
      </>}

      {m === "cerrar" && !recuento && <>
        <div style={{ fontSize: 13, color: "var(--muted)", margin: "-4px 0 14px", lineHeight: 1.45 }}>No se ha contado antes: pon lo que queda ahora. Los pagos apuntados ({money(salidas)}) se suman, porque ese dinero salió de la caja.</div>
        {ef && <Field l="Fondo de cambio con el que empezó"><MoneyInput value={v.fondo} onChange={set("fondo")} /></Field>}
        {ef && campoEfectivo("Efectivo que queda ahora en la caja (con el fondo)", "Obligatorio")}
        {usaDatafono(caja.cobro) && <Field l="Total del datáfono (su cierre)"><MoneyInput value={v.datafono} onChange={set("datafono")} placeholder="Obligatorio" /></Field>}
        <Field l="Total facturado (opcional: lo que marca la caja registradora)"><MoneyInput value={v.facturado} onChange={set("facturado")} placeholder="Si lo tienes" /></Field>
      </>}

      <div style={{ marginBottom: 14 }}>
        {ef && <>
          <Linea l={a.antes > 0.004 && !recuento && m !== "contar" ? "Efectivo que quedaba" : "Efectivo contado"} v={a.contado == null ? "—" : money(a.contado)} />
          {a.fondo > 0 && <Linea l="− Fondo de cambio" v={money(a.fondo)} sub="Ya estaba en la caja: no es ingreso" />}
          {a.antes > 0.004 && <Linea l="+ Pagado antes de contar" v={money(a.antes)} sub={a.legado ? "Caja cerrada con la cuenta antigua" : "Ese dinero ya había salido de la caja"} c={a.legado ? "var(--amber)" : undefined} />}
          <Linea l="= Efectivo que ha entrado" v={money(a.efectivo)} b c={a.negativo ? "var(--red)" : undefined} />
        </>}
        {usaDatafono(caja.cobro) && <Linea l={ef ? "+ Datáfono" : "Datáfono"} v={a.datafono == null ? "—" : money(a.tarjeta)} b={!ef} />}
        <Linea l="= Total que ha entrado (va a Ingresos)" v={money(a.recaudado)} b />
        <Linea l="− Pagos de la caja" v={money(a.gastos)} sub={`${s.items.filter(x => x.tipo === "gasto").length} apuntados · cuentan en Gastos`} />
        <Linea l={a.beneficio < -0.004 ? "= Pérdida de la caja" : "= Beneficio de la caja"} v={money(a.beneficio)} b c={colorBen(a.beneficio)} />
        {ef && a.retiradas > 0 && <Linea l="Retiradas (guardado aparte)" v={money(a.retiradas)} sub="No es gasto: sigue siendo del evento" />}
        {ef && a.queda != null && <>
          <Linea l="Debería quedar en la caja" v={money(a.quedaCajon)} />
          <Linea l="Queda de verdad" v={money(a.queda)} />
          <Linea l={textoDesc(a.cuadreCaja)} v={signo(a.cuadreCaja)} b c={colorDesc(a.cuadreCaja)} />
        </>}
        {a.facturado != null && <Linea l="Facturado" v={money(a.facturado)} />}
        {a.facturado != null && a.descuadre != null && <Linea l="Descuadre con lo facturado" v={signo(a.descuadre)} b c={colorDesc(a.descuadre)} />}
      </div>

      {m === "ver"
        ? <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Cerrada {caja.cerradaEn ? `a las ${hora(caja.cerradaEn)}` : ""}{caja.cerradaPor ? ` por ${caja.cerradaPor}` : ""}. Sus ingresos están en Ingresos, en «Barras sin tickets». Para cambiar algo, reábrela.</div>
        : <Field l={m === "contar" ? "¿Quién cuenta?" : "¿Quién cierra?"} mb={4}>
            {socios.filter(x => x.activo !== false).length > 0
              ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{socios.filter(x => x.activo !== false).map(x => <button key={x.id} type="button" onClick={() => setQuien(quien === x.nombre ? "" : x.nombre)} aria-pressed={quien === x.nombre} style={{ ...C.seg, ...(quien === x.nombre ? C.segOn : {}) }}>{x.nombre}</button>)}</div>
              : <input value={quien} onChange={e => setQuien(e.target.value.slice(0, 60))} placeholder="Tu nombre" style={C.input} />}
          </Field>}
    </Sheet>
  );
}

/* ---------- Cambiar nombre o fondo, o borrar ---------- */
function EditarCaja({ caja, nMovs, busy, onClose, onGuardar, onBorrar }) {
  const [nombre, setNombre] = useState(caja.nombre);
  const [fondo, setFondo] = useState(txtImp(caja.fondo || ""));
  const cerrada = caja.estado === "cerrada";
  return (
    <Sheet title="Caja" onClose={onClose}
      footer={<button disabled={busy || !nombre.trim()} onClick={() => onGuardar({ nombre: nombre.trim(), ...(cerrada || !usaEfectivo(caja.cobro) ? {} : { fondo: parseImporte(fondo) }) })} style={{ ...C.btnPrimary, width: "100%", minHeight: 50 }}>Guardar</button>}>
      <Field l="Nombre"><input value={nombre} onChange={e => setNombre(e.target.value.slice(0, 60))} style={C.input} /></Field>
      <Field l="Forma de cobro"><div style={{ fontWeight: 800 }}>{cobroInfo(caja.cobro).t}</div><div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>No se cambia: si te equivocaste, borra la caja y créala otra vez.</div></Field>
      {usaEfectivo(caja.cobro) && !cerrada && <Field l="Fondo de cambio"><MoneyInput value={fondo} onChange={setFondo} /></Field>}
      {cerrada
        ? <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Está cerrada: para borrarla o cambiar el fondo, reábrela primero.</div>
        : <button disabled={busy} onClick={async () => { if (await confirmar(`¿Borrar «${caja.nombre}»${nMovs ? ` y sus ${nMovs} movimientos apuntados` : ""}? No se puede deshacer.`)) onBorrar(); }} style={{ ...C.btnGhost, width: "100%", minHeight: 46, color: "var(--red)" }}><Icon n="trash" s={16} />Borrar caja</button>}
    </Sheet>
  );
}
