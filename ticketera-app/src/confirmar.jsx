// ===================== ¿SEGURO? · CONFIRMACIONES CON EL ASPECTO DE LA APP =====================
// Sustituye a window.confirm (la ventana gris del navegador). Uso, dentro de una función async:
//   if (!await confirmar("¿Borrar «Barra 1»? No se puede deshacer.")) return;
// La primera frase (hasta el primer «?») es el título y el resto, la explicación. El botón dice lo que va a pasar.
import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Capa } from "./Capa";

const ROJO = /^(borrar|eliminar|anular|desvincular|rechazar|vaciar|deshacer|desactivar|cancelar)/i;
// «¿Borrar el código X? No se puede deshacer.» → { titulo, texto, si: "Borrar", peligro: true }
export function partirPregunta(pregunta) {
  const t = String(pregunta || "").trim();
  // El título acaba en el «?» que cierra la primera pregunta. Si hay texto delante («Tienes cambios sin guardar. ¿Salir?»), la pregunta es el título.
  const ini = t.indexOf("¿"), fin = ini < 0 ? -1 : t.indexOf("?", ini);
  if (fin < 0) return { titulo: t, texto: "", si: "Sí, seguir", peligro: false };
  const titulo = t.slice(ini, fin + 1), texto = [t.slice(0, ini).trim(), t.slice(fin + 1).trim()].filter(Boolean).join("\n\n");
  const verbo = (titulo.match(/^¿(?:seguro que quieres )?([a-záéíóúñ]+(?:r|rlo|rla))\b/i) || [])[1];
  const si = verbo ? verbo[0].toUpperCase() + verbo.slice(1) : "Seguir";
  return { titulo, texto, si: `Sí, ${si.toLowerCase()}`, peligro: !!verbo && ROJO.test(verbo) };
}

function Pregunta({ titulo, texto, si, peligro, onFin }) {
  const no = useRef(null);
  useEffect(() => {
    const antes = document.activeElement;
    no.current?.focus({ preventScroll: true });
    const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); onFin(false); } };
    document.addEventListener("keydown", tecla, true);
    return () => { document.removeEventListener("keydown", tecla, true); antes?.focus?.({ preventScroll: true }); };
  }, []);
  const btn = { width: "100%", minHeight: 52, borderRadius: 14, fontFamily: "inherit", fontWeight: 680, fontSize: 16, cursor: "pointer" };
  return (<Capa>
    <div onClick={() => onFin(false)} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,.6)", display: "grid", placeItems: "center", padding: 16 }}>
      <div role="alertdialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 420, maxHeight: "85dvh", overflowY: "auto", boxSizing: "border-box", background: "var(--surface, #14161d)", color: "var(--text, #eceef5)", border: "1px solid var(--line, #2a2e3a)", borderRadius: 28, padding: 20, boxShadow: "var(--sombra-alta)" }}>
        <div style={{ fontWeight: 680, fontSize: 19, lineHeight: 1.3, overflowWrap: "anywhere" }}>{titulo}</div>
        {texto && <div style={{ fontSize: 14.5, lineHeight: 1.5, color: "var(--muted, #838aa0)", marginTop: 8, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{texto}</div>}
        <button onClick={() => onFin(true)} style={{ ...btn, marginTop: 18, border: "none", background: peligro ? "var(--red, #ff4d4d)" : "var(--accent, #ff5a3c)", color: "#fff" }}>{si}</button>
        <button ref={no} onClick={() => onFin(false)} style={{ ...btn, marginTop: 8, border: "1px solid var(--line, #2a2e3a)", background: "var(--surface2, #1c1f29)", color: "var(--text, #eceef5)" }}>No, volver</button>
      </div>
    </div>
  </Capa>);
}

export function confirmar(pregunta) {
  return new Promise((resolver) => {
    const raiz = createRoot(document.createElement("div"));   // la ventana se dibuja en <Capa>: este hueco no se ve
    let hecho = false;
    const fin = (v) => { if (hecho) return; hecho = true; raiz.unmount(); resolver(v); };
    raiz.render(<Pregunta {...partirPregunta(pregunta)} onFin={fin} />);
  });
}
