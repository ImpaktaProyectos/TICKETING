// ===================== CRM · GASTOS =====================
// Presupuesto vivo: cada gasto tiene importe previsto y real, quién lo pagó y su estado.
// Los gastos de caja del TPV se muestran aquí en solo lectura (se registran en la barra).
import React, { useMemo, useState } from "react";
import { money, r2, fechaCorta, parseImporte, useIsMobile, C, Icon, Tile, Avatar, Badge, Seg, Head, Sheet, Field, IconGrid, CategoriaDesplegable, MoneyInput, Seccion, Grupo, usePlegado } from "./ui";
import { Vacio, Pill } from "./Ingresos";
import { GCATS, CAJA_CAT, COMIS_CAT, IVA_CAT, gcatInfo, catsGasto, esAuto } from "./categorias";
import { importe, ivaGasto, ivaDe, TIPOS_IVA } from "./fiscal";
import { aplicarCaja } from "../gastosPrevistos";
import { ConfirmarPago } from "../ConfirmarPago";
import { Icono as IcoUI, enTexto as ikUI } from "../iconos";

export { GCATS, CAJA_CAT, gcatInfo } from "./categorias";
export { importe } from "./fiscal";
const ESTADOS = [{ k: "previsto", t: "Previsto", i: "edit", c: "#838aa0", ink: "#fff" }, { k: "confirmado", t: "Confirmado", i: "hand", c: "#3b82f6", ink: "#fff" }, { k: "pagado", t: "Pagado", i: "check", c: "var(--green)", ink: "#04241b" }];
const HIJOS = [{ k: "Transporte", i: "truck", c: "#8b5cf6" }, { k: "Alojamiento", i: "home", c: "#f97316" }, { k: "Dietas", i: "bottle", c: "#ff5a3c" }, { k: "Hospitalidad (rider)", t: "Rider", i: "sparkle", c: "#eab308" }, { k: "Otros", i: "dots", c: "#838aa0" }];
// Un artista puede estar guardado como «artista» o como gasto normal en la categoría Artistas
const esArtistaG = (g) => g.tipo === "artista" || g.categoria === "Artistas";
// Gastos habituales de un artista, siempre a la vista en su ficha
const EXTRAS = [["Transporte", "Desplazamiento"], ["Alojamiento", "Hotel"], ["Dietas", "Dietas"], ["Hospitalidad (rider)", "Rider"], ["Otros", "Otros gastos"]];
const isEntrada = (g) => g && g.tipo === "entrada";
const numTxt = (v) => (v == null ? "" : String(v).replace(".", ","));
const cleanNum = (t, max = 12) => t.replace(/[^\d.,]/g, "").slice(0, max);

// Totales de gastos de un evento (lo usan Gastos y el resumen de socios)
// auto = líneas automáticas (comisiones e IVA a Hacienda) calculadas en fiscal.js
// Los pagos de caja que liquidan un gasto previsto cuentan en ese gasto (importe real), no aparte en «Caja de las barras».
export function totalesGastos(ev, gastosIn, gastosCaja, auto = []) {
  const gastos = aplicarCaja(gastosIn, gastosCaja, ev.id);
  const ids = new Set(gastos.map(g => g.id));
  // Las retiradas de efectivo (categoría «retirada») no son gasto: el dinero sigue siendo del evento
  const caja = (gastosCaja || []).filter(g => g.eventId === ev.id && !g.voided && !isEntrada(g) && g.categoria !== "retirada" && !(g.crmGastoId && ids.has(g.crmGastoId))).map(g => ({ ...g, categoria: CAJA_CAT }));
  const cajaTotal = r2(caja.reduce((t, g) => t + g.importe, 0));
  const previsto = r2(gastos.reduce((t, g) => t + (g.previsto || 0), 0));
  const real = r2(gastos.reduce((t, g) => t + (g.real || 0), 0) + cajaTotal);
  const autoTotal = r2((auto || []).reduce((t, a) => t + a.importe, 0));
  const total = r2(gastos.reduce((t, g) => t + importe(g), 0) + cajaTotal + autoTotal);
  const pendiente = r2(gastos.filter(g => g.estado !== "pagado").reduce((t, g) => t + importe(g), 0));
  const porCat = {};
  gastos.forEach(g => { const k = g.categoria; porCat[k] = porCat[k] || { previsto: 0, real: 0, total: 0, n: 0 }; porCat[k].previsto += g.previsto || 0; porCat[k].real += g.real || 0; porCat[k].total += importe(g); porCat[k].n++; });
  if (caja.length) porCat[CAJA_CAT] = { previsto: 0, real: cajaTotal, total: cajaTotal, n: caja.length };
  (auto || []).forEach(a => { const c = porCat[a.categoria] = porCat[a.categoria] || { previsto: 0, real: 0, total: 0, n: 0, auto: true }; c.total = r2(c.total + a.importe); c.n++; });
  const pagadoSocio = {};
  gastos.filter(g => g.pagadoPor).forEach(g => { pagadoSocio[g.pagadoPor] = r2((pagadoSocio[g.pagadoPor] || 0) + importe(g)); });
  return { caja, cajaTotal, previsto, real, total, pendiente, porCat, pagadoSocio, auto: auto || [], autoTotal };
}


export function Gastos({ ev, events, gastos, G, F, socios, socioById, ingresosTotal, busy, onSave, onDelete, onCopiar, onAjustes, onPagado, onFoto, onVerFoto }) {
  const isMobile = useIsMobile();
  const [form, setForm] = useState(null);      // { tipo, gasto, padre }
  const [copiar, setCopiar] = useState(false);
  // ✓ pagado: primero se confirma cuánto se pagó (lo previsto con un toque, o se cambia el importe)
  const [pagar, setPagar] = useState(null);
  const nombreGasto = (g) => { const p = g.padreId ? gastos.find(x => x.id === g.padreId) : null; return `${p ? (p.proveedor || p.concepto) + " · " : ""}${g.proveedor || g.concepto || g.categoria}`; };
  const pedirPago = onPagado ? (g, v) => (v ? setPagar(g) : onPagado(g, false)) : null;
  const top = gastos.filter(g => !g.padreId);
  const hijosDe = (id) => gastos.filter(g => g.padreId === id);
  const totalArtista = (a) => r2(importe(a) + hijosDe(a.id).reduce((t, h) => t + importe(h), 0));
  const beneficio = r2(ingresosTotal - G.total);
  const cats = Object.entries(G.porCat).sort((a, b) => b[1].total - a[1].total);
  const maxCat = Math.max(1, ...cats.map(([, v]) => Math.max(Math.abs(v.total), v.previsto)));
  const ivaOn = !!F?.iva?.activo;
  const otrosEventos = events.filter(e => e.id !== ev.id);
  const adelantos = Object.entries(G.pagadoSocio).filter(([, v]) => v > 0);
  const maxRes = Math.max(1, ingresosTotal, G.total);

  // Cuántos gastos hay y cuántos están pagados en cada categoría (los extras de cada artista cuentan aparte)
  const n = gastos.length + G.caja.length;
  const cuentaCat = (k, items) => {
    if (k === CAJA_CAT) return { total: G.caja.length, pagados: G.caja.length };
    if (esAuto(k)) return { total: 0, pagados: 0 };
    const todos = items.flatMap(g => [g, ...hijosDe(g.id)]);
    return { total: todos.length, pagados: todos.filter(g => g.estado === "pagado").length };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* ===== Gasto total del evento (arriba del todo) ===== */}
      <section style={{ ...C.hero, padding: isMobile ? 16 : 22 }}>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.1fr 1fr", gap: isMobile ? 14 : 28, alignItems: "center" }}>
          <div>
            <div style={C.label}>Gastos de {ev.name}</div>
            <div style={{ fontSize: isMobile ? 38 : 50, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4, color: "var(--text)" }}>{money(G.total)}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{gastos.length + G.caja.length} {gastos.length + G.caja.length === 1 ? "gasto" : "gastos"}. Cada uno cuenta por su importe real; si aún no lo tiene, por el previsto.{ivaOn ? " Sin IVA." : ""}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Barra t="Presupuesto previsto" v={G.previsto} max={Math.max(1, G.previsto, G.total)} c="var(--muted)" i="scale" />
            <Barra t="Gastos" v={G.total} max={Math.max(1, G.previsto, G.total)} c={G.previsto && G.total > G.previsto + 0.005 ? "var(--red)" : "var(--accent)"} i="receipt" />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : `repeat(${G.cajaTotal > 0 ? 3 : 2},minmax(0,1fr))`, gap: 8, marginTop: 16 }}>
          <Mini l="Gastado real" v={money(G.real)} sub={G.previsto ? `${Math.round(G.real / G.previsto * 100)} % del previsto` : null} c={G.previsto && G.real > G.previsto ? "var(--red)" : undefined} />
          <Mini l="Pendiente de pagar" v={money(G.pendiente)} c={G.pendiente ? "var(--amber)" : undefined} />
          {G.cajaTotal > 0 && <Mini l="Sacado de las cajas" v={money(G.cajaTotal)} />}
        </div>
        {(ivaOn || F?.comisionTotal > 0) && (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 8, marginTop: 8 }}>
            {F.comisionTotal > 0 && <Mini l="Comisiones" v={money(F.comisionTotal)} c="var(--rose)" />}
            {ivaOn && <Mini l={F.iva.neto >= 0 ? "IVA a Hacienda" : "IVA a devolver"} v={money(Math.abs(F.iva.neto))} sub="estimado" />}
            {ivaOn && <Mini l="Con factura" v={money(F.iva.conFactura)} sub={`${F.iva.nConFactura} ${F.iva.nConFactura === 1 ? "gasto" : "gastos"} · IVA ${money(F.iva.soportado)}`} />}
            {ivaOn && <Mini l="Sin factura" v={money(F.iva.sinFactura)} sub={`${F.iva.nSinFactura} ${F.iva.nSinFactura === 1 ? "gasto" : "gastos"}`} c={F.iva.sinFactura > 0 ? "var(--amber)" : undefined} />}
          </div>
        )}
      </section>

      {/* ===== Añadir ===== */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
        <AddBtn i="plus" t="Gasto" sub={isMobile ? null : "Alquiler, sonido, publicidad…"} primary onClick={() => setForm({ tipo: "normal", gasto: {} })} />
        <AddBtn i="users" t="Personal" sub={isMobile ? null : "Camareros: personas × €/hora × horas"} onClick={() => setForm({ tipo: "personal", gasto: {} })} />
        <AddBtn i="mic" t="Artista" sub={isMobile ? null : "Caché, desplazamiento, hotel…"} onClick={() => setForm({ tipo: "artista", gasto: {} })} />
      </div>

      {/* ===== Una sola lista: cada categoría con gastos es un desplegable con sus gastos dentro ===== */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 2 }}>
        <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700 }}>{cats.length ? `${n} ${n === 1 ? "gasto" : "gastos"} en ${cats.length} ${cats.length === 1 ? "categoría" : "categorías"} · toca una para ver sus gastos` : ""}</span>
        {otrosEventos.length > 0 && <button onClick={() => setCopiar(true)} style={C.btnSm}><Icon n="copy" s={14} />Copiar presupuesto de otro evento</button>}
      </div>
      {cats.length === 0 && <section style={C.panel}><Vacio i="receipt" t="Aún no hay gastos." sub={otrosEventos.length ? "Añade el primero con los botones de arriba o copia el presupuesto de otro evento." : "Añade el primero con los botones de arriba."} /></section>}
      {cats.map(([k, v]) => { const ci = gcatInfo(k), items = esAuto(k) ? [] : top.filter(g => g.categoria === k), cnt = cuentaCat(k, items); return (
        <CategoriaGastos key={k} id={`gcat-${ev.id}-${k}`} k={k} ci={ci} v={v} pagados={cnt.pagados} total={cnt.total}>
          {k === CAJA_CAT && G.caja.map(g => (
            <div key={g.id} style={{ ...C.listBtn, cursor: "default" }}>
              <Tile n="cash" c="#ffb400" s={34} />
              <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block" }}>{g.concepto || "Gasto de caja"}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{g.cajaNombre || ev.puntos.find(p => p.id === g.puntoId)?.name || "Barra"} · {g.origen === "cajas" ? `apuntado en Cajas${g.por ? ` por ${g.por}` : ""}` : "registrado en el TPV"}</span></span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}><b style={{ fontSize: 15.5 }}>{money(g.importe)}</b><Badge><Icon n="lock" s={11} w={2.2} />{g.origen === "cajas" ? "Desde Cajas" : "Desde el TPV"}</Badge></span>
            </div>))}
          {(k === COMIS_CAT || k === IVA_CAT) && G.auto.filter(a => a.categoria === k).map((a, ix) => <Auto key={ix} a={a} onAjustes={onAjustes} />)}
          {items.map(g => esArtistaG(g)
            ? <Artista key={g.id} a={g} ivaOn={ivaOn} hijos={hijosDe(g.id)} total={totalArtista(g)} socioById={socioById} onPagado={pedirPago} busy={busy} onEdit={(x, padre) => setForm(padre ? { tipo: "normal", gasto: x, padre } : { tipo: x.tipo, gasto: x })} onAdd={() => setForm({ tipo: "normal", gasto: { categoria: "Artistas" }, padre: g })} />
            : <Fila key={g.id} g={g} ivaOn={ivaOn} socioById={socioById} onPagado={pedirPago} busy={busy} onClick={() => setForm({ tipo: g.tipo, gasto: g })} />)}
          {!esAuto(k) && k !== CAJA_CAT && <button onClick={() => setForm(k === "Artistas" ? { tipo: "artista", gasto: {} } : { tipo: "normal", gasto: { categoria: k } })} style={{ ...C.btnSm, margin: "10px 0 4px", borderStyle: "dashed" }}><Icon n="plus" s={14} w={2.4} />Añadir en {k}</button>}
        </CategoriaGastos>); })}


      {/* ===== Adelantos de socios ===== */}
      {adelantos.length > 0 && (
        <Seccion id="gas-adelantos" i="hand" c="#3b82f6" aviso="#3b82f6" t="Pagado de su bolsillo por socios" sub="Cuenta como gasto y se les devuelve en la liquidación."
          total={money(adelantos.reduce((t, [, v]) => t + v, 0))} totalColor="var(--blue)">
          {adelantos.map(([sid, v]) => { const s = socioById(sid); return (
            <div key={sid} style={C.row}><span style={{ display: "flex", alignItems: "center", gap: 10 }}><Avatar nombre={s?.nombre} c={s?.color} s={30} /><b>{s?.nombre || "Socio"}</b></span><b style={{ color: "var(--blue)", fontSize: 17 }}>{money(v)}</b></div>); })}
        </Seccion>
      )}

      {copiar && (
        <Sheet title="Copiar presupuesto de otro evento" onClose={() => setCopiar(false)}>
          <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 12 }}>Se copian los gastos como previstos, sin importes reales, pagos ni fechas. Lo que ya tengas aquí no se borra.</div>
          {otrosEventos.map(e => <button key={e.id} disabled={busy} onClick={async () => { const ok = await onCopiar(e); if (ok) setCopiar(false); }} style={C.listBtn}><Tile n="calendar" s={34} /><span style={{ flex: 1 }}><b style={{ display: "block" }}>{e.name}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{e.date ? fechaCorta(e.date) + " " + e.date.slice(0, 4) : "Sin fecha"}</span></span><Icon n="right" s={18} c="var(--muted)" /></button>)}
        </Sheet>
      )}

      {pagar && <ConfirmarPago g={pagar} nombre={nombreGasto(pagar)} onCerrar={() => setPagar(null)} onConfirmar={async (importe) => { const ok = await onPagado(pagar, true, importe); if (ok !== false) setPagar(null); }} />}
      {form && <GastoForm {...form} onFoto={onFoto} onVerFoto={onVerFoto} socios={socios.filter(s => s.activo || s.id === form.gasto?.pagadoPor)} usadas={gastos.map(g => g.categoria)} ivaOn={ivaOn} hijos={form.gasto?.id ? hijosDe(form.gasto.id) : []} busy={busy}
        onClose={() => setForm(null)}
        onSave={async (x) => { const ok = await onSave(x); if (ok) setForm(null); }}
        onDelete={async (x) => { const ok = await onDelete(x); if (ok) setForm(null); }} />}
    </div>
  );
}

/* ---------- Piezas ---------- */
// Una categoría como desplegable: cabecera con su total y cuántos están pagados; dentro, sus gastos
function CategoriaGastos({ id, k, ci, v, pagados, total, children }) {
  const [plegado, toggle] = usePlegado(id, true);
  const todo = total > 0 && pagados === total;
  const pasa = v.previsto > 0 && v.total > v.previsto + 0.005;
  return (
    <section style={{ ...C.panel, padding: 0, overflow: "hidden" }}>
      <button type="button" onClick={toggle} aria-expanded={!plegado} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "transparent", border: "none", color: "var(--text)", cursor: "pointer", font: "inherit", textAlign: "left" }}>
        <Tile n={ci.i} c={ci.c} s={40} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontWeight: 900, fontSize: 16.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{k}</span>
          <span style={{ display: "block", fontSize: 12.5, marginTop: 2, color: todo ? "var(--green)" : "var(--muted)", fontWeight: todo ? 800 : 600 }}>
            {total ? (todo ? `✓ ${total === 1 ? "Pagado" : `Los ${total} pagados`}` : `${total} ${total === 1 ? "gasto" : "gastos"} · ${pagados} pagado${pagados === 1 ? "" : "s"}`) : `${v.n} ${v.n === 1 ? "línea" : "líneas"}`}
          </span>
          {total > 0 && <span style={{ display: "block", height: 5, borderRadius: 3, background: "var(--surface2)", marginTop: 7, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${pagados / total * 100}%`, background: "var(--green)" }} /></span>}
        </span>
        <span style={{ textAlign: "right", flexShrink: 0 }}>
          <b style={{ display: "block", fontSize: 17, color: pasa ? "var(--red)" : "var(--text)" }}>{money(v.total)}</b>
          {v.previsto > 0 && Math.abs(v.total - v.previsto) >= 0.01 && <span style={{ fontSize: 11.5, color: pasa ? "var(--red)" : "var(--muted)" }}>previsto {money(v.previsto)}</span>}
        </span>
        <span style={{ color: "var(--muted)", flexShrink: 0, transition: "transform .18s", transform: plegado ? "rotate(-90deg)" : "none" }}><Icon n="chev" s={20} w={2.2} /></span>
      </button>
      {!plegado && <div style={{ padding: "0 14px 10px", borderTop: "1px solid var(--line)" }}>{children}</div>}
    </section>
  );
}
const Barra = ({ t, v, max, c, i }) => (
  <div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 5 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--muted)", fontWeight: 700 }}><Icon n={i} s={15} />{t}</span><b>{money(v)}</b></div>
    <div style={{ height: 12, borderRadius: 7, background: "var(--surface2)", overflow: "hidden" }}><div style={{ width: `${Math.max(0, v) / max * 100}%`, height: "100%", background: c, borderRadius: 7 }} /></div>
  </div>
);
const Mini = ({ l, v, c, sub }) => <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--surface2)", border: "1px solid var(--line)", minWidth: 0 }}><div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 800, textTransform: "uppercase", letterSpacing: .8 }}>{l}</div><div style={{ fontSize: 17, fontWeight: 900, color: c || "var(--text)", marginTop: 2, whiteSpace: "nowrap" }}>{v}</div>{sub && <div style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</div>}</div>;
const Ley = ({ c, t, marca }) => <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: marca ? 2 : 12, height: marca ? 12 : 6, borderRadius: 2, background: c }} />{t}</span>;
const AddBtn = ({ i, t, sub, primary, onClick }) => (
  <button onClick={onClick} style={{ display: "flex", flexDirection: sub ? "row" : "column", alignItems: "center", gap: sub ? 10 : 6, padding: sub ? "12px 14px" : "12px 6px", borderRadius: 14, cursor: "pointer", textAlign: "left", justifyContent: sub ? "flex-start" : "center", minWidth: 0,
    border: primary ? "none" : "1px solid var(--line)", background: primary ? "var(--accent)" : "var(--surface)", color: primary ? "#fff" : "var(--text)" }}>
    <span style={{ width: 32, height: 32, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0, background: primary ? "rgba(255,255,255,.2)" : "color-mix(in srgb, var(--accent) 16%, transparent)", color: primary ? "#fff" : "var(--accent)" }}><Icon n={i} s={17} w={2.2} /></span>
    <span style={{ minWidth: 0 }}><span style={{ display: "block", fontWeight: 900, fontSize: sub ? 14.5 : 13.5 }}>{t}</span>{sub && <span style={{ display: "block", fontSize: 12, opacity: .8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>}</span>
  </button>
);
function EstadoBadge({ g }) {
  const e = ESTADOS.find(x => x.k === g.estado) || ESTADOS[0];
  return <Badge c={e.k === "previsto" ? "var(--muted)" : e.c}><Icon n={e.i} s={11} w={2.4} />{e.t}</Badge>;
}
function Importe({ g }) {
  const dif = g.real != null && g.previsto != null ? r2(g.real - g.previsto) : 0;
  return (
    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
      <b style={{ fontSize: 15.5 }}>{money(importe(g))}</b>
      {Math.abs(dif) >= 0.01 ? <span style={{ fontSize: 12, fontWeight: 800, color: dif > 0 ? "var(--red)" : "var(--green)" }}>{dif > 0 ? "+" : "−"}{money(Math.abs(dif))} vs previsto</span> : <EstadoBadge g={g} />}
    </span>
  );
}
// Línea automática (comisiones o IVA): solo lectura, se cambia en Ajustes
function Auto({ a, onAjustes }) {
  const ci = gcatInfo(a.categoria), d = a.detalle || {};
  const sub = a.categoria === COMIS_CAT
    ? [d.pct ? `${String(d.pct).replace(".", ",")} % de ${money(d.base)}` : null, d.fijo && d.unidades ? `${money(d.fijo)} × ${d.unidades} entradas` : null].filter(Boolean).join(" + ")
    : `IVA de ventas ${money(d.repercutido)} − IVA de gastos con factura ${money(d.soportado)}`;
  return (
    <button onClick={onAjustes} style={C.listBtn}>
      <Tile n={ci.i} c={ci.c} s={34} />
      <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block" }}>{a.concepto}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</span></span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}><b style={{ fontSize: 15.5, color: a.importe < 0 ? "var(--green)" : "var(--text)" }}>{money(a.importe)}</b><Badge><Icon n="gear" s={11} w={2.2} />Automático</Badge></span>
    </button>
  );
}
const FacturaBadge = ({ g, ivaOn }) => {
  const x = ivaGasto(g);
  return <span style={{ display: "inline-flex", gap: 4 }}>
    {x.factura ? <Badge c="var(--green)"><Icon n="file" s={11} w={2.2} />Factura</Badge> : <Badge c="var(--amber)">Sin factura</Badge>}
    {ivaOn && x.pct > 0 && <Badge>IVA {x.pct} %</Badge>}
  </span>;
};
// ✓ Verificar pago: un toque lo marca como pagado (verde) y otro lo quita. Lo pagado desde la caja del TPV lo manda la caja.
export function CheckPago({ g, onPagado, busy, s = 30 }) {
  const pagado = g.estado === "pagado", caja = g.cajaPagado != null;
  if (!onPagado) return null;
  return (
    <button onClick={(e) => { e.stopPropagation(); if (!caja) onPagado(g, !pagado); }} disabled={busy || caja} aria-pressed={pagado}
      aria-label={caja ? "Pagado desde la caja del TPV" : pagado ? `Quitar «pagado» de ${g.concepto || g.categoria}` : `Marcar como pagado ${g.concepto || g.categoria}`}
      title={caja ? "Pagado desde la caja del TPV" : pagado ? "Pagado · toca para quitarlo" : "Marcar como pagado"}
      style={{ width: s, height: s, minWidth: s, borderRadius: 10, display: "grid", placeItems: "center", cursor: caja ? "default" : "pointer", flexShrink: 0,
        border: `2px solid ${pagado ? "var(--green)" : "var(--line)"}`, background: pagado ? "var(--green)" : "transparent", color: pagado ? "#04241b" : "var(--muted)", opacity: busy ? .6 : 1 }}>
      {pagado ? <Icon n="check" s={Math.round(s * .55)} w={3} c="currentColor" /> : null}
    </button>);
}
function Fila({ g, socioById, onClick, ivaOn, onPagado, busy, sinBorde }) {
  const ci = gcatInfo(g.categoria), s = g.pagadoPor ? socioById(g.pagadoPor) : null;
  const meta = g.tipo === "personal"
    ? `${g.personas ?? 0} × ${money(g.precioHora || 0)}/h × ${String(g.horas ?? 0).replace(".", ",")} h`
    : [g.proveedor, g.fecha ? fechaCorta(g.fecha) : null].filter(Boolean).join(" · ");
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, borderTop: sinBorde ? "none" : "1px solid var(--line)" }}>
    <CheckPago g={g} onPagado={onPagado} busy={busy} />
    <button onClick={onClick} style={{ ...C.listBtn, borderTop: "none", flex: 1, minWidth: 0 }}>
      <Tile n={g.tipo === "personal" ? "users" : ci.i} c={ci.c} s={34} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.concepto || g.categoria}</b>
        <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
          {meta && <span>{meta}</span>}
          <FacturaBadge g={g} ivaOn={ivaOn} />
          {s && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--blue)", fontWeight: 800 }}><Avatar nombre={s.nombre} c={s.color} s={16} />pagó {s.nombre}</span>}
          {g.cajaPagado != null && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--green)", fontWeight: 800 }}><Icon n="check" s={12} w={2.6} />pagado desde la caja del TPV</span>}
          {g.archivoPath && <span title="Tiene foto de la factura o ticket" style={{ fontWeight: 800 }}><IcoUI n="camara" s={16} style={ikUI} /></span>}
        </span>
      </span>
      <Importe g={g} />
    </button>
    </div>
  );
}
function Artista({ a, hijos, total, socioById, onEdit, onAdd, ivaOn, onPagado, busy }) {
  return (
    <div style={{ borderTop: "1px solid var(--line)", padding: "4px 0 8px" }}>
      <Fila g={a} ivaOn={ivaOn} socioById={socioById} onClick={() => onEdit(a)} onPagado={onPagado} busy={busy} sinBorde />
      <div style={{ marginLeft: 46, borderLeft: "2px solid var(--line)", paddingLeft: 10 }}>
        {hijos.map(h => { const hi = HIJOS.find(x => x.k === h.concepto) || HIJOS[4]; return (
          <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <CheckPago g={h} onPagado={onPagado} busy={busy} s={26} />
          <button onClick={() => onEdit(h, a)} style={{ ...C.listBtn, borderTop: "none", padding: "7px 2px", flex: 1, minWidth: 0 }}>
            <Tile n={hi.i} c={hi.c} s={28} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700 }}>{h.concepto || "Gasto"}{h.archivoPath ? " " : ""}</span>
            <span style={{ fontSize: 14, fontWeight: 800, color: h.estado === "pagado" ? "var(--green)" : "var(--text)" }}>{money(importe(h))}</span>
          </button></div>); })}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 6, flexWrap: "wrap-reverse" }}>
          <button onClick={onAdd} style={C.btnSm}><Icon n="plus" s={14} w={2.4} />Añadir extra</button>
          <span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap", marginLeft: "auto" }}>Total artista <b style={{ color: "var(--text)", fontSize: 14.5 }}>{money(total)}</b></span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Formulario de gasto (normal · personal · artista · extra de un artista) ---------- */
const catPorDefecto = () => { const v = catsGasto(true); return (v.find(c => c.k === "Producción técnica") || v[0] || { k: "Otros" }).k; };
export function GastoForm({ tipo, gasto, padre, socios, usadas, hijos, busy, ivaOn, onClose, onSave, onDelete, onFoto, onVerFoto }) {
  const [fotoNueva, setFotoNueva] = useState(null);   // gasto nuevo: la foto se sube al guardar
  // Gastos del artista (hotel, desplazamiento…) en su misma ficha: una casilla por cada uno que ya tenga y una vacía por cada habitual que falte
  const [extras, setExtras] = useState(() => {
    const suyo = (h, t) => ({ key: h.id, id: h.id, concepto: h.concepto, t, campo: h.real != null ? "real" : "previsto", ini: numTxt(h.real != null ? h.real : h.previsto), v: numTxt(h.real != null ? h.real : h.previsto), pagado: h.estado === "pagado", caja: h.cajaPagado != null });
    const habituales = EXTRAS.flatMap(([k, t]) => { const l = hijos.filter(h => h.concepto === k); return l.length ? l.map(h => suyo(h, t)) : [{ key: k, concepto: k, t, ini: "", v: "" }]; });
    return [...habituales, ...hijos.filter(h => !EXTRAS.some(([k]) => k === h.concepto)).map(h => suyo(h, h.concepto || "Gasto"))];
  });
  const [subiendo, setSubiendo] = useState(false);
  const isMobile = useIsMobile();
  const nuevo = !gasto.id;
  const esHijo = !!padre;
  const [f, setF] = useState(() => ({
    id: gasto.id, tipo, padreId: padre?.id || null,
    categoria: gasto.categoria || (tipo === "personal" ? "Personal" : tipo === "artista" || esHijo ? "Artistas" : catPorDefecto()),
    concepto: gasto.concepto || (esHijo ? "Transporte" : ""), proveedor: gasto.proveedor || "",
    previsto: numTxt(gasto.previsto), real: numTxt(gasto.real),
    personas: gasto.personas != null ? String(gasto.personas) : "", precioHora: numTxt(gasto.precioHora), horas: numTxt(gasto.horas),
    estado: gasto.estado || "previsto", pagadoPor: gasto.pagadoPor || null, fecha: gasto.fecha || "", nota: gasto.nota || "",
  }));
  // IVA y factura: si no se han tocado, siguen lo habitual de la categoría
  const [fx, setFx] = useState(() => { const x = ivaGasto({ ...gasto, tipo, categoria: gasto.categoria || (tipo === "personal" ? "Personal" : tipo === "artista" || esHijo ? "Artistas" : catPorDefecto()) }); return { iva: x.pct, factura: x.factura, tocado: gasto.iva != null || gasto.factura != null }; });
  const [otra, setOtra] = useState(false);
  const [otraCat, setOtraCat] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (p) => { setF(x => ({ ...x, ...p })); if (p.categoria && !fx.tocado) { const c = gcatInfo(p.categoria); setFx(v => ({ ...v, iva: c.iva ?? 21, factura: c.factura !== false })); } };
  const calcPersonal = r2((parseInt(f.personas, 10) || 0) * parseImporte(f.precioHora) * parseImporte(f.horas));
  const previstoNum = tipo === "personal" ? calcPersonal : (f.previsto === "" ? null : parseImporte(f.previsto));
  const realNum = f.real === "" ? null : parseImporte(f.real);
  const catFinal = otra ? otraCat.trim() : f.categoria;
  const esArtista = !esHijo && (tipo === "artista" || (tipo === "normal" && catFinal === "Artistas"));
  const sumaExtras = esArtista ? r2(extras.reduce((t, e) => t + (e.v === "" ? 0 : parseImporte(e.v) || 0), 0)) : 0;
  const valido = (tipo === "personal" ? (calcPersonal > 0 || realNum != null) : (previstoNum != null || realNum != null || sumaExtras > 0)) && (tipo !== "artista" || f.concepto.trim()) && !!catFinal;
  const visibles = catsGasto(true);
  const extra = Array.from(new Set([...usadas, f.categoria])).filter(c => c && !esAuto(c) && !visibles.some(x => x.k === c));
  const items = [...visibles.map(c => ({ k: c.k, i: c.i, c: c.c })), ...extra.map(k => { const c = gcatInfo(k); return { k, i: c.i, c: c.c }; }), { k: "__otra", t: "Nueva…", i: "plus", c: "var(--muted)" }];
  const titulo = tipo === "artista" ? (nuevo ? "Nuevo artista" : "Editar artista") : tipo === "personal" ? (nuevo ? "Nuevo puesto de personal" : "Editar personal") : esHijo ? `Gasto de ${padre.concepto || "artista"}` : (nuevo ? "Nuevo gasto" : "Editar gasto");
  const guardar = () => { if (!valido || busy) return; onSave({ ...f, __foto: fotoNueva, __extras: !esArtista ? [] : extras.filter(e => e.id ? !e.caja && e.v !== e.ini : parseImporte(e.v) > 0).map(e => e.id ? { id: e.id, campo: e.campo, importe: e.v === "" ? 0 : parseImporte(e.v) } : { concepto: e.concepto, previsto: parseImporte(e.v) }), categoria: esHijo || tipo === "artista" ? "Artistas" : catFinal, previsto: previstoNum, real: realNum, personas: tipo === "personal" ? f.personas : null, precioHora: tipo === "personal" ? parseImporte(f.precioHora) : null, horas: tipo === "personal" ? parseImporte(f.horas) : null, iva: fx.iva, factura: fx.factura }); };
  const propio = r2(realNum != null ? realNum : previstoNum || 0);   // sin los extras: cada uno lleva su propio IVA
  const cuenta = r2(propio + sumaExtras);
  return (
    <Sheet title={titulo} onClose={onClose}
      footer={<div style={{ display: "flex", gap: 8 }}>
        {!nuevo && (confirmDel
          ? <><button onClick={() => onDelete(f)} style={{ ...C.btnGhost, color: "var(--red)", borderColor: "var(--red)" }}><Icon n="trash" s={16} />{hijos.length ? `Borrar (y ${hijos.length} más)` : "Sí, borrar"}</button><button onClick={() => setConfirmDel(false)} style={C.btnGhost}>No</button></>
          : <button onClick={() => setConfirmDel(true)} style={{ ...C.btnGhost, color: "var(--red)", padding: "0 14px" }} aria-label="Borrar"><Icon n="trash" s={18} /></button>)}
        <button disabled={!valido || busy} onClick={guardar} style={{ ...C.btnPrimary, flex: 1, minHeight: 52, fontSize: 16, opacity: valido && !busy ? 1 : .45 }}>{busy ? "Guardando…" : valido ? `Guardar ${money(cuenta)}` : tipo === "artista" && !f.concepto.trim() ? "Escribe el nombre" : "Escribe un importe"}</button>
      </div>}>
      {tipo === "normal" && !esHijo && (
        <Field l="Categoría">
          {hijos.length > 0 && f.categoria === "Artistas"
            ? <div style={{ ...C.card, padding: 12, display: "flex", alignItems: "center", gap: 10 }}><Tile n={gcatInfo("Artistas").i} c={gcatInfo("Artistas").c} s={32} /><span style={{ minWidth: 0 }}><b style={{ display: "block" }}>Artistas</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Para cambiar la categoría, borra antes sus gastos extra.</span></span></div>
            : <CategoriaDesplegable abierto={nuevo && !gasto.categoria} items={items} valor={otra ? "__otra" : f.categoria} onChange={(k) => { if (k === "__otra") setOtra(true); else { setOtra(false); set({ categoria: k }); } }} />}
          {otra && <input autoFocus value={otraCat} maxLength={60} onChange={e => setOtraCat(e.target.value)} placeholder="Nombre de la categoría nueva" style={{ ...C.input, marginTop: 8 }} />}
        </Field>
      )}
      {gasto.cajaPagado != null && <div style={{ ...C.card, padding: 12, marginBottom: 12, borderColor: "color-mix(in srgb, var(--green) 45%, var(--line))", fontSize: 13.5, lineHeight: 1.45 }}>
        <b style={{ color: "var(--green)" }}>Pagado desde la caja del TPV: {money(gasto.cajaPagado)}</b>
        {gasto.previsto != null && Math.abs(gasto.cajaPagado - gasto.previsto) >= 0.01 && <span> · previsto {money(gasto.previsto)} ({gasto.cajaPagado > gasto.previsto ? "+" : "−"}{money(Math.abs(gasto.cajaPagado - gasto.previsto))})</span>}
        <div style={{ color: "var(--muted)", fontSize: 12.5, marginTop: 3 }}>{(gasto.cajaPagos || []).map(x => `${new Date(x.ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · ${money(x.importe)}${x.por ? ` · ${x.por}` : ""}`).join(" | ")}. El importe pagado lo manda la caja: si hubo un error, anula ese pago en la caja (en el TPV, Informes; en el CRM, Cajas) y vuelve a como estaba.</div>
      </div>}
      {tipo === "personal" && <Field l="Tipo"><Seg full valor={f.categoria} onChange={(k) => set({ categoria: k })} opciones={[{ k: "Personal", t: "Personal", i: "users" }, { k: "Técnicos", t: "Técnicos", i: "wrench" }]} /></Field>}
      {esHijo && <Field l="¿Qué es?"><IconGrid cols={isMobile ? 3 : 5} items={HIJOS} valor={f.concepto} onChange={(k) => set({ concepto: k })} /></Field>}

      {!esHijo && <Field l={esArtista ? "Nombre del artista" : tipo === "personal" ? "Puesto" : "Concepto"}>
        <input value={f.concepto} maxLength={160} onChange={e => set({ concepto: e.target.value })} placeholder={esArtista ? "Ej.: DJ invitado" : tipo === "personal" ? "Ej.: Camareros" : "Ej.: Equipo de sonido"} style={C.input} />
      </Field>}
      {tipo !== "personal" && !esHijo && <Field l={esArtista ? "Agencia o representante (opcional)" : "Proveedor (opcional)"}><input value={f.proveedor} maxLength={120} onChange={e => set({ proveedor: e.target.value })} style={C.input} /></Field>}

      {tipo === "personal" && (
        <div style={{ background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr auto 1fr", gap: 6, alignItems: "end" }}>
            <NumBox l="Personas" v={f.personas} onChange={(v) => set({ personas: v.replace(/\D/g, "").slice(0, 4) })} ph="0" />
            <span style={{ paddingBottom: 12, color: "var(--muted)", fontWeight: 900 }}>×</span>
            <NumBox l="€ / hora" v={f.precioHora} onChange={(v) => set({ precioHora: cleanNum(v, 8) })} ph="0,00" />
            <span style={{ paddingBottom: 12, color: "var(--muted)", fontWeight: 900 }}>×</span>
            <NumBox l="Horas" v={f.horas} onChange={(v) => set({ horas: cleanNum(v, 6) })} ph="0" />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
            <span style={{ color: "var(--muted)", fontWeight: 700 }}>Coste previsto</span>
            <b style={{ fontSize: 26, color: calcPersonal > 0 ? "var(--green)" : "var(--muted)" }}>{money(calcPersonal)}</b>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: tipo === "personal" ? "1fr" : "1fr 1fr", gap: 10, marginBottom: 6 }}>
        {tipo !== "personal" && <Field l={esArtista ? "Caché" : "Previsto"} mb={0}><MoneyInput value={f.previsto} onChange={(v) => set({ previsto: v })} /></Field>}
        <Field l={tipo === "personal" ? "Coste real (si ya lo sabes)" : "Real"} mb={0}><MoneyInput value={f.real} onChange={(v) => set({ real: v })} /></Field>
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16 }}>Importe que pagas, con el IVA incluido si lo lleva. Para el beneficio cuenta el real; mientras no lo haya, el previsto.</div>
      {esArtista && (
        <div style={{ background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 2 }}>Gastos del artista <span style={{ color: "var(--muted)", fontWeight: 600 }}>(opcional)</span></div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>Rellena solo los que tenga: se guardan dentro del artista y suman a su total.</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 8 }}>
            {extras.map(e => (
              <Field key={e.key} l={e.pagado ? <>{e.t} <span style={{ color: "var(--green)" }}>✓ pagado</span></> : e.t} mb={0}>
                {e.caja ? <div style={{ ...C.input, fontWeight: 900, fontSize: 18, textAlign: "right", color: "var(--muted)" }} title="Pagado desde la caja del TPV">{money(parseImporte(e.v))}</div>
                  : <MoneyInput value={e.v} onChange={(v) => setExtras(l => l.map(x => x.key === e.key ? { ...x, v } : x))} />}
              </Field>))}
          </div>
          {sumaExtras > 0 && <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)", fontSize: 14 }}><span style={{ color: "var(--muted)", fontWeight: 700 }}>Total del artista</span><b>{money(cuenta)}</b></div>}
        </div>
      )}

      <div style={{ background: "var(--surface2)", border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
          <Field l="¿Tiene factura?" mb={0}><Seg full valor={fx.factura ? "si" : "no"} onChange={(k) => setFx(v => ({ ...v, factura: k === "si", tocado: true }))} opciones={[{ k: "si", t: "Con factura", i: "file", c: "var(--green)", ink: "#04241b" }, { k: "no", t: "Sin factura", i: "x", c: "var(--amber)", ink: "#1a1205" }]} /></Field>
          <Field l="IVA del importe" mb={0}><Seg full valor={String(fx.iva)} onChange={(k) => setFx(v => ({ ...v, iva: Number(k), tocado: true }))} opciones={TIPOS_IVA.map(t => ({ k: String(t), t: t ? `${t} %` : "Sin IVA" }))} /></Field>
        </div>
        {propio > 0 && fx.iva > 0 && <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 10, fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Base <b style={{ color: "var(--text)" }}>{money(r2(propio - ivaDe(propio, fx.iva)))}</b> + IVA <b style={{ color: "var(--text)" }}>{money(ivaDe(propio, fx.iva))}</b></span>
          {ivaOn && <span style={{ fontWeight: 800, color: fx.factura ? "var(--green)" : "var(--amber)" }}>{fx.factura ? `Recuperas ${money(ivaDe(propio, fx.iva))} de IVA` : "Sin factura no se recupera el IVA"}</span>}
        </div>}
        {!ivaOn && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>Queda apuntado. El IVA solo se descuenta del beneficio si activas «Calcular IVA» en Ajustes.</div>}
      </div>

      <Field l="Estado"><Seg full valor={f.estado} onChange={(k) => set({ estado: k })} opciones={ESTADOS.map(e => ({ k: e.k, t: e.t, i: e.i, c: e.c, ink: e.ink }))} /></Field>
      <Field l="¿Quién lo paga?">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Pill on={!f.pagadoPor} onClick={() => set({ pagadoPor: null })}><Icon n="building" s={16} />Empresa</Pill>
          {socios.map(s => <Pill key={s.id} on={f.pagadoPor === s.id} c="#3b82f6" onClick={() => set({ pagadoPor: s.id })}><Avatar nombre={s.nombre} c={s.color} s={22} />{s.nombre}</Pill>)}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{socios.length ? "Si lo paga un socio de su bolsillo, se le devuelve en la liquidación." : "Añade socios en la pestaña Socios para indicar si alguno lo adelanta."}</div>
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.6fr", gap: 12 }}>
        <Field l="Fecha (opcional)" mb={4}><input type="date" value={f.fecha} onChange={e => set({ fecha: e.target.value })} style={C.input} /></Field>
        <Field l="Nota (opcional)" mb={4}><input value={f.nota} maxLength={500} onChange={e => set({ nota: e.target.value })} style={C.input} /></Field>
        {onFoto && <Field l="Foto de la factura o del ticket (opcional)" mb={4}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ ...C.btnSm, cursor: "pointer" }}><Icon n="upload" s={15} />{subiendo ? "Subiendo…" : gasto.archivoPath || fotoNueva ? "Cambiar foto" : "Hacer foto o subir"}
              <input type="file" accept="image/*,application/pdf" capture="environment" style={{ display: "none" }} onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; if (!gasto.id) { setFotoNueva(file); return; } setSubiendo(true); await onFoto(gasto, file); setSubiendo(false); }} /></label>
            {gasto.archivoPath && !fotoNueva && <button onClick={() => onVerFoto(gasto.archivoPath)} style={C.btnSm}><Icon n="eye" s={15} />Ver foto</button>}
            {gasto.archivoPath && <button onClick={async () => { setSubiendo(true); await onFoto(gasto, null); setSubiendo(false); }} style={{ ...C.btnSm, color: "var(--muted)" }}>Quitar</button>}
            {fotoNueva && <span style={{ fontSize: 12.5, color: "var(--green)", fontWeight: 700 }}><IcoUI n="camara" s={16} style={ikUI} />{fotoNueva.name || "Foto"} · se sube al guardar</span>}
          </div>
        </Field>}
      </div>
    </Sheet>
  );
}
const NumBox = ({ l, v, onChange, ph }) => <div><div style={{ ...C.label, textAlign: "center" }}>{l}</div><input inputMode="decimal" value={v} onChange={e => onChange(e.target.value)} placeholder={ph} style={{ ...C.input, textAlign: "center", fontWeight: 900, fontSize: 18, padding: "10px 6px" }} /></div>;
