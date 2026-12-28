// ===================== FACTURACIÓN · BANCO =====================
// Movimientos importados desde un archivo del banco y su emparejado con facturas y gastos. No hay conexión con el banco.
import React, { useMemo, useState } from "react";
import { confirmar } from "../../confirmar";
import { C, Icon, Seg, Sheet, Field, Badge } from "../ui";
import { eur, fechaES, num } from "./calculo";
import { TIPOS, clara, nombreCuenta, pista, separarNuevos, situacion, sugerir } from "./banco";
import { fila } from "./Trimestre";
import { gastoVacio } from "./piezas";

const nota = { fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 }, plano = (v) => String(v).replace(".", ","), cent = (v) => Math.round(num(v) * 100);
const quien = (f) => `${f.tipo === "emitida" ? f.codigo : f.num_proveedor || "Gasto"} · ${f.contacto?.nombre || "Sin nombre"}`;
const Importe = ({ v, s = 15 }) => <b style={{ fontSize: s, fontVariantNumeric: "tabular-nums", color: num(v) > 0 ? "var(--green)" : "var(--text)", whiteSpace: "nowrap" }}>{num(v) > 0 ? "+" : ""}{eur(v)}</b>;

export default function Banco({ d, busy, flash, onImportar, onConciliar, onBorrar, onGasto }) {
  const [ver, setVer] = useState("revisar"), [cuenta, setCuenta] = useState(""), [q, setQ] = useState(""), [n, setN] = useState(60), [abierto, setAbierto] = useState(null), [previo, setPrevio] = useState(null), [leyendo, setLeyendo] = useState(false);
  const S = useMemo(() => situacion(d.movimientos, d.conciliaciones, d.facturas), [d]);
  const cuentas = [...new Set(d.movimientos.map(m => m.cuenta))], base = S.movs.filter(m => !cuenta || m.cuenta === cuenta), porRevisar = base.filter(m => !m.hecho);
  const k = q.trim().toLowerCase(), lista = (ver === "revisar" ? porRevisar : base).filter(m => !k || [m.concepto, plano(m.importe), ...m.enlaces.map(x => x.f && quien(x.f))].some(v => String(v || "").toLowerCase().includes(k)));
  const m = S.movs.find(x => x.id === abierto);
  // La última importación se puede quitar entera mientras no se haya emparejado nada
  const ult = d.movimientos.reduce((t, x) => (x.creado_en > t ? x.creado_en : t), ""), lote = S.movs.filter(x => x.creado_en === ult), quitar = lote.length > 1 && lote.every(x => !x.hecho && !x.enlaces.length);
  const elegir = async (file) => {
    if (!file) return; setLeyendo(true);
    try { const { leerExtracto, MAX_ARCHIVO } = await import("./extracto"); if (file.size > MAX_ARCHIVO) throw new Error("El archivo es demasiado grande. Descarga un periodo más corto"); setPrevio(await leerExtracto(new Uint8Array(await file.arrayBuffer()))); }
    catch (e) { flash(e?.message || "No se ha podido leer el archivo", "warn"); } finally { setLeyendo(false); }
  };
  const boton = <label style={{ ...C.btnPrimary, cursor: "pointer", minHeight: 44, position: "relative" }}><Icon n="upload" s={17} />{leyendo ? "Leyendo…" : "Importar extracto"}<input type="file" accept=".n43,.q43,.aeb,.c43,.txt,.csv,.xlsx,.xls,text/*,application/octet-stream" disabled={leyendo || busy} aria-label="Importar extracto del banco" onChange={e => { elegir(e.target.files?.[0]); e.target.value = ""; }} style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", cursor: "pointer" }} /></label>;
  return <>
    <section style={C.panel}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ flex: "1 1 200px" }}><b style={{ display: "block", fontSize: 16 }}>{!d.movimientos.length ? "Movimientos del banco" : porRevisar.length ? `${porRevisar.length} ${porRevisar.length === 1 ? "movimiento" : "movimientos"} por revisar` : "Todo revisado"}</b>
          <span style={nota}>{d.movimientos.length ? `Último movimiento: ${fechaES(base.reduce((t, x) => (x.fecha > t ? x.fecha : t), ""))}` : "Descarga el extracto en la web de tu banco e impórtalo aquí. Sirve en Norma 43, Excel o CSV."}</span></div>{boton}
      </div>
      {quitar && <button disabled={busy} onClick={async () => { if (await confirmar(`¿Quitar los ${lote.length} movimientos de la última importación?`)) onBorrar({ creado_en: ult }); }} style={{ ...C.btnSm, marginTop: 10 }}>Quitar la última importación</button>}
    </section>
    {d.movimientos.length > 0 && <section style={C.panel}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 6 }}>
        <Seg size="sm" valor={ver} onChange={v => { setVer(v); setN(60); }} opciones={[{ k: "revisar", t: "Por revisar" }, { k: "todos", t: "Todos" }]} />
        {cuentas.length > 1 && <select value={cuenta} onChange={e => setCuenta(e.target.value)} aria-label="Cuenta" style={{ ...C.miniSelect, fontSize: 16, minHeight: 44, maxWidth: "100%", padding: "9px 28px 9px 12px" }}><option value="">Todas las cuentas</option>{cuentas.map(x => <option key={x} value={x}>{nombreCuenta(x)}</option>)}</select>}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar concepto o importe" aria-label="Buscar" style={{ ...C.input, flex: "1 1 180px", width: "auto" }} />
      </div>
      {!lista.length && <div style={{ ...C.empty, marginTop: 10 }}>{k ? "Nada coincide con la búsqueda." : "No queda nada por revisar."}</div>}
      {lista.slice(0, n).map(x => <Fila key={x.id} x={x} d={d} S={S} busy={busy} onAbrir={() => setAbierto(x.id)} onConciliar={onConciliar} />)}
      {lista.length > n && <button onClick={() => setN(v => v + 60)} style={{ ...C.btnGhost, width: "100%", marginTop: 10 }}>Ver más</button>}
    </section>}
    {previo && <Importar P={previo} d={d} cuentas={cuentas} busy={busy} onCerrar={() => setPrevio(null)} onImportar={async (xs) => { if (await onImportar(xs)) { setPrevio(null); setVer("revisar"); } }} />}
    {m && <Movimiento key={m.id} m={m} {...{ d, S, busy }} onCerrar={() => setAbierto(null)} onGuardar={async (ls, t) => { if (await onConciliar(m.id, ls, t)) setAbierto(null); }}
      onBorrar={async () => { if (await confirmar(m.enlaces.length ? "¿Borrar este movimiento? Sus facturas dejarán de constar como pagadas por el banco." : "¿Borrar este movimiento?") && await onBorrar({ id: m.id })) setAbierto(null); }}
      onGasto={() => { setAbierto(null); const t = Math.abs(m.resto), com = pista(m) === "comision", g = gastoVacio(); onGasto({ ...g, fecha: m.fecha, notas: m.concepto, movimiento: { id: m.id, resto: t, enlaces: m.enlaces.map(e => ({ factura: e.factura_id, importe: num(e.importe) })) }, categoria: com ? "Bancos y comisiones" : g.categoria, documento: com ? "recibo" : "factura", lineas: [{ ...g.lineas[0], precio: com ? t : Math.round(t / 1.21 * 100) / 100, iva: com ? 0 : 21 }] }); }} />}
  </>;
}

function Fila({ x, d, S, busy, onAbrir, onConciliar }) {
  const s = useMemo(() => (x.hecho ? null : clara(sugerir(x, d.facturas, S.pendiente))), [x, d, S]);
  return <div style={{ borderTop: "1px solid var(--line)" }}>
    <button onClick={onAbrir} style={{ ...fila, borderTop: "none", cursor: "pointer" }}><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.concepto || "Sin concepto"}</b>
      <span style={{ ...nota, display: "block" }}>{fechaES(x.fecha)}{x.enlaces.length ? ` · ${x.enlaces.map(e => (e.f ? quien(e.f) : "Factura")).join(", ")}` : x.tipo ? ` · ${TIPOS.find(t => t.k === x.tipo)?.t}` : ""}</span>
      {!x.hecho && x.enlaces.length > 0 && <Badge c="var(--amber)">Faltan {eur(Math.abs(x.resto))}</Badge>}</span><Importe v={x.importe} /><Icon n="right" s={16} c="var(--muted)" /></button>
    {s && <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 4px 10px" }}><span style={{ ...nota, flex: 1, minWidth: 0 }}>Parece <b style={{ color: "var(--text)" }}>{quien(s.f)}</b> ({s.motivos.join(", ")})</span><button disabled={busy} onClick={() => onConciliar(x.id, [...x.enlaces.map(e => ({ factura: e.factura_id, importe: num(e.importe) })), { factura: s.f.id, importe: s.importe }], null)} style={{ ...C.btnSm, minHeight: 44 }}><Icon n="check" s={15} />Emparejar</button></div>}
  </div>;
}

function Importar({ P, d, cuentas, busy, onCerrar, onImportar }) {
  const igual = P.cuenta && cuentas.find(x => x === P.cuenta || (/\d{10}$/.test(x) && x.slice(-10) === P.cuenta.slice(-10)));
  const [cta, setCta] = useState(igual || (P.cuenta ? P.cuenta : cuentas[0] || "")), [nueva, setNueva] = useState(cuentas.length || P.cuenta ? "" : "Cuenta principal");
  const nombre = (cta || nueva).trim().slice(0, 60), ops = [...new Set([...cuentas, ...(P.cuenta && !igual ? [P.cuenta] : [])])], R = useMemo(() => separarNuevos(P.lineas, d.movimientos, nombre), [P, d, nombre]), n = R.nuevos.length;
  return <Sheet title="Importar extracto" onClose={onCerrar} footer={<button disabled={busy || !n || !nombre} onClick={() => onImportar(R.nuevos)} style={{ ...C.btnPrimary, width: "100%", opacity: n && nombre ? 1 : .45 }}>{n ? `Importar ${n} ${n === 1 ? "movimiento" : "movimientos"}` : "No hay movimientos nuevos"}</button>}>
    {ops.length > 0 && <Field l="Cuenta"><select value={cta} onChange={e => setCta(e.target.value)} style={C.input}>{ops.map(x => <option key={x} value={x}>{nombreCuenta(x)}</option>)}<option value="">Otra cuenta…</option></select></Field>}
    {!cta && <Field l="Nombre de la cuenta"><input value={nueva} maxLength={60} onChange={e => setNueva(e.target.value)} placeholder="Ej. Cuenta principal" style={C.input} /></Field>}
    <div style={{ fontSize: 14 }}>{P.lineas.length} movimientos en el archivo{R.repetidos ? ` · ${R.repetidos} ya importados, no se repiten` : ""}</div>
    {P.ilegibles > 0 && <div role="alert" style={{ display: "flex", gap: 8, fontSize: 13.5, marginTop: 10 }}><Icon n="alert" s={17} c="var(--amber)" /><span>{P.ilegibles === 1 ? "Hay 1 línea que no se entiende y no se importará." : `Hay ${P.ilegibles} líneas que no se entienden y no se importarán.`} Compara el total con el de tu banco.</span></div>}
    <div style={{ marginTop: 12 }}>{R.nuevos.slice(0, 5).map(x => <div key={x.huella} style={{ display: "flex", gap: 10, alignItems: "center", borderTop: "1px solid var(--line)", minHeight: 48 }}><span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.concepto || "Sin concepto"}</span><span style={nota}>{fechaES(x.fecha)}</span></span><Importe v={x.importe} s={14} /></div>)}</div>
    {n > 5 && <div style={nota}>Y {n - 5} más.</div>}
  </Sheet>;
}

function Movimiento({ m, d, S, busy, onCerrar, onGuardar, onBorrar, onGasto }) {
  const [sel, setSel] = useState(() => new Map(m.enlaces.map(x => [x.factura_id, plano(num(x.importe))]))), [tipo, setTipo] = useState(m.tipo || ""), [q, setQ] = useState("");
  const F = (id) => d.facturas.find(f => f.id === id), cobro = num(m.importe) > 0, previo = (id) => num(m.enlaces.find(x => x.factura_id === id)?.importe), libre = (f) => Math.round((S.pendiente(f) + previo(f.id)) * 100) / 100;
  const sg = (f) => Math.sign(num(f.total)) * (f.tipo === "emitida" ? 1 : -1) * Math.sign(num(m.importe));     // 1: va a favor del movimiento; -1: lo descuenta (abonos)
  const suma = [...sel].reduce((t, [id, v]) => t + cent(v) * sg(F(id)), 0), falta = Math.abs(cent(m.importe)) - suma;
  const poner = (f) => setSel(o => { const s = new Map(o); if (s.has(f.id)) s.delete(f.id); else s.set(f.id, plano(sg(f) > 0 ? Math.min(libre(f), Math.max(falta, 1) / 100) : libre(f))); return s; });
  const sugeridas = useMemo(() => sugerir({ ...m, resto: m.importe }, d.facturas, (f) => S.pendiente(f) + previo(f.id)), [m, d, S]);   // eslint-disable-line react-hooks/exhaustive-deps
  const k = q.trim().toLowerCase(), encontradas = k ? d.facturas.filter(f => f.estado !== "borrador" && libre(f) > 0 && [quien(f), plano(f.total), f.fecha].some(v => String(v).toLowerCase().includes(k))).slice(0, 8) : [];
  const vistas = [...new Map([...[...sel.keys()].map(F), ...encontradas, ...(k ? [] : sugeridas.map(x => x.f))].filter(Boolean).map(f => [f.id, f])).values()];
  const mala = [...sel].some(([id, v]) => cent(v) <= 0 || cent(v) > cent(libre(F(id)))) || falta < 0 || (sel.size > 0 && suma <= 0), p = pista(m);
  return <Sheet title={cobro ? "Cobro" : "Pago"} libre onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8 }}><button disabled={busy} onClick={onBorrar} aria-label="Borrar movimiento" style={{ ...C.btnGhost, color: "var(--red)", padding: "11px 13px" }}><Icon n="trash" s={17} /></button><button disabled={busy || mala} onClick={() => onGuardar([...sel].map(([factura, v]) => ({ factura, importe: num(v) })), tipo || null)} style={{ ...C.btnPrimary, flex: 1, opacity: mala ? .45 : 1 }}>Guardar</button></div>}>
    <Importe v={m.importe} s={30} /><div style={{ fontWeight: 640, marginTop: 4, overflowWrap: "anywhere" }}>{m.concepto || "Sin concepto"}</div><div style={nota}>{fechaES(m.fecha)} · {nombreCuenta(m.cuenta)}</div>
    <div style={{ ...C.label, marginTop: 18 }}>{cobro ? "Facturas que se cobran con este ingreso" : "Gastos que se pagan con este cargo"}</div>
    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre, número o importe" aria-label="Buscar factura" style={C.input} />
    {!vistas.length && <div style={{ ...nota, padding: "12px 4px" }}>{k ? "No hay facturas pendientes que coincidan." : "No hay ninguna que encaje. Se puede buscar por nombre o importe."}</div>}
    {vistas.map(f => { const on = sel.has(f.id), mot = sugeridas.find(x => x.f.id === f.id)?.motivos; return <div key={f.id} style={{ borderBottom: "1px solid var(--line)" }}>
      <label style={{ ...fila, borderTop: "none", cursor: "pointer" }}><input type="checkbox" checked={on} onChange={() => poner(f)} style={{ width: 20, height: 20 }} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14.5, overflowWrap: "anywhere" }}>{quien(f)}</b><span style={nota}>{fechaES(f.fecha)}{libre(f) < Math.abs(num(f.total)) ? ` · quedan ${eur(libre(f))}` : ""}{mot ? ` · ${mot.join(", ")}` : ""}</span></span><b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(f.total)}</b></label>
      {on && <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 4px 10px 34px", fontSize: 13 }}>{sg(f) > 0 ? "Parte de este movimiento" : "Se descuenta"}<input inputMode="decimal" value={sel.get(f.id)} onChange={e => setSel(o => new Map(o).set(f.id, e.target.value))} aria-label={`Importe de ${quien(f)}`} style={{ ...C.input, width: 120, marginLeft: "auto", textAlign: "right" }} /></label>}
    </div>; })}
    {sel.size > 0 && <div role="status" style={{ fontSize: 13.5, fontWeight: 640, marginTop: 10, color: falta === 0 ? "var(--green)" : falta < 0 ? "var(--red)" : "var(--amber)" }}>{falta === 0 ? "Cuadra con el movimiento" : falta < 0 ? `Se pasa en ${eur(-falta / 100)}` : `Quedan ${eur(falta / 100)} sin asignar`}</div>}
    {!cobro && !sel.size && <button disabled={busy} onClick={onGasto} style={{ ...C.btnGhost, width: "100%", marginTop: 12 }}><Icon n="plus" s={16} />Añadir este gasto</button>}
    <div style={{ marginTop: 18 }}><Field l={sel.size ? "Qué es el resto" : "O indica qué es, si no tiene factura"} mb={0}><select value={tipo} onChange={e => setTipo(e.target.value)} style={C.input}><option value="">Sin indicar</option>{TIPOS.map(t => <option key={t.k} value={t.k}>{t.t}</option>)}</select></Field>
      {p && !tipo && !sel.size && <button onClick={() => setTipo(p)} style={{ ...C.btnSm, marginTop: 8 }}>Parece: {TIPOS.find(t => t.k === p).t}</button>}
      {["comision", "nomina", "seguridad_social"].includes(tipo) && !cobro && <div style={{ ...nota, marginTop: 8 }}>Indicarlo aquí no lo suma en Impuestos. Para que cuente como gasto, usa «Añadir este gasto».</div>}</div>
  </Sheet>;
}
