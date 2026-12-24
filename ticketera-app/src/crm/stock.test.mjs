import assert from "node:assert/strict";
import * as S from "./stockModelo.js";
let n = 0; const ok = (name, f) => { f(); n++; console.log("✓", name); };

// ---------- Formatos sacados de la descripción de la factura ----------
const A = (d) => S.articuloDesdeLinea(d, "1", "PROV");
ok("pack: 24X33CL es caja de 24 (no de 33)", () => { const a = A("COCA-COLA 24X33CL LATA"); assert.equal(a.porCaja, 24); assert.equal(a.ml, 330); assert.equal(a.unidad, "lata"); });
ok("pack: *24, C/24, CJ 24, PACK 24, X24", () => {
  assert.equal(A("SCHWEPPES TONICA 20CL *24").porCaja, 24); assert.equal(A("ESTRELLA 1/5 VR C/24").porCaja, 24);
  assert.equal(A("MAHOU 1/3 RET. CJ 24").porCaja, 24); assert.equal(A("AGUA 50CL PET PACK 24").porCaja, 24); assert.equal(A("RED BULL 25CL X24").porCaja, 24);
});
ok("medidas: 70 cl, 1 L, 1,5 L, 37,5 cl, 237 ml, tercio, quinto, 1/4, 1/2", () => {
  assert.equal(A("RON BARCELO 70CL").ml, 700); assert.equal(A("GINEBRA LARIOS 1L").ml, 1000); assert.equal(A("AQUARIUS 1,5L").ml, 1500);
  assert.equal(A("WHISKY 37,5CL").ml, 375); assert.equal(A("COCA COLA 237ML").ml, 237); assert.equal(A("ESTRELLA GALICIA 1/3").ml, 330);
  assert.equal(A("CERVEZA QUINTO").ml, 200); assert.equal(A("CERVEZA 1/5").ml, 200); assert.equal(A("CERVEZA 1/4").ml, 250); assert.equal(A("CERVEZA 1/2").ml, 500);
});
ok("destilados por botella salvo «6X70CL»", () => { assert.equal(A("RON NEGRITA 70CL").porCaja, 1); assert.equal(A("GINEBRA LARIOS 6X70CL").porCaja, 6); });
ok("retornable: RETORNABLE, RET., VR; nunca lata, PET ni «NO RETORNABLE»", () => {
  assert.ok(A("COCA COLA 237ML RETORNABLE").retornable); assert.ok(A("MAHOU 1/3 RET. CJ 24").retornable); assert.ok(A("ESTRELLA 1/5 VR C/24").retornable);
  assert.ok(!A("FANTA 2L PET RET").retornable); assert.ok(!A("AQUARIUS 1,5L NO RETORNABLE").retornable); assert.ok(!A("COCA COLA LATA 33CL").retornable);
});
ok("envase: cristal retornable, cristal, PET, lata, brik, barril", () => {
  assert.equal(S.materialDe(A("COCA COLA 237ML RETORNABLE")), "cristal retornable"); assert.equal(S.materialDe(A("RON BARCELO 70CL")), "cristal");
  assert.equal(S.materialDe(A("FANTA NARANJA 2L PET *6")), "plástico (PET)"); assert.equal(S.materialDe(A("COCA-COLA 24X33CL LATA")), "lata");
  assert.equal(S.materialDe(A("ZUMO PIÑA BRIK 1L")), "brik"); assert.equal(S.materialDe(A("CERVEZA BARRIL 30L")), "barril");
});
ok("familias por la descripción", () => {
  assert.equal(A("ENVASE COCA COLA").familia, "envase"); assert.equal(A("VASO TUBO").familia, "vaso"); assert.equal(A("JAGERMEISTER 70CL").familia, "destilado");
  assert.equal(A("AGUA FONTAREL 33CL").familia, "agua"); assert.equal(A("MONSTER 50CL").familia, "energetica"); assert.equal(A("HIELO 2KG").familia, "otros");
});

// ---------- Cuentas del pedido ----------
const ron = { id: "ron", nombre: "Ron", familia: "destilado", unidad: "botella", ml: 700, coste: 10, porCaja: 1 };
const gin = { id: "gin", nombre: "Gin", familia: "destilado", ml: 700, coste: 14, porCaja: 1 };
const cola = { id: "cola", nombre: "Cola 20cl ret", familia: "refresco", ml: 200, coste: 0.5, porCaja: 24, retornable: true };
const caja = { id: "env", nombre: "Envase cola", familia: "envase", coste: 4, porCaja: 1 };
const art = [ron, gin, cola, caja];
const M = (id, tipo, articuloId, cantidad, extra = {}) => ({ id, tipo, articuloId, cantidad, ...extra });

ok("cuentas: comprado − devuelto − almacén = coste del evento; la fianza de envases aparte", () => {
  const movs = [M("1", "entrada", "ron", 20, { costeUnidad: 10 }), M("2", "entrada", "cola", 240), M("3", "entrada", "env", 10)];
  const c = S.cuentasPedido({ articulos: art, movimientos: movs, plan: [{ articuloId: "ron", destino: "devolver", unidades: 5 }, { articuloId: "cola", destino: "almacen", unidades: 48 }], vacios: { env: 8 } });
  assert.equal(c.entro, 360);            // 200 + 120 + 40
  assert.equal(c.devolverAhora, 50); assert.equal(c.envasesAhora, 32); assert.equal(c.vuelve, 82);
  assert.equal(c.almacen, 24); assert.equal(c.coste, 254);
  assert.equal(c.fianzaPendiente, 8);   // 2 cajas sin devolver
  assert.equal(c.consumido, 246);
});
ok("cuentas: lo anulado no cuenta y lo ya devuelto suma al abono", () => {
  const movs = [M("1", "entrada", "ron", 10, { costeUnidad: 10 }), M("2", "entrada", "ron", 99), M("x", "anulacion", "ron", 0, { anulaId: "2" }), M("3", "devolucion", "ron", 2, { trasRecuento: true })];
  const c = S.cuentasPedido({ articulos: art, movimientos: movs });
  assert.equal(c.entro, 100); assert.equal(c.vuelve, 20); assert.equal(c.coste, 80);
});

// ---------- Mezcla de la copa ----------
const hist = [
  { eventoId: "a", recinto: "Sala Norte", sellado: true, movimientos: [M("1", "entrada", "ron", 10), M("2", "entrada", "gin", 10)], lineas: [{ articuloId: "ron", total: 2 }, { articuloId: "gin", total: 8 }] },
  { eventoId: "b", recinto: "Playa", sellado: true, movimientos: [M("3", "entrada", "gin", 10), M("4", "entrada", "ron", 10)], lineas: [{ articuloId: "gin", total: 0 }, { articuloId: "ron", total: 10 }] },
  { eventoId: "c", recinto: "Sala Norte", sellado: false, movimientos: [M("5", "entrada", "gin", 30)], lineas: [] },
];
ok("recomendación por consumo real del mismo recinto", () => {
  const r = S.recomendarMezcla({ historico: hist, articulos: art, recinto: "sala norte" });
  assert.equal(r.fuente, "recuentos"); assert.ok(r.delRecinto); assert.deepEqual(r.pct, { ron: 80, gin: 20 });
});
ok("sin recuentos del recinto, usa todos; sin recuentos, lo comprado", () => {
  assert.deepEqual(S.recomendarMezcla({ historico: hist, articulos: art, recinto: "Otro" }).pct, { ron: 40, gin: 60 });
  const r = S.recomendarMezcla({ historico: [hist[2]], articulos: art });
  assert.equal(r.fuente, "compras"); assert.deepEqual(r.pct, { gin: 100 });
});
ok("mezcla del evento manda sobre la general; se normaliza a 100 %", () => {
  const aj = { mezclas: { general: { ron: 1, gin: 1 }, eventos: { e1: { ron: 3, gin: 1 } } } };
  assert.deepEqual(S.mezclaDe(aj, "e1"), { pct: { ron: 75, gin: 25 }, de: "evento" });
  assert.deepEqual(S.mezclaDe(aj, "e2"), { pct: { ron: 50, gin: 50 }, de: "general" });
  assert.deepEqual(S.mezclaDe({}, "e1"), { pct: {}, de: null });
});
ok("coste por ml y botellas con la mezcla", () => {
  // 75 % ron (10 €/700 ml) + 25 % gin (14 €/700 ml) = 0,01571 €/ml → copa de 50 ml = 0,79 €
  assert.equal(Math.round(S.costeMlMezcla({ ron: 75, gin: 25 }, art) * 50 * 100) / 100, 0.79);
  const b = S.botellasPorMezcla(400 * 50, { ron: 75, gin: 25 }, art);   // 400 copas × 50 ml
  assert.deepEqual(b.map(x => [x.a.id, x.botellas]), [["ron", 21.4], ["gin", 7.1]]);
});

// ---------- ¿Cuadra? (cálculo del stock de un evento) ----------
ok("cuadra: entra 10 botellas, vende 100 copas de 50 ml, quedan 2,9 → falta ≈ 0,1 botella (dentro de lo normal)", () => {
  const ev = { id: "e", puntos: [{ id: "b", products: [{ id: "p", name: "COPA" }], combos: [] }] };
  const sales = Array.from({ length: 100 }, (_, i) => ({ eventId: "e", puntoId: "b", productId: "p", name: "COPA", price: 9, voided: false }));
  const R = S.calcularStock({ ev, sales, articulos: [ron], movimientos: [M("1", "entrada", "ron", 10)], recetas: [{ producto: "COPA", items: [{ familia: "destilado", cantidad: 50 }] }],
    conteo: { estado: "sellado" }, lineas: [{ articuloId: "ron", total: 2.9 }], cfg: S.STOCK_DEF });
  const f = R.familias.find(x => x.k === "destilado");
  assert.equal(f.tpv, 5000); assert.equal(f.real, 4970); assert.equal(f.estado, "cuadra");
});
ok("falta: quedan 1 botella → faltan 1,9 botellas sin justificar, valoradas a coste", () => {
  const ev = { id: "e", puntos: [{ id: "b", products: [{ id: "p", name: "COPA" }], combos: [] }] };
  const sales = Array.from({ length: 100 }, () => ({ eventId: "e", puntoId: "b", productId: "p", name: "COPA", price: 9, voided: false }));
  const R = S.calcularStock({ ev, sales, articulos: [ron], movimientos: [M("1", "entrada", "ron", 10, { costeUnidad: 10 })], recetas: [{ producto: "COPA", items: [{ familia: "destilado", cantidad: 50 }] }],
    conteo: { estado: "sellado" }, lineas: [{ articuloId: "ron", total: 1 }], cfg: S.STOCK_DEF });
  const f = R.familias.find(x => x.k === "destilado");
  assert.equal(f.estado, "falta"); assert.equal(f.dif, 1300); assert.equal(f.difCoste, 18.57);
});

// ---------- Lo que sobra: devolver lo cerrado, al almacén lo abierto y los packs incompletos ----------
const rb = { id: "rb", nombre: "Red Bull", familia: "energetica", unidad: "lata", ml: 250, coste: 1.2, porCaja: 24 };
ok("reparto: 8 botellas + ½ → propone devolver 8; la ½ abierta va al almacén", () => {
  const [x] = S.repartoSobrante({ articulos: [ron], lineas: [{ articuloId: "ron", cajas: 0, sueltas: 8, abierta: 0.5, total: 8.5 }] });
  assert.equal(x.total, 8.5); assert.equal(x.devolverMax, 8); assert.equal(x.propDevolver, 8); assert.equal(x.pendiente, 8.5);
});
ok("reparto: Red Bull 2 cajas + 10 latas → propone devolver 48; las 10 sueltas al almacén (se pueden añadir)", () => {
  const [x] = S.repartoSobrante({ articulos: [rb], lineas: [{ articuloId: "rb", cajas: 2, sueltas: 10, abierta: 0, total: 58 }] });
  assert.equal(x.propDevolver, 48); assert.equal(x.devolverMax, 58); assert.equal(x.pendiente, 58);
});
ok("reparto: lo ya devuelto o guardado se descuenta", () => {
  const movs = [M("1", "devolucion", "ron", 4, { trasRecuento: true }), M("2", "traspaso_salida", "ron", 2, { trasRecuento: true })];
  const [x] = S.repartoSobrante({ articulos: [ron], lineas: [{ articuloId: "ron", cajas: 0, sueltas: 8, abierta: 0.5, total: 8.5 }], movimientos: movs });
  assert.equal(x.pendiente, 2.5); assert.equal(x.devolverMax, 2); assert.equal(x.propDevolver, 2);
});
ok("la abierta nunca se devuelve: 3 llenas + ¾ → como mucho 3", () => {
  const [x] = S.repartoSobrante({ articulos: [ron], lineas: [{ articuloId: "ron", cajas: 0, sueltas: 3, abierta: 0.75, total: 3.75 }] });
  assert.equal(x.devolverMax, 3); assert.equal(x.pendiente, 3.75);
});
ok("cantidad con la abierta: «4 botellas + ½», «¾ de botella»", () => {
  assert.equal(S.cantAbierta(rb, 10), "10 latas"); assert.equal(S.cantAbierta(rb, 58), "2 cajas de 24 + 10 latas");
  assert.equal(S.cantAbierta(ron, 4.5), "4 botellas + ½"); assert.equal(S.cantAbierta(ron, 0.75), "¾ de botella"); assert.equal(S.cantAbierta(ron, 3), "3 botellas");
});
ok("valor del almacén a precio de compra, con el IVA de cada familia", () => {
  const v = S.valorAlmacen([{ a: ron, q: 4.5, coste: 10 }, { a: rb, q: 10, coste: 1.2 }]);
  assert.deepEqual(v, { base: 57, iva: 10.65, total: 67.65 });   // 45 × 21 % + 12 × 10 %
});

// ---------- Lo consumido, artículo a artículo (la bebida la pone la sala) ----------
{
  const lar = { id: "lar", nombre: "Larios 70 cl", familia: "destilado", unidad: "botella", ml: 700, coste: 12, porCaja: 1 };
  const neg = { id: "neg", nombre: "Negrita 70 cl", familia: "destilado", unidad: "botella", ml: 700, coste: 7.9, porCaja: 1 };
  const coca = { id: "coca", nombre: "Coca-Cola 20 cl", familia: "refresco", unidad: "botella", ml: 200, coste: 0.6, porCaja: 24 };
  const env = { id: "env", nombre: "Envase", familia: "envase", coste: 4, porCaja: 1 };
  const L = (articuloId, total) => ({ articuloId, total });
  const C = (o) => S.consumoPorArticulo(o);

  ok("consumido: Larios 30 + 10 − 15,5 = 24,5 × 12 € = 294 €", () => {
    const r = C({ articulos: [lar], movimientos: [M("1", "entrada", "lar", 30, { costeUnidad: 12 }), M("2", "entrada", "lar", 10, { costeUnidad: 12 })], lineas: [L("lar", 15.5)] });
    assert.equal(r.filas[0].consumo, 24.5); assert.equal(r.filas[0].total, 294); assert.equal(r.base, 294);
    assert.deepEqual(r.ivas, [{ pct: 21, base: 294, cuota: 61.74 }]); assert.equal(r.conIva, 355.74); assert.ok(r.completo);
  });
  ok("consumido: cada artículo con su precio, no la media de la familia (10 Negrita = 79 €)", () => {
    const r = C({ articulos: [lar, neg], movimientos: [M("1", "entrada", "lar", 10, { costeUnidad: 12 }), M("2", "entrada", "neg", 10, { costeUnidad: 7.9 })], lineas: [L("lar", 10), L("neg", 0)] });
    assert.equal(r.base, 79);
  });
  ok("consumido: devuelto antes del recuento se resta; después, no (no se cuenta dos veces)", () => {
    const r = C({ articulos: [lar], movimientos: [M("1", "entrada", "lar", 40, { costeUnidad: 12 }), M("2", "devolucion", "lar", 5), M("3", "devolucion", "lar", 10, { trasRecuento: true })], lineas: [L("lar", 10.5)] });
    assert.equal(r.filas[0].consumo, 24.5); assert.equal(r.base, 294);
  });
  ok("consumido: dos albaranes a distinto precio → precio medio ponderado", () => {
    const r = C({ articulos: [lar], movimientos: [M("1", "entrada", "lar", 30, { costeUnidad: 12 }), M("2", "entrada", "lar", 10, { costeUnidad: 13.5 })], lineas: [L("lar", 15.5)] });
    assert.equal(r.filas[0].precio, 12.375); assert.deepEqual(r.filas[0].precios, [12, 13.5]); assert.equal(r.base, 303.19);
  });
  ok("consumido: sin contar, sin precio o contado de más → avisa y no se da por terminado", () => {
    const r = C({ articulos: [lar, { ...neg, coste: null }, coca], movimientos: [M("1", "entrada", "lar", 10, { costeUnidad: 12 }), M("2", "entrada", "neg", 5), M("3", "entrada", "coca", 24)], lineas: [L("neg", 1), L("coca", 30)] });
    assert.equal(r.sinContar.length, 1); assert.equal(r.sinPrecio.length, 1); assert.equal(r.negativos.length, 1);
    assert.equal(r.base, 0); assert.ok(!r.completo);
  });
  ok("consumido: IVA por tipo (10 % refrescos, 21 % alcohol) o el de la factura; envases fuera", () => {
    const r = C({ articulos: [lar, coca, env], movimientos: [M("1", "entrada", "lar", 2, { costeUnidad: 12 }), M("2", "entrada", "coca", 48, { costeUnidad: 0.6 }), M("3", "entrada", "env", 2)], lineas: [L("lar", 0), L("coca", 24)], ivaDe: { lar: 21 } });
    assert.equal(r.filas.length, 2); assert.deepEqual(r.ivas, [{ pct: 21, base: 24, cuota: 5.04 }, { pct: 10, base: 14.4, cuota: 1.44 }]); assert.equal(r.conIva, 44.88);
  });
  ok("consumido: un albarán sin precio usa el del catálogo", () => {
    const r = C({ articulos: [lar], movimientos: [M("1", "entrada", "lar", 10)], lineas: [L("lar", 4)] });
    assert.equal(r.filas[0].precio, 12); assert.equal(r.base, 72);
  });
}

ok("reposición: se ve como Reposición y cuenta igual que una entrada; lo cambiado solo cuenta una vez", () => {
  assert.equal(S.claseMov({ tipo: "entrada", origen: "reposicion" }), "reposicion");
  assert.equal(S.claseMov({ tipo: "entrada" }), "entrada");
  assert.equal(S.tipoInfo("reposicion").t, "Reposición");
  const art = { id: "g", nombre: "Ginebra", familia: "destilado", unidad: "botella", ml: 700, porCaja: 1, coste: 12, activo: true };
  const base = [{ id: "1", tipo: "entrada", articuloId: "g", cantidad: 30, costeUnidad: 12 }];
  const conRepo = [...base, { id: "2", tipo: "entrada", origen: "reposicion", articuloId: "g", cantidad: 2, costeUnidad: null }];
  const cambiado = [{ ...base[0] }, { id: "a1", tipo: "anulacion", anulaId: "1", articuloId: "g" }, { id: "3", tipo: "entrada", articuloId: "g", cantidad: 31, costeUnidad: 12, sustituyeId: "1" }];
  const ent = (movs) => S.consumoPorArticulo({ articulos: [art], movimientos: movs, lineas: [{ articuloId: "g", total: 0 }], ivaDe: () => 0, precioFijo: {} });
  assert.equal(ent(base).filas[0].entro, 30);
  assert.equal(ent(conRepo).filas[0].entro, 32);
  assert.equal(ent(cambiado).filas[0].entro, 31);
});

ok("clasificación: rones juntos, ginebras juntas, chupitos aparte y de la A a la Z", () => {
  const A = (nombre, familia = "destilado") => ({ nombre, familia });
  assert.equal(S.subtipoDe(A("Ron Negrita 70 cl")).k, "ron");
  assert.equal(S.subtipoDe(A("Ginebra Master's Green")).k, "ginebra");
  assert.equal(S.subtipoDe(A("Jägermeister 70 cl")).k, "chupito");
  assert.equal(S.subtipoDe(A("Tequila de fresa")).k, "chupito");
  assert.equal(S.subtipoDe(A("Whisky Fireball")).k, "chupito");
  assert.equal(S.subtipoDe(A("Tequila José Cuervo Reposado")).k, "tequila");
  assert.equal(S.subtipoDe(A("Schweppes Tónica 200 ml", "refresco")).k, "tonica");
  assert.equal(S.subtipoDe(A("Fanta Naranja 2 L", "refresco")).k, "naranja");
  const orden = S.ordenarPorBebida([A("Coca-Cola", "refresco"), A("Ron Negrita"), A("Ginebra Tanqueray"), A("Ron Brugal"), A("Jägermeister"), A("Ginebra Beefeater"), A("Agua", "agua")]).map(a => a.nombre);
  assert.deepEqual(orden, ["Ginebra Beefeater", "Ginebra Tanqueray", "Ron Brugal", "Ron Negrita", "Jägermeister", "Coca-Cola", "Agua"]);
  const g = S.agruparPorBebida([A("Ron Negrita"), A("Ron Brugal"), A("Ginebra Larios")]);
  assert.equal(g.length, 1); assert.deepEqual(g[0].subs.map(x => [x.sub.t, x.items.length]), [["Ginebras", 1], ["Rones", 2]]);
  assert.equal(S.buscaArticulo(A("Ron Brugal Añejo"), "anejo"), true);
  assert.equal(S.buscaArticulo(A("Ron Brugal Añejo"), "rones"), true);
  assert.equal(S.buscaArticulo(A("Tónica", "refresco"), "refrescos"), true);
  assert.equal(S.buscaArticulo(A("Ron Brugal"), "ginebra"), false);
});

ok("bebidas repetidas: mismo producto, tamaño y envase se juntan; otro tamaño, envase o variedad no", () => {
  const A = (id, nombre, ml, familia = "destilado", o = {}) => ({ id, nombre, ml, familia, activo: true, unidad: "botella", ...o });
  const l = [A("a", "Ron Negrita 70 cl", 700), A("b", "Ron Negrita", 700), A("c", "Ginebra Larios 1 L", 1000), A("d", "Larios", 700),
    A("e", "Absolut", 700), A("f", "Absolut Vanilla", 700), A("g", "Estrella Galicia 1/3 retornable", 330, "cerveza"),
    A("h", "Estrella Galicia lata 33 cl", 330, "cerveza", { unidad: "lata" }), A("i", "Coca-Cola 2 L PET", 2000, "refresco"), A("j", "Coca cola 2l pet", 2000, "refresco"),
    A("k", "Ron Negrita oculto", 700, "destilado", { activo: false })];
  const g = S.bebidasRepetidas(l, { a: 5, b: 1 }).map(x => x.map(a => a.id));
  assert.deepEqual(g, [["a", "b"], ["j", "i"]]);
  assert.equal(S.bebidaExistente({ nombre: "Negrita 70cl", ml: 700, familia: "destilado" }, l)?.id, "a");
  assert.equal(S.bebidaExistente({ nombre: "Ron Negrita 1 L", ml: 1000, familia: "destilado" }, l), null);
  assert.equal(S.bebidaExistente({ nombre: "Estrella Galicia lata", ml: 330, familia: "cerveza", unidad: "lata" }, l)?.id, "h");
});

ok("al unir, los precios y elecciones de cada fiesta pasan al que queda sin pisar los suyos", () => {
  const sala = { ev1: { on: true, precios: { b: { precio: 9 } }, alias: { "negrita": "b", "larios": "d" } }, ev2: { precios: { a: { precio: 10 }, b: { precio: 8 } } }, ev3: null };
  const r = S.pasarSala(sala, "b", "a");
  assert.deepEqual(r.ev1.precios, { a: { precio: 9 } });
  assert.deepEqual(r.ev1.alias, { negrita: "a", larios: "d" });
  assert.deepEqual(r.ev2.precios, { a: { precio: 10 } });
  assert.equal(r.ev1.on, true); assert.equal(r.ev3, null);
});

ok("alcohol consumido: botellas exactas y copas aproximadas (60 ml por copa, 30 ml por chupito)", () => {
  const A = (id, nombre, ml, familia = "destilado") => ({ id, nombre, ml, familia });
  const filas = [
    { a: A("r", "Ron Negrita 70 cl", 700), final: 2, consumo: 10 },
    { a: A("g", "Ginebra Larios 1 L", 1000), final: 1.5, consumo: 3.5 },
    { a: A("j", "Jägermeister 70 cl", 700), final: 0, consumo: 2 },
    { a: A("t", "Tequila José Cuervo 70 cl", 700), final: 1, consumo: 1 },
    { a: A("w", "Whisky DYC", 700), final: null, consumo: null },
    { a: A("c", "Coca-Cola 2 L PET", 2000, "refresco"), final: 1, consumo: 20 },
  ];
  const r = S.alcoholConsumido(filas);
  assert.equal(r.botellas, 16.5);                    // 10 + 3,5 + 2 + 1 (la coca no es alcohol)
  assert.equal(r.ml, 7000 + 3500 + 1400 + 700);
  assert.equal(r.copas, Math.round(10500 / 60));     // 175 copas de ron y ginebra
  assert.equal(r.copasMin, 150); assert.equal(r.copasMax, 210);
  assert.equal(r.chupitos, 70);                      // 2,1 L de jäger y tequila / 30 ml
  assert.deepEqual(r.sinContar.map(a => a.id), ["w"]);
  assert.deepEqual(r.tipos.map(t => [t.k, t.botellas, t.uds]), [["ginebra", 3.5, 58], ["ron", 10, 117], ["tequila", 1, 23], ["chupito", 2, 47]]);
});

ok("recuento por vacíos: lo que queda = entró − devuelto − roto − vacías, y una reposición posterior sube lo que queda", () => {
  const art = [{ id: "c", nombre: "Coca-Cola 237 ml retornable", familia: "refresco", porCaja: 24, ml: 237, activo: true }];
  const M = (id, tipo, cantidad, o = {}) => ({ id, tipo, cantidad, articuloId: "c", ...o });
  const movs = [M("1", "entrada", 96), M("2", "devolucion", 4), M("3", "merma", 2), M("4", "devolucion", 10, { trasRecuento: true }), M("5", "interno", 6)];
  const lin = [{ articuloId: "c", cajas: 2, sueltas: 5, abierta: 0, total: 37, vacias: 53 }];
  const [l] = S.aplicarVacias(lin, movs, art);
  assert.deepEqual([l.total, l.cajas, l.sueltas, l.cajasVacias, l.sueltasVacias], [37, 1, 13, 2, 5]);
  assert.equal(S.consumoPorArticulo({ articulos: art, movimientos: movs, lineas: [l] }).filas[0].consumo, 55);   // 53 vacías + 2 rotas
  const [l2] = S.aplicarVacias(lin, [...movs, M("6", "entrada", 24, { origen: "reposicion" })], art);
  assert.equal(l2.total, 61);   // lo gastado sigue siendo lo mismo
  assert.equal(S.aplicarVacias(lin, [M("1", "entrada", 48)], art)[0].vaciasDeMas, 5);
  const normal = [{ articuloId: "c", total: 3, vacias: null }]; assert.equal(S.aplicarVacias(normal, movs, art), normal);
});
ok("medias de la noche: refresco, hielo y posible ganancia, sin contar lo roto ni lo invitado", () => {
  const f = (nombre, familia, ml, consumo, o = {}) => ({ a: { id: nombre, nombre, familia, ml, unidad: "botella" }, consumo, final: 1, merma: 0, interno: 0, ...o });
  const filas = [f("Ron Barceló 70 cl", "destilado", 700, 13, { merma: 1, interno: 2 }), f("Coca-Cola 200 ml", "refresco", 200, 140), f("Agua 33 cl", "agua", 330, 50), f("Hielo (saco)", "otros", null, 8)];
  const m = S.mediasNoche(filas);
  assert.equal(m.botellas, 13); assert.equal(m.copas, 140); assert.equal(m.cobrar.copas[0], 117);   // 12 servidas; 10 cobradas
  assert.equal(m.refresco.grupos[0].toca, 140); assert.equal(m.refresco.copas, 140); assert.equal(m.refresco.veredicto, "cuadra");
  assert.deepEqual([m.hielo.cubitos, m.hielo.kg, m.hielo.compra, m.hielo.sacos], [280, 11.2, 14, 7]);
  assert.equal(m.hielo.apuntado[0].q, 8);
  const v = S.posibleVenta(m, filas, { copa: 8, agua: 3 }, 200);
  assert.equal(v.venta.media, 117 * 8 + 150); assert.equal(v.queda.media, 117 * 8 + 150 - 200);
  assert.equal(v.venta.min, 100 * 8 + 150); assert.equal(v.venta.max, 140 * 8 + 150);
  assert.equal(S.posibleVenta(m, filas, {}, 200).venta, null);
  assert.deepEqual(S.posibleVenta(m, filas, { copa: 8 }, 0).sinPrecio.map(l => l.k), ["agua"]);
  const falta = S.mediasNoche([...filas, f("Fanta 200 ml", "refresco", 200, null, { final: null, entro: 24 })]);
  assert.equal(falta.refresco.veredicto, null);   // con algo sin contar no se compara
});

ok("medias en el formato real de la fiesta: botellín, botella grande, mezcla y botellas de alcohol de distinto tamaño", () => {
  const f = (nombre, familia, ml, entro, final, o = {}) => ({ a: { id: nombre, nombre, familia, ml, unidad: "botella", porCaja: 1, ...o }, entro, devuelto: 0, final, consumo: final == null ? null : entro - final, merma: 0, interno: 0 });
  const ron = f("Ron 70 cl", "destilado", 700, 12, 0), larios = f("Ginebra Larios 1 L", "destilado", 1000, 6, 0);   // 8400 + 6000 ml = 240 copas
  const c237 = f("Coca-Cola 237 ml", "refresco", 237, 288, 144, { porCaja: 24 }), s200 = f("Sprite 200 ml", "refresco", 200, 216, 120, { porCaja: 24 });
  const m = S.mediasNoche([ron, larios, c237, s200]);
  assert.equal(m.copas, 240); assert.deepEqual(m.tamanos.map(t => [t.ml, t.botellas, t.copasBotella]), [[700, 12, 11.7], [1000, 6, 16.7]]);
  assert.equal(m.refresco.grupos.length, 1);   // solo botellines: nada de botellas de 2 L
  assert.deepEqual([m.refresco.grupos[0].toca, m.refresco.grupos[0].porCaja, m.refresco.copas, m.refresco.alcoholPorCopa], [240, 24, 240, 60]);
  assert.equal(S.mediasNoche([ron, larios, c237, s200], { copasBotellin: 2 }).refresco.grupos[0].toca, 120);
  const g = S.mediasNoche([ron, larios, f("Cola 2 L", "refresco", 2000, 40, 16, { porCaja: 6 })]);
  assert.deepEqual([g.refresco.grupos.length, g.refresco.grupos[0].ml, g.refresco.grupos[0].toca, g.refresco.copas], [1, 2000, 24, 240]);
  // Mitad y mitad: 120 botellines y 12 botellas de 2 L (120 copas cada uno)
  const x = S.mediasNoche([ron, larios, f("Coca-Cola 237 ml", "refresco", 237, 144, 24, { porCaja: 24 }), f("Cola 2 L", "refresco", 2000, 20, 8, { porCaja: 6 })]);
  assert.deepEqual(x.refresco.grupos.map(k => [k.k, k.toca]), [["botellin", 120], ["botella-2000", 12]]);
  // Sin contar: se reparte por lo que entró y no se da veredicto
  const n = S.mediasNoche([ron, larios, f("Coca-Cola 237 ml", "refresco", 237, 288, null, { porCaja: 24 })]);
  assert.deepEqual([n.refresco.grupos[0].toca, n.refresco.veredicto, n.refresco.copas, n.refresco.repartoReal], [240, null, null, false]);
  assert.equal(S.mediasNoche([ron]).refresco.hay, false);
  assert.equal(S.mediasNoche([ron, f("Refresco", "refresco", null, 24, 0)]).refresco.sinMl.length, 1);
  assert.equal(S.mediasNoche([ron, larios], { sacoKg: 10 }).hielo.sacos, 3);   // 24 kg
});

ok("cantidades en cajas y botellas: 6 cajas de 24 se leen «6 cajas · 144 botellas»", () => {
  const coca = { familia: "refresco", unidad: "botella", porCaja: 24 }, ron = { familia: "ron", unidad: "botella", porCaja: 6 };
  assert.deepEqual(S.enCajas(coca, 144), { g: "6 cajas", p: "144 botellas" });
  assert.equal(S.enCajasTxt(coca, 126), "5 cajas + 6 · 126 botellas"); assert.equal(S.enCajasTxt(coca, 24), "1 caja · 24 botellas");
  assert.equal(S.enCajasTxt(coca, 23), "23 botellas"); assert.equal(S.enCajasTxt(coca, 0), "0 botellas");
  assert.equal(S.enCajasTxt({ ...coca, porCaja: 1 }, 144), "144 botellas"); assert.equal(S.enCajasTxt(ron, 15), "15 botellas");
});
ok("pasos del stock: siempre dicen cuál toca", () => {
  const p = (x) => S.pasosStock(x).actual;
  assert.equal(p({}), 0); assert.equal(p({ hayStock: true }), 1); assert.equal(p({ hayStock: true, repuesto: true }), 2);
  assert.equal(p({ hayStock: true, conteo: true }), 2); assert.equal(p({ hayStock: true, conteo: true, sellado: true }), 3);
  assert.equal(p({ hayStock: true, conteo: true, sellado: true, cerrado: true }), -1); assert.equal(p({ hayStock: true, cerrado: true }), 1);
  assert.equal(S.pasosStock({ sala: true }).pasos[3].k, "consumido"); assert.equal(S.pasosStock({}).pasos[3].k, "sobrante");
});

ok("catálogo inicial: sin precios, códigos ni proveedor de nadie, y sin repetidos", () => {
  const xs = S.CATALOGO_INICIAL;
  assert.equal(xs.length, 32); assert.ok(xs.every(a => a.coste === null && !a.proveedor && !a.codigo));
  assert.ok(xs.every(a => a.nombre && a.porCaja >= 1 && !S.bebidaExistente(a, xs.filter(b => b !== a))));
});

console.log(`\n${n} pruebas de stock correctas`);
