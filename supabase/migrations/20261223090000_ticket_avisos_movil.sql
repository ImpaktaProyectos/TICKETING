-- TIXFAST · avisos en el móvil (notificaciones web)
-- Cada minuto se miran los eventos en marcha de las cuentas con algún móvil activado y se apunta lo que haya que avisar.
-- El envío lo hace la función «avisos». Solo se añaden tablas: no se toca ningún dato existente.
-- La venta no depende de esto: ticket_ventas no lleva ningún disparador nuevo.

create table public.ticket_avisos_config (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  ajustes jsonb not null default '{}'::jsonb check (jsonb_typeof(ajustes) = 'object' and pg_column_size(ajustes) <= 12000),
  actualizado_en timestamptz not null default now()
);
create table public.ticket_avisos_moviles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 20 and 30),
  etiqueta text not null default 'Móvil' check (length(etiqueta) between 1 and 60),
  fallos integer not null default 0,
  creado_en timestamptz not null default now(),
  ultimo_ok timestamptz
);
create index ticket_avisos_moviles_owner on public.ticket_avisos_moviles (owner_id);
-- Avisos a medida
create table public.ticket_avisos_reglas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  metrica text not null check (metrica in ('barras_importe', 'barras_tickets', 'producto', 'entradas', 'dentro', 'reservados', 'fecha')),
  umbral numeric(12,2) check (umbral > 0),
  repetir boolean not null default false,
  evento_id uuid references public.ticket_eventos(id) on delete cascade,
  punto_id uuid references public.ticket_puntos(id) on delete cascade,
  producto text check (length(producto) <= 160),
  cuando timestamptz,
  titulo text check (length(titulo) <= 80),
  texto text check (length(texto) <= 200),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  check ((metrica = 'fecha' and cuando is not null) or (metrica <> 'fecha' and umbral is not null)),
  check (metrica <> 'producto' or length(btrim(coalesce(producto, ''))) > 0)
);
create index ticket_avisos_reglas_owner on public.ticket_avisos_reglas (owner_id);
create index ticket_avisos_reglas_evento on public.ticket_avisos_reglas (evento_id) where evento_id is not null;
create index ticket_avisos_reglas_punto on public.ticket_avisos_reglas (punto_id) where punto_id is not null;
-- Avisos preparados y enviados (también es el historial que se ve en la app)
create table public.ticket_avisos_envios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null,
  clave text,
  datos jsonb not null default '{}'::jsonb,
  titulo text,
  texto text,
  creado_en timestamptz not null default now(),
  enviado_en timestamptz,
  intentos integer not null default 0,
  moviles integer
);
create unique index ticket_avisos_envios_clave on public.ticket_avisos_envios (owner_id, clave) where clave is not null;
create index ticket_avisos_envios_owner on public.ticket_avisos_envios (owner_id, creado_en desc);
create index ticket_avisos_envios_pend on public.ticket_avisos_envios (creado_en) where enviado_en is null;
-- Hasta dónde se ha avisado ya de cada cosa (para no repetir y no avisar de lo que ya pasó antes de activarlos)
create table public.ticket_avisos_marcas (
  owner_id uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  valor numeric not null,
  actualizado_en timestamptz not null default now(),
  primary key (owner_id, clave)
);

alter table public.ticket_avisos_config enable row level security;
alter table public.ticket_avisos_moviles enable row level security;
alter table public.ticket_avisos_reglas enable row level security;
alter table public.ticket_avisos_envios enable row level security;
alter table public.ticket_avisos_marcas enable row level security;
revoke all on public.ticket_avisos_config, public.ticket_avisos_moviles, public.ticket_avisos_reglas, public.ticket_avisos_envios, public.ticket_avisos_marcas from public, anon, authenticated;
grant select, insert, update on public.ticket_avisos_config to authenticated;
grant select, insert, update, delete on public.ticket_avisos_reglas to authenticated;
grant select (id, owner_id, endpoint, etiqueta, creado_en, ultimo_ok), delete on public.ticket_avisos_moviles to authenticated;
grant select on public.ticket_avisos_envios to authenticated;
grant all on public.ticket_avisos_config, public.ticket_avisos_moviles, public.ticket_avisos_reglas, public.ticket_avisos_envios, public.ticket_avisos_marcas to service_role;
create policy owner_all on public.ticket_avisos_config for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.ticket_avisos_reglas for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_select on public.ticket_avisos_moviles for select to authenticated using (owner_id = (select auth.uid()));
create policy owner_delete on public.ticket_avisos_moviles for delete to authenticated using (owner_id = (select auth.uid()));
create policy owner_select on public.ticket_avisos_envios for select to authenticated using (owner_id = (select auth.uid()));

create function public.avisos_reglas_limite() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if (select count(*) from public.ticket_avisos_reglas where owner_id = new.owner_id) >= 30 then
    raise exception using errcode = 'P0001', message = 'TIXFAST: puedes tener hasta 30 avisos a medida. Borra alguno que ya no uses.';
  end if;
  return new;
end $$;
create trigger avisos_reglas_limite before insert on public.ticket_avisos_reglas for each row execute function public.avisos_reglas_limite();

-- Dar de alta este móvil. Solo se aceptan los servicios de avisos de los navegadores (Apple, Google, Mozilla y Microsoft).
create function public.avisos_alta_movil(p_endpoint text, p_p256dh text, p_auth text, p_etiqueta text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); v uuid;
begin
  if u is null then raise exception 'no autorizado' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception using errcode = 'P0001', message = 'TIXFAST: este navegador no permite avisos. Prueba con Safari en iPhone o Chrome en Android.';
  end if;
  if (select count(*) from public.ticket_avisos_moviles where owner_id = u and endpoint <> p_endpoint) >= 20 then
    raise exception using errcode = 'P0001', message = 'TIXFAST: ya hay 20 móviles con avisos. Quita alguno que ya no uses.';
  end if;
  insert into public.ticket_avisos_moviles as m (owner_id, endpoint, p256dh, auth, etiqueta)
  values (u, p_endpoint, p_p256dh, p_auth, left(coalesce(nullif(btrim(p_etiqueta), ''), 'Móvil'), 60))
  on conflict (endpoint) do update set owner_id = u, p256dh = excluded.p256dh, auth = excluded.auth, etiqueta = excluded.etiqueta, fallos = 0
  returning m.id into v;
  insert into public.ticket_avisos_config (owner_id) values (u) on conflict do nothing;
  return v;
end $$;
create function public.avisos_baja_movil(p_endpoint text) returns void language sql security definer set search_path to '' as $$
  delete from public.ticket_avisos_moviles where endpoint = p_endpoint and owner_id = (select auth.uid());
$$;

-- ¿Se ha pasado de nivel? La primera vez solo apunta dónde está (no avisa de lo que ya había pasado)
create function public.avisos_cruza(p_owner uuid, p_clave text, p_nivel numeric) returns boolean
language plpgsql security definer set search_path to '' as $$
declare v numeric;
begin
  select valor into v from public.ticket_avisos_marcas where owner_id = p_owner and clave = p_clave;
  if v is null then insert into public.ticket_avisos_marcas (owner_id, clave, valor) values (p_owner, p_clave, p_nivel) on conflict do nothing; return false; end if;
  if p_nivel > v then update public.ticket_avisos_marcas set valor = p_nivel, actualizado_en = now() where owner_id = p_owner and clave = p_clave; return true; end if;
  -- Bajada grande (se han puesto a cero las ventas): se vuelve a empezar. Una anulación suelta no repite avisos.
  if p_nivel < v * 0.5 then update public.ticket_avisos_marcas set valor = p_nivel, actualizado_en = now() where owner_id = p_owner and clave = p_clave; end if;
  return false;
end $$;

-- Ajuste de un aviso: lo que haya elegido el usuario o el valor de fábrica (los mismos que en src/avisos/tipos.js)
create function public.avisos_on(a jsonb, tipo text) returns boolean language sql immutable set search_path to '' as $$
  select case when a -> tipo ->> 'on' in ('true', 'false') then (a -> tipo ->> 'on')::boolean else tipo <> 'anulados' end;
$$;
create function public.avisos_cada(a jsonb, tipo text) returns numeric language sql immutable set search_path to '' as $$
  select case when a -> tipo ->> 'cada' ~ '^[0-9]{1,7}$' and (a -> tipo ->> 'cada')::numeric > 0 then (a -> tipo ->> 'cada')::numeric
              else case tipo when 'barras' then 1000 when 'entradas' then 50 else 1 end end;
$$;

-- Entradas vendidas (por la web, por RRPP, en puntos de venta y por otros canales). Sin pruebas, invitaciones ni anuladas.
create function public.avisos_entradas(p_evento uuid) returns integer language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.ticket_web_entradas x join public.ticket_web_pedidos p on p.id = x.pedido_id
           where x.evento_id = p_evento and x.estado = 'valida' and not x.prueba and p.estado in ('pagado', 'gratis'))::int
       + coalesce((d ->> 'puntos')::int, 0) + coalesce((d ->> 'otras')::int, 0)
    from (select public.web_aforo_detalle(p_evento) d) z;
$$;
-- Cuánta gente tiene entrada (también invitaciones) y cuánta ha entrado ya
create function public.avisos_dentro(p_evento uuid, out esperados integer, out dentro integer) language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.ticket_web_entradas x join public.ticket_web_pedidos p on p.id = x.pedido_id
           where x.evento_id = p_evento and x.estado = 'valida' and not x.prueba and p.estado in ('pagado', 'gratis', 'invitacion'))::int
         + coalesce((public.web_aforo_detalle(p_evento) ->> 'puntos')::int, 0),
         (select count(distinct c.venta_uuid) from public.ticket_canjes c join public.ticket_web_entradas x on x.id = c.venta_uuid and not x.prueba
           where c.evento_id = p_evento and c.origen = 'web')::int;
$$;

create function public.avisos_despachar() returns void language sql security definer set search_path to '' as $$
  select net.http_post(
    url := 'https://xnhcquehlyalwgqmdiov.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('accion', 'enviar', 'clave', (select valor from public.ticket_pago_config where clave = 'cron_clave')),
    timeout_milliseconds := 30000)
  where exists (select 1 from public.ticket_avisos_envios where enviado_en is null and creado_en > now() - interval '1 hour');
$$;

create function public.avisos_revisar() returns integer language plpgsql security definer set search_path to '' as $$
declare
  o record; e record; r record; t record; a jsonb; n integer := 0;
  v_total numeric; v_mejor record; v_cada numeric; v_nivel numeric; v_valor numeric; v_d record; v_ini boolean; v_k text; v_ant numeric;
begin
  if not pg_try_advisory_xact_lock(hashtext('tixfast_avisos')) then return 0; end if;   -- la pasada anterior sigue en marcha
  for o in select distinct m.owner_id from public.ticket_avisos_moviles m loop
    a := coalesce((select ajustes from public.ticket_avisos_config where owner_id = o.owner_id), '{}'::jsonb);
    for e in
      select ev.id, ev.nombre, ch.ventas_en > now() - interval '10 minutes' as movimiento
        from public.ticket_eventos ev left join public.ticket_evento_cambios ch on ch.evento_id = ev.id
       where ev.owner_id = o.owner_id and ev.borrado_en is null
         and (ev.fecha is null or ev.fecha >= current_date - 2 or ev.fin > now() - interval '1 day' or ch.ventas_en > now() - interval '3 hours')
    loop
      -- Barras: solo se suma si ha habido ventas hace poco (o es la primera vez que se mira)
      v_cada := public.avisos_cada(a, 'barras'); v_k := 'barras:' || v_cada || ':' || e.id;
      if coalesce(e.movimiento, false) or not exists (select 1 from public.ticket_avisos_marcas where owner_id = o.owner_id and clave = v_k) then
        select coalesce(sum(precio), 0) into v_total from public.ticket_ventas where evento_id = e.id and not coalesce(anulada, false);
        v_nivel := floor(v_total / v_cada) * v_cada;
        if public.avisos_cruza(o.owner_id, v_k, v_nivel) and public.avisos_on(a, 'barras') then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'barras', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'importe', v_nivel, 'total', v_total)); n := n + 1;
        end if;
        select ev.nombre, s.total into v_mejor from (select v.evento_id, sum(v.precio) total from public.ticket_ventas v
            where v.owner_id = o.owner_id and v.evento_id <> e.id and not coalesce(v.anulada, false) group by 1) s
          join public.ticket_eventos ev on ev.id = s.evento_id and ev.borrado_en is null order by s.total desc limit 1;
        if v_mejor.total > 0 and public.avisos_cruza(o.owner_id, 'record:' || e.id, case when v_total > v_mejor.total
              or (v_total >= v_mejor.total * 0.5 and exists (select 1 from public.ticket_avisos_marcas where owner_id = o.owner_id and clave = 'record:' || e.id and valor = 1)) then 1 else 0 end) and public.avisos_on(a, 'record') then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'record', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'total', v_total, 'anterior', v_mejor.nombre, 'record', v_mejor.total)); n := n + 1;
        end if;
        select count(*) into v_valor from public.ticket_ventas where evento_id = e.id and anulada;
        select valor into v_ant from public.ticket_avisos_marcas where owner_id = o.owner_id and clave = 'anulados:' || e.id;
        if public.avisos_cruza(o.owner_id, 'anulados:' || e.id, v_valor) and public.avisos_on(a, 'anulados') then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'anulados', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'nuevos', v_valor - v_ant, 'total', v_valor)); n := n + 1;
        end if;
      end if;
      -- Entradas vendidas
      v_cada := public.avisos_cada(a, 'entradas'); v_valor := public.avisos_entradas(e.id); v_nivel := floor(v_valor / v_cada) * v_cada;
      if public.avisos_cruza(o.owner_id, 'entradas:' || v_cada || ':' || e.id, v_nivel) and public.avisos_on(a, 'entradas') then
        insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'entradas', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'entradas', v_nivel, 'total', v_valor)); n := n + 1;
      end if;
      for t in select id, nombre, vendidas, cantidad from public.ticket_web_tramos where evento_id = e.id and cantidad > 0 loop
        if public.avisos_cruza(o.owner_id, 'tramo:' || t.id, case when t.vendidas >= t.cantidad then 1 else 0 end) and public.avisos_on(a, 'tramo') then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'tramo', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'tramo', t.nombre, 'entradas', t.vendidas)); n := n + 1;
        end if;
      end loop;
      -- Gente dentro
      select * into v_d from public.avisos_dentro(e.id);
      if v_d.esperados > 0 then
        select coalesce(max(p.v), 0) into v_nivel from (select (x #>> '{}')::numeric v from jsonb_array_elements(
            case when jsonb_typeof(a -> 'dentro' -> 'porcentajes') = 'array' then a -> 'dentro' -> 'porcentajes' else '[50, 90]'::jsonb end) x where x #>> '{}' ~ '^[0-9]{1,3}$') p
         where v_d.dentro * 100 >= p.v * v_d.esperados;
        if public.avisos_cruza(o.owner_id, 'dentro:' || e.id, v_nivel) and public.avisos_on(a, 'dentro') then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'dentro', jsonb_build_object('evento_id', e.id, 'evento', e.nombre, 'porcentaje', v_nivel, 'dentro', v_d.dentro, 'total', v_d.esperados)); n := n + 1;
        end if;
      end if;
      -- Avisos a medida
      for r in select * from public.ticket_avisos_reglas g where g.owner_id = o.owner_id and g.activo and g.metrica <> 'fecha' and (g.evento_id is null or g.evento_id = e.id)
                 and (g.punto_id is null or exists (select 1 from public.ticket_puntos p where p.id = g.punto_id and p.evento_id = e.id)) loop
        v_k := 'regla:' || r.id || ':' || r.metrica || ':' || r.umbral || ':' || r.repetir || ':' || coalesce(r.punto_id::text, '') || ':' || md5(coalesce(r.producto, '')) || ':' || e.id;
        v_ini := not exists (select 1 from public.ticket_avisos_marcas where owner_id = o.owner_id and clave = v_k);
        if r.metrica in ('barras_importe', 'barras_tickets', 'producto') then
          continue when not (coalesce(e.movimiento, false) or v_ini);
          select case when r.metrica = 'barras_importe' then coalesce(sum(v.precio), 0) else count(*) end into v_valor from public.ticket_ventas v
           where v.evento_id = e.id and not coalesce(v.anulada, false) and (r.punto_id is null or v.punto_id = r.punto_id)
             and (r.metrica <> 'producto' or lower(btrim(v.nombre)) = lower(btrim(r.producto)));
        elsif r.metrica = 'entradas' then v_valor := public.avisos_entradas(e.id);
        elsif r.metrica = 'dentro' then v_valor := v_d.dentro;
        else select count(*) into v_valor from public.ticket_reservados where evento_id = e.id and estado in ('reservado', 'llegado'); end if;
        v_nivel := case when r.repetir then floor(v_valor / r.umbral) * r.umbral when v_valor >= r.umbral then r.umbral else 0 end;
        if public.avisos_cruza(o.owner_id, v_k, v_nivel) then
          insert into public.ticket_avisos_envios (owner_id, tipo, datos) values (o.owner_id, 'regla', jsonb_build_object('regla_id', r.id, 'metrica', r.metrica, 'aviso', r.nombre, 'producto', r.producto,
            'barra', (select nombre from public.ticket_puntos where id = r.punto_id), 'evento_id', e.id, 'evento', e.nombre, 'nivel', v_nivel, 'valor', v_valor, 'plantilla_titulo', r.titulo, 'plantilla_texto', r.texto)); n := n + 1;
        end if;
      end loop;
    end loop;
    -- Recordatorios a una hora concreta
    for r in select g.*, ev.nombre as evento from public.ticket_avisos_reglas g left join public.ticket_eventos ev on ev.id = g.evento_id
              where g.owner_id = o.owner_id and g.activo and g.metrica = 'fecha' and g.cuando <= now() and g.cuando > now() - interval '1 hour' loop
      insert into public.ticket_avisos_envios (owner_id, tipo, clave, datos) values (o.owner_id, 'regla', 'fecha:' || r.id || ':' || extract(epoch from r.cuando)::bigint,
        jsonb_build_object('regla_id', r.id, 'metrica', 'fecha', 'aviso', r.nombre, 'evento_id', r.evento_id, 'evento', r.evento, 'plantilla_titulo', r.titulo, 'plantilla_texto', r.texto))
      on conflict do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  if extract(minute from now()) = 7 then delete from public.ticket_avisos_envios where creado_en < now() - interval '60 days'; end if;
  perform public.avisos_despachar();
  return n;
end $$;

-- Reservado nuevo y barra cerrada: se avisa en el momento. Si algo falla aquí, el reservado o el cierre se guardan igual.
create function public.avisos_tras_reservado() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.estado in ('reservado', 'llegado') and (tg_op = 'INSERT' or old.estado in ('libre', 'pendiente'))
     and exists (select 1 from public.ticket_avisos_moviles where owner_id = new.owner_id)
     and public.avisos_on(coalesce((select ajustes from public.ticket_avisos_config where owner_id = new.owner_id), '{}'::jsonb), 'reservado') then
    insert into public.ticket_avisos_envios (owner_id, tipo, datos)
    select new.owner_id, 'reservado', jsonb_build_object('evento_id', ev.id, 'evento', ev.nombre, 'reservado', new.nombre, 'cliente', new.cliente, 'personas', new.personas, 'senal', new.senal, 'web', new.web_pedido_id is not null)
      from public.ticket_eventos ev where ev.id = new.evento_id and ev.borrado_en is null;
    perform public.avisos_despachar();
  end if;
  return null;
exception when others then return null;
end $$;
create trigger avisos_tras_reservado after insert or update of estado on public.ticket_reservados for each row execute function public.avisos_tras_reservado();

create function public.avisos_tras_cierre() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.ticket_avisos_moviles where owner_id = new.owner_id)
     and public.avisos_on(coalesce((select ajustes from public.ticket_avisos_config where owner_id = new.owner_id), '{}'::jsonb), 'cierre') then
    insert into public.ticket_avisos_envios (owner_id, tipo, datos)
    select new.owner_id, 'cierre', jsonb_build_object('evento_id', ev.id, 'evento', ev.nombre, 'barra', p.nombre, 'facturacion', new.facturacion, 'tickets', new.tickets, 'descuadre', new.contado - new.esperado)
      from public.ticket_eventos ev left join public.ticket_puntos p on p.id = new.punto_id where ev.id = new.evento_id;
    perform public.avisos_despachar();
  end if;
  return null;
exception when others then return null;
end $$;
create trigger avisos_tras_cierre after insert on public.ticket_cierres for each row execute function public.avisos_tras_cierre();

-- El envío coge cada aviso una sola vez, aunque se solapen dos pasadas
create function public.avisos_reclamar(p_limite integer) returns setof public.ticket_avisos_envios language sql security definer set search_path to '' as $$
  update public.ticket_avisos_envios x set enviado_en = now(), intentos = x.intentos + 1
   where x.id in (select id from public.ticket_avisos_envios where enviado_en is null and creado_en > now() - interval '1 hour' order by creado_en limit p_limite for update skip locked)
  returning x.*;
$$;

revoke execute on function public.avisos_reglas_limite(), public.avisos_alta_movil(text, text, text, text), public.avisos_baja_movil(text), public.avisos_cruza(uuid, text, numeric),
  public.avisos_on(jsonb, text), public.avisos_cada(jsonb, text), public.avisos_entradas(uuid), public.avisos_dentro(uuid), public.avisos_despachar(), public.avisos_revisar(),
  public.avisos_tras_reservado(), public.avisos_tras_cierre(), public.avisos_reclamar(integer) from public, anon, authenticated;
grant execute on function public.avisos_alta_movil(text, text, text, text), public.avisos_baja_movil(text) to authenticated;
grant execute on function public.avisos_reclamar(integer), public.avisos_revisar() to service_role;

select cron.schedule('tixfast-avisos', '* * * * *', $$select public.avisos_revisar() where exists (select 1 from public.ticket_avisos_moviles)$$);
