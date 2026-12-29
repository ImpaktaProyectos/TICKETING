// ===================== PLANO DE LA SALA · VISOR =====================
// El plano normal o en 3D, con los mismos botones (centrar y pantalla completa) en el TPV y en la web de reservas.
// Si el equipo no puede con el 3D, enseña el plano normal y lo dice.
import React, { lazy, Suspense, useEffect, useState } from "react";
import { Capa } from "../Capa";
import { Plano, TEMA_APP } from "./Plano";

// Sin conexión y sin haberlo abierto antes, el 3D no se puede descargar: se avisa y se queda el plano normal
const Sin3D = ({ onFallo }) => { useEffect(() => { onFallo?.(); }, []); return null; };
const Plano3D = lazy(() => import("./Plano3D").catch(() => ({ default: Sin3D })));
const trazo = { centrar: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v4M12 18v4M2 12h4M18 12h4", ampliar: "M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5", cerrar: "M6 6l12 12M18 6L6 18" };

export function Visor({ vista, altura, tema: t0, modo = "ver", alTocar, ...p }) {
  const [centrar, setCentrar] = useState(0);
  const [completa, setCompleta] = useState(false);
  const [fallo, setFallo] = useState(false);
  const tema = React.useMemo(() => ({ ...TEMA_APP, ...(t0 || {}) }), [t0]);
  const tresD = vista === "3d" && !fallo;
  useEffect(() => { if (!completa) return; const k = (e) => { if (e.key === "Escape") setCompleta(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [completa]);
  const tocar = (e) => { if (modo === "publico") setCompleta(false); alTocar?.(e); };
  const boton = (n, label, f) => <button key={n} type="button" onClick={f} aria-label={label} title={label} style={{ width: 44, height: 44, padding: 0, borderRadius: 14, border: `1px solid ${tema.pared}`, background: "rgba(20,22,29,.92)", color: "#eceef5", display: "grid", placeItems: "center", cursor: "pointer" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={trazo[n]} /></svg></button>;
  const dibujo = (alto) => tresD
    ? <Suspense fallback={<div style={{ height: alto, display: "grid", placeItems: "center", color: tema.muted, fontSize: 14 }}>Preparando el 3D…</div>}><Plano3D {...p} modo={modo} tema={tema} altura={alto} centrar={centrar} alTocar={tocar} onFallo={() => setFallo(true)} /></Suspense>
    : <Plano {...p} modo={modo} tema={t0} altura={alto} alTocar={tocar} />;
  const todo = (alto) => <div style={{ position: "relative", borderRadius: completa ? 0 : 20, overflow: "hidden", background: tema.fondo }}>
    {dibujo(alto)}
    <div style={{ position: "absolute", ...(tresD || completa ? { right: 8, top: completa ? "calc(8px + env(safe-area-inset-top))" : 8 } : { left: 8, bottom: 8 }), display: "grid", gap: 8 }}>
      {boton(completa ? "cerrar" : "ampliar", completa ? "Salir de pantalla completa" : "Pantalla completa", () => setCompleta(!completa))}
      {tresD && boton("centrar", "Centrar la sala", () => setCentrar(c => c + 1))}
    </div>
  </div>;
  return <>
    {completa ? <><div style={{ height: altura }} /><Capa><div role="dialog" aria-modal="true" aria-label="Plano de la sala" style={{ position: "fixed", inset: 0, zIndex: 80, background: tema.fondo, color: tema.texto }}>{todo("100dvh")}</div></Capa></> : todo(altura)}
    {fallo && vista === "3d" && <p role="status" style={{ fontSize: 13, color: "var(--muted)", margin: "8px 4px 0" }}>Este dispositivo no puede mostrar el 3D ahora mismo. Se enseña el plano normal.</p>}
    {tresD && !completa && <p style={{ fontSize: 13, color: "var(--muted)", margin: "8px 4px 0" }}>Arrastra para girar. Con dos dedos o la rueda del ratón, acerca y mueve la sala.</p>}
  </>;
}
