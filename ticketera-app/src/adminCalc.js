// ===================== PANEL TIXFAST: reglas puras (sin red), probadas en adminCalc.test.mjs =====================
// Códigos de descuento (se guardan en Stripe), avisos de «Por hacer» y resumen de cada apartado del negocio.
const eur = (n) => (Number(n) || 0).toLocaleString("es-ES", { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2, useGrouping: "always" }) + " €";
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const num = (v) => { const t = String(v ?? "").trim().replace(",", "."); return t === "" ? null : Number(t); };

// El precio del plan ya está creado en Stripe tal y como está puesto aquí
export const enStripe = (p) => !!p.stripe_price_id && Number(p.stripe_price_importe) === Number(p.precio_mes);
export const aLaVenta = (planes) => (planes || []).filter(p => !p.sistema && !p.archivado && p.publico && Number(p.precio_mes) > 0);

/* ---------- Códigos de descuento ---------- */
export const DURACIONES = [[1, "1 mes"], [3, "3 meses"], [6, "6 meses"], [12, "1 año"], [0, "Siempre"]];   // 0 = para siempre
export const limpiarCodigo = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
// Sin letras ni números que se confunden al dictarlos (0/O, 1/I/L)
export function codigoAlAzar(azar = Math.random) { const s = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; return "TIX" + Array.from({ length: 5 }, () => s[Math.floor(azar() * s.length)]).join(""); }
export const duracionTxt = (m) => (m === 0 ? "para siempre" : m === 1 ? "el primer mes" : m === 12 ? "durante 1 año" : `durante ${m} meses`);
export const descuentoTxt = (c) => `${c.pct ? `${String(c.pct).replace(".", ",")} %` : eur(c.euros)} ${duracionTxt(c.meses)}`;
export function estadoCodigo(c, ahora = Date.now()) {
  if (c.max && c.usos >= c.max) return { t: "Agotado", c: "var(--muted)", vivo: false };
  if (c.caduca && new Date(c.caduca).getTime() <= ahora) return { t: "Caducado", c: "var(--muted)", vivo: false };
  return c.activo ? { t: "Activo", c: "var(--green)", vivo: true } : { t: "Desactivado", c: "var(--amber)", vivo: false };
}
export const precioCon = (precio, c) => Math.max(0, Math.round((c.pct ? Number(precio) * (1 - c.pct / 100) : Number(precio) - c.euros) * 100) / 100);
// Del formulario a lo que se manda al servidor (o la lista de errores para enseñar)
export function formularioACodigo(f, ahora = Date.now()) {
  const errores = [], codigo = limpiarCodigo(f.codigo), v = num(f.valor), max = num(f.max);
  if (codigo.length < 3) errores.push("El código necesita al menos 3 letras o números.");
  if (f.tipo === "pct" ? !(v >= 1 && v <= 100) : !(v > 0 && v <= 10000)) errores.push(f.tipo === "pct" ? "El descuento va del 1 al 100 %." : "Escribe cuántos euros se descuentan.");
  if (max != null && !(Number.isInteger(max) && max >= 1 && max <= 100000)) errores.push("El máximo de usos tiene que ser un número a partir de 1.");
  const caduca = f.caduca ? new Date(f.caduca + "T23:59:59") : null;
  if (caduca && !(caduca.getTime() > ahora)) errores.push("La fecha de fin ya ha pasado.");
  return { errores, datos: { codigo, pct: f.tipo === "pct" ? v : null, euros: f.tipo === "pct" ? null : v, meses: f.meses, plan: f.plan || null, max, caduca: caduca ? caduca.toISOString() : null, nuevos: !!f.nuevos } };
}

/* ---------- Inicio: lo que necesita atención, de más a menos urgente ---------- */
// Cada dato puede faltar (aún cargando o sin permiso): entonces no se avisa de nada sobre él.
export function porHacer({ resumen, planes, stripe, comisiones, crecimiento }) {
  const l = [], venta = aLaVenta(planes), e = resumen?.por_estado || {};
  if (stripe && !stripe.conectado) l.push({ k: "stripe", tono: "rojo", ico: "tarjeta", t: "Stripe no está conectado", sub: "Sin él no se pueden cobrar las suscripciones", ir: "planes" });
  if (planes && !venta.length) l.push({ k: "venta", tono: "rojo", ico: "dinero", t: "No hay ningún plan a la venta", sub: "Nadie puede suscribirse hasta que haya uno", ir: "planes" });
  if (e.impagada > 0) l.push({ k: "impago", tono: "rojo", ico: "tarjeta", t: `${plural(e.impagada, "cliente", "clientes")} con un pago fallido`, sub: "Escribirles a tiempo evita perderlos", ir: "riesgo" });
  if (resumen?.errores_24h > 0) l.push({ k: "errores", tono: "rojo", ico: "aviso", t: plural(resumen.errores_24h, "error en las últimas 24 horas", "errores en las últimas 24 horas"), sub: `${resumen.errores_7d || 0} en 7 días`, ir: "errores" });
  const sin = stripe?.conectado ? venta.filter(p => !enStripe(p)) : [];
  if (sin.length) l.push({ k: "precio", tono: "ambar", ico: "nube", t: `Falta enviar a Stripe: ${sin.map(p => p.nombre).join(", ")}`, sub: "El precio nuevo aún no está en la pasarela de pago", ir: "planes" });
  if (stripe?.conectado && stripe.modo === "pruebas") l.push({ k: "pruebas", tono: "ambar", ico: "matraz", t: "Stripe está en modo pruebas", sub: "Los cobros no son reales", ir: "planes" });
  const a = comisiones?.ajustes;
  if (a && !(a.razon_social && a.nif)) { const n = (comisiones.facturas || []).filter(f => f.estado === "falta_emisor").length; l.push({ k: "fiscal", tono: "ambar", ico: "recibo", t: "Faltan los datos fiscales", sub: n ? `${plural(n, "factura espera", "facturas esperan")} para salir` : "Hacen falta para emitir las facturas de comisión", ir: "facturas" }); }
  if (resumen?.cancelan_al_final > 0) l.push({ k: "cancelan", tono: "ambar", ico: "salida", t: `${plural(resumen.cancelan_al_final, "cliente cancela", "clientes cancelan")} al acabar su periodo`, sub: "Un descuento a tiempo puede hacer que se queden", ir: "riesgo" });
  const acaban = (crecimiento?.riesgo || []).filter(r => r.motivo === "prueba_acaba").length;
  if (acaban) l.push({ k: "acaban", tono: "ambar", ico: "reloj", t: `${plural(acaban, "prueba termina", "pruebas terminan")} en menos de 2 días`, sub: "Buen momento para ayudarles a decidirse", ir: "riesgo" });
  return l;
}
// Inicio: qué hay puesto ahora mismo en cada apartado (sin el dato, una frase que explica para qué sirve)
export function resumenNegocio({ planes, codigos, comisiones, crecimiento }, ahora = Date.now()) {
  const venta = aLaVenta(planes), a = comisiones?.ajustes, cfg = crecimiento?.config;
  const vivos = (codigos || []).filter(c => estadoCodigo(c, ahora).vivo).length, sec = Object.values(cfg?.secuencias || {});
  const r = cfg?.oferta_retencion;
  return {
    planes: !planes ? "Qué se vende y a qué precio" : venta.length ? `${plural(venta.length, "plan", "planes")} a la venta, desde ${eur(Math.min(...venta.map(p => Number(p.precio_mes))))} al mes` : "Ninguno a la venta",
    descuentos: !codigos ? "Códigos para dar a los clientes" : vivos ? plural(vivos, "código activo", "códigos activos") : "Ningún código activo",
    ofertas: r?.descuento > 0 ? `${r.descuento} % ${duracionTxt(Number(r.meses) || 1)} a quien va a cancelar` : "Descuentos para quien va a cancelar",
    comisiones: a ? `${String(a.comision_pct ?? 0).replace(".", ",")} % por entrada, mínimo ${eur(a.comision_min)}` : "Lo que se cobra por cada entrada",
    facturas: a ? (a.razon_social && a.nif ? `${a.razon_social} · ${a.nif}` : "Faltan los datos fiscales") : "Datos fiscales y facturas emitidas",
    automaticos: cfg ? `${sec.filter(s => s.activo).length} de ${sec.length} en marcha` : "Bienvenida, impagos y recuperación",
  };
}
