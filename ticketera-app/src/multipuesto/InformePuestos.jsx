// ===================== MULTIPUESTO · INFORME Y LIQUIDACIÓN (organizador) =====================
// Arriba, lo que hay que pagar. Debajo, cada puesto con su detalle y su registro (hora exacta de cada canje y rechazo)
// y lo que se ha vendido y aún no se ha recogido. Se actualiza solo cada 20 segundos.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { Hoja } from "../reservados";
import { BarraCantidad, Fila, Grupo, Opciones, Plegable, Vacio } from "../ajustes";
import { Icono } from "../iconos";
import { vendidasPorConsumicion, consumicionesDelEvento, liquidacionPorPuesto, csv } from "./modelo";

const eur = (n) => (Number(n) || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const horaExacta = (iso) => { try { return new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch { return ""; } };
const MOTIVO = { no_aqui: "No válido aquí", ya_canjeado: "Ya canjeado (copia)", falso: "Falso o de otro evento", anulado: "Anulado en caja", caducado: "Evento terminado", ilegible: "No es un ticket", prueba: "Ticket de prueba" };
const K = {
  btn: { width: "100%", minHeight: 48, padding: "0 16px", borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontWeight: 640, fontSize: 15, cursor: "pointer", boxSizing: "border-box" },
  linea: { display: "flex", gap: 12, padding: "10px 0", borderTop: "1px solid var(--line)", fontSize: 14.5 },
  nota: { fontSize: 13, color: "var(--muted)" },
};
const uds = (n) => `${n} ${n === 1 ? "unidad" : "unidades"}`;
function descargar(nombre, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const archivo = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40) || "evento";

export default function InformePuestos({ ev, evSales, onPuestos }) {
  const [puestos, setPuestos] = useState(null);
  const [liq, setLiq] = useState(null);
  const [err, setErr] = useState(false);
  const [registro, setRegistro] = useState(null);   // puesto
  const cargar = async () => {
    try {
      const [p, l] = await Promise.all([supabase.rpc("puestos_evento", { p_evento: ev.id }), supabase.rpc("puestos_liquidacion", { p_evento: ev.id })]);
      if (p.error || l.error) throw p.error || l.error;
      setPuestos(p.data || []); setLiq(l.data || { filas: [], canjeadas: {} }); setErr(false);
    } catch { setErr(true); }
  };
  useEffect(() => { setPuestos(null); setLiq(null); cargar(); const t = setInterval(() => { if (document.visibilityState === "visible") cargar(); }, 20000); return () => clearInterval(t); }, [ev.id]);

  const consumiciones = useMemo(() => consumicionesDelEvento(ev), [ev]);
  const vendidas = useMemo(() => vendidasPorConsumicion(ev, evSales), [ev, evSales]);
  const porPuesto = useMemo(() => liquidacionPorPuesto(liq?.filas, puestos || []), [liq, puestos]);
  if (err && !liq) return <Grupo><Fila tono="ambar" ico={<Icono n="aviso" s={18} />} t="No se ha podido cargar" sub="Revisa la conexión y toca para volver a intentarlo" onClick={cargar} /></Grupo>;
  if (!liq || !puestos) return <Grupo><Fila t="Cargando puestos…" /></Grupo>;
  if (!porPuesto.length) return <Vacio ico={<Icono n="carpa" s={28} />} t="Aún no hay puestos" sub="Cuando los añadas, aquí saldrá lo que ha entregado cada uno y lo que hay que pagarle."><button onClick={onPuestos} style={{ ...K.btn, background: "var(--accent)", border: "none", color: "#fff" }}>Añadir puestos</button></Vacio>;

  // Lo que no entrega ningún puesto (entradas de taquilla, copas de la barra) no está «sin recoger»
  const dePuestos = new Set(puestos.flatMap(p => (p.productos || []).map(x => x.consumicion)));
  const claves = [...new Set([...consumiciones.map(c => c.clave), ...Object.keys(vendidas), ...Object.keys(liq.canjeadas || {})])];
  const nombre = (k) => consumiciones.find(c => c.clave === k)?.nombre || (liq.filas || []).find(f => f.consumicion === k)?.nombre || k;
  const filasProd = claves.map(k => { const v = vendidas[k] || 0, c = liq.canjeadas?.[k] || 0; return { k, nombre: nombre(k), vendidas: v, canjeadas: c, pendientes: Math.max(0, v - c) }; })
    .filter(f => f.canjeadas || (f.vendidas && dePuestos.has(f.k))).sort((a, b) => b.pendientes - a.pendientes || b.vendidas - a.vendidas);
  const tot = porPuesto.reduce((a, g) => ({ unidades: a.unidades + g.unidades, valor: a.valor + g.valor, comision: a.comision + g.comision, neto: a.neto + g.neto }), { unidades: 0, valor: 0, comision: 0, neto: 0 });
  const totPend = filasProd.reduce((a, f) => a + f.pendientes, 0);

  const exportar = () => descargar(`liquidacion-puestos-${archivo(ev.name)}.csv`, csv([
    ["Evento", ev.name], [],
    ["Puesto", "Producto", "Unidades", "Valor de venta (€)", "Comisión organizador (€)", "A pagar al puesto (€)", "Primer canje", "Último canje"],
    ...porPuesto.flatMap(g => g.lineas.map(l => [g.puesto.nombre, l.nombre, l.unidades, Number(l.valor), Number(l.comision), Number(l.neto), horaExacta(l.primero), horaExacta(l.ultimo)])),
    [], ["TOTAL", "", tot.unidades, round(tot.valor), round(tot.comision), round(tot.neto)],
  ]));

  return (<div style={{ maxWidth: 760 }}>
    <section style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, boxShadow: "var(--sombra)", padding: 20, marginBottom: 22 }}>
      <div style={{ fontSize: 14.5, color: "var(--muted)", fontWeight: 600 }}>A pagar a los puestos</div>
      <div style={{ fontSize: 40, fontWeight: 740, letterSpacing: "-.03em", lineHeight: 1.15, fontVariantNumeric: "tabular-nums" }}>{eur(tot.neto)}</div>
      <div style={{ marginTop: 14, paddingTop: 8, borderTop: "1px solid var(--line)" }}>
        {[["Valor de lo entregado", eur(tot.valor)], ["Comisión de la organización", eur(tot.comision), "var(--green)"]].map(([t, v, c]) => <div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 15, padding: "4px 0" }}><span style={{ color: "var(--muted)" }}>{t}</span><b style={{ fontWeight: 680, fontVariantNumeric: "tabular-nums", color: c }}>{v}</b></div>)}
      </div>
      <div style={{ ...K.nota, marginTop: 8, color: err ? "var(--amber)" : "var(--muted)" }}>{err ? "Sin conexión: son los últimos datos recibidos." : "Se actualiza sola mientras los puestos entregan. Antes de pagar, comprueba que en ningún móvil quedan entregas por subir."}</div>
    </section>

    <Grupo titulo="A cada puesto">
      {porPuesto.map(g => <Plegable key={g.puesto.id} ico={<span style={{ color: g.puesto.color || "var(--muted)", display: "flex" }}><Icono n="carpa" s={19} /></span>} t={g.puesto.nombre} sub={`${g.unidades} ${g.unidades === 1 ? "entregada" : "entregadas"}${g.puesto.activo === false ? ", desactivado" : ""}`} valor={eur(g.neto)}>
        {g.lineas.map(l => <div key={l.consumicion} style={K.linea}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 640 }}>{l.nombre}</b><span style={{ ...K.nota, display: "block" }}>{uds(l.unidades)}. Vendido {eur(l.valor)}, comisión {eur(l.comision)}</span></span><b style={{ fontWeight: 680, fontVariantNumeric: "tabular-nums" }}>{eur(l.neto)}</b></div>)}
        {!g.lineas.length && <div style={{ ...K.linea, color: "var(--muted)" }}>Aún no ha entregado nada.</div>}
        <button onClick={() => setRegistro(g.puesto)} style={{ ...K.btn, marginTop: 8 }}>Ver la hora de cada canje</button>
      </Plegable>)}
    </Grupo>

    <button onClick={exportar} disabled={!porPuesto.some(g => g.unidades)} style={{ ...K.btn, marginBottom: 22, opacity: porPuesto.some(g => g.unidades) ? 1 : .5 }}>Descargar la liquidación (Excel)</button>

    <Grupo titulo={totPend ? `${totPend} ${totPend === 1 ? "ticket vendido" : "tickets vendidos"} sin recoger` : "Vendido y recogido"} pie="También cuenta lo escaneado en las barras de la organización.">
      {filasProd.length ? <div style={{ padding: "6px 0" }}>{filasProd.map(f => <BarraCantidad key={f.k} t={f.nombre} detalle={`${f.canjeadas} de ${f.vendidas}`} pct={f.vendidas ? Math.min(100, f.canjeadas / f.vendidas * 100) : 100} color={f.pendientes ? "var(--accent)" : "var(--green)"} />)}</div> : <Fila t="Aún no hay ventas" />}
    </Grupo>
    {registro && <Registro puesto={registro} ev={ev} onCerrar={() => setRegistro(null)} />}
  </div>);
}
const round = (n) => Math.round(n * 100) / 100;

function Registro({ puesto, ev, onCerrar }) {
  const [d, setD] = useState(null);
  const [ver, setVer] = useState("canjes");
  useEffect(() => { supabase.rpc("puestos_registro", { p_puesto: puesto.id, p_limite: 20000 }).then(({ data, error }) => setD(error ? false : data), () => setD(false)); }, [puesto.id]);
  const exportar = () => descargar(`registro-${archivo(puesto.nombre)}-${archivo(ev.name)}.csv`, csv([
    ["Puesto", puesto.nombre], ["Evento", ev.name], [],
    ["Fecha y hora", "Producto", "Unidades", "Valor (€)", "Comisión (€)", "A pagar (€)", "Caja de venta", "Dispositivo", "Sin internet"],
    ...(d?.canjes || []).map(c => [horaExacta(c.t), String(c.nombre || "").trim(), c.unidades, Number(c.valor), Number(c.comision), round(Number(c.valor) * c.unidades - Number(c.comision)), c.caja || "", c.dispositivo || "", c.sin_conexion ? "Sí" : ""]),
    [], ["Rechazos"], ["Fecha y hora", "Motivo", "Producto", "Entregado sin internet"],
    ...(d?.rechazos || []).map(r => [horaExacta(r.t), MOTIVO[r.motivo] || r.motivo, r.nombre || "", r.sin_conexion ? "Sí" : ""]),
  ]));
  const l = d ? d[ver] || [] : [];
  return (<Hoja title={puesto.nombre} sub="Hora exacta de cada canje y de cada rechazo" ancho={620} onClose={onCerrar} footer={<button onClick={exportar} disabled={!d} style={{ ...K.btn, opacity: d ? 1 : .5 }}>Descargar el registro (Excel)</button>}>
    <div style={{ margin: "-12px -16px 0" }}><Opciones t="" valor={ver} onCambio={setVer} items={[["canjes", d ? `Canjes (${d.canjes.length})` : "Canjes"], ["rechazos", d ? `Rechazos (${d.rechazos.length})` : "Rechazos"]]} /></div>
    <div style={{ minHeight: 220, paddingBottom: 14 }}>
      {d === null && <div style={{ color: "var(--muted)" }}>Cargando…</div>}
      {d === false && <div role="alert" style={{ color: "var(--red)" }}>No se ha podido cargar el registro. Revisa la conexión.</div>}
      {d && !l.length && <div style={{ color: "var(--muted)" }}>{ver === "canjes" ? "Aún no ha entregado nada." : "Ningún rechazo."}</div>}
      {l.map((c, i) => <div key={i} style={K.linea}>
        <span style={{ color: "var(--muted)", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{horaExacta(c.t)}</span>
        {ver === "canjes" ? <><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 640 }}>{String(c.nombre || "").trim()}</b>{c.unidades > 1 ? ` ×${c.unidades}` : ""}<span style={{ ...K.nota, display: "block" }}>{[c.caja && `Vendido en ${c.caja}`, c.dispositivo, c.sin_conexion && "sin internet"].filter(Boolean).join(", ")}</span></span>
          <b style={{ fontWeight: 680, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{eur(Number(c.valor) * c.unidades - Number(c.comision))}</b></>
          : <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 640, color: "var(--red)" }}>{MOTIVO[c.motivo] || c.motivo}</b>{(c.nombre || c.sin_conexion) && <span style={{ ...K.nota, display: "block" }}>{[String(c.nombre || "").trim(), c.sin_conexion && "entregado sin internet, no se paga"].filter(Boolean).join(", ")}</span>}</span>}
      </div>)}
    </div>
  </Hoja>);
}
