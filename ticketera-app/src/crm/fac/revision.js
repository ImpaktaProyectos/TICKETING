// ===================== REVISIÓN DEL TRIMESTRE =====================
// Lo que falta o conviene mirar antes de enviar el trimestre a la gestoría. No bloquea nada.
import { enPeriodo, validarNif } from "./impuestos.js";
import { parecido } from "./eventosFiscal.js";
const limpio = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Gastos que parecen el mismo: igual número y proveedor, o el mismo archivo
export function duplicados(g, facturas) {
  const nif = limpio(g.contacto?.nif) || limpio(g.contacto?.nombre), nro = limpio(g.num_proveedor);
  return facturas.filter(f => f.tipo === "recibida" && f.id !== g.id && ((nro && nif && limpio(f.num_proveedor) === nro && (limpio(f.contacto?.nif) || limpio(f.contacto?.nombre)) === nif) || (g.archivo_huella && f.archivo_huella === g.archivo_huella)));
}

export function revisar({ facturas, eventos = [], anio, tri }) {
  const out = [], pon = (nivel, texto, x = {}) => out.push({ nivel, texto, ...x });
  const nombre = (f) => f.contacto?.nombre || "Sin nombre", D = facturas.filter(f => enPeriodo(f, anio, tri));
  D.filter(f => f.tipo === "recibida").forEach(f => {
    const que = `${nombre(f)}${f.num_proveedor ? ` · ${f.num_proveedor}` : ""}`, factura = !f.documento || f.documento === "factura";
    if (!f.archivo_path) pon("corregir", "Sin archivo adjunto", { f, que });
    if (factura && !f.num_proveedor) pon("corregir", "Sin número de factura", { f, que });
    if (factura && !f.contacto?.nif) pon("corregir", "Sin NIF del proveedor", { f, que });
    else if (factura && (f.regimen || "nacional") === "nacional" && !validarNif(f.contacto.nif)) pon("corregir", "El NIF del proveedor no parece válido", { f, que });
    if (duplicados(f, facturas).length) pon("corregir", "Posible gasto duplicado", { f, que });
    if (f.regimen === "ue") pon("comprobar", "Compra a la UE: puede hacer falta el modelo 349", { f, que });
  });
  D.filter(f => f.tipo === "emitida").forEach(f => {
    const que = `${f.codigo || "Borrador"} · ${nombre(f)}`;
    if (f.estado === "borrador") { pon("comprobar", "Borrador sin emitir: no está sumado", { f, que }); return; }
    if ((f.contacto?.pais || "España") === "España" && f.contacto?.nif && !validarNif(f.contacto.nif)) pon("corregir", "El NIF del cliente no parece válido", { f, que });
    if (!f.archivo_path) pon("comprobar", "El PDF no está guardado en el archivo", { f, que });
    if ((f.desglose || []).some(d => Number(d.tipo) === 0)) pon("comprobar", "Factura sin IVA: confirma el motivo", { f, que });
  });
  // Saltos de numeración, por serie y año
  const series = {}; facturas.filter(f => f.tipo === "emitida" && f.numero && String(f.fecha).startsWith(String(anio))).forEach(f => (series[f.serie] ||= new Set()).add(f.numero));
  Object.entries(series).forEach(([s, set]) => { const max = Math.max(...set); const faltan = []; for (let i = 1; i < max; i++) if (!set.has(i)) faltan.push(i); if (faltan.length) pon("corregir", `Falta ${faltan.length === 1 ? "el número" : "los números"} ${faltan.slice(0, 5).join(", ")}${faltan.length > 5 ? "…" : ""} en la serie ${s}${anio}`, { que: "Numeración" }); });
  eventos.filter(v => v.anio === anio && (!tri || v.tri === tri)).forEach(v => {
    if (v.estado === "revisar") pon("corregir", "Evento por revisar: no está sumado en Impuestos", { evento: v, que: v.nombre });
    v.gastosTodos.forEach(g => { if (!(v.decision?.fuera || []).includes(g.id) && parecido(g, facturas)) pon("corregir", "Este gasto del evento también parece estar en Facturación", { evento: v, que: `${v.nombre} · ${g.concepto}` }); if (!g.archivoPath && !(v.decision?.fuera || []).includes(g.id)) pon("comprobar", "Gasto del evento sin foto o factura", { evento: v, que: `${v.nombre} · ${g.concepto}` }); });
  });
  return out.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "corregir" ? -1 : 1));
}
