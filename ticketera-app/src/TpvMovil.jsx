// ===================== TPV EN EL MÓVIL (administrador y supervisor) =====================
// El móvil es para mirar cómo va la noche: primero todas las cajas, al tocar una lo suyo, y desde ahí se puede vender.
import React, { useMemo, useState } from "react";
import { confirmar } from "./confirmar";
import { CASILLA } from "./vidrio";

const eur = (n) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n || 0);
const hora = (t) => t ? new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "";
const suma = (l) => Math.round(l.reduce((t, s) => t + s.price, 0) * 100) / 100;
const esInv = (s) => !!(s.invite || /^invitacion/.test(s.pago || ""));

const tarjeta = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, boxShadow: "var(--sombra)", padding: 16 };
const chico = { fontSize: 13, color: "var(--muted)" };
const boton = { minHeight: 48, borderRadius: 16, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", font: "inherit", fontWeight: 680, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "0 16px" };
const redondo = { ...boton, width: 44, minHeight: 44, height: 44, padding: 0, flexShrink: 0 };
const corta = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

const estadoDe = (p) => p.estado === "abierta" ? { t: `Abierta${p.abiertaEn ? ` desde las ${hora(p.abiertaEn)}` : ""}`, corto: "Abierta", c: "var(--green)" }
  : p.estado === "cerrada" ? { t: `Cerrada${p.cerradaEn ? ` a las ${hora(p.cerradaEn)}` : ""}`, corto: "Cerrada", c: "var(--red)" }
  : { t: "Modo prueba · aún no cuenta", corto: "Modo prueba", c: "var(--amber)" };
const Punto = ({ c }) => <i aria-hidden="true" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 8, background: c, marginRight: 6, flexShrink: 0 }} />;

// Importe grande; el supervisor lo ve cuando un administrador lo autoriza con su PIN
function Total({ rotulo, valor, detalle, visto, onVer, Ic }) {
  return (
    <section style={{ ...tarjeta, padding: 18 }}>
      <div style={chico}>{rotulo}</div>
      {visto ? <div style={{ fontSize: 38, fontWeight: 740, letterSpacing: -1, lineHeight: 1.15, color: "var(--green)", margin: "4px 0" }}>{eur(valor)}</div>
        : <button onClick={onVer} style={{ ...boton, margin: "10px 0" }}><Ic n="lock" s={16} />Ver importes</button>}
      <div style={{ ...chico, lineHeight: 1.45 }}>{detalle}</div>
    </section>
  );
}

export function ResumenCajas({ ev, puntos, sales, visto, onVer, onCaja, conectadas, onConfig, Ic }) {
  const { cajas, total, tickets, efe, tar } = useMemo(() => {
    const ok = sales.filter(s => !s.voided), cobradas = ok.filter(s => !esInv(s));
    return { cajas: puntos.map(p => { const l = cobradas.filter(s => s.puntoId === p.id); return { p, n: l.length, total: suma(l) }; }), total: suma(cobradas), tickets: cobradas.length, efe: suma(cobradas.filter(s => s.pago === "efectivo")), tar: suma(cobradas.filter(s => s.pago === "tarjeta")) };
  }, [sales, puntos]);
  const max = Math.max(1, ...cajas.map(c => c.total));
  return (
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0,1fr)" }}>
      <Total Ic={Ic} rotulo="Facturado en las cajas" valor={total} visto={visto} onVer={onVer}
        detalle={<>{tickets} {tickets === 1 ? "ticket" : "tickets"}{visto && ev.advanced && (efe > 0 || tar > 0) ? ` · ${eur(efe)} efectivo · ${eur(tar)} tarjeta` : ""}</>} />
      <h2 style={{ margin: "6px 4px 0", fontSize: 16, fontWeight: 700 }}>Cajas</h2>
      {cajas.map(({ p, n, total: t }) => { const e = estadoDe(p); return (
        <button key={p.id} onClick={() => onCaja(p.id)} style={{ ...tarjeta, color: "var(--text)", font: "inherit", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, width: "100%", boxSizing: "border-box" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 16, ...corta }}>{p.name}</span>
            <span style={{ ...chico, display: "flex", alignItems: "center", marginTop: 3 }}><Punto c={e.c} /><span style={corta}>{e.corto} · {n} {n === 1 ? "ticket" : "tickets"}</span>{conectadas[p.id] ? <span role="img" aria-label="Con ordenador conectado" style={{ marginLeft: 8, color: "var(--green)", display: "flex", flexShrink: 0 }}><Ic n="printer" s={15} /></span> : null}</span>
            {visto && <span aria-hidden="true" style={{ display: "block", height: 5, borderRadius: 5, background: "var(--surface2)", marginTop: 10, overflow: "hidden" }}><span style={{ display: "block", height: 5, borderRadius: 5, width: `${Math.round(t / max * 100)}%`, background: "var(--accent)" }} /></span>}
          </span>
          {visto && <b style={{ fontSize: 17, flexShrink: 0 }}>{eur(t)}</b>}
          <span style={{ color: "var(--muted)", flexShrink: 0 }}><Ic n="chev" s={17} /></span>
        </button>); })}
      {!cajas.length && <div style={{ ...tarjeta, ...chico, textAlign: "center" }}>Este evento aún no tiene cajas.{onConfig && <button onClick={onConfig} style={{ ...boton, width: "100%", marginTop: 12 }}>Crear una caja</button>}</div>}
    </div>
  );
}

export function CabeceraCaja({ nombre, detalle, onVolver, volverA, Ic }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
      <button onClick={onVolver} aria-label={volverA} style={redondo}><span style={{ display: "flex", transform: "rotate(180deg)" }}><Ic n="chev" s={18} /></span></button>
      <div style={{ minWidth: 0, flex: 1 }}><h2 style={{ margin: 0, fontSize: 19, fontWeight: 740, ...corta }}>{nombre}</h2><div style={{ ...chico, display: "flex", alignItems: "center" }}>{detalle}</div></div>
    </div>
  );
}

export function DetalleCaja({ ev, punto, sales, visto, onVer, conectada, destino, setDestino, onVolver, onVender, onIniciar, onCaja, onAnularVenta, onReimprimir, puedeReimprimir, onPrueba, onIr, esAdmin, Ic }) {
  const [tab, setTab] = useState("productos");
  const e = estadoDe(punto);
  const { mias, ok, prods } = useMemo(() => {
    const mias = sales.filter(s => s.puntoId === punto.id).sort((a, b) => b.ts - a.ts), ok = mias.filter(s => !s.voided && !esInv(s)), m = new Map();
    ok.forEach(s => { const k = s.productId || "n:" + s.name, x = m.get(k) || { k, name: s.name, n: 0, total: 0 }; x.n++; x.total += s.price; m.set(k, x); });
    return { mias, ok, prods: [...m.values()].sort((a, b) => b.n - a.n) };
  }, [sales, punto.id]);
  const color = (k) => punto.products.find(p => p.id === k)?.color || "var(--amber)";
  const anular = async (s) => { if (!await confirmar(`¿Anular ${s.name}${s.code ? ` (${s.code})` : ""}? Dejará de contar en esta caja.`)) return; onAnularVenta(s); };
  const Fila = ({ children, primera }) => <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "6px 0", borderTop: primera ? "none" : "1px solid var(--line)" }}>{children}</div>;
  const Ajuste = ({ ico, t, sub, onClick, primera, fin }) => <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 58, padding: "8px 0", background: "transparent", border: "none", borderTop: primera ? "none" : "1px solid var(--line)", color: "var(--text)", font: "inherit", textAlign: "left", cursor: "pointer" }}><span style={{ color: "var(--muted)", display: "flex" }}><Ic n={ico} s={20} /></span><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 680 }}>{t}</b>{sub && <span style={{ ...chico, display: "block" }}>{sub}</span>}</span>{fin || <span style={{ color: "var(--muted)" }}><Ic n="chev" s={16} /></span>}</button>;
  return (
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0,1fr)" }}>
      <div style={{ marginBottom: -12 }}><CabeceraCaja Ic={Ic} nombre={punto.name} detalle={<><Punto c={e.c} />{e.t}</>} onVolver={onVolver} volverA="Volver a todas las cajas" /></div>
      <Total Ic={Ic} rotulo="Facturado en esta caja" valor={suma(ok)} visto={visto} onVer={onVer} detalle={<>{ok.length} {ok.length === 1 ? "ticket" : "tickets"}{punto.fondo != null ? ` · fondo ${eur(punto.fondo)}` : ""}</>} />
      <button onClick={onVender} style={{ ...boton, minHeight: 56, fontSize: 17, background: "var(--accent)", color: "#fff", border: "none" }}><Ic n="pos" s={20} />Vender desde este dispositivo</button>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
        <button onClick={onCaja} style={{ ...CASILLA, minHeight: 72, gap: 6 }}><Ic n="cash" s={21} />Dinero en caja</button>
        <button onClick={onReimprimir} disabled={!puedeReimprimir} style={{ ...CASILLA, minHeight: 72, gap: 6, opacity: puedeReimprimir ? 1 : .45 }}><Ic n="printer" s={21} />Reimprimir</button>
        <button onClick={() => onIr("reports")} style={{ ...CASILLA, minHeight: 72, gap: 6 }}><Ic n="reports" s={21} />Cierre Z</button>
      </div>
      <div role="tablist" aria-label="Datos de la caja" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 18, background: "var(--surface2)", border: "1px solid var(--line)" }}>
        {[["productos", "Productos"], ["ventas", "Ventas"], ["ajustes", "Ajustes"]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ flex: 1, minHeight: 44, borderRadius: 14, border: "none", font: "inherit", fontWeight: 680, cursor: "pointer", background: tab === k ? "var(--activo)" : "transparent", color: tab === k ? "var(--text)" : "var(--muted)" }}>{l}</button>)}
      </div>
      <section key={tab} style={{ ...tarjeta, padding: "8px 16px" }}>
        {tab === "productos" && (prods.length ? prods.map((x, i) => <Fila key={x.k} primera={!i}>
          <i aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 4, background: color(x.k), flexShrink: 0 }} /><span style={{ flex: 1, minWidth: 0, fontWeight: 640, ...corta }}>{x.name}</span><span style={chico}>{x.n} {x.n === 1 ? "ud" : "uds"}</span>{visto && <b style={{ minWidth: 84, textAlign: "right" }}>{eur(x.total)}</b>}</Fila>)
          : <p style={{ ...chico, textAlign: "center", padding: "14px 0" }}>{punto.products.length ? "Todavía no se ha vendido nada en esta caja." : "Esta caja aún no tiene productos."}{esAdmin && !punto.products.length && <button onClick={() => onIr("config")} style={{ ...boton, width: "100%", marginTop: 12 }}>Añadir productos</button>}</p>)}
        {tab === "ventas" && (mias.length ? <>{mias.slice(0, 30).map((s, i) => <Fila key={s.id} primera={!i}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 640, textDecoration: s.voided ? "line-through" : "none", opacity: s.voided ? .6 : 1, ...corta }}>{s.name}</span><span style={chico}>{hora(s.ts)}{esInv(s) ? " · invitación" : s.pago === "efectivo" || s.pago === "tarjeta" ? ` · ${s.pago}` : ""}{s.voided ? " · anulado" : ""}</span></span>
          {visto && <b style={{ opacity: s.voided ? .6 : 1 }}>{eur(s.price)}</b>}
          {!s.voided && !s.closureId && <button onClick={() => anular(s)} aria-label={`Anular ${s.name}`} style={{ ...redondo, color: "var(--red)" }}><Ic n="undo" s={18} /></button>}</Fila>)}
          {mias.length > 30 && <p style={{ ...chico, textAlign: "center" }}>Se ven las 30 últimas de {mias.length}.</p>}</>
          : <p style={{ ...chico, textAlign: "center", padding: "14px 0" }}>Todavía no hay ventas en esta caja.</p>)}
        {tab === "ajustes" && <>
          {onIniciar && <Ajuste primera ico="pos" t="Iniciar venta" sub="Sale del modo prueba y empieza a contar" onClick={onIniciar} />}
          <DestinoImpresion conectada={conectada} destino={destino} setDestino={setDestino} nombre={punto.name} borde={!!onIniciar} />
          <Ajuste ico="printer" t="Imprimir ticket de prueba" sub="Para comprobar por dónde sale" onClick={onPrueba} />
          {esAdmin && <Ajuste ico="config" t="Productos, precios y fondo" sub="Se cambian en Evento" onClick={() => onIr("config")} />}
        </>}
      </section>
    </div>
  );
}

// Dónde sale el ticket que se vende desde el móvil
export function DestinoImpresion({ conectada, destino, setDestino, nombre, borde }) {
  const auto = destino !== "aqui";
  return (
    <div style={{ padding: "12px 0", borderTop: borde ? "1px solid var(--line)" : "none" }}>
      <b style={{ fontWeight: 680 }}>Los tickets salen por</b>
      <div role="radiogroup" aria-label="Los tickets salen por" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "10px 0 8px" }}>
        {[["auto", "Ordenador de la caja"], ["aqui", "Este móvil"]].map(([v, l]) => { const on = (v === "auto") === auto; return <button key={v} role="radio" aria-checked={on} onClick={() => setDestino(v)} style={{ ...boton, fontSize: 14, padding: "6px 8px", border: `1px solid ${on ? "var(--accent)" : "var(--line)"}`, color: on ? "var(--accent)" : "var(--text)" }}>{l}</button>; })}
      </div>
      <div style={{ ...chico, lineHeight: 1.45 }}>{!auto ? "Se imprimen desde este móvil aunque haya un ordenador en la caja."
        : conectada ? `Hay un ordenador conectado en ${nombre}: los tickets salen allí.`
        : `Ahora no hay ningún ordenador conectado en ${nombre}: saldrán por este móvil. Para conectarlo, abre TIXFAST en ese ordenador, entra en «Vender» y elige esta caja.`}</div>
    </div>
  );
}

// Tira de aviso en la pantalla de vender: se sabe por dónde va a salir el ticket ANTES de cobrar
export function PorDondeSale({ remoto, nombre, Ic, onClick }) {
  return (
    <button onClick={onClick} style={{ ...boton, width: "100%", minHeight: 44, justifyContent: "flex-start", marginBottom: 10, fontSize: 13.5, fontWeight: 640, textAlign: "left" }}>
      <span style={{ color: remoto ? "var(--green)" : "var(--amber)", display: "flex" }}><Ic n="printer" s={17} /></span>
      <span style={{ flex: 1, minWidth: 0, ...corta }}>{remoto ? `Imprime el ordenador de ${nombre}` : "Imprime este móvil"}</span>
      {onClick && <span style={{ color: "var(--muted)" }}><Ic n="chev" s={15} /></span>}
    </button>
  );
}

// El ordenador no ha recogido el ticket
export function AvisoSinImprimir({ imp, Ic }) {
  const l = imp.fallidos, uno = l.length === 1;
  return (
    <div role="alertdialog" aria-modal="true" aria-label="Ticket sin imprimir" style={{ width: "100%", maxWidth: 420, boxSizing: "border-box", background: "var(--hoja)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)", borderRadius: 26, padding: 20 }}>
      <div style={{ color: "var(--amber)", marginBottom: 8 }}><Ic n="printer" s={28} /></div>
      <h2 style={{ margin: "0 0 6px", fontSize: 19 }}>{uno ? "El ticket no ha salido todavía" : `${l.length} tickets no han salido todavía`}</h2>
      <p style={{ ...chico, fontSize: 14.5, lineHeight: 1.5, margin: "0 0 16px" }}>El ordenador de {l[0].nombre} no responde. La venta {uno ? "sí está guardada" : "de todos sí está guardada"}: no la repitas. Si el ordenador vuelve en los próximos 10 minutos, lo imprimirá solo.</p>
      <div style={{ display: "grid", gap: 8 }}>
        <button onClick={imp.reintentar} style={{ ...boton, background: "var(--accent)", color: "#fff", border: "none" }}>Volver a intentarlo</button>
        <button onClick={imp.imprimirAqui} style={boton}>Imprimir en este móvil</button>
        <button onClick={imp.descartar} style={{ ...boton, background: "transparent", border: "none", color: "var(--muted)" }}>Esperar al ordenador</button>
      </div>
    </div>
  );
}
