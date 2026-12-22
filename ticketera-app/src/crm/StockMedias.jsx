// ===================== CRM · STOCK · MEDIAS DE LA NOCHE =====================
// Con lo consumido según el recuento: botellas y copas, refresco y hielo que tocan, y lo que se ha podido vender.
// Sirve sobre todo para las fiestas sin tickets: son cifras orientativas, con las medidas y los precios que se pongan aquí.
import React, { useMemo, useState } from "react";
import { money, parseImporte, C, Icon, Seg, Head, Sheet, Field, MoneyInput } from "./ui";
import { num, uniTxt, mediasNoche, posibleVenta, COPA, SACO_HIELO_KG } from "./stockModelo";

export const Dato = ({ l, v, c, sub }) => <div style={{ padding: "9px 11px", borderRadius: 12, background: "var(--surface2)", border: "1px solid var(--line)", minWidth: 0 }}><div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 800, textTransform: "uppercase", letterSpacing: .8 }}>{l}</div><div style={{ fontWeight: 900, fontSize: 17, marginTop: 2, color: c || "var(--text)", whiteSpace: "nowrap" }}>{v}</div>{sub && <div style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</div>}</div>;

const n0 = (v) => num(v, 0), n1 = (v) => num(v, 1);
const eur0 = (v) => `${num(v, 0)} €`;
// Medidas y precios de esta fiesta; si aún no se han puesto, los últimos que se guardaron
export const mediaCfg = (cfg, evId) => { const g = cfg.mediaEv?.[evId] || cfg.media || {}; return { medidas: { ...COPA, ...(g.medidas || {}) }, precios: g.precios || {} }; };

const NOMBRES_NO_BARRA = /taquilla|entrada|puerta|ropero|guardarropa|parking/i;
const grande = (isMobile) => ({ fontSize: isMobile ? 34 : 42, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05 });
const nota = { fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, marginTop: 10 };

export function MediasNoche({ ev, filas, coste, conIva = true, cfg, ajustes, onGuardarAjustes, cajas = [], busy, run, isMobile }) {
  const [editar, setEditar] = useState(null);   // "medidas" | "precios"
  const { medidas, precios } = mediaCfg(cfg, ev.id);
  const M = useMemo(() => mediasNoche(filas, medidas), [filas, JSON.stringify(medidas)]);
  const V = posibleVenta(M, filas, precios, coste);
  if (!(M.botellas > 0) && !M.sinContar.length && !V.lineas.length) return null;
  const guardar = async (v) => {
    const nuevo = { medidas, precios, ...v }, st = ajustes?.stock || {};
    const ok = await run(() => onGuardarAjustes({ ...ajustes, stock: { ...st, media: nuevo, mediaEv: { ...(st.mediaEv || {}), [ev.id]: nuevo } } }), "Guardado: cuentas al día");
    if (ok) setEditar(null);
  };
  const que = (t) => t.como === "chupito" ? (t.uds === 1 ? "chupito" : "chupitos") : t.como === "vino" ? (t.uds === 1 ? "copa de vino" : "copas de vino") : (t.uds === 1 ? "copa" : "copas");
  const R = M.refresco, H = M.hielo;
  const barras = cajas.filter(c => !NOMBRES_NO_BARRA.test(c.nombre || ""));
  const cobrado = barras.reduce((t, c) => t + c.recaudado, 0);
  const dif = V.venta ? cobrado - V.venta.media : 0;
  return (<>
    <section style={C.panel}>
      <Head i="glass" c="#a855f7" t="Alcohol consumido" sub="Botellas exactas según el recuento; las copas son una cifra orientativa." />
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <span style={grande(isMobile)}>{num(M.botellas)}</span>
        <span style={{ fontSize: 16, fontWeight: 800 }}>{M.botellas === 1 ? "botella" : "botellas"} de alcohol</span>
        <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700 }}>{n1(M.ml / 1000)} L</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,minmax(0,1fr))", gap: 8, marginTop: 12 }}>
        {M.mlCopas > 0 && <Dato l="Copas" v={`≈ ${n0(M.copas)}`} c="var(--accent)" sub={`entre ${n0(M.copasMin)} y ${n0(M.copasMax)}`} />}
        {M.mlChupitos > 0 && <Dato l="Chupitos" v={`≈ ${n0(M.chupitos)}`} sub={`entre ${n0(M.chupitosMin)} y ${n0(M.chupitosMax)}`} />}
        {M.mlVino > 0 && <Dato l="Copas de vino" v={`≈ ${n0(M.vinos)}`} />}
      </div>
      {M.tipos.length > 0 && <div style={{ marginTop: 10 }}>
        {M.tipos.map(t => (
          <div key={t.k} style={{ ...C.row, gap: 10, fontSize: 14 }}>
            <span style={{ fontWeight: 700, minWidth: 0 }}>{t.t}</span>
            <span style={{ textAlign: "right", flexShrink: 0 }}><b>{num(t.botellas)} {t.botellas === 1 ? "botella" : "botellas"}</b><span style={{ color: "var(--muted)", fontWeight: 600 }}> · ≈ {n0(t.uds)} {que(t)}</span></span>
          </div>))}
      </div>}
      {M.rotas > 0 && <div style={nota}>{num(M.rotas)} {M.rotas === 1 ? "botella rota" : "botellas rotas"} (merma): {M.rotas === 1 ? "cuenta" : "cuentan"} como consumo, pero no como copas.</div>}
      {M.sinContar.length > 0 && <div style={{ fontSize: 12.5, color: "var(--amber)", fontWeight: 700, marginTop: 8 }}>Sin contar (no entran en la cuenta): {M.sinContar.map(a => a.nombre).join(", ")}</div>}
      {M.negativos.length > 0 && <div style={{ fontSize: 12.5, color: "var(--red)", fontWeight: 700, marginTop: 6 }}>Quedan más de los que entraron (revisa el recuento): {M.negativos.map(a => a.nombre).join(", ")}</div>}
    </section>

    {M.copas > 0 && <section style={C.panel}>
      <Head i="soda" c="#0ea5e9" t="Refresco y hielo para esas copas" sub={`Lo que se debería haber gastado con ≈ ${n0(M.copas)} copas.`} />
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
        <div style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 14, minWidth: 0 }}>
          <div style={C.label}>Refresco</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}><span style={grande(isMobile)}>≈ {n0(R.litros)} L</span><span style={{ fontSize: 13, color: "var(--muted)" }}>entre {n0(R.min)} y {n0(R.max)}</span></div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>Son {n0(Math.ceil(R.litros * 1000 / 200))} botellines de 200 ml o {n0(Math.ceil(R.litros / 2))} botellas de 2 L.</div>
          <div style={{ ...C.row, marginTop: 8, fontSize: 14 }}><span style={{ fontWeight: 700 }}>Gastado según el recuento{filas.some(f => f.a.familia === "energetica" && f.consumo > 0) && <span style={{ fontWeight: 500, color: "var(--muted)" }}> (con energéticas)</span>}</span><b style={{ flexShrink: 0 }}>{R.real == null ? "Sin datos" : `${n1(R.real)} L`}</b></div>
          {R.veredicto && <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.45, fontWeight: 700, color: R.veredicto === "cuadra" ? "var(--green)" : "var(--amber)" }}>
            <Icon n={R.veredicto === "cuadra" ? "check" : "alert"} s={16} w={2.4} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{R.veredicto === "cuadra" ? "Cuadra con las copas." : R.veredicto === "menos" ? `Se ha gastado menos refresco del normal: da para unas ${n0(R.copas)} copas. Puede ser por copas muy cargadas de alcohol, copas solas o refrescos sin apuntar.` : `Se ha gastado más refresco del normal: da para unas ${n0(R.copas)} copas. Puede ser por refrescos servidos solos o copas cortas de alcohol.`}</span></div>}
          {!R.veredicto && <div style={{ fontSize: 12.5, color: "var(--amber)", fontWeight: 700 }}>{!R.hay ? "No hay refrescos en el stock de esta fiesta: no se puede comparar." : R.sinContar.length ? `Falta contar: ${R.sinContar.map(a => a.nombre).join(", ")}.` : "Se compara cuando todo el alcohol esté contado."}</div>}
        </div>
        <div style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 14, minWidth: 0 }}>
          <div style={C.label}>Hielo</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}><span style={grande(isMobile)}>≈ {n0(H.compra)} kg</span><span style={{ fontSize: 13, color: "var(--muted)" }}>{n0(H.sacos)} {H.sacos === 1 ? "saco" : "sacos"} de {SACO_HIELO_KG} kg</span></div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>{n0(H.cubitos)} hielos en los vasos ({n1(H.kg)} kg) más un 25 % que se derrite en las cubiteras.</div>
          {H.apuntado.map(x => <div key={x.a.id} style={{ ...C.row, marginTop: 8, fontSize: 14 }}><span style={{ fontWeight: 700 }}>Gastado según el recuento</span><b style={{ flexShrink: 0 }}>{num(x.q)} {/saco/i.test(x.a.nombre) ? (x.q === 1 ? "saco" : "sacos") : uniTxt(x.a.unidad, x.q)}</b></div>)}
        </div>
      </div>
      <div style={nota}>Copa normal de discoteca o festival: <b style={{ color: "var(--text)" }}>{medidas.copaMl} ml de alcohol, {medidas.refrescoMl} ml de refresco y {medidas.hielos} hielos</b>. Los chupitos no llevan refresco ni hielo.</div>
      <button onClick={() => setEditar("medidas")} style={{ ...C.btnSm, minHeight: 44, marginTop: 10 }}><Icon n="edit" s={14} />Cambiar las medidas de la copa</button>
    </section>}

    {V.lineas.length > 0 && <section style={{ ...C.panel, ...(V.venta ? { borderColor: "color-mix(in srgb, var(--green) 45%, var(--line))" } : {}) }}>
      <Head i="cash" c="var(--green)" t="Lo que se ha podido ganar" sub="Para las noches sin tickets: la bebida consumida × tus precios de venta. Orientativo." />
      {!V.venta ? <>
        <div style={{ fontSize: 14, lineHeight: 1.5 }}>Pon a cuánto vendes la copa{V.lineas.some(l => l.k === "chupito") ? ", el chupito" : ""}{V.lineas.length > 1 ? "…" : ""} y verás cuánto se ha podido vender y ganar esta noche.</div>
        <button onClick={() => setEditar("precios")} style={{ ...C.btnPrimary, marginTop: 12, minHeight: 50, width: isMobile ? "100%" : "auto" }}><Icon n="cash" s={17} />Poner los precios de venta</button>
      </> : <>
        <div style={C.label}>Ventas posibles</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}><span style={grande(isMobile)}>≈ {eur0(V.venta.media)}</span><span style={{ fontSize: 13, color: "var(--muted)" }}>entre {eur0(V.venta.min)} y {eur0(V.venta.max)}</span></div>
        <div style={{ marginTop: 10 }}>
          {V.lineas.map(l => (
            <div key={l.k} style={{ ...C.row, gap: 10, fontSize: 14 }}>
              <span style={{ minWidth: 0 }}><b>≈ {n0(l.uds)}</b> {l.t.toLowerCase()}{l.precio != null && <span style={{ color: "var(--muted)" }}> × {money(l.precio)}</span>}</span>
              {l.total ? <b style={{ flexShrink: 0 }}>{eur0(l.total[0])}</b> : <button onClick={() => setEditar("precios")} style={{ ...C.btnSm, minHeight: 44, color: "var(--amber)", flexShrink: 0 }}>Poner precio</button>}
            </div>))}
          <div style={{ ...C.row, gap: 10, fontSize: 14 }}><span>Lo que cuesta la bebida consumida<span style={{ color: "var(--muted)" }}> ({conIva ? "con IVA" : "sin IVA"})</span></span><b style={{ flexShrink: 0, color: "var(--red)" }}>−{eur0(V.coste)}</b></div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "12px 0 0", borderTop: "2px solid var(--text)", marginTop: 4, fontWeight: 900, fontSize: 17 }}><span>Posible ganancia de barra</span><span style={{ flexShrink: 0, color: V.queda.media >= 0 ? "var(--green)" : "var(--red)" }}>≈ {eur0(V.queda.media)}</span></div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "right" }}>entre {eur0(V.queda.min)} y {eur0(V.queda.max)}</div>
        </div>
        {barras.length > 0 && <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "var(--surface2)", border: "1px solid var(--line)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14 }}><span style={{ fontWeight: 700 }}>Cobrado en las cajas sin tickets</span><b style={{ flexShrink: 0 }}>{money(cobrado)}</b></div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{barras.map(c => c.nombre).join(", ")} (cajas cerradas)</div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, color: cobrado < V.venta.min ? "var(--amber)" : "var(--green)" }}>{cobrado < V.venta.min ? `Hay ${eur0(-dif)} menos de lo que saldría por la bebida. Mira si faltan cajas por cerrar, invitaciones o copas muy cargadas.` : cobrado > V.venta.max ? `Hay ${eur0(dif)} más de lo que saldría por la bebida.` : "Cuadra con la bebida consumida."}</div>
        </div>}
        <button onClick={() => setEditar("precios")} style={{ ...C.btnSm, minHeight: 44, marginTop: 12 }}><Icon n="edit" s={14} />Cambiar los precios de venta</button>
        <div style={nota}>Precios de venta con IVA. Falta restar personal, artistas y demás gastos. No cuentan las botellas rotas ni el consumo interno; si has invitado a copas, apúntalas como «Consumo interno» para que no sumen. Los refrescos y energéticas servidos solos no se incluyen.</div>
      </>}
    </section>}

    {editar === "medidas" && <MedidasSheet medidas={medidas} busy={busy} onClose={() => setEditar(null)} onSave={(m) => guardar({ medidas: m })} />}
    {editar === "precios" && <PreciosSheet lineas={V.lineas} precios={precios} busy={busy} onClose={() => setEditar(null)} onSave={(p) => guardar({ precios: { ...precios, ...p } })} />}
  </>);
}

function MedidasSheet({ medidas, busy, onClose, onSave }) {
  const [m, setM] = useState(medidas);
  const fila = (l, k, vals, t) => <Field l={l}><Seg full size="sm" valor={String(m[k])} onChange={(v) => setM(x => ({ ...x, [k]: Number(v) }))} opciones={vals.map(v => ({ k: String(v), t: t(v) }))} /></Field>;
  const ml = (v) => `${v} ml`;
  return (
    <Sheet title="Medidas de la copa" onClose={onClose} footer={<button disabled={busy} onClick={() => onSave(m)} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16 }}>{busy ? "Guardando…" : "Guardar"}</button>}>
      <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Valen para esta fiesta y serán las de partida en la siguiente. Solo cambian las cifras orientativas, nunca el stock ni lo que se paga.</div>
      {fila("Alcohol por copa", "copaMl", [40, 50, 60, 70, 80], ml)}
      {fila("Refresco por copa", "refrescoMl", [150, 200, 237, 250], ml)}
      {fila("Hielos por copa", "hielos", [1, 2, 3, 4], (v) => String(v))}
      {fila("Tamaño del hielo", "hieloG", [25, 40, 60], (v) => ({ 25: "Pequeño", 40: "Normal", 60: "Grande" })[v])}
      {fila("Alcohol por chupito", "chupitoMl", [25, 30, 35, 40], ml)}
    </Sheet>
  );
}

function PreciosSheet({ lineas, precios, busy, onClose, onSave }) {
  const [p, setP] = useState(() => Object.fromEntries(lineas.map(l => [l.k, precios[l.k] != null ? String(precios[l.k]).replace(".", ",") : ""])));
  const uno = { copa: "Copa", chupito: "Chupito", vino: "Copa de vino", cerveza: "Cerveza", agua: "Agua" };
  const guardar = () => onSave(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === "" ? null : parseImporte(v)])));
  return (
    <Sheet title="Precios de venta" onClose={onClose} footer={<button disabled={busy} onClick={guardar} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16 }}>{busy ? "Guardando…" : "Guardar"}</button>}>
      <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>A cuánto lo vendes en barra, con IVA. Si hay varios precios, pon el más habitual o la media. Se quedan guardados para la próxima fiesta.</div>
      {lineas.map(l => <Field key={l.k} l={uno[l.k]}><MoneyInput value={p[l.k]} onChange={(v) => setP(x => ({ ...x, [l.k]: v }))} placeholder="0,00" /></Field>)}
    </Sheet>
  );
}
