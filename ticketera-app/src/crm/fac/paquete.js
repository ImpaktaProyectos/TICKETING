// ===================== PAQUETE PARA LA GESTORÍA =====================
// Un ZIP con todos los ingresos y gastos del periodo: facturas, eventos, libros en hoja de cálculo y resumen.
// Si falta un archivo, se dice: nunca se omite en silencio.
import { num } from "./calculo.js";
import { fechaFiscal, partesGasto, resumen } from "./impuestos.js";
import { crearZip } from "./zip.js";

const n2 = (v) => num(v).toFixed(2).replace(".", ",");
// Un texto que empiece por = + - @ lo ejecutaría la hoja de cálculo como fórmula
const celda = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const csv = (filas) => "\ufeff" + filas.map(f => f.map(celda).join(";")).join("\r\n");
const limpio = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 60).replace(/\.+$/, "");
const TIPOS = [21, 10, 4, 0];
const porTipo = (f) => TIPOS.flatMap(t => { const d = (f.desglose || []).find(x => num(x.tipo) === t); return [n2(d?.base), ...(t ? [n2(d?.cuota)] : [])]; });
const CAB = ["Base 21 %", "IVA 21 %", "Base 10 %", "IVA 10 %", "Base 4 %", "IVA 4 %", "Base sin IVA"];

export function libros({ ingresos, gastos, eventos }) {
  const orden = (a, b) => fechaFiscal(a).localeCompare(fechaFiscal(b));
  return {
    "Libro_de_facturas_emitidas.csv": csv([["Número", "Fecha", "Fecha de operación", "Cliente", "NIF", ...CAB, "Base total", "IVA total", "Retención", "Total", "Estado", "Rectificativa"],
      ...[...ingresos].sort(orden).map(f => [f.codigo, f.fecha, f.fecha_operacion, f.contacto?.nombre, f.contacto?.nif, ...porTipo(f), n2(f.base), n2(f.cuota_iva), n2(f.cuota_irpf), n2(f.total), f.estado === "pagada" ? "Cobrada" : "Pendiente", f.rectificativa ? "Sí" : ""])]),
    "Libro_de_gastos.csv": csv([["Número", "Fecha", "Se declara", "Proveedor", "NIF", "Categoría", "Documento", ...CAB, "Base total", "IVA total", "IVA deducible", "Retención", "Total", "Estado"],
      ...[...gastos].sort(orden).map(f => [f.num_proveedor, f.fecha, f.fecha_declaracion || f.fecha, f.contacto?.nombre, f.contacto?.nif, f.categoria, f.documento || "factura", ...porTipo(f), n2(f.base), n2(f.cuota_iva), n2(partesGasto(f).ivaDeducible), n2(f.cuota_irpf), n2(f.total), f.estado === "pagada" ? "Pagada" : "Por pagar"])]),
    ...(eventos.length ? {
      "Eventos/Ventas_de_eventos.csv": csv([["Evento", "Fecha", "Concepto", "Base", "Tipo de IVA", "IVA", "Total", "En los modelos"], ...eventos.flatMap(v => v.grupos.map(g => [v.nombre, v.fecha, g.t, n2(g.base), g.pct, n2(g.iva), n2(g.total), v.estado === "revisar" ? "Por revisar" : v.ventas.includes(g) ? "Sí" : "No: ya facturado"]))]),
      "Eventos/Gastos_de_eventos.csv": csv([["Evento", "Fecha", "Concepto", "Proveedor", "Categoría", "Base", "Tipo de IVA", "IVA", "Total", "En los modelos"], ...eventos.flatMap(v => v.gastosTodos.map(g => [v.nombre, g.fecha, g.concepto, g.proveedor, g.categoria, n2(g.base), g.pct, n2(g.iva), n2(g.total), v.estado === "revisar" ? "Por revisar" : v.gastos.includes(g) ? "Sí" : "No: ya en Facturación"]))]),
    } : {}),
  };
}

// bajar(path) → Blob · generar(factura) → Blob con el PDF · pdfResumen({resumen, avisos}) → Blob · progreso(hechos, total)
export async function crearPaquete({ facturas, eventos = [], anio, tri, revision = [], bajar, generar, pdfResumen, progreso = () => {} }) {
  const R = resumen(facturas, anio, tri), V = R.ingresos.facturas, G = R.gastos.facturas, evs = eventos.filter(v => v.anio === anio && (!tri || v.tri === tri));
  const archivos = [], faltan = [], usados = new Set();
  const pon = (nombre, datos) => { let x = nombre, i = 2; while (usados.has(x)) x = nombre.replace(/(\.[^./]+)?$/, `_${i++}$1`); usados.add(x); archivos.push({ nombre: x, datos }); };
  const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
  const ext = (p) => (String(p).match(/\.([a-z0-9]{1,5})$/i)?.[1] || "pdf").toLowerCase();
  const cola = [
    ...V.map(f => async () => { const nom = `Ingresos/${limpio(f.codigo)}_${limpio(f.contacto?.nombre)}.pdf`; let b; try { if (!f.archivo_path) throw 0; b = await bajar(f.archivo_path); } catch { try { b = await generar(f); } catch { faltan.push(`Factura ${f.codigo}: no se ha podido incluir el PDF`); return; } } pon(nom, await bytes(b)); }),
    ...G.map(f => async () => { const que = `${f.contacto?.nombre || "Sin proveedor"}${f.num_proveedor ? ` · ${f.num_proveedor}` : ""} (${f.fecha})`; if (!f.archivo_path) { faltan.push(`Gasto de ${que}: sin archivo adjunto`); return; } try { pon(`Gastos/${f.fecha}_${limpio(f.contacto?.nombre)}_${limpio(f.num_proveedor || f.documento || "gasto")}.${ext(f.archivo_path)}`, await bytes(await bajar(f.archivo_path))); } catch { faltan.push(`Gasto de ${que}: no se ha podido descargar el archivo`); } }),
    // Los que ya están en Facturación llevan allí su archivo: no se repiten ni se dan por perdidos
    ...evs.flatMap(v => v.gastosTodos.filter(g => !(v.decision?.fuera || []).includes(g.id)).map(g => async () => { if (!g.archivoPath) { faltan.push(`${v.nombre} · ${g.concepto}: sin foto o factura`); return; } try { pon(`Eventos/Gastos/${limpio(v.nombre)}_${limpio(g.concepto)}.${ext(g.archivoPath)}`, await bytes(await bajar(g.archivoPath))); } catch { faltan.push(`${v.nombre} · ${g.concepto}: no se ha podido descargar el archivo`); } })),
  ];
  let i = 0, hechos = 0; const total = cola.length;
  await Promise.all(Array.from({ length: 4 }, async () => { while (i < total) { await cola[i++](); progreso(++hechos, total); } }));
  Object.entries(libros({ ingresos: V, gastos: G, eventos: evs })).forEach(([k, v]) => pon(k, v));
  const s = (xs, f) => Math.round(xs.reduce((t, x) => t + f(x), 0) * 100) / 100;
  const filas = [["Facturas emitidas · base", R.ingresos.base], ["Facturas emitidas · IVA", R.ingresos.iva], ["Retenciones en tus facturas", R.ingresos.retenciones], ["Gastos · base", R.gastos.base], ["Gastos · IVA de las facturas", R.gastos.iva], ["Gastos · IVA deducible", R.gastos.ivaDeducible], ["Retenciones a proveedores", R.gastos.retenciones],
    ...(evs.length ? [["Eventos sin factura · base de ventas", s(evs, v => s(v.ventas, g => g.base))], ["Eventos sin factura · IVA de ventas", s(evs, v => s(v.ventas, g => g.iva))], ["Eventos · base de gastos incluidos", s(evs, v => s(v.gastos, g => g.base))], ["Eventos · IVA de gastos incluidos", s(evs, v => s(v.gastos, g => g.iva))]] : [])];
  const otros = revision.filter(r => !/Sin archivo adjunto|sin foto o factura/.test(r.texto)).map(r => `${r.que}: ${r.texto}`);
  const avisos = [...faltan.sort(), ...otros];
  pon("Resumen.pdf", await bytes(await pdfResumen({ resumen: filas, avisos })));
  return { zip: crearZip(archivos), faltan, avisos, resumen: filas, ingresos: V.length, gastos: G.length, eventos: evs.length };
}
