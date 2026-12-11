# TIXFAST · Auditoría de control de stock y liquidación de eventos (11/12/2026)

Alcance: código (`src/crm/stockModelo.js`, `Stock.jsx`, `StockDocs.jsx`, `facturaPdf.js`, `crmdb.js`, `rentabilidad.js`, `modelo.js`, `Gastos.jsx`, `fiscal.js`, `gastosPrevistos.js`, `cierreNocheCalc.js`, cierre Z en `App.jsx`), base de datos de producción (7 tablas `ticket_crm_stock_*`: columnas, restricciones y políticas RLS, solo lectura), las 20 baterías de pruebas del proyecto (todas pasan) y 11 casos funcionales nuevos ejecutados contra el código real (`calcularStock`, `cuentasPedido`, `unidadesLinea`).

No se ha modificado ningún código.

## Resumen en 8 líneas
TIXFAST ya tiene un buen motor de inventario por evento: libro de movimientos que solo se añade, recuento final con botellas abiertas, devoluciones sin doble descuento, conversión de cajas a botellas, detección de facturas duplicadas y aislamiento por cuenta. **El cálculo por artículo es exacto: el caso Larios da 24,5 botellas y 294 €.**
Pero el modelo de negocio «el propietario pone la mercancía y le pagamos lo consumido» **no existe como tal**:
1. No hay liquidación al propietario: el consumo a coste solo aparece como una etiqueta en Stock y no llega a Gastos ni al resultado.
2. Al aplicar una factura, el gasto se crea **por el total del pedido**, no por lo consumido.
3. El total del consumo se valora **por familia con precio medio**, no por artículo: con dos destilados de precios distintos el importe sale mal (+26 % en la prueba).
4. Un artículo sin contar pone **a 0** el coste de toda su familia sin avisar en la cifra.
5. No se leen fotos de albaranes.
6. No se puede exportar la liquidación.

---

## 🟢 Funciona correctamente (comprobado)

| # | Qué | Evidencia |
|---|---|---|
| 1 | **Consumo por artículo = entradas − devoluciones previas al recuento − recuento final** | `stockModelo.js:187`. Caso 1 (Larios 30 + 10 − 15,5): **24,5 botellas × 12 € = 294,00 €** ✔ |
| 2 | **Las devoluciones no se cuentan dos veces**: lo devuelto *después* del recuento (`tras_recuento`) no cambia el consumo, porque ya estaba en el stock final | `stockModelo.js:157`. Caso 2: con 15 botellas devueltas tras el recuento → 24,5 / 294 € ✔. Caso 3: 5 devueltas antes del recuento → 40 − 5 − 10,5 = 24,5 ✔ |
| 3 | **Decimales y botellas abiertas** | BD: `cantidad numeric(14,3)` y `abierta ∈ {0, ¼, ½, ¾}`. Recuento con cajas + sueltas + abierta (`Stock.jsx:637`) |
| 4 | **Conversión a una unidad común**: cajas → botellas/latas, ml por unidad y unidades por caja. El precio unitario neto se calcula como importe neto de la línea (ya con su descuento) ÷ unidades | `facturaPdf.js:137` (10,583 cajas de 12 = 127 botellas ✔) · `StockDocs.jsx:119` · Caso 9: 2 cajas de 24 por 40,32 € → 0,84 €/ud ✔ |
| 5 | **Documentos duplicados**: se comparan por huella SHA-256 del fichero y por proveedor + número, en cualquier evento. Las líneas repetidas se avisan y la clave única por movimiento evita duplicarlos al reintentar | `StockDocs.jsx:79-80`, `crmdb.js:383-386`, BD `UNIQUE(owner_id, huella)` y `UNIQUE(owner_id, clave)` |
| 6 | **Revisión antes de confirmar**: cada línea se revisa, se elige o se crea el artículo y se marca «no se aplica». Monteagudo cuadra base, IVA y total al céntimo | `StockDocs.jsx:145-226`, `facturaPdf.js:114-121` |
| 7 | **Historial de movimientos**: el libro solo admite añadir apuntes (RLS sin UPDATE ni DELETE) y las correcciones se hacen con una «anulación» enlazada | Políticas de `ticket_crm_stock_movimientos`: solo `insert` y `select` |
| 8 | **Separación por cuenta y por evento**: RLS `owner_id = auth.uid()` y `ticket_owns_evento()` en las 7 tablas, y un recuento por evento (`UNIQUE(evento_id)`) | Consulta a producción |
| 9 | **Roturas, derrames, consumo interno e invitaciones**: se registran como merma, interno y ventas de invitación, y el consumo físico los incluye (es lo que se paga al propietario) | Caso 10: con 1 merma y 2 internos, el consumo sigue en 24,5 ✔ |
| 10 | **Envases retornables aparte**: familia `envase` fuera de la auditoría y fianza pendiente separada | `stockModelo.js:16, 362` |
| 11 | **Arqueo por barra en el cierre Z**: fondo inicial, ventas en efectivo y con tarjeta (TPV), gastos de caja, retiradas (que no son gasto), cambio añadido, contado y descuadre. **Si no se cuenta, no pone «CUADRA»** | `App.jsx:962-967` y ticket Z `App.jsx:356-368` |
| 12 | **Los gastos pagados desde caja no se cuentan dos veces**: se enlazan con su gasto del CRM, con disparador en BD | `gastosPrevistos.js:25`, `Gastos.jsx:27` |
| 13 | **Categorías de gasto completas**: Personal, Artistas, Marketing (publicidad), Producción técnica, Espacio y permisos (alquiler), Barra y producto, Otros… | `categorias.js:34-47` |
| 14 | **Redondeo monetario**: `r2` con EPSILON y costes con 4 decimales | Caso 11: 3 × 12,014 = 36,04 ✔ |

## 🟡 Existe, pero necesita mejoras

| # | Qué | Evidencia y riesgo | Cambio necesario |
|---|---|---|---|
| 1 | **Lectura de albaranes**: solo PDF con texto (no fotos), con un lector exacto para Monteagudo y uno general aproximado para el resto | `StockDocs.jsx:75`: «Las fotos o escaneos no se pueden leer». El PDF no se guarda en ningún sitio (`StockDocs.jsx:147`): no queda el justificante | Lectura con IA (foto o PDF) en una Edge Function y guardar el original en Storage |
| 2 | **Comprobación del lector general**: `cuadraBase` y `cuadraIva` salen como correctos siempre que haya IVA; solo el total se compara de verdad | `facturaPdf.js:243` | Comparar con la base y el IVA impresos |
| 3 | **Descuentos de pie de factura, portes y rappel** no se reparten en el coste unitario: solo cuenta el descuento de cada línea | `StockDocs.jsx:119` usa el importe de la línea | Repartir los ajustes del pie en proporción a cada línea |
| 4 | **Criterio de valoración implícito**: se usa el precio medio ponderado, que no se elige ni aparece en pantalla | Caso 4 (30 a 12 € + 10 a 13,50 €): 303,19 € con la media; 294 € con FIFO | Criterio explícito por acuerdo (medio, FIFO o último precio) e impreso en la liquidación |
| 5 | **Coste que cambia hacia atrás**: una entrada sin precio (albarán) toma el coste **actual** del catálogo, y cada factura nueva lo actualiza («Actualizar el coste del catálogo», activado por defecto) | `stockModelo.js:159`, `StockDocs.jsx:120-123` | Guardar el coste en el movimiento al crearlo |
| 6 | **Stock inicial y reposiciones** son el mismo tipo de apunte («entrada»), sin separar | `TIPOS_MOV` en `stockModelo.js:22` | Tipos `inicial` y `reposicion` (con hora), para que la liquidación los muestre aparte |
| 7 | **Recuento**: una sola botella abierta por artículo y en cuartos; un único recuento por evento (no por barra); un recuento sellado se puede reabrir y sobrescribir sin dejar rastro | BD `CHECK abierta IN (0, .25, .5, .75)` · `conteo_lineas` con upsert · `reabrirConteo` (`crmdb.js:362`) | Varias abiertas en décimas, recuento por barra e historial de cambios del recuento |
| 8 | **Arqueo en venta simple**: el contado junta cajón y datáfono en una sola cifra; la tarjeta del TPV no se compara con el cierre del datáfono; el informe de la noche no suma los descuadres | `App.jsx:964` · `cierreNocheCalc.js` no tiene descuadre | Pedir aparte el efectivo contado y el total del datáfono, y sumar los descuadres en el informe |
| 9 | **Beneficio con y sin IVA**: con el IVA desactivado (así viene de serie) el beneficio y el margen mezclan importes con IVA | `fiscal.js:13` (`activo: false`), `modelo.js:24-27` | Mostrar siempre el resultado sin IVA y el IVA aparte |
| 10 | **Autor de los cambios**: todo se guarda como «Admin» | `StockDocs.jsx:12` (`QUIEN = "Admin"`) | Guardar el usuario o puesto real |
| 11 | **Aplicar una factura no es atómico**: si falla después de crear los movimientos, la factura queda anulada pero sus movimientos siguen contando | `StockDocs.jsx:117-139` (el `catch` anula el documento, no los movimientos) | Una función RPC transaccional |
| 12 | **El esquema de stock solo existe en producción**: las 7 tablas no están en `supabase/migrations/` | Búsqueda en el repositorio: solo aparecen citadas | Recuperar el DDL en una migración |
| 13 | **Permisos**: solo el titular de la cuenta; no hay roles (quien cuenta y quien sella) | RLS `owner_id = auth.uid()` | Rol «contador» limitado al recuento |

## 🔴 No existe o es incorrecto

| # | Qué | Evidencia | Impacto |
|---|---|---|---|
| 1 | **Liquidación al propietario** | No existe ningún concepto de propietario ni de mercancía en depósito (búsqueda en todo `src/`). El consumo a coste solo es una etiqueta (`Stock.jsx:109`): no crea gasto, no tiene IVA del acuerdo, ni estado pendiente o pagado | El paso 7 del procedimiento hay que hacerlo a mano |
| 2 | **Se cuenta el pedido entero, no lo consumido** | Al aplicar una factura, «Crear el gasto en Gastos» (activado por defecto) crea un gasto por **el total facturado** (`StockDocs.jsx:124-131`). «Cuentas del pedido» da como consumido todo lo que entró hasta decidir el sobrante (Caso 1: **480 €** en lugar de 294 €), y tras devolver 15 botellas da **300 €**, porque la media botella abierta cuenta como coste | Mismo evento, tres cifras distintas (294 / 300 / 480 €). El beneficio del evento queda infravalorado |
| 3 | **El total del consumo mezcla precios dentro de una familia** | `consumidoCoste` se calcula por familia: ml consumidos × coste medio por ml de **todo lo que entró** (`stockModelo.js:213, 228, 246`), no Σ(artículo × su precio) | Caso 5: se gastan 10 Negrita (7,90 €) y ningún Larios (12 €) → la app da **99,50 €** en lugar de **79,00 €** (+26 %) |
| 4 | **Un artículo sin contar anula su familia sin avisar en la cifra** | `stockModelo.js:246` excluye las familias incompletas del total | Caso 6: Larios contado y Negrita sin contar → consumido **0 €** (debería ser 294 € + Negrita pendiente) |
| 5 | **Consumo negativo admitido** | Caso 7: entran 10 y se cuentan 12 → −2 botellas y **−24 €** restados del total, sin bloquear | Un error de recuento baja la liquidación |
| 6 | **Fotos de albaranes y lectura con IA** | Sin OCR ni IA (`StockDocs.jsx:75`) | Los albaranes en papel hay que teclearlos |
| 7 | **Exportar la liquidación detallada** | Ni PDF ni CSV en `Stock.jsx` ni en `StockDocs.jsx` | No hay documento que entregar al propietario |
| 8 | **Movimientos entre barras** | `ticket_crm_stock_movimientos` no tiene barra (`punto_id`): solo hay traspasos con el almacén | No se puede ver el consumo de cada barra |
| 9 | **Resultado del evento con la mercancía consumida y lo pendiente con el propietario** | `resumenEvento` (`modelo.js:10`) = ingresos − gastos; el stock no interviene | No sale el beneficio real del modelo de negocio |

---

## Plan de implementación priorizado

**Fase 1 · Que la cifra sea correcta (crítico, 1–2 días)**
1. `calcularStock`: total del consumo = Σ por artículo (consumo × su coste). La vista por familia se queda solo para el cuadre con el TPV. Pruebas con los casos 1–7.
2. Familias incompletas: el total muestra «X € + artículos sin contar» y bloquea el sellado; los consumos negativos se bloquean o piden confirmación.
3. Un solo «consumido» en todas las pantallas (Resumen, Cuentas del pedido, Rentabilidad).
4. Coste fijado en cada movimiento al crearlo; criterio de valoración explícito (medio ponderado por defecto, FIFO opcional).
5. Recuperar el DDL de las 7 tablas en una migración.

**Fase 2 · Liquidación al propietario (el núcleo, 2–3 días)**
6. Ajuste por evento «Mercancía en depósito del propietario» (nombre, NIF y el IVA del acuerdo: con o sin IVA y el tipo).
7. Tipos de movimiento `inicial` y `reposicion`; la factura del propietario entra como valoración, **sin** crear gasto por el total.
8. Tabla `ticket_crm_stock_liquidaciones` (evento, líneas congeladas, base, IVA, total, estado pendiente/pagada, fecha y autor), creada al sellar el recuento.
9. Esa liquidación genera **un** gasto «Barra y producto» por lo consumido, enlazado, y se actualiza si se reabre el recuento.
10. PDF y CSV de la liquidación: producto, inicial, reposiciones, final, devoluciones, consumo, precio, coste, mermas e invitaciones, base, IVA y total.

**Fase 3 · Arqueo y resultado (1–2 días)**
11. Cierre Z: efectivo contado y total del datáfono por separado; descuadre de cada uno.
12. Informe de la noche y del evento: suma de descuadres por barra.
13. Resultado del evento siempre sin IVA: facturación neta − mercancía consumida − personal − artistas − marketing − producción − alquiler − otros = beneficio y margen; aparte, el IVA y lo pendiente con el propietario.

**Fase 4 · Lectura inteligente (2–3 días)**
14. Edge Function con IA (visión) para fotos y PDF: proveedor, NIF, número, fecha, referencia, descripción, formato, unidades por caja, cantidad, precio, descuento de línea y de pie, IVA, neto y total → mismo formato que `interpretarGenerico`. Se revisa igual que ahora, con cuadre obligatorio.
15. Guardar el original en Storage (privado) enlazado al documento.
16. Reparto de descuentos de pie y portes en el coste unitario.

**Fase 5 · Operativa y control (2 días)**
17. Recuento por barra, varias botellas abiertas en décimas y traspasos entre barras (`punto_id` en los movimientos).
18. Aplicar factura con una RPC transaccional.
19. Historial del recuento y de los documentos (tabla de cambios o el `ticket_audit_log` actual) y autor real en lugar de «Admin».
20. Rol de «contador» limitado al recuento.

Al terminar las fases 1 y 2, el flujo de los 9 pasos funciona sin hoja de cálculo. Las fases 3–5 lo dejan automático y auditable.
