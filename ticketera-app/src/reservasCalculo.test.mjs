// Pruebas de la reserva online y del plano: node src/reservasCalculo.test.mjs
import assert from "node:assert/strict";
import { tarifasDeMesa, condicionMesa, conRegla, sinTarifa, reglasCopiadas, totalReserva, gastosGestion, importes, packsDeMesa, telefonoValido, emailValido } from "./reservasCalculo.js";
import { normalizar, crear, mover, redimensionar, girar, sinColocar, colocarReservados, plantilla, enlazar, ajustar, TIPOS, paraGuardar, mesasQueFaltan } from "./plano/modelo.js";
import { nombresLibres, limpiarTarifa, resumenReservados } from "./reservadosAjustes.js";

let n = 0; const t = (nombre, f) => { f(); n++; console.log("✓ " + nombre); };
const PACK = { id: "t1", nombre: "Pack Cabina", precio: 250, botellas: 2, tamano: "grande" };

t("precio: pack + botellas extra (si hay precio de extra)", () => {
  assert.equal(totalReserva(PACK, 2, 90), 250);
  assert.equal(totalReserva(PACK, 4, 90), 430);
  assert.equal(totalReserva(PACK, 3, null), null);          // sin precio de extra no se puede
  assert.equal(totalReserva(null, 1, 90), null);
});
t("gastos de gestión: misma fórmula que las entradas", () => {
  // Valores reales de pago_gastos() en la base de datos: 125 → 7,63 · 65 → 4,12 · 1 → 0,10
  assert.equal(gastosGestion(125), 7.63);
  assert.equal(gastosGestion(65), 4.12);
  assert.equal(gastosGestion(1), 0.1);
  assert.equal(gastosGestion(0), 0);
  assert.ok(gastosGestion(1) <= 0.1);                       // nunca más del 10 %
});
t("adelanto, lo que se paga hoy y el resto", () => {
  const i = importes(PACK, 2, 90, 50);
  assert.deepEqual(i, { total: 250, adelanto: 125, gastos: 7.63, hoy: 132.63, resto: 125 });
  assert.equal(importes(PACK, 2, 90, 0).hoy, 0);
});
t("packs por tamaño de mesa", () => {
  const tarifas = [PACK, { id: "t2", precio: 130, botellas: 1, tamano: "pequeno" }, { id: "t3", precio: 90, botellas: 1, tamano: "" }];
  assert.deepEqual(packsDeMesa(tarifas, { tamano: "grande" }).map(x => x.id), ["t1", "t3"]);
  assert.deepEqual(packsDeMesa(tarifas, { tamano: "pequeno" }).map(x => x.id), ["t2", "t3"]);
});
t("datos del cliente", () => {
  assert.ok(telefonoValido("612 34 56 78")); assert.ok(!telefonoValido("6123"));
  assert.ok(emailValido("")); assert.ok(emailValido("ana@ejemplo.es")); assert.ok(!emailValido("ana@"));
});
t("plano: datos rotos se corrigen y nada se sale de la sala", () => {
  const p = normalizar({ ancho: 2, largo: "x", elementos: [{ tipo: "nave_espacial" }, { tipo: "mesa", x: 999, y: -50, w: 0, forma: "rara" }] });
  assert.equal(p.ancho, 4); assert.equal(p.largo, 14);
  assert.equal(p.elementos.length, 1);
  const m = p.elementos[0];
  assert.equal(m.forma, "redonda"); assert.ok(m.w >= 0.2); assert.ok(m.x <= p.ancho); assert.ok(m.y + m.h > 0);
});
t("plano: mover, ajustar a la cuadrícula, girar y cambiar tamaño", () => {
  const sala = { ancho: 20, largo: 14 };
  const e = crear("barra", 10, 7);
  assert.equal(e.w, TIPOS.barra.w);
  const m = mover(e, 3.13, 4.88, sala); assert.equal(m.x, 3.25); assert.equal(m.y, 5);
  assert.equal(ajustar(1.12), 1); assert.equal(girar({ rot: 350 }, 15).rot, 5);
  const r = redimensionar(e, 0.01, 2.6); assert.equal(r.w, 0.25); assert.equal(r.h, 2.5);
  assert.ok(mover(e, 500, 500, sala).x < sala.ancho);
});
t("plano: coloca solos los reservados que faltan, sin pisarse", () => {
  const res = [{ id: "a", nombre: "R1", tamano: "pequeno" }, { id: "b", nombre: "R2", tamano: "grande" }, { id: "c", nombre: "R3" }];
  const p = colocarReservados({ ancho: 20, largo: 14, elementos: [] }, res);
  assert.equal(p.elementos.length, 3);
  assert.equal(sinColocar(p, res).length, 0);
  const [a, b] = p.elementos; assert.ok(a.x + a.w <= b.x);   // en fila, sin solaparse
  assert.equal(p.elementos[1].forma, "sofa");                 // los grandes, como sofá
});
t("plano: plantillas válidas (sala, pueblo, festival)", () => {
  for (const k of ["sala", "pueblo", "festival"]) { const p = plantilla(k); assert.ok(p.elementos.length > 5, k); assert.deepEqual(normalizar(p), p); }
});
t("plano: al copiar un evento, las mesas se vuelven a enlazar por nombre", () => {
  const viejo = { ancho: 20, largo: 14, elementos: [{ id: "x", tipo: "mesa", x: 1, y: 1, w: 2, h: 2, reservadoId: "viejo1", ref: "R1" }, { id: "y", tipo: "mesa", x: 5, y: 1, w: 2, h: 2, reservadoId: "nada" }] };
  const p = enlazar(viejo, [{ id: "nuevo1", nombre: "R1" }]);
  assert.equal(p.elementos[0].reservadoId, "nuevo1");
  assert.equal(p.elementos[1].reservadoId, undefined);
});
t("Mis planos: se guarda sin enlaces y al cargarlo en otro club se crean solo las mesas que faltan", () => {
  const evA = [{ id: "a1", nombre: "R1" }, { id: "a2", nombre: "VIP 2" }];
  const dibujo = { ancho: 20, largo: 14, elementos: [
    { id: "m1", tipo: "mesa", x: 1, y: 1, w: 2, h: 2, reservadoId: "a1" }, { id: "m2", tipo: "mesa", x: 5, y: 1, w: 2.6, h: 2, forma: "sofa", reservadoId: "a2" },
    { id: "c", tipo: "cabina", x: 9, y: 9, w: 3, h: 2 }] };
  const g = paraGuardar(dibujo, evA);
  assert.ok(g.elementos.every(e => !("reservadoId" in e)));
  assert.deepEqual(g.elementos.filter(e => e.tipo === "mesa").map(e => e.ref), ["R1", "VIP 2"]);
  // Otro evento solo tiene «vip 2» (sin importar mayúsculas): falta R1
  const evB = [{ id: "b2", nombre: "vip 2" }];
  const faltan = mesasQueFaltan(g, evB);
  assert.deepEqual(faltan.map(e => e.ref), ["R1"]);
  const todos = [...evB, { id: "b1", nombre: "R1" }];
  const listo = colocarReservados(enlazar(g, todos), todos);
  assert.deepEqual(listo.elementos.filter(e => e.tipo === "mesa").map(e => e.reservadoId).sort(), ["b1", "b2"]);
  assert.equal(listo.elementos.length, 3);
});
t("plano: las mesas nuevas van a la zona VIP y nunca encima de la pista", () => {
  const res = Array.from({ length: 12 }, (_, i) => ({ id: "m" + i, nombre: "R" + i, tamano: i % 3 ? "pequeno" : "grande" }));
  const p = colocarReservados(plantilla("sala"), res), pista = p.elementos.find(e => e.tipo === "pista"), ms = p.elementos.filter(e => e.tipo === "mesa");
  const pisa = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  assert.equal(ms.length, 12); assert.ok(ms.every(m => !pisa(m, pista)));
  assert.ok(ms.every((m, i) => ms.every((o, j) => i === j || !pisa(m, o))));
  assert.ok(ms[0].x >= 17);
});
t("configuración: nombres sin repetir, tarifas limpias y lo que falta", () => {
  assert.deepEqual(nombresLibres([{ nombre: "R1" }, { nombre: "r7" }, { nombre: "Palco" }], 2), ["R8", "R9"]);
  assert.deepEqual(limpiarTarifa({ nombre: " ", tamano: "grande", botellas: "2", precio: "220,5" }, "tarifas"), { nombre: "MESA GRANDE 2 BOT.", tamano: "grande", botellas: 2, precio: 220.5 });
  const vacio = { tarifas: [], extras: [], puntos: [], promotores: [], socios: [], plano: null };
  assert.equal(resumenReservados(vacio, [], []).faltan, 3);
  const r = resumenReservados({ ...vacio, tarifas: [{ precio: 100 }], puntos: ["p"] }, [{ id: "a", tamano: "grande" }], [{ id: "p", name: "Barra VIP" }]);
  assert.equal(r.faltan, 0); assert.equal(r.cobro.t, "Barra VIP"); assert.equal(r.mesas.t, "1 mesa · 1 grande");
});
t("condiciones por mesa: mínimo, tarifas elegidas y tarifa propia", () => {
  const T = [{ id: "g2", nombre: "GRANDE 2", tamano: "grande", precio: 220 }, { id: "g3", nombre: "PALCO 3", tamano: "grande", precio: 350 }, { id: "p1", nombre: "PEQUEÑA", tamano: "pequeno", precio: 120 }];
  const base = { tarifas: T, reglas: {} }, m = { id: "A", tamano: "grande" }, ids = (c, z = m, w) => tarifasDeMesa(c, z, w).map(t => t.id);
  assert.deepEqual(ids(base), ["g2", "g3", "p1"]); assert.deepEqual(ids(base, m, true), ["g2", "g3"]);
  assert.deepEqual(ids(conRegla(base, "A", { modo: "minimo", minimo: 300 })), ["g3"]);
  const min = conRegla(base, "A", { modo: "minimo", minTarifa: "g3" });
  assert.deepEqual(ids(min), ["g3"]); assert.equal(condicionMesa(min, m), "desde 350 €"); assert.deepEqual(ids(min, { id: "B", tamano: "grande" }, true), ["g2", "g3"]);
  assert.equal(condicionMesa(sinTarifa(min, "g3"), m), "desde 350 €"); assert.deepEqual(ids(sinTarifa(min, "g3")), []);
  const el = conRegla(base, "A", { modo: "tarifas", tarifas: ["p1"] });
  assert.deepEqual(ids(el), ["p1"]); assert.equal(condicionMesa(sinTarifa(el, "p1"), m), "falta elegir la tarifa");
  const pr = conRegla(base, "A", { modo: "propia" }, { id: "x", nombre: "MESA A", precio: 500 });
  assert.deepEqual(ids(pr), ["x"]); assert.ok(!ids(pr, { id: "B", tamano: "grande" }).includes("x")); assert.equal(condicionMesa(pr, m), "tarifa propia de 500 €");
  const cop = reglasCopiadas(pr, { A: "Z" }); assert.deepEqual(ids(cop, { id: "Z", tamano: "grande" }), ["x"]); assert.equal(cop.reglas.A, undefined);
  assert.deepEqual(conRegla(pr, "A", null).tarifas, T);
  assert.equal(resumenReservados({ ...sinTarifa(el, "p1"), extras: [], puntos: [], promotores: [], socios: [] }, [{ ...m, nombre: "R4" }], []).mesas.falta, true);
  assert.deepEqual(packsDeMesa(T, { tamano: "grande", tarifas: ["p1"] }).map(t => t.id), ["p1"]);
});
console.log(`\n${n} pruebas de reservas online y plano correctas`);
