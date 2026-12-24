// ===================== CRM · STOCK · CATÁLOGO DE LA NOCHE (pantallas) =====================
// Fiestas en las que la bebida la pone la sala y no hay albarán: se pega el stock inicial tal cual llega en el mensaje
// y los precios se ponen a mano, se pegan o se importan de la tarifa (PDF, Excel o CSV). Cada fiesta tiene sus marcas
// y sus precios: nada se comparte con otras fiestas.
import React, { useMemo, useState } from "react";
import * as crm from "./crmdb";
import { money, parseImporte, C, Icon, Tile, Badge, Head, Sheet, Field, MoneyInput, useIsMobile } from "./ui";
import { Vacio, Switch } from "./Ingresos";
import { famInfo, uniTxt, num, IVA_FAMILIA, articuloDesdeLinea, compararArticulos, entradasNoche, ordenarPorBebida, buscaArticulo, bebidaExistente, bebidasRepetidas, pasarSala, formato } from "./stockModelo";
import { leerPdf } from "./facturaPdf";
import { normalizar, nombreLibre, buscarProductos, reconocer } from "./marcas";
import { cruzarConNoche, sumarPorArticulo, interpretarLista, tarifaDeTexto, tarifaDeCsv, tarifaDeXlsx, tarifaDePdf, emparejarTarifa, precioUnidad, articulosNoche } from "./stockNoche";

const QUIEN = "Admin";
const CONF = { alta: ["Seguro", "var(--green)"], media: ["¿Es este?", "var(--amber)"], duda: ["Elige cuál", "var(--amber)"], nueva: ["Nuevo", "var(--accent)"], fuera: ["No está en el stock", "var(--muted)"] };
const pTxt = (p) => Math.abs(p * 100 - Math.round(p * 100)) > 1e-6 ? `${p.toLocaleString("es-ES", { maximumFractionDigits: 4 })} €` : money(p);
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
async function cargarPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const w = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  return pdfjs;
}
// Guarda precios y elecciones de la noche sin perder lo que ya había
const guardarNoche = (sala, guardarSala, { precios = {}, alias = {} }) => guardarSala({ precios: { ...(sala.precios || {}), ...precios }, alias: { ...(sala.alias || {}), ...alias } });
// Crea el artículo de un producto pegado o de la tarifa (sin precio de catálogo: el precio es de la noche)
// Si ya existe la misma bebida (mismo producto, tamaño y envase) se usa esa: nunca dos «Ron Negrita 70 cl»
async function crearArticulo({ nombre, familia, unidad, ml, porCaja = 1, confirmar = false }, articulos = []) {
  const base = articuloDesdeLinea(nombre, "", "");
  const ya = bebidaExistente({ nombre, familia: familia || base.familia, unidad: unidad || base.unidad, ml: ml ?? base.ml }, articulos);
  if (ya) return ya;
  return crm.saveArticulo({ nombre: String(nombre).slice(0, 80), familia: familia || base.familia, unidad: unidad || base.unidad, ml: ml ?? base.ml, porCaja: porCaja > 1 ? porCaja : 1, coste: null, retornable: false, activo: true, confirmar, proveedor: "" });
}

/* ===================== VISTA: CATÁLOGO DE LA NOCHE ===================== */
export function CatalogoNoche({ ev, d, busy, run, isMobile, sala, guardarSala, ir, ajustes, onGuardarAjustes }) {
  const [pegar, setPegar] = useState(false);
  const [importar, setImportar] = useState(null);   // "archivo" | "pegar"
  const [precio, setPrecio] = useState(null);
  const precios = sala?.precios || {};
  const noche = articulosNoche({ articulos: d.articulos, movimientos: d.movimientos, precios });
  const anulados = new Set(d.movimientos.filter(m => m.tipo === "anulacion").map(m => m.anulaId));
  const entro = {};
  d.movimientos.forEach(m => { if ((m.tipo === "entrada" || m.tipo === "traspaso_entrada") && !anulados.has(m.id)) entro[m.articuloId] = (entro[m.articuloId] || 0) + m.cantidad; });
  const sinPrecio = noche.filter(a => precios[a.id]?.precio == null);
  const valor = noche.reduce((t, a) => t + (entro[a.id] || 0) * (precios[a.id]?.precio || 0), 0);
  const filas = [...noche].sort((a, b) => (precios[a.id] ? 1 : 0) - (precios[b.id] ? 1 : 0) || compararArticulos(a, b));
  if (!sala) return <section style={C.panel}><Vacio i="box" t="Esta pantalla es para eventos en los que la bebida la pone la sala." sub="Elígelo en Stock: «La pone la sala»." /></section>;
  return (<>
    <section style={{ ...C.hero, padding: isMobile ? 16 : 22 }}>
      <div style={C.label}>Bebidas y precios · {ev.name}</div>
      <div style={{ fontSize: isMobile ? 34 : 44, fontWeight: 740, letterSpacing: "-.02em", lineHeight: 1.05, marginTop: 4 }}>{noche.length ? money(valor) : "Sin productos"}</div>
      <div style={{ marginTop: 8 }}><Badge c="var(--accent)"><Icon n="lock" s={12} w={2.2} />Solo de este evento</Badge></div>
      <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 6 }}>{noche.length ? `Stock inicial a precio de la noche, sin IVA · ${noche.length} ${noche.length === 1 ? "producto" : "productos"}` : "Añade el stock inicial y los precios de este evento."}</div>
      <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>Este stock y estos precios son solo de <b style={{ color: "var(--text)" }}>{ev.name}</b>: no cambian los de otros eventos.</div>
      {sinPrecio.length > 0 && <div style={{ fontSize: 13, color: "var(--amber)", fontWeight: 680, marginTop: 6 }}>{sinPrecio.length} sin precio: sin él no se puede calcular lo consumido.</div>}
    </section>

    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,minmax(0,1fr))", gap: 8 }}>
      <Accion i="clipboard" c="var(--accent)" solid t="Añadir stock inicial" sub="Escribe o pega la lista de bebidas con sus cantidades" onClick={() => setPegar(true)} />
      <Accion i="file" c="#3b82f6" t="Importar precios" sub="Tarifa de este evento en PDF, Excel o CSV" onClick={() => setImportar("archivo")} />
      <Accion i="copy" c="#a855f7" t="Añadir lista de precios" sub="Escríbela o pégala desde Excel" onClick={() => setImportar("pegar")} />
    </div>

    <BebidasRepetidas d={d} busy={busy} run={run} ajustes={ajustes} onGuardarAjustes={onGuardarAjustes} />

    <section style={C.panel}>
      <Head i="box" t="Productos y precios" sub="Toca un precio para cambiarlo. Es el precio por unidad sin IVA y solo vale para este evento." />
      {filas.length === 0 && <Vacio i="clipboard" t="Aún no hay productos en este evento." sub="Empieza añadiendo el stock inicial. Los precios los puedes poner antes o después." />}
      {filas.map(a => { const fam = famInfo(a.familia), p = precios[a.id]; return (
        <div key={a.id} style={{ ...C.row, alignItems: "center", gap: 10 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
            <Tile n={fam.i} c={fam.c} s={36} />
            <span style={{ minWidth: 0 }}>
              <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b>
              <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{entro[a.id] ? `Stock inicial ${num(entro[a.id])} ${uniTxt(a.unidad, entro[a.id])}` : "Sin stock apuntado"}{p?.linea ? ` · tarifa: ${p.linea}` : ""}</span>
            </span>
          </span>
          {p?.precio != null
            ? <button onClick={() => setPrecio(a)} aria-label={`Cambiar el precio de ${a.nombre}`} style={{ ...C.btnSm, fontWeight: 740, flexShrink: 0 }}>{pTxt(p.precio)}<Icon n="edit" s={14} c="var(--accent)" /></button>
            : <button onClick={() => setPrecio(a)} style={{ ...C.btnSm, color: "var(--amber)", border: "1px solid var(--amber)", flexShrink: 0 }}><Icon n="plus" s={14} />Precio</button>}
        </div>); })}
    </section>
    {noche.length > 0 && <button onClick={() => ir("resumen")} style={{ ...C.btnGhost, width: "100%", minHeight: 48 }}><Icon n="right" s={16} />Listo, volver a Stock</button>}

    {pegar && <PegarStock ev={ev} d={d} busy={busy} run={run} sala={sala} guardarSala={guardarSala} onClose={() => setPegar(false)} />}
    {importar && <ImportarPrecios modo={importar} ev={ev} d={d} busy={busy} run={run} sala={sala} guardarSala={guardarSala} onClose={() => setImportar(null)} />}
    {precio && <PrecioNoche a={precio} actual={precios[precio.id]} busy={busy} onClose={() => setPrecio(null)}
      onSave={async (p) => { const ok = await run(() => guardarNoche(sala, guardarSala, { precios: { [precio.id]: { ...(precios[precio.id] || {}), precio: p } } }), "Precio de la noche guardado"); if (ok) setPrecio(null); }} />}
  </>);
}

export const Accion = ({ i, c, t, sub, onClick, solid }) => (
  <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", minHeight: 64, borderRadius: 16, cursor: "pointer", textAlign: "left", minWidth: 0,
    border: solid ? "none" : `1px solid color-mix(in srgb, ${c} 45%, var(--line))`, background: solid ? c : "var(--surface)", color: solid ? "#fff" : "var(--text)" }}>
    <span style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", flexShrink: 0, background: solid ? "rgba(255,255,255,.2)" : `color-mix(in srgb, ${c} 18%, transparent)`, color: solid ? "#fff" : c }}><Icon n={i} s={20} w={2.2} /></span>
    <span style={{ minWidth: 0 }}><span style={{ display: "block", fontWeight: 740, fontSize: 15.5 }}>{t}</span><span style={{ display: "block", fontSize: 12.5, opacity: .85 }}>{sub}</span></span>
  </button>
);

/* ===================== PRECIO A MANO ===================== */
export function PrecioNoche({ a, actual, busy, onClose, onSave }) {
  const [v, setV] = useState(actual?.precio != null ? actual.precio.toFixed(Math.abs(actual.precio * 100 - Math.round(actual.precio * 100)) > 1e-6 ? 4 : 2).replace(".", ",") : "");
  const [conIva, setConIva] = useState(false);
  const iva = IVA_FAMILIA[a.familia] ?? 21;
  const c = parseImporte(v);
  const base = precioUnidad({ precio: c, conIva, iva });
  const ok = v !== "" && c >= 0;
  return (
    <Sheet title={`Precio de ${a.nombre}`} onClose={onClose}
      footer={<button disabled={!ok || busy} onClick={() => onSave(base)} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: ok && !busy ? 1 : .45 }}>{busy ? "Guardando…" : "Guardar precio de la noche"}</button>}>
      <Field l={`Precio por ${uniTxt(a.unidad, 1)}`}><MoneyInput value={v} onChange={setV} autoFocus big /></Field>
      <label style={{ ...C.toggleRow, marginBottom: 12 }}><span><b style={{ display: "block" }}>Este precio lleva IVA</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{conIva ? `Se guarda sin el ${iva} %: ${pTxt(base)}` : "Se guarda sin añadir IVA"}</span></span><Switch on={conIva} onClick={() => setConIva(x => !x)} /></label>
      <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Solo vale para este evento: en otro evento este producto puede tener otro precio.</div>
    </Sheet>
  );
}

/* ===================== ELEGIR PRODUCTO A MANO ===================== */
function ElegirProducto({ texto, noche, onClose, onElegir }) {
  const [q, setQ] = useState(texto || "");
  const propios = noche.map(a => ({ id: `art:${a.id}`, articuloId: a.id, nombre: a.nombre, familia: a.familia, deLaNoche: true }));
  const lista = buscarProductos(q, propios);
  const yaEsta = (p) => !p.deLaNoche && propios.some(x => normalizar(x.nombre) === normalizar(p.nombre));
  return (
    <Sheet title="¿Qué producto es?" onClose={onClose}>
      <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>Escrito: <b style={{ color: "var(--text)" }}>{texto}</b></div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o tipo de bebida" style={{ ...C.input, minHeight: 48, fontSize: 16, marginBottom: 10 }} autoFocus />
      {lista.filter(p => !yaEsta(p)).map(p => { const fam = famInfo(p.familia); return (
        <button key={p.id} onClick={() => onElegir(p)} style={{ ...C.row, width: "100%", background: "none", border: "none", borderBottom: "1px solid var(--line)", cursor: "pointer", color: "var(--text)", textAlign: "left", alignItems: "center", minHeight: 52 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}><Tile n={fam.i} c={fam.c} s={32} /><b style={{ minWidth: 0 }}>{p.nombre}</b></span>
          {p.deLaNoche ? <Badge c="var(--green)">De este evento</Badge> : <Icon n="right" s={16} c="var(--muted)" />}
        </button>); })}
      {q.trim() && <button onClick={() => onElegir({ id: null, nombre: nombreLibre(q), nuevo: true })} style={{ ...C.btnGhost, width: "100%", minHeight: 48, marginTop: 10 }}><Icon n="plus" s={16} />Crear «{nombreLibre(q)}»</button>}
    </Sheet>
  );
}
const Conf = ({ k }) => { const [t, c] = CONF[k] || CONF.media; return <Badge c={c}>{t}</Badge>; };

/* ===================== PEGAR STOCK INICIAL ===================== */
export function PegarStock({ ev, d, busy, run, sala, guardarSala, onClose }) {
  const isMobile = useIsMobile();
  const [texto, setTexto] = useState("");
  const [filas, setFilas] = useState(null);
  const [elegir, setElegir] = useState(null);      // índice de la fila
  const [conIva, setConIva] = useState(false);
  const [sesion] = useState(nuevoId);
  const noche = articulosNoche({ articulos: d.articulos, movimientos: d.movimientos, precios: sala?.precios || {} });
  const leer = () => setFilas(interpretarLista(texto, { articulos: d.articulos, alias: sala?.alias || {} }).map(f => ({ ...f, quitar: false, tocado: false })));
  const set = (i, v) => setFilas(fs => fs.map((f, j) => j === i ? { ...f, ...v } : f));
  const validas = (filas || []).filter(f => !f.quitar && f.unidades > 0 && (f.articuloId || f.nombreNuevo) && f.confianza !== "duda");
  const pendientes = (filas || []).filter(f => !f.quitar && (f.confianza === "duda" || !(f.unidades > 0)));
  const hayPrecios = (filas || []).some(f => f.precio != null);

  const apuntar = async () => {
    const ok = await run(async () => {
      const precios = {}, alias = {};
      const creados = {};
      for (const f of validas) {
        let id = f.articuloId;
        if (!id) {
          const clave = normalizar(f.nombreNuevo);
          if (!creados[clave]) creados[clave] = (await crearArticulo({ nombre: f.nombreNuevo, familia: f.familia, unidad: f.unidad, ml: f.ml, porCaja: f.cajas ? f.cajaDe : 1, confirmar: f.confianza !== "alta" }, d.articulos)).id;
          id = creados[clave];
        }
        await crm.addMovimiento({ eventoId: ev.id, articuloId: id, tipo: "entrada", cantidad: f.unidades, cajas: f.cajas ? f.cantidad : null, documento: "Stock inicial", nota: `Lista: ${f.texto}`.slice(0, 300), creadoPor: QUIEN, clave: `pegar-${sesion}-${f.i}` });
        if (f.precio != null) precios[id] = { ...((sala?.precios || {})[id] || {}), precio: precioUnidad({ precio: f.precio, conIva, iva: IVA_FAMILIA[f.familia] ?? 21 }) };
        if (f.tocado) alias[normalizar(f.nombre)] = id;
      }
      if (Object.keys(precios).length || Object.keys(alias).length) await guardarNoche(sala, guardarSala, { precios, alias });
    }, `Stock inicial apuntado: ${validas.length} ${validas.length === 1 ? "producto" : "productos"}`);
    if (ok) onClose();
  };

  return (
    <Sheet title="Añadir stock inicial" onClose={onClose}
      footer={filas
        ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setFilas(null)} style={{ ...C.btnGhost, minHeight: 52 }}>Editar texto</button><button disabled={!validas.length || busy} onClick={apuntar} style={{ ...C.btnPrimary, flex: 1, minHeight: 52, fontSize: 16, opacity: validas.length && !busy ? 1 : .45 }}>{busy ? "Apuntando…" : `Apuntar ${validas.length} ${validas.length === 1 ? "producto" : "productos"}`}</button></div>
        : <button disabled={!texto.trim()} onClick={leer} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: texto.trim() ? 1 : .45 }}><Icon n="search" s={18} />Revisar la lista</button>}>
      {!filas ? (<>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 10, lineHeight: 1.5 }}>Escribe o pega aquí la lista, con una bebida por línea y su cantidad. Puedes indicar cajas («4 cajas de Red Bull») y añadir el precio («9 Ron Barceló a 11,50»). Antes de guardar podrás revisarlo todo.</div>
        <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={isMobile ? 10 : 12} placeholder={"9 Ron Barceló\n12 Ginebra Larios\n6 Vodka Absolut\n4 cajas de Red Bull"} style={{ ...C.input, fontSize: 16, lineHeight: 1.5, resize: "vertical", fontFamily: "inherit" }} autoFocus />
      </>) : (<>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>Revisa antes de apuntar. Lo marcado en ámbar es una suposición: tócalo para cambiarlo.{pendientes.length ? ` ${pendientes.length} sin resolver no se apuntarán.` : ""}</div>
        {hayPrecios && <label style={{ ...C.toggleRow, marginBottom: 10 }}><span><b style={{ display: "block" }}>Los precios escritos llevan IVA</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{conIva ? "Se guardan sin IVA" : "Se guardan sin cambios"}</span></span><Switch on={conIva} onClick={() => setConIva(x => !x)} /></label>}
        {filas.map((f, i) => (
          <div key={i} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)", opacity: f.quitar ? .4 : 1 }}>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>«{f.texto}»</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input inputMode="decimal" aria-label="Cantidad" value={f.cantidad == null ? "" : String(f.cantidad).replace(".", ",")} disabled={f.quitar}
                onChange={e => { const q = e.target.value === "" ? null : parseImporte(e.target.value.replace(/[^\d.,]/g, "").slice(0, 7)); set(i, { cantidad: q, unidades: q != null ? Math.round(q * f.cajaDe * 1000) / 1000 : null }); }}
                style={{ ...C.input, width: 72, minHeight: 44, textAlign: "right", fontWeight: 740, fontSize: 17, padding: "8px 10px" }} />
              {f.cajas && <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 640 }}>cajas ×
                <input inputMode="numeric" aria-label="Unidades por caja" value={f.cajaDe} onChange={e => { const c = Math.max(1, Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 1)); set(i, { cajaDe: c, unidades: f.cantidad != null ? Math.round(f.cantidad * c * 1000) / 1000 : null, confirmarCaja: false }); }}
                  style={{ ...C.input, width: 58, minHeight: 44, textAlign: "center", fontWeight: 740, padding: "8px 6px", border: `1px solid ${f.confirmarCaja ? "var(--amber)" : "var(--line)"}` }} />
                = <b>{f.unidades != null ? num(f.unidades) : "—"}</b></span>}
              <button disabled={f.quitar} onClick={() => setElegir(i)} style={{ flex: "1 1 180px", minWidth: 0, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", borderRadius: 12, cursor: "pointer", textAlign: "left",
                border: `1px solid ${f.confianza === "alta" ? "var(--line)" : "var(--amber)"}`, background: "var(--surface2)", color: "var(--text)" }}>
                <b style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.confianza === "duda" ? "¿Cuál es?" : f.nombreNuevo}</b>
                <Conf k={f.confianza} />
              </button>
              <button onClick={() => set(i, { quitar: !f.quitar })} aria-label={f.quitar ? "Volver a incluir" : "Quitar"} style={{ ...C.btnSm, width: 44, justifyContent: "center", padding: 0 }}><Icon n={f.quitar ? "refresh" : "x"} s={16} /></button>
            </div>
            {f.confirmarCaja && !f.quitar && <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 4 }}>Comprueba cuántas trae cada caja.</div>}
            {f.precio != null && !f.quitar && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Precio: {pTxt(f.precio)}</div>}
            {!(f.cantidad > 0) && !f.quitar && <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 4 }}>Falta la cantidad.</div>}
          </div>))}
      </>)}
      {elegir != null && <ElegirProducto texto={filas[elegir].nombre} noche={noche} onClose={() => setElegir(null)} onElegir={(p) => {
        const f = filas[elegir];
        const art = p.articuloId ? d.articulos.find(a => a.id === p.articuloId) : p.id ? d.articulos.find(a => reconocer(a.nombre).producto?.id === p.id) : null;
        const cajaDe = f.cajas ? (art?.porCaja > 1 ? art.porCaja : p.cajaDe || f.cajaDe) : 1;
        set(elegir, { articuloId: art?.id || null, nombreNuevo: art?.nombre || p.nombre, familia: art?.familia || p.familia || articuloDesdeLinea(p.nombre, "", "").familia, unidad: art?.unidad || p.unidad || "botella", ml: art?.ml ?? p.ml ?? null,
          confianza: "alta", tocado: true, cajaDe, unidades: f.cantidad != null ? Math.round(f.cantidad * cajaDe * 1000) / 1000 : null });
        setElegir(null);
      }} />}
    </Sheet>
  );
}

/* ===================== IMPORTAR O PEGAR PRECIOS ===================== */
export function ImportarPrecios({ modo, ev, d, busy, run, sala, guardarSala, onClose }) {
  const isMobile = useIsMobile();
  const [estado, setEstado] = useState(modo === "pegar" ? "pegar" : "elegir");   // elegir | leyendo | pegar | revisar | error
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const [archivo, setArchivo] = useState("");
  const [lineas, setLineas] = useState([]);
  const [conIva, setConIva] = useState(false);
  const precios = sala?.precios || {};
  const noche = useMemo(() => articulosNoche({ articulos: d.articulos, movimientos: d.movimientos, precios }), [d, sala]);
  const preparar = (filas) => {
    if (!filas.length) { setEstado("error"); setError("No se han encontrado precios. Escribe una línea por producto con su precio (por ejemplo «RON BRUGAL AÑEJO 13,20»)."); return; }
    setLineas(emparejarTarifa(filas, noche, { alias: sala?.alias || {} }).map(l => ({ ...l, precioTxt: l.precio != null ? l.precio.toFixed(Math.abs(l.precio * 100 - Math.round(l.precio * 100)) > 1e-6 ? 4 : 2).replace(".", ",") : "", destino: l.articuloId || (l.confianza === "fuera" ? "ignorar" : ""), tocado: false })));
    setEstado("revisar");
  };
  const leerArchivo = async (file) => {
    if (!file) return;
    setArchivo(file.name); setEstado("leyendo"); setError("");
    try {
      const buf = await file.arrayBuffer();
      const n = file.name.toLowerCase();
      if (n.endsWith(".pdf") || file.type === "application/pdf") {
        const pdfjs = await cargarPdfjs();
        const paginas = await leerPdf(buf, pdfjs);
        if (!paginas.some(p => p.items.length > 3)) { setEstado("error"); setError("Este PDF no tiene texto: parece una foto o un escaneo y no se puede leer. Añade los precios en una lista o a mano."); return; }
        preparar(tarifaDePdf(paginas));
      } else if (n.endsWith(".xlsx")) preparar(tarifaDeXlsx(new Uint8Array(buf)));
      else if (n.endsWith(".xls")) { setEstado("error"); setError("Ese Excel es del formato antiguo (.xls). Ábrelo y guárdalo como .xlsx o CSV, o copia las columnas y usa «Añadir lista de precios»."); }
      else preparar(tarifaDeCsv(new TextDecoder().decode(buf)));
    } catch (e) { setEstado("error"); setError("No se ha podido leer el archivo. Prueba a copiar las columnas y pegarlas."); }
  };
  const set = (i, v) => setLineas(ls => ls.map((l, j) => j === i ? { ...l, ...v } : l));
  const usados = new Set(lineas.filter(l => l.destino && l.destino !== "ignorar" && l.destino !== "nuevo").map(l => l.destino));
  const aGuardar = lineas.filter(l => l.destino && l.destino !== "ignorar" && l.precio > 0);
  const repetidos = lineas.filter(l => l.destino && !["ignorar", "nuevo"].includes(l.destino)).map(l => l.destino).filter((x, i, a) => a.indexOf(x) !== i);

  const guardar = async () => {
    const ok = await run(async () => {
      const nuevos = {}, alias = {};
      for (const l of aGuardar) {
        let id = l.destino;
        const fam = id === "nuevo" ? (l.producto?.familia || articuloDesdeLinea(l.nombre, "", "").familia) : d.articulos.find(a => a.id === id)?.familia;
        if (id === "nuevo") {
          const p = l.producto && !l.producto.generico ? l.producto : null;
          id = (await crearArticulo({ nombre: p ? p.nombre : nombreLibre(l.nombre), familia: fam, unidad: p?.unidad, ml: p?.ml, confirmar: !p }, d.articulos)).id;
        }
        nuevos[id] = { precio: precioUnidad({ precio: l.precio, cajaDe: l.cajaDe, conIva, iva: IVA_FAMILIA[fam] ?? 21 }), linea: l.nombre.slice(0, 60), ref: l.ref || "" };
        if (l.tocado && l.destino !== "nuevo") alias[normalizar(l.nombre)] = id;
      }
      await guardarNoche(sala, guardarSala, { precios: nuevos, alias });
    }, `${aGuardar.length} ${aGuardar.length === 1 ? "precio guardado" : "precios guardados"} en el catálogo de la noche`);
    if (ok) onClose();
  };

  return (
    <Sheet title={modo === "pegar" ? "Añadir lista de precios" : "Importar precios"} onClose={onClose}
      footer={estado === "revisar"
        ? <button disabled={!aGuardar.length || busy || repetidos.length > 0} onClick={guardar} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: aGuardar.length && !busy && !repetidos.length ? 1 : .45 }}>{busy ? "Guardando…" : repetidos.length ? "Hay un producto con dos precios" : `Guardar ${aGuardar.length} ${aGuardar.length === 1 ? "precio" : "precios"}`}</button>
        : estado === "pegar" ? <button disabled={!texto.trim()} onClick={() => preparar(tarifaDeTexto(texto))} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: texto.trim() ? 1 : .45 }}><Icon n="search" s={18} />Leer los precios</button> : null}>
      {estado === "elegir" && (<>
        <label style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "26px 16px", border: "2px dashed var(--line)", borderRadius: 18, cursor: "pointer", textAlign: "center" }}>
          <Tile n="upload" s={48} c="#3b82f6" />
          <b style={{ fontSize: 16 }}>Elegir la tarifa de este evento</b>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>PDF (no escaneado), Excel .xlsx o CSV</span>
          <input type="file" accept=".pdf,.xlsx,.xls,.csv,.txt,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => leerArchivo(e.target.files?.[0])} style={{ display: "none" }} />
        </label>
        <button onClick={() => setEstado("pegar")} style={{ ...C.btnGhost, width: "100%", minHeight: 48, marginTop: 10 }}><Icon n="copy" s={16} />Añadir una lista de precios</button>
      </>)}
      {estado === "leyendo" && <div style={{ padding: 30, textAlign: "center", color: "var(--muted)" }}>Leyendo {archivo}…</div>}
      {estado === "error" && (<>
        <div style={{ ...C.panel, borderColor: "var(--amber)", color: "var(--amber)", fontWeight: 640, display: "flex", gap: 8, alignItems: "flex-start" }}><Icon n="alert" s={18} />{error}</div>
        <button onClick={() => setEstado(modo === "pegar" ? "pegar" : "elegir")} style={{ ...C.btnGhost, width: "100%", minHeight: 48, marginTop: 10 }}>Probar otra vez</button>
      </>)}
      {estado === "pegar" && (<>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 10, lineHeight: 1.5 }}>Copia las columnas del Excel (producto y precio) y pégalas aquí, o escribe una línea por producto: «Brugal 13,20», «Extra viejo 16,80».</div>
        <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={isMobile ? 10 : 12} placeholder={"RON BRUGAL AÑEJO\t13,20\nBRUGAL EXTRA VIEJO\t16,80\nRED BULL CAJA 24\t30,00"} style={{ ...C.input, fontSize: 16, lineHeight: 1.5, resize: "vertical", fontFamily: "inherit" }} autoFocus />
      </>)}
      {estado === "revisar" && (<>
        <label style={{ ...C.toggleRow, marginBottom: 10 }}><span><b style={{ display: "block" }}>Los precios de la tarifa llevan IVA</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{conIva ? "Se les quita el IVA (21 % alcohol, 10 % refrescos y agua)" : "Se guardan sin cambios, sin IVA"}</span></span><Switch on={conIva} onClick={() => setConIva(x => !x)} /></label>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>{lineas.length} líneas leídas{lineas[0]?.columna ? <> · precios de la columna <b style={{ color: "var(--text)" }}>«{lineas[0].columna}»</b></> : ""}. Toca un precio para cambiarlo, y el producto si no es el correcto.</div>
        {lineas.map((l, i) => { const dest = d.articulos.find(a => a.id === l.destino); const fam = dest?.familia || l.producto?.familia; const base = l.precio > 0 ? precioUnidad({ precio: l.precio, cajaDe: l.cajaDe, conIva, iva: IVA_FAMILIA[fam] ?? 21 }) : null; return (
          <div key={i} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)", opacity: l.destino === "ignorar" ? .55 : 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <span style={{ minWidth: 0 }}><b style={{ display: "block", fontSize: 13.5 }}>{l.nombre}</b><span style={{ fontSize: 12, color: "var(--muted)" }}>{l.ref ? `Ref. ${l.ref} · ` : ""}{l.cajaDe > 1 ? `caja de ${l.cajaDe} → ${base != null ? pTxt(base) : "—"} la unidad` : base != null && conIva ? `${pTxt(base)} sin IVA` : ""}</span>
                {l.cajaDe > 1 && <button type="button" onClick={() => set(i, { cajaDe: 1 })} style={{ display: "block", minHeight: 44, padding: "0 2px", background: "none", border: "none", color: "var(--accent)", fontWeight: 640, fontSize: 12.5, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>Es precio por unidad, no dividir</button>}</span>
              <span style={{ width: 104, flexShrink: 0 }}><MoneyInput value={l.precioTxt} onChange={(v) => set(i, { precioTxt: v, precio: parseImporte(v) })} /></span>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
              <select value={l.destino} onChange={e => set(i, { destino: e.target.value, tocado: true })} aria-label="Producto de la noche"
                style={{ ...C.input, flex: 1, minHeight: 44, fontSize: 15, border: `1px solid ${!l.destino || (l.confianza !== "alta" && !l.tocado && l.destino !== "ignorar") ? "var(--amber)" : "var(--line)"}` }}>
                <option value="">Elige el producto…</option>
                {noche.map(a => <option key={a.id} value={a.id}>{a.nombre}{usados.has(a.id) && a.id !== l.destino ? " (ya tiene precio aquí)" : ""}</option>)}
                <option value="nuevo">＋ Añadir «{l.producto && !l.producto.generico ? l.producto.nombre : nombreLibre(l.nombre)}» a la noche</option>
                <option value="ignorar">No se usa esta noche</option>
              </select>
              {!l.tocado && <Conf k={l.destino === "ignorar" && l.confianza === "fuera" ? "fuera" : l.confianza} />}
            </div>
          </div>); })}
        {repetidos.length > 0 && <div style={{ fontSize: 12.5, color: "var(--red)", fontWeight: 640, marginTop: 8 }}>Hay productos elegidos en dos líneas: deja solo una.</div>}
      </>)}
    </Sheet>
  );
}

/* ===================== PEGAR MENSAJE: REPOSICIÓN O RECUENTO FINAL ===================== */
// Se pega el mensaje de WhatsApp tal cual. Cada línea se cruza con las bebidas de ESTA fiesta; lo dudoso se pregunta,
// y cualquier fila se puede cambiar a mano. Varias líneas de la misma bebida se suman (barra 1 + barra 2).
//  · reposicion: cada bebida se apunta como Reposición (suma al stock igual que una entrada)
//  · final: lo que queda de cada bebida va al recuento final (sustituye lo contado, o se suma si se elige)
export function PegarNoche({ modo, ev, d, busy, run, sala, guardarSala, onClose }) {
  const isMobile = useIsMobile();
  const final = modo === "final";
  const [texto, setTexto] = useState("");
  const [filas, setFilas] = useState(null);
  const [elegir, setElegir] = useState(null);
  const [sumar, setSumar] = useState(false);
  const [sesion] = useState(nuevoId);
  const E = useMemo(() => entradasNoche(d.movimientos), [d.movimientos]);
  const lineaDe = Object.fromEntries((d.lineas || []).map(l => [l.articuloId, l]));
  const enNoche = useMemo(() => new Set([...Object.keys(E).filter(k => E[k].total > 0), ...(d.lineas || []).map(l => l.articuloId)]), [E, d.lineas]);
  const activos = d.articulos.filter(a => a.activo || enNoche.has(a.id));
  const artDe = (id) => d.articulos.find(a => a.id === id);
  const leer = () => setFilas(cruzarConNoche(texto, { articulos: activos, enNoche, alias: sala?.alias || {} }).map(f => ({ ...f, quitar: false, tocado: false })));
  const set = (i, v) => setFilas(fs => fs.map((f, j) => j === i ? { ...f, ...v } : f));
  // Elegir a mano: esa línea y las demás sin resolver escritas igual («negrita» en la barra 1 y en la 2)
  const elegirArt = (i, a) => setFilas(fs => { const clave = normalizar(fs[i].nombre); return fs.map((f, j) => {
    if (j !== i && (f.articuloId || normalizar(f.nombre) !== clave)) return f;
    const cajaDe = f.cajas ? (a.porCaja > 1 ? a.porCaja : f.cajaDe) : 1;
    return { ...f, articuloId: a.id, nombreNuevo: a.nombre, confianza: "alta", tocado: true, fueraNoche: !enNoche.has(a.id), cajaDe, unidades: f.cantidad != null ? Math.round(f.cantidad * cajaDe * 1000) / 1000 : null };
  }); });
  const vivas = (filas || []).filter(f => !f.quitar);
  const listas = vivas.filter(f => f.articuloId && f.unidades != null && (final ? f.unidades >= 0 : f.unidades > 0));
  const sinResolver = vivas.filter(f => !f.articuloId || f.unidades == null || (!final && !(f.unidades > 0)));
  const porArt = sumarPorArticulo(listas.map(f => ({ ...f, unidades: final && f.unidades === 0 ? 0.0000001 : f.unidades }))).map(x => ({ ...x, unidades: Math.round(x.unidades * 1000) / 1000 }));
  const sellado = d.conteo?.estado === "sellado";

  const guardar = async () => {
    const ok = await run(async () => {
      const alias = {};
      if (final) {
        const c = await crm.asegurarConteo(ev.id);
        if (c.estado === "sellado") { const e = new Error("El recuento ya está terminado: toca «Corregir» para cambiarlo."); e.mostrar = true; throw e; }
        for (const x of porArt) {
          const antes = sumar ? (lineaDe[x.articuloId]?.total || 0) : 0;
          const total = Math.round((antes + x.unidades) * 1000) / 1000;
          const resto = Math.round((total - Math.floor(total + 1e-9)) * 1000) / 1000;
          // La botella abierta solo se guarda en cuartos; «2,3 jagger» va entero en sueltas
          const abierta = [0.25, 0.5, 0.75].includes(resto) ? resto : 0, sueltas = Math.round((total - abierta) * 1000) / 1000;
          await crm.saveLinea(c.id, x.articuloId, { cajas: 0, sueltas, abierta, total }, QUIEN);
        }
      } else {
        for (const f of listas) await crm.addMovimiento({ eventoId: ev.id, articuloId: f.articuloId, tipo: "reposicion", cantidad: f.unidades, cajas: f.cajas ? f.cantidad : null, nota: `Lista: ${f.texto}`.slice(0, 300), creadoPor: QUIEN, clave: `repo-${sesion}-${f.i}` });
      }
      listas.forEach(f => { if (f.tocado) alias[normalizar(f.nombre)] = f.articuloId; });
      if (sala && guardarSala && Object.keys(alias).length) await guardarNoche(sala, guardarSala, { alias });
    }, final ? `Recuento: ${porArt.length} ${porArt.length === 1 ? "bebida contada" : "bebidas contadas"}` : `Reposición apuntada: ${listas.length} ${listas.length === 1 ? "línea" : "líneas"}`);
    if (ok) onClose();
  };

  const titulo = final ? "Añadir lista de sobrantes" : "Añadir lista de reposición";
  const n = final ? porArt.length : listas.length;
  return (
    <Sheet title={titulo} onClose={onClose}
      footer={filas
        ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setFilas(null)} style={{ ...C.btnGhost, minHeight: 52 }}>Editar texto</button><button disabled={!n || busy || (final && sellado)} onClick={guardar} style={{ ...C.btnPrimary, flex: 1, minHeight: 52, fontSize: 16, opacity: n && !busy && !(final && sellado) ? 1 : .45 }}>{busy ? "Guardando…" : final ? `Guardar ${n} ${n === 1 ? "bebida" : "bebidas"}` : `Reponer ${n} ${n === 1 ? "línea" : "líneas"}`}</button></div>
        : <button disabled={!texto.trim()} onClick={leer} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16, opacity: texto.trim() ? 1 : .45 }}><Icon n="search" s={18} />Revisar la lista</button>}>
      {final && sellado && <div style={{ ...C.panel, borderColor: "var(--amber)", color: "var(--amber)", fontWeight: 640, marginBottom: 10 }}>El recuento está terminado. Toca «Corregir» en el paso 3 para cambiarlo.</div>}
      {!filas ? (<>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 10, lineHeight: 1.5 }}>{final
          ? <>Escribe o pega aquí la lista de bebida sobrante, con una bebida por línea y su cantidad. Las botellas abiertas se indican con decimales (0,5 es media botella). Si una bebida aparece en varias barras, se suma.</>
          : <>Escribe o pega aquí la lista de lo repuesto, con una bebida por línea y su cantidad. No hace falta el nombre exacto: se compara con las bebidas del evento y, si hay dudas, podrás elegir la correcta.</>}</div>
        <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={isMobile ? 9 : 12} placeholder={final ? "Barra 1\n3 Ron Barceló\n2,5 Ginebra Larios\n12 Coca-Cola" : "2 Ron Barceló\n3 Ginebra Larios\n1 caja de Red Bull\n6 Coca-Cola"} style={{ ...C.input, fontSize: 16, lineHeight: 1.5, resize: "vertical", fontFamily: "inherit" }} autoFocus />
      </>) : (<>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>Revisa antes de guardar. En ámbar lo que es una suposición o una duda: toca la bebida para elegirla a mano.{sinResolver.length ? ` ${sinResolver.length} sin resolver no se guardarán.` : ""}</div>
        {final && Object.keys(lineaDe).length > 0 && <label style={{ ...C.toggleRow, marginBottom: 10 }}><span><b style={{ display: "block" }}>Sumar a lo que ya estaba contado</b><span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{sumar ? "Se suma (por ejemplo, otra barra)" : "La lista sustituye a lo contado"}</span></span><Switch on={sumar} onClick={() => setSumar(x => !x)} /></label>}
        {filas.map((f, i) => { const a = f.articuloId ? artDe(f.articuloId) : null; const e = a ? E[a.id] : null; const l = a ? lineaDe[a.id] : null; const duda = !a; return (
          <div key={i} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)", opacity: f.quitar ? .4 : 1 }}>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>«{f.texto}»</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input inputMode="decimal" aria-label="Cantidad" value={f.cantidad == null ? "" : String(f.cantidad).replace(".", ",")} disabled={f.quitar}
                onChange={ev2 => { const q = ev2.target.value === "" ? null : parseImporte(ev2.target.value.replace(/[^\d.,]/g, "").slice(0, 7)); set(i, { cantidad: q, unidades: q != null ? Math.round(q * f.cajaDe * 1000) / 1000 : null }); }}
                style={{ ...C.input, width: 70, minHeight: 44, textAlign: "right", fontWeight: 740, fontSize: 17, padding: "8px 10px", flexShrink: 0 }} />
              <button disabled={f.quitar} onClick={() => setElegir(i)} style={{ flex: 1, minWidth: 0, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", borderRadius: 12, cursor: "pointer", textAlign: "left",
                border: `1px solid ${f.confianza === "alta" && !duda ? "var(--line)" : "var(--amber)"}`, background: "var(--surface2)", color: "var(--text)" }}>
                <b style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{duda ? "¿Cuál es?" : a.nombre}</b>
                {f.tocado ? <Badge c="var(--green)">Elegido</Badge> : <Conf k={duda ? "duda" : f.confianza} />}
              </button>
              <button onClick={() => set(i, { quitar: !f.quitar })} aria-label={f.quitar ? "Volver a incluir" : "Quitar esta línea"} style={{ ...C.btnSm, width: 44, justifyContent: "center", padding: 0, flexShrink: 0 }}><Icon n={f.quitar ? "refresh" : "x"} s={16} /></button>
            </div>
            {!f.quitar && duda && f.candidatos?.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>{f.candidatos.slice(0, 6).map(c => <button key={c.id} onClick={() => elegirArt(i, c)} style={{ ...C.btnSm, minHeight: 44 }}>{c.nombre}</button>)}</div>}
            {!f.quitar && f.cajas && <div style={{ fontSize: 12, color: f.confirmarCaja ? "var(--amber)" : "var(--muted)", fontWeight: 640, marginTop: 4 }}>{f.cantidad} {f.cantidad === 1 ? "caja" : "cajas"} × {f.cajaDe} = {f.unidades != null ? num(f.unidades) : "—"}{f.confirmarCaja ? " · comprueba cuántas trae cada caja" : ""}</div>}
            {!f.quitar && a && !final && <div style={{ fontSize: 12.5, marginTop: 4, color: "var(--muted)" }}>Stock inicial <b style={{ color: "var(--text)" }}>{num(e?.inicial || 0)}</b>{e?.repuesto ? <> + repuesto <b style={{ color: "var(--text)" }}>{num(e.repuesto)}</b></> : ""} + ahora <b style={{ color: "#14b8a6" }}>{f.unidades != null ? num(f.unidades) : "—"}</b> = <b style={{ color: "var(--text)" }}>{num((e?.total || 0) + (f.unidades || 0))} {uniTxt(a.unidad, 2)}</b></div>}
            {!f.quitar && a && final && <div style={{ fontSize: 12.5, marginTop: 4, color: "var(--muted)" }}>{l ? <>Ya contado <b style={{ color: "var(--text)" }}>{num(l.total)}</b> · {sumar ? "se suma" : "se sustituye"}</> : "Sin contar todavía"}</div>}
            {!f.quitar && a && f.fueraNoche && <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 4 }}>No estaba en el stock de esta noche: comprueba que es esta bebida.</div>}
            {!f.quitar && f.unidades == null && <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 640, marginTop: 4 }}>Falta la cantidad.</div>}
          </div>); })}
        {final && porArt.some(x => x.lineas.length > 1) && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>Se suman: {porArt.filter(x => x.lineas.length > 1).map(x => `${x.nombre} (${x.lineas.map(f => num(f.unidades)).join(" + ")} = ${num(x.unidades)})`).join(" · ")}</div>}
      </>)}
      {elegir != null && <ElegirBebida texto={filas[elegir].nombre} articulos={activos} enNoche={enNoche} candidatos={filas[elegir].candidatos || []} onClose={() => setElegir(null)} onElegir={(a) => { elegirArt(elegir, a); setElegir(null); }} />}
    </Sheet>
  );
}

// Elegir a mano la bebida de una línea: primero las dudas, luego las de esta noche y después el resto del catálogo
function ElegirBebida({ texto, articulos, enNoche, candidatos, onClose, onElegir }) {
  const [q, setQ] = useState("");
  const ids = new Set(candidatos.map(c => c.id));
  const lista = ordenarPorBebida(articulos.filter(a => !ids.has(a.id) && buscaArticulo(a, q)));
  const deNoche = lista.filter(a => enNoche.has(a.id)), resto = lista.filter(a => !enNoche.has(a.id));
  const fila = (a, marca) => { const fam = famInfo(a.familia); return (
    <button key={a.id} onClick={() => onElegir(a)} style={{ ...C.row, width: "100%", background: "none", border: "none", borderBottom: "1px solid var(--line)", cursor: "pointer", color: "var(--text)", textAlign: "left", alignItems: "center", minHeight: 52 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}><Tile n={fam.i} c={fam.c} s={32} /><b style={{ minWidth: 0 }}>{a.nombre}</b></span>
      {marca}
    </button>); };
  return (
    <Sheet title="¿Qué bebida es?" onClose={onClose}>
      <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>Escrito: <b style={{ color: "var(--text)" }}>{texto}</b></div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o tipo de bebida" aria-label="Buscar bebida" style={{ ...C.input, minHeight: 48, fontSize: 16, marginBottom: 10 }} />
      {candidatos.length > 0 && !q && <><div style={{ ...C.label, margin: "4px 0" }}>Puede ser</div>{candidatos.map(a => fila(a, <Badge c="var(--amber)">Posible</Badge>))}</>}
      {deNoche.length > 0 && <><div style={{ ...C.label, margin: "12px 0 4px" }}>De esta noche</div>{deNoche.map(a => fila(a, <Badge c="var(--green)">De esta noche</Badge>))}</>}
      {resto.length > 0 && <><div style={{ ...C.label, margin: "12px 0 4px" }}>Resto del catálogo</div>{resto.slice(0, 40).map(a => fila(a, <Icon n="right" s={16} c="var(--muted)" />))}</>}
      {!lista.length && !candidatos.length && <div style={{ padding: 16, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Nada con esa búsqueda. Si es una bebida nueva, créala en el catálogo.</div>}
    </Sheet>
  );
}

/* ===================== BEBIDAS REPETIDAS (en los dos catálogos) ===================== */
export function BebidasRepetidas({ d, busy, run, ajustes, onGuardarAjustes }) {
  const [unir, setUnir] = useState(null);   // grupo de bebidas repetidas que se van a unir
  const usos = useMemo(() => { const u = {}; d.movimientos.forEach(m => { u[m.articuloId] = (u[m.articuloId] || 0) + 1; }); (d.lineas || []).forEach(l => { u[l.articuloId] = (u[l.articuloId] || 0) + 1; }); return u; }, [d]);
  const repetidas = useMemo(() => bebidasRepetidas(d.articulos, usos), [d, usos]);
  const unirGrupo = async (queda, sobran) => {
    const ok = await run(async () => {
      for (const s of sobran) await crm.unirArticulos(queda.id, s.id);
      // Los precios y elecciones de cada fiesta (si la sala pone la bebida) pasan también al que queda
      const st = ajustes?.stock || {};
      if (st.sala && onGuardarAjustes) { let sala = st.sala; sobran.forEach(s => { sala = pasarSala(sala, s.id, queda.id); }); await onGuardarAjustes({ ...ajustes, stock: { ...st, sala } }); }
    }, `Unidas en «${queda.nombre}»: no se ha perdido ningún apunte`);
    if (ok) setUnir(null);
  };
  if (!repetidas.length) return null;
  return (<>
    <section style={{ ...C.panel, borderColor: "var(--amber)" }}>
      <Head i="alert" c="var(--amber)" t={repetidas.length === 1 ? "Hay una bebida repetida" : `Hay ${repetidas.length} bebidas repetidas`} sub="Mismo producto, mismo tamaño y mismo envase: deberían ser una sola" />
      {repetidas.map(g => (
        <div key={g.map(a => a.id).join()} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderTop: "1px solid var(--line)" }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5 }}>{g.map((a, i) => <b key={a.id} style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: i ? 600 : 680 }}>{a.nombre}{formato(a) ? <span style={{ fontWeight: 500, color: "var(--muted)" }}> · {formato(a)}</span> : null}</b>)}</span>
          <button disabled={busy} onClick={() => setUnir(g)} style={{ ...C.btnPrimary, minHeight: 44, flexShrink: 0 }}>Unir</button>
        </div>))}
    </section>
    {unir && <UnirSheet grupo={unir} busy={busy} usos={usos} onClose={() => setUnir(null)} onUnir={unirGrupo} />}
  </>);
}
// Unir bebidas repetidas: eliges con qué nombre se queda; todo lo apuntado en las otras pasa a esa
function UnirSheet({ grupo, busy, usos, onClose, onUnir }) {
  const [queda, setQueda] = useState(grupo[0].id);
  const q = grupo.find(a => a.id === queda), sobran = grupo.filter(a => a.id !== queda);
  return (
    <Sheet title="Unir en una sola bebida" onClose={onClose}
      footer={<button disabled={busy} onClick={() => onUnir(q, sobran)} style={{ ...C.btnPrimary, width: "100%", minHeight: 52, fontSize: 16 }}>{busy ? "Uniendo…" : `Unir en «${q.nombre}»`}</button>}>
      <div style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.5, marginBottom: 12 }}>Elige con qué nombre se queda. Las entradas, reposiciones, mermas, recuentos y precios de la otra pasan a esta y se suman. <b style={{ color: "var(--text)" }}>No se pierde ningún apunte.</b> La otra se oculta del catálogo.</div>
      {grupo.map(a => { const on = a.id === queda; return (
        <button key={a.id} type="button" onClick={() => setQueda(a.id)} style={{ ...C.listBtn, minHeight: 56, border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, borderRadius: 12, marginBottom: 8, padding: "8px 12px" }}>
          <span style={{ width: 22, height: 22, borderRadius: 11, flexShrink: 0, border: `2px solid ${on ? "var(--accent)" : "var(--line)"}`, background: on ? "var(--accent)" : "transparent", boxShadow: on ? "inset 0 0 0 3px var(--surface)" : "none" }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nombre}</b>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{[formato(a), a.codigo && `cód. ${a.codigo}`, `${usos[a.id] || 0} ${(usos[a.id] || 0) === 1 ? "apunte" : "apuntes"}`].filter(Boolean).join(" · ")}</span>
          </span>
          {on && <Badge c="var(--accent)">Se queda</Badge>}
        </button>); })}
    </Sheet>
  );
}
