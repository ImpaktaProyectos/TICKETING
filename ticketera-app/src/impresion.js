// ===================== IMPRIMIR DESDE EL MÓVIL EN EL ORDENADOR DE UNA CAJA =====================
// El navegador del móvil no puede hablar con la impresora de otro equipo: deja el ticket en un buzón
// (ticket_impresiones) y el ordenador que está en esa caja lo recoge y lo imprime.
//  · Solo se manda si hay un ordenador conectado a la caja; si no, se imprime en este equipo, como siempre.
//  · Cada ticket se entrega una sola vez, aunque haya dos ordenadores en la misma caja.
import { useEffect, useRef, useState } from "react";
import { supabase, uid } from "./supabase";
import { deviceName } from "./db";
import { esMovilOTableta, debeRecoger, aligerar } from "./impresionReglas";
export { esMovilOTableta };

// El ordenador mira el buzón al momento (aviso en directo) y, por si el aviso no llega, cada 8 s: siempre antes de que el móvil deje de esperar
const LATIDO = 15000, RECOGER = 8000, ESPERA = 12000;
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const pausa = (ms) => new Promise(r => setTimeout(r, ms));
const conTope = (p, ms = 8000) => Promise.race([p, pausa(ms).then(() => ({ error: { message: "sin respuesta" } }))]);
const rpc = (fn, args) => conTope(Promise.resolve(supabase.rpc(fn, args)).catch(e => ({ error: e })));

export function useImpresion({ ev, punto, role, isMobile, online, activa, onImprimir, flash }) {
  const [conectadas, setConectadas] = useState({});            // caja → nº de ordenadores conectados
  const [destino, setDestinoSt] = useState(() => leer("tixfast.imprimir.en") || "auto");   // auto | aqui
  const [elegido, setElegido] = useState(() => leer("tixfast.imprimir.recoger"));          // si | no | null
  const [fallidos, setFallidos] = useState([]);                // tickets que nadie ha recogido
  const ult = useRef({}); ult.current = { onImprimir, flash };
  const recoge = debeRecoger({ elegido, role, movil: esMovilOTableta() });
  const eventoId = ev.id, puntoId = punto?.id;

  /* ---------- Ordenador: recoger e imprimir ---------- */
  useEffect(() => {
    if (!recoge || !activa || !role || role === "validador" || !eventoId || !puntoId || !online) return;
    let vivo = true, ocupado = false, otra = false, hayTabla = true; const equipo = deviceName();
    const recoger = async () => {
      if (!vivo || !hayTabla) return;
      if (ocupado) { otra = true; return; }
      ocupado = true;
      const { data, error } = await rpc("impresion_recoger", { p_punto: puntoId, p_equipo: equipo });
      ocupado = false;
      if (error?.code === "PGRST202") { hayTabla = false; return; }   // la base de datos aún no lo tiene
      // Lo ya entregado se imprime aunque se cambie de caja en este instante: nadie más lo va a recibir
      (Array.isArray(data) ? data : []).forEach(x => ult.current.onImprimir(x.trabajo, () => { rpc("impresion_hecha", { p_id: x.id }); }));
      if (otra) { otra = false; recoger(); }
    };
    recoger();
    const t = setInterval(recoger, RECOGER);
    const ch = supabase.channel("imp-" + puntoId + "-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_impresiones", filter: `punto_id=eq.${puntoId}` }, recoger)
      .subscribe();
    return () => { vivo = false; clearInterval(t); supabase.removeChannel(ch); rpc("impresora_salir", { p_punto: puntoId, p_equipo: equipo }); };
  }, [recoge, activa, role, eventoId, puntoId, online]);

  /* ---------- Móvil: ¿qué cajas tienen ordenador? ---------- */
  const mira = isMobile && !!role && role !== "validador" && !!eventoId;
  useEffect(() => {
    setConectadas({});
    if (!mira || !online) return;
    let vivo = true, hayTabla = true;
    const ver = async () => {
      if (!hayTabla || document.visibilityState === "hidden") return;
      const { data, error } = await rpc("impresoras_conectadas", { p_evento: eventoId });
      if (!vivo) return;
      if (error) { if (error.code === "PGRST202") hayTabla = false; setConectadas({}); return; }
      setConectadas(Object.fromEntries((Array.isArray(data) ? data : []).map(x => [x.punto_id, x.equipos])));
    };
    ver(); const t = setInterval(ver, LATIDO);
    document.addEventListener("visibilitychange", ver);
    return () => { vivo = false; clearInterval(t); document.removeEventListener("visibilitychange", ver); };
  }, [mira, online, eventoId]);

  const aDistancia = (pid) => mira && !recoge && online && destino === "auto" && !!conectadas[pid];

  const fallo = (x) => setFallidos(l => l.some(y => y.id === x.id) ? l : [...l, x]);
  const enviar = async (job, pid, nombre, id = uid()) => {
    const x = { id, job, pid, nombre };
    const { error } = await rpc("impresion_enviar", { p_id: id, p_punto: pid, p_trabajo: aligerar(job), p_origen: deviceName() });
    if (error) { fallo(x); return; }
    const fin = Date.now() + ESPERA; let estado = "pendiente";
    while (Date.now() < fin) {
      await pausa(900);
      const { data } = await conTope(Promise.resolve(supabase.from("ticket_impresiones").select("estado").eq("id", id).maybeSingle()).catch(() => ({})));
      estado = data?.estado || estado;
      if (estado === "impreso") { ult.current.flash(`Ticket enviado a la impresora de ${nombre}`); return; }
      if (estado === "anulado") return;
    }
    if (estado === "recibido") ult.current.flash(`El ordenador de ${nombre} tiene el ticket, pero falta aceptar la ventana de impresión`, "warn");
    else fallo(x);
  };
  // Nadie lo ha recogido: volver a mandarlo o sacarlo por este móvil (antes se retira del buzón, para que no salga dos veces)
  const reintentar = () => { const l = fallidos; setFallidos([]); l.forEach(x => enviar(x.job, x.pid, x.nombre, x.id)); };
  const imprimirAqui = async () => {
    const l = fallidos; setFallidos([]); let yaSalieron = 0;
    for (const x of l) {
      const { data, error } = await rpc("impresion_anular", { p_id: x.id });
      if (!error && data === false) {
        const { data: d } = await conTope(Promise.resolve(supabase.from("ticket_impresiones").select("estado").eq("id", x.id).maybeSingle()).catch(() => ({})));
        if (d && d.estado !== "pendiente" && d.estado !== "anulado") { yaSalieron++; continue; }
      }
      ult.current.onImprimir(x.job);
      if (error) ult.current.flash("Sin conexión con el ordenador: comprueba que el ticket no haya salido también allí", "warn");
    }
    if (yaSalieron) ult.current.flash(yaSalieron === 1 ? "Ese ticket ya lo había recogido el ordenador" : `${yaSalieron} tickets ya los había recogido el ordenador`);
  };

  return {
    conectadas, aDistancia, enviar, destino, setDestino: (v) => { guardar("tixfast.imprimir.en", v); setDestinoSt(v); },
    recoge, setRecoge: (v) => { guardar("tixfast.imprimir.recoger", v ? "si" : "no"); setElegido(v ? "si" : "no"); },
    fallidos, reintentar, imprimirAqui, descartar: () => setFallidos([]),
  };
}
