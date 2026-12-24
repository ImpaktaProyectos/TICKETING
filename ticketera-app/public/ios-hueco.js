// Solo en la app instalada en iPhone/iPad (navigator.standalone). Compara la pantalla real con lo que iOS deja
// a los elementos fijos; si falta un trozo, pone la marca «ios-hueco» (ver index.html). Nunca se estira nada hacia ese trozo: iOS no lo dibuja.
(function () {
  if (!window.navigator.standalone) return;
  var raiz = document.documentElement, sonda;
  function medir() {
    if (!document.body) return;
    if (!sonda) { sonda = document.createElement("div"); sonda.setAttribute("aria-hidden", "true"); sonda.style.cssText = "position:fixed;top:0;left:0;width:1px;height:100%;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;z-index:-1"; document.body.appendChild(sonda); }
    var vertical = window.matchMedia("(orientation: portrait)").matches;
    var ancho = vertical ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    var alto = vertical ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    if (Math.abs(window.innerWidth - ancho) > 2) alto = window.innerHeight;   // iPad en pantalla dividida: no ocupa toda la pantalla
    var hueco = Math.round(alto - sonda.getBoundingClientRect().height);
    // Con la barra de la hora opaca (margen superior 0) es normal medir menos que la pantalla: ahí no falta nada
    var arriba = parseFloat(getComputedStyle(sonda).paddingTop) || 0;
    hueco = arriba > 0 && hueco > 0 && hueco < 160 ? hueco : 0;
    raiz.classList.toggle("ios-hueco", hueco > 0);
  }
  function luego() { medir(); setTimeout(medir, 350); setTimeout(medir, 1000); }
  document.addEventListener("DOMContentLoaded", luego);
  window.addEventListener("load", luego);
  window.addEventListener("resize", luego);
  window.addEventListener("orientationchange", luego);
  window.addEventListener("pageshow", luego);
  document.addEventListener("visibilitychange", luego);
  document.addEventListener("focusout", function () { setTimeout(luego, 300); });   // al cerrar el teclado iOS descoloca lo fijo
  if (window.visualViewport) window.visualViewport.addEventListener("resize", luego);
})();
