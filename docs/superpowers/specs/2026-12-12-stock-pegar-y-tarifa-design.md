# Stock: pegar el stock inicial e importar la tarifa de la fiesta

## Para qué
En fiestas donde la bebida la pone la sala y **no hay albarán de compra**, al organizador le pasan por mensaje lo que hay
al empezar («9 eristoff, 15 jagger, 7 extra viejo…») y, por otro lado, la tarifa de precios de esa fiesta (PDF o Excel).
Hoy tendría que apuntar cada botella a mano y poner cada precio a mano. Queremos pegar el mensaje tal cual, subir la
tarifa y que la app lo una sola, para que al cerrar salga lo consumido y su coste, y pase a Gastos como ya hace.

Las fiestas con albarán completo siguen igual (Subir factura).

## Objetivos
- Botón **«Pegar stock inicial»**: interpreta un texto libre (una línea o coma por producto) y crea las entradas de stock
  de la fiesta, sin precio.
- Botón **«Importar precios»**: lee la tarifa de la fiesta (PDF con texto, Excel .xlsx, CSV o columnas copiadas de Excel)
  y pone precio a los productos de esa fiesta.
- Unión **inteligente** de nombres: «Brugal» = Ron Brugal Añejo; «extra viejo» = Ron Brugal Extra Viejo; «jagger» =
  Jägermeister; «ballantains» = Ballantine's. Marca sin variedad = la variedad normal; variedad sin marca = la marca que la
  tiene. Si hay duda real, **pregunta**; nunca adivina en silencio.
- Da igual el orden: primero el stock o primero la tarifa.
- Aviso en el resumen de los productos que quedan sin precio, con forma de ponerlo a mano.

## No objetivos
- Nada de catálogo compartido entre fiestas: cada fiesta tiene sus marcas y sus precios. Una tarifa nunca cambia el coste
  de otra fiesta.
- Sin inteligencia artificial (opción A elegida): sin claves de pago ni datos fuera. Se puede añadir más adelante para lo
  que el lector propio no entienda.
- No lee fotos ni PDF escaneados.
- No cambia el flujo de albaranes ni las cuentas de «Lo consumido» más allá de dónde sale el precio.

## Antiobjetivos (sería un fracaso aunque funcione)
- Que «Brugal» y «extra viejo» acaben en el mismo producto, o «larios» en Larios 12.
- Que se apunte una cantidad o un precio sin que el usuario lo haya visto en la pantalla de revisión.
- Que el precio de una fiesta aparezca en otra.

## Enfoques considerados
- **A. Lector propio con diccionario de marcas (elegido).** Funciona ya, gratis, sin datos fuera. Límite: nombres que no
  están en el diccionario o productos muy parecidos → pregunta al usuario.
- B. Inteligencia artificial (Claude): lee cualquier tarifa y fotos, pero requiere clave de pago, datos a un tercero,
  aviso legal y más días de montaje.
- C. A + B para lo que A no entienda: lo más completo; queda como posible ampliación.

## Cómo se ve
**Catálogo de la noche** (vista nueva de Stock en modo «La pone la sala»): lo pegado forma la lista de productos de esa fiesta.
El precio de cada uno se pone de tres formas: a mano uno a uno (tocando el precio), pegando precios (columnas de Excel o «Brugal 13,20»)
o importando la tarifa (PDF, Excel o CSV). En el propio mensaje del stock también vale «9 eristoff a 11,50».

Stock › Entradas (y acceso desde el resumen en modo «La pone la sala»):
```
[ 📋 Pegar stock inicial ]   Lo que hay al empezar (mensaje)
[ 📄 Importar precios ]       Tarifa de esta fiesta (PDF, Excel o CSV)
```
1. **Pegar stock inicial** → caja de texto → «Leer» → lista de revisión: cantidad · producto entendido · seguridad
   (verde segura / ámbar «¿es esto?» / rojo «no lo conozco, elige o créalo»). Las cajas muestran «4 cajas × 24 = 96
   latas» con las unidades por caja editables. «Apuntar N productos» crea las entradas.
2. **Importar precios** → archivo o pegar columnas → «¿Los precios llevan IVA?» → lista de revisión: línea de la tarifa ·
   precio · producto de la fiesta al que se une (o «no está en el stock», que se ignora o se añade con cantidad 0).
   «Guardar precios».
3. Resumen: «3 productos sin precio · Poner precio».

## Reglas
- **Producto = marca + variedad.** Diccionario en el código (`marcas.js`): por marca, su familia (ron, ginebra, whisky,
  vodka, tequila, licor, refresco…), palabras de categoría, variedades con sus alias y cuál es la normal.
- Limpieza de nombres: minúsculas, sin acentos, sin tamaños (70cl, 1L, 0,7), sin palabras de relleno (botella, bot,
  ud) ni de categoría (ron, ginebra, gin, whisky, vodka…) para comparar.
- Faltas de ortografía: tolerancia por parecido de letras en palabras de 4 o más letras, y alias conocidos (jagger, jager,
  ballantains, jb, dyc…).
- Marca sola → variedad normal. Variedad sola → la marca que la tiene (si la tienen varias marcas → pregunta).
- Con tarifa cargada, la unión se hace **solo contra las líneas de esa tarifa** y de esa fiesta.
- Lo que el usuario elija a mano se recuerda **solo en esa fiesta**.
- Cantidades: «9 eristoff», «eristoff 9», «eristoff: 9», «6,5 ballantines», «4 cajas de red bull». Cajas → unidades con
  las unidades por caja propuestas por el diccionario y confirmadas por el usuario. «sacos de hielo» → Hielo (otros).
- Precio: el de la fiesta > el del albarán de la fiesta > ninguno («sin precio»). En modo sala ya no se usa el precio
  guardado en el artículo, para que no se cuele el de otra fiesta.
- IVA: se guarda el precio sin IVA; si la tarifa viene con IVA se descuenta con el IVA de la familia (21 % destilados,
  10 % refrescos y agua…), como ya hace «Lo consumido».

## Datos
- Los productos siguen guardándose como artículos (los necesita el recuento), con nombre limpio («Ron Brugal Extra Viejo
  70 cl»). Si ya existe uno con el mismo nombre se reutiliza, sin tocar ni usar su precio.
- Stock inicial = movimientos de entrada de la fiesta, sin precio (como una entrada a mano).
- Precios y elecciones de la fiesta en los ajustes del evento, junto al modo sala:
  `stock.sala[eventoId].precios = { articuloId: { precio, ref, linea } }` y `stock.sala[eventoId].alias = { texto: articuloId }`.
  Sin migración de base de datos.

## Marcas investigadas (mínimo del diccionario)
Ron: Brugal (Añejo normal, Extra Viejo, 1888, Leyenda, Blanco/Especial Extra Dry, Titanium), Barceló (Añejo normal, Gran
Añejo, Imperial, Dorado, Blanco, Organic, Cream), Negrita (normal, Blanco, Spiced), Santa Teresa (Gran Reserva normal,
Claro, 1796), Legendario (Elixir de Cuba normal, Añejo, Dorado), Havana Club, Bacardí, Cacique, Matusalem, Captain Morgan.
Ginebra: Larios (normal, 12, Rosé, Citrus), Beefeater (normal, Pink), Bombay (Sapphire normal, Bramble), Tanqueray,
Puerto de Indias (Strawberry, Classic, Pure Black, Blackberry…), Master's (London Dry normal, Pink, Green), Seagram's,
Gordon's, Nordés, Hendrick's.
Whisky: Ballantine's, J&B, Cutty Sark, DYC, Dewar's (White Label), Johnnie Walker (Red, Black), Jack Daniel's (Old No. 7
normal, Honey, Fire, Apple), Jameson, Bold Crew, Fireball, Chivas.
Vodka: Absolut, Smirnoff, Eristoff, Grey Goose. Tequila: José Cuervo, Maxica (cremas de sabores), Tequila Rose.
Licores: Jägermeister (normal, Manifest, Cold Brew, Scharf), Licor 43, Malibu, Baileys.
Mezcla y otros: Red Bull, Coca-Cola, Fanta Naranja/Limón, Sprite, Schweppes Tónica/Limón, agua, hielo.

## Pruebas
- `marcas.test.mjs` con la lista real del 12/12 como caso: cada línea → producto esperado; «Brugal» ≠ «extra viejo»;
  «larios» ≠ «larios 12» ≠ «larios rose»; cajas → unidades; desconocidos → pregunta.
- Lector de tarifa con CSV, columnas pegadas y un .xlsx de ejemplo.
- Prueba en tamaño iPhone de las dos pantallas.

## Para quien lo construya
Diseño de las pantallas dentro del estilo del CRM (Sheet, Inter, variables de color, botones ≥ 44 px). Lectura de .xlsx con
`fflate` (ya instalado) sin librerías nuevas. Detección de columnas de la tarifa (nombre, precio, referencia) por contenido.
