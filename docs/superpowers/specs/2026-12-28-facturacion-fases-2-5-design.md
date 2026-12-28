# Facturación · fases 2 a 5

Continúa `2026-12-28-facturacion-fase-1-impuestos-gastos-drive-design.md`. Se mantiene lo decidido: Trimestre suma solo facturas; Impuestos, paquete y Contabilidad incluyen
los eventos revisados, sin duplicar. Todo queda en la rama: nada se aplica en producción sin pedirlo.

## Fase 2 · VERI*FACTU
Estado a 28/12/2026: diseñada, **sin programar**. Las fases 3, 4 y 5 están hechas.
Comprobado en fuentes oficiales:
- Obligatorio antes del 6 de octubre de 2028 (RDL 43/2026, BOE-A-2026-24701, convalidado el 22/12/2026; nota de la Agencia Tributaria del 10/12/2026).
- `ImporteTotal` es base + IVA, sin restar la retención. La factura debería distinguir «Total factura» (el del QR) de «Total a pagar».
- `IndicadorMultiplesOT` se calcula por cuenta, no por plataforma: va «N» si la cuenta solo tiene una facturación, que es el caso de TIXFAST.
- El primer valor de control de la huella coincide con el que publica la Agencia Tributaria.

- **Apagado por defecto.** El plazo legal publicado es octubre de 2028 (RDL 43/2026, pendiente de contrastar con el BOE). Quien quiera lo activa antes.
- Pasos en Ajustes: subir certificado → «Probar conexión» → «Activar». La prueba envía una factura inventada al servicio de pruebas
  de la AEAT y no toca ninguna factura. No se puede activar sin una prueba correcta.
- Al activar empieza una cadena nueva (`PrimerRegistro`). Las facturas anteriores ni se envían ni se modifican.
- `fac_emitir` crea en la misma transacción la factura y su registro (`ticket_fac_vf_registros`) con todos los datos congelados. Un cerrojo
  por cuenta impide dos registros con el mismo anterior.
- La función `verifactu` envía por orden, respeta el tiempo de espera que devuelve la AEAT y reintenta. Repetir un envío es seguro:
  el «registro duplicado» se interpreta con el estado que ya tenía.
- Rechazado o aceptado con errores: se corrigen nombre y NIF del cliente y se manda una subsanación. Lo demás se corrige con una rectificativa.
- Ventas sin IVA: motivo obligatorio (exenta E1-E6, no sujeta N1/N2, inversión del sujeto pasivo S2).
- Certificado: cifrado en el servidor, ligado a la cuenta; la app nunca lo recibe. Debe estar vigente y coincidir con el NIF fiscal.
- PDF: QR de 35 mm al principio con «QR tributario» y la frase «VERI*FACTU».
- Desactivar solo desde el 1 de enero siguiente si ya se ha enviado algo (el sistema se mantiene hasta fin de año).
- Hace falta de TIXFAST: NIF y razón social como productor (secretos del servidor) y su declaración responsable.
- Fuera: anulación de registros, simplificadas (tickets), IGIC/IPSI, recargo de equivalencia y certificado de representante de TIXFAST.

## Fase 3 · Presentar impuestos
- Fichero con el diseño de registro oficial para 303, 111, 115 y 130. Se sube en la sede de la AEAT, que lo valida antes de firmar.
- Si hay algo que el fichero no puede expresar (ventas sin IVA sin motivo, tipos no habituales, importes a mano sin tipo, eventos por revisar),
  no se genera y se dice por qué. Nunca un fichero con datos supuestos.
- Resúmenes anuales 390, 190, 180 y 347. Fichero solo para el 347; en los demás, importes para copiar.

## Fase 4 · Banco
- Importa Norma 43, CSV y Excel (.xlsx). Se lee en el navegador. Reimportar no duplica.
- Propone la factura por importe, número y nombre. **Nada se empareja solo**: siempre confirma una persona.
- Un movimiento puede pagar varias facturas y una factura cobrarse en varios. Con el total cubierto, queda pagada con la fecha del último movimiento.
- Lo que no es una factura se clasifica (impuestos, nóminas, comisiones, traspaso, ventas de eventos, otros).

## Fase 5 · Contabilidad
- Los asientos se calculan de facturas, eventos revisados y banco; no se guardan, así nunca se desajustan. Se guardan solo los manuales y el de apertura.
- Diario, mayor, pérdidas y ganancias y balance, con exportación. Cada asiento cuadra al céntimo.
- Es contabilidad de gestión para revisar con la gestoría: no sustituye los libros oficiales ni amortiza sola.
