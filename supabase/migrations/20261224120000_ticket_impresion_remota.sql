-- TIXFAST · imprimir desde el móvil en el ordenador de una caja
-- El móvil deja el ticket en un buzón y el ordenador que esté en esa caja lo recoge y lo imprime.
-- Solo se añaden tablas y funciones: no se toca ningún dato existente y la venta no depende de esto.

create table public.ticket_impresiones (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  evento_id uuid not null references public.ticket_eventos(id) on delete cascade,
  punto_id uuid not null references public.ticket_puntos(id) on delete cascade,
  trabajo jsonb not null check (jsonb_typeof(trabajo) = 'object' and length(trabajo::text) <= 200000),
  origen text not null default '' check (length(origen) <= 60),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'recibido', 'impreso', 'anulado')),
  equipo text check (length(equipo) <= 60),
  creado_en timestamptz not null default now(),
  recibido_en timestamptz,
  impreso_en timestamptz
);
create index ticket_impresiones_pend on public.ticket_impresiones (punto_id, creado_en) where estado = 'pendiente';
create index ticket_impresiones_owner on public.ticket_impresiones (owner_id, creado_en);
create index ticket_impresiones_evento on public.ticket_impresiones (evento_id);

-- Ordenadores que están ahora mismo recogiendo tickets, por caja
create table public.ticket_impresoras (
  punto_id uuid not null references public.ticket_puntos(id) on delete cascade,
  equipo text not null check (length(equipo) between 1 and 60),
  owner_id uuid not null references auth.users(id) on delete cascade,
  visto_en timestamptz not null default now(),
  primary key (punto_id, equipo)
);
create index ticket_impresoras_owner on public.ticket_impresoras (owner_id);

alter table public.ticket_impresiones enable row level security;
alter table public.ticket_impresoras enable row level security;
revoke all on public.ticket_impresiones, public.ticket_impresoras from public, anon, authenticated;
grant select on public.ticket_impresiones to authenticated;   -- hace falta para el aviso en directo; se escribe solo con las funciones
grant all on public.ticket_impresiones, public.ticket_impresoras to service_role;
create policy dueno_ver on public.ticket_impresiones for select to authenticated using (owner_id = (select auth.uid()));

-- El móvil manda un ticket. Repetir el mismo id no lo duplica: solo renueva la espera.
create function public.impresion_enviar(p_id uuid, p_punto uuid, p_trabajo jsonb, p_origen text default '') returns void
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); v_evento uuid;
begin
  if u is null then raise exception 'no autorizado' using errcode = '42501'; end if;
  select evento_id into v_evento from public.ticket_puntos where id = p_punto and owner_id = u;
  if v_evento is null then raise exception 'no autorizado' using errcode = '42501'; end if;
  if (select count(*) from public.ticket_impresiones where punto_id = p_punto and estado = 'pendiente' and creado_en > now() - interval '10 minutes') >= 200 then
    raise exception using errcode = 'P0001', message = 'TIXFAST: hay demasiados tickets esperando en esa caja.';
  end if;
  insert into public.ticket_impresiones (id, owner_id, evento_id, punto_id, trabajo, origen)
  values (p_id, u, v_evento, p_punto, p_trabajo, left(coalesce(p_origen, ''), 60)) 
  on conflict (id) do update set creado_en = now() where public.ticket_impresiones.owner_id = u and public.ticket_impresiones.estado = 'pendiente';
  delete from public.ticket_impresiones where owner_id = u and creado_en < now() - interval '2 days';
end $$;

-- El ordenador dice «estoy aquí» y se lleva lo que haya para su caja. Cada ticket se entrega UNA sola vez,
-- aunque haya varios ordenadores. Lo que lleve más de 10 minutos esperando ya no sale (evita sorpresas).
create function public.impresion_recoger(p_punto uuid, p_equipo text) returns table (id uuid, trabajo jsonb, origen text)
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid());
begin
  if u is null or not exists (select 1 from public.ticket_puntos p where p.id = p_punto and p.owner_id = u) then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  insert into public.ticket_impresoras as i (punto_id, equipo, owner_id) values (p_punto, left(p_equipo, 60), u)
  on conflict (punto_id, equipo) do update set visto_en = now();
  return query
    with t as (
      select x.id from public.ticket_impresiones x
      where x.punto_id = p_punto and x.estado = 'pendiente' and x.creado_en > now() - interval '10 minutes'
      order by x.creado_en limit 20 for update skip locked
    ), h as (
      update public.ticket_impresiones y set estado = 'recibido', recibido_en = now(), equipo = left(p_equipo, 60)
      from t where y.id = t.id returning y.id, y.trabajo, y.origen, y.creado_en
    ) select h.id, h.trabajo, h.origen from h order by h.creado_en;
end $$;

create function public.impresion_hecha(p_id uuid) returns void language sql security definer set search_path to '' as $$
  update public.ticket_impresiones set estado = 'impreso', impreso_en = now()
  where id = p_id and owner_id = (select auth.uid()) and estado = 'recibido';
$$;

-- Cancelar uno que nadie ha recogido (para imprimirlo en otro sitio). Devuelve si se ha llegado a tiempo.
create function public.impresion_anular(p_id uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.ticket_impresiones set estado = 'anulado' where id = p_id and owner_id = (select auth.uid()) and estado = 'pendiente';
  return found;
end $$;

-- El ordenador deja de recoger tickets (sale de la caja o se desactiva)
create function public.impresora_salir(p_punto uuid, p_equipo text) returns void language sql security definer set search_path to '' as $$
  delete from public.ticket_impresoras where punto_id = p_punto and equipo = left(p_equipo, 60) and owner_id = (select auth.uid());
$$;

-- Cajas del evento con algún ordenador conectado ahora (75 s: con la ventana en segundo plano, Chrome solo despierta una vez por minuto)
create function public.impresoras_conectadas(p_evento uuid) returns table (punto_id uuid, equipos integer)
language sql stable security definer set search_path to '' as $$
  select i.punto_id, count(*)::int from public.ticket_impresoras i join public.ticket_puntos p on p.id = i.punto_id
  where p.evento_id = p_evento and i.owner_id = (select auth.uid()) and i.visto_en > now() - interval '75 seconds' group by i.punto_id;
$$;

revoke all on function public.impresion_enviar(uuid, uuid, jsonb, text), public.impresion_recoger(uuid, text), public.impresion_hecha(uuid),
  public.impresion_anular(uuid), public.impresora_salir(uuid, text), public.impresoras_conectadas(uuid) from public, anon;
grant execute on function public.impresion_enviar(uuid, uuid, jsonb, text), public.impresion_recoger(uuid, text), public.impresion_hecha(uuid),
  public.impresion_anular(uuid), public.impresora_salir(uuid, text), public.impresoras_conectadas(uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ticket_impresiones') then
    execute 'alter publication supabase_realtime add table public.ticket_impresiones';
  end if;
end $$;
