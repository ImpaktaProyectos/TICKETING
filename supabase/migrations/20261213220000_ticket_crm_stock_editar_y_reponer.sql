-- STOCK · apuntes que se pueden cambiar (sin borrar nada) y reposiciones durante la noche
--  · sustituye_id: el apunte nuevo que corrige a otro (el viejo queda anulado y se ve en el historial)
--  · origen 'reposicion': género que se mete en las barras durante la noche (del almacén de la sala, de otra barra…).
--    Cuenta igual que una entrada; solo cambia cómo se enseña.
--  · ticket_crm_stock_mov_cambiar: anula el apunte y apunta el bueno en un solo paso (si falla, no cambia nada).

alter table public.ticket_crm_stock_movimientos
  add column if not exists sustituye_id uuid references public.ticket_crm_stock_movimientos(id) on delete set null,
  add column if not exists origen text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ticket_crm_stock_mov_origen_ck') then
    alter table public.ticket_crm_stock_movimientos
      add constraint ticket_crm_stock_mov_origen_ck check (origen is null or (origen = 'reposicion' and tipo = 'entrada'));
  end if;
end $$;

create index if not exists ticket_crm_stock_mov_sustituye_idx on public.ticket_crm_stock_movimientos (sustituye_id) where sustituye_id is not null;

create or replace function public.ticket_crm_stock_mov_cambiar(
  p_id uuid, p_cantidad numeric, p_cajas numeric, p_sueltas numeric, p_coste numeric,
  p_documento text, p_nota text, p_por text, p_clave text
) returns uuid
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v public.ticket_crm_stock_movimientos;
  v_nuevo uuid;
begin
  -- Reintento: si el cambio ya se guardó, no se repite
  select id into v_nuevo from public.ticket_crm_stock_movimientos where owner_id = auth.uid() and clave = p_clave;
  if v_nuevo is not null then return v_nuevo; end if;

  select * into v from public.ticket_crm_stock_movimientos where id = p_id and owner_id = auth.uid();
  if not found or v.tipo = 'anulacion' then raise exception 'Ese apunte no existe' using errcode = 'P0002'; end if;
  if exists (select 1 from public.ticket_crm_stock_movimientos where anula_id = p_id) then
    raise exception 'Ese apunte ya estaba anulado o cambiado' using errcode = 'P0001';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'Cantidad no válida' using errcode = '22023'; end if;

  insert into public.ticket_crm_stock_movimientos (evento_id, articulo_id, tipo, anula_id, creado_por, clave)
  values (v.evento_id, v.articulo_id, 'anulacion', v.id, nullif(left(coalesce(p_por, ''), 40), ''), 'anula-' || v.id);

  insert into public.ticket_crm_stock_movimientos (evento_id, articulo_id, tipo, cantidad, cajas, sueltas, coste_unidad,
    documento, nota, creado_por, clave, documento_id, tras_recuento, origen, sustituye_id)
  values (v.evento_id, v.articulo_id, v.tipo, round(p_cantidad, 3), round(p_cajas, 3), round(p_sueltas, 3),
    case when v.tipo = 'entrada' then round(p_coste, 4) when v.tipo like 'traspaso_%' then v.coste_unidad else null end,
    nullif(left(trim(coalesce(p_documento, '')), 60), ''), nullif(left(trim(coalesce(p_nota, '')), 300), ''),
    nullif(left(coalesce(p_por, ''), 40), ''), p_clave, v.documento_id, v.tras_recuento, v.origen, v.id)
  returning id into v_nuevo;
  return v_nuevo;
end $$;

revoke all on function public.ticket_crm_stock_mov_cambiar(uuid, numeric, numeric, numeric, numeric, text, text, text, text) from public, anon;
grant execute on function public.ticket_crm_stock_mov_cambiar(uuid, numeric, numeric, numeric, numeric, text, text, text, text) to authenticated;
