// TIXFAST · llamadas a Stripe compartidas por las funciones (sin SDK, API REST)
const SK = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
export const hayStripe = () => !!SK;

function formulario(obj: Record<string, unknown>, prefijo = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const clave = prefijo ? `${prefijo}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (x && typeof x === "object") ? formulario(x as Record<string, unknown>, `${clave}[${i}]`, out) : out.append(`${clave}[${i}]`, String(x)));
    else if (typeof v === "object") formulario(v as Record<string, unknown>, clave, out);
    else out.append(clave, String(v));
  }
  return out;
}
export async function stripe(metodo: "GET" | "POST" | "DELETE", ruta: string, params: Record<string, unknown> = {}, clave?: string, version?: string) {
  const cuerpo = formulario(params).toString();
  const headers: Record<string, string> = { Authorization: `Bearer ${SK}`, "Content-Type": "application/x-www-form-urlencoded" };
  if (clave) headers["Idempotency-Key"] = clave;
  if (version) headers["Stripe-Version"] = version;
  const r = await fetch(`https://api.stripe.com/v1/${ruta}${metodo === "GET" && cuerpo ? `?${cuerpo}` : ""}`, { method: metodo, headers, body: metodo === "GET" ? undefined : cuerpo });
  const d = await r.json();
  if (!r.ok) { const e = new Error(d?.error?.message || `Stripe ${r.status}`); (e as any).status = r.status; throw e; }
  return d;
}

// Cupón de descuento X % durante N meses (se crea la primera vez que hace falta)
export async function cupon(pct: number, meses: number) {
  pct = Math.max(1, Math.min(100, Math.round(pct))); meses = Math.max(1, Math.min(12, Math.round(meses)));
  const id = `tixfast-${pct}-${meses}m`;
  try { return (await stripe("GET", `coupons/${id}`)).id as string; }
  catch (e) { if ((e as any).status !== 404) throw e; }
  const c = await stripe("POST", "coupons", { id, percent_off: pct, duration: "repeating", duration_in_months: meses, name: `${pct} % durante ${meses} ${meses === 1 ? "mes" : "meses"}` }, `tixfast-cupon-${id}`);
  return c.id as string;
}
// ---------- Códigos de descuento que el cliente escribe al suscribirse ----------
// Cada código es un cupón de Stripe con su «promotion code». La página de pago de la suscripción ya los admite.
// La versión va fija porque Stripe cambió la forma de estos datos (promotion.coupon) en 2025-09-30.
const V_CODIGOS = "2025-09-30.clover";
const aCodigo = (p: any) => {
  const c = p.promotion?.coupon ?? {};
  return { id: p.id, codigo: p.code, activo: !!p.active && c.valid !== false, usos: p.times_redeemed ?? 0, max: p.max_redemptions ?? null,
    caduca: p.expires_at ? new Date(p.expires_at * 1000).toISOString() : null, nuevos: !!p.restrictions?.first_time_transaction,
    pct: c.percent_off ?? null, euros: c.amount_off != null ? c.amount_off / 100 : null, meses: c.duration === "forever" ? 0 : c.duration_in_months ?? 1,
    plan: c.metadata?.tixfast_plan || null, creado: new Date(p.created * 1000).toISOString() };
};
export async function listarCodigos() {
  const r = await stripe("GET", "promotion_codes", { limit: 100, expand: ["data.promotion.coupon"] }, undefined, V_CODIGOS);
  return (r.data || []).map(aCodigo);
}
export async function existeCodigo(codigo: string) {
  return (await stripe("GET", "promotion_codes", { code: codigo, active: "true", limit: 1 }, undefined, V_CODIGOS)).data?.length > 0;
}
// producto: solo vale para ese plan (sin él, para todos). meses 0 = para siempre
export async function crearCodigo(x: { codigo: string; pct: number | null; euros: number | null; meses: number; plan: string | null; producto: string | null; max: number | null; caduca: number | null; nuevos: boolean }) {
  const c = await stripe("POST", "coupons", {
    ...(x.pct ? { percent_off: x.pct } : { amount_off: Math.round(Number(x.euros) * 100), currency: "eur" }),
    ...(x.meses ? { duration: "repeating", duration_in_months: x.meses } : { duration: "forever" }),
    ...(x.producto ? { applies_to: { products: [x.producto] } } : {}),
    name: `Código ${x.codigo}`, metadata: { tixfast: "codigo", tixfast_plan: x.plan },
  }, undefined, V_CODIGOS);
  try {
    return aCodigo(await stripe("POST", "promotion_codes", { promotion: { type: "coupon", coupon: c.id }, code: x.codigo, max_redemptions: x.max, expires_at: x.caduca,
      ...(x.nuevos ? { restrictions: { first_time_transaction: "true" } } : {}), expand: ["promotion.coupon"] }, undefined, V_CODIGOS));
  } catch (e) { try { await stripe("DELETE", `coupons/${c.id}`); } catch { /* queda sin usar */ } throw e; }
}
export async function activarCodigo(id: string, activo: boolean) {
  return aCodigo(await stripe("POST", `promotion_codes/${id}`, { active: activo ? "true" : "false", expand: ["promotion.coupon"] }, undefined, V_CODIGOS));
}
// Aplica un descuento a una suscripción y anula la cancelación si la había pedido
export async function aplicarDescuento(sub: string, pct: number, meses: number) {
  const id = await cupon(pct, meses);
  return await stripe("POST", `subscriptions/${sub}`, { discounts: [{ coupon: id }], cancel_at_period_end: "false" });
}
// Pausa el cobro N meses (sin acceso mientras dure); se reanuda sola
export async function pausar(sub: string, meses: number) {
  const vuelve = Math.floor(Date.now() / 1000) + Math.round(meses * 30.44 * 86400);
  return await stripe("POST", `subscriptions/${sub}`, { pause_collection: { behavior: "void", resumes_at: vuelve }, cancel_at_period_end: "false" });
}

// ---------- Planes de suscripción: producto y precio en Stripe ----------
// Cada plan de ticket_planes tiene su producto en Stripe (stripe_product_id) y un precio mensual
// (stripe_price_id). Los precios de Stripe no se pueden cambiar: si cambia el importe se crea uno
// nuevo, se pone como precio por defecto del producto y el anterior se desactiva (las suscripciones
// en marcha siguen con el suyo). Se puede llamar las veces que haga falta: no duplica nada.
const cents = (n: number) => Math.round(Number(n) * 100);
export async function sincronizarPlan(db: any, planId: string) {
  const { data: plan, error } = await db.from("ticket_planes").select("*").eq("id", planId).single();
  if (error || !plan) throw new Error("Plan no encontrado");
  if (plan.sistema) throw new Error("Los planes del sistema no van a Stripe");
  const datos = {
    name: `${plan.nombre} · suscripción mensual`,
    description: plan.descripcion || "TPV, reservados y CRM para tus eventos.",
    active: plan.archivado ? "false" : "true",
    metadata: { tixfast_plan: plan.id },
  };
  let producto = plan.stripe_product_id as string | null;
  if (producto) {
    try { await stripe("POST", `products/${producto}`, datos); }
    catch (e) { if ((e as any).status === 404) producto = null; else throw e; }   // borrado a mano en Stripe: se crea otro
  }
  if (!producto) producto = (await stripe("POST", "products", datos, `tixfast-producto-${plan.id}-${Date.now()}`)).id as string;
  let precio = plan.stripe_price_id as string | null;
  const importe = plan.precio_mes != null ? Number(plan.precio_mes) : null;
  if (importe != null && importe > 0 && (!precio || Number(plan.stripe_price_importe) !== importe)) {
    const anterior = precio;
    const pr = await stripe("POST", "prices", { product: producto, currency: "eur", unit_amount: cents(importe), recurring: { interval: "month" },
      nickname: `${plan.nombre} ${importe} €/mes`, metadata: { tixfast_plan: plan.id } }, `tixfast-precio-${plan.id}-${producto}-${cents(importe)}`);
    precio = pr.id as string;
    await stripe("POST", `products/${producto}`, { default_price: precio });
    if (anterior && anterior !== precio) { try { await stripe("POST", `prices/${anterior}`, { active: "false" }); } catch { /* ya no existe */ } }
  }
  await db.from("ticket_planes").update({ stripe_product_id: producto, stripe_price_id: precio, stripe_price_importe: precio ? importe : null,
    stripe_sincronizado_en: new Date().toISOString() }).eq("id", plan.id);
  return { producto, precio };
}
