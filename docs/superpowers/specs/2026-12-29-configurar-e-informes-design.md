# «Configurar» e Informes por pestañas

**Por qué.** «Evento» e «Informes» lo enseñaban todo a la vez y con la misma importancia (casi 6 y 8 pantallas de iPhone).
Quien abre la app por primera vez se pierde. Plantilla y Reservados no cambian.

**Enfoque elegido: por capas.** Primero una portada corta; el detalle, al tocar. Se descartó retocar solo el aspecto
(no arregla el orden) y un tutorial guiado (se olvida y hay que mantenerlo).

## Configurar (antes «Evento»)
- Portada con lo que falta para vender y filas agrupadas: Qué se vende, Cómo se cobra, El evento, Al terminar, Otros eventos.
- En el móvil cada fila abre su pantalla; en ordenador, lista a la izquierda y detalle a la derecha.
- Producto: se toca para editarlo, se apaga cuando se agota y se borra desde su ficha. El orden se cambia en un modo aparte.
- «Cerrar caja» del evento pasa a «Terminar las ventas», para no confundirlo con el cierre Z de cada barra.

## Informes
- Pestañas: Resumen, Cajas, Ventas y Tickets. Sin actividad, una sola explicación con el botón «Ir al TPV».
- Copias de seguridad: en el menú. En Informes solo se avisa si queda algo sin subir.

## Fallos que se corrigen
1. Borrar un producto o un bono pide confirmación. 2. Terminar las ventas pide confirmación. 3. La gráfica por horas tiene altura real.
4. Las anulaciones cargan quién y cuándo (`anulada_por`, `anulada_en`). 5. El informe de QR por barra cabe en el móvil.

**Límites.** No se pierde ninguna función ni dato. Sin cambios de base de datos. Piezas comunes en `src/ajustes.jsx`; aspecto en `src/vidrio.js`.
