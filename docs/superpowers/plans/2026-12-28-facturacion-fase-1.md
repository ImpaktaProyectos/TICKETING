# Facturación fase 1 · plan

**Goal:** trimestre, gastos completos, presupuestos, impuestos rellenos, paquete para la gestoría y copia en Google Drive.
**Spec:** docs/superpowers/specs/2026-12-28-facturacion-fase-1-impuestos-gastos-drive-design.md
**Ejecución:** en esta misma sesión, tarea a tarea. React + Vite, Supabase, sin dependencias nuevas.

## Límites globales
- Reglas de `CLAUDE.md`. Cálculo en céntimos enteros, en funciones puras con pruebas. Nada se publica ni se aplica en producción sin pedirlo.

## Review Focus
- Más de 1.000 facturas → se suman todas o no se enseña ningún total.
- Rectificativa que deja el trimestre en negativo → a compensar, nunca «a pagar».
- Factura de enero con operación en diciembre → 4T del año anterior.
- Año sin reglas fiscales → aviso, no una estimación con reglas de otro año.
- Presupuesto facturado dos veces a la vez → un solo borrador.

## Tareas
1. **Base de datos** `20261228100000_ticket_fac_impuestos.sql`: corrección de `fac_emitir` (huella con base + IVA), campos de gasto,
   `ticket_fac_ajustes`, `ticket_fac_trimestres`, `ticket_fac_eventos`, `ticket_fac_presupuestos`, `fac_presupuesto_facturar(p_id)`,
   `fac_ventas_eventos(p_desde, p_hasta)`. Prueba en Postgres local: huella, RLS entre dos cuentas, numeración, doble conversión.
2. **Cálculo** `fac/reglasFiscales.js` (`reglas(anio)`, `plazo(modelo, anio, tri)`) y `fac/impuestos.js` (`periodo(f)`, `partesGasto(g)`,
   `resumen`, `modelo303/130/202/111/115`, `modelos(ctx)`, `validarNif`), con `impuestos.test.mjs`.
3. **Eventos** `fac/eventosFiscal.js` (`eventosFiscales`, `aplicarDecision`) y **revisión** `fac/revision.js` (`revisar`, `duplicados`), con pruebas.
4. **Datos** `fac/facdb.js`: carga por páginas y acceso a lo nuevo.
5. **Pantallas**: `piezas.jsx`, `FormGasto.jsx`, `Trimestre.jsx`, `Impuestos.jsx`, `Presupuestos.jsx`, `Drive.jsx`; `Facturacion.jsx` se queda como contenedor.
6. **Gestoría**: `fac/paquete.js` y `fac/pdfImpuestos.js`.
7. **Drive**: `20261228110000_ticket_fac_drive.sql`, `supabase/functions/drive/index.ts`, `_shared/drive.js` con pruebas y texto legal.
8. **Cierre**: `npm test`, compilación, revisión en iPhone con datos simulados, `APP_VERSION`, `PENDIENTE.md`.

Fuera de este plan: fichero de la AEAT y resúmenes anuales, hasta tener los formatos oficiales.
