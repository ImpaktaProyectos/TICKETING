// ===================== PANEL TIXFAST · DESCUENTOS =====================
// Códigos que el cliente escribe al suscribirse. Se crean en Stripe, que es quien los aplica al cobrar.
import React, { useMemo, useState } from "react";
import { confirmar } from "./confirmar";
import { Hoja } from "./reservados";
import { Titulo, Grupo, Fila, FilaSwitch, Opciones, Plegable, Vacio } from "./ajustes";
import { Icono, enTexto } from "./iconos";
import { eurosTxt } from "./cuenta";
import { DURACIONES, aLaVenta, codigoAlAzar, limpiarCodigo, descuentoTxt, duracionTxt, estadoCodigo, formularioACodigo, precioCon } from "./adminCalc";
import { K, Badge, Campo, Chips, Nota, Cargando, NoCarga, fecha, rpc, servidor, useDatos } from "./adminPiezas";

export function Descuentos({ avisar }) {
  const [codigos, cargar, poner] = useDatos("codigos", () => servidor({ accion: "codigos" }).then(r => r.codigos));
  const [planes] = useDatos("planes", () => rpc("admin_planes"));
  const [hoja, setHoja] = useState(null);   // "nuevo" o el código abierto
  const nombrePlan = (id) => (planes || []).find(p => p.id === id)?.nombre || id;
  const lista = codigos || [], vivos = lista.filter(c => estadoCodigo(c).vivo), otros = lista.filter(c => !estadoCodigo(c).vivo);
  const uso = (c) => `${c.usos}${c.max ? ` de ${c.max}` : ""} ${c.usos === 1 && !c.max ? "uso" : "usos"}`;
  const fila = (c) => <Fila key={c.id} ico={<Icono n="regalo" s={18} />} t={c.codigo} sub={[descuentoTxt(c), c.plan ? `solo ${nombrePlan(c.plan)}` : null, uso(c), c.caduca ? `hasta el ${fecha(c.caduca)}` : null].filter(Boolean).join(" · ")} onClick={() => setHoja(c)}><Badge e={estadoCodigo(c)} /></Fila>;
  return (<>
    <Titulo t="Códigos de descuento" sub="El cliente escribe el código al suscribirse y paga menos.">
      {lista.length > 0 && <button onClick={() => setHoja("nuevo")} style={K.prim}><Icono n="mas" s={16} style={enTexto} />Crear código</button>}
    </Titulo>
    {codigos === null && <Cargando />}
    {codigos === false && <NoCarga onReintentar={cargar}>Los códigos se guardan en Stripe. Comprueba que está conectado e inténtalo de nuevo.</NoCarga>}
    {codigos && !lista.length && <Vacio ico={<Icono n="regalo" s={28} />} t="Aún no hay ningún código" sub="Crea uno para una feria, una campaña o un cliente concreto."><button onClick={() => setHoja("nuevo")} style={{ ...K.prim, width: "100%" }}>Crear el primer código</button></Vacio>}
    {vivos.length > 0 && <Grupo titulo="Se pueden usar">{vivos.map(fila)}</Grupo>}
    {otros.length > 0 && <Grupo><Plegable t="Terminados o desactivados" valor={otros.length} abierto={!vivos.length}><div style={{ margin: "0 -16px -16px" }}>{otros.map(fila)}</div></Plegable></Grupo>}
    {hoja === "nuevo" && <NuevoCodigo planes={aLaVenta(planes)} avisar={avisar} onClose={() => setHoja(null)} onCreado={c => { poner([c, ...lista]); setHoja(c); }} />}
    {hoja && hoja !== "nuevo" && <FichaCodigo c={hoja} planTxt={hoja.plan ? nombrePlan(hoja.plan) : "Todos los planes"} uso={uso(hoja)} avisar={avisar} onClose={() => setHoja(null)} onCambio={c => { poner(lista.map(x => x.id === c.id ? c : x)); setHoja(c); }} />}
  </>);
}

function FichaCodigo({ c, planTxt, uso, avisar, onClose, onCambio }) {
  const [busy, setBusy] = useState(false);
  const e = estadoCodigo(c), acabado = e.t === "Agotado" || e.t === "Caducado";
  const texto = `Usa el código ${c.codigo} al suscribirte a TIXFAST: ${descuentoTxt(c)} de descuento${c.caduca ? `, hasta el ${fecha(c.caduca)}` : ""}. ${window.location.origin}`;
  const copiar = async (t, ok) => { try { await navigator.clipboard.writeText(t); avisar(ok); } catch { avisar("No se ha podido copiar", true); } };
  const compartir = async () => { if (!navigator.share) return copiar(texto, "✓ Mensaje copiado"); try { await navigator.share({ text: texto }); } catch { /* cancelado */ } };
  const estado = async () => {
    if (c.activo && !await confirmar(`¿Desactivar ${c.codigo}? Nadie más podrá usarlo. Quien ya lo usó conserva su descuento.`)) return;
    setBusy(true);
    try { const r = await servidor({ accion: "codigo_estado", id: c.id, activo: !c.activo }); avisar(c.activo ? "✓ Código desactivado" : "✓ Código activado"); onCambio(r.codigo); } catch (x) { avisar(x.message, true); }
    setBusy(false);
  };
  return (<Hoja title={c.codigo} sub={descuentoTxt(c)} onClose={onClose}
    footer={e.vivo ? <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}><button onClick={() => copiar(c.codigo, "✓ Código copiado")} style={K.btn}>Copiar código</button><button onClick={compartir} style={K.prim}>Compartir</button></div> : null}>
    <Grupo>
      <Fila t="Estado"><Badge e={e} /></Fila>
      <Fila t="Vale para" valor={planTxt} />
      <Fila t="Se ha usado" valor={uso} />
      <Fila t="Termina" valor={c.caduca ? fecha(c.caduca) : "Sin fecha"} />
      <Fila t="Quién puede usarlo" valor={c.nuevos ? "Clientes nuevos" : "Cualquiera"} />
    </Grupo>
    {!acabado && <button disabled={busy} onClick={estado} style={{ ...K.btn, width: "100%", color: c.activo ? "var(--red)" : "var(--text)", marginBottom: 10 }}>{busy ? "Guardando…" : c.activo ? "Desactivar el código" : "Volver a activarlo"}</button>}
  </Hoja>);
}

function NuevoCodigo({ planes, avisar, onClose, onCreado }) {
  const [f, setF] = useState({ codigo: "", tipo: "pct", valor: "20", meses: 3, plan: "", max: "", caduca: "", nuevos: false });
  const [busy, setBusy] = useState(false), [errores, setErrores] = useState([]);
  const set = (k, v) => { setF(o => ({ ...o, [k]: v })); setErrores([]); };
  const { errores: vivos, datos } = useMemo(() => formularioACodigo(f), [f]);
  const plan = planes.find(p => p.id === f.plan) || planes.find(p => p.destacado) || planes[0];
  const valido = f.tipo === "pct" ? datos.pct >= 1 && datos.pct <= 100 : datos.euros > 0;
  const pruebaLarga = f.meses === 1 && (f.plan ? [plan] : planes).some(p => p && Number(p.dias_prueba) >= 28);
  const crear = async () => {
    if (vivos.length) { setErrores(vivos); return; }
    setBusy(true);
    try { const r = await servidor({ accion: "codigo_crear", ...datos }); avisar(`✓ Código ${datos.codigo} creado`); onCreado(r.codigo); }
    catch (e) { setErrores([e.message]); setBusy(false); }
  };
  return (<Hoja title="Crear un código" onClose={() => !busy && onClose()} footer={<>
    {errores.length > 0 && <div role="alert" style={{ color: "var(--red)", fontSize: 14, fontWeight: 640, marginBottom: 10 }}>{errores.map(x => <div key={x}>{x}</div>)}</div>}
    <button disabled={busy} onClick={crear} style={{ ...K.prim, width: "100%", opacity: busy ? .6 : 1 }}>{busy ? "Creando…" : "Crear código"}</button></>}>
    <Campo l="Código que escribirá el cliente" style={{ marginBottom: 16 }}>
      <span style={{ display: "flex", gap: 8 }}>
        <input value={f.codigo} onChange={e => set("codigo", limpiarCodigo(e.target.value))} placeholder="VERANO25" autoCapitalize="characters" autoComplete="off" spellCheck={false} style={{ ...K.input, flex: 1, minWidth: 0, fontSize: 20, fontWeight: 700, letterSpacing: ".04em" }} />
        <button type="button" onClick={() => set("codigo", codigoAlAzar())} style={K.btn}>Al azar</button>
      </span>
    </Campo>
    <Grupo>
      <Opciones t="Descuento" valor={f.tipo} onCambio={v => setF(o => ({ ...o, tipo: v, valor: v === "pct" ? "20" : "10" }))} items={[["pct", "Porcentaje"], ["eur", "Euros al mes"]]} />
      <div style={{ padding: "14px 16px", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span style={{ position: "relative", flex: "1 1 110px" }}><input aria-label={f.tipo === "pct" ? "Porcentaje de descuento" : "Euros de descuento"} inputMode="decimal" value={f.valor} onChange={e => set("valor", e.target.value.replace(/[^\d.,]/g, "").slice(0, 7))} style={{ ...K.input, fontSize: 20, fontWeight: 700, paddingRight: 36 }} /><b aria-hidden="true" style={{ position: "absolute", right: 14, top: 13, color: "var(--muted)" }}>{f.tipo === "pct" ? "%" : "€"}</b></span>
        {(f.tipo === "pct" ? ["10", "20", "50", "100"] : ["5", "10", "20"]).map(v => <button key={v} type="button" aria-pressed={f.valor === v} onClick={() => set("valor", v)} style={{ ...K.chip(f.valor === v), padding: "0 12px" }}>{v}</button>)}
      </div>
    </Grupo>
    <span style={K.lbl}>¿Cuánto dura?</span>
    <div style={{ marginBottom: 18 }}><Chips label="Cuánto dura" items={DURACIONES} valor={f.meses} onElegir={v => set("meses", v)} /></div>
    {planes.length > 1 && <><span style={K.lbl}>¿Para qué plan?</span><div style={{ marginBottom: 18 }}><Chips label="Para qué plan" items={[["", "Todos"], ...planes.map(p => [p.id, p.nombre])]} valor={f.plan} onElegir={v => set("plan", v)} /></div></>}
    <Grupo>
      <Plegable t="Límites" sub={[datos.max ? `máximo ${datos.max} usos` : null, f.caduca ? `hasta el ${fecha(f.caduca + "T12:00")}` : null, f.nuevos ? "solo clientes nuevos" : null].filter(Boolean).join(" · ") || "Sin límite de usos ni de fecha"}>
        <div style={{ ...K.rejilla(150), marginBottom: 6 }}>
          <Campo l="Máximo de usos"><input inputMode="numeric" value={f.max} placeholder="Sin límite" onChange={e => set("max", e.target.value.replace(/\D/g, "").slice(0, 6))} style={K.input} /></Campo>
          <Campo l="Último día"><input type="date" value={f.caduca} onChange={e => set("caduca", e.target.value)} style={{ ...K.input, minWidth: 0, WebkitAppearance: "none" }} /></Campo>
        </div>
        <div style={{ margin: "0 -16px -10px" }}><FilaSwitch t="Solo clientes nuevos" sub="Quien ya ha pagado alguna vez no podrá usarlo" on={f.nuevos} onChange={v => set("nuevos", v)} /></div>
      </Plegable>
    </Grupo>
    {valido && plan && <div aria-live="polite" style={{ ...K.card, marginBottom: 14, borderColor: "color-mix(in srgb, var(--green) 45%, transparent)" }}>
      <div style={{ fontSize: 13.5, color: "var(--muted)" }}>{plan.nombre} con {datos.codigo || "el código"}</div>
      <div style={{ fontSize: 24, fontWeight: 740, letterSpacing: "-.02em", margin: "2px 0" }}><s style={{ color: "var(--muted)", fontWeight: 600, fontSize: 18 }}>{eurosTxt(plan.precio_mes)}</s> {eurosTxt(precioCon(plan.precio_mes, datos))} <span style={{ fontSize: 15, fontWeight: 600 }}>al mes</span></div>
      <div style={{ fontSize: 14 }}>{duracionTxt(f.meses)[0].toUpperCase() + duracionTxt(f.meses).slice(1)}{f.meses ? `. Después, ${eurosTxt(plan.precio_mes)} al mes.` : "."}</div>
    </div>}
    {valido && f.meses === 0 && precioCon(plan?.precio_mes || 1, datos) === 0 && <Nota>Con este código la suscripción sale gratis para siempre.</Nota>}
    {pruebaLarga && <Nota>El descuento empieza a contar con la prueba gratis. Con una prueba de un mes, conviene que dure 3 meses o más.</Nota>}
  </Hoja>);
}
