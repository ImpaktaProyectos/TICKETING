-- ============ FACTURACIÓN · copia de los archivos en el Google Drive del organizador ============
-- La app nunca lee estas tablas: solo la función «drive» (service_role). El permiso de Google se guarda cifrado.
create table if not exists public.ticket_fac_drive (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  permiso text not null,                        -- refresh token cifrado (AES-GCM) con DRIVE_CLAVE
  email text, carpeta_id text,
  reconectar boolean not null default false,
  ocupado_hasta timestamptz not null default now(),
  creado_en timestamptz not null default now()
);
-- Un solo uso y 10 minutos: une la vuelta de Google con la cuenta que la pidió
create table if not exists public.ticket_fac_drive_estados (
  huella text primary key, owner_id uuid not null references auth.users(id) on delete cascade, caduca_en timestamptz not null
);
create index if not exists ticket_fac_drive_estados_owner_idx on public.ticket_fac_drive_estados (owner_id);
-- Cola y registro: una fila por factura. Sin clave ajena a la factura: al borrarla queda pendiente de papelera.
create table if not exists public.ticket_fac_drive_archivos (
  factura_id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  drive_id text, archivo_path text,
  estado text not null default 'pendiente' check (estado in ('pendiente','copiado','fallido')),
  borrar boolean not null default false,
  version int not null default 1, intentos int not null default 0, proximo_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists ticket_fac_drive_cola_idx on public.ticket_fac_drive_archivos (owner_id, proximo_en) where estado = 'pendiente';
alter table public.ticket_fac_drive enable row level security;
alter table public.ticket_fac_drive_estados enable row level security;
alter table public.ticket_fac_drive_archivos enable row level security;
revoke all on public.ticket_fac_drive, public.ticket_fac_drive_estados, public.ticket_fac_drive_archivos from public, anon, authenticated;
grant all on public.ticket_fac_drive, public.ticket_fac_drive_estados, public.ticket_fac_drive_archivos to service_role;

-- Apunta en la cola cuando cambia el archivo o el trimestre. Nunca puede impedir guardar una factura.
create or replace function public.fac_drive_encolar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare o uuid := coalesce(new.owner_id, old.owner_id);
begin
  if not exists (select 1 from public.ticket_fac_drive where owner_id = o) then return null; end if;
  if tg_op = 'DELETE' then
    update public.ticket_fac_drive_archivos set borrar = true, estado = 'pendiente', version = version + 1, intentos = 0, proximo_en = now() where factura_id = old.id;
  elsif new.archivo_path is not null and (tg_op = 'INSERT' or (new.archivo_path, new.archivo_huella, new.fecha, new.fecha_operacion, new.fecha_declaracion) is distinct from (old.archivo_path, old.archivo_huella, old.fecha, old.fecha_operacion, old.fecha_declaracion)) then
    insert into public.ticket_fac_drive_archivos as a (factura_id, owner_id) values (new.id, o)
      on conflict (factura_id) do update set estado = 'pendiente', borrar = false, version = a.version + 1, intentos = 0, proximo_en = now();
  end if;
  return null;
exception when others then return null;
end $$;
revoke all on function public.fac_drive_encolar() from public, anon, authenticated;
drop trigger if exists fac_drive_encolar on public.ticket_fac_facturas;
create trigger fac_drive_encolar after insert or update or delete on public.ticket_fac_facturas for each row execute function public.fac_drive_encolar();

-- «Copiar lo que ya tengo» y «Reintentar»: vuelve a poner en la cola lo que falta
create or replace function public.fac_drive_encolar_todo(p_owner uuid) returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  insert into public.ticket_fac_drive_archivos as a (factura_id, owner_id)
    select id, owner_id from public.ticket_fac_facturas where owner_id = p_owner and archivo_path is not null
    on conflict (factura_id) do update set estado = 'pendiente', version = a.version + 1, intentos = 0, proximo_en = now() where a.estado <> 'copiado';
  get diagnostics n = row_count;
  update public.ticket_fac_drive_archivos set estado = 'pendiente', intentos = 0, proximo_en = now() where owner_id = p_owner and borrar and estado = 'fallido';
  return n;
end $$;
-- Una sola copia a la vez por cuenta: evita carpetas y archivos repetidos
create or replace function public.fac_drive_ocupar(p_owner uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  update public.ticket_fac_drive set ocupado_hasta = now() + interval '3 minutes' where owner_id = p_owner and not reconectar and ocupado_hasta <= now();
  return found;
end $$;
revoke all on function public.fac_drive_encolar_todo(uuid), public.fac_drive_ocupar(uuid) from public, anon, authenticated;
grant execute on function public.fac_drive_encolar_todo(uuid), public.fac_drive_ocupar(uuid) to service_role;

-- Cada 15 minutos se copia lo que haya quedado pendiente (solo si hay algo)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'tixfast-drive';
    perform cron.schedule('tixfast-drive', '*/15 * * * *', $c$
      select net.http_post(
        url := 'https://xnhcquehlyalwgqmdiov.supabase.co/functions/v1/drive',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object('accion', 'cola', 'clave', (select valor from public.ticket_pago_config where clave = 'cron_clave')),
        timeout_milliseconds := 55000)
      where exists (select 1 from public.ticket_fac_drive_archivos a join public.ticket_fac_drive d using (owner_id) where a.estado = 'pendiente' and a.proximo_en <= now() and not d.reconectar);
      delete from public.ticket_fac_drive_estados where caduca_en < now();
    $c$);
  end if;
end $$;
