// ===================== REGLAS FISCALES POR AÑO =====================
// Porcentajes, topes y plazos en un solo sitio. Al empezar un año nuevo hay que añadirlo aquí tras comprobarlo en la AEAT:
// un año que no está NO se calcula con las reglas de otro.
const COMUN = { iva: 21, dificil: 5, dificilTope: 2000, pct130: 20, pct130Reducido: null, pct202: 18 };
const REGLAS = {
  2025: COMUN,
  2026: COMUN,
  2027: { ...COMUN, pct130Reducido: 19 },   // RDL 43/2026: 19 % si la cifra de negocios no llega a 250.000 €
};
export const reglas = (anio) => REGLAS[anio] || null;
// Años cuyo diseño de fichero de la AEAT está comprobado. Cada enero hay que revisarlo antes de añadir el año.
const FICHEROS = new Set([2026, 2027]);
export const disenoComprobado = (anio) => FICHEROS.has(anio);

// Fin de semana → lunes. Los festivos no se tienen en cuenta.
const habil = (a, m, d) => { const x = new Date(Date.UTC(a, m - 1, d)), s = x.getUTCDay(); if (s === 6) x.setUTCDate(d + 2); if (s === 0) x.setUTCDate(d + 1); return x.toISOString().slice(0, 10); };
export function plazo(modelo, anio, tri) {
  if (modelo === "390") return habil(anio + 1, 1, 30);
  if (modelo === "190" || modelo === "180") return habil(anio + 1, 1, 31);
  if (modelo === "347") return habil(anio + 1, 2, new Date(Date.UTC(anio + 1, 2, 0)).getUTCDate());
  if (modelo === "202") return tri === 1 ? habil(anio, 4, 20) : tri === 3 ? habil(anio, 10, 20) : tri === 4 ? habil(anio, 12, 20) : null;
  if (tri < 4) return habil(anio, tri * 3 + 1, 20);
  return modelo === "303" || modelo === "130" ? habil(anio + 1, 1, 30) : habil(anio + 1, 1, 20);
}
