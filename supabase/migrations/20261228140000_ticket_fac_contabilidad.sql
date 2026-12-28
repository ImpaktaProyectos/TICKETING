-- ============ FACTURACIÓN · CONTABILIDAD: asientos escritos a mano y saldos iniciales ============
-- Los demás asientos se calculan en la app desde facturas, eventos, banco e impuestos: no se guardan.
create or replace function public.fac_asiento_cuadra(p jsonb) returns boolean
language plpgsql immutable set search_path to '' as $$
declare l jsonb; d numeric; h numeric; s numeric := 0; t numeric := 0;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 2 and 100 then return false; end if;
  for l in select * from jsonb_array_elements(p) loop
    if coalesce(l ->> 'cuenta', '') !~ '^[1-7][0-9]{2,7}$' then return false; end if;
    d := coalesce((l ->> 'debe')::numeric, 0); h := coalesce((l ->> 'haber')::numeric, 0);
    if d < 0 or h < 0 or (d > 0) = (h > 0) or d <> round(d, 2) or h <> round(h, 2) then return false; end if;
    s := s + d - h; t := t + d;
  end loop;
  return s = 0 and t > 0 and t < 1e12;
exception when others then return false;
end $$;
revoke all on function public.fac_asiento_cuadra(jsonb) from public, anon;
grant execute on function public.fac_asiento_cuadra(jsonb) to authenticated, service_role;
create table if not exists public.ticket_fac_asientos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo text not null default 'manual' check (tipo in ('manual','apertura')),
  fecha date not null, concepto text not null default '' check (length(concepto) <= 200),
  lineas jsonb not null, creado_en timestamptz not null default now(),
  constraint ticket_fac_asientos_cuadra check (public.fac_asiento_cuadra(lineas)),
  constraint ticket_fac_asientos_apertura check (tipo <> 'apertura' or (extract(month from fecha) = 1 and extract(day from fecha) = 1))
);
create index if not exists ticket_fac_asientos_owner_idx on public.ticket_fac_asientos (owner_id, fecha);
create unique index if not exists ticket_fac_asientos_apertura_uq on public.ticket_fac_asientos (owner_id, fecha) where tipo = 'apertura';
alter table public.ticket_fac_asientos enable row level security;
create policy fac_asientos_own on public.ticket_fac_asientos for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.ticket_fac_asientos from public, anon, authenticated;
grant select, insert, update, delete on public.ticket_fac_asientos to authenticated;
grant all on public.ticket_fac_asientos to service_role;
do $$ begin
  if to_regprocedure('public.ticket_funcion_permitida()') is not null then
    drop trigger if exists ticket_plan_ticket_fac_asientos on public.ticket_fac_asientos;
    create trigger ticket_plan_ticket_fac_asientos before insert on public.ticket_fac_asientos for each row execute function public.ticket_funcion_permitida('facturacion');
  end if;
end $$;
