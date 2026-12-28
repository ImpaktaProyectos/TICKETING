-- ============ FACTURACIÓN · BANCO: movimientos importados y su emparejado con facturas y gastos ============
create table if not exists public.ticket_fac_movimientos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cuenta text not null check (length(btrim(cuenta)) between 1 and 60),
  fecha date not null, concepto text not null default '' check (length(concepto) <= 500),
  importe numeric(12,2) not null check (importe <> 0),
  saldo numeric(14,2),
  huella text not null check (length(huella) between 8 and 120),   -- cuenta + fecha + importe + orden: no se importa dos veces
  tipo text check (tipo in ('comision','impuestos','seguridad_social','nomina','eventos','efectivo','traspaso','socios','prestamo','otros')),
  creado_en timestamptz not null default now()
);
create unique index if not exists ticket_fac_movimientos_huella_uq on public.ticket_fac_movimientos (owner_id, huella);
create index if not exists ticket_fac_movimientos_fecha_idx on public.ticket_fac_movimientos (owner_id, fecha desc);

-- importe: parte de la factura que cubre el movimiento, siempre en positivo
create table if not exists public.ticket_fac_conciliaciones (
  movimiento_id uuid not null references public.ticket_fac_movimientos(id) on delete cascade,
  factura_id uuid not null references public.ticket_fac_facturas(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  importe numeric(12,2) not null check (importe > 0),
  pagada_antes date,                       -- si ya estaba marcada como pagada a mano, su fecha: al deshacer se recupera
  primary key (movimiento_id, factura_id)
);
create index if not exists ticket_fac_conciliaciones_factura_idx on public.ticket_fac_conciliaciones (factura_id);
create index if not exists ticket_fac_conciliaciones_owner_idx on public.ticket_fac_conciliaciones (owner_id);

alter table public.ticket_fac_movimientos enable row level security;
alter table public.ticket_fac_conciliaciones enable row level security;
create policy fac_movimientos_own on public.ticket_fac_movimientos for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy fac_conciliaciones_ver on public.ticket_fac_conciliaciones for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.ticket_fac_movimientos, public.ticket_fac_conciliaciones from public, anon, authenticated;
grant select, insert, delete on public.ticket_fac_movimientos to authenticated;   -- lo importado no se edita; el tipo lo pone fac_conciliar
grant select on public.ticket_fac_conciliaciones to authenticated;
grant all on public.ticket_fac_movimientos, public.ticket_fac_conciliaciones to service_role;

-- Al cambiar los emparejados, la factura queda pagada (con la fecha del último movimiento) o vuelve a como estaba
create or replace function public.fac_banco_recalcular() returns trigger
language plpgsql security definer set search_path to '' as $$
declare x public.ticket_fac_conciliaciones := coalesce(new, old); f public.ticket_fac_facturas; v_sum numeric; v_ult date; v_antes date; v_est text; v_pag date;
begin
  select * into f from public.ticket_fac_facturas where id = x.factura_id for update;
  if f.id is null or f.estado = 'borrador' then return null; end if;
  select coalesce(sum(c.importe), 0), max(m.fecha), min(c.pagada_antes) into v_sum, v_ult, v_antes
    from public.ticket_fac_conciliaciones c join public.ticket_fac_movimientos m on m.id = c.movimiento_id where c.factura_id = f.id;
  v_antes := coalesce(v_antes, x.pagada_antes);
  if v_sum > 0 and v_sum >= abs(f.total) then v_est := 'pagada'; v_pag := v_ult;
  elsif v_antes is not null then v_est := 'pagada'; v_pag := v_antes;
  else v_est := case when f.tipo = 'recibida' then 'pendiente' else 'emitida' end; v_pag := null; end if;
  if (f.estado, f.pagada_en) is distinct from (v_est, v_pag) then update public.ticket_fac_facturas set estado = v_est, pagada_en = v_pag where id = f.id; end if;
  return null;
end $$;
revoke all on function public.fac_banco_recalcular() from public, anon, authenticated;
drop trigger if exists fac_banco_recalcular on public.ticket_fac_conciliaciones;
create trigger fac_banco_recalcular after insert or delete on public.ticket_fac_conciliaciones for each row execute function public.fac_banco_recalcular();

-- Deja un movimiento exactamente como se pide: p_lineas = [{"factura":uuid,"importe":n}] y/o un tipo. Vacío = por revisar.
create or replace function public.fac_conciliar(p_movimiento uuid, p_lineas jsonb default '[]', p_tipo text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); m public.ticket_fac_movimientos; f public.ticket_fac_facturas; l record; v_imp numeric; v_ya numeric; v_sum numeric := 0; v_antes date;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_lineas, '[]')) <> 'array' or jsonb_array_length(coalesce(p_lineas, '[]')) > 100 then raise exception 'Datos no válidos' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fac_banco:' || uid::text, 0));   -- dos emparejados a la vez no pueden pasarse del total
  select * into m from public.ticket_fac_movimientos where id = p_movimiento and owner_id = uid for update;
  if m.id is null then raise exception 'Movimiento no encontrado' using errcode = 'P0002'; end if;
  delete from public.ticket_fac_conciliaciones where movimiento_id = m.id;
  for l in select (x ->> 'factura')::uuid as id, round((x ->> 'importe')::numeric, 2) as importe from jsonb_array_elements(coalesce(p_lineas, '[]')) x loop
    select * into f from public.ticket_fac_facturas where id = l.id and owner_id = uid for update;
    if f.id is null then raise exception 'Factura no encontrada' using errcode = 'P0002'; end if;
    if f.estado = 'borrador' then raise exception 'Un borrador no se puede emparejar: primero hay que emitirlo' using errcode = 'P0001'; end if;
    v_imp := l.importe; if v_imp is null or v_imp <= 0 then raise exception 'El importe debe ser mayor que cero' using errcode = 'P0001'; end if;
    select coalesce(sum(importe), 0), min(pagada_antes) into v_ya, v_antes from public.ticket_fac_conciliaciones where factura_id = f.id;
    if v_ya + v_imp > abs(f.total) then raise exception 'El importe supera lo que queda pendiente en %', coalesce(f.codigo, f.num_proveedor, 'la factura') using errcode = 'P0001'; end if;
    if v_ya = 0 and f.estado = 'pagada' then v_antes := coalesce(f.pagada_en, f.fecha); end if;
    insert into public.ticket_fac_conciliaciones (movimiento_id, factura_id, owner_id, importe, pagada_antes) values (m.id, f.id, uid, v_imp, v_antes);
    -- Cobros y abonos de proveedor suman; pagos y devoluciones a clientes restan
    v_sum := v_sum + v_imp * sign(f.total) * case when f.tipo = 'emitida' then 1 else -1 end;
  end loop;
  if v_sum <> 0 and (sign(v_sum) <> sign(m.importe) or abs(v_sum) > abs(m.importe)) then
    raise exception '%', case when sign(v_sum) <> sign(m.importe) then 'Un cobro se empareja con ventas y un pago con gastos' else 'Las facturas suman más que el movimiento' end using errcode = 'P0001';
  end if;
  update public.ticket_fac_movimientos set tipo = p_tipo where id = m.id;
end $$;
revoke all on function public.fac_conciliar(uuid, jsonb, text) from public, anon;
grant execute on function public.fac_conciliar(uuid, jsonb, text) to authenticated;
do $$ begin
  if to_regprocedure('public.ticket_funcion_permitida()') is not null then
    drop trigger if exists ticket_plan_ticket_fac_movimientos on public.ticket_fac_movimientos;
    create trigger ticket_plan_ticket_fac_movimientos before insert on public.ticket_fac_movimientos for each row execute function public.ticket_funcion_permitida('facturacion');
  end if;
end $$;
