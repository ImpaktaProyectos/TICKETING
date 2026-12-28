import assert from "node:assert/strict";
import { cadenaAlta, huellaAlta, registroAlta, cuerpoEnvio, leerRespuesta, casar, codigoPais, identificar, nifsCertificado, PAISES } from "../../../../supabase/functions/_shared/verifactu.js";
import * as app from "./paises.js";
import { readFileSync } from "node:fs";
// Ejemplo publicado por la AEAT (especificación de la huella, 0.1.2): primer registro y segundo encadenado
const e1 = { nif: "89890001K", codigo: "12345678/G33", fecha: "2024-01-01", tipo: "F1", cuota: 12.35, importe: 123.45, fecha_hora: "2024-01-01T19:20:30+01:00" };
assert.equal(await huellaAlta(e1), "3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60");
const e2 = { ...e1, codigo: "12345679/G34", anterior: { huella: "3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60" }, fecha_hora: "2024-01-01T19:20:35+01:00" };
assert.equal(await huellaAlta(e2), "F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97");
const sif = { nombre: "Productor SL", nif: "B12345674" };
const base = { nif: "B12345674", razon: "Sala & Copas <SL>", codigo: "F2027-0001", fecha: "2027-01-05", tipo: "F1", descripcion: "Alquiler\nde sala", destinatario: { nombre: "Ana", nif: "12345678Z", pais: "España" }, desglose: [{ tipo: 21, base: 100, cuota: 21 }], cuota: 21, importe: 121, fecha_hora: "2027-01-05T10:00:00+01:00", instalacion: "i1", anterior: null };
const con = async (x) => { const d = { ...base, ...x }; d.huella = await huellaAlta(d); return registroAlta(d, sif); };
const x = await con({});
assert.ok(x.includes("Sala &amp; Copas &lt;SL&gt;") && x.includes("<sf:PrimerRegistro>S</sf:PrimerRegistro>") && x.includes("Alquiler de sala"));
await assert.rejects(registroAlta({ ...base, huella: "0".repeat(64) }, sif), /huella/);
await assert.rejects(con({ desglose: [{ tipo: 0, base: 100, cuota: 0 }] }), /motivo/);
await assert.rejects(con({ destinatario: { nombre: "X", nif: "1", pais: "Narnia" } }), /País/);
assert.ok((await con({ desglose: [{ tipo: 0, base: 5, cuota: 0, motivo: "E2" }] })).includes("<sf:ClaveRegimen>02</sf:ClaveRegimen><sf:OperacionExenta>E2"));
assert.ok((await con({ desglose: [{ tipo: 0, base: 5, cuota: 0, motivo: "S2" }] })).includes("<sf:TipoImpositivo>0.00</sf:TipoImpositivo>"));
assert.ok(identificar({ nombre: "F", nif: "FR12345678901", pais: "Francia" }).includes("<sf:IDType>02")); assert.ok(identificar({ nombre: "G", nif: "EL123456789", pais: "Grecia" }).includes("<sf:IDType>02"));
assert.ok(identificar({ nombre: "U", nif: "123", pais: "Estados Unidos" }).includes("<sf:CodigoPais>US</sf:CodigoPais><sf:IDType>04"));
assert.ok(cuerpoEnvio({ emisor: base, registros: [x], incidencia: true }).includes("<sf:Incidencia>S"));
// Mismos países en la app y en el servidor
assert.equal(app.PAISES.length, Object.keys(PAISES).length); app.PAISES.forEach(p => assert.ok(codigoPais(p), p)); assert.equal(codigoPais("Narnia"), null); assert.equal(codigoPais(""), "ES");
const llano = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const sql = JSON.parse(/\('(\{"espana".*?\})'::jsonb\)/.exec(readFileSync(new URL("../../../../supabase/migrations/20261228150000_ticket_fac_verifactu.sql", import.meta.url), "utf8"))[1]);
assert.deepEqual(sql, Object.fromEntries(Object.entries(PAISES).map(([k, v]) => [llano(k), v])), "la lista de países de la base de datos es la misma");
// Respuestas
const R = (lineas) => `<env:Envelope><env:Body><tikR:RespuestaRegFactuSistemaFacturacion><tikR:CSV>A-1</tikR:CSV><tikR:TiempoEsperaEnvio>60</tikR:TiempoEsperaEnvio><tikR:EstadoEnvio>ParcialmenteCorrecto</tikR:EstadoEnvio>${lineas}</tikR:RespuestaRegFactuSistemaFacturacion></env:Body></env:Envelope>`;
const L = (n, est, mas = "") => `<tikR:RespuestaLinea><tikR:IDFactura><tik:NumSerieFactura>${n}</tik:NumSerieFactura></tikR:IDFactura><tikR:EstadoRegistro>${est}</tikR:EstadoRegistro>${mas}</tikR:RespuestaLinea>`;
const r = leerRespuesta(R(L("A", "Correcto") + L("B", "Incorrecto", "<tikR:CodigoErrorRegistro>1100</tikR:CodigoErrorRegistro><tikR:DescripcionErrorRegistro>Valor &amp; tipo</tikR:DescripcionErrorRegistro>") + L("C", "Incorrecto", "<tikR:CodigoErrorRegistro>3000</tikR:CodigoErrorRegistro><tikR:RegistroDuplicado><tik:EstadoRegistroDuplicado>Correcta</tik:EstadoRegistroDuplicado></tikR:RegistroDuplicado>") + L("B", "Correcto")));
assert.equal(r.espera, 60); assert.equal(r.csv, "A-1"); assert.deepEqual(r.lineas.map(l => l.estado), ["aceptado", "rechazado", "aceptado", "aceptado"]); assert.equal(r.lineas[1].mensaje, "Valor & tipo"); assert.equal(r.lineas[2].error, null);
const c = casar([{ codigo: "C" }, { codigo: "B" }, { codigo: "B" }, { codigo: "Z" }], r.lineas); assert.deepEqual(c.map(q => q.linea?.estado), ["aceptado", "rechazado", "aceptado", undefined]);
assert.equal(leerRespuesta("<e:Fault><faultstring>Codigo[4102].XML mal</faultstring></e:Fault>").fallo, "Codigo[4102].XML mal"); assert.ok(leerRespuesta("<html>").fallo);
assert.deepEqual(nifsCertificado([{ type: "2.5.4.97", value: "VATES-B12345674" }, { type: "2.5.4.5", value: "IDCES-12345678Z" }, { type: "2.5.4.3", value: "X" }]), ["B12345674", "12345678Z"]);
console.log("✓ VERI*FACTU: huella oficial, registro, países y respuestas");
