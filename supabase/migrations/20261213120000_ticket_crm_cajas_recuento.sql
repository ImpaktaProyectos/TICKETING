-- ============ CAJAS SIN TICKETS: recuento antes de pagar y beneficio por caja ============
-- Se cuenta el dinero de la caja (billetes y datáfono) y DESPUÉS se paga al personal desde ella.
-- Por eso la cuenta exacta del efectivo que ha entrado es:
--   efectivo que ha entrado = contado − fondo + lo que ya había salido del cajón cuando se contó
--   · contado antes de pagar (lo normal): lo que había salido es 0
--   · contado después de pagar: se suman esos pagos (ese dinero ya no estaba en el cajón)
-- Ingresos de la caja = efectivo que ha entrado + datáfono; beneficio = ingresos − gastos de la caja.
-- Las cajas ya cerradas no cambian: sin el dato nuevo (salidas_antes null) siguen con la cuenta de antes
-- (todo lo apuntado ya pagado al contar) hasta que se reabran y se vuelvan a cerrar.

alter table public.ticket_crm_cajas
  add column if not exists salidas_antes numeric(12,2) check (salidas_antes is null or (salidas_antes >= 0 and salidas_antes < 100000000)),
  add column if not exists billetes jsonb check (billetes is null or (jsonb_typeof(billetes) = 'object' and length(billetes::text) <= 600)),
  add column if not exists contado_en timestamptz,
  add column if not exists contado_por text check (contado_por is null or length(contado_por) <= 60);

comment on column public.ticket_crm_cajas.salidas_antes is 'Gastos y retiradas que ya habían salido del cajón cuando se contó el efectivo (null: cajas antiguas, todo lo apuntado)';
comment on column public.ticket_crm_cajas.billetes is 'Conteo de billetes y monedas { "50": 3, "0.5": 4 } (solo ayuda: manda el efectivo contado)';

-- Una caja cerrada no cambia su dinero sin reabrirla (ahora también el recuento)
create or replace function public.ticket_crm_cajas_valida() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if new.cobro <> old.cobro or new.evento_id <> old.evento_id then
    raise exception 'La forma de cobro de una caja no se cambia: bórrala y créala otra vez' using errcode = 'P0001';
  end if;
  if old.estado = 'cerrada' and new.estado = 'cerrada' and (new.fondo, new.efectivo, new.datafono, new.facturado, new.salidas_antes, new.billetes)
       is distinct from (old.fondo, old.efectivo, old.datafono, old.facturado, old.salidas_antes, old.billetes) then
    raise exception 'La caja está cerrada: reábrela para cambiar algo' using errcode = 'P0001';
  end if;
  if new.estado = 'cerrada' and old.estado = 'abierta' and coalesce(current_setting('ticket.caja_rpc', true), '') <> '1' then
    raise exception 'Una caja se cierra con el botón «Cerrar caja»' using errcode = 'P0001';
  end if;
  if new.estado = 'abierta' and old.estado = 'cerrada' and coalesce(current_setting('ticket.caja_rpc', true), '') <> '1' then
    raise exception 'Una caja se reabre con el botón «Reabrir»' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.ticket_crm_cajas_valida() from public, anon, authenticated;

-- ---- Cerrar una caja: ahora sabe qué se había pagado ya al contar ----
drop function if exists public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text);
create or replace function public.ticket_crm_caja_cerrar(p_caja uuid, p_efectivo numeric, p_datafono numeric, p_facturado numeric, p_por text, p_salidas_antes numeric default null)
returns jsonb
language plpgsql security invoker set search_path to '' as $$
declare
  c record; ev record;
  v_gastos numeric; v_retiradas numeric; v_antes numeric; v_ef numeric; v_tj numeric;
  v_fecha date; v_concepto text;
begin
  perform set_config('ticket.caja_rpc', '1', true);
  select * into c from public.ticket_crm_cajas where id = p_caja and owner_id = (select auth.uid()) for update;
  if not found then raise exception 'Esa caja no existe' using errcode = 'P0001'; end if;
  if c.estado = 'cerrada' then raise exception 'Esta caja ya está cerrada' using errcode = 'P0001'; end if;
  if p_efectivo is not null and p_efectivo < 0 or p_datafono is not null and p_datafono < 0 or p_facturado is not null and p_facturado < 0
     or p_salidas_antes is not null and p_salidas_antes < 0 then
    raise exception 'Los importes no pueden ser negativos' using errcode = 'P0001';
  end if;
  if c.cobro in ('mixto', 'efectivo') and p_efectivo is null then raise exception 'Falta el efectivo contado' using errcode = 'P0001'; end if;
  if c.cobro in ('mixto', 'datafono') and p_datafono is null then raise exception 'Falta el total del datáfono' using errcode = 'P0001'; end if;

  select coalesce(sum(importe) filter (where tipo = 'gasto'), 0), coalesce(sum(importe) filter (where tipo = 'retirada'), 0)
    into v_gastos, v_retiradas
    from public.ticket_crm_caja_movs where caja_id = c.id and not anulado;

  -- Lo que ya había salido del cajón al contar (nunca más de lo apuntado). Sin dato: todo lo apuntado (cuenta antigua)
  v_antes := case when c.cobro = 'datafono' then 0
                  else round(least(coalesce(p_salidas_antes, c.salidas_antes, v_gastos + v_retiradas), v_gastos + v_retiradas), 2) end;
  v_ef := case when c.cobro = 'datafono' then 0 else round(p_efectivo - c.fondo + v_antes, 2) end;
  v_tj := case when c.cobro = 'efectivo' then 0 else round(p_datafono, 2) end;
  if v_ef < 0 then
    raise exception 'El efectivo no cuadra: hay menos que el fondo de cambio. Revisa lo contado, el fondo y lo apuntado' using errcode = 'P0001';
  end if;

  select fecha into ev from public.ticket_eventos where id = c.evento_id;
  v_fecha := coalesce(ev.fecha::date, current_date);
  v_concepto := left(c.nombre, 140);

  if v_ef > 0 then
    insert into public.ticket_crm_ingresos (owner_id, evento_id, categoria, concepto, importe, fecha, metodo, estado, origen, ref_externa)
    values (c.owner_id, c.evento_id, 'Barras sin tickets', v_concepto || ' · efectivo', v_ef, v_fecha, 'efectivo', 'cobrado', 'caja', 'caja:' || c.id || ':efectivo')
    on conflict (evento_id, ref_externa) do update set importe = excluded.importe, concepto = excluded.concepto, fecha = excluded.fecha,
      categoria = excluded.categoria, metodo = excluded.metodo, estado = 'cobrado', origen = 'caja', actualizado_en = now();
  else
    delete from public.ticket_crm_ingresos where evento_id = c.evento_id and ref_externa = 'caja:' || c.id || ':efectivo';
  end if;
  if v_tj > 0 then
    insert into public.ticket_crm_ingresos (owner_id, evento_id, categoria, concepto, importe, fecha, metodo, estado, origen, ref_externa)
    values (c.owner_id, c.evento_id, 'Barras sin tickets', v_concepto || ' · datáfono', v_tj, v_fecha, 'tarjeta', 'cobrado', 'caja', 'caja:' || c.id || ':tarjeta')
    on conflict (evento_id, ref_externa) do update set importe = excluded.importe, concepto = excluded.concepto, fecha = excluded.fecha,
      categoria = excluded.categoria, metodo = excluded.metodo, estado = 'cobrado', origen = 'caja', actualizado_en = now();
  else
    delete from public.ticket_crm_ingresos where evento_id = c.evento_id and ref_externa = 'caja:' || c.id || ':tarjeta';
  end if;

  update public.ticket_crm_cajas set
    efectivo = case when c.cobro = 'datafono' then null else round(p_efectivo, 2) end,
    datafono = case when c.cobro = 'efectivo' then null else round(p_datafono, 2) end,
    facturado = case when p_facturado is null then null else round(p_facturado, 2) end,
    salidas_antes = case when c.cobro = 'datafono' then null else v_antes end,
    estado = 'cerrada', cerrada_en = now(), cerrada_por = left(nullif(btrim(coalesce(p_por, '')), ''), 60), actualizado_en = now()
  where id = c.id;

  perform set_config('ticket.caja_rpc', '', true);
  return jsonb_build_object('efectivo', v_ef, 'tarjeta', v_tj, 'gastos', v_gastos, 'retiradas', v_retiradas, 'antes', v_antes,
                            'beneficio', round(v_ef + v_tj - v_gastos, 2));
end $$;
revoke all on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text, numeric) from public, anon;
grant execute on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text, numeric) to authenticated;
