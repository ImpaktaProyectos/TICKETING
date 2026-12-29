// ===================== PANEL TIXFAST · PLANES DE SUSCRIPCIÓN =====================
// Crear, editar, comparar, ordenar, archivar y enviar a Stripe los planes que se venden.
// Cada plan: nombre, descripción, precio al mes, días de prueba, si se puede contratar,
// si es el recomendado, QUÉ incluye (funciones) y CUÁNTO (límites).
// · Los permisos se aplican al momento a todas las cuentas del plan (los comprueba la base de datos).
// · El precio solo afecta a las altas nuevas: Stripe mantiene el suyo a las suscripciones en marcha.
// · Los planes del sistema: «Fundador» (todo, sin cuota) y «Sin suscripción» (lo que tiene quien
//   no paga; se puede ajustar qué ve gratis).
import { confirmar } from "./confirmar";
import React, { useMemo, useState } from "react";
import { CATALOGO, GRUPOS, LIMITES, planAFormulario, formularioAPlan, resumenPlan, incluye, limitePlan, eurosTxt } from "./cuenta";
import { TarjetaPlan } from "./Suscripcion";
import { Hoja } from "./reservados";
import { Titulo, Grupo, Fila, FilaSwitch, Plegable, Vacio } from "./ajustes";
import { Icono, enTexto } from "./iconos";
import { enStripe } from "./adminCalc";
import { K, Campo, Cargando, NoCarga, Nota, rpc, servidor, useDatos } from "./adminPiezas";

const estadoPlan = (p) => p.publico ? ["A la venta", "var(--green)"] : ["Oculto", "var(--amber)"];

export function Planes({ avisar }) {
  const [lista, cargar] = useDatos("planes", () => rpc("admin_planes").then(x => x || []));
  const [stripe] = useDatos("stripe", () => servidor({ accion: "estado_stripe" }));   // { conectado, modo }
  const [editando, setEditando] = useState(null);    // plan (o {} para uno nuevo)
  const [busy, setBusy] = useState(null);
  if (!lista) return <><Titulo t="Planes y precios" />{lista === null ? <Cargando /> : <NoCarga onReintentar={cargar} />}</>;

  const venta = lista.filter(p => !p.sistema && !p.archivado), sistema = lista.filter(p => p.sistema), archivados = lista.filter(p => p.archivado && !p.sistema);
  const hacer = async (id, fn, ok) => { setBusy(id); try { const r = await fn(); if (ok) avisar(typeof ok === "function" ? ok(r) : ok); await cargar(); } catch (e) { avisar(e.message, true); } setBusy(null); };
  const aStripe = (p) => hacer(p.id, () => servidor({ accion: "plan_stripe", plan: p.id }), `✓ ${p.nombre} actualizado en Stripe`);
  const mover = (p, d) => { const otro = venta[venta.indexOf(p) + d]; if (!otro) return;
    hacer(p.id, async () => { await rpc("admin_plan_guardar", { p: { ...formularioAPlan(planAFormulario(p)).datos, orden: otro.orden } }); await rpc("admin_plan_guardar", { p: { ...formularioAPlan(planAFormulario(otro)).datos, orden: p.orden } }); }); };
  const archivar = async (p) => {
    if (!await confirmar(p.referencias ? `¿Archivar ${p.nombre}? Nadie nuevo podrá contratarlo. Las ${p.referencias} cuentas que lo tienen lo conservan.` : `¿Borrar ${p.nombre}? Ninguna cuenta lo usa.`)) return;
    setEditando(null); hacer(p.id, () => rpc("admin_plan_archivar", { p_plan: p.id }), (r) => r?.resultado === "borrado" ? `✓ ${p.nombre} borrado` : `✓ ${p.nombre} archivado`);
  };
  const duplicar = (p) => setEditando({ ...p, id: null, nombre: `${p.nombre} (copia)`.slice(0, 40), publico: false, destacado: false, sistema: false, cuentas: 0, pagando: 0, referencias: 0, stripe_price_id: null });
  const est = !stripe ? null : !stripe.conectado ? ["Sin conectar", "var(--red)", "Sin Stripe no se pueden cobrar las suscripciones"] : stripe.modo === "real" ? ["Cobro real", "var(--green)", "Los precios se envían solos al guardar"] : ["Modo pruebas", "var(--amber)", "Los cobros no son reales"];

  return (<>
    <Titulo t="Planes y precios" sub="Lo que incluye cada plan se aplica al momento. Un precio nuevo solo cuenta para las altas nuevas."><button onClick={() => setEditando({})} style={K.prim}><Icono n="mas" s={16} style={enTexto} />Nuevo plan</button></Titulo>
    {!venta.length ? <div style={{ marginBottom: 22 }}><Vacio ico={<Icono n="tarjeta" s={28} />} t="Aún no hay planes" sub="Crea el primero para que los clientes puedan suscribirse." /></div>
      : <div style={{ ...K.rejilla(290), marginBottom: 22 }}>{venta.map((p, i) => <TarjetaAdmin key={p.id} p={p} stripe={stripe} busy={busy} onEditar={() => setEditando(p)} onDuplicar={() => duplicar(p)} onStripe={() => aStripe(p)} onAntes={i > 0 ? () => mover(p, -1) : null} onDespues={i < venta.length - 1 ? () => mover(p, 1) : null} />)}</div>}
    <Grupo>
      {est && <Fila ico={<Icono n="tarjeta" s={18} />} t="Stripe" sub={est[2]}><span style={K.badge(est[1])}>{est[0]}</span></Fila>}
      {venta.length > 0 && <Plegable ico={<Icono n="lista" s={18} />} t="Comparar planes" sub="Todo lo que incluye cada uno, en una tabla"><Comparativa planes={[...venta, ...sistema.filter(p => p.id === "sin_suscripcion")]} /></Plegable>}
    </Grupo>
    <Grupo titulo="Planes especiales">
      {sistema.map(p => <Fila key={p.id} t={p.nombre} sub={p.id === "fundador" ? "Todo incluido y sin cuota. No se puede cambiar" : "Lo que puede usar quien no paga"} valor={`${p.cuentas} ${p.cuentas === 1 ? "cuenta" : "cuentas"}`} onClick={p.id === "fundador" ? undefined : () => setEditando(p)} />)}
      {archivados.length > 0 && <Plegable t="Archivados" valor={archivados.length}><div style={{ margin: "0 -16px -16px" }}>{archivados.map(p => <Fila key={p.id} t={p.nombre} sub={`${p.cuentas} ${p.cuentas === 1 ? "cuenta lo conserva" : "cuentas lo conservan"}`}><button disabled={!!busy} onClick={() => hacer(p.id, () => rpc("admin_plan_archivar", { p_plan: p.id, p_archivar: false }), `✓ ${p.nombre} recuperado. Edítalo para ponerlo a la venta`)} style={K.btn}>Recuperar</button></Fila>)}</div></Plegable>}
    </Grupo>
    {editando && <Editor plan={editando} stripe={stripe} avisar={avisar} onArchivar={editando.id && !editando.sistema ? () => archivar(editando) : null} onCerrar={(cambio) => { setEditando(null); if (cambio) cargar(); }} />}
  </>);
}

function TarjetaAdmin({ p, stripe, busy, onEditar, onDuplicar, onStripe, onAntes, onDespues }) {
  const r = resumenPlan(p), [t, c] = estadoPlan(p), pendiente = p.precio_mes != null && stripe?.conectado && !enStripe(p), ocupado = busy === p.id;
  const mini = (n, l, f) => <button type="button" disabled={!f || !!busy} onClick={f} aria-label={`${l} ${p.nombre}`} title={l} style={{ ...K.btn, width: 46, padding: 0, display: "grid", placeItems: "center", opacity: f ? 1 : .35 }}>{n}</button>;
  return (<article style={{ ...K.card, padding: 18, display: "flex", flexDirection: "column", ...(p.destacado ? { borderColor: "var(--accent)" } : {}) }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}><span style={K.badge(c)}>{t}</span>{p.destacado && <span style={K.badge("var(--accent)")}>Recomendado</span>}</div>
    <h3 style={{ ...K.h, fontSize: 18 }}>{p.nombre}</h3>
    <div style={{ margin: "4px 0 2px" }}>{p.precio_mes != null ? <><span style={{ fontSize: 32, fontWeight: 740, letterSpacing: "-.03em" }}>{eurosTxt(p.precio_mes)}</span> <span style={{ color: "var(--muted)" }}>al mes</span></> : <span style={{ fontSize: 22, fontWeight: 700, color: "var(--amber)" }}>Sin precio</span>}</div>
    <div style={{ fontSize: 13.5, color: "var(--muted)" }}>{p.dias_prueba ? `${p.dias_prueba} días de prueba` : "Sin prueba"} · {p.cuentas} {p.cuentas === 1 ? "cuenta" : "cuentas"}{p.pagando ? `, ${p.pagando} pagando` : ""}</div>
    <div style={{ fontSize: 14, lineHeight: 1.5, margin: "14px 0", flex: 1 }}>{r.incluye.length ? r.incluye.join(", ") : "Solo la ticketera"}{r.limites.length > 0 && <div style={{ color: "var(--muted)", marginTop: 4 }}>Hasta {r.limites.join(", ")}</div>}</div>
    {pendiente && <button disabled={!!busy} onClick={onStripe} style={{ ...K.btn, width: "100%", marginBottom: 8, color: "var(--amber)" }}>{ocupado ? "Enviando…" : "Enviar el precio a Stripe"}</button>}
    <div style={{ display: "flex", gap: 8 }}>
      <button disabled={!!busy} onClick={onEditar} style={{ ...K.btn, flex: 1 }}>Editar</button>
      {mini(<Icono n="documento" s={17} />, "Duplicar", onDuplicar)}{mini("←", "Poner antes", onAntes)}{mini("→", "Poner después", onDespues)}
    </div>
  </article>);
}

/* ---------- Tabla: qué incluye cada plan, de un vistazo ---------- */
function Comparativa({ planes }) {
  const celda = { padding: "8px 10px", borderBottom: "1px solid var(--line)", fontSize: 13, textAlign: "center", whiteSpace: "nowrap" };
  return (<div data-scroll style={{ overflowX: "auto", margin: "0 -16px", WebkitOverflowScrolling: "touch" }}>
      <table style={{ borderCollapse: "collapse", minWidth: "100%" }}>
        <thead><tr><th style={{ ...celda, textAlign: "left", position: "sticky", left: 0, background: "var(--solido)" }}></th>{planes.map(p => <th key={p.id} style={{ ...celda, fontWeight: 740 }}>{p.nombre}<div style={{ fontWeight: 600, color: "var(--muted)", fontSize: 12 }}>{p.precio_mes > 0 ? eurosTxt(p.precio_mes) : "Gratis"}</div></th>)}</tr></thead>
        <tbody>
          {Object.entries(CATALOGO).map(([f, d]) => <tr key={f}><td style={{ ...celda, textAlign: "left", position: "sticky", left: 0, background: "var(--solido)", fontWeight: 640 }}>{d.corto}</td>
            {planes.map(p => <td key={p.id} style={{ ...celda, color: incluye(p, f) ? "var(--green)" : "var(--muted)", fontWeight: 740 }}>{incluye(p, f) ? "✓" : "—"}</td>)}</tr>)}
          {Object.entries(LIMITES).map(([k, d]) => <tr key={k}><td style={{ ...celda, textAlign: "left", position: "sticky", left: 0, background: "var(--solido)", fontWeight: 640 }}>{d.t}</td>
            {planes.map(p => <td key={p.id} style={celda}>{limitePlan(p, k) ?? "∞"}</td>)}</tr>)}
        </tbody>
      </table>
    </div>);
}

/* ---------- Editor de un plan ---------- */
function Editor({ plan, stripe, avisar, onArchivar, onCerrar }) {
  const nuevo = !plan.id;
  const sistema = !!plan.sistema;
  const [f, setF] = useState(() => planAFormulario(nuevo && !plan.limites ? null : plan));
  const [busy, setBusy] = useState(false);
  const [errores, setErrores] = useState([]);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const setLim = (k, v) => setF(o => ({ ...o, limites: { ...o.limites, [k]: v } }));
  const toggleF = (k) => setF(o => ({ ...o, incluye: o.incluye.includes(k) ? o.incluye.filter(x => x !== k) : [...o.incluye, k] }));
  const { errores: errVivos, datos } = useMemo(() => formularioAPlan(f, { sistema }), [f, sistema]);
  const previa = { ...plan, nombre: datos.nombre || "Nombre del plan", descripcion: datos.descripcion, precio_mes: datos.precio_mes ?? 0, dias_prueba: datos.dias_prueba, destacado: datos.destacado,
    limites: { bloquea: Object.keys(CATALOGO).filter(k => !datos.incluye.includes(k)), ...Object.fromEntries(Object.entries(datos.limites).filter(([, v]) => v != null)) } };
  const quitadas = !nuevo ? Object.keys(CATALOGO).filter(k => incluye(plan, k) && !datos.incluye.includes(k)) : [];
  const precioCambia = !nuevo && plan.precio_mes != null && datos.precio_mes != null && Number(plan.precio_mes) !== datos.precio_mes;

  const guardar = async () => {
    if (busy) return;
    if (errVivos.length) { setErrores(errVivos); return; }
    const avisos = [];
    if (quitadas.length && plan.cuentas) avisos.push(`${plan.cuentas} ${plan.cuentas === 1 ? "cuenta deja" : "cuentas dejan"} de poder usar ${quitadas.map(k => CATALOGO[k].corto).join(", ")} desde ya (sus datos no se borran).`);
    if (precioCambia && plan.pagando) avisos.push(`Las ${plan.pagando} suscripciones en marcha seguirán pagando ${eurosTxt(plan.precio_mes)}. El nuevo precio es para las altas nuevas.`);
    if (!await confirmar(`¿${nuevo ? "Crear" : "Guardar"} ${datos.nombre}?${avisos.length ? "\n\n" + avisos.join("\n\n") : ""}`)) return;
    setBusy(true); setErrores([]);
    try {
      const r = await rpc("admin_plan_guardar", { p: { ...datos, id: nuevo ? null : plan.id, orden: plan.orden ?? null } });
      let txt = `✓ ${datos.nombre} ${nuevo ? "creado" : "guardado"}`;
      if (r?.stripe && stripe?.conectado) {
        try { await servidor({ accion: "plan_stripe", plan: r.id }); txt += " y actualizado en Stripe"; }
        catch { txt += ". No se ha podido actualizar en Stripe: pulsa «Enviar el precio a Stripe»."; }
      }
      avisar(txt); onCerrar(true);
    } catch (e) { setErrores([e.message]); setBusy(false); }
  };

  const titulo = nuevo ? "Nuevo plan" : plan.id === "sin_suscripcion" ? "Sin suscripción (gratis)" : `Editar ${plan.nombre}`;
  const nIncluye = f.incluye.length, topes = Object.entries(LIMITES).filter(([k]) => ![null, undefined, ""].includes(f.limites[k]));
  return (<Hoja title={titulo} sub={plan.id === "sin_suscripcion" ? "Lo que puede usar quien se registra y no paga. La ticketera es siempre gratis." : null} ancho={680} onClose={() => !busy && onCerrar(false)} footer={<>
    {errores.length > 0 && <div role="alert" style={{ color: "var(--red)", fontSize: 14, fontWeight: 640, marginBottom: 10 }}>{errores.map((x, i) => <div key={i}>{x}</div>)}</div>}
    <button onClick={guardar} disabled={busy} style={{ ...K.prim, width: "100%", opacity: busy ? .5 : 1 }}>{busy ? "Guardando…" : nuevo ? "Crear plan" : "Guardar cambios"}</button></>}>
    <Campo l="Nombre" style={{ marginBottom: 14 }}><input value={f.nombre} maxLength={40} onChange={e => set("nombre", e.target.value)} placeholder="TIXFAST Pro" style={K.input} /></Campo>
    {!sistema && <>
      <Campo l="Descripción corta (la ve el cliente)" style={{ marginBottom: 14 }}><input value={f.descripcion} maxLength={300} onChange={e => set("descripcion", e.target.value)} placeholder="Para quien hace varios eventos al mes" style={K.input} /></Campo>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
        <Campo l="Precio al mes (€)" pie="IVA incluido"><input value={f.precio} inputMode="decimal" placeholder="Sin precio" onChange={e => set("precio", e.target.value.replace(/[^\d.,]/g, "").slice(0, 9))} style={{ ...K.input, fontSize: 20, fontWeight: 700 }} /></Campo>
        <Campo l="Días de prueba" pie="0 si no hay prueba"><input value={f.dias_prueba} inputMode="numeric" onChange={e => set("dias_prueba", e.target.value.replace(/\D/g, "").slice(0, 2))} style={{ ...K.input, fontSize: 20, fontWeight: 700 }} /></Campo>
      </div>
      {precioCambia && <Nota>{plan.pagando ? `Las ${plan.pagando} suscripciones en marcha mantienen su precio. ` : ""}El precio nuevo es para las altas nuevas.</Nota>}
      <Grupo>
        <FilaSwitch t="A la venta" sub="Sale en la pantalla de suscripción" on={f.publico} onChange={v => set("publico", v)} disabled={!!plan.archivado} />
        <FilaSwitch t="Recomendado" sub="Sale destacado. Solo puede haber uno" on={f.destacado} onChange={v => set("destacado", v)} />
      </Grupo>
    </>}
    <Grupo>
      <Plegable t="Qué incluye" sub={nIncluye === Object.keys(CATALOGO).length ? "Todo" : nIncluye ? `${nIncluye} de ${Object.keys(CATALOGO).length}` : "Solo la ticketera"} abierto={nuevo || sistema}>
        <div style={{ margin: "0 -16px -16px" }}>{GRUPOS.map(([g, gt]) => <React.Fragment key={g}><div style={{ ...K.lbl, margin: "10px 16px 2px" }}>{gt}</div>{Object.entries(CATALOGO).filter(([, d]) => d.grupo === g).map(([k, d]) => <FilaSwitch key={k} t={d.corto} sub={d.d} on={f.incluye.includes(k)} onChange={() => toggleF(k)} />)}</React.Fragment>)}</div>
      </Plegable>
      <Plegable t="Límites" sub={topes.length ? topes.map(([k, d]) => `${d.t}: ${f.limites[k]}`).join(" · ") : "Sin límites"}>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 4 }}>Al llegar al límite no se pierde nada: solo no se puede crear uno más.</div>
        <div style={{ margin: "0 -16px -16px" }}>{Object.entries(LIMITES).map(([k, d]) => <Limite key={k} d={d} valor={f.limites[k]} onChange={(v) => setLim(k, v)} />)}</div>
      </Plegable>
      {!sistema && <Plegable t="Así lo ve el cliente"><div style={{ pointerEvents: "none" }}><TarjetaPlan p={previa} elegido conPrueba onElegir={() => {}} /></div></Plegable>}
    </Grupo>
    {quitadas.length > 0 && plan.cuentas > 0 && <Nota>Al guardar, {plan.cuentas} {plan.cuentas === 1 ? "cuenta deja" : "cuentas dejan"} de tener {quitadas.map(k => CATALOGO[k].corto).join(", ")}.</Nota>}
    {onArchivar && !plan.archivado && <button type="button" disabled={busy} onClick={onArchivar} style={{ ...K.btn, width: "100%", color: "var(--red)", marginBottom: 12 }}>{plan.referencias ? "Archivar este plan" : "Borrar este plan"}</button>}
  </Hoja>);
}

function Limite({ d, valor, onChange }) {
  const con = !(valor === null || valor === undefined || valor === "");
  return (<>
    <FilaSwitch t={d.t} sub={con ? d.d : "Sin límite"} on={con} onChange={v => onChange(v ? Math.max(d.min, 1) : null)} />
    {con && <div style={{ padding: "0 16px 14px", border: "none" }}><input value={String(valor)} inputMode="numeric" aria-label={`Máximo: ${d.t}`} onChange={e => { const v = e.target.value.replace(/\D/g, "").slice(0, 5); onChange(v === "" ? null : Number(v)); }} style={{ ...K.input, maxWidth: 140, fontSize: 18, fontWeight: 700 }} /></div>}
  </>);
}
