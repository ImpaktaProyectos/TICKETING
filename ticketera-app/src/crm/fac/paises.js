// Países que se reconocen al identificar a un cliente de fuera de España. Misma lista que supabase/functions/_shared/verifactu.js
// (la prueba verifactu.test.mjs comprueba que coinciden).
export const PAISES = ["España", "Alemania", "Andorra", "Argentina", "Austria", "Bélgica", "Brasil", "Bulgaria", "Canadá", "Chile", "China", "Chipre", "Colombia", "Croacia", "Dinamarca", "Eslovaquia", "Eslovenia", "Estados Unidos", "Estonia", "Finlandia", "Francia", "Grecia", "Hungría", "Irlanda", "Italia", "Japón", "Letonia", "Lituania", "Luxemburgo", "Malta", "Marruecos", "México", "Noruega", "Países Bajos", "Perú", "Polonia", "Portugal", "Reino Unido", "República Checa", "Rumanía", "Suecia", "Suiza", "Turquía", "Uruguay", "Venezuela"];
const llano = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export const esEspana = (p) => !p || llano(p) === "espana" || p === "ES";
export const paisConocido = (p) => !p || PAISES.some(x => llano(x) === llano(p)) || p === "ES";
// Por qué una venta no lleva IVA. El texto sale en la factura.
export const MOTIVOS = [
  { k: "E1", t: "Exenta por el tipo de actividad (art. 20)", pdf: "Operación exenta de IVA según el artículo 20 de la Ley 37/1992." },
  { k: "E2", t: "Exportación fuera de la UE (art. 21)", pdf: "Operación exenta de IVA según el artículo 21 de la Ley 37/1992." },
  { k: "E3", t: "Asimilada a exportación (art. 22)", pdf: "Operación exenta de IVA según el artículo 22 de la Ley 37/1992." },
  { k: "E4", t: "Zonas francas y depósitos (arts. 23 y 24)", pdf: "Operación exenta de IVA según los artículos 23 y 24 de la Ley 37/1992." },
  { k: "E5", t: "Venta de bienes a una empresa de la UE (art. 25)", pdf: "Entrega intracomunitaria exenta de IVA según el artículo 25 de la Ley 37/1992." },
  { k: "E6", t: "Exenta por otro motivo", pdf: "" },
  { k: "S2", t: "El IVA lo declara el cliente (inversión del sujeto pasivo)", pdf: "Inversión del sujeto pasivo según el artículo 84 de la Ley 37/1992." },
  { k: "N2", t: "Servicio a un cliente de otro país (no sujeta por localización)", pdf: "Operación no sujeta a IVA español por las reglas de localización (artículos 69 y 70 de la Ley 37/1992)." },
  { k: "N1", t: "No sujeta por otro motivo (art. 7)", pdf: "Operación no sujeta a IVA según el artículo 7 de la Ley 37/1992." },
];
export const motivo = (k) => MOTIVOS.find(m => m.k === k) || null;
