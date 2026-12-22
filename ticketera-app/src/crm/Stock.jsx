// ===================== CRM · STOCK (fase 1) =====================
// Pasos del evento: Catálogo → Entradas → Recetas → Recuento final → Resultado.
// Lo vendido sale del TPV (solo lectura). Los movimientos no se borran: se anulan.
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as crm from "./crmdb";
import { money, r2, parseImporte, fechaCorta, useIsMobile, C, Icon, Tile, Badge, Seg, Head, Sheet, Field, IconGrid, MoneyInput } from "./ui";
import { Vacio, Switch } from "./Ingresos";
import { repartoSobrante, FAMILIAS, famInfo, UNIDADES, uniTxt, TIPOS_MOV, tipoInfo, claseMov, agruparPorBebida, ordenarPorBebida, buscaArticulo, compararArticulos, bebidaExistente, mediasNoche, entreLlenasYVacias, POR_VACIOS, entradasNoche, stockCfg, num, medidaTxt, cantTxt, factor, formato, materialDe, FORMATOS_TIPICOS, sugerirReceta, recetaTxt, calcularStock, CATALOGO_MONTEAGUDO, cuentasPedido, mezclaDe, normalizarMezcla, recomendarMezcla, botellasPorMezcla, costeMlMezcla, propuestaDevolucion, consumoPorArticulo } from "./stockModelo";
import { SubirFactura, Documentos, Sobrante, Almacen, TraerAlmacen, useAlmacen, CuentasPedido } from "./StockDocs";
import { CatalogoNoche, PegarStock, PegarNoche, Accion, PrecioNoche, BebidasRepetidas } from "./StockNoche";
import { articulosNoche } from "./stockNoche";
import { MediasNoche, Dato, mediaCfg, nombreGrupo } from "./StockMedias";

const QUIEN = "Admin";
const horaMov = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); };
const SUB_TIPO = { entrada: "Llega mercancía", reposicion: "Metéis más bebida en las barras durante la noche (almacén, otra barra…)", devolucion: "Vuelve al proveedor", merma: "Rotura o derrame", interno: "Personal, artistas" };
const ESTADO_FAM = {
  cuadra: { t: "Cuadra", c: "var(--green)", i: "check" },
  falta: { t: "Revisar", c: "var(--amber)", i: "alert" },
  sobra: { t: "Sale de más", c: "#3b82f6", i: "alert" },
  pendiente: { t: "Sin recuento", c: "var(--muted)", i: "clock" },
  sinreceta: { t: "Ningún producto lo descuenta", c: "var(--muted)", i: "dots" },
  incompleto: { t: "Faltan por contar", c: "var(--amber)", i: "clipboard" },
  info: { t: "Saldo aparte", c: "var(--muted)", i: "crate" },
};
const NIVEL = { alta: { t: "Fiabilidad alta", c: "var(--green)" }, media: { t: "Fiabilidad media", c: "var(--amber)" }, baja: { t: "Fiabilidad baja", c: "var(--red)" } };

export function Stock({ ev, events = [], sales, ajustes, onGuardarAjustes, onRecargarCRM, flash, cajas = [] }) {
  const isMobile = useIsMobile();
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [vista, setVista] = useState("resumen");
  const cargar = async () => { setError(null); try { setD(await crm.loadStock(ev.id)); } catch (e) { setError(navigator.onLine ? "No se han podido cargar los datos de stock." : "El stock necesita conexión a internet."); } };
  useEffect(() => { setD(null); setVista("resumen"); cargar(); }, [ev.id]);
  const run = async (fn, okMsg) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); if (okMsg) flash(okMsg); await cargar(); return true; }
    catch (e) { flash(navigator.onLine ? (e?.message && e.message.length < 80 ? e.message : "No se ha podido guardar") : "Sin conexión: no se ha guardado", "warn"); return false; }
    finally { setBusy(false); }
  };
  const cfg = stockCfg(ajustes);
  // «La pone la sala»: cada fiesta tiene sus precios (catálogo de la noche); el precio guardado en el artículo no se usa
  const salaPre = cfg.sala?.[ev.id]?.on ? cfg.sala[ev.id] : null;
  const precioFijo = useMemo(() => salaPre ? Object.fromEntries(Object.entries(salaPre.precios || {}).filter(([, v]) => v?.precio != null).map(([k, v]) => [k, v.precio])) : null, [salaPre]);
  const S = useMemo(() => d ? calcularStock({ ev, sales, articulos: precioFijo ? d.articulos.map(a => ({ ...a, coste: precioFijo[a.id] ?? null })) : d.articulos, movimientos: d.movimientos, recetas: d.recetas, conteo: d.conteo, lineas: d.lineas, cfg }) : null, [d, ev, sales, ajustes, precioFijo]);
  const { alm, cargar: recargarAlm } = useAlmacen(d);
  // «La pone la sala»: la bebida la aporta la discoteca o el proveedor y se paga solo lo consumido (se elige por evento)
  const salaCfg = cfg.sala?.[ev.id] || null;
  const sala = salaCfg?.on ? salaCfg : null;
  const guardarSala = (v) => onGuardarAjustes({ ...ajustes, stock: { ...cfg, sala: { ...(cfg.sala || {}), [ev.id]: { ...(salaCfg || {}), ...v } } } });
  const Cn = useMemo(() => {
    if (!d || !sala) return null;
    // IVA de cada artículo según sus facturas o albaranes de este evento (si no, el habitual de su familia)
    const ivaDe = {};
    d.documentos.filter(x => x.estado !== "anulado").forEach(x => (x.lineas || []).forEach(l => { if (l.articuloId && l.iva != null && ivaDe[l.articuloId] == null) ivaDe[l.articuloId] = Number(l.iva); }));
    return consumoPorArticulo({ articulos: d.articulos, movimientos: d.movimientos, lineas: d.lineas, ivaDe, precioFijo: precioFijo || {} });
  }, [d, sala, precioFijo]);

  if (error) return <div style={{ ...C.panel, borderColor: "var(--amber)", color: "var(--amber)", fontWeight: 700, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n="alert" s={18} />{error}</span><button onClick={cargar} style={C.ghost}>Reintentar</button></div>;
  if (!d || !S) return <div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Cargando stock…</div>;

  const props = { ev, events, d, S, cfg, busy, run, isMobile, ir: setVista, ajustes, onGuardarAjustes, alm, recargarAlm, onRecargarCRM, sala, guardarSala, Cn, cajas };
  const titulo = { entradas: [sala ? "Stock inicial" : "Entradas y salidas", "plus"], recetas: ["Recetas", "glass"], recuento: ["Recuento final", "clipboard"], catalogo: ["Catálogo", "box"], sobrante: ["Qué hacer con lo que sobra", "truck"], almacen: ["Almacén general", "box"], consumido: ["Lo consumido", "receipt"], noche: ["Catálogo de la noche", "box"] }[vista];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {vista !== "resumen" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setVista("resumen")} style={C.btnGhost} aria-label="Volver al resumen"><Icon n="right" s={16} style={{ transform: "rotate(180deg)" }} />{isMobile ? "" : "Resumen"}</button>
          <Tile n={titulo[1]} s={36} /><b style={{ fontSize: 19 }}>{titulo[0]}</b>
        </div>
      )}
      {vista === "resumen" && <Resumen {...props} />}
      {vista === "entradas" && <Entradas {...props} />}
      {vista === "recetas" && <Recetas {...props} />}
      {vista === "recuento" && <Recuento {...props} />}
      {vista === "catalogo" && <Catalogo {...props} />}
      {vista === "sobrante" && <Sobrante {...props} />}
      {vista === "almacen" && <Almacen {...props} />}
      {vista === "consumido" && <Consumido {...props} />}
      {vista === "noche" && <CatalogoNoche {...props} />}
    </div>
  );
}

/* ===================== RESUMEN ===================== */
function Resumen({ ev, d, S, cfg, isMobile, ir, alm, sala, guardarSala, Cn, busy, run, ajustes, onGuardarAjustes, cajas }) {
  // Medias de la noche: si la bebida la compras tú salen aquí enteras; si la pone la sala, el detalle está en «Lo consumido»
  const consumo = useMemo(() => d.conteo ? (Cn || consumoPorArticulo({ articulos: d.articulos, movimientos: d.movimientos, lineas: d.lineas })) : null, [d, Cn]);
  const M = consumo && sala ? mediasNoche(consumo.filas, mediaCfg(cfg, ev.id).medidas) : null;
  const F = S.fiabilidad;
  const activos = d.articulos.filter(a => a.activo);
  const enRecuento = S.enJuego.filter(f => (f.entrada - f.devolucion) > 0);
  const contados = d.lineas.length;
  const prodVendidos = S.productos.filter(p => p.vendidas + p.invitaciones > 0);
  const prodOk = prodVendidos.filter(p => p.estado === "confirmada" || p.estado === "nogasta").length;
  const hayVentas = prodVendidos.length > 0;
  let pasos = [
    { k: "catalogo", i: "box", t: "Catálogo", sub: activos.length ? `${activos.length} artículos` : "Sin artículos", hecho: activos.length > 0 },
    { k: "entradas", i: "plus", t: "Entradas", sub: S.nMovs ? `${S.nMovs} apuntes · ${money(S.valorEntrada)}` : "Apunta lo que llega", hecho: S.nMovs > 0 },
    { k: "recetas", i: "glass", t: "Recetas", sub: prodVendidos.length ? `${prodOk} de ${prodVendidos.length} confirmadas` : `${S.productos.length} productos del TPV`, hecho: prodVendidos.length > 0 ? prodOk === prodVendidos.length : S.productos.length > 0 && S.productos.every(p => p.estado === "confirmada" || p.estado === "nogasta") },
    { k: "recuento", i: "clipboard", t: "Recuento final", sub: F.sellado ? (S.incompletas.length ? "Sellado · con artículos sin contar" : "Sellado") : d.conteo ? `${contados} de ${enRecuento.length} contados` : "Al cerrar el evento", hecho: F.sellado },
    (() => { const pend = F.sellado ? repartoSobrante({ articulos: d.articulos, lineas: d.lineas, movimientos: d.movimientos }).filter(p => p.pendiente > 0).length : null;
      return { k: "sobrante", i: "truck", t: "Lo que sobra", sub: !F.sellado ? "Después del recuento" : pend ? `${pend} por devolver o guardar` : "Todo decidido", hecho: F.sellado && pend === 0 }; })(),
  ];
  // La pone la sala: stock inicial → recuento → lo consumido (lo que sobra se queda en la sala; recetas solo si se vendió con el TPV)
  const aPagar = Cn ? (sala.conIva === false ? Cn.base : Cn.conIva) : 0;
  const enGastos = !!(sala && F.sellado && sala.pasado != null && Math.abs(sala.pasado - aPagar) < 0.005);
  const noche = sala ? articulosNoche({ articulos: d.articulos, movimientos: d.movimientos, precios: sala.precios || {} }) : [];
  const nocheSinPrecio = noche.filter(a => sala?.precios?.[a.id]?.precio == null && !d.movimientos.some(m => m.articuloId === a.id && m.costeUnidad != null)).length;
  if (sala) pasos = [{ k: "noche", i: "box", t: "Catálogo de la noche", sub: noche.length ? (nocheSinPrecio ? `${noche.length} productos · ${nocheSinPrecio} sin precio` : `${noche.length} productos con precio`) : "Pega el stock y pon precios", hecho: noche.length > 0 && nocheSinPrecio === 0 },
    { ...pasos[1], t: "Stock inicial", sub: S.nMovs ? `${S.nMovs} apuntes · ${money(S.valorEntrada)}` : "Pegado, albarán o reposiciones" }, ...(hayVentas ? [pasos[2]] : []), pasos[3],
    { k: "consumido", i: "receipt", t: "Lo consumido", sub: !d.conteo ? "Después del recuento" : enGastos ? `En Gastos · ${money(aPagar)}` : `${money(aPagar)} a pagar`, hecho: enGastos }];
  const siguiente = pasos.find(p => !p.hecho)?.k;
  const sellado = F.sellado;
  const fams = S.familias.filter(f => !f.noAudita);
  const envases = S.familias.find(f => f.noAudita);
  const nv = NIVEL[F.nivel];
  return (<>
    <section style={{ ...C.panel, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: 12 }}>
      <span style={{ minWidth: 0 }}><b style={{ display: "block", fontSize: 14 }}>¿Quién pone la bebida en este evento?</b>{sala && <span style={{ fontSize: 12, color: "var(--muted)" }}>Se paga solo lo consumido</span>}</span>
      <div style={{ flex: "1 1 240px", minWidth: 0, maxWidth: 460 }}><Seg full size="sm" valor={sala ? "sala" : "yo"} onChange={(k) => { if (!busy && (k === "sala") !== !!sala) run(() => guardarSala({ on: k === "sala" }), k === "sala" ? "Se pagará solo lo consumido" : "La bebida la compras tú"); }}
        opciones={[{ k: "yo", t: "La compro yo" }, { k: "sala", t: "La pone la sala" }]} /></div>
    </section>
    <section style={{ ...C.hero, padding: isMobile ? 16 : 22 }}>
      {sala && d.conteo && Cn ? (<>
        <div style={C.label}>Bebida a pagar a la sala · {ev.name}</div>
        <div style={{ fontSize: isMobile ? 38 : 50, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4 }}>{money(aPagar)}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>{sala.conIva === false ? "Sin IVA" : "IVA incluido"} · stock inicial y reposiciones − lo que queda, producto a producto.</div>
        {!Cn.completo && <div style={{ fontSize: 13, color: "var(--amber)", fontWeight: 700, marginTop: 6 }}>{[Cn.sinContar.length && `${Cn.sinContar.length} sin contar`, Cn.sinPrecio.length && `${Cn.sinPrecio.length} sin precio`, Cn.negativos.length && `${Cn.negativos.length} contados de más`].filter(Boolean).join(" · ")}: aún no es el total definitivo.</div>}
        <button onClick={() => ir("consumido")} style={{ ...C.btnPrimary, marginTop: 12, minHeight: 48 }}><Icon n="receipt" s={16} />Ver lo consumido</button>
      </>) : sellado ? (<>
        <div style={C.label}>Resultado del stock · {ev.name}</div>
        {S.incompletas.length > 0 && S.faltaCoste <= 0.5
          ? <><div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: isMobile ? 30 : 40, fontWeight: 900, lineHeight: 1.1, marginTop: 4, color: "var(--amber)" }}><Icon n="clipboard" s={isMobile ? 28 : 36} w={2.4} />Falta terminar el recuento</div><div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>Hay artículos sin contar en {S.incompletas.map(f => f.corto.toLowerCase()).join(", ")}. Sin ellos no se puede saber si cuadra.</div></>
          : S.faltaCoste > 0.5
          ? <><div style={{ fontSize: isMobile ? 38 : 50, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4, color: "var(--amber)" }}>{money(S.faltaCoste)}</div><div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>de producto que falta y el TPV no explica, a precio de coste.{S.incompletas.length ? ` No incluye ${S.incompletas.map(f => f.corto.toLowerCase()).join(", ")}: faltan artículos por contar.` : ""}</div></>
          : <><div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: isMobile ? 34 : 44, fontWeight: 900, lineHeight: 1.05, marginTop: 4, color: "var(--green)" }}><Icon n="check" s={isMobile ? 32 : 40} w={2.6} />Todo cuadra</div><div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>Lo que falta en la barra coincide con lo vendido en el TPV.</div></>}
      </>) : (<>
        <div style={C.label}>Stock de {ev.name}</div>
        {S.nMovs > 0 || S.valorEntrada > 0 ? (<>
          <div style={{ fontSize: isMobile ? 38 : 50, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4 }}>{money(S.valorEntrada)}</div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>en mercancía a precio de coste, sin IVA. {sala ? "Al cerrar, cuenta lo que queda y verás lo consumido de cada producto." : "Al cerrar, haz el recuento final para ver si cuadra con lo vendido."}</div>
        </>) : (<>
          {/* Sin nada apuntado: en vez de un «0,00 €» enorme, el primer paso */}
          <div style={{ fontSize: isMobile ? 26 : 32, fontWeight: 900, letterSpacing: "-.01em", lineHeight: 1.15, marginTop: 4 }}>{sala ? "Pega el stock inicial" : activos.length ? "Apunta la primera entrada de mercancía" : "Empieza por el catálogo"}</div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>{sala ? "El mensaje con lo que hay al empezar («9 eristoff, 15 jagger…»). Los precios de esta fiesta, a mano o desde la tarifa." : activos.length ? "Lo que pone la factura o el albarán. Aquí verás el valor del stock a precio de coste." : "Son los artículos que compras (botellas, latas, hielo…). El paso 1 está marcado abajo."}</div>
          {sala && <button onClick={() => ir("noche")} style={{ ...C.btnPrimary, marginTop: 12, minHeight: 48 }}><Icon n="clipboard" s={16} />Catálogo de la noche</button>}
        </>)}
      </>)}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {(S.nMovs > 0 || sellado) && <Badge c={nv.c}><Icon n="shield" s={12} w={2.2} />{nv.t}</Badge>}
        {sellado && !sala && S.consumidoCoste > 0 && <Badge>Consumido {money(S.consumidoCoste)} a coste</Badge>}
        {sellado && S.sobraCoste < -0.5 && <Badge c="#3b82f6">Sale de más {money(Math.abs(S.sobraCoste))}</Badge>}
      </div>
    </section>

    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : `repeat(${pasos.length},minmax(0,1fr))`, gap: 8 }}>
      {pasos.map((p, i) => { const sig = p.k === siguiente; return (
        <button key={p.k} onClick={() => ir(p.k)} style={{ textAlign: "left", cursor: "pointer", padding: 14, borderRadius: 16, minWidth: 0, color: "var(--text)",
          border: `2px solid ${sig ? "var(--accent)" : "var(--line)"}`, background: sig ? "color-mix(in srgb, var(--accent) 10%, var(--surface))" : "var(--surface)" }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Tile n={p.i} s={36} c={p.hecho ? "var(--green)" : sig ? "var(--accent)" : "var(--muted)"} />
            {p.hecho ? <Badge c="var(--green)"><Icon n="check" s={11} w={2.6} />Hecho</Badge> : sig ? <Badge c="var(--accent)" solid>Siguiente</Badge> : <span style={{ fontSize: 12, fontWeight: 900, color: "var(--muted)" }}>{i + 1}</span>}
          </span>
          <b style={{ display: "block", fontSize: 15, marginTop: 10 }}>{p.t}</b>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.sub}</span>
        </button>); })}
    </div>

    {fams.length === 0 && !sala && <section style={C.panel}><Vacio i="box" t="Aún no hay nada en el stock de este evento." sub={activos.length ? "Apunta las entradas de mercancía de la factura o el albarán." : "Empieza cargando el catálogo."} /></section>}
    {fams.length > 0 && (!sala || hayVentas) && (
      <section style={C.panel}>
        <Head i="chart" t={sellado || d.conteo ? "¿Cuadra con lo vendido?" : "Cómo va el evento"} sub={sellado || d.conteo ? "Consumido de verdad frente a lo que explica el TPV, por familia." : "Lo que entró, lo vendido según el TPV y lo que debería quedar."} />
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
          {fams.map(f => <FamiliaCard key={f.k} f={f} conRecuento={!!d.conteo} />)}
        </div>
      </section>
    )}

    {sellado && !sala && <CuentasPedido c={cuentasPedido({ articulos: d.articulos, movimientos: d.movimientos })} titulo={pasos[4].hecho ? "Cuentas del pedido" : "Cuentas del pedido (falta decidir lo que sobra)"} />}
    {(S.nMovs > 0) && (
      <section style={C.panel}>
        <Head i="shield" c={nv.c} t={nv.t} sub="Cuánto te puedes fiar del resultado." />
        <Check ok={F.sellado} t={F.sellado ? "Recuento final sellado" : "Recuento final sin sellar"} accion={!F.sellado ? ["Ir al recuento", () => ir("recuento")] : null} />
        <Check ok={F.contadosPct === 100} t={`${F.contadosPct} % de los artículos contados`} />
        <Check ok={F.recetaPct >= 90} t={`${F.recetaPct} % de lo vendido con receta confirmada`} accion={F.recetaPct < 90 ? ["Revisar recetas", () => ir("recetas")] : null} />
        {F.sinReceta.length > 0 && <div style={{ fontSize: 12.5, color: "var(--amber)", fontWeight: 700, marginTop: 8 }}>Sin receta: {F.sinReceta.map(p => p.nombre).join(", ")}. Lo que se venda de ellos no se descuenta del stock.</div>}
      </section>
    )}

    {M && M.botellas > 0 && (
      <button onClick={() => ir("consumido")} style={{ ...C.panel, display: "block", cursor: "pointer", textAlign: "left", color: "var(--text)", width: "100%", font: "inherit" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}><Tile n="glass" c="#a855f7" s={36} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 15.5 }}>Medias de la noche</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Copas, refresco, hielo y lo que se ha podido ganar</span></span><Icon n="right" s={18} c="var(--muted)" /></span>
        <span style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 8 }}>
          <Dato l="Alcohol" v={`${num(M.botellas)} bot.`} /><Dato l="Copas" v={`≈ ${num(M.copas, 0)}`} c="var(--accent)" /><Dato l="Refresco" v={M.refresco.grupos.length ? `≈ ${num(M.refresco.grupos[0].toca, 0)}` : "—"} sub={M.refresco.grupos.length ? nombreGrupo(M.refresco.grupos[0]) : "sin refrescos"} /><Dato l="Hielo" v={`≈ ${num(M.hielo.compra, 0)} kg`} />
        </span>
      </button>
    )}
    {consumo && !sala && <MediasNoche ev={ev} filas={consumo.filas} coste={consumo.conIva} cfg={cfg} ajustes={ajustes} onGuardarAjustes={onGuardarAjustes} cajas={cajas} busy={busy} run={run} isMobile={isMobile} />}

    {(() => { const xs = alm ? d.articulos.filter(a => (alm.saldo[a.id] || 0) > 0.0001) : []; const v = xs.reduce((t, a) => t + (alm.saldo[a.id] || 0) * (alm.costeMedio[a.id] ?? a.coste ?? 0), 0); return (
      <button onClick={() => ir("almacen")} style={{ ...C.panel, display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left", color: "var(--text)", width: "100%" }}>
        <Tile n="box" c="#14b8a6" s={40} />
        <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 15.5 }}>Almacén general</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{xs.length ? `${xs.length} ${xs.length === 1 ? "artículo guardado" : "artículos guardados"} para próximos eventos` : "Lo que sobra de un evento y se guarda para el siguiente"}</span></span>
        {xs.length > 0 && <b style={{ fontSize: 17 }}>{money(v)}</b>}<Icon n="right" s={18} c="var(--muted)" />
      </button>); })()}

    {envases && (
      <section style={C.panel}>
        <Head i="crate" c={envases.c} t="Envases retornables" sub="Van aparte: devolver cajas vacías no toca el stock de bebida." />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
          <Dato l="Cargados" v={num(envases.entra, 0)} />
          <Dato l="Devueltos" v={num(envases.devuelto, 0)} />
          <Dato l="Pendientes" v={num(envases.entra - envases.devuelto, 0)} c={envases.entra - envases.devuelto > 0 ? "var(--amber)" : undefined} />
        </div>
      </section>
    )}
  </>);
}
const Check = ({ ok, t, accion }) => (
  <div style={{ ...C.row }}>
    <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: 14 }}><span style={{ width: 26, height: 26, borderRadius: 8, display: "grid", placeItems: "center", background: ok ? "color-mix(in srgb, var(--green) 18%, transparent)" : "color-mix(in srgb, var(--amber) 18%, transparent)", color: ok ? "var(--green)" : "var(--amber)" }}><Icon n={ok ? "check" : "alert"} s={15} w={2.4} /></span>{t}</span>
    {accion && <button onClick={accion[1]} style={C.btnSm}>{accion[0]}<Icon n="right" s={14} /></button>}
  </div>
);
function FamiliaCard({ f, conRecuento }) {
  const e = ESTADO_FAM[f.estado] || ESTADO_FAM.pendiente;
  const neto = r2(f.entra - f.devuelto);
  const botellas = (v) => f.medida === "ml" && f.medidaMedia > 0 ? ` ≈ ${num(v / f.medidaMedia, 1)} botellas` : "";
  const max = Math.max(1, neto, f.real || 0, f.justificado);
  const barra = (v, c, t) => <div style={{ marginTop: 8 }}><div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted)", fontWeight: 700, marginBottom: 4 }}><span>{t}</span><span style={{ color: "var(--text)" }}>{medidaTxt(f.k, v)}</span></div><div style={{ height: 9, borderRadius: 5, background: "var(--surface2)", overflow: "hidden" }}><div style={{ width: `${Math.max(0, v) / max * 100}%`, height: "100%", background: c, borderRadius: 5 }} /></div></div>;
  return (
    <div style={{ border: `1px solid ${f.estado === "falta" ? "color-mix(in srgb, var(--amber) 55%, transparent)" : "var(--line)"}`, borderRadius: 14, padding: 14, background: "var(--surface)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}><Tile n={f.i} c={f.c} s={34} /><b style={{ fontSize: 15 }}>{f.t}</b></span>
        <Badge c={e.c}><Icon n={e.i} s={11} w={2.4} />{e.t}</Badge>
      </div>
      {barra(neto, "var(--muted)", "Entró (menos devuelto)")}
      {conRecuento && f.real != null && f.estado !== "incompleto" ? barra(f.real, f.c, "Consumido de verdad") : null}
      {barra(f.justificado, "var(--green)", "Explicado por el TPV y mermas")}
      {!conRecuento && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--line)" }}><span style={{ color: "var(--muted)", fontWeight: 700 }}>Debería quedar</span><b>{medidaTxt(f.k, f.deberia)}{botellas(f.deberia)}</b></div>}
      {f.estado === "incompleto" && <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--line)", fontSize: 13, color: "var(--amber)", fontWeight: 700 }}>Cuenta lo que falta para ver si cuadra. Mientras tanto no se calcula la diferencia.</div>}
      {f.dif != null && f.estado !== "sinreceta" && f.estado !== "incompleto" && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--line)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "2px 8px", fontSize: 13.5, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 800, color: f.estado === "cuadra" ? "var(--green)" : f.estado === "falta" ? "var(--amber)" : "var(--blue)" }}>{f.estado === "cuadra" ? (Math.abs(f.dif) < 0.005 ? "Sin diferencia" : "Diferencia pequeña") : f.dif > 0 ? "Falta sin justificar" : "Se vendió más de lo que salió"}</span>
            <b style={{ whiteSpace: "nowrap" }}>{f.dif > 0 ? "−" : f.dif < 0 ? "+" : ""}{medidaTxt(f.k, Math.abs(f.dif))}{botellas(Math.abs(f.dif))}</b>
          </div>
          {Math.abs(f.difCoste) >= 0.01 && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{money(Math.abs(f.difCoste))} a precio de coste{f.estado === "cuadra" ? " · dentro de lo normal" : ""}</div>}
          {f.estado === "falta" && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6, lineHeight: 1.45 }}>Posibles causas: copas más cargadas que la receta, invitaciones o roturas sin apuntar, botellas sin contar o un error en el recuento.</div>}
          {f.estado === "sobra" && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6, lineHeight: 1.45 }}>Suele ser una receta mayor de lo que se sirve, o una entrada de mercancía sin apuntar.</div>}
        </div>
      )}
      {f.estado === "sinreceta" && f.real != null && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>Consumido {medidaTxt(f.k, f.real)}; ningún producto del TPV lo descuenta en su receta.</div>}
      {f.sinContar.length > 0 && conRecuento && <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 700, marginTop: 8 }}>Sin contar: {f.sinContar.map(x => x.a.nombre).join(", ")}</div>}
    </div>
  );
}

/* ===================== ENTRADAS Y SALIDAS ===================== */
function Entradas({ ev, d, S, busy, run, isMobile, ir, alm, recargarAlm, onRecargarCRM, sala, guardarSala }) {
  const [form, setForm] = useState(null);
  const [pegar, setPegar] = useState(false);
  const [subir, setSubir] = useState(false);
  const [traer, setTraer] = useState(false);
  const [pegarRepo, setPegarRepo] = useState(false);
  const enAlmacen = alm ? d.articulos.filter(a => (alm.saldo[a.id] || 0) > 0.0001).length : 0;
  const [filtro, setFiltro] = useState("todos");
  const [q, setQ] = useState("");
  const [vista, setVista] = useState("totales");
  const [bebida, setBebida] = useState(null);   // bebida abierta: su stock inicial, sus reposiciones y sus apuntes
  const E = useMemo(() => entradasNoche(d.movimientos), [d.movimientos]);
  const artById = Object.fromEntries(d.articulos.map(a => [a.id, a]));
  const anulados = new Set(d.movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const lista = d.movimientos.filter(m => m.tipo !== "anulacion" && (filtro === "todos" || claseMov(m) === filtro));
  const movPorId = Object.fromEntries(d.movimientos.map(m => [m.id, m]));
  const sustitutoDe = (id) => d.movimientos.find(m => m.sustituyeId === id);
  const activos = d.articulos.filter(a => a.activo);
  const pegarSheet = pegar && <PegarStock ev={ev} d={d} busy={busy} run={run} sala={sala} guardarSala={guardarSala} onClose={() => setPegar(false)} />;
  const deLaNoche = sala && (<div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 8 }}>
    <Accion i="clipboard" c="var(--accent)" solid t="Pegar stock inicial" sub="El mensaje tal cual: «9 eristoff, 15 jagger…»" onClick={() => setPegar(true)} />
    <Accion i="box" c="#a855f7" t="Catálogo de la noche" sub="Precios de esta fiesta: a mano, pegados o desde la tarifa" onClick={() => ir("noche")} />
  </div>);
  if (!activos.length && sala) return <>{deLaNoche}<section style={C.panel}><Vacio i="clipboard" t="Aún no hay stock en esta fiesta." sub="Pega el mensaje con lo que hay al empezar o sube el albarán de la sala." /></section>
    <button onClick={() => setSubir(true)} style={{ ...C.btnGhost, width: "100%", minHeight: 48 }}><Icon n="file" s={16} />Subir albarán o factura (PDF)</button>
    {pegarSheet}{subir && <SubirFactura ev={ev} d={d} busy={busy} run={run} pagoConsumo onClose={() => setSubir(false)} onAplicada={(conGasto) => { if (conGasto) onRecargarCRM?.(); }} />}</>;
  if (!activos.length) return <section style={C.panel}><Vacio i="box" t="Primero necesitas el catálogo." sub="Carga el de Monteagudo con un toque o crea tus artículos." /><div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}><button onClick={() => ir("catalogo")} style={C.btnPrimary}><Icon n="box" s={16} />Ir al catálogo</button></div></section>;
  return (<>
    {deLaNoche}
    <div style={{ display: "grid", gridTemplateColumns: isMobile || !enAlmacen ? "1fr" : "2fr 1fr", gap: 8 }}>
      <button onClick={() => setSubir(true)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", borderRadius: 16, cursor: "pointer", textAlign: "left", border: "none", background: "var(--accent)", color: "#fff" }}>
        <span style={{ width: 44, height: 44, borderRadius: 12, display: "grid", placeItems: "center", flexShrink: 0, background: "rgba(255,255,255,.2)" }}><Icon n="file" s={22} w={2.2} /></span>
        <span><span style={{ display: "block", fontWeight: 900, fontSize: 16.5 }}>Subir factura del proveedor (PDF)</span><span style={{ display: "block", fontSize: 12.5, opacity: .85 }}>Facturas, devoluciones y abonos: se leen solos y los revisas antes de aplicar</span></span>
      </button>
      {enAlmacen > 0 && <button onClick={() => setTraer(true)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 16, cursor: "pointer", textAlign: "left", border: "1px solid color-mix(in srgb, #14b8a6 55%, transparent)", background: "var(--surface)", color: "var(--text)" }}>
        <Tile n="box" c="#14b8a6" s={40} />
        <span><span style={{ display: "block", fontWeight: 900, fontSize: 15 }}>Traer del almacén</span><span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{enAlmacen} {enAlmacen === 1 ? "artículo guardado" : "artículos guardados"}</span></span>
      </button>}
    </div>
    <button onClick={() => setPegarRepo(true)} style={{ ...C.btnGhost, width: "100%", minHeight: 50, borderColor: "color-mix(in srgb, #14b8a6 55%, var(--line))" }}><Icon n="clipboard" s={17} />Pegar reposición (mensaje de WhatsApp)</button>
    <section style={C.panel}>
      <Head i="receipt" t="Apuntes del evento" sub={vista === "totales" ? "Toca una bebida para sumar una reposición o corregir lo que había al empezar." : "Toca el lápiz para cambiar un apunte o anularlo. Nada se borra: el cambio queda en la lista."} right={<b style={{ fontSize: 17 }}>{money(S.valorEntrada)}</b>} />
      {d.movimientos.length > 0 && <>
        <Buscar q={q} setQ={setQ} />
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
          <Seg size="sm" valor={vista} onChange={setVista} opciones={[{ k: "totales", t: "Totales" }, { k: "bebida", t: "Apuntes A–Z" }, { k: "hora", t: "Por hora" }]} />
        </div>
        {vista !== "totales" && <div style={{ marginBottom: 6 }}><Seg size="sm" valor={filtro} onChange={setFiltro} opciones={[{ k: "todos", t: "Todos" }, ...TIPOS_MOV.map(t => ({ k: t.k, t: t.t }))]} /></div>}
      </>}
      {lista.length === 0 && <Vacio i="plus" t="Todavía no hay apuntes." sub="Empieza por la entrada de mercancía: lo que pone la factura o el albarán." />}
      {vista === "totales" ? (() => {
        // Por bebida: stock inicial + reposiciones = lo que ha entrado en la noche
        const arts = d.articulos.filter(a => E[a.id] && (E[a.id].total > 0 || E[a.id].devuelto || E[a.id].merma || E[a.id].interno) && buscaArticulo(a, q));
        if (!arts.length) return <Vacio i="search" t={q ? `Nada con «${q}».` : "Todavía no hay apuntes."} />;
        return <PorBebida items={arts} render={(a) => { const e = E[a.id], fam = famInfo(a.familia); return (
          <button key={a.id} onClick={() => setBebida(a.id)} aria-label={`Abrir ${a.nombre}`} style={{ ...C.listBtn, gap: 10, minHeight: 56, padding: "8px 0" }}>
            <Tile n={fam.i} c={fam.c} s={34} />
            <span style={{ minWidth: 0, flex: 1 }}>
              <b style={{ display: "block" }}>{a.nombre}</b>
              <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>Inicial <b style={{ color: "var(--text)" }}>{num(e.inicial)}</b>{e.repuesto ? <> + repuesto <b style={{ color: "#14b8a6" }}>{num(e.repuesto)}</b></> : ""}{e.devuelto ? ` · devuelto ${num(e.devuelto)}` : ""}{e.merma ? ` · merma ${num(e.merma)}` : ""}{e.interno ? ` · interno ${num(e.interno)}` : ""}</span>
            </span>
            <span style={{ textAlign: "right", flexShrink: 0 }}><b style={{ display: "block", fontSize: 16 }}>{num(e.total)}</b><span style={{ fontSize: 11.5, color: "var(--muted)" }}>{uniTxt(a.unidad, e.total)}</span></span>
            <Icon n="right" s={16} c="var(--muted)" />
          </button>); }} />;
      })() : (() => { const filaMov = m => { const a = artById[m.articuloId], t = tipoInfo(claseMov(m)), fam = famInfo(a?.familia), anul = anulados.has(m.id), sus = anul ? sustitutoDe(m.id) : null, orig = m.sustituyeId ? movPorId[m.sustituyeId] : null; return (
        <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: "1px solid var(--line)", opacity: anul ? .5 : 1 }}>
          <Tile n={fam.i} c={fam.c} s={34} />
          <span style={{ minWidth: 0, flex: 1 }}>
            <b style={{ display: "block", textDecoration: anul ? "line-through" : "none" }}>{a?.nombre || "Artículo"}</b>
            <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}><b style={{ color: anul ? "var(--muted)" : t.c }}>{anul ? (sus ? "Cambiado" : "Anulado") : t.t}</b> · {cantTxt(a, m.cantidad)}{m.documento ? ` · ${m.documento}` : ""} · {fechaCorta(m.creadoEn.slice(0, 10))} {horaMov(m.creadoEn)}</span>
            {m.nota && <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{m.nota}</span>}
            {sus && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#3b82f6" }}>Cambiado a {cantTxt(a, sus.cantidad)}</span>}
            {orig && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#3b82f6" }}>Corregido: antes {cantTxt(a, orig.cantidad)}</span>}
          </span>
          {!anul && <button disabled={busy || !a} onClick={() => setForm({ tipo: claseMov(m), editar: m })} aria-label={`Editar o anular ${a?.nombre || "apunte"}`} style={{ ...C.btnSm, width: 44, minHeight: 44, padding: 0, justifyContent: "center", flexShrink: 0 }}><Icon n="edit" s={16} /></button>}
        </div>); }; const vis = lista.filter(m => buscaArticulo(artById[m.articuloId], q));
        if (lista.length && !vis.length) return <Vacio i="search" t={`Nada con «${q}».`} sub="Prueba con otra palabra: el nombre, «ron», «ginebra», «refrescos»…" />;
        return vista === "hora" ? vis.map(filaMov) : <PorBebida items={vis} art={m => artById[m.articuloId]} render={filaMov} />; })()}
    </section>
    <div style={{ ...C.label, marginBottom: -6 }}>Apuntar a mano otra cosa</div>
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,minmax(0,1fr))", gap: 8 }}>
      {[...TIPOS_MOV].sort((x, y) => (y.k === "reposicion") - (x.k === "reposicion")).map((t) => { const repo = t.k === "reposicion"; return (
        <button key={t.k} onClick={() => setForm({ tipo: t.k })} style={{ display: "flex", alignItems: "center", gap: 10, padding: repo ? "14px 14px" : "12px 12px", borderRadius: 14, cursor: "pointer", textAlign: "left", minWidth: 0, gridColumn: repo ? "1 / -1" : "auto",
          border: repo ? `1px solid color-mix(in srgb, ${t.c} 55%, var(--line))` : "1px solid var(--line)", background: repo ? `color-mix(in srgb, ${t.c} 10%, var(--surface))` : "var(--surface)", color: "var(--text)" }}>
          <span style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0, background: `color-mix(in srgb, ${t.c} 18%, transparent)`, color: t.c }}><Icon n={t.i} s={17} w={2.2} /></span>
          <span style={{ minWidth: 0 }}><span style={{ display: "block", fontWeight: 900, fontSize: 14 }}>{t.t}</span><span style={{ display: "block", fontSize: 12, opacity: .8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: repo ? "normal" : "nowrap" }}>{SUB_TIPO[t.k]}</span></span>
        </button>); })}
    </div>
    <Documentos ev={ev} d={d} busy={busy} run={run} onRecargarCRM={onRecargarCRM} />
    {bebida && artById[bebida] && <BebidaSheet a={artById[bebida]} ev={ev} e={E[bebida]} movs={d.movimientos.filter(m => m.articuloId === bebida)} sellado={d.conteo?.estado === "sellado"} busy={busy} run={run} onClose={() => setBebida(null)}
      onMov={(f) => { setBebida(null); setForm(f); }} />}
    {subir && <SubirFactura ev={ev} d={d} busy={busy} run={run} pagoConsumo={!!sala} onClose={() => setSubir(false)} onAplicada={(conGasto) => { if (conGasto) onRecargarCRM?.(); }} />}
    {pegarRepo && <PegarNoche modo="reposicion" ev={ev} d={d} busy={busy} run={run} sala={sala} guardarSala={guardarSala} onClose={() => setPegarRepo(false)} />}
    {traer && <TraerAlmacen ev={ev} d={d} alm={alm} busy={busy} run={run} onClose={() => setTraer(false)} onHecho={recargarAlm} />}
    {pegarSheet}
    {form && <MovForm tipo0={form.tipo} art0={form.articuloId} editar={form.editar} onAnular={form.editar ? async () => { const ok = await run(() => crm.anularMovimiento(form.editar, QUIEN), "Apunte anulado (queda en la lista tachado)"); if (ok) setForm(null); } : null} articulos={form.editar ? d.articulos.filter(a => a.id === form.editar.articuloId) : activos} busy={busy} onClose={() => setForm(null)}
      onSave={async (x, otro, artNuevo, clave) => { const ok = await run(async () => {
          if (form.editar) await crm.cambiarMovimiento(form.editar, x, QUIEN, clave); else await crm.addMovimiento({ ...x, eventoId: ev.id, creadoPor: QUIEN });
          if (artNuevo) await crm.saveArticulo(artNuevo);
        }, form.editar ? `Apunte cambiado: ${cantTxt(artById[form.editar.articuloId], form.editar.cantidad)} → ${cantTxt(artById[form.editar.articuloId], x.cantidad)} (queda en el historial)` : `${tipoInfo(x.tipo).t} apuntada${artNuevo ? " y precio del catálogo actualizado" : ""}`); if (ok && !otro) setForm(null); return ok; }} />}
  </>);
}

// Barra de búsqueda de bebidas (busca sin tildes: nombre, código, «ron», «ginebras», «refrescos»…)
function Buscar({ q, setQ, placeholder = "Buscar: ron, ginebra, Coca-Cola…" }) {
  return (
    <div style={{ position: "relative", marginBottom: 10 }}>
      <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", pointerEvents: "none" }}><Icon n="search" s={17} /></span>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label="Buscar bebida" style={{ ...C.input, paddingLeft: 40, paddingRight: q ? 48 : 12 }} />
      {q && <button type="button" onClick={() => setQ("")} aria-label="Borrar búsqueda" style={{ position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)", width: 44, height: 44, border: "none", background: "none", color: "var(--muted)", cursor: "pointer", display: "grid", placeItems: "center" }}><Icon n="x" s={16} /></button>}
    </div>
  );
}

// Lista agrupada por familia (Destilados, Refrescos…) y tipo de bebida (Ginebras, Rones…), de la A a la Z
function PorBebida({ items, art = (x) => x, render, compacto }) {
  const grupos = agruparPorBebida(items, art);
  return grupos.map(g => (
    <div key={g.fam.k} style={{ marginTop: compacto ? 6 : 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: compacto ? "8px 0 4px" : "10px 0 6px", borderBottom: `2px solid ${g.fam.c}` }}>
        <span style={{ width: compacto ? 24 : 28, height: compacto ? 24 : 28, borderRadius: 8, display: "grid", placeItems: "center", background: `color-mix(in srgb, ${g.fam.c} 20%, transparent)`, color: g.fam.c, flexShrink: 0 }}><Icon n={g.fam.i} s={compacto ? 13 : 15} w={2.2} /></span>
        <b style={{ flex: 1, fontSize: compacto ? 13.5 : 15, color: g.fam.c }}>{g.fam.t}</b>
        <span style={{ fontSize: 12, fontWeight: 800, color: "var(--muted)" }}>{g.n}</span>
      </div>
      {g.subs.map(sg => (
        <div key={sg.sub.k}>
          {sg.sub.t && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--muted)", padding: "10px 0 2px" }}><span>{sg.sub.t}</span><span>{sg.items.length}</span></div>}
          {sg.items.map((it, i) => render(it, i))}
        </div>))}
    </div>));
}

const Stepper = ({ l, v, onChange, step = 1, big, sub }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ ...C.label, textAlign: "center" }}>{l}</div>
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <button type="button" onClick={() => onChange(Math.max(0, r2((Number(v) || 0) - step)))} aria-label={`Quitar ${l}`} style={{ width: big ? 56 : 46, height: big ? 56 : 46, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--text)", cursor: "pointer", display: "grid", placeItems: "center", flexShrink: 0 }}><Icon n="minus" s={20} w={2.6} /></button>
      <input inputMode="decimal" value={v === 0 ? "0" : String(v ?? "").replace(".", ",")} onChange={e => { const t = e.target.value.replace(/[^\d.,]/g, "").slice(0, 8); onChange(t === "" ? 0 : parseImporte(t)); }} onFocus={e => e.target.select()}
        style={{ ...C.input, textAlign: "center", fontWeight: 900, fontSize: big ? 28 : 22, padding: big ? "10px 4px" : "8px 4px", minWidth: 0 }} aria-label={l} />
      <button type="button" onClick={() => onChange(r2((Number(v) || 0) + step))} aria-label={`Añadir ${l}`} style={{ width: big ? 56 : 46, height: big ? 56 : 46, borderRadius: 14, border: "none", background: "var(--accent)", color: "#fff", cursor: "pointer", display: "grid", placeItems: "center", flexShrink: 0 }}><Icon n="plus" s={20} w={2.6} /></button>
    </div>
    {sub && <div style={{ fontSize: 12, color: "var(--muted)", textAlign: "center", marginTop: 4 }}>{sub}</div>}
  </div>
);

function ArtPicker({ articulos, valor, onChange, fijo }) {
  const [q, setQ] = useState("");
  const [fam, setFam] = useState("");
  const sel = articulos.find(a => a.id === valor);
  if (sel) return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, border: `2px solid ${famInfo(sel.familia).c}`, background: `color-mix(in srgb, ${famInfo(sel.familia).c} 10%, var(--surface2))` }}>
      <Tile n={famInfo(sel.familia).i} c={famInfo(sel.familia).c} s={40} />
      <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block" }}>{sel.nombre}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{formato(sel) || famInfo(sel.familia).t}</span></span>
      {!fijo && <button type="button" onClick={() => onChange(null)} style={C.btnSm}>Cambiar</button>}
    </div>
  );
  const fams = FAMILIAS.filter(f => articulos.some(a => a.familia === f.k));
  const lista = articulos.filter(a => (!fam || a.familia === fam) && buscaArticulo(a, q));
  return (
    <div>
      <div style={{ position: "relative", marginBottom: 8 }}>
        <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}><Icon n="search" s={17} /></span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar: nombre, ron, ginebra, refrescos…" style={{ ...C.input, paddingLeft: 40 }} />
      </div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>
        <button type="button" onClick={() => setFam("")} style={{ ...C.seg, ...(fam === "" ? C.segOn : {}) }}>Todos</button>
        {fams.map(f => <button key={f.k} type="button" onClick={() => setFam(f.k)} style={{ ...C.seg, ...(fam === f.k ? { background: f.c, borderColor: f.c, color: "#fff" } : {}) }}><Icon n={f.i} s={14} />{f.corto}</button>)}
      </div>
      <div style={{ maxHeight: 300, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 12 }}>
        {lista.length === 0 && <div style={{ padding: 16, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Nada con esa búsqueda.</div>}
        <div style={{ padding: "0 10px 6px" }}><PorBebida compacto items={lista} render={(a, i) => { const f = famInfo(a.familia); return (
          <button key={a.id} type="button" onClick={() => onChange(a.id)} style={{ ...C.listBtn, borderTop: i ? "1px solid var(--line)" : "none", padding: "10px 10px" }}>
            <Tile n={f.i} c={f.c} s={32} />
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{formato(a) || f.t}{a.codigo ? ` · cód. ${a.codigo}` : ""}</span></span>
            <Icon n="right" s={16} c="var(--muted)" />
          </button>); }} /></div>
      </div>
    </div>
  );
}

// Una bebida: lo que había al empezar, lo repuesto y sus apuntes. Se suma una reposición o se corrige el stock inicial sin salir de aquí.
function BebidaSheet({ a, ev, e, movs, sellado, busy, run, onClose, onMov }) {
  const pc = a.porCaja || 1, f = famInfo(a.familia), rep = tipoInfo("reposicion");
  const [modo, setModo] = useState("reponer");   // "reponer" | "inicial"
  const anulados = new Set(movs.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const vivos = movs.filter(m => m.tipo !== "anulacion" && !anulados.has(m.id));
  const iniciales = vivos.filter(m => claseMov(m) === "entrada");
  const uno = iniciales.length === 1 ? iniciales[0] : null;
  const partir = (q) => pc > 1 ? [Math.floor(q / pc + 1e-9), r2(q - Math.floor(q / pc + 1e-9) * pc)] : [0, q];
  const [rc, setRc] = useState(0), [rs, setRs] = useState(0);
  const [ic, setIc] = useState(() => partir(uno?.cantidad || 0)[0]), [is, setIs] = useState(() => partir(uno?.cantidad || 0)[1]);
  const [nota, setNota] = useState("");
  const [clave] = useState(() => `beb-${a.id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  const mas = r2(rc * pc + rs), ini = r2(ic * pc + is), ut = (q) => `${num(q)} ${uniTxt(a.unidad, q)}`;
  const inicial = e?.inicial || 0, repuesto = e?.repuesto || 0, reponer = modo === "reponer";
  const puede = reponer ? mas > 0 : iniciales.length > 1 ? false : ini > 0 && ini !== (uno?.cantidad || 0);
  const guardar = async () => {
    const cs = (c, s) => pc > 1 ? { cajas: c, sueltas: s } : { cajas: null, sueltas: null };
    const ok = reponer
      ? await run(() => crm.addMovimiento({ eventoId: ev.id, articuloId: a.id, tipo: "reposicion", cantidad: mas, ...cs(rc, rs), costeUnidad: null, nota, creadoPor: QUIEN, clave: `${clave}-r` }), `Reposición apuntada: +${ut(mas)} de ${a.nombre}`)
      : await run(() => uno ? crm.cambiarMovimiento(uno, { cantidad: ini, ...cs(ic, is), costeUnidad: uno.costeUnidad, documento: uno.documento, nota: uno.nota }, QUIEN, `${clave}-i`)
          : crm.addMovimiento({ eventoId: ev.id, articuloId: a.id, tipo: "entrada", cantidad: ini, ...cs(ic, is), costeUnidad: a.coste ?? null, creadoPor: QUIEN, clave: `${clave}-i` }), `Stock inicial de ${a.nombre}: ${ut(ini)}`);
    if (ok) onClose();
  };
  const steppers = (c, setC, s, setS) => (
    <div style={{ display: "grid", gridTemplateColumns: pc > 1 ? "1fr 1fr" : "1fr", gap: 12 }}>
      {pc > 1 && <Stepper l={`Cajas de ${pc}`} v={c} onChange={setC} big />}
      <Stepper l={pc > 1 ? `${uniTxt(a.unidad, 2)} sueltas` : uniTxt(a.unidad, 2)} v={s} onChange={setS} big />
    </div>);
  return (
    <Sheet title={a.nombre} onClose={onClose}
      footer={<button disabled={!puede || busy} onClick={guardar} style={{ ...C.btnPrimary, width: "100%", minHeight: 54, fontSize: 16, opacity: puede && !busy ? 1 : .45 }}>{busy ? "Guardando…" : reponer ? (mas > 0 ? `Sumar ${ut(mas)} de reposición` : "Pon cuántas has metido") : iniciales.length > 1 ? "Elige abajo cuál corregir" : puede ? `Dejar el inicial en ${ut(ini)}` : ini > 0 ? "Sin cambios" : "Pon la cantidad"}</button>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 14 }}>
        <Dato l="Inicial" v={num(!reponer && iniciales.length < 2 ? r2(inicial - (uno?.cantidad || 0) + ini) : inicial)} />
        <Dato l="Repuesto" v={reponer && mas > 0 ? `${num(repuesto)} + ${num(mas)}` : num(repuesto)} c={rep.c} />
        <Dato l="Total" v={num(reponer ? r2(inicial + repuesto + mas) : iniciales.length < 2 ? r2(inicial - (uno?.cantidad || 0) + ini + repuesto) : r2(inicial + repuesto))} c={f.c} />
      </div>
      <div style={{ marginBottom: 14 }}><Seg full valor={modo} onChange={setModo} opciones={[{ k: "reponer", t: "Reponer", i: "plus", c: rep.c, ink: rep.ink }, { k: "inicial", t: "Corregir inicial", i: "edit" }]} /></div>
      {reponer ? <>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Lo que habéis metido de más durante la noche. Se anota aparte del stock inicial.</div>
        {steppers(rc, setRc, rs, setRs)}
        <div style={{ height: 14 }} />
        <Field l="¿De dónde viene? (opcional)"><input value={nota} maxLength={300} onChange={x => setNota(x.target.value)} placeholder="Ej.: almacén de la sala, a la barra 1" style={C.input} /></Field>
      </> : iniciales.length > 1
        ? <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>El stock inicial de esta bebida son {iniciales.length} apuntes. Toca abajo el lápiz del que esté mal.</div>
        : <><div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Solo si te equivocaste al apuntar lo que había al empezar. Si habéis metido más durante la noche, usa «Reponer».</div>{steppers(ic, setIc, is, setIs)}<div style={{ height: 14 }} /></>}
      {sellado && <div style={{ fontSize: 13, fontWeight: 700, color: "var(--amber)", marginBottom: 14 }}>El recuento ya está sellado: este cambio modifica lo consumido y lo que se paga.</div>}
      {vivos.length > 0 && <Field l="Sus apuntes">
        {[...vivos].reverse().map(m => { const t = tipoInfo(claseMov(m)); return (
          <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid var(--line)" }}>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 14 }}><b style={{ color: t.c }}>{t.t}</b> · <b>{cantTxt(a, m.cantidad)}</b></span><span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{[`${fechaCorta(m.creadoEn.slice(0, 10))} ${horaMov(m.creadoEn)}`.trim(), m.documento, m.nota].filter(Boolean).join(" · ")}</span></span>
            <button disabled={busy} onClick={() => onMov({ tipo: claseMov(m), editar: m })} aria-label={`Cambiar o anular: ${t.t} de ${cantTxt(a, m.cantidad)}`} style={{ ...C.btnSm, width: 44, minHeight: 44, padding: 0, justifyContent: "center", flexShrink: 0 }}><Icon n="edit" s={16} /></button>
          </div>); })}
      </Field>}
      <Field l="¿Otra cosa?" mb={0}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["merma", "Se ha roto"], ["interno", "Invitación o artistas"], ["devolucion", "Devolver al proveedor"]].map(([k, t]) => <button key={k} onClick={() => onMov({ tipo: k, articuloId: a.id })} style={{ ...C.btnSm, minHeight: 44 }}><Icon n={tipoInfo(k).i} s={14} c={tipoInfo(k).c} />{t}</button>)}
        </div>
      </Field>
    </Sheet>
  );
}

function MovForm({ tipo0, art0, editar, articulos, busy, onClose, onSave, onAnular }) {
  const isMobile = useIsMobile();
  const E = editar || null;
  const a0 = E ? articulos.find(x => x.id === E.articuloId) : null;
  const pc0 = a0?.porCaja || 1;
  const [tipo, setTipo] = useState(tipo0);
  const [artId, setArtId] = useState(E ? E.articuloId : art0 || null);
  // Al editar: se parte de lo apuntado (cajas y sueltas tal cual; si no se guardaron, todo en sueltas)
  const [cajas, setCajas] = useState(E && pc0 > 1 && E.cajas != null ? E.cajas : 0);
  const [sueltas, setSueltas] = useState(E ? (pc0 > 1 && E.cajas != null ? (E.sueltas || 0) : E.cantidad) : 0);
  const [coste, setCoste] = useState(E && E.costeUnidad != null ? String(r2(E.costeUnidad * pc0)).replace(".", ",") : "");
  const [costeTocado, setCosteTocado] = useState(false);
  const [doc, setDoc] = useState(E ? E.documento || "" : "");
  const [nota, setNota] = useState(E ? E.nota || "" : "");
  const [alCatalogo, setAlCatalogo] = useState(true);
  const [seguroAnular, setSeguroAnular] = useState(false);
  const [clave] = useState(() => `cambia-${E ? E.id : "x"}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  const a = articulos.find(x => x.id === artId);
  const primera = useRef(true);
  useEffect(() => { if (primera.current) { primera.current = false; if (E) return; } setCajas(0); setSueltas(0); setCosteTocado(false); setCoste(a?.coste != null ? String(r2(a.coste * (a.porCaja || 1))).replace(".", ",") : ""); }, [artId]);
  const porCaja = a?.porCaja || 1;
  const total = r2(cajas * porCaja + sueltas);
  const ok = a && total > 0;
  const t = tipoInfo(tipo);
  // Si no se toca el precio, se usa el coste exacto del catálogo (sin redondeos de pasar por la caja)
  const costeUnidad = coste === "" ? null : !costeTocado && E ? E.costeUnidad : !costeTocado && a?.coste != null ? a.coste : Math.round(parseImporte(coste) / porCaja * 10000) / 10000;
  const cambia = E ? Math.abs(total - E.cantidad) > 0.0001 || (doc || "") !== (E.documento || "") || (nota || "") !== (E.nota || "") || costeTocado : true;
  const guardar = async (otro) => {
    if (!ok || busy) return;
    const nuevoCoste = tipo === "entrada" && costeTocado && alCatalogo && costeUnidad != null && Math.abs(costeUnidad - (a.coste ?? -1)) >= 0.0001 ? costeUnidad : null;
    if (!cambia) { onClose(); return; }
    const hecho = await onSave({ tipo, articuloId: a.id, cantidad: total, cajas: porCaja > 1 ? cajas : null, sueltas: porCaja > 1 ? sueltas : null, costeUnidad: tipo === "entrada" ? costeUnidad : null, documento: doc, nota }, otro, nuevoCoste != null ? { ...a, coste: nuevoCoste } : null, clave);
    if (hecho && otro) { setArtId(null); setNota(""); }
  };
  return (
    <Sheet title={E ? `Editar · ${t.t}` : t.largo} onClose={onClose}
      footer={<div style={{ display: "flex", gap: 8 }}>
        {!E && <button disabled={!ok || busy} onClick={() => guardar(true)} style={{ ...C.btnGhost, opacity: ok && !busy ? 1 : .45 }}><Icon n="plus" s={16} />{isMobile ? "Y otro" : "Guardar y otro"}</button>}
        <button disabled={!ok || busy} onClick={() => guardar(false)} style={{ ...C.btnPrimary, flex: 1, minHeight: 52, fontSize: 16, opacity: ok && !busy ? 1 : .45 }}>{busy ? "Guardando…" : !a ? "Elige el artículo" : total <= 0 ? "Pon la cantidad" : E ? (cambia ? `Guardar: ${num(total)} ${uniTxt(a.unidad, total)}` : "Sin cambios") : `Guardar ${num(total)} ${uniTxt(a.unidad, total)}`}</button>
      </div>}>
      {E ? <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>Antes: <b style={{ color: "var(--text)" }}>{cantTxt(a0, E.cantidad)}</b>. Pon la cantidad buena con + y −. El apunte de antes queda en el historial como «Cambiado».</div>
        : <Field l="Tipo"><Seg full size="sm" valor={tipo} onChange={setTipo} opciones={TIPOS_MOV.map(x => ({ k: x.k, t: isMobile ? x.t.replace("Consumo interno", "Interno") : x.t, c: x.c, ink: x.ink }))} /></Field>}
      {tipo === "reposicion" && !E && <div style={{ fontSize: 12.5, color: "var(--muted)", margin: "-6px 0 12px" }}>Bebida que metéis en las barras durante la noche: del almacén de la sala, de otra barra o comprada en el momento. Suma al stock igual que una entrada.</div>}
      <Field l="Artículo">{E ? <ArtPicker articulos={articulos} valor={artId} onChange={() => {}} fijo /> : <ArtPicker articulos={articulos} valor={artId} onChange={setArtId} />}</Field>
      {a && <>
        <div style={{ display: "grid", gridTemplateColumns: porCaja > 1 ? "1fr 1fr" : "1fr", gap: 12, marginBottom: 12 }}>
          {porCaja > 1 && <Stepper l={`Cajas de ${porCaja}`} v={cajas} onChange={setCajas} big />}
          <Stepper l={porCaja > 1 ? `${uniTxt(a.unidad, 2)} sueltas` : uniTxt(a.unidad, 2)} v={sueltas} onChange={setSueltas} big step={1} />
        </div>
        <div style={{ textAlign: "center", padding: "10px 12px", borderRadius: 12, background: `color-mix(in srgb, ${t.c} 12%, var(--surface2))`, marginBottom: 16 }}>
          <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700 }}>Total </span><b style={{ fontSize: 22 }}>{num(total)} {uniTxt(a.unidad, total)}</b>
          {famInfo(a.familia).medida === "ml" && a.ml && total > 0 && <span style={{ fontSize: 13, color: "var(--muted)" }}> · {num(total * a.ml / 1000, 1)} L</span>}
        </div>
        {tipo === "entrada" && <Field l={porCaja > 1 ? "Precio de la caja, sin IVA" : `Precio por ${uniTxt(a.unidad, 1)}, sin IVA`}>
          <MoneyInput value={coste} onChange={(v) => { setCoste(v); setCosteTocado(true); }} />
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{coste !== "" && total > 0 ? `Esta entrada vale ${money(costeUnidad * total)}.` : "Sirve para calcular el valor del stock, el abono de lo que devuelvas y la rentabilidad."}</div>
          {costeTocado && costeUnidad != null && Math.abs(costeUnidad - (a.coste ?? -1)) >= 0.0001 && <label style={{ ...C.toggleRow, marginTop: 10 }}><span>Guardar este precio en el catálogo<span style={{ display: "block", fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>Antes: {a.coste != null ? `${money(a.coste)} por ${uniTxt(a.unidad, 1)}` : "sin precio"} · ahora {money(costeUnidad)}</span></span><Switch on={alCatalogo} onClick={() => setAlCatalogo(v => !v)} /></label>}
        </Field>}
        {(tipo === "entrada" || tipo === "devolucion") && <Field l="Nº de factura o albarán (opcional)"><input value={doc} maxLength={60} onChange={e => setDoc(e.target.value)} placeholder="Ej.: 2026/1862" style={C.input} /></Field>}
        {E && onAnular && <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
          {seguroAnular
            ? <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span style={{ flex: "1 1 160px", fontSize: 13 }}>Deja de contar, pero queda en la lista tachado.</span><button disabled={busy} onClick={onAnular} style={{ ...C.btnSm, minHeight: 44, color: "var(--red)", borderColor: "var(--red)" }}>Sí, anular</button><button onClick={() => setSeguroAnular(false)} style={{ ...C.btnSm, minHeight: 44 }}>No</button></div>
            : <button onClick={() => setSeguroAnular(true)} style={{ ...C.btnSm, minHeight: 44, color: "var(--red)" }}><Icon n="trash" s={14} />Anular este apunte entero</button>}
        </div>}
        <Field l={tipo === "reposicion" ? "¿De dónde viene? (opcional)" : "Nota (opcional)"} mb={4}><input value={nota} maxLength={300} onChange={e => setNota(e.target.value)} placeholder={tipo === "merma" ? "Ej.: se cayó una botella en barra 2" : tipo === "reposicion" ? "Ej.: almacén de la sala, a la barra 1" : ""} style={C.input} /></Field>
      </>}
    </Sheet>
  );
}

/* ===================== RECETAS ===================== */
const PRESETS = (cfg) => [
  { k: "copa", t: "Copa", i: "glass", c: "#a855f7", items: [{ familia: "destilado", cantidad: cfg.copaMl }, { familia: "refresco", cantidad: cfg.refrescoMl }] },
  { k: "chupito", t: "Chupito", i: "bottle", c: "#a855f7", items: [{ familia: "destilado", cantidad: cfg.chupitoMl }] },
  { k: "cerveza", t: "Cerveza", i: "beer", c: "#eab308", items: [{ familia: "cerveza", cantidad: 1 }] },
  { k: "refresco", t: "Refresco", i: "soda", c: "#ff5a3c", items: [{ familia: "refresco", cantidad: cfg.refrescoMl }] },
  { k: "agua", t: "Agua", i: "drop", c: "#0ea5e9", items: [{ familia: "agua", cantidad: 1 }] },
  { k: "energetica", t: "Energética", i: "bolt", c: "#22d3a6", items: [{ familia: "energetica", cantidad: 1 }] },
  { k: "nada", t: "No gasta stock", i: "x", c: "var(--muted)", items: [] },
];
const ESTADO_REC = { confirmada: ["Confirmada", "var(--green)"], nogasta: ["No gasta stock", "var(--muted)"], sugerida: ["Sugerida", "var(--amber)"], "nogasta-sugerida": ["Sugerida", "var(--amber)"], sinreceta: ["Falta receta", "var(--red)"] };

function Recetas({ ev, events, d, S, cfg, busy, run, isMobile, ajustes, onGuardarAjustes }) {
  const [edit, setEdit] = useState(null);
  const sugeridas = S.productos.filter(p => p.estado === "sugerida" || p.estado === "nogasta-sugerida");
  const setCfg = (p) => run(() => onGuardarAjustes({ ...ajustes, stock: { ...cfg, ...p } }), "Medida guardada");
  return (<>
    <section style={C.panel}>
      <Head i="glass" c="#a855f7" t="Medidas de la casa" sub="Se usan en las recetas de copa, chupito, refresco y en las botellas de los reservados. Valen para todos los eventos." />
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap: 12 }}>
        <Field l="Alcohol por copa" mb={0}><Seg full size="sm" valor={String(cfg.copaMl)} onChange={(k) => setCfg({ copaMl: Number(k) })} opciones={[40, 50, 60, 70].map(v => ({ k: String(v), t: `${v} ml` }))} /></Field>
        <Field l="Alcohol por chupito" mb={0}><Seg full size="sm" valor={String(cfg.chupitoMl)} onChange={(k) => setCfg({ chupitoMl: Number(k) })} opciones={[25, 30, 35, 40].map(v => ({ k: String(v), t: `${v} ml` }))} /></Field>
        <Field l="Refresco por copa" mb={0}><Seg full size="sm" valor={String(cfg.refrescoMl)} onChange={(k) => setCfg({ refrescoMl: Number(k) })} opciones={[150, 200, 237, 250].map(v => ({ k: String(v), t: `${v} ml` }))} /></Field>
        <Field l="Botella de reservado" mb={0}><Seg full size="sm" valor={String(cfg.botellaMl)} onChange={(k) => setCfg({ botellaMl: Number(k) })} opciones={[700, 750, 1000].map(v => ({ k: String(v), t: v >= 1000 ? `${v / 1000} L` : `${v} ml` }))} /></Field>
        <Field l="Diferencia que se da por normal al cuadrar" mb={0}><Seg full size="sm" valor={String(cfg.toleranciaPct)} onChange={(k) => setCfg({ toleranciaPct: Number(k) })} opciones={[1, 2, 3, 5].map(v => ({ k: String(v), t: `${v} %` }))} />
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>Goteo, espuma, culos de botella. Como mínimo, media botella. Más alto = más eventos salen «cuadra».</div></Field>
      </div>
    </section>
    <MezclaCopa ev={ev} events={events} d={d} S={S} cfg={cfg} busy={busy} run={run} isMobile={isMobile} ajustes={ajustes} onGuardarAjustes={onGuardarAjustes} />
    {sugeridas.length > 0 && (
      <section style={{ ...C.panel, borderColor: "color-mix(in srgb, var(--amber) 55%, transparent)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Tile n="sparkle" c="var(--amber)" s={38} />
        <span style={{ flex: "1 1 220px" }}><b style={{ display: "block" }}>{sugeridas.length} {sugeridas.length === 1 ? "receta sugerida" : "recetas sugeridas"} por el nombre</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>Revísalas y confírmalas para que el resultado sea fiable.</span></span>
        <button disabled={busy} onClick={() => run(() => crm.saveRecetas(sugeridas.map(p => ({ producto: p.nombre, items: p.items }))), "Recetas confirmadas")} style={C.btnPrimary}><Icon n="check" s={16} w={2.4} />Confirmar todas</button>
      </section>
    )}
    <section style={C.panel}>
      <Head i="pos" t="Productos del TPV" sub="Qué descuenta cada venta. Las invitaciones también cuentan. Los bonos se descomponen en sus productos." />
      {S.productos.length === 0 && <Vacio i="pos" t="Este evento aún no tiene productos en el TPV." />}
      {S.productos.map(p => { const e = ESTADO_REC[p.estado]; return (
        <button key={p.nombre} onClick={() => setEdit(p)} style={C.listBtn}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: p.color || "var(--surface2)", flexShrink: 0, display: "grid", placeItems: "center", color: "#fff", fontWeight: 900, fontSize: 14 }}>{p.nombre.charAt(0)}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.nombre}</b>
            <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{recetaTxt(p.items, d.articulos)}</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
            <Badge c={e[1]}>{e[0]}</Badge>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{num(p.vendidas, 0)} vendidos{p.invitaciones ? ` · ${num(p.invitaciones, 0)} inv.` : ""}</span>
          </span>
        </button>); })}
    </section>
    {edit && <RecetaSheet p={edit} cfg={cfg} articulos={d.articulos.filter(a => a.activo)} busy={busy} onClose={() => setEdit(null)}
      onSave={async (items) => { const ok = await run(() => crm.saveReceta(edit.nombre, items), "Receta guardada"); if (ok) setEdit(null); }}
      onQuitar={edit.estado === "confirmada" || edit.estado === "nogasta" ? async () => { const ok = await run(() => crm.borrarReceta(edit.nombre), "Receta quitada"); if (ok) setEdit(null); } : null} />}
  </>);
}

/* ===================== MEZCLA DE LA COPA =====================
   En el TPV se vende «COPA», no «RON COLA». Para saber qué botellas se gastan (y cuánto cuesta una copa) hace falta
   el reparto entre destilados. La app lo recomienda con lo que se consumió de verdad y se cambia aquí, general o por evento. */
function MezclaCopa({ ev, events, d, S, cfg, busy, run, isMobile, ajustes, onGuardarAjustes }) {
  const [hist, setHist] = useState(null);
  const [ambito, setAmbito] = useState(() => cfg.mezclas?.eventos?.[ev.id] ? "evento" : "general");
  const [abierta, setAbierta] = useState(false);
  const [edit, setEdit] = useState({});
  const [copas, setCopas] = useState("");
  useEffect(() => { let vivo = true; crm.loadHistoricoStock().then(h => { if (vivo) setHist(h.map(x => ({ ...x, recinto: events.find(e => e.id === x.eventoId)?.venue || "" }))); }).catch(() => vivo && setHist([])); return () => { vivo = false; }; }, [ev.id]);
  const destilados = d.articulos.filter(a => a.activo && a.familia === "destilado" && Number(a.ml) > 0);
  const actual = mezclaDe(cfg, ev.id);
  const guardada = ambito === "evento" ? normalizarMezcla(cfg.mezclas?.eventos?.[ev.id]) : normalizarMezcla(cfg.mezclas?.general);
  const rec = useMemo(() => hist ? recomendarMezcla({ historico: hist, articulos: d.articulos, recinto: ev.venue }) : null, [hist, d.articulos, ev.venue]);
  useEffect(() => { setEdit(Object.fromEntries(Object.entries(guardada).map(([k, v]) => [k, String(v).replace(".", ",")]))); }, [ambito, JSON.stringify(cfg.mezclas || {})]);
  const total = Object.values(edit).reduce((t, v) => t + (parseFloat(String(v).replace(",", ".")) || 0), 0);
  const guardar = (pct) => {
    const M = { general: cfg.mezclas?.general || {}, eventos: { ...(cfg.mezclas?.eventos || {}) } };
    if (ambito === "evento") { if (pct) M.eventos[ev.id] = pct; else delete M.eventos[ev.id]; } else M.general = pct || {};
    return run(() => onGuardarAjustes({ ...ajustes, stock: { ...cfg, mezclas: M } }), pct ? "Mezcla de la copa guardada" : "Este evento vuelve a usar la mezcla general");
  };
  const deEdit = () => normalizarMezcla(Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, parseFloat(String(v).replace(",", ".")) || 0])));
  // Previsión de botellas: copas vendidas en este evento (lo del TPV en ml) o las que pongas
  const mlTpv = S.familias.find(f => f.k === "destilado")?.tpv || 0;
  const copasN = copas !== "" ? (parseInt(copas, 10) || 0) : Math.round(mlTpv / (cfg.copaMl || 50));
  const prevision = botellasPorMezcla(copasN * (cfg.copaMl || 50), actual.pct, d.articulos);
  const costeCopa = costeMlMezcla(actual.pct, d.articulos);
  const fuenteTxt = rec?.fuente === "recuentos" ? `lo que se gastó de verdad en ${rec.eventos} ${rec.eventos === 1 ? "evento" : "eventos"} con recuento${rec.delRecinto ? ` en ${ev.venue}` : ""}` : rec?.fuente === "compras" ? `lo comprado en ${rec.eventos} ${rec.eventos === 1 ? "evento" : "eventos"}${rec.delRecinto ? ` en ${ev.venue}` : ""} (aún sin recuentos sellados)` : null;
  const nombre = (id) => d.articulos.find(a => a.id === id)?.nombre || "Artículo";
  const chips = (pct) => <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{Object.entries(pct).sort((a, b) => b[1] - a[1]).map(([id, p]) => <span key={id} style={C.tag}>{nombre(id)} <b>{num(p, 1)} %</b></span>)}</div>;
  if (!destilados.length) return null;
  return (
    <section style={C.panel}>
      <Head i="bottle" c="#a855f7" t="Qué se sirve en una «copa»" sub="En el TPV se vende «COPA», no «RON COLA». Este reparto dice qué botellas se gastan y cuánto cuesta una copa." />
      {Object.keys(actual.pct).length > 0
        ? <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>{actual.de === "evento" ? `Mezcla de ${ev.name}` : "Mezcla general (todos los eventos)"}{costeCopa != null ? ` · el alcohol de una copa cuesta ≈ ${money(costeCopa * (cfg.copaMl || 50))}` : ""}</div>
            {chips(actual.pct)}
          </div>
        : <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 12 }}>Aún no hay mezcla: se usa el precio medio de todos los destilados. Ponla para afinar el coste de la copa y la previsión de botellas.</div>}
      {rec?.fuente && <div style={{ border: "1px solid color-mix(in srgb, var(--green) 45%, var(--line))", borderRadius: 14, padding: 12, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 900, marginBottom: 4 }}><Icon n="sparkle" s={16} c="var(--green)" />Recomendada</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 8 }}>Según {fuenteTxt}.</div>
        {chips(rec.pct)}
      </div>}
      {hist === null && <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>Buscando lo consumido en otros eventos…</div>}
      {hist && !rec?.fuente && <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>Para recomendarte una mezcla necesito al menos un evento con entradas de destilados (mejor con el recuento sellado).</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => setAbierta(v => !v)} style={{ ...C.btnGhost, minHeight: 44 }}><Icon n="edit" s={16} />{abierta ? "Cerrar" : "Cambiar la mezcla"}</button>
        {rec?.fuente && !abierta && <button disabled={busy} onClick={() => guardar(rec.pct)} style={{ ...C.btnPrimary, minHeight: 44 }}><Icon n="check" s={16} w={2.4} />Usar la recomendada{ambito === "evento" ? " en este evento" : ""}</button>}
      </div>
      {abierta && <div style={{ marginTop: 12 }}>
        <Seg full size="sm" valor={ambito} onChange={setAmbito} opciones={[{ k: "general", t: "Todos los eventos" }, { k: "evento", t: `Solo ${ev.name}` }]} />
        <div style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0" }}>{ambito === "evento" ? "Para este evento o zona en concreto (por ejemplo, si aquí se pide más ron). Manda sobre la general." : "Se usa en todos los eventos que no tengan la suya."}</div>
        {destilados.map(a => { const v = edit[a.id] ?? ""; const r = rec?.pct?.[a.id]; return (
          <div key={a.id} style={{ ...C.row, gap: 8 }}>
            <span style={{ minWidth: 0, flex: 1 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{formato(a)}{r ? ` · recomendado ${num(r, 1)} %` : ""}</span></span>
            <span style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}><input inputMode="decimal" value={v} placeholder="0" onChange={e => setEdit(x => ({ ...x, [a.id]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 5) }))} aria-label={`Porcentaje de ${a.nombre}`} style={{ ...C.input, width: 74, textAlign: "right", fontWeight: 900, padding: "8px 10px" }} /><b style={{ color: "var(--muted)" }}>%</b></span>
          </div>); })}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <b style={{ color: Math.abs(total - 100) < 0.6 ? "var(--green)" : "var(--amber)" }}>Suma {num(total, 1)} %{Math.abs(total - 100) >= 0.6 && total > 0 ? " · al guardar se ajusta a 100 %" : ""}</b>
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {rec?.fuente && <button type="button" onClick={() => setEdit(Object.fromEntries(Object.entries(rec.pct).map(([k, v]) => [k, String(v).replace(".", ",")])))} style={C.btnSm}>Copiar la recomendada</button>}
            {ambito === "evento" && cfg.mezclas?.eventos?.[ev.id] && <button type="button" disabled={busy} onClick={() => guardar(null)} style={C.btnSm}>Usar la general</button>}
          </span>
        </div>
        <button disabled={busy || total <= 0} onClick={async () => { if (await guardar(deEdit())) setAbierta(false); }} style={{ ...C.btnPrimary, width: "100%", minHeight: 48, marginTop: 10, opacity: total > 0 ? 1 : .45 }}>Guardar mezcla{ambito === "evento" ? ` de ${ev.name}` : ""}</button>
      </div>}
      {Object.keys(actual.pct).length > 0 && <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
          <b>Botellas que se gastan</b>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>para <input inputMode="numeric" value={copas} placeholder={String(copasN)} onChange={e => setCopas(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label="Copas" style={{ ...C.input, width: 84, textAlign: "right", fontWeight: 900, padding: "6px 8px" }} /> copas de {cfg.copaMl} ml</span>
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{copas === "" ? "Con las copas vendidas en este evento. Escribe otra cifra para preparar un pedido." : "Previsión para preparar el pedido (añade un margen por si acaso)."}</div>
        {prevision.map(x => <div key={x.a.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, padding: "4px 0", fontVariantNumeric: "tabular-nums" }}><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.a.nombre}</span><b style={{ flexShrink: 0 }}>≈ {num(x.botellas, 1)} {x.botellas === 1 ? "botella" : "botellas"}</b></div>)}
      </div>}
    </section>
  );
}

function RecetaSheet({ p, cfg, articulos, busy, onClose, onSave, onQuitar }) {
  const [items, setItems] = useState(() => (p.items || []).map(x => ({ ...x })));
  const setIt = (i, patch) => setItems(l => l.map((x, j) => j === i ? { ...x, ...patch } : x));
  const valido = items.every(it => it.familia && Number(it.cantidad) > 0);
  const fams = FAMILIAS.filter(f => !f.noAudita);
  return (
    <Sheet title={p.nombre} onClose={onClose}
      footer={<div style={{ display: "flex", gap: 8 }}>
        {onQuitar && <button disabled={busy} onClick={onQuitar} style={{ ...C.btnGhost, color: "var(--muted)" }}>Quitar</button>}
        <button disabled={!valido || busy} onClick={() => onSave(items)} style={{ ...C.btnPrimary, flex: 1, minHeight: 52, fontSize: 16, opacity: valido && !busy ? 1 : .45 }}>{busy ? "Guardando…" : items.length ? "Guardar receta" : "Guardar: no gasta stock"}</button>
      </div>}>
      <Field l="Empieza por una plantilla">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {PRESETS(cfg).map(x => <button key={x.k} type="button" onClick={() => setItems(x.items.map(i => ({ ...i })))} style={{ ...C.seg, padding: "8px 12px" }}><Icon n={x.i} s={15} c={x.c} />{x.t}</button>)}
        </div>
      </Field>
      <div style={C.label}>Cada {p.nombre.toLowerCase()} gasta</div>
      {items.length === 0 && <div style={{ ...C.empty, marginBottom: 12 }}>No gasta nada del stock (por ejemplo, una entrada o el guardarropa).</div>}
      {items.map((it, i) => { const f = famInfo(it.familia); const artsFam = articulos.filter(a => a.familia === it.familia); return (
        <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 12, marginBottom: 10, background: "var(--surface2)" }}>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8 }}>
            {fams.map(x => <button key={x.k} type="button" onClick={() => setIt(i, { familia: x.k, articuloId: undefined, cantidad: x.medida === "ml" ? (x.k === "destilado" ? cfg.copaMl : cfg.refrescoMl) : 1 })} style={{ ...C.seg, ...(it.familia === x.k ? { background: x.c, borderColor: x.c, color: "#fff" } : {}) }}><Icon n={x.i} s={14} />{x.corto}</button>)}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><input inputMode="decimal" value={String(it.cantidad ?? "").replace(".", ",")} onChange={e => setIt(i, { cantidad: parseImporte(e.target.value.replace(/[^\d.,]/g, "").slice(0, 7)) })} style={{ ...C.input, width: 90, textAlign: "right", fontWeight: 900, fontSize: 17, padding: "8px 10px" }} aria-label="Cantidad" /><b style={{ color: "var(--muted)" }}>{f.medida === "ml" ? "ml" : "ud"}</b></span>
            <select value={it.articuloId || ""} onChange={e => setIt(i, { articuloId: e.target.value || undefined })} style={{ ...C.miniSelect, flex: "1 1 160px", padding: "9px 10px" }} aria-label="Artículo concreto">
              <option value="">Cualquiera de {f.corto.toLowerCase()}</option>
              {artsFam.map(a => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
            <button type="button" onClick={() => setItems(l => l.filter((_, j) => j !== i))} aria-label="Quitar" style={{ ...C.btnSm, padding: "8px 9px", color: "var(--muted)" }}><Icon n="trash" s={15} /></button>
          </div>
        </div>); })}
      <button type="button" onClick={() => setItems(l => [...l, { familia: "destilado", cantidad: cfg.copaMl }])} style={{ ...C.btnGhost, width: "100%", marginBottom: 12 }}><Icon n="plus" s={16} />Añadir otro ingrediente</button>
      <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>«Cualquiera» descuenta de la familia: una copa genérica no dice si fue ginebra o ron, así que se compara el total de destilados. Elige un artículo solo si ese producto siempre lleva el mismo (por ejemplo, «CERVEZA» = Estrella Galicia lata).</div>
    </Sheet>
  );
}

/* ===================== RECUENTO FINAL ===================== */
function Recuento({ ev, d, S, busy, run, isMobile, ir, sala, guardarSala, Cn }) {
  const [abierto, setAbierto] = useState(null); // artículo que se está contando
  const [fam, setFam] = useState("");
  const [q, setQ] = useState("");
  const [extra, setExtra] = useState(false);
  const [pegarFin, setPegarFin] = useState(false);
  const [porVacios, setPorVacios] = useState(false);   // última forma usada en refrescos y cervezas: se mantiene al pasar a la siguiente
  const hay = useMemo(() => entreLlenasYVacias(d.movimientos), [d.movimientos]);
  const pegarFinSheet = pegarFin && <PegarNoche modo="final" ev={ev} d={d} busy={busy} run={run} sala={sala} guardarSala={guardarSala} onClose={() => setPegarFin(false)} />;
  const [confirmSellar, setConfirmSellar] = useState(false);
  const c = d.conteo;
  const lineaDe = Object.fromEntries(d.lineas.map(l => [l.articuloId, l]));
  const conMov = S.enJuego.filter(f => (f.entrada - f.devolucion) > 0 || lineaDe[f.a.id]).map(f => f.a);
  const lista = [...conMov, ...d.articulos.filter(a => lineaDe[a.id] && !conMov.some(x => x.id === a.id))];
  const faltan = lista.filter(a => !lineaDe[a.id]);
  const visibles = ordenarPorBebida(lista.filter(a => (!fam || a.familia === fam) && buscaArticulo(a, q)));
  const fams = FAMILIAS.filter(f => lista.some(a => a.familia === f.k));
  // Siguiente sin contar en el mismo orden de la lista (de la A a la Z dentro de cada tipo de bebida)
  const siguiente = (desde) => { const i = visibles.findIndex(a => a.id === desde.id); const orden = [...visibles.slice(i + 1), ...visibles.slice(0, Math.max(0, i))].filter(a => !lineaDe[a.id] && a.id !== desde.id); return orden[0] || null; };
  const sellado = c?.estado === "sellado";
  // Al sellar con «La pone la sala», lo consumido pasa solo a Gastos (o se actualiza si ya estaba).
  // Si falta algo (precio, artículo sin contar) o hay albaranes con el gasto del pedido entero, se lleva a «Lo consumido» para decidir.
  const sellar = async () => {
    const ok = await run(() => crm.sellarConteo(c.id, QUIEN), "Recuento sellado");
    if (!ok || !sala || !Cn) return ok;
    const conGasto = d.documentos.filter(x => x.estado !== "anulado" && (x.gastos || []).length > 0);
    if (!Cn.completo || conGasto.length) { ir("consumido"); return ok; }
    const aPagar = sala.conIva !== false ? Cn.conIva : Cn.base;
    await run(() => pasarBebidaAGastos({ ev, sala, Cn, guardarSala }), `Recuento sellado · ${money(aPagar)} de bebida en Gastos`);
    return ok;
  };

  if (!c) return (
    <section style={{ ...C.hero, padding: isMobile ? 18 : 26 }}>
      <Tile n="clipboard" s={52} />
      <div style={{ fontWeight: 900, fontSize: 22, marginTop: 12 }}>Recuento final</div>
      <div style={{ fontSize: 14, color: "var(--muted)", marginTop: 6, lineHeight: 1.5, maxWidth: 560 }}>Al cerrar el evento, cuenta lo que queda de cada artículo: cajas cerradas, botellas sueltas y la abierta (¼, ½ o ¾). En refrescos, cervezas y aguas puedes contar las cajas vacías si te es más fácil. No se enseña lo que debería haber, para que el recuento sea limpio.</div>
      <div style={{ fontSize: 13.5, marginTop: 12 }}><b>{lista.length}</b> {lista.length === 1 ? "artículo entró" : "artículos entraron"} en este evento.</div>
      <button disabled={busy || lista.length === 0} onClick={() => run(() => crm.empezarConteo(ev.id), "Recuento empezado")} style={{ ...C.btnPrimary, marginTop: 16, minHeight: 52, fontSize: 16, padding: "0 22px", opacity: lista.length ? 1 : .45 }}><Icon n="clipboard" s={18} />Empezar recuento</button>
      {lista.length > 0 && <button disabled={busy} onClick={() => setPegarFin(true)} style={{ ...C.btnGhost, marginTop: 10, minHeight: 50, padding: "0 18px" }}><Icon n="clipboard" s={17} />O pega el mensaje con lo que queda</button>}
      {lista.length === 0 && <div style={{ fontSize: 12.5, color: "var(--amber)", marginTop: 10, fontWeight: 700 }}>Primero apunta las entradas de mercancía.</div>}
      {pegarFinSheet}
    </section>
  );
  const pct = lista.length ? Math.round((lista.length - faltan.length) / lista.length * 100) : 0;
  return (<>
    <section style={{ ...C.panel, ...(sellado ? { borderColor: "var(--green)", background: "color-mix(in srgb, var(--green) 7%, var(--surface))" } : {}) }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}><Tile n={sellado ? "lock" : "clipboard"} c={sellado ? "var(--green)" : "var(--accent)"} s={38} />
          <span><b style={{ display: "block", fontSize: 16 }}>{sellado ? "Recuento sellado" : `Contados ${lista.length - faltan.length} de ${lista.length}`}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{sellado ? `El ${new Date(c.selladoEn).toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : faltan.length ? `Faltan ${faltan.length}` : "¡Todo contado! Ya puedes sellar."}</span></span></span>
        {sellado
          ? <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{sala ? <button onClick={() => ir("consumido")} style={C.btnPrimary}><Icon n="receipt" s={16} />Ver lo consumido</button> : <><button onClick={() => ir("resumen")} style={C.btnPrimary}><Icon n="chart" s={16} />Ver resultado</button><button onClick={() => ir("sobrante")} style={C.btnGhost}><Icon n="truck" s={16} />Lo que sobra</button></>}<button disabled={busy} onClick={() => run(() => crm.reabrirConteo(c.id), "Recuento reabierto")} style={C.btnGhost}>Reabrir</button></span>
          : <b style={{ fontSize: 20, color: faltan.length ? "var(--text)" : "var(--green)" }}>{pct} %</b>}
      </div>
      {!sellado && <div style={{ height: 10, borderRadius: 6, background: "var(--surface2)", overflow: "hidden", marginTop: 12 }}><div style={{ width: `${pct}%`, height: "100%", background: faltan.length ? "var(--accent)" : "var(--green)", transition: "width .2s" }} /></div>}
    </section>

    <section style={C.panel}>
      {!sellado && <button disabled={busy} onClick={() => setPegarFin(true)} style={{ ...C.btnGhost, width: "100%", minHeight: 50, marginBottom: 10 }}><Icon n="clipboard" s={17} />Pegar lo que queda (mensaje de WhatsApp)</button>}
      <Buscar q={q} setQ={setQ} />
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8 }}>
        <button onClick={() => setFam("")} style={{ ...C.seg, ...(fam === "" ? C.segOn : {}) }}>Todos · {lista.length}</button>
        {fams.map(f => { const n = lista.filter(a => a.familia === f.k), hechos = n.filter(a => lineaDe[a.id]).length; return <button key={f.k} onClick={() => setFam(f.k)} style={{ ...C.seg, ...(fam === f.k ? { background: f.c, borderColor: f.c, color: "#fff" } : {}) }}><Icon n={f.i} s={14} />{f.corto} · {hechos}/{n.length}</button>; })}
      </div>
      {lista.length > 0 && !visibles.length ? <Vacio i="search" t={q ? `Nada con «${q}».` : "Nada en este grupo."} /> : <PorBebida items={visibles} render={a => { const f = famInfo(a.familia), l = lineaDe[a.id]; return (
        <button key={a.id} disabled={sellado} onClick={() => setAbierto(a)} style={{ ...C.listBtn, cursor: sellado ? "default" : "pointer" }}>
          <Tile n={f.i} c={f.c} s={38} />
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{l?.vacias != null ? <b style={{ color: l.vaciasDeMas ? "var(--red)" : "var(--muted)" }}>{l.vaciasDeMas ? `Hay ${num(l.vaciasDeMas)} vacías de más: ¿falta una reposición?` : `Por vacíos: ${num(l.vacias)} ${uniTxt(a.unidad, l.vacias)} gastadas`}</b> : formato(a) || f.t}</span></span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
            {l ? <><b style={{ fontSize: 15 }}>{num(l.total)} {uniTxt(a.unidad, l.total)}</b><Badge c="var(--green)"><Icon n="check" s={11} w={2.6} />Contado</Badge></> : <Badge c="var(--amber)">Sin contar</Badge>}
          </span>
        </button>); }} />}
      {!sellado && <button onClick={() => setExtra(true)} style={{ ...C.btnSm, marginTop: 10 }}><Icon n="plus" s={14} />Contar otro artículo</button>}
    </section>

    {!sellado && (
      <div style={{ position: "sticky", bottom: 0, paddingTop: 12, paddingBottom: 4, background: "linear-gradient(transparent, var(--bg) 30%)" }}>
        <button disabled={busy} onClick={() => faltan.length ? setConfirmSellar(true) : sellar()} style={{ ...C.btnPrimary, width: "100%", minHeight: 54, fontSize: 16, background: faltan.length ? "var(--surface2)" : "var(--green)", color: faltan.length ? "var(--text)" : "#04241b", border: faltan.length ? "1px solid var(--line)" : "none" }}><Icon n="lock" s={18} />{faltan.length ? `Sellar recuento (faltan ${faltan.length})` : "Sellar recuento"}</button>
      </div>
    )}

    {pegarFinSheet}
    {abierto && <ContarSheet key={abierto.id} a={abierto} linea={lineaDe[abierto.id]} hay={hay[abierto.id] || 0} porVacios={porVacios} setPorVacios={setPorVacios} busy={busy} onClose={() => setAbierto(null)}
      onSave={async (v, seguir) => { const ok = await run(() => crm.saveLinea(c.id, abierto.id, v, QUIEN), "Contado"); if (ok) setAbierto(seguir ? siguiente(abierto) : null); }}
      onQuitar={lineaDe[abierto.id] ? async () => { const ok = await run(() => crm.borrarLinea(c.id, abierto.id), "Vuelve a sin contar"); if (ok) setAbierto(null); } : null} />}
    {extra && (
      <Sheet title="Contar otro artículo" onClose={() => setExtra(false)}>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10 }}>Por ejemplo, algo que había de antes y no se apuntó como entrada.</div>
        <ArtPicker articulos={d.articulos.filter(a => a.activo && !lista.some(x => x.id === a.id))} valor={null} onChange={(id) => { setExtra(false); setAbierto(d.articulos.find(a => a.id === id)); }} />
      </Sheet>
    )}
    {confirmSellar && (
      <Sheet title="¿Sellar con artículos sin contar?" onClose={() => setConfirmSellar(false)}
        footer={<div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirmSellar(false)} style={{ ...C.btnGhost, flex: 1 }}>Seguir contando</button><button disabled={busy} onClick={async () => { const ok = await sellar(); if (ok) setConfirmSellar(false); }} style={{ ...C.btnPrimary, flex: 1 }}>Sellar igualmente</button></div>}>
        <div style={{ fontSize: 14, lineHeight: 1.5 }}>Faltan <b>{faltan.length}</b>: {faltan.map(a => a.nombre).join(", ")}.</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 8 }}>Se quedarán como «sin contar» (no como cero) y la fiabilidad del resultado bajará. Si de verdad no queda nada, ábrelos y pulsa «No queda nada».</div>
      </Sheet>
    )}
  </>);
}

function ContarSheet({ a, linea, hay, porVacios, setPorVacios, busy, onClose, onSave, onQuitar }) {
  const f = famInfo(a.familia);
  const porCaja = a.porCaja || 1;
  // Refrescos, cervezas, aguas y energéticas: se cuenta lo que queda lleno o lo gastado (vacías), como sea más fácil
  const dosFormas = POR_VACIOS.has(a.familia) && hay > 0;
  const [vacios, setVacios] = useState(dosFormas && (linea ? linea.vacias != null : porVacios));
  const deLinea = (v) => !linea || (linea.vacias != null) !== v ? [0, 0] : v ? [linea.cajasVacias || 0, linea.sueltasVacias || 0] : [linea.cajas || 0, linea.sueltas || 0];
  const [cajas, setCajas] = useState(() => deLinea(vacios)[0]);
  const [sueltas, setSueltas] = useState(() => deLinea(vacios)[1]);
  const [abierta, setAbierta] = useState(linea?.vacias == null ? linea?.abierta || 0 : 0);
  const cambiar = (v) => { if (v === vacios) return; setVacios(v); setPorVacios(v); setCajas(deLinea(v)[0]); setSueltas(deLinea(v)[1]); setAbierta(0); };
  const conAbierta = !vacios && a.unidad === "botella" && (a.ml || 0) >= 500;
  const contado = r2(cajas * porCaja + sueltas + (vacios ? 0 : abierta));
  const total = vacios ? r2(hay - contado) : contado;
  const deMas = vacios && total < -0.001;
  return (
    <Sheet title={a.nombre} onClose={onClose}
      footer={<div style={{ display: "flex", gap: 8 }}>
        <button disabled={busy} onClick={() => onSave({ cajas: 0, sueltas: 0, abierta: 0, total: 0 }, true)} style={C.btnGhost}>No queda nada</button>
        <button disabled={busy || deMas} onClick={() => onSave(vacios ? { cajas, sueltas, abierta: 0, total, vacias: contado } : { cajas, sueltas, abierta, total }, true)} style={{ ...C.btnPrimary, flex: 1, minHeight: 54, fontSize: 16, opacity: deMas ? .45 : 1 }}>{busy ? "Guardando…" : "Guardar y siguiente"}</button>
      </div>}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}><Tile n={f.i} c={f.c} s={44} /><span style={{ fontSize: 13, color: "var(--muted)" }}>{formato(a) || f.t}</span></div>
      {dosFormas && <Field l="¿Qué estás contando?"><Seg full valor={vacios ? "vacias" : "llenas"} onChange={(k) => cambiar(k === "vacias")} opciones={[{ k: "llenas", t: "Lo que queda" }, { k: "vacias", t: "Lo gastado (vacías)" }]} />
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>{vacios ? `Cuenta las ${porCaja > 1 ? "cajas vacías y las sueltas vacías" : `${uniTxt(a.unidad, 2)} vacías`}. Lo que queda se calcula solo.` : `Cuenta ${porCaja > 1 ? "las cajas completas y las sueltas" : "lo"} que ${porCaja > 1 ? "siguen llenas" : "queda"}.`}</div></Field>}
      <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
        {porCaja > 1 && <Stepper l={vacios ? `Cajas vacías (de ${porCaja})` : `Cajas cerradas (de ${porCaja})`} v={cajas} onChange={setCajas} big />}
        <Stepper l={`${uniTxt(a.unidad, 2)} ${porCaja > 1 ? "sueltas " : ""}${vacios ? "vacías" : "llenas"}`} v={sueltas} onChange={setSueltas} big />
        {conAbierta && <Field l="Botella abierta" mb={0}><Seg full valor={String(abierta)} onChange={(k) => setAbierta(Number(k))} opciones={[{ k: "0", t: "Ninguna" }, { k: "0.25", t: "¼" }, { k: "0.5", t: "½" }, { k: "0.75", t: "¾" }]} /></Field>}
      </div>
      <div style={{ textAlign: "center", padding: "12px", borderRadius: 14, background: `color-mix(in srgb, ${f.c} 12%, var(--surface2))` }}>
        {deMas ? <span style={{ fontSize: 14, fontWeight: 800, color: "var(--red)" }}>Hay {num(contado)} vacías y solo entraron {num(hay)}. Repasa la cuenta o apunta antes la reposición que falta.</span> : <>
          {vacios && <div style={{ fontSize: 13.5, marginBottom: 4 }}>Entraron {num(hay)} − gastado <b>{num(contado)}</b></div>}
          <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700 }}>Queda </span><b style={{ fontSize: 26 }}>{num(total)} {uniTxt(a.unidad, total)}</b></>}
      </div>
      {onQuitar && <button disabled={busy} onClick={onQuitar} style={{ ...C.btnSm, marginTop: 12, color: "var(--muted)" }}>Dejar como sin contar</button>}
    </Sheet>
  );
}

/* ===================== LO CONSUMIDO (la bebida la pone la sala) ===================== */
// Producto a producto: lo que entró − lo devuelto − lo que queda = consumido × su precio = a pagar. Con un toque pasa a Gastos.
// Lo consumido pasa a Gastos («Barra y producto», un gasto por tipo de IVA). Si ya estaba, se actualiza (nunca se duplica).
// conGasto + quitarAlbaran: los albaranes que crearon un gasto por el pedido entero se quitan (contarían dos veces).
async function pasarBebidaAGastos({ ev, sala, Cn, conGasto = [], quitarAlbaran = false, guardarSala }) {
  const conIva = sala.conIva !== false;
  const aPagar = conIva ? Cn.conIva : Cn.base;
  const actuales = Object.fromEntries((await crm.loadGastosEvento(ev.id)).map(g => [g.id, g]));
  const antes = sala.gastos || {};
  const grupos = (conIva ? Cn.ivas : [{ pct: 0, base: Cn.base, cuota: 0 }]).filter(v => v.base !== 0);
  const nuevos = {};
  for (const v of grupos) {
    const ex = actuales[antes[v.pct]];
    const g = await crm.saveGasto({
      ...(ex || {}), id: ex?.id, eventoId: ev.id, tipo: ex?.tipo || "normal", categoria: ex?.categoria || "Barra y producto",
      concepto: ex?.concepto || `Bebida consumida${grupos.length > 1 ? ` (IVA ${v.pct} %)` : ""}`, proveedor: ex?.proveedor || "",
      previsto: ex?.previsto ?? null, real: r2(v.base + (conIva ? v.cuota : 0)), estado: ex?.estado === "pagado" ? "pagado" : "confirmado",
      fecha: ex?.fecha || new Date().toISOString().slice(0, 10), iva: conIva ? v.pct : 0, factura: conIva,
      nota: "Desde Stock: lo consumido (stock inicial y reposiciones − lo que queda).",
    });
    nuevos[v.pct] = g.id;
  }
  const vivos = new Set(Object.values(nuevos));
  for (const id of Object.values(antes)) if (!vivos.has(id) && actuales[id]) await crm.deleteGasto(id);
  if (quitarAlbaran) for (const x of conGasto) {
    for (const id of x.gastos) if (actuales[id] && !vivos.has(id)) await crm.deleteGasto(id);
    await crm.actualizarDocumento(x.id, { gastos: [] });
  }
  await guardarSala({ on: true, gastos: nuevos, pasado: aPagar });
  return aPagar;
}

function Consumido({ ev, d, cfg, busy, run, isMobile, ir, sala, guardarSala, Cn, onRecargarCRM, ajustes, onGuardarAjustes, cajas }) {
  const [precio, setPrecio] = useState(null);     // artículo al que se le pone precio
  const [quitarAlbaran, setQuitarAlbaran] = useState(true);
  const [qc, setQc] = useState("");
  const En = useMemo(() => entradasNoche(d.movimientos), [d.movimientos]);
  if (!sala || !Cn) return <section style={C.panel}><Vacio i="receipt" t="Solo para eventos en los que la bebida la pone la sala." sub="Elígelo arriba, en el resumen del stock." /></section>;
  const conIva = sala.conIva !== false;
  const aPagar = conIva ? Cn.conIva : Cn.base;
  const sellado = d.conteo?.estado === "sellado";
  const enGastos = sellado && sala.pasado != null && Math.abs(sala.pasado - aPagar) < 0.005;
  // Albaranes de este evento que ya crearon un gasto por el pedido entero: con lo consumido contarían dos veces
  const conGasto = d.documentos.filter(x => x.estado !== "anulado" && (x.gastos || []).length > 0);
  const listo = sellado && Cn.completo;
  const pasar = () => run(() => pasarBebidaAGastos({ ev, sala, Cn, conGasto, quitarAlbaran, guardarSala }), `${money(aPagar)} en Gastos como «Barra y producto»`);

  const cant = (a, v) => `${num(v)} ${uniTxt(a.unidad, v)}`;
  // Precio con sus decimales si no es exacto al céntimo (12,375 €), para que la cuenta se pueda comprobar con la calculadora
  const pTxt = (p) => Math.abs(p * 100 - Math.round(p * 100)) > 1e-6 ? `${p.toLocaleString("es-ES", { maximumFractionDigits: 4 })} €` : money(p);
  return (<>
    <section style={{ ...C.hero, padding: isMobile ? 16 : 22 }}>
      <div style={C.label}>A pagar a la sala por la bebida</div>
      <div style={{ fontSize: isMobile ? 40 : 52, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4 }}>{money(aPagar)}</div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,minmax(0,1fr))", gap: 8, marginTop: 12 }}>
        <Dato l="Sin IVA" v={money(Cn.base)} />
        {conIva && <Dato l={Cn.ivas.length > 1 ? `IVA (${Cn.ivas.map(v => `${v.pct} %`).join(" + ")})` : `IVA ${Cn.ivas[0]?.pct ?? ""} %`} v={money(Cn.cuota)} />}
        <Dato l={conIva ? "Total con IVA" : "Total"} v={money(aPagar)} />
      </div>
      <label style={{ ...C.toggleRow, marginTop: 12 }}><span><b style={{ display: "block" }}>La sala me cobra el IVA</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{conIva ? "Con factura: 10 % refrescos y agua, 21 % alcohol (o el de su albarán)" : "Sin IVA: se paga el precio tal cual"}</span></span><Switch on={conIva} onClick={() => !busy && run(() => guardarSala({ conIva: !conIva }))} /></label>
    </section>

    {(Cn.sinContar.length > 0 || Cn.sinPrecio.length > 0 || Cn.negativos.length > 0 || !sellado) && (
      <section style={{ ...C.panel, borderColor: "var(--amber)" }}>
        <Head i="alert" c="var(--amber)" t="Antes de pasarlo a Gastos" sub="Cuando esté todo, el total es el definitivo." />
        {Cn.sinContar.length > 0 && <Check ok={false} t={`Sin contar: ${Cn.sinContar.map(f => f.a.nombre).join(", ")}`} accion={["Contar", () => ir("recuento")]} />}
        {Cn.negativos.length > 0 && <Check ok={false} t={`Quedan más de los que entraron: ${Cn.negativos.map(f => f.a.nombre).join(", ")}. Revisa el recuento o apunta la entrada que falta.`} accion={["Revisar", () => ir("recuento")]} />}
        {Cn.sinPrecio.length > 0 && <Check ok={false} t={`Sin precio: ${Cn.sinPrecio.map(f => f.a.nombre).join(", ")}`} accion={["Poner precio", () => setPrecio(Cn.sinPrecio[0].a)]} />}
        {!sellado && <Check ok={false} t="Recuento sin sellar" accion={["Ir al recuento", () => ir("recuento")]} />}
      </section>
    )}

    <section style={C.panel}>
      <Head i="receipt" t="Producto a producto" sub="Entró − devuelto − queda = consumido · × precio sin IVA = a pagar" />
      {Cn.filas.length === 0 && <Vacio i="plus" t="Aún no hay stock inicial." sub="Sube el albarán o apunta lo que te deja la sala en «Stock inicial»." />}
      {Cn.filas.length > 0 && <Buscar q={qc} setQ={setQc} />}
      {Cn.filas.length > 0 && !Cn.filas.some(f => buscaArticulo(f.a, qc)) && <Vacio i="search" t={`Nada con «${qc}».`} />}
      <PorBebida items={Cn.filas.filter(f => buscaArticulo(f.a, qc))} art={f => f.a} render={f => { const fam = famInfo(f.a.familia); return (
        <div key={f.a.id} style={{ ...C.row, alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <span style={{ display: "flex", gap: 10, minWidth: 0, flex: "1 1 220px" }}>
            <Tile n={fam.i} c={fam.c} s={36} />
            <span style={{ minWidth: 0 }}>
              <b style={{ display: "block", fontSize: 14.5 }}>{f.a.nombre}</b>
              <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>Entró {num(f.entro)}{En[f.a.id]?.repuesto ? ` (inicial ${num(En[f.a.id].inicial)} + repuesto ${num(En[f.a.id].repuesto)})` : ""}{f.devuelto ? ` · devuelto ${num(f.devuelto)}` : ""} · queda {f.final == null ? "sin contar" : num(f.final)}</span>
              {f.precios.length > 1 && <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>Precio medio de sus albaranes ({f.precios.map(pTxt).join(" y ")})</span>}
            </span>
          </span>
          <span style={{ textAlign: "right", flexShrink: 0, marginLeft: "auto" }}>
            {f.sinContar ? <Badge c="var(--amber)">Sin contar</Badge>
              : f.negativo ? <Badge c="var(--red)">Revisa el recuento</Badge>
              : <b style={{ display: "block", fontSize: 14.5 }}>{cant(f.a, f.consumo)}</b>}
            {f.sinPrecio
              ? <button onClick={() => setPrecio(f.a)} style={{ ...C.btnSm, marginTop: 4 }}>Poner precio</button>
              : sala
                ? <button onClick={() => setPrecio(f.a)} aria-label={`Cambiar el precio de ${f.a.nombre}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 0 0 8px", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, color: "var(--muted)" }}>× <span style={{ textDecoration: "underline dotted", textUnderlineOffset: 3 }}>{pTxt(f.precio)}</span><Icon n="edit" s={13} c="var(--accent)" />{f.total != null ? <> = <b style={{ color: "var(--text)", fontSize: 14 }}>{money(f.total)}</b></> : ""}</button>
                : <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>× {pTxt(f.precio)}{f.total != null ? <> = <b style={{ color: "var(--text)", fontSize: 14 }}>{money(f.total)}</b></> : ""}</span>}
          </span>
        </div>); }} />
      {Cn.filas.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 0 0", borderTop: "2px solid var(--text)", marginTop: 4, fontWeight: 900, fontSize: 16 }}><span>Total sin IVA</span><span>{money(Cn.base)}</span></div>}
    </section>

    <section style={C.panel}>
      <Head i="wallet" t="Pasar a Gastos" sub="Se crea (o se actualiza) el gasto «Bebida consumida» en Barra y producto. Los ingresos y las cajas siguen como siempre." />
      {conGasto.length > 0 && !enGastos && (
        <label style={{ ...C.toggleRow, marginBottom: 10 }}><span><b style={{ display: "block", color: "var(--amber)" }}>Quitar el gasto del pedido entero</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Al subir {conGasto.map(x => x.numero || "el albarán").join(", ")} se creó un gasto por todo lo que entró. Si no se quita, la bebida contaría dos veces.</span></span><Switch on={quitarAlbaran} onClick={() => setQuitarAlbaran(v => !v)} /></label>
      )}
      {enGastos
        ? <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--green)", fontWeight: 800 }}><Icon n="check" s={18} w={2.6} />Ya está en Gastos: {money(sala.pasado)}</div>
        : <button disabled={!listo || busy || !(aPagar > 0)} onClick={pasar} style={{ ...C.btnPrimary, width: "100%", minHeight: 54, fontSize: 16, opacity: listo && !busy && aPagar > 0 ? 1 : .45 }}>
            <Icon n="wallet" s={18} />{busy ? "Guardando…" : sala.pasado != null ? `Actualizar en Gastos: ${money(aPagar)}` : `Pasar ${money(aPagar)} a Gastos`}</button>}
      {!listo && !enGastos && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8, textAlign: "center" }}>Se activa con el recuento sellado y todo contado y con precio.</div>}
    </section>

    {d.conteo && <MediasNoche ev={ev} filas={Cn.filas} coste={aPagar} conIva={conIva} cfg={cfg} ajustes={ajustes} onGuardarAjustes={onGuardarAjustes} cajas={cajas} busy={busy} run={run} isMobile={isMobile} />}

    {precio && <PrecioNoche a={precio} actual={sala.precios?.[precio.id]} busy={busy} onClose={() => setPrecio(null)}
      onSave={async (p) => { const ok = await run(() => guardarSala({ precios: { ...(sala.precios || {}), [precio.id]: { ...(sala.precios?.[precio.id] || {}), precio: p } } }), "Precio de la noche guardado"); if (ok) setPrecio(null); }} />}
  </>);
}
/* ===================== CATÁLOGO ===================== */
function Catalogo({ d, busy, run, isMobile, ajustes, onGuardarAjustes }) {
  const [edit, setEdit] = useState(null);
  const [verOcultos, setVerOcultos] = useState(false);
  const activos = d.articulos.filter(a => a.activo), ocultos = d.articulos.filter(a => !a.activo);
  const tieneMonteagudo = d.articulos.some(a => a.proveedor === "Monteagudo");
  // Los de Monteagudo que ya están (por código o porque ya tienes esa misma bebida) no se vuelven a crear
  const sembrar = () => run(() => crm.sembrarCatalogo(CATALOGO_MONTEAGUDO.filter(x => !d.articulos.some(a => a.codigo === x.codigo && a.proveedor === x.proveedor) && !bebidaExistente(x, d.articulos))), "Catálogo de Monteagudo cargado");
  const nuevo = () => setEdit({ nombre: "", familia: "destilado", unidad: "botella", ml: 700, porCaja: 1, coste: null, retornable: false, activo: true });
  if (!d.articulos.length) return (
    <section style={{ ...C.hero, padding: isMobile ? 18 : 26 }}>
      <Tile n="box" s={52} />
      <div style={{ fontWeight: 900, fontSize: 22, marginTop: 12 }}>Empieza con tu catálogo</div>
      <div style={{ fontSize: 14, color: "var(--muted)", marginTop: 6, lineHeight: 1.5, maxWidth: 580 }}>He preparado los <b style={{ color: "var(--text)" }}>32 artículos de Distribuciones Monteagudo</b> que salen en tus facturas, con su código, formato (70 cl, 1 L, caja de 24…) y el coste por botella sin IVA. Después puedes cambiar lo que quieras.</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
        <button disabled={busy} onClick={sembrar} style={{ ...C.btnPrimary, minHeight: 50, padding: "0 20px" }}><Icon n="box" s={18} />Cargar catálogo de Monteagudo</button>
        <button onClick={nuevo} style={C.btnGhost}><Icon n="plus" s={16} />Crear a mano</button>
      </div>
    </section>
  );
  return (<>
    <BebidasRepetidas d={d} busy={busy} run={run} ajustes={ajustes} onGuardarAjustes={onGuardarAjustes} />
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button onClick={nuevo} style={C.btnPrimary}><Icon n="plus" s={16} w={2.4} />Nuevo artículo</button>
      {!tieneMonteagudo && <button disabled={busy} onClick={sembrar} style={C.btnGhost}><Icon n="box" s={16} />Añadir los de Monteagudo</button>}
    </div>
    {FAMILIAS.map(f => { const xs = ordenarPorBebida(activos.filter(a => a.familia === f.k)); if (!xs.length) return null; return (
      <section key={f.k} style={C.panel}>
        <Head i={f.i} c={f.c} t={f.t} sub={`${xs.length} ${xs.length === 1 ? "artículo" : "artículos"}${f.noAudita ? " · no cuentan como bebida" : ""}`} />
        {xs.map(a => (
          <button key={a.id} onClick={() => setEdit(a)} style={C.listBtn}>
            <Tile n={f.i} c={f.c} s={34} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b>
              <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{formato(a) && <span>{formato(a)}</span>}{a.codigo && <span>cód. {a.codigo}</span>}{a.confirmar && <Badge c="var(--amber)">Confirmar con proveedor</Badge>}</span>
            </span>
            <span style={{ textAlign: "right", flexShrink: 0 }}>{a.coste != null ? <><b style={{ display: "block", fontSize: 14.5 }}>{money(a.coste)}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>por {uniTxt(a.unidad, 1)}</span></> : <span style={{ fontSize: 12, color: "var(--muted)" }}>Sin coste</span>}</span>
          </button>))}
      </section>); })}
    {ocultos.length > 0 && <div><button onClick={() => setVerOcultos(v => !v)} style={{ ...C.btnSm, color: "var(--muted)" }}><Icon n={verOcultos ? "eyeOff" : "eye"} s={14} />{verOcultos ? "Ocultar" : "Ver"} artículos ocultos ({ocultos.length})</button>
      {verOcultos && <section style={{ ...C.panel, marginTop: 8 }}>{ocultos.map(a => <button key={a.id} onClick={() => setEdit(a)} style={{ ...C.listBtn, opacity: .6 }}><Tile n={famInfo(a.familia).i} c={famInfo(a.familia).c} s={30} /><span style={{ flex: 1 }}>{a.nombre}</span><Icon n="right" s={16} c="var(--muted)" /></button>)}</section>}</div>}
    {edit && <ArtSheet a={edit} articulos={d.articulos} busy={busy} onClose={() => setEdit(null)} onSave={async (x) => { const ok = await run(() => crm.saveArticulo(x), x.id ? "Artículo guardado" : "Artículo creado"); if (ok) setEdit(null); }} />}
  </>);
}

// Aplica un formato típico; si es PET y el nombre no lo dice, se añade para que se vea el envase
const formatoA = (t, nombre) => ({ unidad: t.unidad, ml: String(t.ml), porCaja: String(t.porCaja), retornable: !!t.retornable,
  ...(t.pet && nombre && !/\bPET\b/i.test(nombre) ? { nombre: `${nombre.trim()} PET` } : {}) });
function ArtSheet({ a, articulos = [], busy, onClose, onSave }) {
  const isMobile = useIsMobile();
  const [f, setF] = useState(() => ({ ...a, coste: a.coste != null ? String(a.coste).replace(".", ",") : "", ml: a.ml != null ? String(a.ml) : "", porCaja: String(a.porCaja || 1) }));
  const set = (p) => setF(x => ({ ...x, ...p }));
  const fam = famInfo(f.familia);
  // ¿Ya existe esta misma bebida (mismo producto, tamaño y envase)? Entonces no se crea otra
  // (al editar una que ya estaba repetida, se deja guardar mientras no le cambies nombre ni tamaño; para eso está «Unir»)
  const cambiaBebida = !a.id || f.nombre.trim() !== String(a.nombre || "").trim() || String(f.ml || "") !== String(a.ml ?? "") || f.familia !== a.familia || (a.activo === false && f.activo !== false);
  const repetida = cambiaBebida && f.activo !== false && f.nombre.trim() ? bebidaExistente({ ...f, ml: f.ml === "" ? null : Number(f.ml) }, articulos) : null;
  const valido = f.nombre.trim().length > 0 && !repetida;
  const costeN = f.coste === "" ? null : parseImporte(f.coste);
  const porCaja = Math.max(1, parseInt(f.porCaja, 10) || 1);
  const Chips = ({ vals, v, onPick, fmt }) => <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>{vals.map(x => <button key={x} type="button" onClick={() => onPick(String(x))} style={{ ...C.seg, ...(String(v) === String(x) ? C.segOn : {}) }}>{fmt(x)}</button>)}</div>;
  return (
    <Sheet title={a.id ? "Editar artículo" : "Nuevo artículo"} onClose={onClose}
      footer={<button disabled={!valido || busy} onClick={() => onSave({ ...f, coste: costeN, ml: f.ml === "" ? null : parseImporte(f.ml), porCaja })} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: valido && !busy ? 1 : .45 }}>{busy ? "Guardando…" : repetida ? "Ya existe esta bebida" : valido ? "Guardar" : "Escribe el nombre"}</button>}>
      <Field l="Nombre"><input autoFocus={!a.id} value={f.nombre} maxLength={80} onChange={e => set({ nombre: e.target.value })} placeholder="Ej.: Ginebra Larios 1 L" style={C.input} /></Field>
      {repetida && <div role="alert" style={{ background: "var(--surface2)", border: "1px solid var(--amber)", borderRadius: 12, padding: "10px 12px", marginBottom: 12, fontSize: 13.5, lineHeight: 1.45 }}>
        <b style={{ display: "block", color: "var(--amber)" }}>Ya tienes «{repetida.nombre}»{formato(repetida) ? ` (${formato(repetida)})` : ""}</b>
        Es la misma bebida y el mismo tamaño. Usa esa para no tenerla dos veces. Si es otro tamaño o envase, cambia los ml o pon «lata», «PET» o «retornable» en el nombre.
      </div>}
      <Field l="Familia"><IconGrid cols={isMobile ? 4 : 4} items={FAMILIAS.map(x => ({ k: x.k, t: x.corto, i: x.i, c: x.c }))} valor={f.familia} onChange={(k) => { const t = !a.id && FORMATOS_TIPICOS[k]?.[0]; set({ familia: k, ...(t ? formatoA(t, f.nombre) : {}) }); }} /></Field>
      {FORMATOS_TIPICOS[f.familia] && <Field l="Formatos habituales (toca uno para rellenarlo)">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {FORMATOS_TIPICOS[f.familia].map(t => { const on = f.unidad === t.unidad && String(f.ml) === String(t.ml) && String(f.porCaja) === String(t.porCaja) && !!f.retornable === !!t.retornable; return (
            <button key={t.t} type="button" onClick={() => set(formatoA(t, f.nombre))} style={{ ...C.seg, minHeight: 40, ...(on ? C.segOn : {}) }}>{t.t}</button>); })}
        </div>
      </Field>}
      <Field l="Se cuenta por"><Seg full size="sm" valor={f.unidad} onChange={(k) => set({ unidad: k })} opciones={UNIDADES.filter(u => u.k !== "caja" || f.familia === "envase").map(u => ({ k: u.k, t: u.t }))} /></Field>
      {fam.medida === "ml" || ["botella", "lata", "brik", "barril"].includes(f.unidad) ? <Field l="Contenido de cada una (ml)">
        <Chips vals={[200, 237, 250, 330, 500, 700, 750, 1000, 1500, 2000]} v={f.ml} onPick={(v) => set({ ml: v })} fmt={(x) => x >= 1000 ? `${String(x / 1000).replace(".", ",")} L` : `${x} ml`} />
        <input inputMode="numeric" value={f.ml} onChange={e => set({ ml: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="ml" style={{ ...C.input, width: 140 }} />
      </Field> : null}
      <Field l="Unidades por caja">
        <Chips vals={[1, 6, 12, 24]} v={f.porCaja} onPick={(v) => set({ porCaja: v })} fmt={(x) => x === 1 ? "Sueltas" : `Caja de ${x}`} />
        <input inputMode="numeric" value={f.porCaja} onChange={e => set({ porCaja: e.target.value.replace(/\D/g, "").slice(0, 4) })} style={{ ...C.input, width: 140 }} aria-label="Unidades por caja" />
      </Field>
      <Field l={`Coste por ${uniTxt(f.unidad, 1)}, sin IVA`}>
        <MoneyInput value={f.coste} onChange={(v) => set({ coste: v })} placeholder="0,00" />
        {costeN != null && porCaja > 1 && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>= {money(costeN * porCaja)} la caja de {porCaja}</div>}
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field l="Proveedor"><input value={f.proveedor || ""} maxLength={80} onChange={e => set({ proveedor: e.target.value })} style={C.input} /></Field>
        <Field l="Código del proveedor"><input value={f.codigo || ""} maxLength={40} onChange={e => set({ codigo: e.target.value })} style={{ ...C.input, fontFamily: "monospace" }} /></Field>
      </div>
      <label style={{ ...C.toggleRow, marginBottom: 12 }}><span>Cristal retornable (la caja lleva fianza)<span style={{ display: "block", fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>{materialDe({ ...f, ml: Number(f.ml) || null }) ? `Envase: ${materialDe({ ...f, ml: Number(f.ml) || null })}` : "Las latas, el PET y los briks no son retornables."}</span></span><Switch on={!!f.retornable} onClick={() => set({ retornable: !f.retornable })} /></label>
      <label style={{ ...C.toggleRow, marginBottom: 12 }}><span>Pendiente de confirmar con el proveedor</span><Switch on={!!f.confirmar} onClick={() => set({ confirmar: !f.confirmar })} /></label>
      {a.id && <label style={{ ...C.toggleRow, marginBottom: 4 }}><span>Visible en el catálogo</span><Switch on={f.activo !== false} onClick={() => set({ activo: f.activo === false })} /></label>}
    </Sheet>
  );
}
