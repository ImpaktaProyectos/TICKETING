# TIXFAST · reglas del proyecto

App de TPV para eventos (ventas, tickets, cierres Z, reservados VIP) con CRM (ingresos, gastos, socios, entradas, facturación).
Código en `ticketera-app/` (React + Vite, sin framework de estilos: estilos en línea y bloques CSS). Base de datos: Supabase (`supabase/migrations/`).
Todo en español de España, para usuarios no técnicos: textos claros, sin jerga.
Es un producto para muchos clientes: textos profesionales y neutros. Nada de notas personales, primera persona («no he encontrado»), «vosotros», jerga ni marcas escritas a medias en los ejemplos.

## Diseño: que siempre parezca la misma aplicación
- **Tipografía**: solo **Inter** en toda la interfaz. **Roboto Mono** solo en tickets impresos y en el cierre Z. Nunca otra.
  Las webs públicas de cada evento (`src/web/`) tienen su propio diseño elegido por el organizador.
- **Colores**: los de la app, por variables: `--bg`, `--surface`, `--surface2`, `--line`, `--text`, `--muted`, `--accent` (naranja de marca #ff5a3c),
  `--green`, `--amber`, `--red`. No inventar tonos nuevos; si hace falta otro, reutilizar uno que ya use el TPV o el CRM.
- **Acabado de vidrio** (estilo Apple): todos los valores están en `src/vidrio.js`; para retocar el aspecto se cambia ahí, no pantalla a pantalla.
  Tarjetas `--surface` + `--sombra`; controles `--surface2`; ventanas `--hoja` + `--sombra-alta`; cabeceras, menú lateral y barra de abajo `--barra` + `...vidrio`;
  lo que tiene que tapar lo que pasa por debajo (columnas y pies fijos, desplegables) `--solido`. `--surface` es translúcido: nunca usarlo para tapar.
  El desenfoque (`backdrop-filter`) solo en barras y ventanas fijas: en tarjetas con scroll el iPhone las deja sin pintar.
  La barra de abajo flota: el scroll de esa pantalla deja libre `HUECO_NAV`. Etiquetas en minúscula normal, sin mayúsculas espaciadas.
- **Animaciones**: cortas (menos de 300 ms), solo `transform` y `opacity`, y nunca en algo que frene la venta. Respetar «menos movimiento» y «menos transparencia».
- **Ventanas** (hojas, avisos, confirmaciones, vistas previas, pantallas sobre la app): SIEMPRE dentro de `<Capa>` (`src/Capa.jsx`)
  o del `Sheet` del CRM (que ya la usa). La capa les da la tipografía y los colores de la app y evita que en el iPhone las tape
  la barra de abajo o se quede enganchado el scroll. Nunca un `position: fixed` suelto dentro de una zona con scroll.
- **Confirmaciones** («¿Borrar…?»): `if (!await confirmar("¿…?")) return;` (`src/confirmar.jsx`). Nunca `window.confirm`.
- **Móvil primero**: la mayoría se usa en iPhone. Botones de al menos 44 px, nada que se salga del ancho (fechas incluidas),
  el botón principal siempre visible, y probar a tamaño de iPhone **con** `<meta name="viewport">` antes de dar algo por terminado.

## Antes de dar un cambio por terminado
- `npm test` (dentro de `ticketera-app/`): pasa todos los `*.test.mjs` a la vez. `src/estilo.test.mjs` falla si aparece otra tipografía o una ventana fuera de `<Capa>`,
  y `src/codigo.test.mjs` si se usa algo sin importar o la CSP bloquearía algo (los `<script>` van en archivos de `public/`, no escritos en el HTML).
- `npx vite build` sin errores.
- Subir `APP_VERSION` en `src/App.jsx` (formato `AAAA.MM.DDx`).
- Cambios de base de datos: migración nueva en `supabase/migrations/` y probarla con una transacción que se deshace antes de publicar.
- No subir a `main` sin que el usuario lo pida.

## Estándares de calidad (legal, seguridad, SEO, rendimiento, accesibilidad)
- Están en `docs/standards/web-quality.md`, con la **checklist antes de publicar**. Repasar qué apartados afectan a cada página, formulario, ruta o integración nueva.
- Rutas privadas (compras, entradas, paneles): siempre `noindex`. Proveedor o dato personal nuevo: actualizar `public/legal.html`.
- Analítica o píxeles de terceros: solo tras banner de consentimiento (hoy no hay ninguno, por eso no hay banner).
- CI: `.github/workflows/calidad.yml` pasa pruebas y compilación en cada subida.
