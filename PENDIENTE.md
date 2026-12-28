# TIXFAST · Lo que falta (para hacerlo todo de una)

Actualizado: 27/11/2026. Ya está hecho y en producción: base de datos (reserva online, Mis planos,
refuerzos de la auditoría, ficha de bebidas, reservados en el portal) y las funciones `suscripcion`,
`suscripcion-stripe`, `pagos` y `reservas-web`. La app está en `main`.

## 1. Lo haces tú en Supabase (Project Settings › Edge Functions › Secrets)
- [ ] `STRIPE_SECRET_KEY` — empieza por `sk_test_` para probar; `sk_live_` para cobrar de verdad.
      Sin ella no se cobra nada online (adelanto de mesas, entradas ni suscripciones).
- [ ] `SITE_URL` = `https://somostixfast.vercel.app` (o tu dominio final). Lo necesitan los correos automáticos.
- [ ] `CORREO_REMITENTE` — el correo verificado en Brevo desde el que salen los correos.
- [ ] Authentication › Settings: activar **Leaked password protection**.
- [ ] Authentication › URL Configuration: revisar la URL del sitio y las de redirección.

## 2. Después, me dices «lanza lo pendiente» y lo hago yo
- [ ] Publicar `web-enviar-entradas` (ya sin tu correo personal en el código). **Espera a `CORREO_REMITENTE`**: publicarla
      antes dejaría de enviar las entradas por correo.
- [x] `pagos-stripe` publicada desde el repo (27/11). `rrpp-registro` ya era igual que la del repo.
- [ ] Registrar los avisos de Stripe (acción «preparar» de `pagos`) — necesita `STRIPE_SECRET_KEY`.
- [ ] Prueba completa con la tarjeta 4242 4242 4242 4242: alta de suscripción (7 días), compra de
      entradas, reserva de mesa con adelanto desde el portal del evento, y cambio de nivel.
- [ ] Alta de RRPP con confirmación por correo (en vez de confirmada al momento).

## 2b. Planes configurables (ver PLANES_Y_PERMISOS.md)
- [x] Probar la migración `20261117090000_ticket_planes_configurables.sql` en una transacción que se deshace y aplicarla (publicada el 15/11/2026).
- [x] Publicar `suscripcion`, `suscripcion-stripe`, `admin-plataforma` y `crecimiento` (15/11/2026).
- [ ] Configurar los planes en Panel TIXFAST › Planes (estrategia recomendada en PLANES_Y_PERMISOS.md).

## 2c. Multipuesto (ver MULTIPUESTO.md)
- [x] Aplicar `20261118090000_ticket_multipuesto.sql` (después de la de planes) y publicar la app (ruta `/p/`) (15/11/2026).
- [ ] Prueba real: evento Multipuesto, 2 puestos, venta en caja y canje desde dos móviles.

## 2c-bis. Pagos, comisión de TIXFAST y cambio de nombre (27/11/2026) — HECHO salvo lo que necesita la clave de Stripe
- [x] Migraciones aplicadas en Supabase (probadas antes en una transacción que se deshace):
      `20261127090500_ticket_comision_plataforma`, `20261127100000_ticket_pagos_transparentes`, `20261127110000_ticket_cambio_nombre`.
- [x] Funciones publicadas: `pagos` (v4), `pagos-stripe` (v2), `admin-plataforma` (v3).
- [x] App publicada en `main` (27/11/2026, versión 2026.11.27e).
- [ ] **Tú:** poner `STRIPE_SECRET_KEY` (`sk_test_…` para probar). Hasta entonces la tarea de `pagos` responde «sin_pasarela».
- [ ] **Después (me lo pides):** lanzar `pagos › preparar` (avisos de Stripe, incluidas devoluciones) y la prueba completa con
      la tarjeta 4242: compra con los tres tipos de gastos, RRPP con y sin monedero, venta en efectivo de RRPP, cambio de nombre
      de pago, reparto con `ahora`, factura en el panel y retirada al banco.
- [ ] **Tú:** Panel TIXFAST › Comisiones: revisar % y mínimo con la calculadora y rellenar los **datos fiscales de TIXFAST**.
- [ ] Más adelante: enviar también la factura de la comisión en PDF por correo (ahora aparece sola en Facturación › Gastos).
- Política: **las entradas no se devuelven** (aviso en la compra); sí se pueden pasar a otra persona en `/cambio` con el precio
  que ponga el organizador. Si aun así hay una devolución desde Stripe (p. ej. un evento cancelado, que la ley obliga a devolver),
  se anulan las entradas y se descuenta al organizador; la comisión de TIXFAST no se devuelve. Revisarlo con la gestoría.

## 2c-ter. Recuperación de entradas perdidas (27/11/2026) — HECHO, falta la clave de Stripe para cobrar
- [x] Migración `20261127120000_ticket_recuperacion_entradas` aplicada (probada antes); `pagos` v5, `pagos-stripe` v3, `admin-plataforma` v4.
- Seguridad: las entradas SOLO se reenvían al correo de la compra (nunca en pantalla ni a otro correo); respuesta siempre igual;
  búsqueda tras pagar; correo + nombre o teléfono; casilla trampa; 6 intentos por IP y hora; 3 solicitudes por correo al día;
  reenvíos por pedido limitados; registro con IP y navegador; datos personales borrados a los 90 días.
- [ ] Probar con la tarjeta 4242 cuando esté `STRIPE_SECRET_KEY` (el reenvío usa `web-enviar-entradas`, como «Enviar a mi correo»).
- [ ] **Gestoría:** el euro es un servicio de TIXFAST a un consumidor: hay que emitirle factura simplificada (ticket). Ahora mismo
      solo queda el recibo de Stripe; decidir si se activa el recibo de Stripe o se añade una factura simplificada automática.
- [ ] Recomendado: que el validador de la puerta pueda buscar una entrada por nombre o DNI (para quien ya no tiene el correo).

## 2c-quater. Puntos de venta físicos e imprenta (27/11/2026) — HECHO
- Entradas › Puntos de venta: entregas (talonario propio o con QR), liquidación, PDFs y paso al CRM.
- Panel del local en /pv/<enlace> (sin cuenta): registrar ventas (escanear o «+1»), devolver escaneando (anula al momento)
  y venta al móvil si la activas (la entrada llega al correo: necesita CORREO_REMITENTE, como la venta online).
- Imprenta: diseño de 15 × 10 (del diseñador sobre la plantilla, o automático con el flyer), tandas para varios puntos
  y ZIP con un PDF por punto + hoja de control. Ningún texto puede ir encima del QR (se comprueba al subir y al generar).
- Por tu parte: preguntar a la imprenta si acepta PDF en RGB (casi todas sí) y probar una tirada corta antes de la grande,
  escaneando unas cuantas entradas impresas con el validador.
- Más adelante: conector propio para otras ticketeras con API (sincronización cada 15 min); buscar por nombre/DNI en la puerta.

## 2c-quinquies. Lanzamiento de festivales con cuenta atrás (27/11/2026) — HECHO
- Gestionar evento › paso 4 (Diseño) › «Lanzamiento con cuenta atrás»: fecha exacta, estilo (Cinematográfico, Neón, Tablero),
  fotos y texto. Antes de abrir no se ven precios (el servidor no los envía). A cero, se pasa sola a la venta.
- «Avísame cuando abra»: se envía al abrir (tarea cada minuto, función lanzamiento-avisos). Necesita BREVO_API_KEY,
  CORREO_REMITENTE y SITE_URL; sin ellos los avisos esperan y no se pierden.
- Cola virtual automática (solo eventos con lanzamiento): nadie la configura; se nota solo si hay más de
  `cola_capacidad` personas comprando a la vez (ticket_pago_config, ahora 1000). Sorteo de puestos al abrir entre quienes
  ya esperaban, pase de 10 minutos, el servidor no deja comprar sin pase mientras haya cola, y si no hay nadie esperando
  se compra sin pase (nunca bloquea la venta). Medido con 20.000 en cola: ~1 ms por consulta de puesto.
- Al pasar a plan Pro de Supabase: subir `cola_capacidad` a 3000-5000. Para más de ~50.000 personas a la vez,
  poner delante Cloudflare Waiting Room (de pago).

## 2d. Rendimiento con mucha gente a la vez (prueba de carga del 18/11/2026, ver supabase/pruebas-carga/)
- [x] **Aplicadas** (comprobado el 27/11/2026: todas sus funciones existen en Supabase):
      1. `20261120090000_ticket_rendimiento.sql` (número de ticket, refresco incremental, tope de 500 unidades)
      2. `20261120100000_ticket_compras_rendimiento.sql` (compra de entradas, IP de Cloudflare)
      3. `20261120110000_ticket_puestos_rendimiento.sql` (panel y liquidación de puestos)
      4. `20261120120000_ticket_avisos_evento.sql` (un aviso en directo por operación)
      5. `20261120130000_ticket_vender_lote.sql` (subida en lotes, tope de tamaño de las copias)
      6. `20261120140000_ticket_escaneo_rendimiento.sql` (escaneo sin recorrer productos)
      Sin las migraciones, la app nueva funciona igual que antes (detecta lo que falta y usa lo de siempre).
- [ ] **Plan de Supabase**: el proyecto está en el plan gratuito. Con ~800 dispositivos no llega:
      máximo 200 conexiones en directo (Realtime), 100 mensajes en directo por segundo, 5 GB de tráfico al mes
      y la máquina más pequeña. Para una noche así: plan Pro y, como mínimo, máquina Small (o Medium para festivales).
- [ ] **Quitar `ticket_ventas` del directo** (`alter publication supabase_realtime drop table public.ticket_ventas`)
      cuando todos los equipos tengan la versión nueva (que escucha ticket_evento_cambios). Hasta entonces se deja
      para las versiones antiguas. Ahorra procesar en el servidor de avisos cada venta de la plataforma.
- [ ] **Datos secretos en el directo**: ticket_eventos se publica con todas sus columnas (clave de los QR y PIN).
      Solo llegan a los equipos del dueño, pero sobran: publicar solo (id, owner_id) con una lista de columnas.
      Probarlo antes en un proyecto de Supabase de pruebas (hay que confirmar que el directo lo admite).
- [ ] **Cola sin conexión en IndexedDB**: el almacenamiento del navegador ronda 5 MB para todo. Ya se libera sitio
      y se avisa si se llena, pero con IndexedDB cabrían cientos de miles de ventas pendientes.
- [ ] **Límite por IP de las compras**: ya usa `cf-connecting-ip` (la de Cloudflare) si llega. Comprobar en una compra
      real (tabla ticket_web_pedidos, columna ip) que se guarda la IP del móvil y no siempre la misma.
- [ ] **Carga al abrir la app**: se siguen descargando las ventas de TODOS los eventos de la cuenta (ya mucho más rápido:
      por tramos y 4 eventos a la vez). Con años de historial, que el CRM y los informes de eventos pasados pidan
      los totales ya calculados al servidor y solo se descarguen las ventas de los eventos activos.
- [ ] **Web pública del evento** (`web_evento_publico`, cada 20 s por visitante): ya cuenta por índice sin leer las
      entradas. Para lanzamientos con decenas de miles de personas mirando, servirla desde una caché de 10-20 s.
- [ ] **Canje por folio** (cuando el QR no se lee): recorre las ventas del evento comparando el texto. Es poco frecuente;
      si se usa mucho, guardar el folio ya normalizado en una columna con índice.
- [ ] **Leaked password protection** en Supabase › Authentication (aviso de seguridad pendiente).
- [ ] **Código**: App.jsx tiene más de 4.000 líneas. Ir separando TPV, informes y cierres en archivos propios
      (sin prisa, cada vez que se toque una parte) para que los cambios sean más seguros.
- [ ] **Protección ante abusos**: las funciones públicas (canje de puestos, compras, reservas) no tienen límite de
      peticiones por segundo. Supabase no lo trae en el plan gratuito; valorar Cloudflare delante o límites por IP.

## 2e. Facturación completa: trimestre, impuestos, presupuestos y Google Drive (28/12/2026) — PROGRAMADO, sin publicar
Orden al publicar (sin las tablas, la app funciona como antes y no muestra las secciones nuevas):
- [ ] Migraciones `20261228100000_ticket_fac_impuestos` y `20261228110000_ticket_fac_drive`.
- [ ] Función `drive`, publicada **sin** verificación de JWT (Google y la tarea automática no la envían; la función comprueba la sesión).
- [ ] La app.

Para que aparezca «Conecta con tu Google Drive» (sin esto el botón no sale y todo lo demás funciona):
1. En console.cloud.google.com, crear un proyecto y activar **Google Drive API**.
2. Pantalla de consentimiento: tipo **Externo**, nombre TIXFAST, dominio y enlace a `/legal.html`, permiso `drive.file`. **Publicarla en producción**: en pruebas, Google corta la conexión a los 7 días.
3. Credenciales › ID de cliente OAuth › Aplicación web, con esta dirección de vuelta: `https://xnhcquehlyalwgqmdiov.supabase.co/functions/v1/drive`
4. En Supabase › Edge Functions › Secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `DRIVE_CLAVE` (texto aleatorio de 32 caracteres o más; si se cambia, hay que volver a conectar).

Por confirmar con la gestoría:
- [x] Comprobado en el BOE (RDL 43/2026, BOE-A-2026-24701, convalidado el 22/12/2026): 19 % del modelo 130 desde 2027 por debajo de 250.000 €, y VERI*FACTU obligatorio antes del 6 de octubre de 2028.
- [x] Comprobado en la Agencia Tributaria: el importe del QR y de la huella VERI*FACTU es base + IVA, sin descontar la retención.
- [ ] Desde 2027 hay un régimen voluntario de IVA con una sola declaración al año para autónomos que facturen hasta 85.000 €, y otra forma de calcular el modelo 130 con cargo automático. TIXFAST no los incluye: quien los elija no debe usar esos dos modelos trimestrales.
- [ ] El tratamiento de las ventas de los eventos en el 303 (tipos de IVA y trimestre por fecha del evento).
- [ ] Compras a la UE e inversión del sujeto pasivo (casillas 10-13, 28-29 y 36-37).

### Fases 3, 4 y 5: ficheros para Hacienda, banco y contabilidad (28/12/2026) — PROGRAMADO, sin publicar

- [ ] Migraciones, después de las anteriores: `20261228130000_ticket_fac_banco` y `20261228140000_ticket_fac_contabilidad`. Sin ellas no salen las pestañas Banco y Contabilidad; el resto funciona.
- [ ] Importar en la web de Hacienda un fichero de cada modelo (303, 111, 115, 130 y 347) antes de ofrecerlo a clientes: solo están contrastados con los diseños de registro.
- [ ] Probar extractos reales de varios bancos (Norma 43, Excel y CSV).
- [ ] Gestoría: revisar las cuentas que se asignan a cada gasto (`fac/contabilidad.js`) y las casillas del 390.
- [ ] Cada enero: comprobar los diseños de registro del año y añadirlo en `FICHEROS` (`fac/reglasFiscales.js`). Mientras tanto, ese año no genera ficheros. Hoy están 2026 y 2027 (diseños publicados a 28/12/2026).

### Fase 2: VERI*FACTU (28/12/2026) — PROGRAMADO, sin publicar
Apagado para todos: sin los secretos de abajo no aparece en la app y las facturas se emiten como hasta ahora.
- [ ] Migración `20261228150000_ticket_fac_verifactu`, después de todas las anteriores.
- [ ] Función `verifactu`, publicada **sin** verificación de JWT (la función comprueba la sesión).
- [ ] Secretos en Supabase › Edge Functions › Secrets: `VERIFACTU_CLAVE` (texto aleatorio de 32 caracteres o más; si se cambia, hay que volver a subir los certificados), `VERIFACTU_PRODUCTOR_NIF` y `VERIFACTU_PRODUCTOR_NOMBRE` (los datos de TIXFAST como fabricante, tal y como constan en Hacienda).
- [ ] Declaración responsable de TIXFAST como fabricante del programa, visible dentro de la app. Hay que redactarla y firmarla antes de ofrecerlo a clientes.
- [ ] Prueba real con un certificado: Ajustes › VERI*FACTU › subir certificado › «Probar conexión» (no toca ninguna factura). Confirma también que el servidor de Supabase admite conexiones con certificado; su documentación no lo aclara.
- [ ] No incluye: tickets (facturas simplificadas), anular registros, IGIC, IPSI ni recargo de equivalencia.

Más adelante: copia del ZIP de la gestoría en Drive; leer tickets desde una foto (necesita un servicio externo).

## 3. Decisiones tuyas
- [ ] ¿Obligamos a cambiar los PIN de fábrica (1234 / 0000) en el primer uso?
- [ ] Planes, precios y permisos (Panel TIXFAST › Planes).
- [ ] Cambiar los emojis por iconos propios en el resto de la app interna (TPV, CRM, panel). Ya está hecho
      en las páginas públicas, la reserva online, la ficha de bebidas, el plano y Reservados.

## 4. Con calma (no urgente)
- [ ] Subir versiones de `jspdf` (arrastra una librería con avisos de seguridad) y probar todos los PDF.
- [ ] Textos legales para el lanzamiento público (privacidad, condiciones de la suscripción).

## Auditoría de calidad (28/11/2026) — pendiente
- [ ] Completar en `ticketera-app/public/legal.html` los datos del titular (razón social, NIF, domicilio, correo, registro) y confirmar la región UE de Supabase.
- [ ] Revisión de los textos legales por un abogado antes del lanzamiento público.
- [ ] Open Graph y JSON-LD (`Event`/`Organization`) por evento generados en el servidor (WhatsApp no ejecuta JavaScript).
- [ ] `sitemap.xml` dinámico con los eventos y organizadores publicados.
- [ ] Dividir los paquetes grandes (app, CRM, imprenta: 630–740 KB).
- [ ] Comprobar en Vercel que `/compra/…`, `/mis-entradas/…` y demás rutas privadas devuelven `X-Robots-Tag: noindex`.
- [ ] Activar «Leaked password protection» en Supabase.
- [ ] Subir `jspdf` (fallo de seguridad en una dependencia) y volver a probar todos los PDF.
- [ ] Compra de prueba real con Stripe (tarjeta 4242…).
