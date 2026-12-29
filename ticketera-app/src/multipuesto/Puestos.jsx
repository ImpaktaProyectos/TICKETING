// ===================== MULTIPUESTO · PUESTOS DEL EVENTO (organizador) =====================
// Una fila por puesto con lo que le falta. Alta en tres pasos: nombre y comisión, productos y activar el móvil.
// ACTIVACIÓN: QR que se escanea allí mismo (15 min) o enlace que se envía (24 h), de un solo uso y uno a la vez por
// puesto (al crear otro, el anterior deja de valer). La primera vez el puesto crea su propio PIN (la organización no
// lo ve) y su móvil se lo pide cada 12 h. Si lo olvida, se borra aquí y lo crea al activar otra vez un móvil.
import { confirmar } from "../confirmar";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import QrCodigo from "../qr/QrCodigo";
import { useAcceso, puede, hoyLocal } from "../cuenta";
import { Escaparate } from "../Escaparate";
import { Hoja } from "../reservados";
import { Fila, Grupo, Opciones, Pasos, Plegable, Vacio } from "../ajustes";
import { consumicionesDelEvento, estadoPuesto, repartoEjemplo, textoComision, validarPuesto } from "./modelo";
import { Icono } from "../iconos";

const COLORES = [["#ff5a3c", "Naranja"], ["#a855f7", "Morado"], ["#3b82f6", "Azul"], ["#22d3a6", "Verde"], ["#ffb400", "Amarillo"], ["#ec4899", "Rosa"], ["#14b8a6", "Turquesa"], ["#f97316", "Mandarina"]];
const K = {
  btn: { width: "100%", minHeight: 48, padding: "0 16px", borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontWeight: 640, fontSize: 15, cursor: "pointer", boxSizing: "border-box" },
  prim: { width: "100%", minHeight: 50, padding: "0 16px", borderRadius: 16, border: "none", background: "var(--accent)", color: "#fff", fontWeight: 680, fontSize: 15.5, cursor: "pointer", boxSizing: "border-box" },
  input: { width: "100%", boxSizing: "border-box", minHeight: 48, padding: "0 14px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", font: "inherit", fontSize: 16, outline: "none" },
  lbl: { display: "block", fontSize: 13.5, fontWeight: 640, color: "var(--muted)", margin: "0 4px 7px" },
  nota: { fontSize: 13.5, color: "var(--muted)", lineHeight: 1.45, margin: "8px 4px 0" },
};
const eur = (n) => Number(n).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const numero = (t) => t.replace(/[^\d.,]/g, "").slice(0, 8);
const coma = (n) => n != null ? String(n).replace(".", ",") : "";
const fechaHora = (iso) => { try { return new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const nombres = (l) => l.length <= 3 ? l.join(", ") : `${l.slice(0, 3).join(", ")} y ${l.length - 3} más`;
async function rpc(nombre, args) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw Object.assign(new Error(String(error.message || "").startsWith("TIXFAST: ") ? error.message.slice(9) : navigator.onLine ? "No se ha podido completar" : "Sin conexión: hace falta internet"), { mostrar: true });
  return data;
}
const IcoPuesto = ({ color }) => <span style={{ color, display: "flex" }}><Icono n="carpa" s={19} /></span>;

export function Puestos({ ev, flash, onProductos }) {
  const acc = useAcceso();
  const [lista, setLista] = useState(null);
  const [ficha, setFicha] = useState(null);       // id del puesto abierto
  const [editar, setEditar] = useState(null);     // { puesto, solo: "datos" | "productos" } o { puesto: null } (alta)
  const [activar, setActivar] = useState(null);   // puesto
  const [busy, setBusy] = useState(false);
  const cargar = () => rpc("puestos_evento", { p_evento: ev.id }).then(x => { setLista(x || []); return x || []; }).catch(() => { setLista(l => l || false); return null; });
  useEffect(() => { setLista(null); setFicha(null); cargar(); }, [ev.id]);
  const consumiciones = useMemo(() => consumicionesDelEvento(ev), [ev]);
  const nombreDe = (clave) => consumiciones.find(c => c.clave === clave)?.nombre || clave;
  const hacer = async (fn, ok) => { if (busy) return; setBusy(true); try { await fn(); flash(ok); await cargar(); return true; } catch (e) { flash(e?.mostrar ? e.message : "No se ha podido completar", "warn"); } finally { setBusy(false); } };

  const cambiarActivo = async (p, activo) => {
    if (!activo && !await confirmar(`¿Desactivar ${p.nombre}? Sus móviles dejan de funcionar al momento y no podrá canjear. Lo que ya ha entregado se conserva.`)) return;
    hacer(() => rpc("puesto_guardar", { p: { ...validarPuesto({ ...p, activo }).datos, evento_id: ev.id } }), activo ? `${p.nombre} vuelve a estar activo` : `${p.nombre} desactivado`);
  };
  const borrarPin = async (p) => await confirmar(`¿Borrar el PIN de ${p.nombre}? Para crear uno nuevo, el puesto tendrá que activar otra vez un móvil.`)
    && hacer(() => rpc("puesto_borrar_pin", { p_puesto: p.id }), "PIN borrado. Activa un móvil para crear otro.");
  const desvincular = async (p) => await confirmar(`¿Desvincular ${p.sesiones === 1 ? "el móvil" : `los ${p.sesiones} móviles`} de ${p.nombre}? Para volver a usarlos hará falta activarlos otra vez.`)
    && hacer(() => rpc("puesto_cerrar_sesiones", { p_puesto: p.id }), "Móviles desvinculados");
  const borrar = async (p) => {
    if (!await confirmar(`¿Borrar ${p.nombre}? No se puede deshacer.`)) return;
    if (await hacer(() => rpc("puesto_borrar", { p_puesto: p.id }), `${p.nombre} borrado`)) setFicha(null);
  };

  const abierto = lista && lista.find(p => p.id === ficha);
  return (<Escaparate activo={!puede(acc, "multipuesto", ev, hoyLocal())} funcion="multipuesto">
    <div>
      {lista === null && <Grupo><Fila t="Cargando puestos…" /></Grupo>}
      {lista === false && <Grupo><Fila tono="ambar" ico={<Icono n="aviso" s={18} />} t="No se han podido cargar los puestos" sub="Revisa la conexión y toca para volver a intentarlo" onClick={() => { setLista(null); cargar(); }} /></Grupo>}
      {lista && !consumiciones.length && <Vacio ico={<Icono n="carrito" s={28} />} t="Primero, los productos" sub="Crea en las cajas lo que se va a vender, por ejemplo «Hamburguesa». Después se elige qué puesto entrega cada cosa.">
        {onProductos && <button onClick={onProductos} style={K.prim}>Añadir productos</button>}</Vacio>}
      {lista && !lista.length && consumiciones.length > 0 && <Vacio ico={<Icono n="carpa" s={28} />} t="Aún no hay puestos" sub="Las cajas venden los tickets y cada puesto (food truck, caseta, proveedor) los canjea con su móvil.">
        <button onClick={() => setEditar({ puesto: null })} style={K.prim}>Añadir el primer puesto</button></Vacio>}
      {lista && lista.length > 0 && <>
        <Grupo pie="Cada puesto solo canjea sus productos y solo ve lo suyo.">
          {lista.map(p => { const e = estadoPuesto(p); return <Fila key={p.id} ico={<IcoPuesto color={p.activo ? p.color : "var(--muted)"} />} t={p.nombre} sub={e.t} tono={e.tono} valor={textoComision({ tipo: p.comision_tipo, valor: p.comision_valor }).replace(" por unidad", "/ud.")} valorC="var(--muted)" onClick={() => setFicha(p.id)} />; })}
        </Grupo>
        {consumiciones.length > 0 && <button onClick={() => setEditar({ puesto: null })} style={K.prim}>Añadir un puesto</button>}
      </>}
    </div>
    {abierto && !editar && !activar && <Ficha p={abierto} nombreDe={nombreDe} busy={busy} onCerrar={() => setFicha(null)} onEditar={(solo) => setEditar({ puesto: abierto, solo })} onActivar={() => setActivar(abierto)}
      onActivo={(v) => cambiarActivo(abierto, v)} onPin={() => borrarPin(abierto)} onDesvincular={() => desvincular(abierto)} onBorrar={() => borrar(abierto)} />}
    {editar && <Editor ev={ev} {...editar} usados={(lista || []).map(p => p.color)} consumiciones={consumiciones} flash={flash} onCambio={cargar} onCerrar={() => { setEditar(null); cargar(); }} />}
    {activar && <Hoja title="Activar un móvil" sub={activar.nombre} onClose={() => { setActivar(null); cargar(); }} footer={<button onClick={() => { setActivar(null); cargar(); }} style={K.btn}>Cerrar</button>}>
      <Activacion puesto={activar} ev={ev} /></Hoja>}
  </Escaparate>);
}

/* ---------- Ficha: cómo está, el paso que toca y, aparte, lo delicado ---------- */
function Ficha({ p, nombreDe, busy, onCerrar, onEditar, onActivar, onActivo, onPin, onDesvincular, onBorrar }) {
  const e = estadoPuesto(p);
  const principal = !p.activo ? ["Volver a activar el puesto", () => onActivo(true)] : e.falta === "productos" ? ["Elegir sus productos", () => onEditar("productos")] : [p.sesiones ? "Activar otro móvil" : "Activar el móvil", onActivar];
  const propias = p.productos.filter(x => x.comision_tipo).length;
  return (<Hoja title={p.nombre} sub={p.contacto || null} onClose={onCerrar}>
    <div style={{ display: "flex", alignItems: "center", gap: 9, fontWeight: 640, fontSize: 15.5, margin: "0 4px 14px", color: e.tono === "verde" ? "var(--green)" : e.tono === "ambar" ? "var(--amber)" : "var(--muted)" }}>
      <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 9, background: "currentColor", flexShrink: 0 }} />{e.t}</div>
    <button disabled={busy} onClick={principal[1]} style={{ ...(e.falta || !p.activo ? K.prim : K.btn), marginBottom: 20 }}>{principal[0]}</button>
    <Grupo>
      <Fila ico={<Icono n="lapiz" s={18} />} t="Nombre y comisión" sub={`La organización se queda ${textoComision({ tipo: p.comision_tipo, valor: p.comision_valor })}`} onClick={() => onEditar("datos")} />
      <Fila ico={<Icono n="ticket" s={18} />} t="Productos que entrega" sub={p.productos.length ? `${nombres(p.productos.map(x => nombreDe(x.consumicion)))}${propias ? ` (${propias} con comisión propia)` : ""}` : "Ninguno"} onClick={() => onEditar("productos")} />
      <Fila ico={<Icono n="movil" s={18} />} t="Móviles activados" sub={p.ultimo_uso ? `Último uso: ${fechaHora(p.ultimo_uso)}` : "Todavía sin usar"} valor={p.sesiones || 0} />
      <Fila ico={<Icono n="ok" s={18} />} t="Tickets canjeados" valor={p.canjes || 0} />
    </Grupo>
    <Grupo>
      <Plegable t="Más opciones" sub="PIN olvidado, móvil perdido o quitar el puesto">
        <div style={{ margin: "0 -16px -16px" }} className="aj-grupo">
          {p.tiene_pin && <Fila disabled={busy} t="Borrar el PIN" sub="Si el puesto lo ha olvidado" onClick={onPin} />}
          {p.sesiones > 0 && <Fila disabled={busy} t="Desvincular sus móviles" sub="Si ha perdido alguno: dejan de funcionar al momento" onClick={onDesvincular} />}
          {p.activo && <Fila disabled={busy} t="Desactivar el puesto" sub="No podrá canjear. Lo entregado se conserva" onClick={() => onActivo(false)} />}
          {!p.canjes && <Fila disabled={busy} tono="rojo" t="Borrar el puesto" onClick={onBorrar} />}
        </div>
      </Plegable>
    </Grupo>
  </Hoja>);
}

/* ---------- Alta (tres pasos) y edición (solo el apartado que se ha tocado) ---------- */
const PASOS = ["Puesto", "Productos", "Móvil"];
function Editor({ ev, puesto, solo, usados, consumiciones, flash, onCambio, onCerrar }) {
  const inicial = useRef(null);
  if (!inicial.current) inicial.current = {
    id: puesto?.id || null, nombre: puesto?.nombre || "", color: puesto?.color || (COLORES.find(([c]) => !usados.includes(c)) || COLORES[0])[0], contacto: puesto?.contacto || "", activo: puesto?.activo !== false,
    comision_tipo: puesto?.comision_tipo || "pct", comision_valor: coma(puesto?.comision_valor),
    productos: (puesto?.productos || []).map(x => ({ ...x, comision_valor: coma(x.comision_valor) })),
  };
  const [f, setF] = useState(inicial.current);
  const guardado = useRef(JSON.stringify(inicial.current));
  const [paso, setPaso] = useState(solo === "productos" ? 1 : 0);
  const [vistos, setVistos] = useState(0);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => { setError(null); setF(o => ({ ...o, [k]: v })); };
  const marcado = (clave) => f.productos.find(x => x.consumicion === clave);
  const quitar = (clave) => set("productos", f.productos.filter(x => x.consumicion !== clave));
  const toggle = (c) => marcado(c.clave) ? quitar(c.clave) : set("productos", [...f.productos, { consumicion: c.clave, nombre: c.nombre }]);
  const setProd = (clave, patch) => set("productos", f.productos.map(x => x.consumicion === clave ? { ...x, ...patch } : x));
  // Productos que ya entregaba y que ahora no se venden en ninguna caja (se conservan hasta que se quiten)
  const huerfanos = f.productos.filter(x => !consumiciones.some(c => c.clave === x.consumicion));

  const cerrar = async () => {
    if (busy) return;
    if (JSON.stringify(f) !== guardado.current && !await confirmar("¿Salir sin guardar? Los cambios de este puesto se perderán.")) return;
    onCerrar();
  };
  const erroresDatos = () => validarPuesto({ ...f, comision_valor: f.comision_valor || "0", productos: [{ consumicion: "x" }] }).errores;
  const ir = (n) => { const e = n > 0 ? erroresDatos() : []; if (e.length) { setPaso(0); setError(e[0]); return; } setError(null); setVistos(Math.max(vistos, paso + 1)); setPaso(n); };
  const guardar = async () => {
    const { errores, datos } = validarPuesto({ ...f, comision_valor: f.comision_valor || "0", productos: solo === "datos" && !f.productos.length ? [{ consumicion: "x" }] : f.productos });
    if (errores.length) { setError(errores[0]); return; }
    if (solo === "datos" && !f.productos.length) datos.productos = [];
    setBusy(true); setError(null);
    try {
      const r = await rpc("puesto_guardar", { p: { ...datos, evento_id: ev.id } });
      if (solo) { flash(`${datos.nombre} guardado`); onCerrar(); return; }
      const y = { ...f, id: r?.id || f.id, nombre: datos.nombre }; guardado.current = JSON.stringify(y);
      setF(y); setVistos(2); setPaso(2); onCambio();
    } catch (er) { setError(er.message); }
    setBusy(false);
  };
  const irPaso = (n) => n === paso ? null : n === 2 ? (JSON.stringify(f) === guardado.current && f.id ? setPaso(2) : paso === 0 ? ir(1) : guardar()) : ir(n);

  const ejemplo = consumiciones.find(c => marcado(c.clave) && c.precio > 0) || consumiciones.find(c => c.precio > 0);
  const rep = ejemplo && f.comision_valor !== "" && repartoEjemplo(ejemplo.precio, f.comision_tipo, f.comision_valor);
  const pie = paso === 2 ? <button onClick={onCerrar} style={K.btn}>Terminar</button>
    : <button disabled={busy} onClick={solo || paso === 1 ? guardar : () => ir(1)} style={{ ...K.prim, opacity: busy ? .5 : 1 }}>{busy ? "Guardando…" : solo ? "Guardar" : paso === 0 ? "Siguiente: productos" : "Guardar y activar el móvil"}</button>;

  return (<Hoja title={solo ? (solo === "datos" ? "Nombre y comisión" : "Productos que entrega") : "Nuevo puesto"} sub={solo ? puesto.nombre : f.id ? f.nombre : null} onClose={paso === 2 ? onCerrar : cerrar}
    footer={<>{error && <div role="alert" style={{ color: "var(--red)", fontSize: 14, fontWeight: 640, marginBottom: 10 }}>{error}</div>}{pie}</>}>
    {!solo && <div style={{ marginBottom: 18 }}><Pasos nombres={PASOS} paso={paso} vistos={vistos} onIr={irPaso} /></div>}
    {paso === 0 && <div className="tx-vista">
      <label style={K.lbl} htmlFor="pu-nombre">Nombre del puesto</label>
      <input id="pu-nombre" value={f.nombre} maxLength={60} autoComplete="off" onChange={e => set("nombre", e.target.value)} placeholder="Burger House" style={{ ...K.input, marginBottom: 20 }} />
      <Grupo titulo="Comisión de la organización" pie={rep ? `De ${ejemplo.nombre} a ${eur(rep.precio)}: ${eur(rep.organizacion)} para la organización y ${eur(rep.puesto)} para el puesto.` : "Lo que se queda la organización de cada venta. En blanco, sin comisión."}>
        <Comision tipo={f.comision_tipo} valor={f.comision_valor} label="Comisión de la organización" onTipo={v => set("comision_tipo", v)} onValor={v => set("comision_valor", v)} />
      </Grupo>
      <Grupo><Plegable t="Color y contacto" sub="Opcional" ico={<IcoPuesto color={f.color} />}>
        <div role="group" aria-label="Color" style={{ display: "grid", gridTemplateColumns: "repeat(4, 44px)", gap: 10, justifyContent: "space-between", marginBottom: 16 }}>{COLORES.map(([c, n]) => <button key={c} type="button" onClick={() => set("color", c)} aria-label={n} aria-pressed={f.color === c}
          style={{ width: 44, height: 44, padding: 0, borderRadius: 15, background: c, border: "none", boxShadow: f.color === c ? "0 0 0 3px var(--solido), 0 0 0 5px var(--text)" : "none", cursor: "pointer" }} />)}</div>
        <label style={K.lbl} htmlFor="pu-contacto">Teléfono o responsable</label>
        <input id="pu-contacto" value={f.contacto} maxLength={120} autoComplete="off" onChange={e => set("contacto", e.target.value)} style={K.input} />
      </Plegable></Grupo>
    </div>}
    {paso === 1 && <div className="tx-vista">
      <Grupo titulo="Toca lo que entrega este puesto" pie="Un mismo producto puede entregarse en varios puestos.">
        {consumiciones.map(c => { const m = marcado(c.clave); return (
          <button key={c.clave} type="button" role="checkbox" aria-checked={!!m} className="aj-fila" onClick={() => toggle(c)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 58, padding: "9px 16px", border: "none", background: "transparent", color: "var(--text)", textAlign: "left", font: "inherit", fontSize: 15.5, cursor: "pointer" }}>
            <span aria-hidden="true" style={{ flexShrink: 0, width: 26, height: 26, boxSizing: "border-box", borderRadius: 9, display: "grid", placeItems: "center", border: m ? "none" : "2px solid var(--line)", background: m ? "var(--accent)" : "transparent", color: "#fff" }}>{m && <Icono n="ok" s={16} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 640, overflowWrap: "anywhere" }}>{c.nombre}</span><span style={{ display: "block", fontSize: 13, color: "var(--muted)" }}>{c.cajas.join(", ")}</span></span>
            {c.precio != null && <span style={{ flexShrink: 0, color: "var(--muted)", fontSize: 14.5, fontVariantNumeric: "tabular-nums" }}>{c.precio === c.precioMax ? eur(c.precio) : `${eur(c.precio)} a ${eur(c.precioMax)}`}</span>}
          </button>); })}
        {huerfanos.map(x => <Fila key={x.consumicion} t={x.consumicion} sub="Ya no se vende en ninguna caja"><button type="button" onClick={() => quitar(x.consumicion)} style={{ ...K.btn, width: "auto", minHeight: 44 }}>Quitar</button></Fila>)}
      </Grupo>
      {f.productos.length > 0 && <Grupo><Plegable t="Comisión distinta en algún producto" sub={`Opcional. Los demás usan la general: ${textoComision({ tipo: f.comision_tipo, valor: Number(String(f.comision_valor).replace(",", ".")) || 0 })}`} abierto={f.productos.some(x => x.comision_tipo)}>
        <div className="aj-grupo" style={{ margin: "0 -16px -16px" }}>{f.productos.filter(x => !huerfanos.includes(x)).map(m => { const nombre = consumiciones.find(c => c.clave === m.consumicion).nombre; return m.comision_tipo
          ? <div key={m.consumicion}><Fila t={nombre}><button type="button" onClick={() => setProd(m.consumicion, { comision_tipo: null, comision_valor: "" })} style={{ ...K.btn, width: "auto", minHeight: 44 }}>Usar la general</button></Fila>
            <Comision tipo={m.comision_tipo} valor={m.comision_valor} label={`Comisión de ${nombre}`} onTipo={v => setProd(m.consumicion, { comision_tipo: v })} onValor={v => setProd(m.consumicion, { comision_valor: v })} /></div>
          : <Fila key={m.consumicion} t={nombre} sub="Usa la general" onClick={() => setProd(m.consumicion, { comision_tipo: f.comision_tipo, comision_valor: f.comision_valor || "0" })} />; })}</div>
      </Plegable></Grupo>}
    </div>}
    {paso === 2 && <Activacion puesto={{ id: f.id, nombre: f.nombre, tiene_pin: false }} ev={ev} />}
  </Hoja>);
}

const Comision = ({ tipo, valor, label, onTipo, onValor }) => <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 120px", gap: 10, padding: "12px 16px 14px", alignItems: "center" }}>
  <div role="group" aria-label={`Tipo: ${label}`} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 4, borderRadius: 18, background: "var(--surface2)", border: "1px solid var(--line)" }}>
    {[["pct", "%"], ["fijo", "€ por ud."]].map(([k, t]) => { const on = tipo === k; return <button key={k} type="button" aria-pressed={on} onClick={() => onTipo(k)} style={{ minHeight: 44, padding: "0 4px", border: "none", borderRadius: 14, background: on ? "var(--activo)" : "transparent", boxShadow: on ? "var(--sombra)" : "none", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 680 : 600, fontSize: 14.5 }}>{t}</button>; })}
  </div>
  <div style={{ position: "relative" }}><input value={valor} inputMode="decimal" placeholder="0" aria-label={label} onChange={e => onValor(numero(e.target.value))} style={{ ...K.input, minHeight: 54, paddingRight: 34, fontSize: 20, fontWeight: 680, textAlign: "right" }} />
    <span aria-hidden="true" style={{ position: "absolute", right: 14, top: 0, bottom: 0, display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 16 }}>{tipo === "pct" ? "%" : "€"}</span></div>
</div>;

/* ---------- Activar un móvil: QR al momento o enlace para enviarlo. Avisa solo cuando el puesto entra ---------- */
function Activacion({ puesto, ev }) {
  const [modo, setModo] = useState("qr");
  const [cod, setCod] = useState(null);     // { codigo, caduca_en }
  const [error, setError] = useState(null);
  const [hecho, setHecho] = useState(false);
  const [ahora, setAhora] = useState(Date.now());
  const [copia, setCopia] = useState(null);
  const pedido = useRef(false), antes = useRef(null);
  const crear = async (m) => {
    if (pedido.current) return;
    pedido.current = true; setModo(m); setCod(null); setError(null); setHecho(false); setCopia(null);
    try {
      const l = await rpc("puestos_evento", { p_evento: ev.id }); antes.current = (l || []).find(p => p.id === puesto.id)?.sesiones || 0;
      const r = await rpc("puesto_codigo_activar", { p_puesto: puesto.id, p_minutos: m === "qr" ? 15 : 1440 });
      if (!r?.codigo) throw new Error("No se ha podido crear el código"); setCod(r); setAhora(Date.now());
    } catch (e) { setError(e.message); }
    pedido.current = false;
  };
  useEffect(() => { crear("qr"); }, []);
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t); }, []);
  // ¿Ha entrado ya? Se mira cada 4 segundos mientras el código está a la vista
  useEffect(() => {
    if (!cod || hecho) return;
    let vivo = true;
    const t = setInterval(async () => { if (document.visibilityState !== "visible") return; try { const l = await rpc("puestos_evento", { p_evento: ev.id }); const p = (l || []).find(x => x.id === puesto.id); if (vivo && p && p.sesiones > antes.current) setHecho(true); } catch {} }, 4000);
    return () => { vivo = false; clearInterval(t); };
  }, [cod, hecho]);
  const url = cod && `${window.location.origin}/p/activar?c=${encodeURIComponent(cod.codigo)}`;
  const queda = cod ? Math.max(0, new Date(cod.caduca_en) - ahora) : 0;
  const h = Math.floor(queda / 3600000), min = Math.floor((queda % 3600000) / 60000), seg = Math.floor((queda % 60000) / 1000);
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setCopia("ok"); } catch { setCopia("no"); } };
  const wa = url && `https://wa.me/?text=${encodeURIComponent(`Activa el móvil de ${puesto.nombre} para canjear los tickets de ${ev?.name || "el evento"} en TIXFAST. Ábrelo en el móvil del puesto (vale una sola vez):\n${url}`)}`;
  if (hecho) return (<div role="status" className="tx-vista" style={{ textAlign: "center", padding: "24px 8px 28px" }}>
    <div style={{ width: 64, height: 64, margin: "0 auto 16px", borderRadius: 22, display: "grid", placeItems: "center", color: "var(--green)", background: "color-mix(in srgb, var(--green) 16%, transparent)" }}><Icono n="ok" s={32} /></div>
    <div style={{ fontSize: 20, fontWeight: 700 }}>Móvil activado</div>
    <p style={{ ...K.nota, margin: "6px auto 20px", maxWidth: 340 }}>{puesto.nombre} ya puede escanear tickets en cuanto escriba su PIN.</p>
    <button onClick={() => crear("qr")} style={K.btn}>Activar otro móvil</button></div>);
  return (<div className="tx-vista">
    <div style={{ margin: "-12px -16px 8px" }}><Opciones t="¿Dónde está el móvil del puesto?" valor={modo} onCambio={(m) => m !== modo && crear(m)} items={[["qr", "Aquí al lado"], ["enlace", "En otro sitio"]]} /></div>
    <div style={{ minHeight: 330, textAlign: "center" }}>
      {error ? <div role="alert" style={{ padding: "60px 10px" }}><p style={{ color: "var(--red)", fontWeight: 640, margin: "0 0 16px" }}>{error}</p><button onClick={() => crear(modo)} style={K.btn}>Volver a intentarlo</button></div>
        : !cod ? <div style={{ padding: "110px 0", color: "var(--muted)" }}>{modo === "qr" ? "Creando el QR…" : "Creando el enlace…"}</div>
        : !queda ? <div style={{ padding: "60px 10px" }}><p style={{ color: "var(--amber)", fontWeight: 640, margin: "0 0 16px" }}>{modo === "qr" ? "El QR ha caducado" : "El enlace ha caducado"}</p><button onClick={() => crear(modo)} style={K.prim}>Crear otro</button></div>
        : <>
          {modo === "qr" ? <>
            <p style={{ ...K.nota, fontSize: 14.5, margin: "0 0 14px" }}>Escanéalo con la cámara del móvil del puesto.</p>
            <div style={{ display: "inline-block", background: "#fff", padding: 12, borderRadius: 22 }}><QrCodigo texto={url} mm={56} margen={1} /></div>
          </> : <div style={{ display: "grid", gap: 10 }}>
            <p style={{ ...K.nota, fontSize: 14.5, margin: "0 0 4px" }}>Envía el enlace: se abre en el móvil del puesto.</p>
            <a href={wa} target="_blank" rel="noopener noreferrer" style={{ ...K.prim, display: "grid", placeItems: "center", textDecoration: "none" }}>Enviar por WhatsApp</a>
            <button onClick={copiar} style={K.btn}>{copia === "ok" ? "Enlace copiado" : "Copiar el enlace"}</button>
            {copia === "no" && <input readOnly value={url} aria-label="Enlace de activación" onFocus={e => e.target.select()} style={K.input} />}
          </div>}
          <div style={{ fontSize: 15, fontWeight: 640, marginTop: 14, fontVariantNumeric: "tabular-nums" }}>Vale para un móvil. Caduca en {h ? `${h} h ${min} min` : `${min}:${String(seg).padStart(2, "0")}`}</div>
          <p style={{ ...K.nota, margin: "4px 0 14px" }}>{puesto.tiene_pin ? "Entra directo y pide el PIN del puesto cada 12 horas." : "Al entrar, el puesto crea su propio PIN. Su móvil se lo pedirá cada 12 horas."}</p>
        </>}
    </div>
  </div>);
}
