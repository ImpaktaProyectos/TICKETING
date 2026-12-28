// ===================== FACTURACIÓN · factura de gasto (recibida) =====================
import React, { useState } from "react";
import { confirmar } from "../../confirmar";
import { reducir, MAX_MB } from "../../fotosGasto";
import { C, Icon, Tile, Seg, Sheet, Field, useIsMobile } from "../ui";
import * as fdb from "./facdb";
import { calcularGasto, eur, fechaES, num, IVAS, IRPFS, CATEGORIAS_GASTO } from "./calculo";
import { partesGasto } from "./impuestos";
import { duplicados } from "./revision";
import { hoyISO, nuevoId, cargarPdfjs, ElegirContacto } from "./piezas";
const nota = { fontSize: 12, color: "var(--muted)", marginTop: 6, lineHeight: 1.45 };

export default function FormGasto({ g: inicial, d, busy, onCerrar, onGuardar, onBorrar, onNuevoContacto }) {
  const isMobile = useIsMobile();
  const [g, setG] = useState(() => ({ ...inicial, lineas: (inicial.lineas || []).map(l => ({ id: l.id || nuevoId(), ...l, precio: l.precio === "" ? "" : String(l.precio ?? "").replace(".", ","), cuota: l.cuota == null ? "" : String(l.cuota).replace(".", ",") })) }));
  const [archivo, setArchivo] = useState(null);
  const [desdeTotal, setDesdeTotal] = useState("");
  const [mas, setMas] = useState((inicial.regimen || "nacional") !== "nacional" || !!inicial.fecha_declaracion || !!inicial.modelo_retencion || (inicial.lineas || []).some(l => l.cuota != null));
  const [leido, setLeido] = useState(null);   // { campos: [...], nifNuevo } tras leer el PDF
  const set = (k, v) => setG(o => ({ ...o, [k]: v }));
  // Al elegir un PDF se leen sus datos (en el navegador) y se rellenan solo los campos vacíos
  const elegirArchivo = async (file) => {
    setLeido(null);
    if (!file) { setArchivo(null); return; }
    if (file.size > MAX_MB * 1024 * 1024) { setLeido({ campos: [], grande: true }); return; }
    file = await reducir(file); setArchivo(file);
    try { const h = await fdb.huellaArchivo(file); setG(o => ({ ...o, archivo_huella: h })); } catch {}
    if (!file || !/pdf$/i.test(file.type || file.name)) return;
    try {
      const [{ leerPdf }, { interpretarGasto, textoDePaginas }, pdfjs] = await Promise.all([import("../facturaPdf"), import("./leerGasto"), cargarPdfjs()]);
      const x = interpretarGasto(textoDePaginas(await leerPdf(await file.arrayBuffer(), pdfjs)), d.emisor?.nif);
      const campos = [], cambios = {};
      const ct = x.nif && d.contactos.find(c => (c.nif || "").toUpperCase() === x.nif);
      if (ct && !g.contacto?.nombre) { cambios.contacto_id = ct.id; cambios.contacto = fdb.fotoContacto(ct); campos.push("proveedor"); }
      if (x.numero && !g.num_proveedor) { cambios.num_proveedor = x.numero; campos.push("número"); }
      if (x.fecha && (!g.id && g.fecha === hoyISO())) { cambios.fecha = x.fecha; campos.push("fecha"); }
      if (x.base != null && x.base > 0 && !g.lineas.some(l => num(l.precio))) { cambios.lineas = [{ ...g.lineas[0], precio: String(x.base).replace(".", ","), iva: x.iva ?? g.lineas[0]?.iva ?? 21 }, ...g.lineas.slice(1)]; campos.push("importe"); }
      setG(o => ({ ...o, ...cambios }));
      setLeido({ campos, nifNuevo: x.nif && !ct && !g.contacto?.nombre ? x.nif : null, total: x.total });
    } catch { setLeido({ campos: [], error: true }); }
  };
  const sinIva = g.documento === "recibo" || (g.regimen || "nacional") !== "nacional";
  const setDoc = (v) => setG(o => ({ ...o, documento: v, ...(v !== "factura" ? { regimen: "nacional" } : {}) }));
  const deducible = num(g.iva_deducible) === 100 && num(g.irpf_deducible) === 100 ? "todo" : num(g.iva_deducible) === 0 && num(g.irpf_deducible) === 0 ? "nada" : num(g.iva_deducible) === 50 && num(g.irpf_deducible) === 100 ? "50" : "otro";
  const [otro, setOtro] = useState(deducible === "otro");
  const ponDeducible = (k) => { setOtro(k === "otro"); if (k !== "otro") setG(o => ({ ...o, iva_deducible: k === "todo" ? 100 : k === "50" ? 50 : 0, irpf_deducible: k === "nada" ? 0 : 100 })); };
  // Trimestres en los que se puede declarar: el de la factura o los cuatro siguientes
  const triFac = (() => { const [a, m] = String(g.fecha || hoyISO()).split("-").map(Number); return a * 4 + Math.floor((m - 1) / 3); })();
  const triOps = [0, 1, 2, 3, 4].map(k => { const t = triFac + k, a = Math.floor(t / 4), q = t % 4; return { v: k ? `${a}-${String(q * 3 + 1).padStart(2, "0")}-01` : "", t: `${q + 1}T ${a}${k ? "" : " (el de la factura)"}` }; });
  const setL = (id, k, v) => setG(o => ({ ...o, lineas: o.lineas.map(l => l.id === id ? { ...l, [k]: v } : l) }));
  const limpio = () => ({ ...g, lineas: g.lineas.filter(l => num(l.precio)).map(l => ({ id: l.id, concepto: g.categoria || "Gasto", cantidad: 1, precio: num(l.precio), iva: sinIva ? 0 : num(l.iva), ...(mas && !sinIva && String(l.cuota ?? "").trim() !== "" ? { cuota: num(l.cuota) } : {}) })) });
  const T = calcularGasto(limpio());
  const cuotaMala = mas && !sinIva && limpio().lineas.some(l => l.cuota != null && Math.abs(l.cuota - Math.round(l.precio * l.iva) / 100) > 1);
  const P = partesGasto({ ...limpio(), ...T });
  const rep = duplicados(g, d.facturas);
  const guardar = async () => {
    if (rep.length && !await confirmar(`¿Guardar aunque parezca repetido? Ya hay un gasto de ${rep[0].contacto?.nombre || "este proveedor"}${rep[0].num_proveedor ? ` con el número ${rep[0].num_proveedor}` : ""} del ${fechaES(rep[0].fecha)}, por ${eur(rep[0].total)}.`)) return;
    onGuardar({ ...limpio(), fecha_declaracion: triOps.some(o => o.v && o.v === g.fecha_declaracion) ? g.fecha_declaracion : null }, archivo);
  };
  const verArchivo = async () => { try { window.open(await fdb.urlArchivo(g.archivo_path), "_blank"); } catch {} };
  const listo = g.contacto?.nombre && g.fecha && limpio().lineas.length && !cuotaMala;
  return (
    <Sheet title={g.id ? "Factura de gasto" : "Añadir gasto"} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {g.id && <button onClick={() => onBorrar(g)} aria-label="Borrar gasto" style={{ ...C.btnGhost, color: "var(--red)", padding: "11px 13px" }}><Icon n="trash" s={17} /></button>}
      <div style={{ flex: 1, fontWeight: 740, fontSize: 18 }}>{eur(T.total)}</div>
      <button onClick={guardar} disabled={busy || !listo} style={{ ...C.btnPrimary, opacity: listo ? 1 : .45 }}>{g.id ? "Guardar" : "Añadir gasto"}</button>
    </div>}>
      <Field l="Factura (PDF o foto)">
        <label style={{ display: "flex", alignItems: "center", gap: 12, border: "2px dashed var(--line)", borderRadius: 14, padding: 14, cursor: "pointer", background: "var(--surface2)" }}>
          <Tile n="upload" s={38} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5 }}><b style={{ display: "block" }}>{archivo ? archivo.name : g.archivo_path ? "Factura adjunta" : "Subir o hacer foto"}</b><span style={{ color: "var(--muted)" }}>{archivo ? `${Math.round(archivo.size / 1024)} KB` : "Si es un PDF, se leen sus datos. Se guarda en su mes y en «gastos»"}</span></span>
          <input type="file" accept="application/pdf,image/*" onChange={e => elegirArchivo(e.target.files?.[0] || null)} style={{ display: "none" }} />
        </label>
        {leido && <div style={{ fontSize: 12.5, marginTop: 8, color: leido.campos.length ? "var(--green)" : "var(--muted)" }}>
          {leido.campos.length ? <>Leído del PDF: {leido.campos.join(", ")}{leido.total ? ` · total ${eur(leido.total)}` : ""}. <b>Revísalo antes de guardar.</b></> : leido.grande ? `El archivo pasa de ${MAX_MB} MB. Prueba con uno más pequeño.` : leido.error ? "No se ha podido leer el PDF: rellena los datos a mano." : "No se han reconocido datos en el PDF: rellénalos a mano."}
          {leido.nifNuevo && <div style={{ marginTop: 6, color: "var(--text)" }}>El NIF {leido.nifNuevo} no está en tus proveedores. <button onClick={() => onNuevoContacto("", (c) => setG(o => ({ ...o, contacto_id: c.id, contacto: fdb.fotoContacto(c) })), { nif: leido.nifNuevo })} style={{ ...C.btnSm, marginLeft: 4 }}><Icon n="plus" s={14} w={2.4} />Crear proveedor</button></div>}
        </div>}
        {g.archivo_path && !archivo && <button onClick={verArchivo} style={{ ...C.btnSm, marginTop: 8 }}><Icon n="eye" s={15} />Ver factura adjunta</button>}
      </Field>
      {d.hayGastosNuevos && <Field l="Qué tienes"><Seg full size="sm" valor={g.documento || "factura"} onChange={setDoc} opciones={[{ k: "factura", t: "Factura" }, { k: "ticket", t: "Ticket" }, { k: "recibo", t: "Recibo sin IVA" }]} />
        {g.documento === "ticket" && <div style={nota}>Un ticket sin tus datos fiscales no permite recuperar el IVA. Pide la factura siempre que puedas.</div>}
        {g.documento === "recibo" && <div style={nota}>Para la cuota de autónomos, nóminas, seguros o tasas.</div>}</Field>}
      {rep.length > 0 && <div role="status" style={{ ...C.card, padding: 12, fontSize: 13.5, marginBottom: 16, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}><b>Puede estar repetido.</b> Ya hay un gasto {rep[0].num_proveedor ? `con el número ${rep[0].num_proveedor}` : "con el mismo archivo"} del {fechaES(rep[0].fecha)}.</div>}
      <Field l="Proveedor"><ElegirContacto d={d} tipo="proveedor" valor={g.contacto} onElegir={(c) => setG(o => ({ ...o, contacto_id: c.id, contacto: fdb.fotoContacto(c) }))} onNuevo={onNuevoContacto} /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field l="Nº de su factura"><input value={g.num_proveedor || ""} maxLength={60} onChange={e => set("num_proveedor", e.target.value)} placeholder="Ej. A-2026/154" style={C.input} /></Field>
        <Field l="Fecha"><input type="date" value={g.fecha} onChange={e => set("fecha", e.target.value)} style={C.input} /></Field>
      </div>
      <Field l="Categoría"><select value={g.categoria || ""} onChange={e => set("categoria", e.target.value)} style={C.input}>{CATEGORIAS_GASTO.map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field l={g.documento === "recibo" ? "Importe" : "Importes sin IVA"}>
        {g.lineas.map((l, i) => <div key={l.id} style={{ display: "grid", gridTemplateColumns: sinIva ? "minmax(0,1fr) 44px" : "minmax(0,1fr) 112px 44px", gap: 6, marginBottom: 6 }}>
          <input value={l.precio} inputMode="decimal" onChange={e => setL(l.id, "precio", e.target.value)} placeholder="Base imponible €" aria-label={`Base ${i + 1}`} style={{ ...C.input, fontWeight: 680 }} />
          {!sinIva && <select value={l.iva} onChange={e => setL(l.id, "iva", +e.target.value)} aria-label="IVA" style={C.input}>{IVAS.map(v => <option key={v} value={v}>IVA {v} %</option>)}</select>}
          <button onClick={() => set("lineas", g.lineas.length > 1 ? g.lineas.filter(x => x.id !== l.id) : g.lineas)} aria-label="Quitar" style={{ ...C.btnSm, padding: 8, justifyContent: "center" }}><Icon n="x" s={15} /></button>
        </div>)}
        {!sinIva && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => set("lineas", [...g.lineas, { id: nuevoId(), precio: "", iva: 10 }])} style={C.btnSm}><Icon n="plus" s={14} w={2.4} />Otro tipo de IVA</button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--muted)" }}>¿Solo sabes el total?
            <input value={desdeTotal} inputMode="decimal" onChange={e => setDesdeTotal(e.target.value)} placeholder="Total €" aria-label="Total con IVA" style={{ ...C.input, width: 96, padding: "6px 8px" }} />
            <button onClick={() => { const iva = num(g.lineas[0]?.iva ?? 21), base = Math.round(num(desdeTotal) / (1 + iva / 100) * 100) / 100; if (base > 0) setG(o => ({ ...o, lineas: [{ ...o.lineas[0], precio: String(base).replace(".", ",") }, ...o.lineas.slice(1)] })); }} style={C.btnSm}>Calcular</button></span>
        </div>}
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field l="IRPF retenido"><select value={num(g.irpf_pct)} onChange={e => set("irpf_pct", +e.target.value)} style={C.input}>{IRPFS.map(v => <option key={v} value={v}>{v ? `${v} %` : "Sin retención"}</option>)}</select></Field>
        <Field l="Estado"><Seg full size="sm" valor={g.estado} onChange={(v) => set("estado", v)} opciones={[{ k: "pendiente", t: "Por pagar" }, { k: "pagada", t: "Pagada" }]} /></Field>
      </div>
      {d.hayGastosNuevos && <><Field l="Qué parte se deduce"><Seg full size="sm" valor={otro ? "otro" : deducible} onChange={ponDeducible} opciones={[{ k: "todo", t: "Todo" }, { k: "50", t: isMobile ? "IVA 50 %" : "IVA al 50 %" }, { k: "nada", t: "Nada" }, { k: "otro", t: "Otro" }]} />
        {otro && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
          {[["iva_deducible", "% del IVA"], ["irpf_deducible", "% del gasto"]].map(([k, t]) => <label key={k} style={{ fontSize: 12.5, color: "var(--muted)" }}>{t}<input value={g[k] ?? 100} inputMode="numeric" onChange={e => set(k, Math.min(100, parseInt(e.target.value.replace(/\D/g, "") || "0", 10)))} style={{ ...C.input, marginTop: 4 }} /></label>)}</div>}
        <div style={nota}>En coches y motos lo habitual es deducir la mitad del IVA. Consulta los casos dudosos con tu gestoría.</div></Field>
      <button onClick={() => setMas(m => !m)} aria-expanded={mas} style={{ ...C.btnSm, marginBottom: 12 }}><Icon n="chev" s={15} style={{ transform: mas ? "none" : "rotate(-90deg)" }} />Más opciones</button>
      {mas && <div style={{ ...C.card, marginBottom: 16 }}>
        {(g.documento || "factura") === "factura" && <Field l="Proveedor de"><select value={g.regimen || "nacional"} onChange={e => set("regimen", e.target.value)} style={C.input}><option value="nacional">España, con IVA</option><option value="ue">Otro país de la UE, sin IVA</option><option value="isp">Otros casos sin IVA (inversión del sujeto pasivo)</option></select>
          {(g.regimen || "nacional") !== "nacional" && <div style={nota}>El IVA del 21 % se suma y se resta en el modelo 303. Es lo habitual en la publicidad facturada desde Irlanda.</div>}</Field>}
        <Field l="Se declara en"><select value={triOps.some(o => o.v === g.fecha_declaracion) ? g.fecha_declaracion : ""} onChange={e => set("fecha_declaracion", e.target.value || null)} style={C.input}>{triOps.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}</select></Field>
        {num(g.irpf_pct) > 0 && <Field l="La retención es de"><select value={g.modelo_retencion || (g.categoria === "Alquiler" ? "115" : "111")} onChange={e => set("modelo_retencion", e.target.value)} style={C.input}><option value="111">Un profesional (modelo 111)</option><option value="115">Un alquiler de local (modelo 115)</option></select></Field>}
        {!sinIva && <Field l="Cuota de IVA exacta de la factura (si no coincide por céntimos)" mb={0}>{g.lineas.map(l => <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 13 }}><span style={{ width: 70, color: "var(--muted)" }}>IVA {l.iva} %</span><input value={l.cuota ?? ""} inputMode="decimal" onChange={e => setL(l.id, "cuota", e.target.value)} placeholder={eur(Math.round(num(l.precio) * num(l.iva)) / 100)} aria-label={`Cuota de IVA al ${l.iva} %`} style={C.input} /></label>)}
          {cuotaMala && <div role="alert" style={{ fontSize: 12.5, color: "var(--red)" }}>La cuota se aparta más de 1 € de lo calculado: revisa la base y el tipo de IVA.</div>}</Field>}
      </div>}</>}
      <div style={{ ...C.card, padding: 12, fontSize: 13.5, marginBottom: 16 }}>Base {eur(T.base)} · IVA {eur(T.cuota_iva)}{T.cuota_irpf ? ` · IRPF −${eur(T.cuota_irpf)}` : ""} · <b>Total {eur(T.total)}</b>{(g.documento || "factura") !== "recibo" && T.cuota_iva + P.autoIva > 0 && <div style={{ color: "var(--muted)", marginTop: 3 }}>IVA que recuperas: {eur(P.ivaDeducible)}</div>}</div>
      <Field l="Notas" mb={0}><input value={g.notas || ""} maxLength={2000} onChange={e => set("notas", e.target.value)} style={C.input} /></Field>
    </Sheet>
  );
}

