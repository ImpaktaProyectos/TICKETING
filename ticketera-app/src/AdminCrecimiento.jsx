// ===================== PANEL TIXFAST · RETENER, RECUPERAR Y ESCRIBIR A LOS CLIENTES =====================
// Un mismo origen de datos (admin_crecimiento) repartido en apartados: en riesgo, bajas, ofertas, correos automáticos, campañas y enviados.
import React, { useEffect, useState } from "react";
import { confirmar } from "./confirmar";
import { Titulo, Grupo, Fila, FilaSwitch, Contador, BarraCantidad, Vacio } from "./ajustes";
import { Icono, enTexto } from "./iconos";
import { eurosTxt } from "./cuenta";
import { K, Campo, Chips, Cargando, NoCarga, BarraGuardar, fecha, hace, rpc, servidor, useDatos } from "./adminPiezas";

const SECUENCIAS = [
  ["bienvenida", "Bienvenida", "Al registrarse, invita a empezar la prueba"],
  ["sin_prueba", "No ha empezado la prueba", "Recordatorio para quien se registró y no la activó", "días después de registrarse"],
  ["prueba_consejos", "Consejos para la prueba", "El primer día de prueba"],
  ["impago", "Pago fallido", "Pide actualizar la tarjeta", "días después del fallo"],
  ["cancela", "Ha cancelado", "Ofrece un descuento o una pausa para quedarse"],
  ["recuperar", "Recuperar", "Oferta para volver", "días después de irse"],
];
const MOTIVO_TXT = { caro: "Es caro", temporada: "Temporada baja", falta: "Le falta algo", no_uso: "No lo usa", otro: "Otro" };
const RIESGO_TXT = { impago: ["Pago fallido", "var(--red)"], cancela: ["Cancela", "var(--amber)"], prueba_acaba: ["Acaba la prueba", "var(--amber)"], inactivo: ["Inactivo", "var(--muted)"] };
const SEGMENTOS = [["sin_suscripcion", "Sin suscripción"], ["nunca_probaron", "Nunca probaron"], ["canceladas", "Canceladas"], ["clientes", "Clientes actuales"], ["todas", "Todas"]];
const TITULOS = {
  riesgo: ["Clientes en riesgo", "Quién se puede perder y qué hacer con cada uno."],
  bajas: ["Bajas", "Por qué se van y cuántos se quedan."],
  ofertas: ["Ofertas para retener", "Se ofrecen solas a quien cancela o ya se fue."],
  automaticos: ["Correos automáticos", "Se envían solos, una vez a cada cuenta."],
  campanas: ["Nueva campaña", "Un correo a un grupo, para novedades u ofertas puntuales."],
  enviados: ["Correos enviados", "Los 100 últimos."],
};

export function Crecimiento({ vista, avisar }) {
  const [d, cargar] = useDatos("crecimiento", () => rpc("admin_crecimiento"));
  return (<><Titulo t={TITULOS[vista][0]} sub={TITULOS[vista][1]} />
    {d === null ? <Cargando /> : d === false ? <NoCarga onReintentar={cargar} />
      : vista === "riesgo" ? <Riesgo d={d} avisar={avisar} cargar={cargar} />
      : vista === "bajas" ? <Bajas d={d} />
      : vista === "campanas" ? <Campana avisar={avisar} cargar={cargar} />
      : vista === "enviados" ? <Enviados d={d} />
      : <Ajustes vista={vista} d={d} avisar={avisar} cargar={cargar} />}</>);
}

function Riesgo({ d, avisar, cargar }) {
  const [busy, setBusy] = useState(null);
  const ret = d.config?.oferta_retencion || { descuento: 50, meses: 3 };
  const accion = async (id, body, ok) => { setBusy(id); try { await servidor(body); avisar(ok); await cargar(); } catch (e) { avisar(e.message, true); } setBusy(null); };
  if (!d.riesgo.length) return <Vacio ico={<Icono n="ok" s={28} />} t="Nadie en riesgo" sub="Aquí aparecen los pagos fallidos, las cancelaciones y los clientes que dejan de entrar." />;
  return (<div style={K.rejilla(320)}>{d.riesgo.map(r => { const [t, c] = RIESGO_TXT[r.motivo] || ["", "var(--muted)"], id = r.owner_id; return (
    <article key={id + r.motivo} style={{ ...K.card, display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <span style={K.badge(c)}>{t}</span>
        <div style={{ fontWeight: 660, overflowWrap: "anywhere", marginTop: 8 }}>{r.email}</div>
        <div style={{ fontSize: 13.5, color: "var(--muted)" }}>
          {r.motivo === "impago" && `Sin cobrar desde el ${fecha(r.fecha)}`}{r.motivo === "cancela" && `Se va el ${fecha(r.periodo_fin || r.prueba_hasta)}`}
          {r.motivo === "prueba_acaba" && `La prueba acaba el ${fecha(r.prueba_hasta)}`}{r.motivo === "inactivo" && `Último acceso: ${hace(r.ultimo_acceso)}`}</div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: "auto" }}>
        {["impago", "cancela"].includes(r.motivo) && <button disabled={!!busy} onClick={() => accion(id, { accion: "enviar_correo", cuenta: id, tipo: r.motivo }, "✓ Correo enviado")} style={K.btn}><Icono n="correo" s={16} style={enTexto} />Escribirle</button>}
        {r.con_stripe && r.motivo !== "impago" && ret.descuento > 0 && <button disabled={!!busy} onClick={async () => await confirmar(`¿Aplicar un ${ret.descuento} % durante ${ret.meses} meses a ${r.email}?`) && accion(id, { accion: "descuento", cuenta: id, pct: ret.descuento, meses: ret.meses }, "✓ Descuento aplicado")} style={K.btn}><Icono n="regalo" s={16} style={enTexto} />Dar un {ret.descuento} %</button>}
        {r.estado === "prueba" && r.con_stripe && <button disabled={!!busy} onClick={() => accion(id, { accion: "ampliar_prueba", cuenta: id, dias: 7 }, "✓ Prueba ampliada 7 días")} style={K.btn}><Icono n="reloj" s={16} style={enTexto} />7 días más</button>}
      </div>
    </article>); })}</div>);
}

function Bajas({ d }) {
  const k = d.kpi || {}, tot = Object.values(d.motivos || {}).reduce((a, b) => a + b, 0), res = d.resultados || {};
  return (<>
    <Grupo titulo="Últimos 30 días">
      <Fila t="Registros" valor={k.registros_30d || 0} />
      <Fila t="De la prueba al pago" sub={`${k.convertidas_30d || 0} de ${k.pruebas_30d || 0} pruebas`} valor={k.pruebas_30d ? `${Math.round(k.convertidas_30d / k.pruebas_30d * 100)} %` : "—"} />
      <Fila t="Cancelaciones" valor={k.cancelaciones_30d || 0} />
      <Fila t="Se quedaron con una oferta" valor={k.rescatadas_30d || 0} />
      <Fila t="Pagos fallidos, al mes" valor={eurosTxt(k.impago_importe || 0)} />
    </Grupo>
    {!tot ? <Vacio t="Sin bajas en 90 días" sub="Cuando alguien cancele, aquí se verá el motivo." /> : <Grupo titulo="Por qué se van (90 días)" pie={`${res.descuento || 0} se quedaron con descuento, ${res.pausa || 0} pausaron y ${res.cancela || 0} cancelaron.`}>
      {Object.entries(d.motivos).sort((a, b) => b[1] - a[1]).map(([m, n]) => <BarraCantidad key={m} t={MOTIVO_TXT[m] || m} detalle={n} pct={n / tot * 100} />)}</Grupo>}
    {d.comentarios.length > 0 && <Grupo titulo="Lo que dicen">{d.comentarios.slice(0, 15).map((x, i) => <Fila key={i} t={`«${x.comentario}»`} sub={[MOTIVO_TXT[x.motivo], x.email].filter(Boolean).join(" · ")} />)}</Grupo>}
  </>);
}

// Ofertas y correos automáticos: comparten la misma ficha de ajustes
function Ajustes({ vista, d, avisar, cargar }) {
  const [cfg, setCfg] = useState(d.config), [busy, setBusy] = useState(false);
  const original = JSON.stringify(d.config);
  useEffect(() => { setCfg(JSON.parse(original)); }, [original]);
  const setSec = (s, k, v) => setCfg(c => ({ ...c, secuencias: { ...c.secuencias, [s]: { ...(c.secuencias?.[s] || {}), [k]: v } } }));
  const setOf = (o, k, v) => setCfg(c => ({ ...c, [o]: { ...(c[o] || {}), [k]: v } }));
  const guardar = async () => { setBusy(true); try { await rpc("admin_crecimiento_guardar", { p: cfg }); await cargar(); avisar("✓ Guardado"); } catch (e) { avisar(e.message, true); } setBusy(false); };
  if (!cfg) return <NoCarga onReintentar={cargar} />;
  return (<>
    {vista === "ofertas" ? <>
      {[["oferta_retencion", "Para que se quede", "Se ofrece al pulsar «Cancelar suscripción»."], ["oferta_recuperar", "Para que vuelva", "Va en el correo «Recuperar», a quien ya se fue."]].map(([o, t, pie]) => { const v = cfg[o] || {}, on = v.descuento > 0; return (
        <Grupo key={o} titulo={t} pie={pie}>
          <FilaSwitch t="Ofrecer un descuento" sub={on ? `${v.descuento} % durante ${v.meses || 1} ${(v.meses || 1) === 1 ? "mes" : "meses"}` : "No se ofrece nada"} on={on} onChange={x => setOf(o, "descuento", x ? 30 : 0)} />
          {on && <div style={{ padding: "12px 16px 14px" }}><Chips label={`${t}: descuento`} items={[...new Set([10, 20, 30, 50, v.descuento])].sort((a, b) => a - b).map(n => [n, `${n} %`])} valor={v.descuento} onElegir={x => setOf(o, "descuento", x)} /></div>}
          {on && <Contador t="Meses con descuento" valor={v.meses || 1} min={1} max={12} onCambio={x => setOf(o, "meses", x)} />}
        </Grupo>); })}
      <Grupo titulo="Pausa" pie="En vez de cancelar, el cliente puede parar los pagos en temporada baja y volver después."><Contador t="Meses de pausa como máximo" valor={cfg.pausa_max_meses ?? 3} min={1} max={6} onCambio={x => setCfg(c => ({ ...c, pausa_max_meses: x }))} /></Grupo>
    </> : <Grupo pie="Se revisan cada hora. Los comerciales llevan un enlace para dejar de recibirlos.">
      {SECUENCIAS.map(([s, t, sub, dias]) => { const v = cfg.secuencias?.[s] || {}; return <React.Fragment key={s}>
        <FilaSwitch t={t} sub={sub} on={!!v.activo} onChange={x => setSec(s, "activo", x)} />
        {dias && v.activo && <Dias t={t} pie={dias} valor={v.dias || []} onCambio={x => setSec(s, "dias", x)} />}
      </React.Fragment>; })}
    </Grupo>}
    <BarraGuardar visible={JSON.stringify(cfg) !== original} busy={busy} onGuardar={guardar} onDescartar={() => setCfg(JSON.parse(original))} />
  </>);
}
// Días en los que sale un correo: se tocan para quitarlos y se añaden con el número
function Dias({ t, pie, valor, onCambio }) {
  const [n, setN] = useState("");
  const anadir = () => { const x = Number(n); if (n !== "" && x <= 90 && !valor.includes(x)) onCambio([...valor, x].sort((a, b) => a - b)); setN(""); };
  return (<div style={{ padding: "10px 16px 14px" }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {valor.map(x => <button key={x} type="button" disabled={valor.length === 1} aria-label={`Quitar el día ${x} de ${t}`} onClick={() => onCambio(valor.filter(y => y !== x))} style={{ ...K.chip(false), padding: "0 12px" }}>Día {x}{valor.length > 1 && <Icono n="cerrar" s={12} style={{ ...enTexto, marginRight: 0, marginLeft: 7, verticalAlign: "-1px" }} />}</button>)}
      {valor.length < 5 && <span style={{ display: "flex", gap: 6 }}><input value={n} inputMode="numeric" placeholder="Día" aria-label={`Añadir un día a ${t}`} onChange={e => setN(e.target.value.replace(/\D/g, "").slice(0, 2))} onKeyDown={e => e.key === "Enter" && anadir()} style={{ ...K.input, width: 70, minHeight: 44 }} /><button type="button" disabled={n === ""} onClick={anadir} style={{ ...K.btn, minHeight: 44, opacity: n === "" ? .5 : 1 }}>Añadir</button></span>}
    </div>
    <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 7 }}>{pie[0].toUpperCase() + pie.slice(1)}</div>
  </div>);
}

function Campana({ avisar, cargar }) {
  const [c, setC] = useState({ segmento: "sin_suscripcion", asunto: "", texto: "", boton: "Abrir TIXFAST" }), [busy, setBusy] = useState(null);
  const set = (k, v) => setC(o => ({ ...o, [k]: v })), grupo = SEGMENTOS.find(x => x[0] === c.segmento)[1], listo = c.asunto.trim().length >= 3 && c.texto.trim().length >= 10;
  const enviar = async (prueba) => {
    if (!prueba && !await confirmar(`¿Enviar «${c.asunto}» a «${grupo}»?`)) return;
    setBusy(prueba ? "p" : "e");
    try {
      const r = await servidor({ accion: "campana", ...c, ...(prueba ? { prueba: true } : { id_campana: `${c.segmento}-${c.asunto}`.toLowerCase().replace(/[^a-z0-9]+/g, "-") }) });
      avisar(prueba ? "✓ Prueba enviada a tu correo" : `✓ ${r.enviados} enviados${r.quedan ? `. Quedan ${r.quedan}: pulsa otra vez «Enviar»` : ""}`); if (!prueba) cargar();
    } catch (e) { avisar(e.message, true); }
    setBusy(null);
  };
  return (<div style={{ ...K.card, maxWidth: 680, display: "grid", gap: 16 }}>
    <div><span style={K.lbl}>¿A quién?</span><Chips label="A quién" items={SEGMENTOS} valor={c.segmento} onElegir={v => set("segmento", v)} /></div>
    <Campo l="Asunto"><input value={c.asunto} maxLength={120} onChange={e => set("asunto", e.target.value)} style={K.input} /></Campo>
    <Campo l="Texto" pie="Una línea en blanco separa los párrafos."><textarea value={c.texto} maxLength={4000} rows={7} onChange={e => set("texto", e.target.value)} style={{ ...K.input, padding: 14, resize: "vertical", display: "block" }} /></Campo>
    <Campo l="Botón (opcional)"><input value={c.boton} maxLength={40} onChange={e => set("boton", e.target.value)} style={K.input} /></Campo>
    <div style={K.rejilla(150)}>
      <button disabled={!!busy || !listo} onClick={() => enviar(true)} style={{ ...K.btn, minHeight: 50, opacity: listo ? 1 : .5 }}>{busy === "p" ? "Enviando…" : "Enviarme una prueba"}</button>
      <button disabled={!!busy || !listo} onClick={() => enviar(false)} style={{ ...K.prim, opacity: listo ? 1 : .5 }}>{busy === "e" ? "Enviando…" : "Enviar campaña"}</button>
    </div>
    <div style={{ fontSize: 13, color: "var(--muted)" }}>Solo llega a quien acepta correos comerciales.</div>
  </div>);
}

function Enviados({ d }) {
  if (!d.correos.length) return <Vacio ico={<Icono n="correo" s={28} />} t="Aún no se ha enviado ninguno" />;
  return <Grupo>{d.correos.map((x, i) => <Fila key={i} t={x.asunto} sub={`${fecha(x.fecha, true)} · ${x.email}${x.error ? ` · ${x.error}` : ""}`}><span style={K.badge(x.estado === "enviado" ? "var(--green)" : x.estado === "error" ? "var(--red)" : "var(--muted)")}>{x.estado === "enviado" ? "Enviado" : x.estado === "error" ? "Error" : "Enviando"}</span></Fila>)}</Grupo>;
}
