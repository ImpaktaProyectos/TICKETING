// ===================== PANEL TIXFAST · COMISIONES Y FACTURAS A ORGANIZADORES =====================
// · Comisión general (% y mínimo por entrada, IVA incluido) y pactos distintos con algún organizador.
// · Calculadora: cuánto se queda TIXFAST de verdad tras pagar a Stripe, para decidir el % y el mínimo.
// · Informe con lo que ha cobrado Stripe en cada pago (dato real) frente a la comisión.
// · Datos fiscales de TIXFAST: sin ellos las facturas a los organizadores quedan preparadas y salen al guardarlos.
import React, { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { Titulo, Grupo, FilaSwitch, Plegable, Vacio, Fila as FilaLista } from "./ajustes";
import { K, Campo, Cargando, NoCarga, BarraGuardar, servidor, useDatos } from "./adminPiezas";
import { comisionDe, costeStripe } from "./comision.js";

const eur = (v) => (Number(v) || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const coma = (v) => (v == null ? "" : String(v).replace(".", ","));
const ESTADO_FAC = { emitida: ["Emitida", "var(--green)"], falta_emisor: ["Faltan los datos de TIXFAST", "var(--amber)"], falta_receptor: ["Faltan los datos del organizador", "var(--amber)"] };

const Fila = ({ t, v, fuerte, c }) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "3px 0", fontWeight: fuerte ? 740 : 600, color: c || (fuerte ? "var(--text)" : "var(--muted)") }}><span style={{ minWidth: 0 }}>{t}</span><span style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{v}</span></div>;

const aTexto = (aj) => Object.fromEntries(Object.entries(aj || {}).map(([k, v]) => [k, typeof v === "number" || /^\d+(\.\d+)?$/.test(String(v ?? "")) ? coma(v) : v ?? ""]));

// vista: «comisiones» (lo que se cobra y lo que queda) o «facturas» (datos fiscales y facturas emitidas)
export function Comisiones({ vista, avisar }) {
  const [d, cargar] = useDatos("comisiones", () => servidor({ accion: "comisiones" }));
  const [a, setA] = useState(() => aTexto(d?.ajustes));      // ajustes en edición
  const [busy, setBusy] = useState(false);
  const [precio, setPrecio] = useState("20");
  const original = JSON.stringify(aTexto(d?.ajustes)), esFac = vista === "facturas";
  useEffect(() => { setA(JSON.parse(original)); }, [original]);
  const cab = <Titulo t={esFac ? "Datos fiscales y facturas" : "Comisión por entrada"} sub={esFac ? "Las facturas de comisión que recibe cada organizador." : "Lo que gana TIXFAST con cada entrada de pago vendida online."} />;
  if (!d) return <>{cab}{d === null ? <Cargando /> : <NoCarga onReintentar={cargar} />}</>;

  const set = (k, v) => setA(x => ({ ...x, [k]: v }));
  const guardar = async () => {
    setBusy(true);
    try { const r = await servidor({ accion: "comisiones_guardar", ajustes: a }); await cargar(); avisar(r.emitidas ? `✓ Guardado. ${r.emitidas} facturas emitidas` : "✓ Guardado"); }
    catch (e) { avisar(e.message, true); } finally { setBusy(false); }
  };
  const entrada = (k, l, extra = {}) => <Campo l={l}><input value={a[k] ?? ""} onChange={e => set(k, k === "nif" || k === "serie" ? e.target.value.toUpperCase() : e.target.value)} {...extra} style={{ ...K.input, ...(extra.style || {}) }} /></Campo>;
  const numero = { inputMode: "decimal" }, grande = { ...numero, style: { fontSize: 22, fontWeight: 700 } };
  const barra = <BarraGuardar visible={JSON.stringify(a) !== original} busy={busy} onGuardar={guardar} onDescartar={() => setA(JSON.parse(original))} />;
  // Calculadora con lo que hay escrito (sin guardar todavía)
  const T = { pct: num(a.comision_pct), min: num(a.comision_min), iva: num(a.iva) };
  const p = Math.max(0, num(precio));
  const com = comisionDe(p, 1, T), base = com / (1 + T.iva / 100);
  const stripe = costeStripe(p + com, num(a.stripe_pct), num(a.stripe_fijo));
  const margen = base - stripe;
  const ejemplos = [5, 10, 15, 20, 30, 50].map(x => { const c = comisionDe(x, 1, T); const m = c / (1 + T.iva / 100) - costeStripe(x + c, num(a.stripe_pct), num(a.stripe_fijo)); return { x, c, m }; });
  // Informe real
  const inf = d.informe || [];
  const tot = inf.reduce((t, e) => ({ n: t.n + (e.entradas || 0), com: t.com + num(e.comision), st: t.st + num(e.stripe), sin: t.sin + (e.stripe_sin_dato || 0) }), { n: 0, com: 0, st: 0, sin: 0 });
  const baseTot = tot.com / (1 + T.iva / 100);
  const pendientes = (d.facturas || []).filter(f => f.estado !== "emitida");

  if (esFac) return (<>{cab}
    <section style={{ ...K.card, marginBottom: 22 }}>
      <h3 style={K.h}>Datos fiscales de TIXFAST</h3>
      <p style={K.sub}>Salen como emisor. Mientras falten, las facturas quedan preparadas{pendientes.length ? ` (${pendientes.length} esperando)` : ""} y salen al guardarlos.</p>
      <div style={K.rejilla(230)}>{entrada("razon_social", "Razón social")}{entrada("nif", "NIF")}{entrada("direccion", "Dirección")}{entrada("cp", "Código postal", { inputMode: "numeric" })}{entrada("ciudad", "Ciudad")}{entrada("provincia", "Provincia")}{entrada("email", "Correo de facturación", { type: "email" })}{entrada("serie", "Serie de las facturas", { maxLength: 4 })}</div>
    </section>
    {!(d.facturas || []).length ? <Vacio t="Aún no hay facturas" sub="Sale una por evento, al repartir el dinero al organizador." /> : <Grupo titulo="Facturas a organizadores" pie="Al organizador le aparecen en Facturación › Gastos, como pagadas.">
      {d.facturas.map(f => { const [t, c] = ESTADO_FAC[f.estado] || [f.estado, "var(--muted)"]; return <FilaLista key={f.id} t={`${f.codigo || "Sin número"}${f.receptor?.nombre ? ` · ${f.receptor.nombre}` : ""}`} sub={`${f.entradas} entradas · ${eur(f.total)} (base ${eur(f.base)} + IVA ${eur(f.cuota_iva)})${f.modo === "pruebas" ? " · prueba" : ""}`}><span style={K.badge(c)}>{t}</span></FilaLista>; })}</Grupo>}
    {barra}</>);
  return (<>{cab}
    <div style={{ ...K.rejilla(300), alignItems: "start", marginBottom: 22 }}>
      <section style={K.card}>
        <h3 style={K.h}>Lo que se cobra</h3>
        <p style={K.sub}>IVA incluido. Se aplica el mayor de los dos.</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>{entrada("comision_pct", "Comisión (%)", grande)}{entrada("comision_min", "Mínimo (€)", grande)}</div>
      </section>
      <section style={K.card} aria-live="polite">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}><h3 style={K.h}>Con una entrada de</h3><span style={{ position: "relative", width: 104 }}><input inputMode="decimal" aria-label="Precio de la entrada de ejemplo" value={precio} onChange={e => setPrecio(e.target.value)} style={{ ...K.input, minHeight: 44, paddingRight: 30, fontWeight: 700 }} /><span aria-hidden="true" style={{ position: "absolute", right: 13, top: 11, color: "var(--muted)" }}>€</span></span></div>
        <div style={{ marginTop: 12, fontSize: 14.5 }}>
          <Fila t="El comprador paga" v={eur(p + com)} /><Fila t="Comisión" v={eur(com)} /><Fila t="IVA de la comisión" v={"−" + eur(com - base)} /><Fila t="Stripe (estimado)" v={"−" + eur(stripe)} />
          <div style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 6, fontSize: 17 }}><Fila t="Queda para TIXFAST" v={eur(margen)} fuerte c={margen < 0 ? "var(--red)" : "var(--green)"} /></div>
        </div>
      </section>
    </div>
    <Grupo>
      <FilaSwitch t="Cobrar también las ventas en efectivo de los RRPP" sub="Se descuenta de lo cobrado online. Si no llega, queda pendiente en la factura" on={a.comision_efectivo !== false} onChange={v => set("comision_efectivo", v)} />
      <Plegable t="Lo que queda según el precio" sub="Ejemplos de 5 a 50 €">{ejemplos.map(e => <Fila key={e.x} t={`Entrada de ${eur(e.x)} · comisión ${eur(e.c)}`} v={eur(e.m)} c={e.m < 0 ? "var(--red)" : "var(--text)"} />)}</Plegable>
      <Plegable t="IVA y tarifa de Stripe" sub={`IVA ${a.iva} % · Stripe ${a.stripe_pct} % + ${a.stripe_fijo} €`}><div style={K.rejilla(120)}>{entrada("iva", "IVA (%)", numero)}{entrada("stripe_pct", "Stripe (%)", numero)}{entrada("stripe_fijo", "Stripe fijo (€)", numero)}</div><p style={{ ...K.sub, margin: "10px 0 0" }}>La tarifa de Stripe solo se usa para calcular. Lo que cobra de verdad se guarda en cada pago.</p></Plegable>
    </Grupo>
    <Pactos avisar={avisar} pactos={d.pactos || []} general={T} onCambio={cargar} />
    <Grupo titulo={`Últimos 90 días${d.modo === "real" ? "" : " (pagos de prueba)"}`}>
      {!inf.length ? <FilaLista t="Aún no hay pagos con tarjeta" /> : <>
        <FilaLista t="Entradas vendidas" valor={tot.n} /><FilaLista t="Comisiones" sub="IVA incluido" valor={eur(tot.com)} /><FilaLista t="Se lleva Stripe" sub={tot.sin > 0 ? `${tot.sin} pagos aún sin el dato` : null} valor={"−" + eur(tot.st)} /><FilaLista t="Queda para TIXFAST" sub="Sin IVA" valor={eur(baseTot - tot.st)} valorC="var(--green)" />
        <Plegable t="Por evento" valor={inf.length}>{inf.map(e => <div key={e.evento_id} style={{ padding: "8px 0", fontSize: 14 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}><b style={{ minWidth: 0, overflowWrap: "anywhere" }}>{e.evento}</b>{e.factura && <span style={K.badge((ESTADO_FAC[e.factura.estado] || [])[1] || "var(--muted)")}>{e.factura.codigo || (ESTADO_FAC[e.factura.estado] || [])[0]}</span>}</div>
          <div style={{ color: "var(--muted)", fontSize: 13 }}>{e.entradas} entradas · comisión {eur(e.comision)}{Number(e.comision_efectivo) > 0 ? ` (${eur(e.comision_efectivo)} del efectivo)` : ""} · Stripe {e.stripe != null ? eur(e.stripe) : "—"}{Number(e.devuelto) > 0 ? ` · devuelto ${eur(e.devuelto)}` : ""}</div></div>)}</Plegable></>}
    </Grupo>
    <section style={{ ...K.card, marginBottom: 22 }}>
      <h3 style={K.h}>Recuperar entradas perdidas</h3>
      <p style={K.sub}>El cliente paga en /cambio y recibe de nuevo sus entradas en el correo de la compra.</p>
      <div style={{ maxWidth: 220 }}>{entrada("recuperacion_precio", "Precio (€, IVA incluido)", numero)}</div>
      {d.recuperaciones && <div style={{ fontSize: 14.5, marginTop: 12 }}><Fila t="Solicitudes pagadas en 90 días" v={d.recuperaciones.pagadas} /><Fila t="Cobrado" v={eur(d.recuperaciones.cobrado)} fuerte /><Fila t="Con entradas / sin entradas" v={`${d.recuperaciones.con_entradas} / ${d.recuperaciones.sin_entradas}`} />{Number(d.recuperaciones.fallos_envio) > 0 && <Fila t="Correos que no se pudieron enviar" v={d.recuperaciones.fallos_envio} c="var(--amber)" />}</div>}
    </section>
    {barra}</>);
}

// Pacto distinto con un organizador
function Pactos({ avisar, pactos, general, onCambio }) {
  const [buscar, setBuscar] = useState("");
  const [lista, setLista] = useState([]);
  const [sel, setSel] = useState(null);   // { owner_id, nombre, pct, min }
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (buscar.trim().length < 3) { setLista([]); return; }
    const t = setTimeout(() => supabase.rpc("admin_cuentas", { p_buscar: buscar.trim(), p_filtro: "todas", p_limite: 8, p_desde: 0 }).then(({ data }) => setLista(data || [])), 350);
    return () => clearTimeout(t);
  }, [buscar]);
  const guardar = async (x) => {
    setBusy(true);
    try { await servidor({ accion: "comision_cuenta", cuenta: x.owner_id, pct: x.pct, min: x.min }); avisar("✓ Pacto guardado"); setSel(null); setBuscar(""); onCambio(); }
    catch (e) { avisar(e.message, true); } finally { setBusy(false); }
  };
  return (<section style={{ ...K.card, marginBottom: 22 }}>
    <h3 style={K.h}>Pactos con organizadores</h3>
    <div style={K.sub}>Un porcentaje o un mínimo distinto para alguien concreto. Lo que se deja vacío usa el general ({coma(general.pct)} %, mín. {eur(general.min)}). Solo cuenta para las ventas a partir de ahora.</div>
    {pactos.map(p => (
      <div key={p.owner_id} style={{ display: "flex", gap: 10, alignItems: "center", borderTop: "1px solid var(--line)", padding: "8px 0", fontSize: 14 }}>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><b>{p.nombre || "Organizador"}</b> · {p.comision_pct != null ? `${coma(p.comision_pct)} %` : "% general"} · {p.comision_min != null ? `mín. ${eur(p.comision_min)}` : "mínimo general"}</span>
        <button onClick={() => setSel({ owner_id: p.owner_id, nombre: p.nombre, pct: coma(p.comision_pct), min: coma(p.comision_min) })} style={K.btn}>Cambiar</button>
      </div>))}
    {!sel && <div style={{ marginTop: 8 }}>
      <input type="search" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar organizador por correo…" style={K.input} aria-label="Buscar organizador" />
      {lista.map(c => <button key={c.owner_id} onClick={() => setSel({ owner_id: c.owner_id, nombre: c.email || c.nombre, pct: "", min: "" })} style={{ ...K.btn, width: "100%", textAlign: "left", marginTop: 6, fontWeight: 640 }}>{c.email || c.nombre}</button>)}
    </div>}
    {sel && <div style={{ marginTop: 10, border: "1px solid var(--line)", borderRadius: 12, padding: 12 }}>
      <div style={{ fontWeight: 680, marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis" }}>{sel.nombre}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Campo l="Comisión (%)"><input inputMode="decimal" value={sel.pct} placeholder={coma(general.pct)} onChange={e => setSel({ ...sel, pct: e.target.value })} style={K.input} /></Campo>
        <Campo l="Mínimo (€)"><input inputMode="decimal" value={sel.min} placeholder={coma(general.min)} onChange={e => setSel({ ...sel, min: e.target.value })} style={K.input} /></Campo>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <button disabled={busy} onClick={() => guardar({ ...sel, pct: String(sel.pct).replace(",", "."), min: String(sel.min).replace(",", ".") })} style={K.prim}>Guardar pacto</button>
        <button disabled={busy} onClick={() => guardar({ ...sel, pct: "", min: "" })} style={K.btn}>Usar el general</button>
        <button onClick={() => setSel(null)} style={K.btn}>Cancelar</button>
      </div>
    </div>}
  </section>);
}
