# Facturación · fase 1: trimestre, gastos, Google Drive y gestoría

Estado: aprobado el 28/12/2026, con impuestos rellenos, datos de los eventos para la gestoría y presupuestos.

## Para qué
Facturación debe acabar siendo un programa de gestión completo dentro de TIXFAST. Holded es solo la referencia de lo que se
espera; no hay que conectarse a él ni traer sus datos. Esta primera fase responde a tres preguntas:
**cuánto llevamos facturado y gastado, cuánto habrá que pagar este trimestre y si está todo listo para la gestoría.**

La plataforma ya tiene facturas emitidas con numeración bloqueada, gastos con archivo, contactos, facturas que se repiten,
resumen de IVA y ZIP trimestral. Se amplía ese módulo; no se crea otro.

| Fase | Contenido |
|---|---|
| **1 (este documento)** | Trimestre, gastos, presupuestos, impuestos rellenos, Google Drive, revisión y paquete para la gestoría |
| 2 | Factura exprés, proformas, envío por correo desde la app |
| 3 | Envío a la AEAT (VERI*FACTU) con certificado |
| 4 | Tesorería y banco |
| 5 | Contabilidad |

## Objetivos
- Sumas exactas, al céntimo, de las facturas emitidas y de gastos.
- Estimación de cada modelo: 303, 130 (autónomos), 202 (sociedades), 111 y 115.
- Cada cifra se puede abrir para ver las facturas que la forman.
- Copia automática en el Google Drive del usuario, conservando siempre el original en TIXFAST.
- Lista de lo que falta antes de enviar el trimestre a la gestoría.

## No objetivos
- Sumar las ventas de los eventos en la pantalla **Trimestre**: ahí solo cuentan las facturas (decidido por el usuario). Sí entran,
  en línea aparte, en **Impuestos** y en el paquete de la gestoría.
- Presentar modelos en la AEAT desde la app: los revisa y presenta la persona o su gestoría.
- Contabilidad, banco y envío a VERI*FACTU: fases posteriores.
- Leer fotos o PDF escaneados. Se sigue leyendo solo el PDF con texto.
- Prorrata, recargo de equivalencia, criterio de caja, módulos, IVA mensual (SII), IGIC e IPSI.

## Antiobjetivos (sería un fracaso aunque funcione)
- Que una estimación parezca una declaración definitiva.
- Que un gasto cuente dos veces, o que falten facturas en la suma sin avisar.
- Que un fallo de Google Drive impida guardar una factura o la pierda.
- Que haga falta saber de impuestos para entender la pantalla.

## Enfoques considerados
**Alcance global**
- **A. Por fases, empezando por impuestos y gastos (elegido por el usuario).** Cada parte se usa en cuanto está terminada.
- B. Todo de una vez: un solo cambio, pero mucho más tarde y con los errores juntos.
- C. Conectar con un programa externo: rápido, pero no sería una herramienta propia.

**Qué suma el trimestre**
- A. Facturas más ventas y gastos de los eventos: más completo, con riesgo de duplicar.
- **B. Solo facturas (elegido por el usuario).**

**Google Drive** (decisión técnica propuesta)
- **Conexión desde el servidor (propuesta).** Copia aunque se cierre la app y reintenta los fallos.
- Conexión desde el navegador: menos piezas, pero el permiso caduca pronto y no puede reintentar en segundo plano.

## Cómo se ve
Pestañas: **Trimestre · Ventas · Presupuestos · Gastos · Impuestos · Contactos · Ajustes**. «Trimestre» sustituye a «Resumen» y «Ajustes» reúne
los datos fiscales, los impuestos y Google Drive.

```
[2027 v]  [1T] 2T  3T  4T  Año          [Preparar para la gestoría]

                Ingresos        Gastos
Base            40.000,00 €     22.000,00 €
IVA              8.400,00 €      4.300,00 €

Estimación a pagar
  IVA · modelo 303                4.100,00 €   hasta el 20 abr  >
  IRPF propio · modelo 130        1.840,00 €   hasta el 20 abr  >
  Retenciones · modelos 111 y 115   450,00 €   hasta el 20 abr  >
Reserva para Hacienda             6.390,00 €

Revisión: 3 cosas por completar  >
Solo incluye facturas. Las ventas de los eventos sin factura no están sumadas.
```
Debajo siguen, como hoy, las facturas vencidas, los borradores y las facturas que se repiten.

- Al tocar un modelo se abre su cálculo paso a paso y las facturas incluidas.
- «Año» muestra la suma de los cuatro trimestres y el estado de cada uno, sin una cifra única a pagar.
- Los importes a favor se muestran como «A compensar», en verde, y no restan de la reserva de otros modelos.
- En el trimestre en curso se indica «con lo registrado hasta hoy».

## Reglas de cálculo
Viven en funciones puras con pruebas (`fac/impuestos.js`) y los porcentajes, topes y plazos en una tabla por año
(`fac/reglasFiscales.js`). Se trabaja en céntimos enteros. Un año sin reglas no se estima con las de otro: la pantalla lo avisa.

**Qué entra y en qué trimestre**
- Emitidas: todas salvo borradores, estén cobradas o no. Las rectificativas suman con su signo.
- Recibidas: todas, estén pagadas o no.
- Emitidas: manda la fecha de operación si existe; si no, la de la factura.
- Gastos: manda la fecha de la factura, salvo que se indique «Declarar en otro trimestre», que solo puede ser posterior.
- Una sola función decide el trimestre y la usan los cálculos, los libros, el ZIP y Drive.

**303 (IVA)** = IVA repercutido − IVA soportado deducible − IVA a compensar de trimestres anteriores.
- El IVA se suma por tipo, con las cuotas guardadas en cada factura.
- Si sale negativo, pasa al trimestre siguiente. En el 4T se avisa de que se puede pedir la devolución.
- Compras a empresas de otros países de la UE o con inversión del sujeto pasivo (por ejemplo, publicidad facturada desde Irlanda):
  el IVA al 21 % se suma en repercutido y en soportado. Si son de la UE, la revisión recuerda el modelo 349.

**130 (solo autónomos en estimación directa)**, con datos acumulados desde el 1 de enero:
1. Rendimiento = ingresos sin IVA − gastos deducibles. El IVA que no se puede deducir cuenta como gasto en la misma proporción deducible.
2. En estimación directa simplificada se resta el 5 % de gastos de difícil justificación, con tope de 2.000 € al año.
3. Se aplica el 20 %. Desde 2027, el 19 % si la cifra de negocios de la última renta presentada es inferior a 250.000 €. Si es negativo, 0 €.
4. Se restan las retenciones soportadas y los modelos 130 anteriores del año. El resultado nunca baja de 0 €.
- Ajuste «No presento el modelo 130», para quien esté exento. La app informa de los dos casos habituales (al menos el 70 % de los
  ingresos con retención, y la exención de 2027 por debajo de 85.000 € con renta a devolver), pero no lo decide sola.

**202 (solo sociedades)**: 18 % de la cuota del último Impuesto sobre Sociedades, menos deducciones y retenciones. El usuario
introduce esa base una vez al año. Se paga en abril, octubre y diciembre: aparece en 1T, 3T y 4T con su propio plazo. Quien
calcule el pago sobre los beneficios del año marca «Lo calcula mi gestoría» y escribe el importe.

**111 y 115**: retenciones practicadas en gastos. Alquiler de local va al 115 y el resto al 111; se propone por la categoría
y se puede cambiar. Las retenciones de nóminas se escriben a mano en cada trimestre.

**Plazos**: día 20 de abril, julio y octubre. Para el 4T, 20 de enero (111 y 115) y 30 de enero (303 y 130). El 202, día 20 de
abril, octubre y diciembre. Si cae en fin de semana, pasa al lunes; los festivos no se calculan.

**Otros importes del trimestre** (opcional, a cero): ingresos, gastos, IVA, retenciones y pagos que no están en TIXFAST. Sirve
para empezar con un IVA a compensar de trimestres anteriores o a mitad de año. Se muestran siempre como línea aparte.

**«Marcar como presentado»**: guarda el importe real de cada modelo y una copia del cálculo. Esos importes reales son los que
usan los trimestres siguientes. Después, añadir, cambiar o borrar una factura de ese trimestre pide confirmación, y la
pantalla avisa si las sumas ya no coinciden. No lo bloquea: puede hacer falta una complementaria.

## Gastos
El formulario actual gana, sin alargar lo habitual:
- **Documento:** factura, ticket sin NIF, o recibo sin IVA (cuota de autónomos, nóminas, seguros). Ticket: el IVA no se deduce.
- **Deducible:** «Todo» (por defecto), «IVA al 50 %», «Nada» u «Otro», con porcentajes separados para IVA e IRPF.
- **Más opciones** (plegado): proveedor extranjero, trimestre en que se declara y modelo de la retención.
- **Cuota de IVA corregible** hasta 1 € por tipo, para que coincida con la factura del proveedor cuando redondea distinto.
- **Duplicados:** aviso antes de guardar si coincide el NIF y el número, o si el archivo es idéntico. Se puede continuar.
- **Categorías nuevas:** «Cuota de autónomos» y «Nóminas y Seguridad Social».
- Borrar un gasto pide confirmación; hoy se borra directamente.
- Las fotos se reducen antes de subir, como ya se hace en los gastos de los eventos.

Los gastos existentes quedan como «factura», deducibles al 100 % y nacionales: sus cifras no cambian.

## Presupuestos
- Cliente, conceptos, IVA, validez (30 días por defecto) y notas, con el mismo editor y plantillas de PDF que las facturas.
- Numeración propia (`P2027-0001`), que no interviene en la de las facturas. No es una factura ni entra en ninguna suma ni en la huella.
- Estados: borrador, enviado, aceptado, rechazado y facturado; «caducado» se deduce de la fecha.
- Se comparte el PDF, o se abre WhatsApp o el correo con el mensaje escrito.
- **«Pasar a factura»** crea un borrador de factura con sus datos y los enlaza. Un presupuesto no se factura dos veces, salvo que
  se borre ese borrador.
- Se puede duplicar, cambiar y borrar mientras no esté facturado.

## Impuestos
Cada modelo (303, 130 o 202, 111 y 115) se muestra relleno, casilla por casilla, con su plazo, su estado (falta algo, listo para
revisar, presentado) y las facturas o eventos de los que sale cada casilla. Acciones: descargar PDF y marcar como presentado.
- Parte del mismo cálculo que Trimestre y le suma los **eventos** del periodo: ventas cobradas (con el IVA de Ajustes › Comisiones e
  IVA) y gastos con factura. Se muestran como línea propia, con cada evento desglosado.
- **Sin contar dos veces:** cada evento se confirma como «Sumar», «Ya está en facturas» o «Sumar en parte». Por defecto, «Por revisar»:
  mientras quede alguno, el modelo no aparece como «Listo para revisar».
- La fecha del evento decide su trimestre.
- Por ello Trimestre e Impuestos pueden dar importes distintos: ambas pantallas lo explican y muestran la diferencia.
- Se propone el número de casilla; la gestoría debe confirmarlo antes del primer uso real.
- **Segunda entrega:** fichero para importar en la web de la AEAT, con sus diseños de registro oficiales, y resúmenes anuales 390, 190,
  180 y 347. No se construye el fichero sin tener delante el formato oficial.

## Google Drive
1. Ajustes › **«Conecta con tu Google Drive»** abre la página de Google, se acepta y se vuelve a TIXFAST.
2. Se crea `TIXFAST Facturas / 2027 / T1 / Ingresos` y `Gastos`.
3. Al emitir una factura o guardar un gasto con archivo, se copia sola. Cada factura muestra «En Drive», «Pendiente» o «Error».
4. «Copiar lo que ya tengo» sube lo anterior.

**Reglas**
- Primero se guarda en TIXFAST y después se copia. Si Google falla, se reintenta cada 15 minutos durante 24 horas y luego se
  ofrece «Reintentar».
- Una factura tiene un solo archivo en Drive aunque se reintente. Si cambia el archivo o el trimestre, se actualiza o se mueve.
- Al borrar un gasto, su copia va a la papelera de Drive.
- Si el usuario borra en Drive la copia o la carpeta, se vuelve a crear en la siguiente copia.
- Si caduca el permiso, se muestra «Vuelve a conectar» y no se pierde nada.
- «Desconectar» retira el permiso y conserva los archivos que ya están en Drive.

**Seguridad**
- Permiso `drive.file`: TIXFAST solo ve lo que ella misma crea.
- El permiso se guarda cifrado y solo lo lee el servidor; el navegador solo recibe el correo conectado y el estado.
- La vuelta de Google lleva un código de un solo uso, ligado a la cuenta y con caducidad de 10 minutos.
- El servidor comprueba que la factura pertenece a quien la copia.

**Requisito previo del propietario de TIXFAST (una vez):** crear el proyecto en Google Cloud, activar Drive, publicar la
aplicación en modo producción (en pruebas, Google desconecta cada 7 días) y guardar las claves en Supabase. Se entregarán los
pasos. Mientras falten las claves, el botón no aparece y el resto funciona.

## Revisión y paquete para la gestoría
**Revisión**, cada punto con acceso directo a la factura:
- Por corregir: gasto sin archivo, sin número o sin NIF; NIF no válido; posible duplicado; salto en la numeración.
- Para comprobar: borradores con fecha del trimestre, emitidas sin IVA, compras de la UE (349), emitidas sin PDF guardado.

Los avisos no impiden preparar el paquete.

**Eventos en el paquete:** carpeta `Eventos` con las ventas por tipo y los gastos de cada evento, sus fotos y su decisión de cómputo.
Sus totales van separados. Un gasto con el mismo importe y fecha cercana a una factura de gasto sale como posible duplicado.

**Paquete ZIP** (amplía el actual): facturas por mes, libros de emitidas y recibidas en CSV con los datos nuevos, resumen en PDF
con el cálculo de cada modelo y lista de avisos pendientes. Si un archivo no se puede descargar, se indica en esa lista; hoy se omite
en silencio. Después ofrece compartir el ZIP o abrir un correo a la gestoría ya escrito, cuya dirección se guarda en Ajustes.

## Correcciones previas
Van primero y se pueden publicar por separado, a ser posible antes de emitir la primera factura de 2027.
1. **Huella y QR:** el registro usa el total con el IRPF ya restado. Debe usar base + IVA. Se corrige `fac_emitir` y el importe del QR.
   Las facturas ya emitidas no se modifican. El total a cobrar del PDF no cambia.
2. **Carga completa:** la app pide todas las facturas de una vez y Supabase suele limitar cada respuesta a 1.000 filas, así que con más
   facturas las sumas podrían quedarse cortas. Se cargará por páginas hasta el final; si falla una, no se muestran totales parciales.

## Datos
- `ticket_fac_facturas`: documento, régimen, porcentaje deducible de IVA y de IRPF, modelo de retención, fecha de declaración, huella
  del archivo. En facturas emitidas siguen bloqueados por el control actual de cambios.
- `ticket_fac_emisor`: régimen de estimación, tipo del 130, exención del 130, base y modalidad del 202, correo de la gestoría.
- `ticket_fac_trimestres` (cuenta + año + trimestre): otros importes, retenciones de nóminas, resultados presentados y copia del cálculo.
- `ticket_fac_presupuestos`: presupuestos, con su contador propio y enlace a la factura creada.
- `ticket_fac_eventos` (cuenta + evento): si se suma, en qué parte, o si ya está en facturas.
- `ticket_fac_drive` y `ticket_fac_drive_archivos`: conexión y estado de cada copia. Sin acceso directo desde el navegador.
- Función de servidor `drive`, con conexión, vuelta de Google, copia, reintentos y desconexión.
- Cada cuenta solo accede a lo suyo (RLS). Mantiene el permiso de plan de Facturación.

## Privacidad
`public/legal.html` añade Google Drive como integración opcional: qué se copia, para qué y cómo se desconecta, y el compromiso
de uso limitado que exige Google.

## Orden de entrega
1. Correcciones previas.
2. Datos nuevos y formulario de gastos.
3. Cálculo y pantalla Trimestre.
4. Presupuestos.
5. Impuestos con eventos.
6. Revisión y paquete para la gestoría.
7. Google Drive.
8. Fichero para la AEAT y resúmenes anuales, cuando se disponga de los formatos oficiales.

## Cómo se da por bueno
- Pruebas de cada modelo con casos resueltos a mano: autónomo y sociedad, IVA negativo entre trimestres, rectificativas,
  deducción parcial, compra de la UE, cambio del 20 % al 19 % y plazos en fin de semana.
- La suma de las facturas abiertas en un detalle coincide siempre con su cifra.
- Prueba con más de 1.000 facturas.
- Migraciones probadas en una transacción que se deshace, y acceso cruzado entre dos cuentas rechazado.
- Drive: fallo de red, permiso retirado, reintento sin duplicados y carpeta borrada.
- `npm test`, compilación y revisión en tamaño iPhone.
- **La gestoría contrasta un trimestre real** antes de confiar en las estimaciones.

## Normativa consultada y pendiente
Consultada el 28/12/2026 mediante extractos de búsqueda de la AEAT; los documentos completos no se pudieron abrir.
- [Modelo 130](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/importe-pagos-fraccionados.html)
  y [novedades de 2027](https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2027/novedades-ano.html).
- [Plazos del modelo 202](https://sede.agenciatributaria.gob.es/Sede/impuesto-sobre-sociedades/pagos-fraccionados-impuesto-sobre-sociedades/plazo-presentacion-pagos-fraccionados.html).
- [Real Decreto-ley 43/2026](https://www.boe.es/buscar/doc.php?id=BOE-A-2026-24701): plazos de VERI*FACTU.

Por confirmar con la gestoría antes de publicar:
- El tope de 2.000 € aplicado en el propio modelo 130.
- El criterio del total sin restar IRPF en el registro VERI*FACTU (lo indica un proveedor especializado; no se ha visto en la AEAT).
- El plazo que afecta a TIXFAST como fabricante del programa.

## A criterio de quien lo construya
Nombres internos, reparto en archivos (conviene dividir `Facturacion.jsx`, que ya supera las 700 líneas), forma de la cola de copias
y detalles visuales dentro de las reglas de diseño del proyecto.

## Precisiones durante la programación
- El IVA a compensar solo pasa al trimestre siguiente cuando el anterior está marcado como presentado (o se apunta a mano). Si no, se avisa.
- La vuelta de Google pasa por la función, pero la conexión la termina la app con la sesión abierta: un enlace enviado por otra persona no puede conectar una cuenta ajena.
- El ZIP de la gestoría no se copia en Drive en esta fase: las facturas sueltas ya están allí.
