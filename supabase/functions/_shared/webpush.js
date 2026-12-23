// TIXFAST · envío de avisos web (Web Push), con la criptografía del propio sistema y sin librerías.
//   · Mensaje cifrado para cada móvil: RFC 8291 (aes128gcm). Ni Apple ni Google pueden leerlo.
//   · Firma del servidor: VAPID, RFC 8292.
// avisos.test.mjs lo comprueba con el ejemplo oficial de la norma.
const te = new TextEncoder();
export const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const de64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const unir = (...p) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const EC = { name: "ECDH", namedCurve: "P-256" };
async function hkdf(sal, clave, info, largo) {
  const k = await crypto.subtle.importKey("raw", clave, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, largo * 8));
}
// prueba: { par, sal } fijos solo para comprobarlo con el ejemplo de la norma
export async function cifrar(texto, p256dh, auth, prueba) {
  const suPub = de64(p256dh), par = prueba?.par || await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const sal = prueba?.sal || crypto.getRandomValues(new Uint8Array(16));
  const miPub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", suPub, EC, false, []) }, par.privateKey, 256));
  const ikm = await hkdf(de64(auth), comun, unir(te.encode("WebPush: info\0"), suPub, miPub), 32);
  const cek = await hkdf(sal, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(sal, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cuerpo = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, unir(te.encode(texto), Uint8Array.of(2))));
  return unir(sal, Uint8Array.of(0, 0, 16, 0, miPub.length), miPub, cuerpo);
}
export async function nuevasClaves() {
  const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { publica: b64(await crypto.subtle.exportKey("raw", p.publicKey)), privada: await crypto.subtle.exportKey("jwk", p.privateKey) };
}
export async function firma(endpoint, claves, contacto, ahora = Date.now()) {
  const j = (o) => b64(te.encode(JSON.stringify(o)));
  const t = `${j({ typ: "JWT", alg: "ES256" })}.${j({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: contacto })}`;
  const k = await crypto.subtle.importKey("jwk", claves.privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(t)))}, k=${claves.publica}`;
}
const PERMITIDOS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;
// Devuelve el código de respuesta: 2xx enviado · 404/410 ese móvil ya no existe
export async function enviarPush(movil, datos, claves, contacto) {
  if (!PERMITIDOS.test(movil.endpoint)) return 410;
  const r = await fetch(movil.endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10000), body: await cifrar(JSON.stringify(datos), movil.p256dh, movil.auth),
    headers: { Authorization: await firma(movil.endpoint, claves, contacto), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" } });
  if (!r.ok) console.error("push", new URL(movil.endpoint).hostname, r.status, (await r.text().catch(() => "")).slice(0, 200)); else await r.body?.cancel();
  return r.status;
}
