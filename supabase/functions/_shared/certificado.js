// VERI*FACTU · lee un certificado digital (.p12 / .pfx). «forge» llega como parámetro: así se prueba sin red.
import { nifsCertificado } from "./verifactu.js";
export function leerCertificado(forge, bytes, clave) {
  let p12;
  try { p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(bytes)), false, clave); }
  catch (e) { throw new Error(/password|MAC/i.test(e?.message || "") ? "La contraseña del certificado no es correcta" : "No se puede leer el archivo. Debe ser un certificado digital .p12 o .pfx"); }
  const O = forge.pki.oids, bolsas = (t) => p12.getBags({ bagType: t })[t] || [];
  const llave = [...bolsas(O.pkcs8ShroudedKeyBag), ...bolsas(O.keyBag)].map((b) => b.key).find(Boolean);
  if (!llave) throw new Error("El archivo no incluye la clave privada. Vuelve a exportar el certificado con su clave");
  const certs = bolsas(O.certBag).map((b) => b.cert).filter(Boolean);
  const mio = certs.find((c) => c.publicKey?.n?.equals(llave.n));
  if (!mio) throw new Error("El certificado y su clave no coinciden");
  const at = mio.subject.attributes.map((a) => ({ type: a.type, value: a.valueTagClass === forge.asn1.Type.UTF8 ? a.value : String(a.value) }));
  const empresa = at.filter((a) => a.type === "2.5.4.97"), v = (t) => at.find((a) => a.type === t)?.value;
  let titular = String((empresa.length && v("2.5.4.10")) || v("2.5.4.3") || ""); try { titular = forge.util.decodeUtf8(titular); } catch { /* ya era texto */ }
  return {
    cert: [mio, ...certs.filter((c) => c !== mio)].map((c) => forge.pki.certificateToPem(c)).join(""), key: forge.pki.privateKeyToPem(llave),
    nifs: nifsCertificado(empresa.length ? empresa : at),   // en uno de representante manda la empresa, no la persona
    titular: titular.slice(0, 160), desde: mio.validity.notBefore, hasta: mio.validity.notAfter,
    sello: !v("2.5.4.42") && !v("2.5.4.4"),                 // sin nombre ni apellidos: certificado de sello
  };
}
