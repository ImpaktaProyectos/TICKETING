// Avisos en el móvil: mensajes, valores de fábrica iguales en app y base de datos, y el cifrado con el ejemplo oficial (RFC 8291).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { TIPOS, METRICAS, ajusteDe, ejemplo, mensaje, euros, rellenar } from "./tipos.js";
import { ICONS_TXT } from "./avisos.iconos.mjs";
let n = 0; const ok = async (t, f) => { await f(); n++; console.log("✓", t); };
const repo = new URL("../../../", import.meta.url), lee = (p) => readFileSync(new URL(p, repo), "utf8");

await ok("la app y el servidor usan los mismos mensajes", () => assert.equal(lee("ticketera-app/src/avisos/tipos.js"), lee("supabase/functions/_shared/avisos.js")));
await ok("los valores de fábrica son los mismos que en la base de datos", () => {
  const sql = lee("supabase/migrations/" + readdirSync(new URL("supabase/migrations/", repo)).find((f) => f.endsWith("ticket_avisos_movil.sql")));
  for (const t of TIPOS) {
    assert.ok(sql.includes(`avisos_on(a, '${t.k}')`) || sql.includes(`'{}'::jsonb), '${t.k}')`), `nadie prepara el aviso ${t.k}`);
    if (t.cada) assert.ok(sql.includes(`when '${t.k}' then ${t.cada}`), t.k);
    if (t.porcentajes) assert.ok(sql.includes(`[${t.porcentajes.join(", ")}]`));
  }
  assert.deepEqual(TIPOS.filter((t) => t.apagado).map((t) => t.k), ["anulados"]);
  for (const m of METRICAS) assert.ok(sql.includes(`'${m.k}'`), m.k);
});
await ok("mensajes de fábrica bien escritos, sin huecos ni llaves", () => {
  for (const t of TIPOS) { const m = ejemplo(t.k, {}, "Halloween"); assert.ok(m.titulo && m.texto, t.k); assert.doesNotMatch(m.titulo + m.texto, /[{}]|undefined|NaN|null/, t.k); assert.ok(ICONS_TXT.has(t.icono), t.icono); }
  for (const m of METRICAS) assert.ok(ICONS_TXT.has(m.icono), m.icono);
  assert.deepEqual(mensaje("barras", { importe: 3000, total: 3042.5, evento: "Halloween" }), { titulo: "Ya has facturado 3.000 € en las barras", texto: "Halloween · Total ahora: 3.042,50 €" });
  assert.equal(mensaje("dentro", { porcentaje: 50, dentro: 212, total: 420, evento: "X" }).texto, "X · 212 de 420 personas dentro");
});
await ok("lo que no se sabe desaparece del mensaje", () => {
  assert.deepEqual(mensaje("reservado", { reservado: "Mesa 4", evento: "Halloween", senal: 0 }), { titulo: "Nuevo reservado: Mesa 4", texto: "Halloween" });
  assert.equal(mensaje("reservado", { reservado: "M", cliente: "Lucía", personas: 1, senal: 50.5, evento: "H" }).texto, "Lucía · 1 persona · señal de 50,50 € · H");
  assert.equal(mensaje("cierre", { barra: "B", facturacion: 10, tickets: 2, descuadre: null, evento: "H" }).texto, "2 tickets · H");
  assert.match(mensaje("cierre", { barra: "B", tickets: 2, descuadre: 0 }).texto, /la caja cuadra/);
  assert.match(mensaje("cierre", { barra: "B", tickets: 2, descuadre: -5 }).texto, /faltan 5 €/);
});
await ok("se respeta el mensaje del usuario y nunca sale vacío", () => {
  assert.equal(mensaje("barras", { importe: 500, evento: "E" }, { barras: { titulo: "¡Vamos! {importe}", texto: "" } }).titulo, "¡Vamos! 500 €");
  assert.equal(ajusteDe({ barras: { cada: -3, titulo: "  " } }, "barras").cada, 1000);
  assert.equal(mensaje("reservado", {}, { reservado: { titulo: "{cliente}" } }).titulo, "TIXFAST");
  assert.equal(rellenar("Hola {nada}", "barras", {}), "Hola {nada}");
  assert.deepEqual(mensaje("regla", { metrica: "producto", producto: "Ron", nivel: 100, valor: 101, evento: "H" }), { titulo: "Ron: 100 vendidos", texto: "Total ahora: 101 · H" });
  assert.equal(euros(1234567.891), "1.234.567,89 €");
});
const wp = await import(new URL("supabase/functions/_shared/webpush.js", repo));
await ok("cifrado idéntico al ejemplo oficial de la norma (RFC 8291)", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", b = wp.de64(pub), EC = { name: "ECDH", namedCurve: "P-256" };
  const jwk = { kty: "EC", crv: "P-256", x: wp.b64(b.slice(1, 33)), y: wp.b64(b.slice(33)), ext: true };
  const par = { publicKey: await crypto.subtle.importKey("jwk", jwk, EC, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, EC, true, ["deriveBits"]) };
  const r = await wp.cifrar("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { par, sal: wp.de64("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(wp.b64(r), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
await ok("la firma del servidor es válida y no se envía a servidores desconocidos", async () => {
  const k = await wp.nuevasClaves(), f = await wp.firma("https://web.push.apple.com/abc", k, "https://x.es"), [, t] = f.match(/t=([^,]+), k=/), [c, p, s] = t.split(".");
  const pub = await crypto.subtle.importKey("raw", wp.de64(k.publica), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, wp.de64(s), new TextEncoder().encode(`${c}.${p}`)));
  assert.equal(JSON.parse(new TextDecoder().decode(wp.de64(p))).aud, "https://web.push.apple.com");
  for (const e of ["https://malo.com/x", "https://push.apple.com.malo.com/x", "http://web.push.apple.com/x", "https://web.push.apple.com@malo.com/"]) assert.equal(await wp.enviarPush({ endpoint: e }, {}, k, ""), 410, e);
});
console.log(`\n${n} comprobaciones de avisos correctas`);
