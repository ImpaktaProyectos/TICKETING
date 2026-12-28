// ===================== FACTURACIÓN · acceso a datos =====================
// Tablas propias (ticket_fac_*): NO se mezclan con los ingresos y gastos de los eventos.
import { supabase } from "../../supabase";
import { calcular, calcularGasto, MESES } from "./calculo";
import { fechaFiscal, periodo } from "./impuestos";
import { loadCuenta } from "../crmdb";

const ok = ({ data, error }) => { if (error) throw new Error(traducir(error.message)); return data; };
const traducir = (m = "") => {
  if (/row-level security|permission denied/i.test(m)) return "No tienes permiso para esto";
  if (/ticket_fac_emisor_nif_check/.test(m)) return "El NIF no es válido: solo letras y números, sin guiones";
  if (/ticket_fac_codigo_uq/.test(m)) return "Ya existe una factura con ese número";
  if (/ticket_fac_recurrentes/.test(m) && /does not exist|schema cache/i.test(m)) return "Falta activar las facturas que se repiten en la base de datos";
  if (/ticket_fac_asientos_apertura_uq/.test(m)) return "Ya hay saldos iniciales en ese año: ábrelos desde el Diario para cambiarlos";
  if (/violates check constraint/.test(m)) return "Hay algún dato no válido o demasiado largo";
  return m.replace(/^.*?ERROR:\s*/, "");
};
async function uid() { const { data } = await supabase.auth.getUser(); return data.user.id; }

// Supabase devuelve como mucho 1.000 filas por respuesta: se pide por páginas hasta el final.
// Si una página falla, falla todo: mejor un aviso que unas sumas incompletas.
async function todas(consulta) {
  const out = [];
  for (let i = 0; ; i += 1000) { const xs = ok(await consulta().range(i, i + 999)) || []; out.push(...xs); if (xs.length < 1000) return out; }
}
let sinColumnas = false;
export async function cargar() {
  const [em, contactos, fs] = await Promise.all([
    supabase.from("ticket_fac_emisor").select("*").maybeSingle(),
    todas(() => supabase.from("ticket_fac_contactos").select("*").order("nombre").order("id")),
    todas(() => supabase.from("ticket_fac_facturas").select("*").order("id")),
  ]);
  const facturas = fs.sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.numero ?? Infinity) - (a.numero ?? Infinity) || 0);
  // Lo añadido después es opcional: si una tabla aún no existe, el resto del módulo sigue funcionando.
  const [rs, aj, tr, ev, pr, mo, co, as, vf] = await Promise.all([
    supabase.from("ticket_fac_recurrentes").select("*").order("nombre"),
    supabase.from("ticket_fac_ajustes").select("*").maybeSingle(),
    supabase.from("ticket_fac_trimestres").select("*"),
    todas(() => supabase.from("ticket_fac_eventos").select("*").order("evento_id")).catch(() => null),
    todas(() => supabase.from("ticket_fac_presupuestos").select("*").order("id")).catch(() => null),
    todas(() => supabase.from("ticket_fac_movimientos").select("*").order("id")).catch(() => null),
    todas(() => supabase.from("ticket_fac_conciliaciones").select("*").order("movimiento_id").order("factura_id")).catch(() => null),
    todas(() => supabase.from("ticket_fac_asientos").select("*").order("id")).catch(() => null),
    todas(() => supabase.from("ticket_fac_vf_registros").select("id, factura_id, tipo, estado, error, mensaje, csv, enviado_en, datos").order("id")).catch(() => null),
  ]);
  // Solo si la base de datos confirma que la tabla no existe (no por un corte de red): los gastos se guardan sin las columnas nuevas
  sinColumnas = ["PGRST205", "42P01"].includes(aj.error?.code);
  return { emisor: ok(em), contactos, facturas, recurrentes: rs.error ? [] : rs.data || [], hayRecurrentes: !rs.error,
    hayImpuestos: !aj.error && !tr.error && !!ev && !!pr, ajustes: aj.data || {}, trimestres: tr.data || [], decisiones: Object.fromEntries((ev || []).map(x => [x.evento_id, x.datos])),
    presupuestos: (pr || []).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero - a.numero),
    hayBanco: !!mo && !!co, movimientos: (mo || []).sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.creado_en).localeCompare(String(a.creado_en))), conciliaciones: co || [], hayContabilidad: !!as, asientos: as || [], hayGastosNuevos: !sinColumnas, hayVerifactu: !!vf, registros: vf || [] };
}

// ---------- Banco ----------
// Todos llevan la misma marca de tiempo: así se puede quitar una importación entera
export async function importarMovimientos(xs) {
  const creado_en = new Date().toISOString(), owner_id = await uid();
  const filas = xs.map(x => ({ owner_id, cuenta: x.cuenta, fecha: x.fecha, concepto: x.concepto || "", importe: x.importe, saldo: x.saldo ?? null, huella: x.huella, creado_en }));
  for (let i = 0; i < filas.length; i += 500) ok(await supabase.from("ticket_fac_movimientos").upsert(filas.slice(i, i + 500), { onConflict: "owner_id,huella", ignoreDuplicates: true }));
}
export async function borrarMovimientos(x) { ok(await (x.id ? supabase.from("ticket_fac_movimientos").delete().eq("id", x.id) : supabase.from("ticket_fac_movimientos").delete().eq("creado_en", x.creado_en))); }
export async function conciliar(id, lineas, tipo) { ok(await supabase.rpc("fac_conciliar", { p_movimiento: id, p_lineas: lineas || [], p_tipo: tipo || null })); }

// ---------- Impuestos ----------
export async function guardarAjustes(x) {
  const CA = ["estimacion", "cifra_menor_250", "sin_130", "modo_202", "base_202", "gestoria_nombre", "gestoria_email"];
  return ok(await supabase.from("ticket_fac_ajustes").upsert({ ...Object.fromEntries(CA.filter(k => x[k] !== undefined).map(k => [k, x[k] === "" ? null : x[k]])), owner_id: await uid(), actualizado_en: new Date().toISOString() }).select("*").single());
}
export async function guardarTrimestre(t) {
  return ok(await supabase.from("ticket_fac_trimestres").upsert({ owner_id: await uid(), anio: t.anio, tri: t.tri, otros: t.otros || {}, importe_202: t.importe_202 ?? null, presentados: t.presentados || {}, actualizado_en: new Date().toISOString() }).select("*").single());
}
export async function guardarDecision(eventoId, datos) { ok(await supabase.from("ticket_fac_eventos").upsert({ owner_id: await uid(), evento_id: eventoId, datos, actualizado_en: new Date().toISOString() })); }
// Eventos de un año entero (el modelo 130 es acumulado): ventas ya sumadas por el servidor, ingresos y gastos del CRM
export async function cargarEventos(anio) {
  const desde = `${anio}-01-01`, hasta = `${anio}-12-31`;
  const [evs, ventas, cuenta, aj] = await Promise.all([
    todas(() => supabase.from("ticket_eventos").select("id, nombre, fecha, ticket_style, ticket_puntos(id, nombre)").is("borrado_en", null).gte("fecha", desde).lte("fecha", hasta).order("id")),
    todas(() => supabase.rpc("fac_ventas_eventos", { p_desde: desde, p_hasta: hasta }).order("punto_id")),
    loadCuenta({ estricto: true }),
    supabase.from("ticket_crm_ajustes").select("datos").maybeSingle(),
  ]);
  return { eventos: evs.map(e => ({ id: e.id, name: e.nombre, fecha: e.fecha, style: e.ticket_style || {}, puntos: (e.ticket_puntos || []).map(p => ({ id: p.id, name: p.nombre })) })), ventas, ...cuenta, ajustes: ok(aj)?.datos || {} };
}

// ---------- Presupuestos ----------
const CAMPOS_P = ["estado", "fecha", "validez", "contacto_id", "contacto", "irpf_pct", "forma_pago", "notas", "plantilla"];
export async function guardarPresupuesto(p) {
  const t = calcular(p.lineas || [], p.irpf_pct);
  const fila = { ...Object.fromEntries(CAMPOS_P.filter(k => p[k] !== undefined).map(k => [k, p[k] === "" ? null : p[k]])), lineas: p.lineas || [], base: t.base, cuota_iva: t.cuota_iva, cuota_irpf: t.cuota_irpf, total: t.total, desglose: t.desglose };
  if (p.id) return ok(await supabase.from("ticket_fac_presupuestos").update(fila).eq("id", p.id).select("*").single());
  return ok(await supabase.from("ticket_fac_presupuestos").insert(fila).select("*").single());
}
export async function estadoPresupuesto(id, estado) { return ok(await supabase.from("ticket_fac_presupuestos").update({ estado }).eq("id", id).select("*").single()); }
export async function borrarPresupuesto(id) { ok(await supabase.from("ticket_fac_presupuestos").delete().eq("id", id)); }
export async function facturarPresupuesto(id) { return ok(await supabase.rpc("fac_presupuesto_facturar", { p_id: id })); }

// ---------- Contabilidad: asientos escritos a mano ----------
export async function guardarAsiento(a) {
  const x = { tipo: a.tipo, fecha: a.fecha, concepto: a.concepto, lineas: a.lineas };
  return ok(await (a.id ? supabase.from("ticket_fac_asientos").update(x).eq("id", a.id) : supabase.from("ticket_fac_asientos").insert(x)).select("*").single());
}
export async function borrarAsiento(id) { ok(await supabase.from("ticket_fac_asientos").delete().eq("id", id)); }

// ---------- Google Drive ----------
export async function drive(accion, extra = {}) {
  const { data, error } = await supabase.functions.invoke("drive", { body: { accion, origen: window.location.origin, ...extra } });
  if (error) throw new Error("No se ha podido conectar con Google Drive");
  if (data?.error) throw new Error(data.error);
  return data;
}

// ---------- VERI*FACTU ----------
export async function verifactu(accion, extra = {}) {
  const { data, error } = await supabase.functions.invoke("verifactu", { body: { accion, ...extra } });
  if (error) throw new Error("No se ha podido conectar. Inténtalo de nuevo en unos minutos");
  if (data?.error && !("disponible" in data)) throw new Error(data.error);
  return data;
}
export async function corregirEnvio(id, nombre, nif) { return ok(await supabase.rpc("fac_vf_corregir", { p_factura: id, p_nombre: nombre, p_nif: nif })); }

// Huella del archivo, para reconocer la misma factura subida dos veces
export async function huellaArchivo(blob) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join(""); }

const limpiaNif = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export async function guardarEmisor(e) {
  const fila = { ...e, nif: limpiaNif(e.nif), actualizado_en: new Date().toISOString() };
  delete fila.owner_id;
  return ok(await supabase.from("ticket_fac_emisor").upsert({ ...fila, owner_id: await uid() }).select("*").single());
}
export async function guardarContacto(c) {
  const fila = { tipo: c.tipo || "cliente", nombre: (c.nombre || "").trim(), nif: limpiaNif(c.nif) || null, email: c.email || null, telefono: c.telefono || null,
    direccion: c.direccion || null, cp: c.cp || null, ciudad: c.ciudad || null, provincia: c.provincia || null, pais: c.pais || "España", notas: c.notas || null, actualizado_en: new Date().toISOString() };
  if (c.id) return ok(await supabase.from("ticket_fac_contactos").update(fila).eq("id", c.id).select("*").single());
  return ok(await supabase.from("ticket_fac_contactos").insert(fila).select("*").single());
}
export async function borrarContacto(id) { ok(await supabase.from("ticket_fac_contactos").delete().eq("id", id)); }

// Instantánea del contacto que va dentro de la factura (si luego cambias el contacto, la factura no cambia)
export const fotoContacto = (c) => c ? { nombre: c.nombre, nif: c.nif || "", direccion: c.direccion || "", cp: c.cp || "", ciudad: c.ciudad || "", provincia: c.provincia || "", pais: c.pais || "España", email: c.email || "" } : {};

const CAMPOS = ["tipo", "estado", "serie", "rectificativa", "rectifica_id", "motivo", "fecha", "fecha_operacion", "vencimiento", "contacto_id", "contacto", "lineas", "irpf_pct", "num_proveedor", "categoria", "forma_pago", "notas", "plantilla", "archivo_path", "pagada_en",
  "iva_motivo"], CAMPOS_GASTO = ["documento", "regimen", "iva_deducible", "irpf_deducible", "modelo_retencion", "fecha_declaracion", "archivo_huella"];
export async function guardarFactura(f) {
  const t = f.tipo === "recibida" ? calcularGasto(f) : calcular(f.lineas || [], f.irpf_pct);
  const fila = Object.fromEntries([...CAMPOS, ...(sinColumnas ? [] : CAMPOS_GASTO)].filter(k => f[k] !== undefined).map(k => [k, f[k] === "" ? null : f[k]]));
  Object.assign(fila, { base: t.base, cuota_iva: t.cuota_iva, cuota_irpf: t.cuota_irpf, total: t.total, desglose: t.desglose });
  if (!fila.estado) fila.estado = f.tipo === "recibida" ? "pendiente" : "borrador";
  if (f.id) return ok(await supabase.from("ticket_fac_facturas").update(fila).eq("id", f.id).select("*").single());
  return ok(await supabase.from("ticket_fac_facturas").insert(fila).select("*").single());
}
export async function emitir(id) { return ok(await supabase.rpc("fac_emitir", { p_id: id })); }
export async function marcarPagada(f, pagada) {
  const estado = pagada ? "pagada" : f.tipo === "recibida" ? "pendiente" : "emitida";
  return ok(await supabase.from("ticket_fac_facturas").update({ estado, pagada_en: pagada ? new Date().toISOString().slice(0, 10) : null }).eq("id", f.id).select("*").single());
}
export async function ponerArchivo(id, path) { ok(await supabase.from("ticket_fac_facturas").update({ archivo_path: path }).eq("id", id)); }
export async function borrarFactura(f) {
  ok(await supabase.from("ticket_fac_facturas").delete().eq("id", f.id));   // primero la ficha: si falla, el archivo no se pierde
  if (f.archivo_path) await supabase.storage.from("facturas").remove([f.archivo_path]).catch(() => {});
}
// Recordatorio de cobro: solo se anota cuándo se avisó (también en facturas ya emitidas)
export async function marcarRecordada(id) { ok(await supabase.from("ticket_fac_facturas").update({ recordada_en: new Date().toISOString() }).eq("id", id)); }

// ---------- Facturas que se repiten ----------
export async function generarRecurrentes() { return ok(await supabase.rpc("fac_generar_recurrentes")) || 0; }
export async function guardarRecurrente(r) {
  const fila = { nombre: String(r.nombre || "").trim(), activa: r.activa !== false, cada_meses: Number(r.cada_meses) || 1, inicio: r.inicio,
    contacto_id: r.contacto_id || null, contacto: r.contacto || {}, lineas: r.lineas || [], irpf_pct: Number(r.irpf_pct) || 0,
    forma_pago: r.forma_pago || null, notas: r.notas || null, plantilla: r.plantilla || null, actualizado_en: new Date().toISOString() };
  if (r.id) return ok(await supabase.from("ticket_fac_recurrentes").update(fila).eq("id", r.id).select("*").single());
  return ok(await supabase.from("ticket_fac_recurrentes").insert(fila).select("*").single());
}
export async function borrarRecurrente(id) { ok(await supabase.from("ticket_fac_recurrentes").delete().eq("id", id)); }

export async function registro() { return ok(await supabase.from("ticket_fac_registro").select("*").order("id", { ascending: false }).range(0, 199)) || []; }

// ---------- Archivos: año / trimestre / mes / ingresos|gastos ----------
const seguro = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").slice(0, 70);
export const carpeta = (f) => { const { anio, tri } = periodo(f), m = fechaFiscal(f).slice(5, 7); return `${anio}/T${tri}/${m}-${MESES[+m - 1] || ""}/${f.tipo === "recibida" ? "gastos" : "ingresos"}`; };
export const nombreArchivo = (f, ext = "pdf") => f.tipo === "recibida" ? `${f.fecha}_${seguro(f.contacto?.nombre)}_${seguro(f.num_proveedor || "sin-numero")}.${ext}` : `${seguro(f.codigo || "borrador")}_${seguro(f.contacto?.nombre)}.${ext}`;
export async function subirArchivo(f, blob, ext = "pdf") {
  const nombre = nombreArchivo(f, ext);
  // En gastos se añade parte del identificador: dos tickets del mismo proveedor y día no pueden pisarse
  const path = `${await uid()}/${carpeta(f)}/${f.tipo === "recibida" ? nombre.replace(/(\.[^.]+)$/, `_${f.id.slice(0, 8)}$1`) : nombre}`;
  ok(await supabase.storage.from("facturas").upload(path, blob, { upsert: true, contentType: blob.type || (ext === "pdf" ? "application/pdf" : "image/jpeg") }));
  return path;
}
export async function bajarArchivo(path) { const { data, error } = await supabase.storage.from("facturas").download(path); if (error) throw new Error("No se ha podido descargar el archivo"); return data; }
export async function urlArchivo(path) { return ok(await supabase.storage.from("facturas").createSignedUrl(path, 600)).signedUrl; }
