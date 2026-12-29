// ===================== ACABADO DE VIDRIO DE TIXFAST =====================
// Una sola capa visual para el TPV, el CRM y todas sus ventanas: fondo con luz suave, superficies translúcidas,
// borde interior brillante y sombras. Aquí están TODOS los valores: para retocar el aspecto se cambia aquí, no pantalla a pantalla.
//   --surface / --surface2  tarjetas y controles (translúcidos: dejan ver la luz del fondo)
//   --hoja                  ventanas y hojas (más densas, para leer bien encima de otra pantalla)
//   --barra                 cabeceras, menú lateral y barra de abajo
//   --solido                lo que tiene que tapar lo que pasa por debajo (cabeceras de tabla, desplegables)
//   --fondo                 fondo de pantalla
// El desenfoque real (backdrop-filter) va SOLO en barras y ventanas: en las tarjetas que hacen scroll, el iPhone las deja sin pintar.

export const VIDRIO_OSCURO = {
  "--bg": "#0a0b10", "--surface": "rgba(255,255,255,.055)", "--surface2": "rgba(255,255,255,.075)", "--line": "rgba(255,255,255,.11)", "--text": "#f3f4f8", "--muted": "#a0a6b8",
  "--hoja": "rgba(27,29,38,.86)", "--barra": "rgba(22,24,32,.74)", "--solido": "#1b1d26",
  "--sombra": "inset 0 1px 0 rgba(255,255,255,.07), 0 1px 2px rgba(0,0,0,.25), 0 14px 32px -18px rgba(0,0,0,.65)",
  "--sombra-alta": "inset 0 1px 0 rgba(255,255,255,.14), 0 24px 70px -12px rgba(0,0,0,.7)",
  "--activo": "rgba(255,255,255,.13)", "--velo": "rgba(6,7,11,.5)",
  "--fondo": "radial-gradient(70vmax 46vmax at 8% -14%, rgba(255,90,60,.20), transparent 70%), radial-gradient(60vmax 50vmax at 104% 4%, rgba(96,165,250,.13), transparent 70%), radial-gradient(70vmax 44vmax at 62% 116%, rgba(255,90,60,.09), transparent 70%), #0a0b10",
};
export const VIDRIO_CLARO = {
  "--bg": "#eef0f4", "--surface": "rgba(255,255,255,.74)", "--surface2": "rgba(118,124,142,.075)", "--line": "rgba(21,23,26,.10)", "--text": "#15171a", "--muted": "#5c616b",
  "--hoja": "rgba(250,250,252,.9)", "--barra": "rgba(255,255,255,.62)", "--solido": "#f7f8fa",
  "--sombra": "inset 0 1px 0 rgba(255,255,255,.9), 0 1px 2px rgba(15,17,22,.05), 0 16px 34px -20px rgba(15,17,22,.24)",
  "--sombra-alta": "inset 0 1px 0 #fff, 0 24px 70px -16px rgba(15,17,22,.35)",
  "--activo": "rgba(255,255,255,.95)", "--velo": "rgba(40,44,54,.28)",
  "--fondo": "radial-gradient(70vmax 46vmax at 8% -14%, rgba(255,90,60,.17), transparent 70%), radial-gradient(60vmax 50vmax at 104% 4%, rgba(96,165,250,.20), transparent 70%), radial-gradient(70vmax 44vmax at 62% 116%, rgba(255,90,60,.08), transparent 70%), #eef0f4",
};
const vars = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(";");

// Para los objetos de estilo compartidos (S del TPV, C del CRM, R de reservados)
export const DESENFOQUE = "blur(26px) saturate(1.7)";
export const vidrio = { backdropFilter: DESENFOQUE, WebkitBackdropFilter: DESENFOQUE };
// Barra de abajo flotante (móvil): el contenido pasa por debajo, así que es casi opaca (se lee aunque el equipo no desenfoque). HUECO_NAV es lo que hay que dejar libre al final del scroll.
export const HUECO_NAV = "calc(82px + env(safe-area-inset-bottom))";
export const NAV_FLOTANTE = { position: "absolute", left: 8, right: 8, bottom: "var(--nav-abajo, max(8px, calc(env(safe-area-inset-bottom) - 14px)))", zIndex: 18, height: 64, boxSizing: "border-box", display: "flex", padding: 4, borderRadius: 26, background: "color-mix(in srgb, var(--solido) 93%, transparent)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)", ...vidrio };

// Barra de pestañas (Informes): el mismo vidrio que la barra de abajo, pegada arriba al bajar
export const PESTANAS = { position: "sticky", top: 6, zIndex: 12, display: "grid", padding: 4, marginBottom: 18, maxWidth: 560, borderRadius: 24, background: "color-mix(in srgb, var(--solido) 88%, transparent)", border: "1px solid var(--line)", boxShadow: "var(--sombra-alta)", ...vidrio };
export const PESTANA_ACTIVA = { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: 19, background: "var(--activo)", boxShadow: "var(--sombra)", transition: "transform 240ms var(--sale)" };

// Botón redondo a la derecha de la barra de abajo (el «+» del CRM); la barra se encoge para dejarle sitio y así nunca tapa contenido.
export const NAV_CON_BOTON = { ...NAV_FLOTANTE, right: 80 };
export const BOTON_NAV = { position: "absolute", right: 8, bottom: NAV_FLOTANTE.bottom, zIndex: 18, width: 64, height: 64, borderRadius: 32 };
// Casilla de las rejillas «Más» (TPV y CRM)
export const CASILLA = { position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 96, padding: "12px 6px", borderRadius: 22, border: "1px solid var(--line)", background: "var(--surface2)", boxShadow: "var(--sombra)", color: "var(--text)", cursor: "pointer", font: "inherit", fontSize: 13, fontWeight: 640 };

const VENTANA = `.tx-capa [style*="position: fixed"][style*="inset: 0px"][style*="background: rgba(0, 0, 0"]`;
export const VIDRIO_CSS = `
:root{${vars(VIDRIO_OSCURO)};--accent:#ff5a3c;--green:#22d3a6;--amber:#ffb400;--red:#ff4d4d;--sale:cubic-bezier(.23,1,.32,1);--cajon:cubic-bezier(.32,.72,0,1);color-scheme:dark}
/* Dentro de una ventana las superficies son más densas: siempre se lee, haya lo que haya detrás */
.tx-capa{--surface:var(--hoja)}
/* …menos en una pantalla completa con su propio fondo (Panel TIXFAST) */
.tx-capa .tx-pantalla{--surface:${VIDRIO_OSCURO["--surface"]}}
option,optgroup{background:var(--solido);color:var(--text)}

/* Tarjetas: brillo en el borde de arriba y sombra suave, también en las que cada pantalla dibuja a mano */
:is(div,section,article,form,label)[style*="background: var(--surface);"][style*="1px solid var(--line)"]{box-shadow:var(--sombra)}

/* Ventanas: lo de detrás se desenfoca y la ventana entra con suavidad */
${VENTANA}{background:var(--velo)!important;backdrop-filter:${DESENFOQUE};-webkit-backdrop-filter:${DESENFOQUE};animation:txVelo 200ms ease-out}
${VENTANA}>*{animation:txEntraVentana 260ms var(--sale)}
.tx-capa>[style*="var(--velo)"]:not(.hoja-fondo){animation:txVelo 200ms ease-out}
.tx-capa>[style*="var(--velo)"]:not(.hoja-fondo)>:not(.sheet-anim):not(.hoja){animation:txEntraVentana 260ms var(--sale)}
@keyframes txVelo{from{opacity:0}}
@keyframes txEntraVentana{from{opacity:0;transform:translateY(14px) scale(.975)}}

/* Cambio de sección: la pantalla nueva entra con un gesto corto */
.tx-vista{animation:txVista 240ms var(--sale)}
@keyframes txVista{from{opacity:0;transform:translateY(8px)}}

/* Botones: respuesta al dedo y, con ratón, un poco más de luz. El botón principal lleva volumen */
button{transition:transform 140ms var(--sale),background-color 160ms ease,border-color 160ms ease,color 160ms ease,box-shadow 160ms ease,filter 160ms ease}
button:not(:disabled):active{transform:scale(.97)}
button:disabled{cursor:not-allowed}
button[style*="background: var(--accent)"]:not(:disabled){background-image:linear-gradient(180deg,rgba(255,255,255,.10),rgba(0,0,0,.10))!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.32),0 8px 20px -10px rgba(255,90,60,.75)}
@media (hover:hover) and (pointer:fine){
  button:not(:disabled):hover{filter:brightness(1.1)}
}
/* Campos: al escribir se iluminan con el color de la marca */
input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]),select,textarea{transition:border-color 160ms ease,box-shadow 160ms ease}
:is(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea):focus{border-color:color-mix(in srgb,var(--accent) 70%,transparent)!important;box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent)}
::selection{background:color-mix(in srgb,var(--accent) 45%,transparent)}

/* TPV: teclas de producto como piezas de cristal de color */
.tile{box-shadow:inset 0 1px 0 rgba(255,255,255,.38),inset 0 -14px 26px -18px rgba(0,0,0,.45),0 12px 24px -14px rgba(0,0,0,.75);transition:transform 90ms ease,box-shadow 180ms ease,filter 160ms ease}
.tile::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,.17),rgba(255,255,255,0) 46%)}
.tile:not(:disabled):active{transform:scale(.955)}
.tile:disabled::before{display:none}
.tile:disabled{box-shadow:inset 0 0 0 1px var(--line)}
/* El contador salta al vender: confirma de un vistazo que el toque ha entrado */
.tx-salta{animation:txSalta 220ms var(--sale)}
@keyframes txSalta{from{transform:scale(1.35)}}
/* Listas de Configurar e Informes: línea fina entre filas y respuesta al dedo sin encoger la fila entera */
.aj-grupo>*+*{border-top:1px solid var(--line)!important}
.aj-ico{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;flex-shrink:0;background:var(--surface2);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
button.aj-fila{transition:background-color 160ms ease}
button.aj-fila:not(:disabled):active{transform:none;background:var(--activo)!important}
button.aj-fila:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;border-radius:20px}
.aj-chips{display:flex;gap:8px;overflow-x:auto;margin:0 -12px 16px;padding:2px 12px;scrollbar-width:none}
.aj-chips::-webkit-scrollbar{display:none}
@media (hover:hover) and (pointer:fine){button.aj-fila:not(:disabled):hover{filter:none;background:var(--surface2)!important}}
@media (prefers-reduced-motion:reduce){.aj-pastilla{transition:none!important}}
/* Personalizador del ticket: lo último que se ha cambiado se marca un momento en la vista previa */
[data-foco="nombre"] [data-z="nombre"],[data-foco="recinto"] [data-z="recinto"],[data-foco="sub"] [data-z="sub"],[data-foco="logo"] [data-z="logo"],[data-foco="producto"] [data-z="producto"],[data-foco="precio"] [data-z="precio"],[data-foco="fecha"] [data-z="fecha"],[data-foco="hora"] [data-z="hora"],[data-foco="numero"] [data-z="numero"],[data-foco="mensaje"] [data-z="mensaje"],[data-foco="final"] [data-z="final"]{outline:3px solid #ff5a3c;outline-offset:2px;border-radius:3px}
/* Avisos: bajan desde arriba, como en el iPhone */
.tx-aviso{animation:txAviso 320ms var(--cajon)}
@keyframes txAviso{from{opacity:0;transform:translate(-50%,-130%)}}

/* Lector de QR: la ficha del resultado sube y el borde se ilumina */
.qr-ficha{animation:qrFicha 220ms var(--sale)}
.qr-borde{animation:txVelo 120ms ease-out}
@keyframes qrFicha{from{opacity:0;transform:translateY(46px)}}
@media (prefers-reduced-motion:reduce){.qr-ficha{animation:txVelo 120ms ease-out}}

/* Si el equipo pide menos transparencia, todo pasa a colores lisos */
@media (prefers-reduced-transparency:reduce){
  :root,.crm-raiz,.tx-capa .tx-pantalla{--surface:var(--solido)!important;--hoja:var(--solido)!important;--barra:var(--solido)!important;--fondo:var(--bg)!important}
  *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
}
@media (prefers-reduced-motion:reduce){button:not(:disabled):active,.tile:not(:disabled):active{transform:none}}
@media print{.tx-capa{box-shadow:none}}
`;
