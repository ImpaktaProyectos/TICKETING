import assert from "node:assert/strict";
import { ficheroModelo, fichero347, formas, ibanValido, impedimentos, alfa } from "./ficheros.js";
import { modelos } from "./impuestos.js";
import { anuales, operaciones347, provincia } from "./anuales.js";
let i = 0; const f = (tipo, fecha, base, x = {}) => { const iva = x.iva ?? 21, q = Math.round(base * iva) / 100, r = Math.round(base * (x.irpf || 0)) / 100; return { id: `f${++i}`, tipo, estado: tipo === "emitida" ? "emitida" : "pendiente", fecha, base, cuota_iva: q, cuota_irpf: r, total: base + q - r, desglose: [{ tipo: iva, base, cuota: q }], contacto: { nombre: "Cliente Ñu, S.L.", nif: "B12345674", cp: "28001" }, regimen: "nacional", documento: "factura", iva_deducible: 100, irpf_deducible: 100, ...x }; };
const SOC = { tipo: "sociedad", nif: "B12345674", razon_social: "Sala & Copas, S.L." }, AUT = { tipo: "autonomo", nif: "12345678Z", razon_social: "Ana Muñoz Gil" };
const txt = (r) => { assert.ok(!r.error, r.error); return Buffer.from(r.bytes).toString("latin1"); }, en = (s, p, n) => s.slice(p - 1, p - 1 + n);
const M = (fs, x = {}) => modelos({ facturas: fs, trimestres: [], eventos: [], emisor: SOC, ajustes: { modo_202: "no" }, anio: 2026, tri: 1, ...x });
const cual = (ms, k) => ms.find(m => m.k === k), pag = 328;                       // lo que ocupan la cabecera y el bloque auxiliar
{ // 303 a pagar
  const m = cual(M([f("emitida", "2026-02-01", 1000), f("emitida", "2026-02-02", 200, { iva: 10 }), f("recibida", "2026-02-03", 300)]), "303");
  const s = txt(ficheroModelo(m, { emisor: SOC, anio: 2026, tri: 1 })), a = s.slice(pag);
  assert.equal(s.length, pag + 1581 + 1017 + 18); assert.ok(s.startsWith("<T303020261T0000><AUX>") && s.endsWith("</T303020261T0000>")); assert.equal(en(s, 323, 6), "</AUX>");
  assert.equal(en(a, 13, 1), "I"); assert.equal(en(a, 23, 80).trim(), "SALA Y COPAS SL"); assert.equal(en(a, 326, 17), "00000000000100000"); assert.equal(en(a, 348, 17), "00000000000021000"); assert.equal(en(a, 309, 17), "00000000000002000"); assert.equal(en(a, 730, 17), "00000000000006300");
  const b = a.slice(1581); assert.equal(en(b, 408, 17), "00000000000016700"); assert.equal(en(b, 216, 5), "10000"); assert.equal(en(b, 425, 1), " ");
  assert.equal(txt(ficheroModelo(m, { emisor: SOC, anio: 2026, tri: 1, op: { forma: "U", iban: "ES91 2100 0418 4502 0005 1332" } })).slice(pag + 2598).slice(22, 46), "ES9121000418450200051332");
  assert.match(ficheroModelo(m, { emisor: SOC, anio: 2026, tri: 1, op: { forma: "U", iban: "ES91" } }).error, /IBAN/); assert.match(ficheroModelo(m, { emisor: SOC, anio: 2028, tri: 1 }).error, /2028/);
  const s7 = txt(ficheroModelo(m, { emisor: SOC, anio: 2027, tri: 1 })), b7 = s7.slice(pag + 1581); assert.ok(s7.startsWith("<T303020271T0000>")); assert.equal(en(b7, 425, 17), "00000000000016700"); assert.equal(en(b7, 408, 17), "0".repeat(17)); assert.equal(en(b7, 442, 1), " "); assert.equal(en(b7, 443, 84), "0".repeat(84));
}
{ // a compensar, devolución y sin actividad
  const m = cual(M([f("recibida", "2026-11-03", 100)], { tri: 4 }), "303"); assert.deepEqual(formas(m, 4).map(x => x.k), ["C", "D"]); assert.deepEqual(formas(m, 3).map(x => x.k), ["C"]);
  const a = txt(ficheroModelo(m, { emisor: SOC, anio: 2026, tri: 4 })).slice(pag); assert.equal(en(a, 1019, 17), "N0000000000002100"); assert.equal(en(a, 128, 2), "20"); assert.equal(en(a.slice(1581), 408, 17), "N0000000000002100");
  const z = txt(ficheroModelo(cual(M([]), "303"), { emisor: SOC, anio: 2026, tri: 1 })).slice(pag); assert.equal(en(z, 13, 1), "N"); assert.equal(en(z.slice(1581), 425, 1), "X");
}
{ // lo que no se puede expresar no se inventa
  assert.match(impedimentos(cual(M([f("emitida", "2026-02-01", 10, { iva: 0 })]), "303"), { emisor: SOC, anio: 2026 })[0], /sin IVA/);
  assert.match(impedimentos(cual(M([], { trimestres: [{ anio: 2026, tri: 1, otros: { iva_rep: 5 } }] }), "303"), { emisor: SOC, anio: 2026 })[0], /a mano/);
  assert.match(ficheroModelo(cual(M([f("recibida", "2026-02-01", -10)]), "303"), { emisor: SOC, anio: 2026, tri: 1 }).error, /negativo/);
}
{ // 111, 115 y 130
  const fs = [f("recibida", "2026-01-02", 1000, { irpf: 15 }), f("recibida", "2026-01-03", 500, { irpf: 19, categoria: "Alquiler" }), f("emitida", "2026-01-04", 5000)], op = { apellidos: "Muñoz Gil", nombre: "Ana" }, ms = M(fs, { emisor: AUT, ajustes: { estimacion: "normal" } }), g = (k) => txt(ficheroModelo(cual(ms, k), { emisor: AUT, anio: 2026, tri: 1, op })).slice(pag);
  const a = g("111"); assert.equal(a.length, 1018); assert.equal(en(a, 23, 9), "MUÑOZ GIL"); assert.equal(en(a, 83, 3), "ANA"); assert.equal(en(a, 193, 42), "00000001" + "00000000000100000" + "00000000000015000"); assert.equal(en(a, 521, 17), "00000000000015000");
  const b = g("115"); assert.equal(b.length, 518); assert.equal(en(b, 109, 15), "000000000000001"); assert.equal(en(b, 175, 17), "00000000000009500");
  const c = g("130"); assert.equal(c.length, 618); assert.equal(en(c, 109, 17), "00000000000500000"); assert.equal(en(c, 415, 17), en(c, 211, 17));
  assert.match(ficheroModelo(cual(ms, "111"), { emisor: AUT, anio: 2026, tri: 1 }).error, /apellidos/);
}
{ // resúmenes anuales
  const fs = [f("emitida", "2026-02-01", 2000), f("emitida", "2026-05-01", 1000), f("emitida", "2026-07-01", -100, { rectificativa: true }), f("recibida", "2026-03-01", 4000, { contacto: { nombre: "Prov", nif: "12345678Z", provincia: "Cádiz" } }), f("recibida", "2026-03-01", 9000, { irpf: 15 }), f("recibida", "2026-04-01", 9000, { regimen: "ue" }), f("emitida", "2026-04-01", 2484)], x = { facturas: fs, trimestres: [], eventos: [], emisor: SOC, ajustes: {}, anio: 2026 };
  const A = anuales(x), o = A.find(m => m.k === "347"), v = (m, n) => m.casillas.find(c => c.n === n).v;
  assert.equal(v(A[0], "05"), 5484); assert.equal(v(A[0], "29"), -100); assert.equal(v(A[0], "47"), [1, 2, 3, 4].reduce((s, q) => s + cual(M(fs, { tri: q }), "303").casillas.find(c => c.n === "27").v, 0)); assert.equal(v(A[0], "108"), 5384);
  assert.deepEqual(A.map(m => m.k), ["390", "190", "347"]); assert.equal(A[1].filas[0].retencion, 1350); assert.equal(A[2].plazo, "2027-03-01");
  assert.deepEqual(o.filas.map(r => [r.clave, r.total, r.provincia]), [["A", 4840, "11"], ["B", 6514.64, "28"]]); assert.deepEqual(o.filas[1].tris, [2420, 4215.64, -121, 0]);
  const t = txt(fichero347(o.filas, { emisor: SOC, anio: 2026, telefono: "+34 600 111 222", contacto: "Ana Muñoz" })).split("\r\n"); assert.equal(t.length, 4); t.slice(0, 3).forEach(l => assert.equal(l.length, 500));
  assert.equal(en(t[0], 145, 16), " 000000001135464"); assert.equal(en(t[0], 136, 9), "000000002"); assert.equal(en(t[2], 82, 17), "B 000000000651464"); assert.equal(en(t[2], 200, 16), "N000000000012100"); assert.equal(en(t[1], 18, 9), "12345678Z");
  assert.equal(operaciones347([f("emitida", "2026-01-01", 2483.52)], 2026).filas.length, 0);   // 3.005,06 € justos no se declaran
}
assert.equal(provincia({ cp: "07001" }), "07"); assert.equal(provincia({ provincia: "A Coruña" }), "15"); assert.equal(provincia({ provincia: "Vizcaya" }), "48"); assert.equal(provincia({}), null); assert.ok(ibanValido("ES9121000418450200051332")); assert.ok(!ibanValido("ES9121000418450200051333")); assert.equal(alfa("Peña’s Bar, S.L.", 16), "PEÑAS BAR SL    ");
console.log("✓ Ficheros 303, 111, 115, 130 y 347, y resúmenes anuales");
