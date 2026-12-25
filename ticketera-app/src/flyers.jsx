// ===================== FLYERS DE LOS EVENTOS =====================
// El flyer que cada evento tiene en su página de venta (CRM › Entradas), para reconocerlo de un vistazo en el inicio y en el CRM.
// Se guardan las direcciones en el equipo: al abrir la app salen al momento, y sin internet no se pierde nada (queda el icono).
import React, { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { scopedKey } from "./db";

const clave = () => scopedKey("tixfast_flyers");   // cada cuenta, los suyos
const leer = () => { try { return JSON.parse(localStorage.getItem(clave()) || "{}") || {}; } catch { return {}; } };
let pedido = { k: "", t: 0 };
const avisar = () => window.dispatchEvent(new Event("tixfast-flyers"));
const guardar = (o) => { try { localStorage.setItem(clave(), JSON.stringify(o)); } catch {} avisar(); };

async function cargar() {
  const k = clave();
  if (pedido.k === k && Date.now() - pedido.t < 20000) return;   // varias pantallas a la vez: una sola consulta
  pedido = { k, t: Date.now() };
  try {
    const { data, error } = await supabase.from("ticket_web_eventos").select("evento_id, flyer_url");
    if (error) throw error;
    if (clave() === k) guardar(Object.fromEntries((data || []).filter(x => x.flyer_url).map(x => [x.evento_id, x.flyer_url])));
  } catch { pedido = { k: "", t: 0 }; }
}
// Al subir, cambiar o quitar un flyer: se ve en toda la app sin recargar
export function anotarFlyer(eventoId, url) { const o = leer(); if (url) o[eventoId] = url; else delete o[eventoId]; guardar(o); }

export function useFlyers() {
  const [f, setF] = useState(leer);
  useEffect(() => {
    const al = () => setF(leer());
    window.addEventListener("tixfast-flyers", al); cargar();
    return () => window.removeEventListener("tixfast-flyers", al);
  }, []);
  return f;
}

// Miniatura vertical (como un cartel). Si no hay flyer, o la imagen no carga, se ve «reserva» (o nada)
export function Flyer({ url, w = 48, h = Math.round(w * 1.25), radio = 12, reserva = null, style }) {
  const [mal, setMal] = useState(null);
  if (!url || mal === url) return reserva;
  return <img src={url} alt="" loading="lazy" decoding="async" onError={() => setMal(url)} style={{ width: w, height: h, borderRadius: radio, objectFit: "cover", flexShrink: 0, display: "block", boxShadow: "0 0 0 1px var(--line), 0 8px 18px -10px rgba(0,0,0,.6)", ...style }} />;
}
