// Imprimir desde el móvil: qué equipos recogen tickets y qué se manda
import assert from "node:assert/strict";
import { debeRecoger, esMovilOTableta, aligerar, serieMovil } from "./impresionReglas.js";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140", IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
assert.equal(esMovilOTableta(PC, 10), false, "un TPV táctil con Windows es un ordenador");
assert.equal(esMovilOTableta(MAC, 0), false); assert.equal(esMovilOTableta(MAC, 5), true, "el iPad se presenta como Mac"); assert.equal(esMovilOTableta(IPHONE, 5), true);
assert.equal(debeRecoger({ elegido: null, role: "cajero", movil: false }), true, "el ordenador que vende recoge sin configurar nada");
assert.equal(debeRecoger({ elegido: null, role: "admin", movil: false }), false, "quien solo mira desde casa no se queda los tickets");
assert.equal(debeRecoger({ elegido: null, role: "cajero", movil: true }), false);
assert.equal(debeRecoger({ elegido: "no", role: "cajero", movil: false }), false); assert.equal(debeRecoger({ elegido: "si", role: "admin", movil: false }), true);
const serie = (x) => serieMovil({ prefijo: "BAR", movil: true, role: "admin", remoto: false, equipo: "Equipo 7K2Q", ...x });
assert.equal(serie(), "BARM7K2"); assert.equal(serie({ movil: false }), "BAR", "el ordenador sigue con su numeración");
assert.equal(serie({ role: "cajero" }), "BAR", "una barra que solo usa un móvil sigue como estaba"); assert.equal(serie({ role: "cajero", remoto: true }), "BARM7K2");
const p = { id: "1", name: "CERVEZA", subtitle: "", price: 4, emoji: "x".repeat(5000), color: "#fff" };
const j = aligerar({ kind: "multi", n: 1, time: "22:00", tickets: [{ product: p, folio: "A1", num: 3, qr: "QR" }] });
assert.deepEqual(j, { kind: "multi", time: "22:00", tickets: [{ product: { id: "1", name: "CERVEZA", subtitle: "", price: 4 }, folio: "A1", num: 3, qr: "QR" }] });
assert.equal(aligerar({ kind: "z", z: { revenue: 5 }, n: 2 }).z.revenue, 5);
console.log("✓ impresión desde el móvil");
