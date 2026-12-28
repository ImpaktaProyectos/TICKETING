// ===================== PDF · RESUMEN DEL TRIMESTRE Y MODELOS =====================
// Borrador para revisar: no es el impreso oficial ni sirve para presentar.
import { jsPDF } from "jspdf";
import { eur, fechaES } from "./calculo.js";
const limpia = (s) => String(s ?? "").replace(/\u2212/g, "-").replace(/[^\x00-\xff\u20ac\u2013\u2014\u2026]/gu, "");

// resumen: [[texto, importe]] · avisos: [texto]
export function pdfImpuestos({ modelos = [], anio, tri, emisor, resumen, avisos = [] }) {
  const doc = new jsPDF({ unit: "mm", format: "a4" }), M = 16, W = 210; let y = 20;
  const t = (s, x, o = {}) => { doc.setFont("helvetica", o.b ? "bold" : "normal"); doc.setFontSize(o.s || 9.5); doc.setTextColor(...(o.g ? [95, 102, 114] : [21, 23, 28])); doc.text(limpia(s), x, y, { align: o.a || "left" }); };
  const salto = (h) => { if (y + h > 280) { doc.addPage(); y = 20; } };
  const linea = () => { doc.setDrawColor(225, 228, 233); doc.line(M, y + 2, W - M, y + 2); };
  const parrafo = (s, o) => doc.splitTextToSize(limpia(s), W - M * 2).forEach(l => { salto(6); t(l, M, o); y += 5; });
  t(resumen ? `Resumen ${tri ? `${tri}.º trimestre` : "del año"} ${anio}` : `Modelo ${modelos[0].k} · ${tri}.º trimestre ${anio}`, M, { b: 1, s: 16 }); y += 6;
  t([emisor?.razon_social, emisor?.nif].filter(Boolean).join(" · "), M, { g: 1 }); y += 5;
  parrafo("Estimación para revisar con la gestoría. No es el impreso oficial de la Agencia Tributaria.", { g: 1, s: 8.5 }); y += 4;
  (resumen || []).forEach(([a, b]) => { salto(8); t(a, M); t(eur(b), W - M, { b: 1, a: "right" }); linea(); y += 7; });
  modelos.forEach(m => {
    salto(28); y += 6; t(`Modelo ${m.k} · ${m.t}`, M, { b: 1, s: 12 }); t(eur(m.presentado ? m.presentado.importe : m.pagar || m.compensar || 0), W - M, { b: 1, s: 12, a: "right" }); y += 5;
    t(m.presentado ? `Presentado el ${fechaES(m.presentado.fecha)}` : `${!m.pagar && m.compensar > 0 ? "A compensar" : "A pagar"} · plazo ${fechaES(m.plazo)}`, M, { g: 1, s: 8.5 }); y += 7;
    m.casillas.filter(c => !c.oculta && (c.v || c.total)).forEach(c => { salto(8); t(c.n, M, { g: 1 }); t(c.t, M + 12, { b: c.total }); t(c.unidades ? String(c.v) : eur(c.v), W - M, { b: c.total, a: "right" }); linea(); y += 7; });
    [...m.faltas, ...m.avisos].forEach(a => parrafo(`Aviso: ${a}`, { g: 1, s: 8.5 }));
  });
  if (avisos.length) { salto(20); y += 8; t("Por completar o comprobar", M, { b: 1, s: 12 }); y += 7; avisos.forEach(a => parrafo(`– ${a}`)); }
  return doc;
}
