// VERI*FACTU · piezas sin red: se prueban con Node (ticketera-app/src/crm/fac/verifactu.test.mjs)
// Registro de alta, huella, sobre de envío y lectura de la respuesta, según los esquemas publicados por la AEAT (versión 1.0).
const NS = "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/";
export const SERVICIO = {
  pruebas: "https://prewww1.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  pruebas_sello: "https://prewww10.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  real: "https://www1.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
  real_sello: "https://www10.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP",
};
export const MAX_ENVIO = 1000;
const n2 = (v) => { const x = Number(v); if (!Number.isFinite(x)) throw new Error("Importe no válido"); return (x === 0 ? 0 : x).toFixed(2); };
const fecha = (iso) => String(iso).slice(0, 10).split("-").reverse().join("-");
// deno-lint-ignore no-control-regex
const texto = (s, max) => [...String(s ?? "").replace(/[\x00-\x1f\x7f\ufffe\uffff]+/g, " ").trim()].slice(0, max).join("").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const e = (nombre, valor) => (valor === undefined || valor === null || valor === "" ? "" : `<sf:${nombre}>${valor}</sf:${nombre}>`);

// ---------- Países: nombre escrito en la ficha → código. La app usa la misma lista (fac/paises.js) ----------
export const PAISES = { "españa": "ES", alemania: "DE", austria: "AT", "bélgica": "BE", bulgaria: "BG", chipre: "CY", croacia: "HR", dinamarca: "DK", eslovaquia: "SK", eslovenia: "SI", estonia: "EE", finlandia: "FI", francia: "FR", grecia: "GR", "hungría": "HU", irlanda: "IE", italia: "IT", letonia: "LV", lituania: "LT", luxemburgo: "LU", malta: "MT", "países bajos": "NL", polonia: "PL", portugal: "PT", "república checa": "CZ", "rumanía": "RO", suecia: "SE",
  andorra: "AD", argentina: "AR", brasil: "BR", "canadá": "CA", chile: "CL", china: "CN", colombia: "CO", "estados unidos": "US", "japón": "JP", marruecos: "MA", "méxico": "MX", noruega: "NO", "perú": "PE", "reino unido": "GB", suiza: "CH", "turquía": "TR", uruguay: "UY", venezuela: "VE" };
const UE = new Set(["DE", "AT", "BE", "BG", "CY", "HR", "DK", "SK", "SI", "EE", "FI", "FR", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "CZ", "RO", "SE"]);
const llano = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const POR_NOMBRE = new Map(Object.entries(PAISES).map(([k, v]) => [llano(k), v]));
export const codigoPais = (p) => { const s = String(p || "España").trim(); return POR_NOMBRE.get(llano(s)) || (/^[A-Z]{2}$/.test(s) && [...POR_NOMBRE.values()].includes(s) ? s : null); };

export function identificar({ nombre, nif, pais }) {
  const id = String(nif || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), cp = codigoPais(pais);
  if (!cp) throw new Error(`País no reconocido: ${pais}`);
  if (!id) throw new Error("Falta el NIF del cliente");
  if (cp === "ES") return `${e("NombreRazon", texto(nombre, 120))}${e("NIF", id)}`;
  // NIF-IVA de la UE (empieza por el código del país; Grecia usa EL) o documento oficial de otro país
  const pref = cp === "GR" ? "EL" : cp;
  return `${e("NombreRazon", texto(nombre, 120))}<sf:IDOtro>${UE.has(cp) && id.startsWith(pref) ? `${e("IDType", "02")}` : `${e("CodigoPais", cp)}${e("IDType", "04")}`}${e("ID", id.slice(0, 20))}</sf:IDOtro>`;
}

// ---------- Huella (SHA-256) ----------
export const cadenaAlta = (d) => `IDEmisorFactura=${d.nif}&NumSerieFactura=${d.codigo}&FechaExpedicionFactura=${fecha(d.fecha)}&TipoFactura=${d.tipo}&CuotaTotal=${n2(d.cuota)}&ImporteTotal=${n2(d.importe)}&Huella=${d.anterior?.huella || ""}&FechaHoraHusoGenRegistro=${d.fecha_hora}`;
export const huellaAlta = async (d) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cadenaAlta(d))))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

function detalle(d) {
  const base = e("BaseImponibleOimporteNoSujeto", n2(d.base)), tipo = Number(d.tipo), m = d.motivo;
  const linea = (regimen, dentro) => `<sf:DetalleDesglose>${e("Impuesto", "01")}${e("ClaveRegimen", regimen)}${dentro}</sf:DetalleDesglose>`;
  if (tipo > 0) return linea("01", `${e("CalificacionOperacion", "S1")}${e("TipoImpositivo", n2(tipo))}${base}${e("CuotaRepercutida", n2(d.cuota))}`);
  if (m === "S2") return linea("01", `${e("CalificacionOperacion", "S2")}${e("TipoImpositivo", "0.00")}${base}${e("CuotaRepercutida", "0.00")}`);
  if (m === "N1" || m === "N2") return linea("01", `${e("CalificacionOperacion", m)}${base}`);
  if (/^E[1-6]$/.test(m || "")) return linea(m === "E2" || m === "E3" ? "02" : "01", `${e("OperacionExenta", m)}${base}`);
  throw new Error("Falta el motivo de la venta sin IVA");
}

// d: datos congelados al emitir · sif: productor del programa
export async function registroAlta(d, sif) {
  if (await huellaAlta(d) !== d.huella) throw new Error("La huella no coincide con los datos de la factura");
  const ident = (nif, num, f) => `${e("IDEmisorFactura", nif)}${e("NumSerieFactura", texto(num, 60))}${e("FechaExpedicionFactura", fecha(f))}`;
  return `<sf:RegistroAlta>${e("IDVersion", "1.0")}<sf:IDFactura>${ident(d.nif, d.codigo, d.fecha)}</sf:IDFactura>${e("NombreRazonEmisor", texto(d.razon, 120))}` +
    `${e("Subsanacion", d.subsanacion)}${e("RechazoPrevio", d.rechazo_previo)}${e("TipoFactura", d.tipo)}` +
    (d.tipo[0] === "R" ? `${e("TipoRectificativa", "I")}${d.rectifica?.length ? `<sf:FacturasRectificadas>${d.rectifica.map((r) => `<sf:IDFacturaRectificada>${ident(r.nif, r.codigo, r.fecha)}</sf:IDFacturaRectificada>`).join("")}</sf:FacturasRectificadas>` : ""}` : "") +
    `${d.fecha_operacion && d.fecha_operacion !== d.fecha ? e("FechaOperacion", fecha(d.fecha_operacion)) : ""}${e("DescripcionOperacion", texto(d.descripcion, 500) || "Prestación de servicios")}` +
    `<sf:Destinatarios><sf:IDDestinatario>${identificar(d.destinatario)}</sf:IDDestinatario></sf:Destinatarios>` +
    `<sf:Desglose>${d.desglose.map(detalle).join("")}</sf:Desglose>${e("CuotaTotal", n2(d.cuota))}${e("ImporteTotal", n2(d.importe))}` +
    `<sf:Encadenamiento>${d.anterior ? `<sf:RegistroAnterior>${ident(d.anterior.nif, d.anterior.codigo, d.anterior.fecha)}${e("Huella", d.anterior.huella)}</sf:RegistroAnterior>` : e("PrimerRegistro", "S")}</sf:Encadenamiento>` +
    `<sf:SistemaInformatico>${e("NombreRazon", texto(sif.nombre, 120))}${e("NIF", sif.nif)}${e("NombreSistemaInformatico", "TIXFAST")}${e("IdSistemaInformatico", "TX")}${e("Version", "1.0")}${e("NumeroInstalacion", texto(d.instalacion, 100))}${e("TipoUsoPosibleSoloVerifactu", "N")}${e("TipoUsoPosibleMultiOT", "S")}${e("IndicadorMultiplesOT", "N")}</sf:SistemaInformatico>` +
    `${e("FechaHoraHusoGenRegistro", d.fecha_hora)}${e("TipoHuella", "01")}${e("Huella", d.huella)}</sf:RegistroAlta>`;
}
export const cuerpoEnvio = ({ emisor, registros, incidencia }) => `<sfLR:RegFactuSistemaFacturacion xmlns:sfLR="${NS}SuministroLR.xsd" xmlns:sf="${NS}SuministroInformacion.xsd"><sfLR:Cabecera><sf:ObligadoEmision>${e("NombreRazon", texto(emisor.razon, 120))}${e("NIF", emisor.nif)}</sf:ObligadoEmision>${incidencia ? `<sf:RemisionVoluntaria>${e("Incidencia", "S")}</sf:RemisionVoluntaria>` : ""}</sfLR:Cabecera>${registros.map((r) => `<sfLR:RegistroFactura>${r}</sfLR:RegistroFactura>`).join("")}</sfLR:RegFactuSistemaFacturacion>`;
export const sobre = (cuerpo) => `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/><soapenv:Body>${cuerpo}</soapenv:Body></soapenv:Envelope>`;

// ---------- Respuesta ----------
const quita = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
const trozos = (xml, nombre) => [...xml.matchAll(new RegExp(`<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}>`, "g"))].map((m) => m[1]);
const uno = (xml, nombre) => { const t = trozos(xml, nombre)[0]; return t === undefined ? null : quita(t); };
const ESTADOS = { Correcto: "aceptado", AceptadoConErrores: "con_errores", Incorrecto: "rechazado", Correcta: "aceptado", AceptadaConErrores: "con_errores" };
export function leerRespuesta(xml) {
  const falta = trozos(xml, "Fault")[0];
  if (falta) return { fallo: uno(falta, "faultstring") || uno(falta, "Text") || "Hacienda no ha podido leer el envío" };
  if (!uno(xml, "EstadoEnvio")) return { fallo: "Hacienda ha respondido algo inesperado" };
  const espera = parseInt(uno(xml, "TiempoEsperaEnvio") || "60", 10);
  return { csv: uno(xml, "CSV"), espera: Number.isFinite(espera) ? Math.min(Math.max(espera, 1), 86400) : 60, lineas: trozos(xml, "RespuestaLinea").map((l) => {
    const dup = trozos(l, "RegistroDuplicado")[0], sin = dup === undefined ? l : l.replace(dup, "");
    let estado = ESTADOS[uno(sin, "EstadoRegistro")] || "rechazado", codigo = uno(sin, "CodigoErrorRegistro"), mensaje = uno(sin, "DescripcionErrorRegistro");
    // Ya lo tenía (se perdió la respuesta de un envío anterior): vale el estado con el que lo guardó
    if (dup !== undefined && ESTADOS[uno(dup, "EstadoRegistroDuplicado")]) { estado = ESTADOS[uno(dup, "EstadoRegistroDuplicado")]; codigo = uno(dup, "CodigoErrorRegistro"); mensaje = uno(dup, "DescripcionErrorRegistro"); }
    return { codigo_factura: uno(l, "NumSerieFactura"), estado, error: codigo, mensaje };
  }) };
}
// Une cada registro enviado con su respuesta: por número y, si se repite, por orden
export function casar(registros, lineas) {
  const cola = new Map(); lineas.forEach((l) => { const k = l.codigo_factura; cola.set(k, [...(cola.get(k) || []), l]); });
  return registros.map((r) => ({ registro: r, linea: cola.get(r.codigo)?.shift() || null }));
}

// ---------- Certificado: NIF del titular (persona) o de la empresa representada ----------
export function nifsCertificado(atributos) {
  const vals = atributos.filter((a) => ["2.5.4.97", "2.5.4.5"].includes(a.type)).map((a) => String(a.value || "").toUpperCase());
  return [...new Set(vals.map((v) => v.replace(/^(VATES|IDCES|NTRES|PNOES)-?/, "").replace(/[^A-Z0-9]/g, "")).filter((v) => /^[A-Z0-9]{9}$/.test(v)))];
}
