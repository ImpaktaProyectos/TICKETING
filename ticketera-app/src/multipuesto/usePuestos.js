// Puestos de un evento Multipuesto para avisar en Configurar de lo que falta. null = cargando o sin conexión.
import { useEffect, useState } from "react";
import { supabase } from "../supabase";

export function usePuestos(eventoId, refresco) {
  const [d, setD] = useState({ id: null, lista: null });
  useEffect(() => {
    if (!eventoId) return;
    let vivo = true;
    supabase.rpc("puestos_evento", { p_evento: eventoId }).then(({ data, error }) => { if (vivo && !error) setD({ id: eventoId, lista: data || [] }); }, () => {});
    return () => { vivo = false; };
  }, [eventoId, refresco]);
  return d.id === eventoId ? d.lista : null;
}
