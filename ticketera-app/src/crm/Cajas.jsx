// ===================== CRM · CAJAS =====================
// Todas las cajas de la noche en un sitio:
//   · Con tickets (TPV): el punto de venta de siempre; sus números salen solos de las ventas y de la Z.
//   · Sin tickets: el camarero cobra directamente (efectivo y datáfono, solo datáfono o solo efectivo).
//     Durante la noche los socios apuntan desde el móvil lo que sale de cada caja (con hora y quién).
//     Al cierre se teclea lo contado y se ve el arqueo al momento; al cerrar, los ingresos entran solos
//     en Ingresos («Barras sin tickets») y los gastos ya están en Gastos. Nada se cuenta dos veces.
// Las cajas sin tickets no cuentan para el límite de barras del plan.
import React, { useMemo, useState } from "react";
import { money, r2, parseImporte, useIsMobile, C, Icon, Tile, Badge, Seg, Sheet, Field, MoneyInput, Seccion } from "./ui";
import { COBROS, cobroInfo, usaEfectivo, usaDatafono, arqueoCaja, salidasCaja, cajaTPV, comprobarCajas, resumenNoche, choqueConTPV, totalBilletes, BILLETES, MONEDAS } from "./cajasCalc";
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
            ? <Mini l="Beneficio sin tickets" v={money(R.sinTickets.beneficio)} c={R.sinTickets.beneficio < 0 ? "var(--red)" : "var(--green)"} />
            : <Mini l="Descuadre" v={signo(R.descuadre)} c={colorDesc(R.descuadre)} />}
        </div>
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
          {cajas.map(c => <CajaCard key={c.id} c={c} movs={movs} isMobile={isMobile} busy={busy} gastosCRM={gastosCRM}
            onApuntar={() => setMov(c)} onCerrar={() => setCierre(c)} onEditar={() => setEditar(c)}
            onAnular={(m) => { if (window.confirm(`¿Anular «${m.concepto || "este movimiento"}» de ${money(m.importe)}? Deja de contar (queda en la lista tachado).`)) hacer(() => crm.anularMovCaja(m.id, quienGuardado()), "Anulado"); }} />)}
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
      {mov && <MovSheet caja={mov} ev={ev} socios={socios} gastosCRM={gastosCRM} gastosCajaTodos={gastosCajaTodos} busy={busy} onClose={() => setMov(null)}
        onGuardar={(x) => hacer(() => crm.apuntarMovCaja({ ...x, cajaId: mov.id, eventoId: ev.id }), x.tipo === "retirada" ? `Retirada apuntada · ${money(x.importe)}` : `Gasto apuntado · ${money(x.importe)}`).then(ok => ok && setMov(null))} />}
      {cierre && <CierreSheet caja={cajas.find(c => c.id === cierre.id) || cierre} movs={movs} socios={socios} busy={busy} onClose={() => setCierre(null)}
        onCerrar={async (v) => {
          const c = cierre;
          const ok = await hacer(async () => {
            if (usaEfectivo(c.cobro) && r2(v.fondo) !== r2(c.fondo)) await crm.saveCaja({ id: c.id, nombre: c.nombre, fondo: v.fondo });
            await crm.cerrarCaja(c.id, v);
          }, `Caja «${c.nombre}» cerrada · sus ingresos ya están en el CRM`);
          if (ok) setCierre(null);
        }}
        onRecuento={async (v) => {
          const c = cierre;
          const ok = await hacer(async () => {
            if (usaEfectivo(c.cobro) && r2(v.fondo) !== r2(c.fondo)) await crm.saveCaja({ id: c.id, nombre: c.nombre, fondo: v.fondo });
            await crm.guardarRecuento(c.id, v);
          }, `Recuento de «${c.nombre}» guardado · la caja sigue abierta`);
          if (ok) setCierre(null);
        }}
        onReabrir={() => { if (window.confirm(`¿Reabrir «${cierre.nombre}»? Sus ingresos salen del CRM hasta que la vuelvas a cerrar. Lo contado se conserva para corregirlo.`)) hacer(() => crm.reabrirCaja(cierre.id), "Caja reabierta: corrige y vuelve a cerrarla"); }} />}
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

function CajaCard({ c, movs, isMobile, busy, gastosCRM, onApuntar, onCerrar, onEditar, onAnular }) {
  const [verTodo, setVerTodo] = useState(false);
  const cerrada0 = c.estado === "cerrada";
  // Abierta y sin dato de cuándo se contó: se cuenta antes de pagar (lo normal)
  const a = arqueoCaja(c, movs, cerrada0 ? null : { ...c, salidasAntes: c.salidasAntes ?? 0 });
  // Abierta con recuento guardado: ya se ve lo que ha entrado y el beneficio mientras se paga
  const contada = c.estado !== "cerrada" && (c.contadoEn || c.efectivo != null || c.datafono != null) && !a.faltan.length;
  const lista = movs.filter(m => m.cajaId === c.id).slice().reverse();
  const visibles = verTodo ? lista : lista.slice(0, 4);
  const cerrada = c.estado === "cerrada";
  const nombreCRM = (id) => { const g = gastosCRM.find(x => x.id === id); return g ? (g.proveedor || g.concepto || g.categoria) : "gasto del CRM"; };
  return (
    <div style={{ ...C.card, padding: isMobile ? 12 : 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Tile n={cobroInfo(c.cobro).i} c={cerrada ? "var(--green)" : "var(--amber)"} s={38} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nombre}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 3 }}>
            <Badge>{cobroInfo(c.cobro).corto}</Badge>
            {cerrada ? <Badge c="var(--green)">Cerrada{c.cerradaEn ? ` · ${hora(c.cerradaEn)}` : ""}</Badge> : <Badge c="var(--amber)">Abierta</Badge>}
          </div>
        </div>
        <button onClick={onEditar} aria-label={`Opciones de ${c.nombre}`} style={{ ...C.btnSm, width: 44, justifyContent: "center", padding: 0 }}><Icon n="edit" s={16} /></button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(104px,1fr))", gap: 6, marginTop: 10 }}>
        <Mini l={cerrada ? "Ha entrado" : contada ? "Contado" : "Fondo"} v={cerrada || contada ? money(a.recaudado) : usaEfectivo(c.cobro) ? money(c.fondo) : "—"} />
        <Mini l="Gastos" v={usaEfectivo(c.cobro) ? money(a.gastos) : "—"} />
        <Mini l="Beneficio" v={cerrada || contada ? money(a.beneficio) : "Al contar"} c={cerrada || contada ? (a.beneficio < 0 ? "var(--red)" : "var(--green)") : "var(--muted)"} />
      </div>

      {lista.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {visibles.map(m => (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: "1px solid var(--line)", opacity: m.anulado ? .5 : 1 }}>
              <span style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 800, width: 42, flexShrink: 0 }}>{hora(m.creadoEn)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 14, textDecoration: m.anulado ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.concepto || (m.tipo === "retirada" ? "Retirada" : "Gasto")}</b>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {m.tipo === "retirada" ? "Retirada · no es gasto" : categoriaDe(m).t}{m.creadoPor ? ` · ${m.creadoPor}` : ""}{m.crmGastoId ? ` · salda «${nombreCRM(m.crmGastoId)}»` : ""}{m.anulado ? " · anulado" : ""}
                </span>
              </span>
              <b style={{ fontSize: 14.5, flexShrink: 0 }}>{m.tipo === "retirada" ? "" : "−"}{money(m.importe)}</b>
              {!m.anulado && !cerrada && <button disabled={busy} onClick={() => onAnular(m)} aria-label="Anular" style={{ ...C.btnSm, width: 44, justifyContent: "center", padding: 0 }}><Icon n="x" s={15} /></button>}
            </div>
          ))}
          {lista.length > 4 && <button onClick={() => setVerTodo(v => !v)} style={{ ...C.btnSm, marginTop: 4, width: "100%", justifyContent: "center" }}>{verTodo ? "Ver menos" : `Ver los ${lista.length}`}</button>}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        {!cerrada && usaEfectivo(c.cobro) && <button disabled={busy} onClick={onApuntar} style={{ ...C.btnGhost, flex: 1, minHeight: 46 }}><Icon n="minus" s={16} w={2.4} />Apuntar gasto</button>}
        <button disabled={busy} onClick={onCerrar} style={{ ...(cerrada ? C.btnGhost : C.btnPrimary), flex: 1, minHeight: 46 }}><Icon n={cerrada ? "eye" : "lock"} s={16} />{cerrada ? "Ver cierre" : "Contar / cerrar"}</button>
      </div>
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
function MovSheet({ caja, ev, socios, gastosCRM, gastosCajaTodos, busy, onClose, onGuardar }) {
  const [tipo, setTipo] = useState("gasto");
  const [imp, setImp] = useState("");
  const [concepto, setConcepto] = useState("");
  const [cat, setCat] = useState("");
  const [prev, setPrev] = useState(null);       // gasto previsto del CRM que salda
  const [quien, setQuien] = useState(quienGuardado);
  const [id] = useState(uid);                   // el mismo id en cada reintento: nunca se apunta dos veces
  const importe = parseImporte(imp);
  const previstos = useMemo(() => previstosParaCaja(gastosCRM, gastosCajaTodos, ev.id).filter(p => p.estado === "pendiente"), [gastosCRM, gastosCajaTodos, ev.id]);
  const activos = socios.filter(s => s.activo !== false);
  const guardar = () => {
    if (!(importe > 0)) return;
    guardarQuien(quien);
    onGuardar({ id, tipo, importe, concepto: concepto.trim() || (prev ? prev.nombre : tipo === "retirada" ? "Retirada de efectivo" : ""), categoria: tipo === "retirada" ? "retirada" : (prev ? prev.cat : cat), crmGastoId: tipo === "gasto" && prev ? prev.id : null, por: quien });
  };
  return (
    <Sheet title={caja.nombre} onClose={onClose}
      footer={<button disabled={busy || !(importe > 0)} onClick={guardar} style={{ ...C.btnPrimary, width: "100%", minHeight: 50, opacity: importe > 0 ? 1 : .5 }}>{tipo === "retirada" ? "Apuntar retirada" : "Apuntar gasto"}{importe > 0 ? ` · ${money(importe)}` : ""}</button>}>
      <Field l="¿Qué sale de la caja?"><Seg full opciones={[{ k: "gasto", t: "Un gasto", i: "receipt" }, { k: "retirada", t: "Retirada", i: "cash" }]} valor={tipo} onChange={(k) => { setTipo(k); if (k === "retirada") setPrev(null); }} /></Field>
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

/* ---------- Recuento y cierre de una caja sin tickets: arqueo en directo ---------- */
// Se cuenta (billetes y datáfono) y después se paga al personal desde la caja. La cuenta:
//   efectivo que ha entrado = contado − fondo + lo que ya se había pagado al contar
//   ingresos = efectivo que ha entrado + datáfono · beneficio = ingresos − gastos de la caja
function CierreSheet({ caja, movs, socios, busy, onClose, onCerrar, onRecuento, onReabrir }) {
  const cerrada = caja.estado === "cerrada";
  const s = salidasCaja(movs, caja.id);
  const salidas = r2(s.gastos + s.retiradas);
  const [v, setV] = useState({ fondo: txtImp(caja.fondo || ""), efectivo: txtImp(caja.efectivo), datafono: txtImp(caja.datafono), facturado: txtImp(caja.facturado) });
  // Lo que ya se había pagado de la caja cuando se contó: por defecto, nada (se cuenta antes de pagar)
  const [antes, setAntes] = useState(caja.salidasAntes != null ? Math.min(caja.salidasAntes, salidas) : 0);
  const [billetes, setBilletes] = useState(caja.billetes || {});
  const [verBilletes, setVerBilletes] = useState(false);
  const [quien, setQuien] = useState(quienGuardado);
  const val = (k) => (v[k] === "" ? null : parseImporte(v[k]));
  const vals = cerrada ? caja : { fondo: val("fondo") || 0, efectivo: val("efectivo"), datafono: val("datafono"), facturado: val("facturado"), salidasAntes: antes };
  const a = arqueoCaja(caja, movs, vals);
  const set = (k) => (x) => setV(o => ({ ...o, [k]: x }));
  const ponBillete = (d, n) => {
    const b = { ...billetes, [String(d)]: Math.max(0, Math.min(9999, Math.floor(Number(String(n).replace(/\D/g, "")) || 0))) };
    if (!b[String(d)]) delete b[String(d)];
    setBilletes(b);
    setV(o => ({ ...o, efectivo: totalBilletes(b).toFixed(2).replace(".", ",") }));
  };
  const activos = socios.filter(x => x.activo !== false);
  const ef = usaEfectivo(caja.cobro);
  const datos = { fondo: vals.fondo, efectivo: vals.efectivo, datafono: vals.datafono, facturado: vals.facturado, salidasAntes: ef ? a.antes : null, billetes: Object.keys(billetes).length ? billetes : null, por: quien };
  const Linea = ({ l, v: x, b, c, sub }) => (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: "1px solid var(--line)" }}>
      <span style={{ minWidth: 0 }}><span style={{ fontWeight: b ? 900 : 700 }}>{l}</span>{sub && <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{sub}</span>}</span>
      <b style={{ flexShrink: 0, fontSize: b ? 17 : 15, color: c || "var(--text)" }}>{x}</b>
    </div>
  );
  const Opcion = ({ on, t, sub, onClick }) => (
    <button type="button" onClick={onClick} aria-pressed={on} style={{ display: "block", width: "100%", minHeight: 48, padding: "8px 12px", borderRadius: 12, cursor: "pointer", font: "inherit", color: "var(--text)", textAlign: "left",
      border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, background: on ? "color-mix(in srgb, var(--accent) 10%, var(--surface2))" : "var(--surface2)" }}>
      <b style={{ display: "block", fontSize: 14 }}>{t}</b>{sub && <span style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</span>}
    </button>
  );
  const parcial = antes > 0.004 && antes < salidas - 0.004;
  return (
    <Sheet title={`${cerrada ? "Cierre" : "Contar o cerrar"} · ${caja.nombre}`} onClose={onClose}
      footer={cerrada
        ? <button disabled={busy} onClick={onReabrir} style={{ ...C.btnGhost, width: "100%", minHeight: 50 }}><Icon n="refresh" s={16} />Reabrir para corregir</button>
        : <div style={{ display: "grid", gridTemplateColumns: "1fr 1.35fr", gap: 8 }}>
            <button disabled={busy || a.contado == null && a.datafono == null} onClick={() => { guardarQuien(quien); onRecuento(datos); }} style={{ ...C.btnGhost, minHeight: 50, opacity: a.contado == null && a.datafono == null ? .5 : 1 }}>Guardar recuento</button>
            <button disabled={busy || !a.listo} onClick={() => { guardarQuien(quien); onCerrar(datos); }} style={{ ...C.btnPrimary, minHeight: 50, opacity: a.listo ? 1 : .5 }}>
              {a.faltan.length ? `Falta ${a.faltan.includes("efectivo") ? "el efectivo" : "el datáfono"}` : a.negativo ? "Revisa el efectivo" : `Cerrar · ${money(a.recaudado)}`}
            </button>
          </div>}>
      {/* Arqueo en directo */}
      <div style={{ ...C.hero, padding: 14, marginBottom: 16 }}>
        <div style={C.label}>Beneficio de la caja</div>
        <div style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.05, color: a.beneficio < 0 ? "var(--red)" : "var(--text)" }}>{money(a.beneficio)}</div>
        <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 6, color: "var(--muted)" }}>
          Ha entrado {money(a.recaudado)}{ef ? ` (efectivo ${money(a.efectivo)}` : ""}{ef && usaDatafono(caja.cobro) ? ` + datáfono ${money(a.tarjeta)}` : ""}{ef ? ")" : ""} − gastos {money(a.gastos)}
        </div>
        {a.facturado != null && !a.faltan.length && <div style={{ fontSize: 13.5, fontWeight: 800, marginTop: 4, color: colorDesc(a.descuadre) }}>{textoDesc(a.descuadre)} respecto a lo facturado ({money(a.facturado)})</div>}
        {!cerrada && caja.contadoEn && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>Recuento guardado a las {hora(caja.contadoEn)}{caja.contadoPor ? ` por ${caja.contadoPor}` : ""}.</div>}
      </div>

      {!cerrada && <>
        {ef && <Field l="Fondo de cambio con el que empezó"><MoneyInput value={v.fondo} onChange={set("fondo")} /></Field>}
        {ef && <Field l="Efectivo contado en la caja (billetes y monedas, con el fondo)">
          <MoneyInput value={v.efectivo} onChange={(x) => { set("efectivo")(x); setBilletes({}); }} placeholder="Obligatorio para cerrar" />
          <button type="button" onClick={() => setVerBilletes(x => !x)} style={{ ...C.btnSm, marginTop: 8 }}><Icon n="cash" s={14} />{verBilletes ? "Ocultar billetes" : "Contar billete a billete"}</button>
          {verBilletes && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 6, marginTop: 8 }}>
            {[...BILLETES, ...MONEDAS].map(d => (
              <label key={d} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface2)", minHeight: 44 }}>
                <span style={{ fontWeight: 900, fontSize: 13, minWidth: 40 }}>{d >= 1 ? `${d} €` : `${Math.round(d * 100)} c`}</span>
                <span style={{ color: "var(--muted)", fontSize: 12 }}>×</span>
                <input inputMode="numeric" aria-label={`Cantidad de ${d >= 1 ? d + " euros" : Math.round(d * 100) + " céntimos"}`} value={billetes[String(d)] || ""} onChange={e => ponBillete(d, e.target.value)} placeholder="0"
                  style={{ ...C.input, padding: "6px 4px", fontSize: 16, textAlign: "center", minWidth: 0, width: "100%" }} />
              </label>))}
            <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 800 }}>Total contado: {money(totalBilletes(billetes))}</div>
          </div>}
        </Field>}
        {usaDatafono(caja.cobro) && <Field l="Total del datáfono (su cierre)"><MoneyInput value={v.datafono} onChange={set("datafono")} placeholder="Obligatorio para cerrar" /></Field>}
        {ef && salidas > 0.004 && <Field l={`Cuando contaste, ¿ya habías pagado lo apuntado de esta caja (${money(salidas)})?`}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Opcion on={antes <= 0.004} t="No, conté antes de pagar" sub="Lo contado es todo lo que entró" onClick={() => setAntes(0)} />
            {parcial && <Opcion on t={`Ya había pagado ${money(antes)}`} sub="Lo apuntado hasta el recuento guardado" onClick={() => setAntes(antes)} />}
            <Opcion on={antes >= salidas - 0.004} t="Sí, conté después de pagar" sub="Lo contado es lo que quedó: se suman los pagos" onClick={() => setAntes(salidas)} />
          </div>
        </Field>}
        <Field l="Total facturado (opcional: lo que marca la caja registradora)"><MoneyInput value={v.facturado} onChange={set("facturado")} placeholder="Si lo tienes" /></Field>
      </>}

      <div style={{ marginBottom: 14 }}>
        {ef && <>
          <Linea l="Efectivo contado" v={a.contado == null ? "—" : money(a.contado)} />
          {a.fondo > 0 && <Linea l="− Fondo de cambio" v={money(a.fondo)} />}
          {a.antes > 0.004 && <Linea l="+ Ya pagado al contar" v={money(a.antes)} sub={a.legado ? "Caja cerrada con la cuenta antigua: se tomó todo lo apuntado como ya pagado" : "Ese dinero ya no estaba en la caja"} c={a.legado ? "var(--amber)" : undefined} />}
          <Linea l="= Efectivo que ha entrado" v={money(a.efectivo)} b c={a.negativo ? "var(--red)" : undefined} />
        </>}
        {usaDatafono(caja.cobro) && <Linea l={ef ? "+ Datáfono" : "Datáfono"} v={a.datafono == null ? "—" : money(a.tarjeta)} b={!ef} />}
        <Linea l="= Total que ha entrado (va a Ingresos)" v={money(a.recaudado)} b />
        <Linea l="− Gastos pagados de la caja" v={money(a.gastos)} sub={`${s.items.filter(m => m.tipo === "gasto").length} apuntados · cuentan en Gastos`} />
        <Linea l="= Beneficio de la caja" v={money(a.beneficio)} b c={a.beneficio < 0 ? "var(--red)" : "var(--green)"} />
        {ef && a.quedaCajon != null && <Linea l="Debe quedar en la caja ahora" v={money(a.quedaCajon)} c={a.pagadoDeMas ? "var(--red)" : undefined}
          sub={a.pagadoDeMas ? "Se ha pagado más efectivo del que había: revisa lo contado y los pagos" : `Fondo + efectivo que ha entrado − gastos${a.retiradas > 0 ? ` − retiradas (${money(a.retiradas)}, guardado aparte)` : ""}`} />}
        {a.facturado != null && <Linea l="Facturado" v={money(a.facturado)} />}
        {a.facturado != null && !a.faltan.length && <Linea l="Descuadre" v={signo(a.descuadre)} b c={colorDesc(a.descuadre)} />}
      </div>

      {cerrada
        ? <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Cerrada {caja.cerradaEn ? `a las ${hora(caja.cerradaEn)}` : ""}{caja.cerradaPor ? ` por ${caja.cerradaPor}` : ""}. Sus ingresos están en Ingresos, en «Barras sin tickets». Para cambiar algo, reábrela.</div>
        : <Field l="¿Quién cuenta?" mb={4}>
            {activos.length > 0
              ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{activos.map(x => <button key={x.id} type="button" onClick={() => setQuien(quien === x.nombre ? "" : x.nombre)} aria-pressed={quien === x.nombre} style={{ ...C.seg, ...(quien === x.nombre ? C.segOn : {}) }}>{x.nombre}</button>)}</div>
              : <input value={quien} onChange={e => setQuien(e.target.value.slice(0, 60))} placeholder="Tu nombre" style={C.input} />}
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>«Guardar recuento» apunta lo contado y la caja sigue abierta para ir pagando. Al cerrar, lo que ha entrado pasa solo a Ingresos; si luego hay que corregir, se reabre sin duplicar.</div>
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
        : <button disabled={busy} onClick={() => { if (window.confirm(`¿Borrar «${caja.nombre}»${nMovs ? ` y sus ${nMovs} movimientos apuntados` : ""}? No se puede deshacer.`)) onBorrar(); }} style={{ ...C.btnGhost, width: "100%", minHeight: 46, color: "var(--red)" }}><Icon n="trash" s={16} />Borrar caja</button>}
    </Sheet>
  );
}
