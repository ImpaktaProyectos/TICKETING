import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { reconocer } from "./marcas.js";
import { consumoPorArticulo, entradasNoche } from "./stockModelo.js";
import { cruzarConNoche, sumarPorArticulo, desempatar, interpretarLista, leerLinea, tarifaDeTexto, tarifaDeCsv, tarifaDeXlsx, tarifaDePdf, emparejarTarifa, precioUnidad, articulosNoche, numero } from "./stockNoche.js";
let n = 0; const ok = (name, f) => { f(); n++; console.log("✓", name); };
const id = (t) => reconocer(t).producto?.id || null;

// ---------- La lista real del 12/12 ----------
const HOY = `9 eristoff
15 jagger
10 jack daniels
14 white label
3 red label
7 legendario
7 extra viejo
11 Bombay
8 beefeater
13 larios rose
14 larios 12
3 máster
3 máster verde
8 Brugal
16 Barceló
23 Santa Teresa
7 larios
1 tanqueray
7 tequila
10 fireball
7 dyc
9 bold
6 ballantains
6 tequila rosa
4 cajas de red bull
5 cajas cocacola
6 cajas naranja
6 cajas sprite
4 cajas tónica
6 cajas limón
5 sacos de hielo`;

ok("lista de hoy: cada línea con su producto y su cantidad", () => {
  const f = interpretarLista(HOY);
  assert.equal(f.length, 31);
  const esp = [[9, "eristoff:original"], [15, "jager:normal"], [10, "jack:no7"], [14, "dewars:white"], [3, "johnnie:red"], [7, "legendario:elixir"], [7, "brugal:extraviejo"],
    [11, "bombay:sapphire"], [8, "beefeater:dry"], [13, "larios:rose"], [14, "larios:12"], [3, "masters:dry"], [3, "masters:green"], [8, "brugal:anejo"], [16, "barcelo:anejo"],
    [23, "santateresa:granreserva"], [7, "larios:dry"], [1, "tanqueray:dry"], [7, "gen:tequila"], [10, "fireball:normal"], [7, "dyc:normal"], [9, "boldcrew:normal"],
    [6, "ballantines:finest"], [6, "gen:tequila-fresa"], [4, "redbull:normal"], [5, "cocacola:normal"], [6, "gen:naranja"], [6, "sprite:normal"], [4, "gen:tonica"], [6, "gen:limon"], [5, "gen:hielo"]];
  esp.forEach(([q, p], i) => { assert.equal(f[i].cantidad, q, f[i].texto); assert.equal(f[i].producto?.id, p, f[i].texto); });
});
ok("Brugal y extra viejo nunca son el mismo producto", () => { assert.equal(id("Brugal"), "brugal:anejo"); assert.equal(id("extra viejo"), "brugal:extraviejo"); assert.equal(id("brugal extra viejo"), "brugal:extraviejo"); assert.equal(id("Brugal 1888"), "brugal:1888"); });
ok("larios, larios 12 y larios rose son tres productos", () => { assert.equal(id("larios"), "larios:dry"); assert.equal(id("larios 12"), "larios:12"); assert.equal(id("Larios Rosé"), "larios:rose"); assert.equal(reconocer("larios").producto.nombre, "Ginebra Larios"); });
ok("nombres de tarifa con categoría, tamaño y mayúsculas", () => {
  assert.equal(id("RON BRUGAL AÑEJO 70CL"), "brugal:anejo"); assert.equal(id("RON BRUGAL EXTRA VIEJO 0,7"), "brugal:extraviejo"); assert.equal(id("GINEBRA LARIOS 12 1L"), "larios:12");
  assert.equal(id("WHISKY DEWAR'S WHITE LABEL 70 CL"), "dewars:white"); assert.equal(id("JOHNNIE WALKER RED LABEL"), "johnnie:red"); assert.equal(id("JÄGERMEISTER 70CL"), "jager:normal");
  assert.equal(id("Ron Barceló Añejo 70 cl"), "barcelo:anejo"); assert.equal(id("BARCELO GRAN AÑEJO"), "barcelo:granajeno"); assert.equal(id("Whisky J&B 70 cl"), "jb:rare");
  assert.equal(id("Ginebra Master's Green Gin"), "masters:green"); assert.equal(id("TEQUILA MAXICA FRESA 70CL"), "maxica:fresa"); assert.equal(id("Tequila José Cuervo Reposado 70 cl"), "cuervo:especial");
});
ok("faltas de ortografía", () => { assert.equal(id("jager"), "jager:normal"); assert.equal(id("ballantines"), "ballantines:finest"); assert.equal(id("smirnof"), "smirnoff:red"); assert.equal(id("bifiter"), "beefeater:dry"); assert.equal(id("Swepps tonica"), "schweppes:tonica"); });
ok("lo dudoso pregunta: marca sin variedad normal o desconocido", () => {
  const r = reconocer("fanta"); assert.equal(r.producto, null); assert.equal(r.confianza, "duda"); assert.ok(r.opciones.length >= 2);
  assert.equal(reconocer("garrafón misterioso").confianza, "nueva");
});
ok("cajas: unidades por caja propuestas y a confirmar", () => {
  const f = interpretarLista("4 cajas de red bull\n2 cajas de absolut");
  assert.equal(f[0].cajaDe, 24); assert.equal(f[0].unidades, 96); assert.ok(f[0].confirmarCaja);
  assert.equal(f[1].cajaDe, 6); assert.equal(f[1].unidades, 12);
});
ok("formas de escribir la cantidad", () => {
  assert.deepEqual([leerLinea("eristoff: 9").cantidad, leerLinea("eristoff 9").cantidad, leerLinea("6,5 ballantines").cantidad, leerLinea("x3 bombay").cantidad], [9, 9, 6.5, 3]);
  assert.equal(leerLinea("larios 12").cantidad, null);           // el 12 es la variedad
  assert.equal(leerLinea("larios 12: 4").cantidad, 4);
  const p = leerLinea("9 eristoff a 11,50€"); assert.equal(p.cantidad, 9); assert.equal(p.precio, 11.5); assert.equal(reconocer(p.nombre).producto.id, "eristoff:original");
});
ok("lista en una línea con comas (sin romper decimales)", () => {
  const f = interpretarLista("Barceló 12, Brugal 8, 2 cajas de Absolut, Ballantines: 6,5");
  assert.equal(f.length, 4); assert.deepEqual(f.map(x => x.cantidad), [12, 8, 2, 6.5]);
});
ok("reutiliza el artículo que ya existe aunque se llame distinto", () => {
  const articulos = [{ id: "a1", nombre: "Ron Barceló Añejo 70 cl", familia: "destilado", porCaja: 1 }];
  const f = interpretarLista("16 Barceló", { articulos }); assert.equal(f[0].articuloId, "a1");
});

// ---------- Tarifas ----------
ok("tarifa pegada desde Excel (tabuladores) y en texto", () => {
  const t = tarifaDeTexto("Ref\tProducto\tPrecio\n1660\tRON BARCELO AÑEJO 70CL\t12,50\n2032\tWHISKY BALLANTINE'S\t11,90 €");
  assert.equal(t.length, 2); assert.deepEqual({ ...t[0], columna: undefined }, { ref: "1660", nombre: "RON BARCELO AÑEJO 70CL", precio: 12.5, cajaDe: 1, columna: undefined });
  const u = tarifaDeTexto("Brugal 13,20\nExtra viejo 16,80€\nRed bull caja 24 30,00");
  assert.equal(u.length, 3); assert.equal(u[1].precio, 16.8); assert.equal(u[2].cajaDe, 24);
});
ok("tarifa CSV con ; y comillas", () => {
  const t = tarifaDeCsv('codigo;descripcion;precio\n"1013";"GINEBRA LARIOS 1 L";"9,75"\n3675;LARIOS ROSE 70CL;11,2');
  assert.equal(t.length, 2); assert.equal(t[0].ref, "1013"); assert.equal(t[1].precio, 11.2);
});
ok("tarifa en Excel .xlsx", () => {
  const ss = '<sst><si><t>Producto</t></si><si><t>Precio</t></si><si><t>RON BRUGAL EXTRA VIEJO</t></si><si><t>JAGERMEISTER 70CL</t></si></sst>';
  const hoja = '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row><c t="s"><v>2</v></c><c><v>16.8</v></c></row><row><c t="s"><v>3</v></c><c><v>14</v></c></row></sheetData></worksheet>';
  const z = zipSync({ "xl/sharedStrings.xml": strToU8(ss), "xl/worksheets/sheet1.xml": strToU8(hoja) });
  const t = tarifaDeXlsx(z);
  assert.equal(t.length, 2); assert.equal(t[0].precio, 16.8); assert.equal(t[1].nombre, "JAGERMEISTER 70CL"); assert.equal(t[1].precio, 14);
});
ok("Excel con varias columnas de precio: carga «precio coste por unidad», redondo y sin dividir", () => {
  const txt = ["Hoja de pedido", "Ref", "Producto", "Uds/caja", "Precio coste caja", "Precio coste por unidad", "PVP", "COCA COLA 24X20CL", "RON BRUGAL AÑEJO 70CL", "TOTAL"];
  const ss = "<sst>" + txt.map(t => `<si><t>${t}</t></si>`).join("") + "</sst>";
  const s = (r, i) => `<c r="${r}" t="s"><v>${i}</v></c>`, n = (r, v) => `<c r="${r}"><v>${v}</v></c>`;
  const hoja = "<worksheet><sheetData>" +
    `<row r="1">${s("A1", 0)}</row>` +
    `<row r="3">${s("A3", 1)}${s("B3", 2)}${s("C3", 3)}${s("D3", 4)}${s("E3", 5)}${s("F3", 6)}</row>` +
    // la referencia vacía en la primera fila (Excel no guarda la celda)
    `<row r="4">${s("B4", 7)}${n("C4", 24)}${n("D4", 12)}${n("E4", 0.5)}${n("F4", 2)}</row>` +
    `<row r="5">${n("A5", 1660)}${s("B5", 8)}${n("C5", 6)}${n("D5", 78)}${n("E5", "13.000000000000002")}${n("F5", 25)}</row>` +
    `<row r="7">${s("B7", 9)}${n("D7", 90)}</row>` +
    "</sheetData></worksheet>";
  const t = tarifaDeXlsx(zipSync({ "xl/sharedStrings.xml": strToU8(ss), "xl/worksheets/sheet1.xml": strToU8(hoja) }));
  assert.equal(t.length, 2);
  assert.deepEqual(t.map(x => [x.ref, x.nombre, x.precio, x.cajaDe]), [["", "COCA COLA 24X20CL", 0.5, 1], ["1660", "RON BRUGAL AÑEJO 70CL", 13, 1]]);
  assert.equal(t[0].columna, "Precio coste por unidad");
  assert.equal(precioUnidad({ precio: t[1].precio, cajaDe: t[1].cajaDe }), 13);
  // sin cabeceras, «24x20cl» es el formato, no una caja que dividir
  assert.equal(tarifaDeTexto("COCA COLA 24X20CL 0,50")[0].cajaDe, 1);
  // si solo hay precio por caja, se reparte con la columna de unidades por caja
  const c = tarifaDeTexto("Producto\tUnidades por caja\tPrecio caja\nRed Bull\t24\t30");
  assert.equal(c[0].cajaDe, 24); assert.equal(precioUnidad(c[0]), 1.25);
});
ok("tarifa en PDF (texto por posiciones)", () => {
  const it = (s, x, y) => ({ s, x, y, w: 10 });
  const t = tarifaDePdf([{ items: [it("Descripción", 50, 700), it("Precio", 400, 700), it("RON BRUGAL AÑEJO", 50, 680), it("13,20 €", 400, 680), it("TOTAL", 50, 600), it("500,00", 400, 600)] }]);
  assert.equal(t.length, 1); assert.equal(t[0].nombre, "RON BRUGAL AÑEJO"); assert.equal(t[0].precio, 13.2);
});
ok("unión tarifa ↔ catálogo de la noche (y lo genérico)", () => {
  const noche = [{ id: "st", nombre: "Ron Santa Teresa Gran Reserva" }, { id: "b", nombre: "Ron Brugal Añejo" }, { id: "x", nombre: "Ron Brugal Extra Viejo" }, { id: "t", nombre: "Tequila" }, { id: "tf", nombre: "Tequila de fresa" }, { id: "to", nombre: "Tónica" }, { id: "h", nombre: "Hielo (saco)" }];
  const lin = tarifaDeTexto("RON BRUGAL 70CL\t13,2\nBRUGAL EXTRA VIEJO\t16,8\nTEQUILA JOSE CUERVO ESPECIAL\t15\nTEQUILA ROSE\t12\nSCHWEPPES TONICA 20CL CAJA 24\t14,4\nHIELO SACO 2KG\t1,5\nGRAN MARNIER\t20");
  const e = emparejarTarifa(lin, noche);
  assert.deepEqual(e.map(l => l.articuloId), ["b", "x", "t", "tf", "to", "h", null]);
  assert.equal(e[0].confianza, "alta"); assert.equal(e[2].confianza, "media"); assert.equal(e[6].confianza, "fuera");
  assert.equal(e[4].cajaDe, 24);
});
ok("dos líneas para el mismo producto: se queda la más segura y la otra pregunta", () => {
  const e = emparejarTarifa(tarifaDeTexto("RON BRUGAL AÑEJO\t13\nBRUGAL\t12"), [{ id: "b", nombre: "Ron Brugal Añejo" }]);
  assert.equal(e.filter(l => l.articuloId === "b").length, 1); assert.equal(e.filter(l => l.confianza === "duda").length, 1);
});
ok("precio por unidad: caja e IVA", () => {
  assert.equal(precioUnidad({ precio: 14.4, cajaDe: 24 }), 0.6);
  assert.equal(precioUnidad({ precio: 12.1, conIva: true, iva: 21 }), 10);
  assert.equal(numero("1.234,50"), 1234.5); assert.equal(numero("12.5"), 12.5); assert.equal(numero("11,50 €"), 11.5);
});
ok("catálogo de la noche: con stock apuntado o con precio de la fiesta", () => {
  const arts = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const movs = [{ id: "m1", articuloId: "a", tipo: "entrada" }, { id: "m2", articuloId: "c", tipo: "entrada" }, { id: "m3", tipo: "anulacion", anulaId: "m2" }];
  assert.deepEqual(articulosNoche({ articulos: arts, movimientos: movs, precios: { b: { precio: 1 } } }).map(a => a.id), ["a", "b"]);
});
ok("lo consumido usa el precio de la noche, nunca el del catálogo", () => {
  const articulos = [{ id: "a", nombre: "Ron Brugal Añejo", familia: "destilado", unidad: "botella", coste: 99 }, { id: "b", nombre: "Hielo", familia: "otros", unidad: "unidad", coste: 5 }];
  const movimientos = [{ id: "1", articuloId: "a", tipo: "entrada", cantidad: 8 }, { id: "2", articuloId: "b", tipo: "entrada", cantidad: 5 }];
  const lineas = [{ articuloId: "a", total: 3 }, { articuloId: "b", total: 1 }];
  const c = consumoPorArticulo({ articulos, movimientos, lineas, precioFijo: { a: 13.2 } });
  const fa = c.filas.find(f => f.a.id === "a"), fb = c.filas.find(f => f.a.id === "b");
  assert.equal(fa.precio, 13.2); assert.equal(fa.total, 66);
  assert.equal(fb.sinPrecio, true);                                   // sin precio de la noche: no coge los 5 € del catálogo
  assert.equal(consumoPorArticulo({ articulos, movimientos, lineas }).filas.find(f => f.a.id === "b").precio, 5);  // sin modo sala, como siempre
});

{
  const nombres = ["Ginebra Larios 1 L", "Ginebra Larios 12", "Ginebra Larios Rosé 70 cl", "Ginebra Tanqueray", "Jägermeister 70 cl", "Ron Brugal Añejo", "Ron Brugal Extra Viejo", "Ron Negrita 70 cl",
    "Tequila", "Tequila de fresa", "Tequila Maxica Fresa 70 cl", "Vodka Eristoff", "Whisky Ballantine's 70 cl", "Coca-Cola 2 L PET", "Coca-Cola 237 ml retornable", "Schweppes Tónica 1 L PET", "Schweppes Tónica 200 ml", "Tónica",
    "Fanta Naranja 2 L PET", "Fanta Naranja 237 ml retornable", "Red Bull"];
  const arts = nombres.map((n, i) => ({ id: "a" + i, nombre: n, familia: /coca|fanta|schweppes|t[oó]nica/i.test(n) ? "refresco" : /red bull/i.test(n) ? "energetica" : "destilado", unidad: "botella", porCaja: 1 }));
  const enNoche = new Set(arts.map(a => a.id));
  const cruza = (t) => cruzarConNoche(t, { articulos: arts, enNoche }).map(f => [f.unidades, f.articuloId ? arts.find(a => a.id === f.articuloId).nombre : "?", f.candidatos.length]);
  ok("mensaje de WhatsApp: cruza cada bebida con la de la noche sin el nombre exacto", () => {
    assert.deepEqual(cruza("3 jagger\n2 negrita\n1 extra viejo\n2 ballantains\n1 eristof\n2 tanqueray\n1 larios 12\n1 larios rose"), [
      [3, "Jägermeister 70 cl", 0], [2, "Ron Negrita 70 cl", 0], [1, "Ron Brugal Extra Viejo", 0], [2, "Whisky Ballantine's 70 cl", 0], [1, "Vodka Eristoff", 0], [2, "Ginebra Tanqueray", 0], [1, "Ginebra Larios 12", 0], [1, "Ginebra Larios Rosé 70 cl", 0]]);
  });
  ok("mensaje: nunca mezcla; si puede ser dos bebidas, pregunta (y el tamaño escrito decide)", () => {
    const [cocas, fanta, ron] = cruza("5 cocacolas\n2 fanta naranja\n1 ron");
    assert.equal(cocas[1], "?"); assert.equal(cocas[2], 2);
    assert.equal(fanta[1], "?"); assert.equal(ron[1], "?"); assert.ok(ron[2] >= 3);
    assert.deepEqual(cruza("2 coca cola grande\n3 cocas pequeñas\n1 schweppes 1l\n2 tonica schweppes 200\n4 fanta naranja 2l"), [
      [2, "Coca-Cola 2 L PET", 0], [3, "Coca-Cola 237 ml retornable", 0], [1, "Schweppes Tónica 1 L PET", 0], [2, "Schweppes Tónica 200 ml", 0], [4, "Fanta Naranja 2 L PET", 0]]);
    assert.deepEqual(cruza("1 tequila\n2 tequila fresa\n1 maxica"), [[1, "Tequila", 0], [2, "Tequila de fresa", 0], [1, "Tequila Maxica Fresa 70 cl", 0]]);
  });
  ok("mensaje: se salta «Barra 1:» y suma la misma bebida de varias barras", () => {
    const fs = cruzarConNoche("Barra 1:\n3 negrita\n2,5 jagger\nBarra 2\n1 negrita\n0 tanqueray", { articulos: arts, enNoche });
    assert.equal(fs.length, 4);
    const sum = Object.fromEntries(sumarPorArticulo(fs).map(x => [arts.find(a => a.id === x.articuloId).nombre, x.unidades]));
    assert.equal(sum["Ron Negrita 70 cl"], 4); assert.equal(sum["Jägermeister 70 cl"], 2.5);
  });
  ok("mensaje: lo elegido a mano antes en esta fiesta se respeta", () => {
    const fs = cruzarConNoche("2 la buena", { articulos: arts, enNoche, alias: { "la buena": "a7" } });
    assert.equal(fs[0].articuloId, "a7");
  });
  ok("inicial + reposición: se ven por separado y lo anulado no cuenta", () => {
    const E = entradasNoche([{ id: "1", tipo: "entrada", articuloId: "x", cantidad: 10 }, { id: "2", tipo: "entrada", origen: "reposicion", articuloId: "x", cantidad: 3 },
      { id: "3", tipo: "entrada", origen: "reposicion", articuloId: "x", cantidad: 5 }, { id: "4", tipo: "anulacion", anulaId: "3", articuloId: "x" }, { id: "5", tipo: "merma", articuloId: "x", cantidad: 1 }]);
    assert.deepEqual(E.x, { inicial: 10, repuesto: 3, total: 13, devuelto: 0, merma: 1, interno: 0 });
  });
}
console.log(`\n${n} pruebas del catálogo de la noche OK`);
