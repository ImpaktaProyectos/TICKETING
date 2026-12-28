// ===================== FACTURACIÓN · IMPUESTOS =====================
// Los modelos del trimestre, casilla a casilla: facturas + eventos revisados + importes apuntados a mano.
// TIXFAST no presenta nada en Hacienda: prepara las cifras y guarda lo que se presentó.
import React, { useState } from "react";
import { C, Icon, Badge, Seg, Sheet, Field } from "../ui";
import { eur, fechaES, num } from "./calculo";
import { reserva } from "./impuestos";
import { parecido } from "./eventosFiscal";
import { SelectorPeriodo, plazoCorto, fila } from "./Trimestre";
import { FilaFactura, descargarBlob, hoyISO } from "./piezas";
import { Fichero, ResumenesAnio } from "./Presentar";

const ESTADO = { presentado: ["Presentado", "var(--green)"], listo: ["Listo para revisar", "var(--green)"], falta: ["Faltan datos", "var(--amber)"] };
const nota = { fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 };
const plano = (v) => (v === "" || v == null ? "" : String(v).replace(".", ","));

export default function Impuestos({ d, anio, tri, setAnio, setTri, eventos, errorEventos, recargarEventos, M, foco, busy, flash, onVer, onDecidir, onTrimestre, onAjustes, onGestoria }) {
  const [abierto, setAbierto] = useState(foco || null), [evento, setEvento] = useState(null), [otros, setOtros] = useState(false), [ajustes, setAjustes] = useState(false);
  const T = d.trimestres.find(t => t.anio === anio && t.tri === tri) || { anio, tri, otros: {}, presentados: {} };
  const evs = (eventos || []).filter(v => v.anio === anio && v.tri === tri), porRevisar = evs.filter(v => v.estado === "revisar");
  const m = M?.find(x => x.k === abierto);
  const hayOtros = Object.values(T.otros || {}).some(v => num(v));
  const sinEventos = evs.filter(v => v.estado === "listo").reduce((t, v) => t + v.ventas.reduce((s, g) => s + g.base, 0), 0);
  return (<>
    <SelectorPeriodo {...{ d, anio, tri, setAnio, setTri }}><button onClick={() => setAjustes(true)} style={C.btnGhost}><Icon n="gear" s={17} />Cómo tributas</button></SelectorPeriodo>
    {errorEventos ? <section style={{ ...C.panel, color: "var(--amber)", fontWeight: 640 }}>No se han podido cargar las ventas de los eventos, así que los importes no estarían completos. <button onClick={recargarEventos} style={{ ...C.btnSm, marginLeft: 8 }}>Reintentar</button></section>
      : !eventos ? <div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Sumando facturas y eventos…</div>
      : !M ? <section style={{ ...C.panel, color: "var(--muted)" }}>Todavía no hay reglas de impuestos para {anio}.</section> : <>
      {porRevisar.length > 0 && <section style={{ ...C.panel, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}>
        <div style={{ fontWeight: 740, display: "flex", alignItems: "center", gap: 8 }}><Icon n="alert" s={18} c="var(--amber)" />{porRevisar.length === 1 ? "Hay 1 evento por revisar" : `Hay ${porRevisar.length} eventos por revisar`}</div>
        <div style={{ ...nota, margin: "4px 0 6px" }}>Indica qué ventas y gastos no tienen ya una factura, para no sumarlos dos veces. Hasta entonces no se incluyen en los modelos.</div>
        {porRevisar.map(v => <FilaEvento key={v.id} v={v} onClick={() => setEvento(v)} />)}
      </section>}
      <section style={C.panel}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><b style={{ fontSize: 16 }}>Total a pagar · {tri}T {anio}</b><b style={{ fontSize: 28, letterSpacing: -.6, fontVariantNumeric: "tabular-nums" }}>{eur(reserva(M))}</b></div>
        <div style={{ ...nota, marginBottom: 8 }}>{sinEventos ? `Incluye ${eur(sinEventos)} de ventas de eventos sin factura. Por eso puede no coincidir con la pantalla Trimestre, que solo suma facturas.` : "Estimación con las facturas y los eventos revisados."}</div>
        {M.map(x => { const [t, c] = ESTADO[x.estado], comp = !x.presentado && !x.pagar && x.compensar > 0; return (
          <button key={x.k} onClick={() => setAbierto(x.k)} style={{ ...fila, cursor: "pointer", minHeight: 64 }}>
            <b style={{ width: 42, fontSize: 17, fontVariantNumeric: "tabular-nums" }}>{x.k}</b>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>{x.t}</b><span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginBottom: 4 }}>{plazoCorto(x.plazo)}</span><Badge c={x.cambiado ? "var(--amber)" : c}>{x.cambiado ? "Ha cambiado" : t}</Badge></span>
            <span style={{ textAlign: "right" }}><b style={{ fontSize: 16, fontVariantNumeric: "tabular-nums" }}>{eur(x.presentado ? x.presentado.importe : comp ? x.compensar : x.pagar)}</b><span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{comp ? "a compensar" : "a pagar"}</span></span>
            <Icon n="right" s={16} c="var(--muted)" />
          </button>); })}
      </section>
      <section style={C.panel}>
        <button onClick={() => setOtros(true)} style={{ ...fila, borderTop: "none", cursor: "pointer" }}><Icon n="edit" s={18} c="var(--muted)" /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>Otros importes del trimestre</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{hayOtros ? "Hay importes apuntados" : "Nóminas, IVA pendiente de compensar y lo que no esté en TIXFAST"}</span></span><Icon n="right" s={16} c="var(--muted)" /></button>
        <button onClick={onGestoria} style={{ ...fila, cursor: "pointer" }}><Icon n="download" s={18} c="var(--muted)" /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>Preparar para la gestoría</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Facturas, gastos, eventos y modelos en un archivo</span></span><Icon n="right" s={16} c="var(--muted)" /></button>
      </section>
      {evs.length > porRevisar.length && <section style={C.panel}><div style={{ fontWeight: 740, marginBottom: 4 }}>Eventos revisados</div>{evs.filter(v => v.estado === "listo").map(v => <FilaEvento key={v.id} v={v} onClick={() => setEvento(v)} />)}</section>}
      <ResumenesAnio {...{ d, anio, eventos, flash }} />
      <div style={{ ...nota, padding: "0 4px" }}>Las cifras son una ayuda para rellenar los modelos y revisarlos con tu gestoría. TIXFAST no los presenta en Hacienda. Casos como prorrata, recargo de equivalencia, IGIC o regímenes especiales no están incluidos.</div>
    </>}
    {m && <Modelo key={m.k} m={m} {...{ d, anio, tri, T, busy, flash, eventos, onVer }} onCerrar={() => setAbierto(null)} onGuardar={(p, x) => onTrimestre({ ...T, ...x, presentados: { ...T.presentados, [m.k]: p } })} />}
    {evento && <RevisarEvento v={evento} d={d} busy={busy} onCerrar={() => setEvento(null)} onGuardar={async (x) => { if (await onDecidir(evento.id, x)) setEvento(null); }} />}
    {otros && <Otros T={T} busy={busy} onCerrar={() => setOtros(false)} onGuardar={async (o) => { if (await onTrimestre({ ...T, otros: o })) setOtros(false); }} />}
    {ajustes && <Ajustes d={d} busy={busy} onCerrar={() => setAjustes(false)} onGuardar={async (x) => { if (await onAjustes(x)) setAjustes(false); }} />}
  </>);
}

const FilaEvento = ({ v, onClick }) => <button onClick={onClick} style={{ ...fila, cursor: "pointer" }}><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>{v.nombre}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{fechaES(v.fecha)} · Ventas {eur(v.grupos.reduce((s, g) => s + g.total, 0))} · Gastos {eur(v.gastosTodos.reduce((s, g) => s + g.total, 0))}</span></span><Icon n="right" s={16} c="var(--muted)" /></button>;

/* ---------------- Un modelo, casilla a casilla ---------------- */
function Modelo({ m, d, anio, tri, T, busy, flash, eventos, onVer, onCerrar, onGuardar }) {
  const [todas, setTodas] = useState(false), [detalle, setDetalle] = useState(null), [marcar, setMarcar] = useState(false), [fich, setFich] = useState(false);
  const [imp, setImp] = useState(plano(m.pagar)), [comp, setComp] = useState(plano(m.compensar || 0)), [dev, setDev] = useState(false), [fecha, setFecha] = useState(hoyISO()), [man, setMan] = useState(plano(T.importe_202));
  const vis = m.casillas.filter(c => todas || (!c.oculta && (c.v || c.total)));
  const val = (c) => (c.unidades ? String(c.v) : eur(c.v));
  const copiar = async (c) => { try { await navigator.clipboard.writeText(c.unidades ? String(c.v) : Number(c.v).toFixed(2).replace(".", ",")); flash(`Casilla ${c.n || c.t} copiada`); } catch { flash("No se ha podido copiar", "warn"); } };
  const pdf = async () => { try { const { pdfImpuestos } = await import("./pdfImpuestos"); descargarBlob(pdfImpuestos({ modelos: [m], anio, tri, emisor: d.emisor }).output("blob"), `Modelo_${m.k}_${anio}_${tri}T.pdf`); } catch { flash("No se ha podido preparar el PDF", "warn"); } };
  return (
    <Sheet title={`Modelo ${m.k} · ${tri}T ${anio}`} libre onClose={onCerrar} footer={marcar ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setMarcar(false)} style={{ ...C.btnGhost, flex: 1 }}>Volver</button><button disabled={busy || !fecha} onClick={async () => { if (await onGuardar({ importe: num(imp), compensar: m.k === "303" ? num(comp) : 0, devolucion: dev, calculado: m.calculado, fecha })) setMarcar(false); }} style={{ ...C.btnPrimary, flex: 1.5 }}>Guardar</button></div>
      : <div style={{ display: "flex", gap: 8 }}><button onClick={pdf} style={{ ...C.btnGhost, flex: 1 }}><Icon n="download" s={17} />PDF</button>{m.presentado ? <button disabled={busy} onClick={() => onGuardar(undefined)} style={{ ...C.btnGhost, flex: 1.6 }}>Quitar «presentado»</button> : <button onClick={() => setMarcar(true)} style={{ ...C.btnPrimary, flex: 1.6 }}><Icon n="check" s={17} />Marcar presentado</button>}</div>}>
      {marcar ? <>
        <p style={{ ...nota, marginTop: 0 }}>Apunta lo que se presentó de verdad. Sirve para calcular bien los trimestres siguientes y avisar si algo cambia después.</p>
        <Field l="Fecha de presentación"><input type="date" value={fecha} max={hoyISO()} onChange={e => setFecha(e.target.value)} style={C.input} /></Field>
        <Field l="Importe pagado (€)"><input inputMode="decimal" value={imp} onChange={e => setImp(e.target.value)} style={C.input} /></Field>
        {m.k === "303" && <Field l="Queda a compensar para el próximo trimestre (€)"><input inputMode="decimal" value={comp} onChange={e => setComp(e.target.value)} style={C.input} /></Field>}
        {m.k === "303" && tri === 4 && num(comp) > 0 && <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44, fontSize: 14 }}><input type="checkbox" checked={dev} onChange={e => setDev(e.target.checked)} />Se ha pedido la devolución (no se compensa después)</label>}
      </> : <>
        <div style={{ fontWeight: 640, fontSize: 14 }}>{m.t}</div>
        <div style={{ fontSize: 32, fontWeight: 740, letterSpacing: -.6 }}>{eur(m.presentado ? m.presentado.importe : m.pagar || m.compensar || 0)}</div>
        <div style={nota}>{m.presentado ? `Presentado el ${fechaES(m.presentado.fecha)}` : `${!m.pagar && m.compensar > 0 ? "A compensar" : "A pagar"} · ${plazoCorto(m.plazo)}`}</div>
        {m.cambiado && <div style={{ ...C.card, padding: 12, fontSize: 13.5, marginTop: 12, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}><b>Las sumas han cambiado desde que se presentó.</b> Antes {eur(m.presentado.calculado)}, ahora {eur(m.calculado)}. Consulta con tu gestoría si hay que corregirlo.</div>}
        {[...m.faltas, ...m.avisos].map((a, i) => <div key={i} style={{ display: "flex", gap: 8, fontSize: 13.5, marginTop: 10 }}><Icon n="alert" s={17} c="var(--amber)" /><span>{a}</span></div>)}
        {tri === 4 && m.k === "303" && m.compensar > 0 && !m.presentado && <div style={{ ...nota, marginTop: 10 }}>En el 4.º trimestre se puede pedir la devolución en lugar de compensar.</div>}
        {m.manual && <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginTop: 14 }}><div style={{ flex: 1 }}><Field l="Importe que indique la gestoría (€)" mb={0}><input inputMode="decimal" value={man} onChange={e => setMan(e.target.value)} style={C.input} /></Field></div><button disabled={busy || man === ""} onClick={() => onGuardar(m.presentado || undefined, { importe_202: num(man) })} style={C.btnGhost}>Guardar</button></div>}
        <div style={{ marginTop: 14 }}>{vis.map((c, i) => { const n = (c.ids?.length || 0) + (c.eventos?.length || 0); return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)", minHeight: 52 }}>
            <span style={{ width: 34, fontSize: 12.5, fontWeight: 680, color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>{c.n}</span>
            <button disabled={!n} onClick={() => setDetalle(c)} style={{ flex: 1, minWidth: 0, minHeight: 48, padding: 0, background: "none", border: "none", textAlign: "left", font: "inherit", color: "var(--text)", cursor: n ? "pointer" : "default" }}><span style={{ display: "block", fontSize: 14, fontWeight: c.total ? 740 : 500 }}>{c.t}</span>{c.nota && <span style={{ ...nota, display: "block" }}>{c.nota}</span>}{n > 0 && <span style={{ fontSize: 12, color: "var(--accent)" }}>Ver de dónde sale</span>}</button>
            <b style={{ fontSize: 14.5, fontVariantNumeric: "tabular-nums" }}>{val(c)}</b>
            <button onClick={() => copiar(c)} aria-label={`Copiar ${c.t}`} style={{ width: 44, height: 44, display: "grid", placeItems: "center", background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}><Icon n="copy" s={16} /></button>
          </div>); })}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}><button onClick={() => setTodas(t => !t)} style={C.btnSm}>{todas ? "Ver solo las que tienen importe" : "Ver todas las casillas"}</button><a href="https://sede.agenciatributaria.gob.es/" target="_blank" rel="noopener noreferrer" style={{ ...C.btnSm, textDecoration: "none" }}><Icon n="link" s={15} />Sede de la Agencia Tributaria</a>{["303", "111", "115", "130"].includes(m.k) && <button onClick={() => setFich(true)} style={C.btnSm}><Icon n="download" s={15} />Fichero para Hacienda</button>}</div>
      </>}
      {fich && <Fichero {...{ m, d, anio, tri, flash }} onCerrar={() => setFich(false)} />}
      {detalle && <Sheet title={detalle.n ? `Casilla ${detalle.n}` : detalle.t} onClose={() => setDetalle(null)}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 8 }}><span>{detalle.t}</span><b>{val(detalle)}</b></div>
        {d.facturas.filter(f => detalle.ids?.includes(f.id)).map(f => <FilaFactura key={f.id} f={f} onClick={() => { setDetalle(null); onCerrar(); onVer(f); }} />)}
        {(eventos || []).filter(v => detalle.eventos?.includes(v.id)).map(v => <div key={v.id} style={{ ...fila }}><Icon n="calendar" s={18} c="var(--muted)" /><span style={{ flex: 1 }}><b style={{ display: "block", fontSize: 14.5 }}>{v.nombre}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Evento · {fechaES(v.fecha)}</span></span></div>)}
      </Sheet>}
    </Sheet>);
}

/* ---------------- Qué parte del evento no tiene ya factura ---------------- */
function RevisarEvento({ v, d, busy, onCerrar, onGuardar }) {
  const [g, setG] = useState(() => ({ ...(v.decision?.grupos || {}) }));
  const [fuera, setFuera] = useState(() => new Set(v.decision ? v.decision.fuera || [] : v.gastosTodos.filter(x => parecido(x, d.facturas)).map(x => x.id)));
  const listo = v.grupos.every(x => typeof g[x.k] === "boolean");
  return (
    <Sheet title={v.nombre} onClose={onCerrar} footer={<button disabled={busy || !listo} onClick={() => onGuardar({ grupos: Object.fromEntries(v.grupos.map(x => [x.k, g[x.k]])), fuera: [...fuera].filter(id => v.gastosTodos.some(x => x.id === id)), vistos: v.gastosTodos.map(x => x.id) })} style={{ ...C.btnPrimary, width: "100%", opacity: listo ? 1 : .45 }}>Guardar revisión</button>}>
      <p style={{ ...nota, marginTop: 0 }}>Evento del {fechaES(v.fecha)}. Suma aquí solo lo que no esté ya en una factura de Facturación.</p>
      {v.grupos.length > 0 && <div style={C.label}>Ventas e ingresos cobrados</div>}
      {v.grupos.map(x => <div key={x.k} style={{ ...C.card, padding: 12, marginBottom: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b>{x.t}</b><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(x.total)}</b></div>
        <div style={{ ...nota, margin: "2px 0 8px" }}>Base {eur(x.base)} · IVA {x.pct} % {eur(x.iva)}</div>
        <Seg full size="sm" valor={g[x.k]} onChange={k => setG(o => ({ ...o, [x.k]: k }))} opciones={[{ k: true, t: "Sumar" }, { k: false, t: "Ya está facturado" }]} />
      </div>)}
      {v.gastosTodos.length > 0 && <div style={{ ...C.label, marginTop: 14 }}>Gastos del evento con factura</div>}
      {v.gastosTodos.map(x => { const p = parecido(x, d.facturas); return <label key={x.id} style={{ ...fila, cursor: "pointer" }}><input type="checkbox" checked={!fuera.has(x.id)} onChange={() => setFuera(o => { const s = new Set(o); s.has(x.id) ? s.delete(x.id) : s.add(x.id); return s; })} style={{ width: 20, height: 20 }} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5 }}>{x.concepto}</b><span style={{ fontSize: 12.5, color: p ? "var(--amber)" : "var(--muted)" }}>{p ? "Parece estar ya en Facturación" : `IVA ${x.pct} % · ${eur(x.iva)}`}</span></span><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(x.total)}</b></label>; })}
      <div style={{ ...nota, marginTop: 10 }}>Los tipos de IVA se cambian en Ajustes del CRM, en «Comisiones e IVA». Los gastos sin factura no se incluyen. Si un proveedor te ha hecho retención de IRPF, regístralo en Gastos para que cuente en el modelo 111.</div>
    </Sheet>);
}

const OTROS = [["Nóminas", [["nominas_perceptores", "Trabajadores", 1], ["nominas_base", "Importe bruto"], ["nominas_ret", "Retenciones de IRPF"]]],
  ["IVA", [["iva_compensar", "Pendiente de compensar de antes"], ["iva_rep_base", "Otras ventas · base"], ["iva_rep", "Otras ventas · IVA"], ["iva_sop_base", "Otros gastos · base"], ["iva_sop", "Otros gastos · IVA"]]],
  ["IRPF (modelo 130)", [["ingresos", "Otros ingresos"], ["gastos", "Otros gastos"], ["ret_soportadas", "Otras retenciones que te han hecho"], ["pagos_130", "Pagos anteriores sin registrar"]]]];
function Otros({ T, busy, onCerrar, onGuardar }) {
  const [o, setO] = useState(() => Object.fromEntries(Object.entries(T.otros || {}).map(([k, v]) => [k, plano(v)])));
  return <Sheet title={`Otros importes · ${T.tri}T ${T.anio}`} onClose={onCerrar} footer={<button disabled={busy} onClick={() => onGuardar(Object.fromEntries(Object.entries(o).filter(([, v]) => num(v)).map(([k, v]) => [k, num(v)])))} style={{ ...C.btnPrimary, width: "100%" }}>Guardar</button>}>
    <p style={{ ...nota, marginTop: 0 }}>Solo lo que no esté en facturas ni en eventos. Si lo dejas vacío, no cuenta. Son importes de este trimestre, no acumulados.</p>
    {OTROS.map(([t, xs]) => <div key={t} style={{ marginBottom: 18 }}><div style={{ fontWeight: 740, marginBottom: 8 }}>{t}</div><div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10, alignItems: "end" }}>{xs.map(([k, l, u]) => <Field key={k} l={l} mb={0}><input inputMode={u ? "numeric" : "decimal"} value={o[k] ?? ""} onChange={e => setO(x => ({ ...x, [k]: e.target.value }))} placeholder={u ? "0" : "0,00"} style={C.input} /></Field>)}</div></div>)}
  </Sheet>;
}

function Ajustes({ d, busy, onCerrar, onGuardar }) {
  const [a, setA] = useState(() => ({ estimacion: "simplificada", cifra_menor_250: false, sin_130: false, modo_202: "cuota", ...d.ajustes, base_202: plano(d.ajustes.base_202) }));
  const set = (k, v) => setA(o => ({ ...o, [k]: v })), aut = d.emisor?.tipo === "autonomo";
  const check = (k, t, s) => <label style={{ display: "flex", gap: 10, alignItems: "flex-start", minHeight: 44, marginBottom: 12, fontSize: 14, cursor: "pointer" }}><input type="checkbox" checked={!!a[k]} onChange={e => set(k, e.target.checked)} style={{ marginTop: 3 }} /><span><b>{t}</b><br /><span style={nota}>{s}</span></span></label>;
  return <Sheet title="Cómo tributas" onClose={onCerrar} footer={<button disabled={busy || !d.emisor} onClick={() => onGuardar({ ...a, base_202: String(a.base_202).trim() === "" ? null : num(a.base_202) })} style={{ ...C.btnPrimary, width: "100%" }}>Guardar</button>}>
    <p style={{ ...nota, marginTop: 0 }}>{d.emisor ? `Tributas como ${aut ? "autónomo" : "sociedad"}. Se cambia en Ajustes, en tus datos fiscales.` : "Primero completa tus datos fiscales en Ajustes."} Si hay dudas, tu gestoría conoce estos datos.</p>
    {aut ? <>
      <Field l="Estimación directa"><Seg full size="sm" valor={a.estimacion} onChange={v => set("estimacion", v)} opciones={[{ k: "simplificada", t: "Simplificada" }, { k: "normal", t: "Normal" }]} /><div style={{ ...nota, marginTop: 6 }}>Lo habitual es la simplificada: permite restar un 5 % más de gastos, hasta 2.000 € al año.</div></Field>
      {check("sin_130", "No presento el modelo 130", "Por ejemplo, si al menos el 70 % de tus ingresos lleva retención.")}
      {check("cifra_menor_250", "Facturo menos de 250.000 € al año", "Desde 2027 se aplica el 19 % en lugar del 20 %. Cuenta la facturación del último año ya declarado; también vale si entonces no había actividad.")}
    </> : <>
      <Field l="Pago a cuenta de Sociedades (modelo 202)"><Seg full size="sm" valor={a.modo_202} onChange={v => set("modo_202", v)} opciones={[{ k: "cuota", t: "Calcular" }, { k: "gestoria", t: "Gestoría" }, { k: "no", t: "No presento" }]} /></Field>
      {a.modo_202 === "cuota" && <Field l="Cuota del último Impuesto sobre Sociedades (€)"><input inputMode="decimal" value={a.base_202} onChange={e => set("base_202", e.target.value)} style={C.input} /><div style={{ ...nota, marginTop: 6 }}>Cuota menos deducciones, bonificaciones y retenciones. Se paga el 18 %.</div></Field>}
      {a.modo_202 === "gestoria" && <div style={nota}>El importe se apunta dentro del modelo 202 cada trimestre.</div>}
    </>}
  </Sheet>;
}
