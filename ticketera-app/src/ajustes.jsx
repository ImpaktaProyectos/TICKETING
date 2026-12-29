// ===================== PIEZAS DE «CONFIGURAR» E «INFORMES» =====================
// Listas agrupadas, interruptores y pestañas, para que las pantallas de ajustes y de informes se lean igual.
// El aspecto (vidrio, sombras, respuesta al dedo) está en vidrio.js.
import React, { useLayoutEffect, useRef, useState } from "react";
import { PESTANAS, PESTANA_ACTIVA } from "./vidrio";

const corta = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const TONO = { rojo: "var(--red)", ambar: "var(--amber)", verde: "var(--green)" };
const chico = { fontSize: 13, color: "var(--muted)", lineHeight: 1.4 };
const tarjeta = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, boxShadow: "var(--sombra)", overflow: "hidden" };
const fila = { display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 58, padding: "9px 16px", boxSizing: "border-box", color: "var(--text)", textAlign: "left", font: "inherit", fontSize: 15.5 };
const Chev = ({ abajo, girado }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, color: "var(--muted)", transition: "transform 180ms var(--sale)", transform: girado ? "rotate(180deg)" : "none" }}><path d={abajo ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} /></svg>;

export function Titulo({ t, sub, volver, onVolver, children }) {
  return (
    <header style={{ marginBottom: 16 }}>
      {onVolver && <button onClick={onVolver} style={{ display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44, margin: "-6px 0 2px -4px", padding: "0 12px 0 0", background: "transparent", border: "none", color: "var(--accent)", fontWeight: 640, fontSize: 15.5 }}><span style={{ display: "flex", transform: "rotate(180deg)" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></span>{volver}</button>}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 26, fontWeight: 740, letterSpacing: "-.03em", lineHeight: 1.2 }}>{t}</h2>
        {children}
      </div>
      {sub && <p style={{ ...chico, fontSize: 14, margin: "4px 0 0", maxWidth: 560 }}>{sub}</p>}
    </header>
  );
}

// Grupo de filas con su título encima y, si hace falta, una aclaración debajo
export function Grupo({ titulo, pie, children, style }) {
  return (
    <section style={{ marginBottom: 22, minWidth: 0, ...style }}>
      {titulo && <h3 style={{ margin: "0 4px 8px", fontSize: 13.5, fontWeight: 640, color: "var(--muted)" }}>{titulo}</h3>}
      <div className="aj-grupo" style={tarjeta}>{children}</div>
      {pie && <p style={{ ...chico, margin: "8px 4px 0" }}>{pie}</p>}
    </section>
  );
}

const Textos = ({ t, sub, tono }) => <span style={{ flex: 1, minWidth: 0 }}>
  <span style={{ display: "block", fontWeight: 640, overflowWrap: "anywhere", color: tono === "rojo" ? TONO.rojo : "inherit" }}>{t}</span>
  {sub && <span style={{ ...chico, display: "block", marginTop: 1, color: tono && tono !== "rojo" ? TONO[tono] : "var(--muted)" }}>{sub}</span>}
</span>;

// Fila que abre algo (con flecha) o que solo informa (sin onClick)
export function Fila({ ico, t, sub, tono, valor, valorC, onClick, activa, sinFlecha, disabled, children }) {
  const dentro = <>
    {ico && <span className="aj-ico" style={{ color: tono ? TONO[tono] : "var(--text)" }}>{ico}</span>}
    <Textos t={t} sub={sub} tono={tono} />
    {valor != null && <b style={{ flexShrink: 0, fontWeight: 680, fontVariantNumeric: "tabular-nums", color: valorC || "inherit" }}>{valor}</b>}
    {children}
    {onClick && !sinFlecha && <Chev />}
  </>;
  return onClick
    ? <button type="button" className="aj-fila" disabled={disabled} aria-current={activa ? "true" : undefined} onClick={onClick} style={{ ...fila, border: "none", background: activa ? "var(--activo)" : "transparent", cursor: "pointer", opacity: disabled ? .5 : 1 }}>{dentro}</button>
    : <div className="aj-fila" style={fila}>{dentro}</div>;
}

export function Interruptor({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={(e) => { e.stopPropagation(); onChange(!on); }}
      style={{ flexShrink: 0, width: 52, height: 44, padding: 0, margin: "-4px 0", background: "transparent", border: "none", display: "grid", placeItems: "center", opacity: disabled ? .45 : 1, cursor: disabled ? "not-allowed" : "pointer" }}>
      <span style={{ position: "relative", display: "block", width: 50, height: 30, borderRadius: 30, background: on ? "var(--green)" : "var(--line)", boxShadow: "inset 0 1px 2px rgba(0,0,0,.25)", transition: "background-color 180ms ease" }}>
        <span style={{ position: "absolute", top: 3, left: 3, width: 24, height: 24, borderRadius: 24, background: "#fff", boxShadow: "0 2px 5px rgba(0,0,0,.35)", transition: "transform 180ms var(--sale)", transform: on ? "translateX(20px)" : "none" }} />
      </span>
    </button>
  );
}
export const FilaSwitch = ({ t, sub, on, onChange, disabled, tono }) => <Fila t={t} sub={sub} tono={tono}><Interruptor on={on} onChange={onChange} disabled={disabled} label={t} /></Fila>;

// Fila con un número que sube y baja
export function Contador({ t, sub, valor, onCambio, min = 0, max = 99 }) {
  const b = (d, l, s) => <button type="button" aria-label={`${l}: ${t}`} disabled={d < 0 ? valor <= min : valor >= max} onClick={() => onCambio(Math.min(max, Math.max(min, valor + d)))} style={{ flexShrink: 0, width: 44, height: 44, padding: 0, borderRadius: 15, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", fontSize: 22, fontWeight: 600, lineHeight: 1, cursor: "pointer", opacity: (d < 0 ? valor <= min : valor >= max) ? .4 : 1 }}>{s}</button>;
  return <Fila t={t} sub={sub}><span style={{ display: "flex", alignItems: "center", gap: 4 }}>{b(-1, "Quitar", "−")}<b aria-live="polite" style={{ minWidth: 36, textAlign: "center", fontSize: 19, fontVariantNumeric: "tabular-nums" }}>{valor}</b>{b(1, "Añadir", "+")}</span></Fila>;
}

// Fila que se despliega y enseña su contenido debajo
export function Plegable({ ico, t, sub, valor, children, abierto = false }) {
  const [on, setOn] = useState(abierto);
  return (
    <div className="aj-fila-caja">
      <button type="button" className="aj-fila" aria-expanded={on} onClick={() => setOn(!on)} style={{ ...fila, border: "none", background: "transparent", cursor: "pointer" }}>
        {ico && <span className="aj-ico">{ico}</span>}<Textos t={t} sub={sub} />
        {valor != null && <b style={{ flexShrink: 0, fontWeight: 680, fontVariantNumeric: "tabular-nums" }}>{valor}</b>}<Chev abajo girado={on} />
      </button>
      {on && <div className="tx-vista" style={{ padding: "4px 16px 16px" }}>{children}</div>}
    </div>
  );
}

// Barra de pestañas de vidrio: se queda arriba al bajar y la pastilla se desliza hasta la elegida
export function Pestanas({ items, valor, onCambio, label }) {
  const i = Math.max(0, items.findIndex(x => x[0] === valor));
  const teclas = (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); const n = (i + d + items.length) % items.length; onCambio(items[n][0]); e.currentTarget.children[n + 1]?.focus(); };
  return (
    <div role="tablist" aria-label={label} onKeyDown={teclas} style={{ ...PESTANAS, gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      <span aria-hidden="true" className="aj-pastilla" style={{ ...PESTANA_ACTIVA, width: `calc((100% - 8px) / ${items.length})`, transform: `translateX(${i * 100}%)` }} />
      {items.map(([k, t]) => { const on = k === items[i][0]; return <button key={k} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onCambio(k)} className="aj-pestana" style={{ position: "relative", minHeight: 44, padding: items.length > 4 ? "0 2px" : "0 4px", border: "none", background: "transparent", borderRadius: 18, fontWeight: on ? 680 : 600, fontSize: items.length > 4 ? 13.5 : 14.5, color: on ? "var(--text)" : "var(--muted)", ...corta }}>{t}</button>; })}
    </div>
  );
}

// Chips para elegir barra
export function ElegirBarra({ barras, valor, onElegir, children }) {
  return (
    <div className="aj-chips" role="group" aria-label="Barra">
      {barras.map(b => { const on = b.id === valor; return <button key={b.id} type="button" aria-pressed={on} onClick={() => onElegir(b.id)} style={{ flexShrink: 0, minHeight: 44, padding: "0 18px", borderRadius: 22, border: "1px solid var(--line)", background: on ? "var(--text)" : "var(--surface2)", color: on ? "var(--bg)" : "var(--text)", fontWeight: 640, fontSize: 14.5, maxWidth: 220, ...corta }}>{b.name}</button>; })}
      {children}
    </div>
  );
}

// Pocas opciones, una elegida (tamaños, ancho del papel)
export function Opciones({ t, sub, valor, onCambio, items, disabled }) {
  return (
    <div style={{ padding: "12px 16px 14px", opacity: disabled ? .5 : 1 }}>
      {t && <div style={{ fontWeight: 640, fontSize: 15.5 }}>{t}</div>}
      {sub && <div style={{ ...chico, marginTop: 1 }}>{sub}</div>}
      <div role="group" aria-label={t || undefined} style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))`, gap: 4, padding: 4, marginTop: 10, borderRadius: 18, background: "var(--surface2)", border: "1px solid var(--line)" }}>
        {items.map(([k, l]) => { const on = k === valor; return <button key={k} type="button" disabled={disabled} aria-pressed={on} onClick={() => onCambio(k)} style={{ minHeight: 44, padding: "0 4px", border: "none", borderRadius: 14, background: on ? "var(--activo)" : "transparent", boxShadow: on ? "var(--sombra)" : "none", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 680 : 600, fontSize: 14.5 }}>{l}</button>; })}
      </div>
    </div>
  );
}

// Una pregunta con respuestas grandes: se toca una y queda marcada. Con «archivo», la respuesta abre el selector de imágenes.
export function Respuestas({ label, items, valor, onElegir, columnas = 1, compacto }) {
  return (
    <div role="group" aria-label={label} style={{ display: "grid", gridTemplateColumns: `repeat(${columnas}, minmax(0,1fr))`, gap: 10, marginBottom: 16 }}>
      {items.map(({ k, t, sub, archivo }) => { const on = k === valor; const El = archivo ? "label" : "button"; return (
        <El key={k} {...(archivo ? {} : { type: "button", "aria-pressed": on, onClick: () => onElegir(k) })}
          style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, minHeight: 60, padding: compacto ? "8px 4px" : "10px 14px", boxSizing: "border-box", borderRadius: 18, border: "1px solid var(--line)", background: on ? "color-mix(in srgb, var(--accent) 14%, var(--surface))" : "var(--surface)", boxShadow: on ? "0 0 0 2px var(--accent) inset" : "var(--sombra)", color: "var(--text)", textAlign: compacto ? "center" : "left", cursor: "pointer" }}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontWeight: 680, fontSize: 15.5 }}>{t}</span>{sub && <span style={{ ...chico, display: "block", marginTop: 1 }}>{sub}</span>}</span>
          {!compacto && <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, boxSizing: "border-box", borderRadius: 22, display: "grid", placeItems: "center", border: on ? "none" : "2px solid var(--line)", background: on ? "var(--accent)" : "transparent", color: "#fff" }}>{on && <Marca />}</span>}
          {archivo && <input type="file" aria-label={t} accept="image/png,image/jpeg,image/gif,image/webp" onChange={archivo} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 16 }} />}
        </El>); })}
    </div>
  );
}
const Marca = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

// Números de los pasos: el actual en naranja, los ya vistos con su marca. Se puede tocar cualquiera.
export function Pasos({ nombres, paso, vistos, onIr }) {
  return (
    <nav aria-label="Pasos" style={{ display: "grid", gridTemplateColumns: `repeat(${nombres.length}, minmax(0,1fr))` }}>
      {nombres.map((n, i) => { const on = i === paso, hecho = !on && i < vistos; return (
        <button key={n} type="button" aria-current={on ? "step" : undefined} aria-label={`Paso ${i + 1}: ${n}`} onClick={() => onIr(i)} style={{ minHeight: 50, minWidth: 0, padding: 0, background: "transparent", border: "none", display: "grid", justifyItems: "center", alignContent: "center", gap: 3, color: on ? "var(--text)" : "var(--muted)" }}>
          <span style={{ width: 24, height: 24, borderRadius: 24, display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700, background: on ? "var(--accent)" : "var(--surface2)", color: on ? "#fff" : hecho ? "var(--green)" : "var(--muted)" }}>{hecho ? <Marca /> : i + 1}</span>
          <span style={{ fontSize: 12, fontWeight: on ? 680 : 600, maxWidth: "100%", ...corta }}>{n}</span>
        </button>); })}
    </nav>
  );
}

// Enseña algo de tamaño fijo (un ticket) reducido para que quepa entero en el hueco, sin agrandarlo nunca más de «max»
export function Encajado({ alto, max = 1, children }) {
  const caja = useRef(null), dentro = useRef(null);
  const [m, setM] = useState({ e: max, w: 0, h: 0 });
  useLayoutEffect(() => {
    const medir = () => {
      const w = dentro.current?.offsetWidth, h = dentro.current?.offsetHeight, W = caja.current?.clientWidth;
      if (!w || !h || !W) return;
      const e = Math.min(max, W / w, alto / h);
      setM(a => Math.abs(a.e - e) < .002 && a.w === w && a.h === h ? a : { e, w, h });
    };
    medir();
    const o = new ResizeObserver(medir); o.observe(caja.current); o.observe(dentro.current);
    return () => o.disconnect();
  }, [alto, max]);
  return (
    <div ref={caja} style={{ width: "100%", height: alto, display: "grid", placeItems: "center", overflow: "hidden" }}>
      <div style={{ width: m.w * m.e, height: m.h * m.e, overflow: "hidden" }}><div ref={dentro} style={{ width: "max-content", transform: `scale(${m.e})`, transformOrigin: "0 0" }}>{children}</div></div>
    </div>
  );
}

// Ventas por hora: la altura se calcula en píxeles para que cada columna mida lo que le toca
export function PorHoras({ horas }) {
  const max = Math.max(1, ...horas.map(h => h.n)), ALTO = 120;
  return (
    <div role="img" aria-label={"Tickets por hora: " + horas.map(h => `${h.h} h, ${h.n}`).join("; ")} style={{ display: "flex", alignItems: "flex-end", gap: 6, padding: "14px 16px 12px" }}>
      {horas.map(h => (
        <div key={h.k ?? h.h} style={{ flex: 1, minWidth: 0, maxWidth: 72, textAlign: "center", fontSize: 12, color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>
          <b style={{ color: "var(--text)", fontWeight: 640 }}>{h.n || ""}</b>
          <div style={{ height: Math.max(3, Math.round(h.n / max * ALTO)), margin: "4px 0 6px", background: h.n ? "var(--accent)" : "var(--line)", borderRadius: "8px 8px 3px 3px" }} />
          {h.h}{horas.length > 9 ? "" : " h"}
        </div>))}
    </div>
  );
}

export function BarraCantidad({ t, detalle, pct, color = "var(--accent)" }) {
  return (
    <div style={{ padding: "10px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14.5, marginBottom: 7 }}><span style={{ fontWeight: 640, minWidth: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>{t}</span><span style={{ color: "var(--muted)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{detalle}</span></div>
      <div style={{ height: 7, borderRadius: 7, background: "var(--line)", overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.max(1, pct)}%`, borderRadius: 7, background: color }} /></div>
    </div>
  );
}

export function Vacio({ ico, t, sub, children }) {
  return (
    <div style={{ ...tarjeta, padding: "36px 24px", textAlign: "center" }}>
      {ico && <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: 20, display: "grid", placeItems: "center", color: "var(--accent)", background: "color-mix(in srgb, var(--accent) 14%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)" }}>{ico}</div>}
      <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-.02em" }}>{t}</div>
      {sub && <p style={{ ...chico, fontSize: 14.5, margin: "6px auto 0", maxWidth: 380 }}>{sub}</p>}
      {children && <div style={{ maxWidth: 320, margin: "20px auto 0" }}>{children}</div>}
    </div>
  );
}

// Al cambiar de pestaña o de apartado, la pantalla empieza por arriba
export const subirDesde = (el) => { const c = el?.closest("[data-scroll]"); if (c) c.scrollTop = 0; };
