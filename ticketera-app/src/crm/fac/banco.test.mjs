import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { leerExtracto, leerFecha, leerImporte } from "./extracto.js";
import { separarNuevos, situacion, sugerir, clara, pista, nombreCuenta } from "./banco.js";
const E = (s) => new TextEncoder().encode(s), falla = (p, r) => assert.rejects(p, r);
{ // Norma 43
  const p = (s) => s.padEnd(80), n = (v, l) => String(v).padStart(l, "0");
  const mov = (f, dh, c) => p(`22    1234${f}${f}02000${dh}${n(c, 14)}${n(0, 10)}${n(0, 12)}`), t = [p(`11210012340200051332270101270131200000000100000978 3`.replace("978 3", "9783")), mov("270105", 2, 121000), p("2301TRANSFERENCIA DE HOTEL CENTRAL        F2026-0002"), mov("270106", 1, 4550), p("2301RECIBO LUZ"), p(`3321001234020005133200001${n(4550, 14)}00001${n(121000, 14)}2${n(216450, 14)}978`), p(`88${"9".repeat(18)}000006`)].join("\r\n");
  const r = await leerExtracto(E(t)); assert.equal(r.cuenta, "210012340200051332"); assert.deepEqual(r.lineas.map(l => [l.fecha, l.importe, l.concepto]), [["2027-01-05", 1210, "TRANSFERENCIA DE HOTEL CENTRAL F2026-0002"], ["2027-01-06", -45.5, "RECIBO LUZ"]]);
  await falla(leerExtracto(E(t.replace(n(121000, 14), n(121100, 14)))), /no cuadra/);
}
{ // CSV español, con títulos antes, comillas y signo raro
  const r = await leerExtracto(new Uint8Array(Buffer.from("Cuenta;ES91 2100 0418 4502 0005 1332\n\nFecha operación;Fecha valor;Concepto;Importe;Saldo\n05/01/2027;05/01/2027;\"Pago; \"\"Peña\"\"\";-1.234,50;2.000,00\n06/01/27;06/01/27;Ingreso;\u2013\n07/01/2027;07/01/2027;Bizum;1.000;3.000,00\n", "latin1")));
  assert.equal(r.cuenta, "ES9121000418450200051332"); assert.deepEqual(r.lineas.map(l => [l.fecha, l.importe, l.concepto, l.saldo]), [["2027-01-05", -1234.5, 'Pago; "Peña"', 2000], ["2027-01-07", 1000, "Bizum", 3000]]); assert.equal(r.ilegibles, 1);
  const g = await leerExtracto(E("Date,Description,Amount,Currency\n2027-02-03,Card payment,-1234.56,EUR\n")); assert.equal(g.lineas[0].importe, -1234.56);
  await falla(leerExtracto(E("Date,Description,Amount,Currency\n2027-02-03,Card,-1.20,USD\n")), /euros/); await falla(leerExtracto(E("hola;que;tal\n")), /columnas/);
  const d = await leerExtracto(E("Fecha;Concepto;Cargo;Abono\n01/02/2027;A;10,00;\n01/02/2027;B;;20,00\n")); assert.deepEqual(d.lineas.map(l => l.importe), [-10, 20]);
  const h = await leerExtracto(E("<html><table><tr><td>Fecha</td><td>Concepto</td><td>Importe</td></tr><tr><td>01/02/2027</td><td>Caf&eacute; &amp; bar</td><td>-3,20 &euro;</td></tr></table>".replace(/&eacute;|&euro;/g, m => (m === "&euro;" ? "€" : "é")))); assert.deepEqual([h.lineas[0].importe, h.lineas[0].concepto], [-3.2, "Café & bar"]);
}
{ // Excel hecho a mano, con fecha en número de serie
  const zip = (fs) => { const L = [], Cd = []; let o = 0; for (const [n, s] of fs) { const d = deflateRawSync(Buffer.from(s)), N = Buffer.from(n), a = Buffer.alloc(30), b = Buffer.alloc(46); a.writeUInt32LE(0x04034b50, 0); a.writeUInt16LE(8, 8); a.writeUInt32LE(d.length, 18); a.writeUInt16LE(N.length, 26); b.writeUInt32LE(0x02014b50, 0); b.writeUInt16LE(8, 10); b.writeUInt32LE(d.length, 20); b.writeUInt16LE(N.length, 28); b.writeUInt32LE(o, 42); L.push(a, N, d); Cd.push(b, N); o += 30 + N.length + d.length; } const cd = Buffer.concat(Cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(fs.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(o, 16); return new Uint8Array(Buffer.concat([...L, cd, e])); };
  const x = zip([["xl/sharedStrings.xml", "<sst><si><t>Fecha</t></si><si><r><t>Con</t></r><r><t>cepto</t></r></si><si><t>Importe</t></si></sst>"], ["xl/worksheets/sheet1.xml", '<sheetData><row r="1"><c r="A1"/></row><row r="3"><c r="A3" t="s"><v>0</v></c><c r="C3" t="s"><v>1</v></c><c r="D3" t="s"><v>2</v></c></row><row r="4"><c r="A4" s="1"><v>46392</v></c><c r="C4" t="inlineStr"><is><t>Alquiler &amp; luz</t></is></c><c r="D4"><v>-850.1</v></c></row></sheetData>']]);
  assert.deepEqual((await leerExtracto(x)).lineas, [{ fecha: "2027-01-05", importe: -850.1, saldo: null, concepto: "Alquiler & luz" }]);
  await falla(leerExtracto(x.slice(0, 60)), /dañado/); await falla(leerExtracto(new Uint8Array([0xd0, 0xcf, 0x11])), /antiguo/); await falla(leerExtracto(E("%PDF-1.4")), /PDF/);
}
assert.equal(leerFecha("31/02/2027"), null); assert.equal(leerImporte("(12,50)"), -12.5); assert.equal(leerImporte("1.250,00-"), -1250); assert.equal(leerImporte("abc"), null);
{ // Importar dos veces, con periodos que se pisan, no repite; dos iguales el mismo día son dos
  const L = [{ fecha: "2027-01-05", importe: -3, concepto: "Café" }, { fecha: "2027-01-05", importe: -3, concepto: "Pan" }], a = separarNuevos(L, [], "c"); assert.equal(a.nuevos.length, 2); assert.notEqual(a.nuevos[0].huella, a.nuevos[1].huella);
  assert.deepEqual(separarNuevos(L, a.nuevos, "c"), { nuevos: [], repetidos: 2 });
  const b = separarNuevos([{ ...L[0], concepto: "Agua" }, ...L], a.nuevos, "c"); assert.deepEqual(b.nuevos.map(x => x.concepto), ["Agua"]); assert.equal(separarNuevos(L, a.nuevos, "otra").nuevos.length, 2);
  assert.equal(separarNuevos([{ ...L[0], concepto: "COMPRA CAFE 123" }], [a.nuevos[0]], "c").nuevos.length, 0);   // el mismo, descargado en otro formato
}
{ // Emparejado y sugerencias
  const f = (id, tipo, total, x = {}) => ({ id, tipo, total, estado: tipo === "emitida" ? "emitida" : "pendiente", fecha: "2027-01-02", contacto: { nombre: "Hotel Central S.A." }, codigo: "F2027-0001", ...x });
  const F = [f("a", "emitida", 1210), f("b", "emitida", 1210, { codigo: "F2027-0002", contacto: { nombre: "Peña" } }), f("g", "recibida", 1210), f("r", "emitida", -210, { codigo: "R1" }), f("z", "emitida", 5, { estado: "borrador" })];
  const M = [{ id: "m", cuenta: "c", fecha: "2027-01-10", importe: 1210, concepto: "TRF HOTEL CENTRAL FRA F2027 0001" }, { id: "n", cuenta: "c", fecha: "2027-01-11", importe: 1000, concepto: "x" }];
  let s = situacion(M, [], F), q = sugerir(s.movs[0], F, s.pendiente); assert.deepEqual(q.map(x => x.f.id), ["a", "b"]); assert.equal(clara(q).f.id, "a"); assert.equal(clara(sugerir({ ...s.movs[0], concepto: "ingreso" }, F, s.pendiente)), null);
  s = situacion(M, [{ movimiento_id: "n", factura_id: "b", importe: 1210 }, { movimiento_id: "n", factura_id: "r", importe: 210 }], F); assert.ok(s.movs[1].hecho && s.movs[1].resto === 0); assert.equal(s.pendiente(F[1]), 0); assert.ok(!s.movs[0].hecho);
}
assert.equal(pista({ concepto: "TGSS COTIZACION" }), "seguridad_social"); assert.equal(pista({ concepto: "Comisión mantenimiento" }), "comision"); assert.equal(nombreCuenta("ES9121000418450200051332"), "Cuenta ···1332");
console.log("✓ Extractos (Norma 43, CSV, Excel), repetidos y sugerencias del banco");
