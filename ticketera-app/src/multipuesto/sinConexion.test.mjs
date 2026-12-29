import assert from "node:assert/strict";
import { crearToken, leerToken, verificarToken, claveSinConexion, comprobarSinConexion } from "../qr/token.js";
import { decidirSinConexion, unirDatos, sumarPorSubir, repartirSubida, claveUsado, venta12, guardarHuellaPin, probarPin } from "./sinConexion.js";
const clave = "ab".repeat(32), venta = "6f1c2d3e-4a5b-4c6d-8e7f-001122334455", burger = "aaaaaaaa-bbbb-4000-8000-000000000001", pizza = "cccccccc-dddd-4000-8000-000000000002";
const nuevo = (o = {}) => leerToken(crearToken({ clave, ventaUuid: venta, productoId: burger, puestos: true, ...o }));
const datos = { id: "p1", clave: claveSinConexion(clave), productos: [{ p: "aaaaaaaabbbb", n: "Hamburguesa", s: true, v: 9, t: 7.65 }, { p: "ccccccccdddd", n: "Pizza", s: false, a: ["Pizza Nómada"] }], fin: null, anulados: [] };
const d = (tk, x = {}, usados = new Map()) => decidirSinConexion({ tk, datos: { ...datos, ...x }, usados });

// Firma: el servidor sigue recibiendo los mismos 33 bytes y el QR no crece (cabe en 29×29: 61 letras)
const tk = nuevo(), viejo = nuevo({ puestos: false });
assert.equal(tk.hex, viejo.hex); assert.equal(tk.hex.length, 66); assert.ok(tk.texto.length <= 61);
assert.ok(verificarToken(tk, clave)); assert.ok(verificarToken(viejo, clave));
assert.notEqual(datos.clave, clave);
assert.equal(comprobarSinConexion(viejo, datos.clave), null);
// Con la clave del puesto NO se puede fabricar un ticket que el servidor dé por bueno
assert.equal(verificarToken(leerToken(crearToken({ clave: datos.clave, ventaUuid: venta, productoId: burger, puestos: true })), clave), false);

assert.deepEqual(d(tk), { ok: true, nombre: "Hamburguesa", unidades: 1, neto: 7.65, valor: 9, sinConexion: true });
assert.equal(d(viejo), null);                                             // sin segunda firma: queda por comprobar
assert.equal(decidirSinConexion({ tk, datos: null }), null);              // sin datos descargados
assert.equal(d(nuevo({ clave: "cd".repeat(32) })).motivo, "falso");       // de otro evento
assert.equal(d(nuevo({ prueba: true })).motivo, "prueba");
assert.equal(d(tk, {}, new Map([[claveUsado(tk), 5]])).motivo, "ya_canjeado");
assert.equal(d(nuevo({ idx: 2 }), {}, new Map([[claveUsado(tk), 5]])).ok, true);   // otro vale del mismo bono
assert.equal(d(tk, { anulados: [venta12(tk)] }).motivo, "anulado");
assert.equal(d(tk, { fin: "2020-01-01" }).motivo, "caducado");
assert.deepEqual(d(nuevo({ productoId: pizza })), { ok: false, motivo: "no_aqui", nombre: "Pizza", aceptan: ["Pizza Nómada"] });
assert.equal(d(nuevo({ productoId: "eeeeeeee-0000-4000-8000-000000000003" })), null);   // producto que no conoce
for (let i = 0; i < 36; i++) { const b = leerToken(tk.texto); const p = i < 33 ? b.bytes : b.extra; p[i < 33 ? i : i - 33] ^= 1; if (i < 25 || i >= 33) assert.equal(d(b).ok, false); }

// Anulados: se acumulan en el mismo puesto y se empieza de cero en otro
assert.deepEqual(unirDatos({ id: "p1", anulados: ["a"] }, { id: "p1", anulados: ["a", "b"] }).anulados, ["a", "b"]);
assert.deepEqual(unirDatos({ id: "p0", anulados: ["a"] }, { id: "p1", anulados: ["b"] }).anulados, ["b"]);

// Panel: lo del servidor más lo que falta por subir
const cola = [{ id: "1", entregado: true, t: 1000, nombre: "Hamburguesa", unidades: 1, neto: 7.65, valor: 9 }, { id: "2", t: 2000 }];
const pa = sumarPorSubir({ resumen: [{ nombre: "HAMBURGUESA ", unidades: 2, neto: 15.3, valor: 18 }], historial: [], rechazos: 0 }, cola);
assert.equal(pa.resumen.length, 1); assert.equal(pa.resumen[0].unidades, 3); assert.ok(Math.abs(pa.resumen[0].neto - 22.95) < 1e-9); assert.equal(pa.historial[0].porSubir, true);
assert.equal(sumarPorSubir(null, []), null);

// Subida: solo sale de la cola lo contestado con claridad
const r = repartirSubida([{ id: "a", nombre: "X" }, { id: "b", nombre: "X" }, { id: "c" }, { id: "d" }], [{ id: "a", ok: true }, { id: "b", ok: false, motivo: "ya_canjeado" }, { id: "c", ok: false, motivo: "error" }]);
assert.deepEqual(r.quedan.map(x => x.id), ["c", "d"]); assert.deepEqual(r.rechazadas.map(x => x.id), ["b"]);

// PIN sin internet: nunca se guarda el PIN y al quinto fallo se bloquea
let g = await guardarHuellaPin("482913"); assert.ok(!JSON.stringify(g).includes("482913"));
assert.equal((await probarPin(g, "482913")).r, "ok"); assert.equal((await probarPin(null, "482913")).r, "sin_datos");
let u; for (let i = 0; i < 5; i++) { u = await probarPin(g, "000001", 1000); g = u.guardado; }
assert.equal(u.r, "bloqueado"); assert.equal((await probarPin(g, "482913", 2000)).r, "bloqueado"); assert.equal((await probarPin(g, "482913", 1000 + 16 * 60000)).r, "ok");
console.log("sinConexion: correcto");
