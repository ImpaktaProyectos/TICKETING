// ===================== RESERVADOS · CONFIGURACIÓN =====================
// Resumen con cinco apartados (Mesas, Precios, Cobro, Equipo y Reserva online). La primera vez, una guía hace
// las mismas preguntas de una en una. Todo se guarda al momento: no hay botón de guardar.
import React, { lazy, Suspense, useRef, useState } from "react";
import { Hoja, Estado, COLORES } from "./reservados";
import { Titulo, Grupo, Fila, FilaSwitch, Opciones, Plegable, Contador, Pasos, Respuestas, subirDesde } from "./ajustes";
import { SelectorIcono } from "./iconosProducto";
import { Icono } from "./iconos";
import { confirmar } from "./confirmar";
import { uid } from "./supabase";
import { useAcceso, puede, hoyLocal } from "./cuenta";
import { Escaparate } from "./Escaparate";
import { reglaDe, tarifasComunes, tarifasDeMesa, condicionMesa, conRegla, sinTarifa } from "./reservasCalculo";
import { nombresLibres, limpiarTarifa, resumenReservados } from "./reservadosAjustes";
const ReservaOnline = lazy(() => import("./ReservaOnlineConfig").then(m => ({ default: m.ReservaOnlineConfig })));

const money = (n) => (Number(n) || 0).toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: "always" }) + " €";
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const C = {
  input: { width: "100%", boxSizing: "border-box", minHeight: 48, padding: "0 14px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontSize: 16, fontFamily: "inherit" },
  lbl: { display: "block", fontSize: 13.5, fontWeight: 640, color: "var(--muted)", margin: "0 2px 6px" },
  btn: { flex: "1 1 0", minHeight: 50, padding: "0 16px", borderRadius: 18, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontWeight: 680, fontSize: 15.5, cursor: "pointer" },
  pri: { background: "var(--accent)", color: "#fff", border: "none" },
  p: { margin: "3px 4px 14px", fontSize: 14, lineHeight: 1.45, color: "var(--muted)" },
};
const Campo = ({ t, children }) => <label style={{ display: "block", marginBottom: 14, minWidth: 0 }}><span style={C.lbl}>{t}</span>{children}</label>;
const Pregunta = ({ t, sub }) => <><h3 style={{ margin: "0 4px", fontSize: 21, fontWeight: 720, letterSpacing: "-.025em", lineHeight: 1.25 }}>{t}</h3><p style={C.p}>{sub}</p></>;
const Boton = ({ principal, children, ...p }) => <button type="button" {...p} style={{ ...C.btn, ...(principal ? C.pri : {}), opacity: p.disabled ? .45 : 1, ...p.style }}>{children}</button>;
const Anadir = ({ t, onClick }) => <Fila ico={<Icono n="mas" s={18} />} t={t} onClick={onClick} sinFlecha />;
const euros = (v) => v.replace(/[^\d.,]/g, "").slice(0, 8);
const TAM = [["pequeno", "Pequeña"], ["grande", "Grande"]];

const NOMBRES = ["Mesas", "Precios", "Extras", "Cobro", "Equipo"];   // pasos de la guía
const IDEAS_EXTRA = [["Botella extra", 1, "i:botella"], ["Botella premium", 1, "i:botella"], ["Bengala", 0, "i:reservado"]];

export default function ConfigReservados({ ev, cfg, res, isMobile, flash, onGuardarCfg, onIrMapa, onIrPlano }) {
  const acc = useAcceso();
  const [sec, setSec] = useState(null);                 // apartado abierto (null = resumen)
  const [guia, setGuia] = useState(() => (!res.reservados.length && !cfg.tarifas.length ? 0 : null));
  const [vistos, setVistos] = useState(0);
  const [hoja, setHoja] = useState(null);               // { tipo, id?, nuevo? }
  const [cuantas, setCuantas] = useState({ grande: 0, pequeno: 0, pGrande: 10, pPequeno: 6 });
  const [precios, setPrecios] = useState({ grande: { precio: "", botellas: 2 }, pequeno: { precio: "", botellas: 1 } });
  const inicio = useRef(null);
  const ultima = useRef(cfg); ultima.current = cfg;     // siempre sobre lo último guardado
  const cambiar = (n) => { ultima.current = n; onGuardarCfg(n); };
  const set = (k, f) => cambiar({ ...ultima.current, [k]: f(ultima.current[k]) });
  const comunes = tarifasComunes(cfg);
  const poner = (k, x) => set(k, l => (l.some(y => y.id === x.id) ? l.map(y => (y.id === x.id ? x : y)) : [...l, x]));
  const quitar = (k, id) => set(k, l => l.filter(y => y.id !== id));
  const arriba = () => subirDesde(inicio.current);
  const abrir = (s) => { setSec(s); arriba(); };
  const paso = (i) => { setGuia(i); setVistos(v => Math.max(v, i)); arriba(); };
  const n = res.reservados.length;
  const total = cuantas.grande + cuantas.pequeno;
  const hayTam = (t) => (n ? res.reservados.some(r => (r.tamano === "grande" ? "grande" : "pequeno") === t) : cuantas[t] > 0);
  const tamanos = ["grande", "pequeno"].filter(hayTam);
  const conPrecio = tamanos.filter(t => precios[t].precio !== "");
  const puntos = ev.puntos.filter(p => !p.archivado);
  const R = resumenReservados(cfg, res.reservados, puntos);

  // ---------- Acciones ----------
  const crearMesas = () => {
    const nombres = nombresLibres(res.reservados, total);
    const orden = Math.max(0, ...res.reservados.map(r => Number(r.orden) || 0));
    nombres.forEach((nombre, i) => { const g = i < cuantas.grande; res.guardar({ id: uid(), nombre, tamano: g ? "grande" : "pequeno", personas: g ? cuantas.pGrande : cuantas.pPequeno, orden: orden + i + 1, estado: "libre", cliente: "", telefono: "", nota: "", tarifaId: "", senal: 0, senalMetodo: "", senalSocio: "", promotorId: "", llegadaEn: null }); });
    flash(total === 1 ? "Mesa creada" : `${total} mesas creadas`);
    setCuantas(c => ({ ...c, grande: 0, pequeno: 0 }));
  };
  const crearPrecios = () => {
    set("tarifas", l => [...l, ...conPrecio.map(t => limpiarTarifa({ id: uid(), nombre: "", tamano: t, ...precios[t], incluye: "", mostrar: true, emoji: "i:reservado", color: t === "grande" ? COLORES[0] : COLORES[3] }, "tarifas"))]);
    setPrecios(p => ({ grande: { ...p.grande, precio: "" }, pequeno: { ...p.pequeno, precio: "" } }));
  };
  const ligadas = (t) => res.reservados.filter(r => reglaDe(cfg, r.id)?.tarifas?.includes(t.id)).map(r => r.nombre);
  const quitarMesa = async (r) => {
    if (r.estado !== "libre" || res.ventas.some(v => v.reservadoId === r.id)) { flash(`${r.nombre} tiene cliente o ventas: no se puede quitar`, "warn"); return; }
    if (!await confirmar(`¿Quitar la mesa ${r.nombre}? También desaparece del plano.`)) return;
    res.borrar(r);
    if (ultima.current.plano?.elementos?.some(e => e.reservadoId === r.id)) set("plano", p => ({ ...p, elementos: p.elementos.filter(e => e.reservadoId !== r.id) }));
    cambiar(conRegla(ultima.current, r.id, null));
    setHoja(null);
  };
  // Datos de la mesa y sus condiciones (también en las otras mesas elegidas)
  const guardarMesa = (r, d) => {
    const nuevos = { nombre: d.nombre.trim(), tamano: d.tamano, personas: d.personas || null };
    if (Object.keys(nuevos).some(k => nuevos[k] !== r[k])) res.guardar({ ...r, ...nuevos });
    if (d.modo && !reglaLista(d)) { flash("Las condiciones de la mesa estaban sin terminar: no se han cambiado", "warn"); return; }
    if (!d.tocada && !(d.modo === "propia" && nuevos.nombre !== r.nombre)) return;   // la tarifa propia lleva el nombre de la mesa
    let c = ultima.current;
    for (const m of [{ ...r, ...nuevos }, ...res.reservados.filter(x => d.otras.includes(x.id))]) {
      const previa = c.tarifas.find(t => t.mesaId === m.id);
      const regla = d.modo === "minimo" ? { modo: "minimo", minTarifa: d.minTarifa, minimo: d.minTarifa ? 0 : aNumero(d.minimo) } : d.modo === "tarifas" ? { modo: "tarifas", tarifas: d.tarifas } : d.modo === "propia" ? { modo: "propia" } : null;
      const propia = d.modo === "propia" && limpiarTarifa({ emoji: "i:reservado", color: COLORES[0], ...previa, ...d.propia, id: previa?.id || uid(), nombre: /^mesa\b/i.test(m.nombre) ? m.nombre : `MESA ${m.nombre}`, tamano: m.tamano }, "tarifas");
      c = conRegla(c, m.id, regla, propia);
    }
    cambiar(c);
    if (d.otras.length) flash(`Condiciones puestas en ${d.otras.length + 1} mesas`);
  };
  const quitarDe = async (k, x, usos) => {
    if (!await confirmar(`¿Quitar «${x.nombre}»?${usos ? ` Aparece en ${plural(usos, "reserva", "reservas")}.` : ""}${ligadas(x).length ? ` Dejará de ofrecerse en ${ligadas(x).join(", ")}.` : ""}`)) return;
    if (k === "tarifas") cambiar(sinTarifa(ultima.current, x.id)); else quitar(k, x.id); setHoja(null);
  };

  // ---------- Apartados ----------
  const formMesas = () => <Grupo>
    <Contador t="Mesas grandes" valor={cuantas.grande} max={100} onCambio={v => setCuantas(c => ({ ...c, grande: v }))} />
    {cuantas.grande > 0 && <Contador t="Personas en cada grande" valor={cuantas.pGrande} min={1} max={99} onCambio={v => setCuantas(c => ({ ...c, pGrande: v }))} />}
    <Contador t="Mesas pequeñas" valor={cuantas.pequeno} max={100} onCambio={v => setCuantas(c => ({ ...c, pequeno: v }))} />
    {cuantas.pequeno > 0 && <Contador t="Personas en cada pequeña" valor={cuantas.pPequeno} min={1} max={99} onCambio={v => setCuantas(c => ({ ...c, pPequeno: v }))} />}
  </Grupo>;
  const Mesas = () => n === 0
    ? <>{formMesas()}{guia == null && <Boton principal disabled={!total} onClick={crearMesas} style={{ width: "100%" }}>{total ? `Crear ${plural(total, "mesa", "mesas")}` : "Crear mesas"}</Boton>}</>
    : <Grupo pie="Toca una mesa para cambiar sus datos o decidir con qué tarifas se vende.">
      {res.reservados.map(r => <Fila key={r.id} t={r.nombre} sub={`${r.tamano === "grande" ? "Grande" : "Pequeña"}${r.personas ? ` · ${plural(r.personas, "persona", "personas")}` : ""}${condicionMesa(cfg, r) ? ` · ${condicionMesa(cfg, r)}` : ""}`} onClick={() => setHoja({ tipo: "mesa", id: r.id })}>{r.estado !== "libre" && <Estado e={r.estado} />}</Fila>)}
      <Anadir t="Añadir mesas" onClick={() => setHoja({ tipo: "mesas" })} />
    </Grupo>;
  const filaPrecio = (x, k) => <Fila key={x.id} ico={<span style={{ width: 14, height: 14, borderRadius: 14, background: x.color || "var(--accent)" }} />} t={x.nombre} valor={money(x.precio)} onClick={() => setHoja({ tipo: k, id: x.id })}
    sub={[k === "tarifas" && (x.tamano === "grande" ? "Mesa grande" : "Mesa pequeña"), x.botellas > 0 && plural(x.botellas, "botella", "botellas"), x.mostrar === false && "No sale en el TPV"].filter(Boolean).join(" · ") || "No cuenta como botella"} />;
  const Tarifas = () => {
    if (!comunes.length && tamanos.length) return <>
      {tamanos.map(t => <Grupo key={t} titulo={t === "grande" ? "Mesa grande" : "Mesa pequeña"}>
        <Fila t="Precio"><input aria-label={`Precio de la mesa ${t === "grande" ? "grande" : "pequeña"}`} value={precios[t].precio} inputMode="decimal" placeholder="0" onChange={e => { const v = euros(e.target.value); setPrecios(p => ({ ...p, [t]: { ...p[t], precio: v } })); }} style={{ ...C.input, width: 110, textAlign: "right", fontWeight: 680 }} /><b>€</b></Fila>
        <Contador t="Botellas incluidas" valor={precios[t].botellas} max={50} onCambio={v => setPrecios(p => ({ ...p, [t]: { ...p[t], botellas: v } }))} />
      </Grupo>)}
      {guia == null && <Boton principal disabled={!conPrecio.length} onClick={crearPrecios} style={{ width: "100%", marginBottom: 22 }}>Guardar precios</Boton>}
    </>;
    return <Grupo titulo={guia == null ? "Tarifas de las mesas" : null} pie="Al cobrar en taquilla se descuenta la señal que ya se pagó.">
      {comunes.map(x => filaPrecio(x, "tarifas"))}
      <Anadir t="Añadir tarifa" onClick={() => setHoja({ tipo: "tarifas", nuevo: { tamano: "grande", botellas: 2, color: COLORES[0], emoji: "i:reservado" } })} />
      {guia == null && n > 0 && <Fila ico={<Icono n="mesa" s={18} />} t="Condiciones por mesa" sub="Un mínimo, tarifas concretas o un precio propio" onClick={() => abrir("mesas")} />}
    </Grupo>;
  };
  const Extras = () => { const ideas = IDEAS_EXTRA.filter(i => !cfg.extras.some(x => String(x.nombre).toUpperCase() === i[0].toUpperCase())); return <Grupo titulo={guia == null ? "Extras durante la noche" : null} pie={guia == null ? "Lo que piden en la mesa además de su tarifa." : null}>
    {cfg.extras.map(x => filaPrecio(x, "extras"))}
    {ideas.map(([t, b, emoji]) => <Fila key={t} ico={<Icono n="mas" s={18} />} t={t} sub="Toca para ponerle precio" onClick={() => setHoja({ tipo: "extras", nuevo: { nombre: t, botellas: b, emoji, color: COLORES[1] } })} sinFlecha />)}
    <Anadir t={ideas.length ? "Otro extra" : "Añadir extra"} onClick={() => setHoja({ tipo: "extras", nuevo: { botellas: 1, emoji: "i:botella", color: COLORES[1] } })} />
  </Grupo>; };
  const Cobro = () => <>
    <Grupo titulo={guia == null ? "Dónde se cobran" : null} pie="El mapa de reservados se ve desde todos los puntos de venta.">
      {puntos.map(p => <FilaSwitch key={p.id} t={p.name} on={cfg.puntos.includes(p.id)} onChange={v => set("puntos", l => (v ? [...l.filter(x => x !== p.id), p.id] : l.filter(x => x !== p.id)))} />)}
    </Grupo>
    <Grupo titulo="En el ticket">
      <FilaSwitch t="Nombre de la mesa" sub="Añade la línea «RESERVADO R3». Si hay señal, también lo pagado antes y ahora." on={cfg.lineaTicket} onChange={v => set("lineaTicket", () => v)} />
    </Grupo>
  </>;
  const Equipo = () => <>
    <Grupo titulo="Promotores" pie="Cobran las señales antes del evento. Se eligen al apuntar cada reserva.">
      {cfg.promotores.map(p => <Fila key={p.id} t={p.nombre} sub={p.telefono || null} onClick={() => setHoja({ tipo: "promotores", id: p.id })} />)}
      <Anadir t="Añadir promotor" onClick={() => setHoja({ tipo: "promotores", nuevo: {} })} />
    </Grupo>
    <Grupo titulo="Socios" pie="Venden reservados y botellas desde su móvil, sin ticket y con el PIN de administrador. Lo que cobran sale en Informes y en el CRM hasta que se confirma que lo han devuelto.">
      {cfg.socios.map(p => <Fila key={p.id} t={p.nombre} onClick={() => setHoja({ tipo: "socios", id: p.id })} />)}
      <Anadir t="Añadir socio" onClick={() => setHoja({ tipo: "socios", nuevo: {} })} />
    </Grupo>
  </>;
  const Online = () => <Escaparate activo={!puede(acc, "reserva_online", ev, hoyLocal())} funcion="reserva_online"><Suspense fallback={null}><ReservaOnline ev={ev} cfg={cfg} flash={flash} tieneplano={!!cfg.plano?.elementos?.length} /></Suspense></Escaparate>;

  // ---------- Hojas ----------
  const mesaAbierta = hoja?.tipo === "mesa" && res.reservados.find(r => r.id === hoja.id);
  const lista = hoja && ["tarifas", "extras", "promotores", "socios"].includes(hoja.tipo) ? hoja.tipo : null;
  const item = lista && (hoja.nuevo ? { id: "", ...hoja.nuevo } : cfg[lista].find(x => x.id === hoja.id));
  const usos = (x) => res.reservados.filter(r => (lista === "tarifas" ? r.tarifaId === x.id : lista === "promotores" ? r.promotorId === x.id : lista === "socios" ? r.senalSocio === x.nombre : false)).length;
  const hojas = <>
    {hoja?.tipo === "mesas" && <Hoja title="Añadir mesas" onClose={() => setHoja(null)} footer={<Boton principal disabled={!total} onClick={() => { crearMesas(); setHoja(null); }} style={{ width: "100%" }}>{total ? `Añadir ${plural(total, "mesa", "mesas")}` : "Añadir mesas"}</Boton>}>{formMesas()}</Hoja>}
    {mesaAbierta && <HojaMesa key={mesaAbierta.id} r={mesaAbierta} cfg={cfg} mesas={res.reservados} onClose={() => setHoja(null)} onQuitar={() => quitarMesa(mesaAbierta)} onGuardar={d => guardarMesa(mesaAbierta, d)} />}
    {lista && item && (lista === "tarifas" || lista === "extras"
      ? <HojaPrecio key={hoja.id || "n"} x={item} k={lista} nuevo={!!hoja.nuevo} onClose={() => setHoja(null)} onGuardar={x => poner(lista, limpiarTarifa({ ...x, id: x.id || uid() }, lista))} onQuitar={() => quitarDe(lista, item, usos(item))} />
      : <HojaPersona key={hoja.id || "n"} x={item} k={lista} nuevo={!!hoja.nuevo} onClose={() => setHoja(null)} onGuardar={x => poner(lista, { ...x, id: x.id || uid() })} onQuitar={() => quitarDe(lista, item, usos(item))} />)}
  </>;

  // ---------- Guía de la primera vez ----------
  if (guia != null) {
    const PASOS = [
      ["¿Cuántas mesas tienes?", n ? "Toca una mesa para cambiarla." : "Luego podrás cambiar el nombre y el tamaño de cada una.", Mesas],
      ["¿Cuánto cuesta cada mesa?", "El precio con las botellas que lleva incluidas.", Tarifas],
      ["¿Qué se puede pedir además?", "Lo que se vende en la mesa durante la noche. Es opcional.", Extras],
      ["¿Dónde se cobran?", "Enciende los puntos de venta que cobran reservados.", Cobro],
      ["¿Quién más vende reservados?", "Es opcional. Si solo reservas tú, sigue adelante.", Equipo],
      ["Reservados listos", "Todo está guardado. Puedes cambiarlo cuando quieras desde Configuración.", () => <Grupo>
        <Fila ico={<Icono n="mapa" s={18} />} t="Dibujar el plano de la sala" sub="Las mesas se colocan solas y luego las mueves" onClick={onIrPlano} />
        <Fila ico={<Icono n="enlace" s={18} />} t="Abrir la reserva online" sub="Un enlace para que tus clientes reserven y paguen" onClick={() => { setGuia(null); abrir("online"); }} />
        <Fila ico={<Icono n="lapiz" s={17} />} t="Ver toda la configuración" onClick={() => { setGuia(null); abrir(null); }} />
      </Grupo>],
    ];
    const fin = NOMBRES.length, [t, sub, pinta] = PASOS[guia];
    const crea = guia === 0 && n === 0 ? "mesas" : guia === 1 && !comunes.length ? "precios" : null;
    const bloqueado = crea === "mesas" && !total;
    const seguir = () => { if (guia === fin) { onIrMapa(); return; } if (crea === "mesas") crearMesas(); if (crea === "precios" && conPrecio.length) crearPrecios(); paso(guia + 1); };
    return (
      <div ref={inicio} style={{ maxWidth: 640 }}>
        <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, boxShadow: "var(--sombra)", padding: 6, marginBottom: 20 }}><Pasos nombres={NOMBRES} paso={guia} vistos={vistos} onIr={i => { if (i <= vistos && !bloqueado) paso(i); }} /></div>
        <div key={guia} className="tx-vista" style={{ minHeight: isMobile ? "calc(100dvh - 470px)" : 0 }}><Pregunta t={t} sub={sub} />{pinta()}</div>
        <div style={{ display: "flex", gap: 8, ...(isMobile ? { position: "sticky", bottom: 8, zIndex: 11, padding: 6, borderRadius: 24, background: "var(--solido)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)" } : {}) }}>
          {guia > 0 && <Boton onClick={() => paso(guia - 1)}>Atrás</Boton>}
          <Boton principal disabled={bloqueado} onClick={seguir} style={{ flex: "2 1 0" }}>{guia === fin ? "Ir al mapa" : guia === fin - 1 ? "Terminar" : crea === "mesas" && total ? `Crear ${plural(total, "mesa", "mesas")}` : "Siguiente"}</Boton>
        </div>
        {guia < fin && <button type="button" onClick={() => { setGuia(null); abrir(null); }} style={{ display: "block", minHeight: 44, margin: "10px auto 0", padding: "0 16px", background: "transparent", border: "none", color: "var(--muted)", fontWeight: 600, fontSize: 14 }}>Configurar sin la guía</button>}
        {hojas}
      </div>);
  }

  // ---------- Resumen y apartado ----------
  const SECCIONES = {
    mesas: ["Mesas", "Se guardan al momento.", Mesas, "mesa"],
    precios: ["Precios", "Lo que cuesta cada mesa y lo que se pide después.", () => <>{Tarifas()}{Extras()}</>, "dinero"],
    cobro: ["Cobro", "Dónde se cobran y qué sale en el ticket.", Cobro, "ticket"],
    equipo: ["Equipo", "Quién vende reservados y cobra señales.", Equipo, "personas"],
    online: ["Reserva online", "Un enlace para que tus clientes elijan mesa y paguen el adelanto.", Online, "enlace"],
  };
  const abierta = sec || (isMobile ? null : "mesas");
  const resumen = <>
    <Grupo titulo={R.faltan ? `${R.faltan === 1 ? "Falta 1 cosa" : `Faltan ${R.faltan} cosas`} para empezar` : "Todo listo para reservar"}>
      {Object.entries(SECCIONES).map(([k, [t, , , ico]]) => <Fila key={k} ico={<Icono n={ico} s={18} />} t={t} sub={R[k].t} tono={R[k].falta ? "ambar" : undefined} activa={!isMobile && abierta === k} onClick={() => abrir(k)} />)}
    </Grupo>
    <Grupo><Fila ico={<Icono n="mapa" s={18} />} t="Plano de la sala" sub={R.plano} onClick={onIrPlano} /></Grupo>
  </>;
  const detalle = abierta && <div key={abierta} className="tx-vista"><Titulo t={SECCIONES[abierta][0]} sub={SECCIONES[abierta][1]} volver="Configuración" onVolver={isMobile ? () => abrir(null) : null} />{SECCIONES[abierta][2]()}</div>;
  return <div ref={inicio}>
    {isMobile ? detalle || resumen : <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) minmax(0, 640px)", gap: 32, alignItems: "start" }}><div>{resumen}</div><div>{detalle}</div></div>}
    {hojas}
  </div>;
}

// Al cerrar una hoja se guarda sola lo cambiado; si es algo nuevo, solo se añade con su botón
const Pie = ({ nuevo, t, listo, onListo, onQuitar }) => <div style={{ display: "flex", gap: 8 }}>
  {!nuevo && <Boton onClick={onQuitar} style={{ color: "var(--red)" }}>Quitar</Boton>}
  <Boton principal disabled={!listo} onClick={onListo} style={{ flex: "2 1 0" }}>{nuevo ? t : "Listo"}</Boton>
</div>;
function useHoja(x, nuevo, listo, onGuardar, onClose) {
  const [d, setD] = useState(x);
  const cambiar = (k, v) => setD(o => ({ ...o, [k]: v }));
  const guardar = () => { if (listo(d) && (nuevo || JSON.stringify(d) !== JSON.stringify(x))) onGuardar(d); onClose(); };
  return [d, cambiar, guardar, nuevo ? onClose : guardar];
}

const aNumero = (v) => Math.max(0, parseFloat(String(v ?? "").replace(",", ".")) || 0);
const reglaLista = (d) => (d.modo === "minimo" ? !!d.minTarifa || aNumero(d.minimo) > 0 : d.modo === "tarifas" ? d.tarifas.length > 0 : d.modo === "propia" ? aNumero(d.propia.precio) > 0 : true);
const MODOS = [
  { k: "", t: "Cualquier tarifa", sub: "Las de su tamaño en la web y todas en el TPV" },
  { k: "minimo", t: "A partir de un mínimo", sub: "No se ofrece nada más barato" },
  { k: "tarifas", t: "Solo las tarifas que elijas", sub: "Una o varias, y ninguna más" },
  { k: "propia", t: "Su propia tarifa", sub: "Un precio solo para esta mesa" },
];
const Ficha = ({ on, children, ...p }) => <button type="button" aria-pressed={on} {...p} style={{ minHeight: 44, padding: "0 14px", borderRadius: 15, border: `1px solid ${on ? "var(--accent)" : "var(--line)"}`, background: on ? "color-mix(in srgb, var(--accent) 14%, var(--surface2))" : "var(--surface2)", color: "var(--text)", fontWeight: 640, fontSize: 14.5, cursor: "pointer", textAlign: "left" }}>{children}</button>;
const Fichas = ({ label, children }) => <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>{children}</div>;

function HojaMesa({ r, cfg, mesas, onClose, onGuardar, onQuitar }) {
  const regla = reglaDe(cfg, r.id), suya = cfg.tarifas.find(t => t.mesaId === r.id), comunes = tarifasComunes(cfg);
  const [d, cambiar, guardar, cerrar] = useHoja({
    nombre: r.nombre, tamano: r.tamano === "grande" ? "grande" : "pequeno", personas: r.personas || 0,
    modo: regla?.modo || "", minTarifa: regla?.minTarifa || "", minimo: regla?.minimo ? String(regla.minimo).replace(".", ",") : "", tarifas: (regla?.tarifas || []).filter(id => comunes.some(t => t.id === id)),
    propia: { precio: suya?.precio ?? "", botellas: suya?.botellas ?? (r.tamano === "grande" ? 2 : 1), incluye: suya?.incluye || "", mostrar: suya?.mostrar !== false, online: suya?.online !== false }, otras: [], tocada: false,
  }, false, x => !!x.nombre.trim(), onGuardar, onClose);
  const detalle = useRef(null);
  const poner = (k, v) => { cambiar(k, v); cambiar("tocada", true); };
  const propia = (k, v) => poner("propia", { ...d.propia, [k]: v });
  const alternar = (k, id) => poner(k, d[k].includes(id) ? d[k].filter(x => x !== id) : [...d[k], id]);
  const mesa = { id: r.id, tamano: d.tamano }, deTalla = comunes.filter(t => !t.tamano || t.tamano === d.tamano);
  const ofrece = d.modo === "minimo" && reglaLista(d) ? tarifasDeMesa(conRegla(cfg, r.id, { modo: "minimo", minTarifa: d.minTarifa, minimo: aNumero(d.minimo) }), mesa) : null;
  const listo = !!d.nombre.trim() && reglaLista(d), demas = mesas.filter(m => m.id !== r.id);
  return <Hoja title={`Mesa ${r.nombre}`} onClose={cerrar} footer={<Pie listo={listo} onListo={guardar} onQuitar={onQuitar} />}>
    <Campo t="Nombre"><input value={d.nombre} maxLength={40} onChange={e => cambiar("nombre", e.target.value)} style={C.input} /></Campo>
    <Grupo>
      <Opciones t="Tamaño" valor={d.tamano} onCambio={v => cambiar("tamano", v)} items={TAM} />
      <Contador t="Personas que caben" valor={d.personas} max={99} onCambio={v => cambiar("personas", v)} />
    </Grupo>
    <span style={C.lbl}>¿Con qué tarifas se vende?</span>
    <Respuestas label="Con qué tarifas se vende" items={MODOS} valor={d.modo} onElegir={v => { poner("modo", v); if (v) setTimeout(() => detalle.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }), 60); }} />
    <div ref={detalle}>
    {d.modo === "minimo" && <>
      {deTalla.length > 0 && <><span style={C.lbl}>Desde esta tarifa</span>
        <Fichas label="Desde esta tarifa">{deTalla.map(t => <Ficha key={t.id} on={d.minTarifa === t.id} onClick={() => { poner("minTarifa", t.id); cambiar("minimo", ""); }}>{t.nombre} · {money(t.precio)}</Ficha>)}</Fichas></>}
      <Campo t={deTalla.length ? "O desde este importe (€)" : "Desde este importe (€)"}><input value={d.minimo} inputMode="decimal" placeholder="0" onChange={e => { poner("minimo", euros(e.target.value)); cambiar("minTarifa", ""); }} style={{ ...C.input, fontWeight: 680 }} /></Campo>
      {ofrece && <p role="status" style={{ ...C.p, color: ofrece.length ? "var(--muted)" : "var(--amber)" }}>{ofrece.length ? `Se podrá reservar con: ${ofrece.map(t => t.nombre).join(", ")}` : "Ninguna tarifa de su tamaño llega a ese importe. Añade una en Precios o ponle su propia tarifa."}</p>}
    </>}
    {d.modo === "tarifas" && (comunes.length ? <Fichas label="Tarifas de esta mesa">{comunes.map(t => <Ficha key={t.id} on={d.tarifas.includes(t.id)} onClick={() => alternar("tarifas", t.id)}>{t.nombre} · {money(t.precio)}</Ficha>)}</Fichas> : <p style={C.p}>Aún no hay tarifas. Se añaden en Precios.</p>)}
    {d.modo === "propia" && <>
      <Campo t="Precio de esta mesa (€)"><input value={d.propia.precio} inputMode="decimal" placeholder="0" onChange={e => propia("precio", euros(e.target.value))} style={{ ...C.input, fontSize: 22, minHeight: 56, fontWeight: 700 }} /></Campo>
      <Campo t="Qué incluye"><input value={d.propia.incluye} maxLength={140} onChange={e => propia("incluye", e.target.value)} placeholder="3 botellas, refrescos y hielo" style={C.input} /></Campo>
      <Grupo>
        <Contador t="Botellas incluidas" valor={parseInt(d.propia.botellas, 10) || 0} max={50} onCambio={v => propia("botellas", v)} />
        <FilaSwitch t="Botón en el TPV" on={d.propia.mostrar} onChange={v => propia("mostrar", v)} />
        <FilaSwitch t="Se puede reservar por la web" on={d.propia.online} onChange={v => propia("online", v)} />
      </Grupo>
    </>}
    </div>
    {demas.length > 0 && <Grupo><Plegable t="Poner lo mismo en otras mesas" sub={d.otras.length ? demas.filter(m => d.otras.includes(m.id)).map(m => m.nombre).join(", ") : "Copia estas condiciones, no el nombre ni el tamaño"}>
      <Fichas label="Otras mesas">{demas.map(m => <Ficha key={m.id} on={d.otras.includes(m.id)} onClick={() => alternar("otras", m.id)}>{m.nombre}</Ficha>)}</Fichas>
    </Plegable></Grupo>}
  </Hoja>;
}

function HojaPrecio({ x, k, nuevo, onClose, onGuardar, onQuitar }) {
  const listo = (d) => String(d.precio ?? "") !== "" && (k === "tarifas" || !!String(d.nombre || "").trim());
  const [d, cambiar, guardar, cerrar] = useHoja(x, nuevo, listo, onGuardar, onClose);
  const tarifa = k === "tarifas";
  return <Hoja title={nuevo ? (tarifa ? "Nueva tarifa" : "Nuevo extra") : x.nombre} onClose={cerrar} footer={<Pie nuevo={nuevo} t={tarifa ? "Añadir tarifa" : "Añadir extra"} listo={listo(d)} onListo={guardar} onQuitar={onQuitar} />}>
    <Campo t="Precio (€)"><input value={d.precio ?? ""} inputMode="decimal" placeholder="0" onChange={e => cambiar("precio", euros(e.target.value))} style={{ ...C.input, fontSize: 22, minHeight: 56, fontWeight: 700 }} /></Campo>
    <Campo t="Nombre"><input value={d.nombre || ""} maxLength={40} onChange={e => cambiar("nombre", e.target.value)} placeholder={tarifa ? limpiarTarifa({ ...d, nombre: "" }, k).nombre : "Botella extra"} style={C.input} /></Campo>
    <Grupo>
      {tarifa && <Opciones t="Tamaño de la mesa" valor={d.tamano === "grande" ? "grande" : "pequeno"} onCambio={v => cambiar("tamano", v)} items={TAM} />}
      <Contador t={tarifa ? "Botellas incluidas" : "Cuenta como botellas"} valor={parseInt(d.botellas, 10) || 0} max={50} onCambio={v => cambiar("botellas", v)} />
    </Grupo>
    {tarifa && <Campo t="Qué incluye"><input value={d.incluye || ""} maxLength={140} onChange={e => cambiar("incluye", e.target.value)} placeholder="2 botellas, refrescos y hielo" style={C.input} /></Campo>}
    <Grupo>
      <FilaSwitch t="Mostrar en el TPV" on={d.mostrar !== false} onChange={v => cambiar("mostrar", v)} />
      {tarifa && <FilaSwitch t="Se puede reservar por la web" on={d.online !== false} onChange={v => cambiar("online", v)} />}
      <Plegable t="Icono y color">
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <SelectorIcono value={d.emoji || (tarifa ? "i:reservado" : "i:botella")} color={d.color} onChange={v => cambiar("emoji", v)} size={48} />
          {COLORES.map((c, i) => <button key={c} type="button" onClick={() => cambiar("color", c)} aria-label={`Color ${i + 1}`} aria-pressed={d.color === c} style={{ width: 44, height: 44, padding: 0, background: "transparent", border: "none", display: "grid", placeItems: "center" }}><span style={{ width: 28, height: 28, borderRadius: 28, background: c, boxShadow: d.color === c ? "0 0 0 3px var(--hoja), 0 0 0 5px var(--text)" : "none" }} /></button>)}
        </div>
      </Plegable>
    </Grupo>
  </Hoja>;
}

function HojaPersona({ x, k, nuevo, onClose, onGuardar, onQuitar }) {
  const listo = (d) => !!String(d.nombre || "").trim(), t = k === "socios" ? "socio" : "promotor";
  const [d, cambiar, guardar, cerrar] = useHoja(x, nuevo, listo, d => onGuardar({ ...d, nombre: d.nombre.trim(), ...(k === "promotores" ? { telefono: String(d.telefono || "").trim() } : {}) }), onClose);
  return <Hoja title={nuevo ? `Nuevo ${t}` : x.nombre} onClose={cerrar} footer={<Pie nuevo={nuevo} t={`Añadir ${t}`} listo={listo(d)} onListo={guardar} onQuitar={onQuitar} />}>
    <Campo t="Nombre"><input value={d.nombre || ""} maxLength={60} onChange={e => cambiar("nombre", e.target.value)} style={C.input} /></Campo>
    {k === "promotores" && <Campo t="Teléfono (opcional)"><input value={d.telefono || ""} maxLength={30} inputMode="tel" onChange={e => cambiar("telefono", e.target.value)} style={C.input} /></Campo>}
  </Hoja>;
}
