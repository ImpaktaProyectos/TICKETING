-- ============ CAJAS SIN TICKETS: contar, pagar desde lo contado y cerrar con lo que queda ============
-- Forma de trabajar al terminar la noche:
--   1. «Contar» (la caja sigue abierta): efectivo y datáfono. Lo apuntado hasta ese momento ya había salido
--      de la caja: se guarda en salidas_antes.
--   2. Se paga a la gente desde la caja: cada pago se descuenta de lo contado.
--   3. «Cerrar»: se teclea el efectivo que queda (cierre_efectivo) y se compara con lo que debería quedar.
-- Los ingresos salen del recuento: efectivo que ha entrado = contado − fondo + salidas_antes; + datáfono.
-- Si no se contó antes (pagos durante la noche), al cerrar se teclea lo que queda y se suman todos los pagos.
--
-- Pagos: se pueden eliminar o cambiar, pero nunca se borra nada. Eliminar = anular (queda quién y cuándo).
-- Cambiar = anular el pago y apuntar el nuevo enlazado al anterior (sustituye_id), en UNA operación.

alter table public.ticket_crm_cajas
  add column if not exists cierre_efectivo numeric(12,2) check (cierre_efectivo is null or (cierre_efectivo >= 0 and cierre_efectivo < 100000000));
comment on column public.ticket_crm_cajas.cierre_efectivo is 'Efectivo que quedaba en la caja al cerrarla (después de pagar). Solo sirve para comprobar';

alter table public.ticket_crm_caja_movs
  add column if not exists sustituye_id uuid references public.ticket_crm_caja_movs(id) on delete set null,
  add column if not exists apuntado_en timestamptz not null default now();
comment on column public.ticket_crm_caja_movs.sustituye_id is 'Pago anulado al que corrige este (historial de cambios)';
comment on column public.ticket_crm_caja_movs.apuntado_en is 'Cuándo se apuntó de verdad (en una corrección, creado_en conserva la hora del pago original)';
create index if not exists ticket_crm_caja_movs_sustituye_idx on public.ticket_crm_caja_movs (sustituye_id) where sustituye_id is not null;

-- Una caja cerrada no cambia su dinero sin reabrirla (también lo que quedaba al cerrar)
create or replace function public.ticket_crm_cajas_valida() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if new.cobro <> old.cobro or new.evento_id <> old.evento_id then
    raise exception 'La forma de cobro de una caja no se cambia: bórrala y créala otra vez' using errcode = 'P0001';
  end if;
  if old.estado = 'cerrada' and new.estado = 'cerrada'
     and (new.fondo, new.efectivo, new.datafono, new.facturado, new.salidas_antes, new.billetes, new.cierre_efectivo, new.contado_en)
       is distinct from (old.fondo, old.efectivo, old.datafono, old.facturado, old.salidas_antes, old.billetes, old.cierre_efectivo, old.contado_en) then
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

-- Lo que ya había salido al contar sigue al día si se elimina o se cambia un pago de antes del recuento
-- (un pago de antes del recuento conserva su hora en creado_en, también cuando se corrige)
create or replace function public.ticket_crm_caja_movs_recuento() returns trigger
language plpgsql security invoker set search_path to '' as $$
declare d numeric := 0; c record;
begin
  if tg_op = 'INSERT' and not new.anulado then d := new.importe;
  elsif tg_op = 'UPDATE' and new.anulado and not old.anulado then d := -old.importe;
  elsif tg_op = 'UPDATE' and old.anulado and not new.anulado then d := new.importe;
  end if;
  if d = 0 then return null; end if;
  select contado_en, salidas_antes, estado into c from public.ticket_crm_cajas where id = new.caja_id;
  if c.contado_en is not null and c.salidas_antes is not null and new.creado_en <= c.contado_en and c.estado = 'abierta' then
    update public.ticket_crm_cajas set salidas_antes = greatest(0, salidas_antes + d) where id = new.caja_id;
  end if;
  return null;
end $$;
drop trigger if exists ticket_crm_caja_movs_recuento on public.ticket_crm_caja_movs;
create trigger ticket_crm_caja_movs_recuento after insert or update on public.ticket_crm_caja_movs
  for each row execute function public.ticket_crm_caja_movs_recuento();
revoke all on function public.ticket_crm_caja_movs_recuento() from public, anon, authenticated;

-- ---- Cambiar un pago: se anula y se apunta el nuevo enlazado, todo o nada ----
create or replace function public.ticket_crm_caja_mov_cambiar(p_id uuid, p_nuevo uuid, p_importe numeric, p_concepto text, p_categoria text, p_crm_gasto uuid, p_por text)
returns jsonb
language plpgsql security invoker set search_path to '' as $$
declare m record; v_por text := left(nullif(btrim(coalesce(p_por, '')), ''), 60);
begin
  if exists (select 1 from public.ticket_crm_caja_movs where id = p_nuevo) then
    return jsonb_build_object('id', p_nuevo, 'repetido', true);    -- el móvil reintentó: ya estaba hecho
  end if;
  select * into m from public.ticket_crm_caja_movs where id = p_id and owner_id = (select auth.uid()) for update;
  if not found then raise exception 'Ese pago no existe' using errcode = 'P0001'; end if;
  if m.anulado then raise exception 'Ese pago ya estaba eliminado o cambiado' using errcode = 'P0001'; end if;
  if p_importe is null or p_importe <= 0 then raise exception 'Pon el importe' using errcode = 'P0001'; end if;
  update public.ticket_crm_caja_movs set anulado = true, anulado_en = now(), anulado_por = v_por where id = m.id;
  insert into public.ticket_crm_caja_movs (id, owner_id, caja_id, evento_id, tipo, importe, concepto, categoria, crm_gasto_id, creado_en, creado_por, sustituye_id)
  values (p_nuevo, m.owner_id, m.caja_id, m.evento_id, m.tipo, round(p_importe, 2), left(coalesce(p_concepto, m.concepto), 120),
          left(coalesce(p_categoria, m.categoria), 40), case when m.tipo = 'gasto' then p_crm_gasto end, m.creado_en, v_por, m.id);
  return jsonb_build_object('id', p_nuevo, 'antes', m.importe, 'ahora', round(p_importe, 2));
end $$;
revoke all on function public.ticket_crm_caja_mov_cambiar(uuid, uuid, numeric, text, text, uuid, text) from public, anon;
grant execute on function public.ticket_crm_caja_mov_cambiar(uuid, uuid, numeric, text, text, uuid, text) to authenticated;

-- ---- Cerrar: además guarda el efectivo que quedaba (solo para comprobar) ----
drop function if exists public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text, numeric);
create or replace function public.ticket_crm_caja_cerrar(p_caja uuid, p_efectivo numeric, p_datafono numeric, p_facturado numeric, p_por text,
                                                         p_salidas_antes numeric default null, p_queda numeric default null)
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
     or p_salidas_antes is not null and p_salidas_antes < 0 or p_queda is not null and p_queda < 0 then
    raise exception 'Los importes no pueden ser negativos' using errcode = 'P0001';
  end if;
  if c.cobro in ('mixto', 'efectivo') and p_efectivo is null then raise exception 'Falta el efectivo contado' using errcode = 'P0001'; end if;
  if c.cobro in ('mixto', 'datafono') and p_datafono is null then raise exception 'Falta el total del datáfono' using errcode = 'P0001'; end if;

  select coalesce(sum(importe) filter (where tipo = 'gasto'), 0), coalesce(sum(importe) filter (where tipo = 'retirada'), 0)
    into v_gastos, v_retiradas
    from public.ticket_crm_caja_movs where caja_id = c.id and not anulado;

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
    cierre_efectivo = case when c.cobro = 'datafono' or p_queda is null then null else round(p_queda, 2) end,
    estado = 'cerrada', cerrada_en = now(), cerrada_por = left(nullif(btrim(coalesce(p_por, '')), ''), 60), actualizado_en = now()
  where id = c.id;

  perform set_config('ticket.caja_rpc', '', true);
  return jsonb_build_object('efectivo', v_ef, 'tarjeta', v_tj, 'gastos', v_gastos, 'retiradas', v_retiradas, 'antes', v_antes,
                            'beneficio', round(v_ef + v_tj - v_gastos, 2));
end $$;
revoke all on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text, numeric, numeric) from public, anon;
grant execute on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text, numeric, numeric) to authenticated;
