// ===================== CRM · STOCK · MARCAS Y VARIEDADES =====================
// Entiende nombres escritos a mano o en tarifas: «Brugal» = Ron Brugal Añejo; «extra viejo» = Ron Brugal Extra Viejo;
// «jagger» = Jägermeister; «ballantains» = Ballantine's; «larios» ≠ «larios 12» ≠ «larios rose».
// Regla: un producto es MARCA + VARIEDAD. Marca sola → su variedad normal. Variedad sola → la marca que la tiene
// (solo variedades con nombre propio, marcadas «sola»). Si hay duda real se devuelven opciones: nunca se adivina en silencio.
// Variedades investigadas en las webs de las marcas y tiendas españolas (diciembre de 2026).

const V = (id, n, alias = [], extra = {}) => ({ id, n, alias, ...extra });
// cat: palabra delante del nombre («Ron», «Ginebra»…); gen: etiquetas para unir lo genérico («tequila de fresa», «tónica»)
const B = (id, n, cat, alias, vars, extra = {}) => ({ id, n, cat, alias, vars, fam: "destilado", unidad: "botella", ml: 700, porCaja: 1, cajaDe: 6, ...extra });
const REF = { fam: "refresco", unidad: "botella", ml: 200, porCaja: 1, cajaDe: 24 };
const LATA = { fam: "energetica", unidad: "lata", ml: 250, porCaja: 1, cajaDe: 24 };
const BIRRA = { fam: "cerveza", unidad: "botella", ml: 330, porCaja: 1, cajaDe: 24 };

export const MARCAS = [
  // ---------- RON ----------
  B("brugal", "Brugal", "Ron", ["brugal"], [
    V("anejo", "Añejo", ["anejo"], { normal: true }), V("extraviejo", "Extra Viejo", ["extra viejo", "extraviejo", "xv"], { sola: true }),
    V("1888", "1888", ["1888"], { sola: true }), V("leyenda", "Leyenda", ["leyenda"], { sola: true }),
    V("extradry", "Especial Extra Dry", ["extra dry", "blanco", "especial", "white"]), V("titanium", "Titanium", ["titanium"])]),
  B("barcelo", "Barceló", "Ron", ["barcelo"], [
    V("anejo", "Añejo", ["anejo"], { normal: true }), V("granajeno", "Gran Añejo", ["gran anejo"]), V("imperial", "Imperial", ["imperial"]),
    V("onyx", "Imperial Onyx", ["onyx", "imperial onyx"]), V("dorado", "Dorado", ["dorado"]), V("blanco", "Blanco", ["blanco"]),
    V("organic", "Organic", ["organic", "organico"]), V("cream", "Cream", ["cream", "crema"])]),
  B("negrita", "Negrita", "Ron", ["negrita"], [V("anejo", "Añejo", ["anejo"], { normal: true }), V("blanco", "Blanco", ["blanco"]), V("spiced", "Spiced", ["spiced", "especiado"])]),
  B("santateresa", "Santa Teresa", "Ron", ["santa teresa"], [V("granreserva", "Gran Reserva", ["gran reserva", "reserva"], { normal: true }), V("claro", "Claro", ["claro", "blanco"]), V("1796", "1796", ["1796"], { sola: true })]),
  B("legendario", "Legendario", "Ron", ["legendario"], [V("elixir", "Elixir de Cuba", ["elixir", "elixir de cuba"], { normal: true, sola: true }), V("anejo", "Añejo", ["anejo"]), V("dorado", "Dorado", ["dorado"]), V("blanco", "Blanco", ["blanco"])]),
  B("havana", "Havana Club", "Ron", ["havana club", "havana"], [V("3", "Añejo 3 Años", ["3", "3 anos", "tres"], { normal: true }), V("especial", "Añejo Especial", ["especial"]), V("7", "7 Años", ["7", "7 anos", "siete"]), V("reserva", "Añejo Reserva", ["reserva"])]),
  B("bacardi", "Bacardí", "Ron", ["bacardi"], [V("blanca", "Carta Blanca", ["carta blanca", "blanca", "blanco", "superior"], { normal: true }), V("negra", "Carta Negra", ["carta negra", "negra", "negro"]), V("oro", "Carta Oro", ["oro", "carta oro", "gold"]), V("spiced", "Spiced", ["spiced"]), V("8", "8 Años", ["8", "8 anos"])]),
  B("cacique", "Cacique", "Ron", ["cacique"], [V("anejo", "Añejo", ["anejo"], { normal: true }), V("500", "500", ["500"])]),
  B("matusalem", "Matusalem", "Ron", ["matusalem"], [V("clasico", "Clásico", ["clasico"], { normal: true }), V("platino", "Platino", ["platino", "blanco"]), V("granreserva", "Gran Reserva", ["gran reserva", "15"])]),
  B("captain", "Captain Morgan", "Ron", ["captain morgan", "capitan morgan", "morgan"], [V("spiced", "Spiced Gold", ["spiced", "gold"], { normal: true }), V("black", "Black", ["black"]), V("white", "White", ["white", "blanco"])]),
  B("pampero", "Pampero", "Ron", ["pampero"], [V("especial", "Especial", ["especial"], { normal: true }), V("aniversario", "Aniversario", ["aniversario"], { sola: true })]),
  B("zacapa", "Zacapa", "Ron", ["zacapa"], [V("23", "23", ["23"], { normal: true }), V("xo", "XO", ["xo"])]),
  // ---------- GINEBRA ----------
  B("larios", "Larios", "Ginebra", ["larios"], [V("dry", "", ["dry", "original", "clasica"], { normal: true }), V("12", "12", ["12", "doce", "premium"]), V("rose", "Rosé", ["rose", "rosa", "pink", "fresa"]), V("citrus", "Citrus", ["citrus"])]),
  B("beefeater", "Beefeater", "Ginebra", ["beefeater", "beafeater", "bifiter"], [V("dry", "", ["london", "dry"], { normal: true }), V("pink", "Pink", ["pink", "rosa", "fresa"]), V("24", "24", ["24"]), V("blood", "Blood Orange", ["blood", "naranja"])]),
  B("bombay", "Bombay", "Ginebra", ["bombay"], [V("sapphire", "Sapphire", ["sapphire", "saphire", "zafiro"], { normal: true, sola: true }), V("bramble", "Bramble", ["bramble"], { sola: true }), V("premier", "Premier Cru", ["premier", "cru"])]),
  B("tanqueray", "Tanqueray", "Ginebra", ["tanqueray", "tanquerai"], [V("dry", "", ["london", "dry"], { normal: true }), V("ten", "Ten", ["ten", "10"]), V("sevilla", "Flor de Sevilla", ["sevilla", "flor"]), V("rangpur", "Rangpur", ["rangpur"])]),
  B("puertoindias", "Puerto de Indias", "Ginebra", ["puerto de indias", "puerto indias", "indias", "pdi"], [V("strawberry", "Strawberry", ["strawberry", "fresa", "rosa"], { normal: true }), V("classic", "Classic", ["classic", "clasica"]), V("pureblack", "Pure Black", ["pure black", "black"]), V("blackberry", "Blackberry", ["blackberry", "mora"]), V("lemonberry", "Lemonberry", ["lemonberry"]), V("melon", "Sweet Melon", ["melon"])]),
  B("masters", "Master's", "Ginebra", ["masters", "master"], [V("dry", "", ["london", "dry", "selection"], { normal: true }), V("pink", "Pink", ["pink", "rosa"]), V("green", "Green", ["green", "verde"])]),
  B("seagrams", "Seagram's", "Ginebra", ["seagrams", "seagram"], [V("dry", "", ["dry"], { normal: true })]),
  B("gordons", "Gordon's", "Ginebra", ["gordons", "gordon"], [V("dry", "", ["london", "dry"], { normal: true }), V("pink", "Pink", ["pink", "rosa"])]),
  B("nordes", "Nordés", "Ginebra", ["nordes"], [V("normal", "", [], { normal: true })]),
  B("hendricks", "Hendrick's", "Ginebra", ["hendricks", "hendrick"], [V("normal", "", [], { normal: true })]),
  B("bulldog", "Bulldog", "Ginebra", ["bulldog"], [V("normal", "", [], { normal: true })]),
  B("mg", "MG", "Ginebra", ["gin mg", "ginebra mg"], [V("normal", "", [], { normal: true })]),
  // ---------- WHISKY ----------
  B("ballantines", "Ballantine's", "Whisky", ["ballantines", "ballantine", "ballantains", "valantines", "balantines"], [V("finest", "", ["finest"], { normal: true }), V("7", "7", ["7"]), V("10", "10", ["10"]), V("12", "12", ["12"]), V("brasil", "Brasil", ["brasil"]), V("light", "Light", ["light"])]),
  B("jb", "J&B", "Whisky", ["jb", "j b", "jyb"], [V("rare", "", ["rare"], { normal: true }), V("honey", "Urban Honey", ["honey", "miel"]), V("15", "15", ["15"])]),
  B("cutty", "Cutty Sark", "Whisky", ["cutty sark", "cutty"], [V("original", "", ["original"], { normal: true }), V("prohibition", "Prohibition", ["prohibition"])]),
  B("dyc", "DYC", "Whisky", ["dyc"], [V("normal", "", ["selected"], { normal: true }), V("8", "8 Años", ["8", "8 anos"]), V("malt", "Pure Malt", ["malt", "malta"])]),
  B("dewars", "Dewar's", "Whisky", ["dewars", "dewar"], [V("white", "White Label", ["white label", "white"], { normal: true, sola: true }), V("12", "12", ["12"])]),
  B("johnnie", "Johnnie Walker", "Whisky", ["johnnie walker", "johnny walker", "walker", "jw"], [V("red", "Red Label", ["red label", "red"], { normal: true, sola: true }), V("black", "Black Label", ["black label", "black"], { sola: true }), V("double", "Double Black", ["double black", "double"]), V("gold", "Gold Label", ["gold label", "gold"]), V("blue", "Blue Label", ["blue label", "blue"], { sola: true })]),
  B("jack", "Jack Daniel's", "Whisky", ["jack daniels", "jack daniel", "jack", "daniels"], [V("no7", "", ["old", "no 7", "n 7"], { normal: true }), V("honey", "Honey", ["honey", "miel"]), V("fire", "Fire", ["fire"]), V("apple", "Apple", ["apple", "manzana"]), V("gentleman", "Gentleman Jack", ["gentleman"])]),
  B("jameson", "Jameson", "Whisky", ["jameson", "jamesons"], [V("original", "", ["original"], { normal: true }), V("blackbarrel", "Black Barrel", ["black barrel", "black"])]),
  B("chivas", "Chivas Regal", "Whisky", ["chivas regal", "chivas"], [V("12", "12", ["12"], { normal: true }), V("extra", "Extra", ["extra"]), V("18", "18", ["18"])]),
  B("boldcrew", "Bold Crew", "Whisky", ["bold crew", "bold", "bol"], [V("normal", "", [], { normal: true })]),
  B("fireball", "Fireball", "Whisky", ["fireball", "fire ball"], [V("normal", "", [], { normal: true })]),
  B("whitehorse", "White Horse", "Whisky", ["white horse"], [V("normal", "", [], { normal: true })]),
  B("famousgrouse", "The Famous Grouse", "Whisky", ["famous grouse", "grouse"], [V("normal", "", [], { normal: true })]),
  // ---------- VODKA ----------
  B("absolut", "Absolut", "Vodka", ["absolut", "absolute"], [V("blue", "", ["blue", "azul", "original"], { normal: true }), V("raspberri", "Raspberri", ["raspberri", "raspberry", "frambuesa"]), V("vanilia", "Vanilia", ["vanilia", "vainilla"]), V("citron", "Citron", ["citron", "limon"]), V("mango", "Mango", ["mango"]), V("lime", "Lime", ["lime", "lima"]), V("watermelon", "Watermelon", ["watermelon", "sandia"])]),
  B("smirnoff", "Smirnoff", "Vodka", ["smirnoff", "smirnof", "smirnov"], [V("red", "", ["red", "21", "no 21"], { normal: true }), V("black", "Black", ["black"]), V("raspberry", "Raspberry", ["raspberry", "frambuesa"]), V("ice", "Ice", ["ice"])]),
  B("eristoff", "Eristoff", "Vodka", ["eristoff", "eristof", "eristov"], [V("original", "", ["original", "white"], { normal: true }), V("black", "Black", ["black"]), V("red", "Red", ["red"])]),
  B("greygoose", "Grey Goose", "Vodka", ["grey goose", "gray goose"], [V("normal", "", [], { normal: true })]),
  B("belvedere", "Belvedere", "Vodka", ["belvedere"], [V("normal", "", [], { normal: true })]),
  B("stoli", "Stolichnaya", "Vodka", ["stolichnaya", "stoli"], [V("normal", "", [], { normal: true })]),
  // ---------- TEQUILA ----------
  B("cuervo", "José Cuervo", "Tequila", ["jose cuervo", "cuervo"], [V("especial", "Especial", ["especial", "reposado", "oro", "gold"], { normal: true }), V("silver", "Especial Silver", ["silver", "blanco", "plata"]), V("tradicional", "Tradicional", ["tradicional"])], { gen: ["tequila"] }),
  B("olmeca", "Olmeca", "Tequila", ["olmeca"], [V("blanco", "Blanco", ["blanco", "silver"], { normal: true }), V("gold", "Gold", ["gold", "oro", "reposado"])], { gen: ["tequila"] }),
  B("sierra", "Sierra", "Tequila", ["sierra"], [V("reposado", "Reposado", ["reposado", "gold", "oro"], { normal: true }), V("silver", "Silver", ["silver", "blanco"])], { gen: ["tequila"] }),
  B("maxica", "Maxica", "Crema de tequila", ["maxica", "maxika"], [V("fresa", "Fresa", ["fresa", "strawberry", "rosa"], { normal: true, gen: ["tequila-fresa"] }), V("mango", "Mango", ["mango"]), V("melon", "Melón", ["melon"]), V("chocolate", "Chocolate", ["chocolate"])]),
  B("tequilarose", "Tequila Rose", "", ["tequila rose"], [V("normal", "", [], { normal: true })], { gen: ["tequila-fresa"] }),
  // ---------- LICORES ----------
  B("jager", "Jägermeister", "", ["jagermeister", "jager", "jagger", "jaeger", "jeger", "yager", "yagger", "jagerr"], [V("normal", "", ["original"], { normal: true }), V("manifest", "Manifest", ["manifest"]), V("coldbrew", "Cold Brew", ["cold brew", "coldbrew", "cafe", "coffee"]), V("scharf", "Scharf", ["scharf"])]),
  B("licor43", "Licor 43", "", ["licor 43", "43", "cuarenta y tres"], [V("normal", "", ["original"], { normal: true }), V("chocolate", "Chocolate", ["chocolate"]), V("brulee", "Crème Brûlée", ["brulee"])]),
  B("malibu", "Malibu", "", ["malibu"], [V("normal", "", [], { normal: true })]),
  B("baileys", "Baileys", "", ["baileys", "bailey", "bailys"], [V("normal", "", [], { normal: true })]),
  B("ruavieja", "Ruavieja", "", ["ruavieja", "rua vieja"], [V("hierbas", "Licor de Hierbas", ["hierbas"], { normal: true }), V("cafe", "Licor de Café", ["cafe"]), V("crema", "Crema", ["crema"])]),
  B("zoco", "Zoco", "Pacharán", ["zoco", "pacharan"], [V("normal", "", [], { normal: true })]),
  B("martini", "Martini", "", ["martini"], [V("bianco", "Bianco", ["bianco", "blanco"], { normal: true }), V("rosso", "Rosso", ["rosso", "rojo"]), V("fiero", "Fiero", ["fiero"])]),
  B("cointreau", "Cointreau", "", ["cointreau"], [V("normal", "", [], { normal: true })]),
  B("aperol", "Aperol", "", ["aperol"], [V("normal", "", [], { normal: true })]),
  // ---------- REFRESCOS, ENERGÉTICAS Y CERVEZA ----------
  B("cocacola", "Coca-Cola", "", ["cocacola", "coca cola", "coca", "cola", "cocola"], [V("normal", "", ["original", "clasica"], { normal: true }), V("zero", "Zero", ["zero"]), V("light", "Light", ["light"])], { ...REF, gen: ["cola"] }),
  B("pepsi", "Pepsi", "", ["pepsi"], [V("normal", "", [], { normal: true }), V("max", "Max", ["max", "zero"])], { ...REF, gen: ["cola"] }),
  B("fanta", "Fanta", "", ["fanta"], [V("naranja", "Naranja", ["naranja", "orange"], { gen: ["naranja"] }), V("limon", "Limón", ["limon", "lemon"], { gen: ["limon"] })], REF),
  B("kas", "Kas", "", ["kas"], [V("naranja", "Naranja", ["naranja"], { gen: ["naranja"] }), V("limon", "Limón", ["limon"], { gen: ["limon"] })], REF),
  B("sprite", "Sprite", "", ["sprite", "esprite"], [V("normal", "", [], { normal: true })], { ...REF, gen: ["lima-limon"] }),
  B("seven", "7Up", "", ["7up", "seven up", "sevenup"], [V("normal", "", [], { normal: true })], { ...REF, gen: ["lima-limon"] }),
  B("schweppes", "Schweppes", "", ["schweppes", "schwepps", "swepps", "schwepes"], [V("tonica", "Tónica", ["tonica", "tonic"], { normal: true, gen: ["tonica"] }), V("limon", "Limón", ["limon", "lemon"], { gen: ["limon"] }), V("naranja", "Naranja", ["naranja", "orange"], { gen: ["naranja"] }), V("ginger", "Ginger Ale", ["ginger"], { gen: ["ginger"] }), V("pomelo", "Pomelo", ["pomelo"])], REF),
  B("royalbliss", "Royal Bliss", "", ["royal bliss"], [V("tonica", "Tónica", ["tonica"], { normal: true, gen: ["tonica"] }), V("limon", "Limón", ["limon"], { gen: ["limon"] }), V("ginger", "Ginger Ale", ["ginger"], { gen: ["ginger"] })], REF),
  B("fevertree", "Fever-Tree", "", ["fever tree", "fevertree"], [V("tonica", "Tónica", ["tonica", "tonic"], { normal: true, gen: ["tonica"] }), V("ginger", "Ginger Ale", ["ginger"], { gen: ["ginger"] })], REF),
  B("nestea", "Nestea", "", ["nestea"], [V("normal", "", [], { normal: true })], REF),
  B("aquarius", "Aquarius", "", ["aquarius", "acuarius"], [V("limon", "Limón", ["limon"], { normal: true }), V("naranja", "Naranja", ["naranja"])], REF),
  B("redbull", "Red Bull", "", ["red bull", "redbull", "rebull"], [V("normal", "", ["original"], { normal: true }), V("sugarfree", "Sugarfree", ["sugarfree", "sin azucar", "zero"]), V("edition", "Edition", ["edition", "sabor"])], { ...LATA, gen: ["energetica"] }),
  B("monster", "Monster", "", ["monster"], [V("normal", "", ["original", "verde"], { normal: true }), V("ultra", "Ultra", ["ultra", "blanco"])], { ...LATA, ml: 500, cajaDe: 12, gen: ["energetica"] }),
  B("burn", "Burn", "", ["burn"], [V("normal", "", [], { normal: true })], { ...LATA, gen: ["energetica"] }),
  B("estrellagalicia", "Estrella Galicia", "", ["estrella galicia", "galicia"], [V("normal", "", [], { normal: true }), V("1906", "1906", ["1906"], { sola: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("estrelladamm", "Estrella Damm", "", ["estrella damm", "damm"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("mahou", "Mahou", "", ["mahou"], [V("normal", "", ["cinco estrellas", "5 estrellas"], { normal: true }), V("clasica", "Clásica", ["clasica"])], { ...BIRRA, gen: ["cerveza"] }),
  B("heineken", "Heineken", "", ["heineken", "heiniken"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("alhambra", "Alhambra", "", ["alhambra"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("cruzcampo", "Cruzcampo", "", ["cruzcampo"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("corona", "Coronita", "", ["coronita", "corona"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
  B("amstel", "Amstel", "", ["amstel"], [V("normal", "", [], { normal: true })], { ...BIRRA, gen: ["cerveza"] }),
];

// Genéricos: lo que se escribe sin marca («tequila», «tónica», «hielo»). Se unen con la línea de la tarifa que lleve su etiqueta.
export const GENERICOS = [
  { id: "tequila-fresa", n: "Tequila de fresa", alias: ["tequila rosa", "tequila fresa", "tequila de fresa", "crema de tequila", "crema tequila", "tequila rosado"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "tequila", n: "Tequila", alias: ["tequila", "tequilas"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "cat:ron", n: "Ron", alias: ["ron"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "cat:ginebra", n: "Ginebra", alias: ["ginebra", "gin"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "cat:whisky", n: "Whisky", alias: ["whisky", "whiskey", "wisky", "guisqui"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "cat:vodka", n: "Vodka", alias: ["vodka", "vozka"], fam: "destilado", unidad: "botella", ml: 700, cajaDe: 6 },
  { id: "tonica", n: "Tónica", alias: ["tonica", "tonicas", "tonic"], fam: "refresco", unidad: "botella", ml: 200, cajaDe: 24 },
  { id: "limon", n: "Refresco de limón", alias: ["limon", "limones"], fam: "refresco", unidad: "botella", ml: 200, cajaDe: 24 },
  { id: "naranja", n: "Refresco de naranja", alias: ["naranja", "naranjas"], fam: "refresco", unidad: "botella", ml: 200, cajaDe: 24 },
  { id: "lima-limon", n: "Lima-limón", alias: ["lima limon"], fam: "refresco", unidad: "botella", ml: 200, cajaDe: 24 },
  { id: "ginger", n: "Ginger ale", alias: ["ginger ale", "ginger"], fam: "refresco", unidad: "botella", ml: 200, cajaDe: 24 },
  { id: "energetica", n: "Bebida energética", alias: ["energetica", "energeticas"], fam: "energetica", unidad: "lata", ml: 250, cajaDe: 24 },
  { id: "cerveza", n: "Cerveza", alias: ["cerveza", "cervezas", "birra", "tercio", "tercios", "botellin"], fam: "cerveza", unidad: "botella", ml: 330, cajaDe: 24 },
  { id: "agua", n: "Agua", alias: ["agua", "aguas"], fam: "agua", unidad: "botella", ml: 500, cajaDe: 24 },
  { id: "hielo", n: "Hielo (saco)", alias: ["hielo", "hielos"], fam: "otros", unidad: "unidad", ml: null, cajaDe: 1 },
  { id: "vasos", n: "Vasos", alias: ["vaso", "vasos"], fam: "vaso", unidad: "unidad", ml: null, cajaDe: 1 },
];

/* ---------- Limpieza de texto ---------- */
// Palabras que no dicen qué producto es (tamaños, envases, relleno) y palabras de categoría (se usan solo para lo genérico)
const RELLENO = new Set(["botella", "botellas", "bot", "bt", "bts", "btl", "ud", "uds", "un", "unidad", "unidades", "de", "del", "la", "el", "los", "las", "y", "e", "x", "con", "sin",
  "cl", "ml", "l", "lt", "litro", "litros", "cc", "caja", "cajas", "cj", "pack", "packs", "paquete", "saco", "sacos", "bolsa", "bolsas", "lata", "latas", "pet", "vidrio", "cristal",
  "retornable", "ret", "vr", "nr", "anos", "ano", "a", "por", "precio", "eur", "euros", "pvp", "neto", "iva", "incl", "incluido", "total", "ref", "cod"]);
const CATEGORIA = new Set(["ron", "rum", "rhum", "ginebra", "gin", "whisky", "whiskey", "wisky", "guisqui", "vodka", "tequila", "licor", "crema", "brandy", "cognac", "refresco", "refrescos",
  "cerveza", "energetica", "bebida", "scotch", "bourbon", "blended", "london", "dry"]);

export function normalizar(t) {
  return String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[&'’´`.\-]/g, "")                                          // j&b → jb, ballantine's → ballantines, coca-cola → cocacola
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:cl|ml|l|lt|litros?|cc)\b/g, " ")      // 70cl, 1 l, 1,5l
    .replace(/\b0[.,]\d+\b/g, " ").replace(/\b1\/[2-5]\b/g, " ")           // 0,7 · 1/3
    .replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
}
const tokens = (t) => normalizar(t).split(" ").filter(Boolean);
// Esqueleto de consonantes: «ballantains» y «ballantines» → «blntns»; «jagger» y «jager» → «jgr»
const esqueleto = (w) => w.replace(/h/g, "").replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// ¿La palabra escrita w es la palabra a del diccionario? exacta (1), con falta (0,8) o no (0)
export function parecida(w, a) {
  if (w === a) return 1;
  if (/\d/.test(w) || /\d/.test(a)) return 0;
  if (a.length >= 5 && w.length >= 4 && lev(w, a) <= (a.length >= 8 ? 2 : 1)) return 0.8;
  const ew = esqueleto(w), ea = esqueleto(a);
  if (ea.length >= 3 && ew === ea && w[0] === a[0] && Math.abs(w.length - a.length) <= 2 && lev(w, a) <= Math.ceil(a.length / 3)) return 0.8;
  return 0;
}
// ¿Están todas las palabras del alias en el texto? → { usadas: índices, calidad }
function casa(toks, alias, usadas = new Set()) {
  const as = alias.split(" ");
  const idx = [];
  let calidad = 1;
  for (const a of as) {
    let mejor = -1, q = 0;
    toks.forEach((w, i) => { if (usadas.has(i) || idx.includes(i)) return; const p = parecida(w, a); if (p > q) { q = p; mejor = i; } });
    if (mejor < 0) {
      // «cocacola» escrito junto también casa con «coca cola»
      const junto = toks.findIndex((w, i) => !usadas.has(i) && w === as.join(""));
      if (junto >= 0) return { usadas: [junto], calidad: 1, largo: alias.length };
      return null;
    }
    idx.push(mejor); calidad = Math.min(calidad, q);
  }
  return { usadas: idx, calidad, largo: alias.length };
}

/* ---------- Productos ---------- */
const nombreDe = (m, v) => [m.cat, m.n, v?.n].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
function producto(m, v) {
  return { id: `${m.id}:${v.id}`, marca: m.id, variante: v.id, nombre: nombreDe(m, v), familia: m.fam, unidad: m.unidad, ml: m.ml, cajaDe: m.cajaDe,
    gen: [...(m.gen || []), ...(v.gen || []), ...(m.cat ? [`cat:${normalizar(m.cat)}`] : [])] };
}
function generico(g) { return { id: `gen:${g.id}`, marca: null, variante: null, nombre: g.n, familia: g.fam, unidad: g.unidad, ml: g.ml, cajaDe: g.cajaDe, gen: [g.id], generico: true }; }

// Todos los productos del diccionario (para el buscador al elegir a mano)
export const PRODUCTOS = MARCAS.flatMap(m => m.vars.map(v => producto(m, v)));
export const productoPorId = (id) => {
  if (!id) return null;
  if (id.startsWith("gen:")) { const g = GENERICOS.find(x => `gen:${x.id}` === id); return g ? generico(g) : null; }
  return PRODUCTOS.find(p => p.id === id) || null;
};

/* ---------- Reconocer un nombre ---------- */
// → { producto | null, confianza: "alta" | "media" | "duda" | "nueva", opciones: [producto], sobran: [palabras sin entender] }
export function reconocer(texto) {
  const toks = tokens(texto).filter(w => !RELLENO.has(w));
  if (!toks.length) return { producto: null, confianza: "nueva", opciones: [], sobran: [] };
  const sinCat = toks.filter(w => !CATEGORIA.has(w));
  // 1) Marca: el alias más largo que case (con o sin falta de ortografía)
  let mejor = null;
  for (const m of MARCAS) for (const al of m.alias) {
    const c = casa(toks, al);
    if (c && (!mejor || c.largo * c.calidad > mejor.c.largo * mejor.c.calidad)) mejor = { m, c };
  }
  // Una marca de una sola palabra corta («bol», «43», «jb») solo vale escrita tal cual
  if (mejor && mejor.c.calidad < 1 && mejor.c.largo < 4) mejor = null;
  if (mejor) {
    const { m, c } = mejor;
    const usadas = new Set(c.usadas);
    // 2) Variedad: la de alias más largo entre las palabras que quedan
    let vm = null;
    for (const v of m.vars) for (const al of v.alias) {
      const cv = casa(toks, al, usadas);
      if (cv && cv.calidad === 1 && (!vm || cv.largo > vm.cv.largo)) vm = { v, cv };
    }
    vm?.cv.usadas.forEach(i => usadas.add(i));
    const sobran = toks.filter((w, i) => !usadas.has(i) && !CATEGORIA.has(w) && !/^\d+$/.test(w));
    const sobranNum = toks.filter((w, i) => !usadas.has(i) && /^\d+$/.test(w));
    const normal = m.vars.find(v => v.normal);
    if (vm) return { producto: producto(m, vm.v), confianza: c.calidad === 1 && !sobran.length ? "alta" : "media", opciones: [], sobran };
    if (normal && !sobranNum.length) return { producto: producto(m, normal), confianza: c.calidad === 1 && !sobran.length ? "alta" : "media", opciones: m.vars.filter(v => v !== normal).map(v => producto(m, v)), sobran };
    // Marca sin variedad normal («fanta») o con un número que no es de ninguna variedad: que elija
    return { producto: null, confianza: "duda", opciones: m.vars.map(v => producto(m, v)), sobran };
  }
  // 3) Variedad con nombre propio escrita sin la marca: «extra viejo», «white label», «1888»
  const solas = [];
  for (const m of MARCAS) for (const v of m.vars) if (v.sola) for (const al of v.alias) {
    const c = casa(sinCat.length ? sinCat : toks, al);
    if (c && c.calidad === 1 && al.length >= 3) solas.push({ p: producto(m, v), largo: c.largo });
  }
  if (solas.length) {
    const top = Math.max(...solas.map(s => s.largo));
    const ps = [...new Map(solas.filter(s => s.largo === top).map(s => [s.p.id, s.p])).values()];
    if (ps.length === 1) return { producto: ps[0], confianza: "alta", opciones: [], sobran: [] };
    return { producto: null, confianza: "duda", opciones: ps, sobran: [] };
  }
  // 4) Genérico: «tequila rosa», «tónica», «hielo»
  let g = null;
  for (const x of GENERICOS) for (const al of x.alias) { const c = casa(toks, al); if (c && c.calidad === 1 && (!g || c.largo > g.largo)) g = { x, largo: c.largo }; }
  if (g) return { producto: generico(g.x), confianza: "media", opciones: [], sobran: [] };
  return { producto: null, confianza: "nueva", opciones: [], sobran: toks };
}

// Nombre bonito para un producto que no está en el diccionario: «hielo picado» → «Hielo Picado»
export const nombreLibre = (texto) => String(texto || "").replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).slice(0, 80);

// Buscador para elegir a mano (por palabras, sin acentos)
export function buscarProductos(q, extra = []) {
  const ws = tokens(q);
  const todos = [...extra, ...PRODUCTOS, ...GENERICOS.map(generico)];
  if (!ws.length) return todos.slice(0, 30);
  return todos.filter(p => { const n = normalizar(p.nombre); return ws.every(w => n.includes(w) || n.split(" ").some(x => parecida(w, x) > 0)); }).slice(0, 30);
}
