// ===================== PANEL TIXFAST · CLIENTES =====================
import React, { useEffect, useState } from "react";
import { confirmar } from "./confirmar";
import { Hoja } from "./reservados";
import { Titulo, Grupo, Fila, Plegable, Vacio } from "./ajustes";
import { Icono } from "./iconos";
import { eurosTxt } from "./cuenta";
import { K, Badge, Campo, Chips, Cargando, NoCarga, estadoDe, fecha, hace, rpc, servidor } from "./adminPiezas";

const FILTROS = [["todas", "Todos"], ["activa", "Pagando"], ["prueba", "En prueba"], ["impagada", "Pago fallido"], ["sin_suscripcion", "Sin suscripción"], ["cortesia", "Regaladas"], ["fundador", "Fundador"], ["bloqueadas", "Bloqueadas"]];
const POR = 50;
const bloqueada = (c) => !!c.bloqueado_hasta && new Date(c.bloqueado_hasta) > new Date();

export function Clientes({ avisar, filtroInicial = "todas" }) {
  const [buscar, setBuscar] = useState(""), [filtro, setFiltro] = useState(filtroInicial), [lista, setLista] = useState(null), [pagina, setPagina] = useState(0), [ficha, setFicha] = useState(null);
  const cargar = (pg = 0) => rpc("admin_cuentas", { p_buscar: buscar.trim() || null, p_filtro: filtro, p_limite: POR, p_desde: pg * POR }).then(x => { setLista(x || []); setPagina(pg); }).catch(() => setLista(false));
  useEffect(() => { const t = setTimeout(() => cargar(0), buscar ? 350 : 0); return () => clearTimeout(t); }, [buscar, filtro]);
  const total = lista?.[0]?.total || 0, hayMas = total > (pagina + 1) * POR;
  return (<>
    <Titulo t="Clientes" sub="Toca una cuenta para ver su ficha, regalarle un plan o cambiar su acceso." />
    <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar por correo" type="search" style={{ ...K.input, marginBottom: 12 }} aria-label="Buscar por correo" />
    <Chips corrido label="Filtrar clientes" items={FILTROS} valor={filtro} onElegir={setFiltro} />
    {lista === null && <Cargando />}
    {lista === false && <NoCarga onReintentar={() => cargar(pagina)} />}
    {lista && !lista.length && <Vacio ico={<Icono n="personas" s={28} />} t="No hay ninguna cuenta aquí" sub={buscar ? "Prueba con otra parte del correo." : "Elige otro filtro para ver más."} />}
    {lista && lista.length > 0 && <Grupo titulo={`${total} ${total === 1 ? "cuenta" : "cuentas"}`}>{lista.map(c =>
      <Fila key={c.owner_id} t={c.email} sub={<span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px", marginTop: 4 }}><Badge e={bloqueada(c) ? { t: "Bloqueada", c: "var(--red)" } : estadoDe(c)} />{[`Entró ${hace(c.ultimo_acceso)}`, `${c.eventos} ${c.eventos === 1 ? "evento" : "eventos"}`, c.errores_7d ? `${c.errores_7d} errores` : null, c.confirmado ? null : "correo sin confirmar"].filter(Boolean).join(" · ")}</span>} onClick={() => setFicha(c)} />)}</Grupo>}
    {lista && (pagina > 0 || hayMas) && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <button disabled={!pagina} onClick={() => cargar(pagina - 1)} style={{ ...K.btn, opacity: pagina ? 1 : .4 }}>Anteriores</button>
      <button disabled={!hayMas} onClick={() => cargar(pagina + 1)} style={{ ...K.btn, opacity: hayMas ? 1 : .4 }}>Siguientes</button>
    </div>}
    {ficha && <Ficha c={ficha} avisar={avisar} onCerrar={cambio => { setFicha(null); if (cambio) cargar(pagina); }} />}
  </>);
}

function Ficha({ c, avisar, onCerrar }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), [hasta, setHasta] = useState(""), [planes, setPlanes] = useState([]), [regalo, setRegalo] = useState(""), [dto, setDto] = useState({ pct: 20, meses: 3 });
  useEffect(() => {
    rpc("admin_cuenta_detalle", { p_owner: c.owner_id }).then(setD).catch(() => setD(false));
    rpc("admin_planes").then(x => { const ps = (x || []).filter(p => !p.sistema && !p.archivado); setPlanes(ps); setRegalo((ps.find(p => p.id === c.plan_id) || ps.find(p => p.destacado) || ps[0])?.id || ""); }).catch(() => {});
  }, [c.owner_id]);
  const nombrePlan = (id) => planes.find(p => p.id === id)?.nombre || id, bloq = bloqueada(c), est = estadoDe(c);
  const conStripe = !!c.suscripcion_pago_id && ["activa", "prueba", "impagada"].includes(c.estado);
  const hacer = async (pregunta, fn, ok) => { if (busy || !await confirmar(pregunta)) return; setBusy(true); try { await fn(); avisar(ok); onCerrar(true); } catch (e) { avisar(e.message, true); setBusy(false); } };
  const cambiar = (p) => rpc("admin_cuenta_cambiar", { p_owner: c.owner_id, ...p });
  const accion = (ico, t, sub, onClick, tono) => <Fila ico={<Icono n={ico} s={18} />} t={t} sub={sub} tono={tono} disabled={busy} onClick={onClick} />;
  const cuando = hasta ? `hasta el ${fecha(hasta + "T23:59")}` : "sin fecha de fin";
  return (<Hoja title={c.email} sub={`Cliente desde el ${fecha(c.alta)}`} ancho={620} onClose={() => !busy && onCerrar(false)}>
    <Grupo>
      <Fila t="Suscripción" sub={c.plan_id && c.plan_id !== "fundador" ? nombrePlan(c.plan_id) : null}><Badge e={est} /></Fila>
      {bloq && <Fila t="Acceso"><span style={K.badge("var(--red)")}>Bloqueada</span></Fila>}
      {c.estado === "prueba" && c.prueba_hasta && <Fila t="La prueba acaba" valor={fecha(c.prueba_hasta)} />}
      {c.estado === "cortesia" ? <Fila t="Regalada hasta" valor={c.periodo_fin ? fecha(c.periodo_fin) : "Sin fecha de fin"} /> : c.periodo_fin && <Fila t="Pagado hasta" valor={fecha(c.periodo_fin)} />}
      {c.cancela_al_final && <Fila t="Renovación" valor="No se renovará" valorC="var(--amber)" />}
      <Fila t="Último acceso" valor={hace(c.ultimo_acceso)} />
      {!c.confirmado && <Fila t="Correo" valor="Sin confirmar" valorC="var(--amber)" />}
      {c.cliente_pago_id && <Fila t="Pagos y tarjeta"><a href={`https://dashboard.stripe.com/customers/${c.cliente_pago_id}`} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", fontWeight: 660, minHeight: 44, display: "inline-flex", alignItems: "center" }}>Ver en Stripe</a></Fila>}
    </Grupo>

    <Grupo titulo="Qué se puede hacer">
      <Plegable ico={<Icono n="regalo" s={18} />} t="Regalar un plan" sub="Sin cobrarle nada">
        <div style={K.rejilla(190)}>
          {planes.length > 0 && <Campo l="Plan"><select value={regalo} onChange={e => setRegalo(e.target.value)} style={K.input}>{planes.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.precio_mes != null ? ` · ${eurosTxt(p.precio_mes)}/mes` : ""}</option>)}</select></Campo>}
          <Campo l="Hasta (en blanco, siempre)"><input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ ...K.input, minWidth: 0, WebkitAppearance: "none" }} /></Campo>
        </div>
        <button disabled={busy} onClick={() => hacer(`¿Regalar ${regalo ? nombrePlan(regalo) : "la suscripción"} a ${c.email} ${cuando}?${conStripe ? "\n\nTiene una suscripción de pago en marcha: hay que darla de baja también para que no se le cobre." : ""}`, () => cambiar({ p_accion: "cortesia", p_hasta: hasta ? new Date(hasta + "T23:59:59").toISOString() : null, p_plan: regalo || null }), "✓ Plan regalado")} style={{ ...K.prim, width: "100%", marginTop: 12 }}>Regalar {cuando}</button>
      </Plegable>
      {conStripe && <Plegable ico={<Icono n="dinero" s={18} />} t="Aplicar un descuento" sub="A su suscripción actual">
        <span style={K.lbl}>Descuento</span><Chips label="Descuento" items={[10, 20, 30, 50, 100].map(n => [n, `${n} %`])} valor={dto.pct} onElegir={pct => setDto({ ...dto, pct })} />
        <span style={{ ...K.lbl, marginTop: 12 }}>Duración</span><Chips label="Duración" items={[[1, "1 mes"], [3, "3 meses"], [6, "6 meses"], [12, "1 año"]]} valor={dto.meses} onElegir={meses => setDto({ ...dto, meses })} />
        <button disabled={busy} onClick={() => hacer(`¿Aplicar un ${dto.pct} % durante ${dto.meses} ${dto.meses === 1 ? "mes" : "meses"} a ${c.email}? Sustituye al descuento que tuviera${c.cancela_al_final ? " y anula su cancelación" : ""}.`, () => servidor({ accion: "descuento", cuenta: c.owner_id, ...dto }), "✓ Descuento aplicado")} style={{ ...K.prim, width: "100%", marginTop: 14 }}>Aplicar {dto.pct} %</button>
      </Plegable>}
      {conStripe && c.estado === "prueba" && accion("reloj", "Ampliar la prueba 7 días", "Se le cobrará una semana más tarde", () => hacer(`¿Ampliar 7 días la prueba de ${c.email}?`, () => servidor({ accion: "ampliar_prueba", cuenta: c.owner_id, dias: 7 }), "✓ Prueba ampliada"))}
      {c.plan_id !== "fundador" && accion("estrella", "Hacer Fundador", "Todo incluido y sin cuota, para siempre", () => hacer(`¿Hacer Fundador a ${c.email}?`, () => cambiar({ p_accion: "fundador" }), "✓ Ahora es Fundador"))}
    </Grupo>

    <Grupo titulo="Bajas y acceso">
      {conStripe && !c.cancela_al_final && accion("calendario", "Dar de baja al acabar el periodo", "Conserva el acceso hasta entonces", () => hacer(`¿Dar de baja a ${c.email} al final de su periodo?`, () => servidor({ accion: "baja_stripe", cuenta: c.owner_id, cuando: "final" }), "✓ Baja programada"))}
      {conStripe && accion("salida", "Dar de baja ahora", "Pierde el acceso al momento", () => hacer(`¿Dar de baja ahora a ${c.email}? Pierde el acceso al momento.`, () => servidor({ accion: "baja_stripe", cuenta: c.owner_id, cuando: "ya" }), "✓ Suscripción cancelada"), "rojo")}
      {(c.plan_id === "fundador" || ["activa", "cortesia", "prueba"].includes(c.estado)) && !c.suscripcion_pago_id && accion("salida", "Quitar la suscripción", "Solo podrá usar la ticketera", () => hacer(`¿Quitar la suscripción a ${c.email}? Solo podrá usar la ticketera.`, () => cambiar({ p_accion: "quitar" }), "✓ Suscripción quitada"), "rojo")}
      {accion(bloq ? "ok" : "prohibido", bloq ? "Desbloquear la cuenta" : "Bloquear la cuenta", bloq ? "Podrá volver a entrar" : "No podrá entrar. Sus datos se conservan", () => hacer(bloq ? `¿Desbloquear a ${c.email}?` : `¿Bloquear a ${c.email}? No podrá entrar hasta que se desbloquee.`, () => servidor({ accion: "bloquear", cuenta: c.owner_id, bloquear: !bloq }), bloq ? "✓ Cuenta desbloqueada" : "✓ Cuenta bloqueada"), bloq ? null : "rojo")}
    </Grupo>

    {d === null && <Cargando filas={1} />}
    {d && <Grupo titulo="Actividad">
      <Plegable t="Eventos" valor={d.eventos.length}><Lineas l={d.eventos} vacio="Aún no ha creado ninguno." f={e => [e.nombre, `${e.fecha ? fecha(e.fecha + "T12:00") : "Sin fecha"} · ${e.barras} barras · ${e.tickets} tickets${e.venta_online ? " · venta online" : ""}`]} /></Plegable>
      <Plegable t="Errores recientes" valor={d.errores.length}><Lineas l={d.errores} vacio="Ninguno." f={x => [x.mensaje, `${fecha(x.fecha, true)} · ${x.origen} · v${x.version}`]} /></Plegable>
      <Plegable t="Cambios hechos desde este panel" valor={d.registro.length}><Lineas l={d.registro} vacio="Ninguno." f={x => [ACCIONES[x.accion] || x.accion, `${fecha(x.fecha, true)} · ${x.admin || "—"}`]} /></Plegable>
    </Grupo>}
    <div style={{ fontSize: 12, color: "var(--muted)", overflowWrap: "anywhere", textAlign: "center", paddingBottom: 8 }}>Identificador: {c.owner_id}</div>
  </Hoja>);
}
const Lineas = ({ l, vacio, f }) => l.length ? l.map((x, i) => { const [a, b] = f(x); return <div key={i} style={{ padding: "8px 0", fontSize: 14, overflowWrap: "anywhere" }}><div style={{ fontWeight: 600 }}>{a}</div><div style={{ color: "var(--muted)", fontSize: 13 }}>{b}</div></div>; }) : <div style={{ color: "var(--muted)", fontSize: 14 }}>{vacio}</div>;
export const ACCIONES = { plan_nuevo: "Plan creado", plan_editar: "Plan editado", plan_archivar: "Plan archivado", plan_borrar: "Plan borrado", plan_recuperar: "Plan recuperado", plan_stripe: "Plan enviado a Stripe", campana: "Campaña de correo", enviar_correo: "Correo enviado a mano", descuento: "Descuento aplicado", ampliar_prueba: "Prueba ampliada", crecimiento_ajustes: "Correos y ofertas cambiados", cortesia: "Plan regalado", fundador: "Ahora es Fundador", quitar: "Suscripción quitada", precio: "Precio cambiado", baja_stripe_inmediata: "Baja inmediata", baja_stripe_fin_periodo: "Baja al final del periodo", bloquear_acceso: "Cuenta bloqueada", desbloquear_acceso: "Cuenta desbloqueada", codigo_crear: "Código creado", codigo_activar: "Código activado", codigo_desactivar: "Código desactivado", comisiones_guardar: "Comisión o datos fiscales cambiados", comision_cuenta: "Pacto de comisión" };
