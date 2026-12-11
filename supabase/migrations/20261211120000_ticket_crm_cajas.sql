-- ============ CAJAS SIN TICKETS (barras donde el camarero cobra directamente) ============
-- Una caja sin tickets no usa el TPV: el camarero cobra en efectivo y/o datáfono.
-- Durante la noche los socios apuntan desde el móvil lo que sale de cada caja (gastos y retiradas).
-- Al cerrarla se teclea lo contado y el total del datáfono, y la propia base de datos, en UNA operación:
--   · calcula lo recaudado: efectivo = contado − fondo + gastos + retiradas; tarjeta = datáfono
--   · lo deja en Ingresos (ticket_crm_ingresos, origen «caja», una fila por forma de cobro, sin duplicar nunca)
-- Los gastos apuntados cuentan en Gastos («Caja de las barras») o dentro del gasto previsto del CRM que saldan,
-- igual que los de la caja del TPV. Las retiradas no son gasto.

-- ---- Cajas ----
create table if not exists public.ticket_crm_cajas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  evento_id uuid not null references public.ticket_eventos(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  cobro text not null default 'mixto' check (cobro in ('mixto', 'datafono', 'efectivo')),
  fondo numeric(12,2) not null default 0 check (fondo >= 0 and fondo < 10000000),
  efectivo numeric(12,2) check (efectivo is null or (efectivo >= 0 and efectivo < 100000000)),     -- contado en el cajón al cerrar
  datafono numeric(12,2) check (datafono is null or (datafono >= 0 and datafono < 100000000)),     -- total del cierre del datáfono
  facturado numeric(12,2) check (facturado is null or (facturado >= 0 and facturado < 100000000)), -- lo que dice la caja registradora (opcional)
  nota text check (nota is null or length(nota) <= 500),
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada')),
  cerrada_en timestamptz,
  cerrada_por text check (cerrada_por is null or length(cerrada_por) <= 60),
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists ticket_crm_cajas_evento_idx on public.ticket_crm_cajas (evento_id);
create index if not exists ticket_crm_cajas_owner_idx on public.ticket_crm_cajas (owner_id);
alter table public.ticket_crm_cajas enable row level security;
drop policy if exists owner_all on public.ticket_crm_cajas;
create policy owner_all on public.ticket_crm_cajas for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.ticket_owns_evento(evento_id));
revoke all on public.ticket_crm_cajas from anon;
grant select, insert, update, delete on public.ticket_crm_cajas to authenticated;

-- ---- Lo que sale de cada caja durante la noche ----
create table if not exists public.ticket_crm_caja_movs (
  id uuid primary key default gen_random_uuid(),             -- lo pone la app: reintentar nunca duplica
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  caja_id uuid not null references public.ticket_crm_cajas(id) on delete cascade,
  evento_id uuid not null references public.ticket_eventos(id) on delete cascade,
  tipo text not null default 'gasto' check (tipo in ('gasto', 'retirada')),
  importe numeric(12,2) not null check (importe > 0 and importe < 10000000),
  concepto text not null default '' check (length(concepto) <= 120),
  categoria text not null default '' check (length(categoria) <= 40),
  crm_gasto_id uuid references public.ticket_crm_gastos(id) on delete set null,   -- gasto previsto del CRM que salda
  creado_en timestamptz not null default now(),
  creado_por text check (creado_por is null or length(creado_por) <= 60),
  anulado boolean not null default false,
  anulado_en timestamptz,
  anulado_por text check (anulado_por is null or length(anulado_por) <= 60)
);
create index if not exists ticket_crm_caja_movs_caja_idx on public.ticket_crm_caja_movs (caja_id);
create index if not exists ticket_crm_caja_movs_evento_idx on public.ticket_crm_caja_movs (evento_id);
create index if not exists ticket_crm_caja_movs_owner_idx on public.ticket_crm_caja_movs (owner_id);
create index if not exists ticket_crm_caja_movs_crm_idx on public.ticket_crm_caja_movs (crm_gasto_id) where crm_gasto_id is not null;
alter table public.ticket_crm_caja_movs enable row level security;
drop policy if exists owner_all on public.ticket_crm_caja_movs;
create policy owner_all on public.ticket_crm_caja_movs for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.ticket_owns_evento(evento_id));
revoke all on public.ticket_crm_caja_movs from anon;
grant select, insert, update, delete on public.ticket_crm_caja_movs to authenticated;

-- ---- Ingresos: nuevo origen «caja» (las filas las escribe solo el cierre de caja) ----
alter table public.ticket_crm_ingresos drop constraint if exists ticket_crm_ingresos_origen_check;
alter table public.ticket_crm_ingresos add constraint ticket_crm_ingresos_origen_check
  check (origen = any (array['manual', 'csv', 'api', 'tixfast', 'pv', 'caja']));

-- ---- Coherencia de cada movimiento ----
-- · el evento es siempre el de su caja · una caja cerrada no admite cambios (se reabre primero)
-- · solo efectivo sale de una caja: en las de solo datáfono no se apunta nada
-- · el gasto del CRM que salda tiene que ser del mismo evento y la misma cuenta (si no, queda sin enlazar)
create or replace function public.ticket_crm_caja_movs_valida() returns trigger
language plpgsql security invoker set search_path to '' as $$
declare c record;
begin
  if tg_op = 'UPDATE' and (new.caja_id <> old.caja_id or new.importe <> old.importe or new.tipo <> old.tipo) then
    raise exception 'Un movimiento de caja no se cambia: se anula y se apunta otro' using errcode = 'P0001';
  end if;
  select evento_id, estado, cobro, owner_id into c from public.ticket_crm_cajas where id = new.caja_id;
  if not found or c.owner_id <> new.owner_id then raise exception 'Esa caja no existe' using errcode = 'P0001'; end if;
  -- Con la caja cerrada solo se puede enlazar o desenlazar un gasto del CRM o corregir el texto: el dinero no cambia
  if c.estado = 'cerrada' and (tg_op = 'INSERT' or new.anulado <> old.anulado) then
    raise exception 'La caja está cerrada: reábrela para cambiar algo' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and c.cobro = 'datafono' then raise exception 'De una caja de solo datáfono no sale efectivo' using errcode = 'P0001'; end if;
  new.evento_id := c.evento_id;
  if new.crm_gasto_id is not null and (new.tipo <> 'gasto' or not exists (
      select 1 from public.ticket_crm_gastos g where g.id = new.crm_gasto_id and g.evento_id = new.evento_id and g.owner_id = new.owner_id)) then
    new.crm_gasto_id := null;
  end if;
  return new;
end $$;
drop trigger if exists ticket_crm_caja_movs_valida on public.ticket_crm_caja_movs;
create trigger ticket_crm_caja_movs_valida before insert or update on public.ticket_crm_caja_movs
  for each row execute function public.ticket_crm_caja_movs_valida();

-- Borrar un movimiento suelto no se permite con la caja cerrada (al borrar la caja entera, sí: va en cascada)
create or replace function public.ticket_crm_caja_movs_borra() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  -- (si se borra el evento entero, todo se va en cascada)
  if exists (select 1 from public.ticket_crm_cajas where id = old.caja_id and estado = 'cerrada')
     and exists (select 1 from public.ticket_eventos where id = old.evento_id) then
    raise exception 'La caja está cerrada: reábrela para cambiar algo' using errcode = 'P0001';
  end if;
  return old;
end $$;
drop trigger if exists ticket_crm_caja_movs_borra on public.ticket_crm_caja_movs;
create trigger ticket_crm_caja_movs_borra before delete on public.ticket_crm_caja_movs
  for each row execute function public.ticket_crm_caja_movs_borra();

-- Una caja cerrada no se borra (primero se reabre: así sus ingresos salen del CRM)
create or replace function public.ticket_crm_cajas_borra() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if old.estado = 'cerrada' and exists (select 1 from public.ticket_eventos where id = old.evento_id) then raise exception 'La caja está cerrada: reábrela antes de borrarla' using errcode = 'P0001'; end if;
  return old;
end $$;
drop trigger if exists ticket_crm_cajas_borra on public.ticket_crm_cajas;
create trigger ticket_crm_cajas_borra before delete on public.ticket_crm_cajas
  for each row execute function public.ticket_crm_cajas_borra();

-- Una caja cerrada no cambia su dinero (fondo, contado, datáfono, facturado) sin reabrirla; la forma de cobro no se cambia nunca
create or replace function public.ticket_crm_cajas_valida() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if new.cobro <> old.cobro or new.evento_id <> old.evento_id then
    raise exception 'La forma de cobro de una caja no se cambia: bórrala y créala otra vez' using errcode = 'P0001';
  end if;
  if old.estado = 'cerrada' and new.estado = 'cerrada' and (new.fondo, new.efectivo, new.datafono, new.facturado) is distinct from (old.fondo, old.efectivo, old.datafono, old.facturado) then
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
drop trigger if exists ticket_crm_cajas_valida on public.ticket_crm_cajas;
create trigger ticket_crm_cajas_valida before update on public.ticket_crm_cajas
  for each row execute function public.ticket_crm_cajas_valida();
revoke all on function public.ticket_crm_cajas_valida() from public, anon, authenticated;
-- Una caja nueva siempre empieza abierta y sin contar
create or replace function public.ticket_crm_cajas_nueva() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  new.estado := 'abierta'; new.cerrada_en := null; new.cerrada_por := null;
  return new;
end $$;
drop trigger if exists ticket_crm_cajas_nueva on public.ticket_crm_cajas;
create trigger ticket_crm_cajas_nueva before insert on public.ticket_crm_cajas
  for each row execute function public.ticket_crm_cajas_nueva();
revoke all on function public.ticket_crm_cajas_nueva() from public, anon, authenticated;

-- ---- Gasto previsto del CRM saldado desde una caja: ahora suma lo de las cajas del TPV y lo de las cajas sin tickets ----
create or replace function public.ticket_crm_gasto_recalcular(p_id uuid) returns void
language plpgsql security invoker set search_path to '' as $$
declare s numeric;
begin
  if p_id is null then return; end if;
  select coalesce((select sum(importe) from public.ticket_gastos
                    where crm_gasto_id = p_id and tipo = 'gasto' and not coalesce(anulado, false)), 0)
       + coalesce((select sum(importe) from public.ticket_crm_caja_movs
                    where crm_gasto_id = p_id and tipo = 'gasto' and not anulado), 0)
    into s;
  if s > 0 then
    update public.ticket_crm_gastos set
      caja_previo = coalesce(caja_previo, jsonb_build_object('estado', estado, 'real', real, 'pagado_por', pagado_por)),
      real = s, caja_pagado = s, estado = 'pagado', pagado_por = null, actualizado_en = now()
    where id = p_id;
  else
    update public.ticket_crm_gastos set
      estado = coalesce(caja_previo ->> 'estado', 'confirmado'),
      real = (caja_previo ->> 'real')::numeric,
      pagado_por = (caja_previo ->> 'pagado_por')::uuid,
      caja_previo = null, caja_pagado = null, actualizado_en = now()
    where id = p_id and caja_previo is not null;
  end if;
end $$;
revoke all on function public.ticket_crm_gasto_recalcular(uuid) from public, anon;
grant execute on function public.ticket_crm_gasto_recalcular(uuid) to authenticated;

create or replace function public.ticket_crm_caja_movs_sync() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then perform public.ticket_crm_gasto_recalcular(new.crm_gasto_id); end if;
  if tg_op in ('UPDATE', 'DELETE') and old.crm_gasto_id is distinct from (case when tg_op = 'UPDATE' then new.crm_gasto_id end) then
    perform public.ticket_crm_gasto_recalcular(old.crm_gasto_id);
  end if;
  return null;
end $$;
drop trigger if exists ticket_crm_caja_movs_sync on public.ticket_crm_caja_movs;
create trigger ticket_crm_caja_movs_sync after insert or update or delete on public.ticket_crm_caja_movs
  for each row execute function public.ticket_crm_caja_movs_sync();

revoke all on function public.ticket_crm_caja_movs_valida() from public, anon, authenticated;
revoke all on function public.ticket_crm_caja_movs_borra() from public, anon, authenticated;
revoke all on function public.ticket_crm_cajas_borra() from public, anon, authenticated;
revoke all on function public.ticket_crm_caja_movs_sync() from public, anon, authenticated;

-- ---- Cerrar una caja: guarda lo contado y deja sus ingresos en el CRM, todo o nada ----
create or replace function public.ticket_crm_caja_cerrar(p_caja uuid, p_efectivo numeric, p_datafono numeric, p_facturado numeric, p_por text)
returns jsonb
language plpgsql security invoker set search_path to '' as $$
declare
  c record; ev record;
  v_gastos numeric; v_retiradas numeric; v_ef numeric; v_tj numeric;
  v_fecha date; v_concepto text;
begin
  perform set_config('ticket.caja_rpc', '1', true);
  select * into c from public.ticket_crm_cajas where id = p_caja and owner_id = (select auth.uid()) for update;
  if not found then raise exception 'Esa caja no existe' using errcode = 'P0001'; end if;
  if c.estado = 'cerrada' then raise exception 'Esta caja ya está cerrada' using errcode = 'P0001'; end if;
  if p_efectivo is not null and p_efectivo < 0 or p_datafono is not null and p_datafono < 0 or p_facturado is not null and p_facturado < 0 then
    raise exception 'Los importes no pueden ser negativos' using errcode = 'P0001';
  end if;
  if c.cobro in ('mixto', 'efectivo') and p_efectivo is null then raise exception 'Falta el efectivo contado' using errcode = 'P0001'; end if;
  if c.cobro in ('mixto', 'datafono') and p_datafono is null then raise exception 'Falta el total del datáfono' using errcode = 'P0001'; end if;

  select coalesce(sum(importe) filter (where tipo = 'gasto'), 0), coalesce(sum(importe) filter (where tipo = 'retirada'), 0)
    into v_gastos, v_retiradas
    from public.ticket_crm_caja_movs where caja_id = c.id and not anulado;

  v_ef := case when c.cobro = 'datafono' then 0 else round(p_efectivo - c.fondo + v_gastos + v_retiradas, 2) end;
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
    estado = 'cerrada', cerrada_en = now(), cerrada_por = left(nullif(btrim(coalesce(p_por, '')), ''), 60), actualizado_en = now()
  where id = c.id;

  perform set_config('ticket.caja_rpc', '', true);
  return jsonb_build_object('efectivo', v_ef, 'tarjeta', v_tj, 'gastos', v_gastos, 'retiradas', v_retiradas);
end $$;
revoke all on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text) from public, anon;
grant execute on function public.ticket_crm_caja_cerrar(uuid, numeric, numeric, numeric, text) to authenticated;

-- ---- Reabrir: sus ingresos salen del CRM hasta que se vuelva a cerrar (lo contado se conserva para corregirlo) ----
create or replace function public.ticket_crm_caja_reabrir(p_caja uuid)
returns void
language plpgsql security invoker set search_path to '' as $$
declare c record;
begin
  perform set_config('ticket.caja_rpc', '1', true);
  select * into c from public.ticket_crm_cajas where id = p_caja and owner_id = (select auth.uid()) for update;
  if not found then raise exception 'Esa caja no existe' using errcode = 'P0001'; end if;
  delete from public.ticket_crm_ingresos where evento_id = c.evento_id and ref_externa in ('caja:' || c.id || ':efectivo', 'caja:' || c.id || ':tarjeta');
  update public.ticket_crm_cajas set estado = 'abierta', cerrada_en = null, cerrada_por = null, actualizado_en = now() where id = c.id;
  perform set_config('ticket.caja_rpc', '', true);
end $$;
revoke all on function public.ticket_crm_caja_reabrir(uuid) from public, anon;
grant execute on function public.ticket_crm_caja_reabrir(uuid) to authenticated;

-- ---- Las filas de Ingresos que vienen de una caja solo las cambia su caja ----
-- (si alguien las tocara a mano, Cajas e Ingresos dejarían de cuadrar). Las funciones de cerrar y reabrir
-- marcan su transacción; al borrar el evento entero todo se va en cascada sin preguntar.
create or replace function public.ticket_crm_ingresos_caja_protege() returns trigger
language plpgsql security invoker set search_path to '' as $$
begin
  if coalesce(current_setting('ticket.caja_rpc', true), '') = '1' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if old.origen = 'caja' and exists (select 1 from public.ticket_eventos e where e.id = old.evento_id) then
      raise exception 'Este ingreso viene de una caja: se cambia desde Cajas' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if (tg_op = 'UPDATE' and old.origen = 'caja') or new.origen = 'caja' then
    raise exception 'Los ingresos de las cajas se cambian desde Cajas' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists ticket_crm_ingresos_caja_protege on public.ticket_crm_ingresos;
create trigger ticket_crm_ingresos_caja_protege before insert or update or delete on public.ticket_crm_ingresos
  for each row execute function public.ticket_crm_ingresos_caja_protege();
revoke all on function public.ticket_crm_ingresos_caja_protege() from public, anon, authenticated;
