-- ============ FACTURACIÓN · FASE 1: gastos completos, impuestos, eventos y presupuestos ============
-- 1) Huella: el importe total del registro es base + IVA. La retención de IRPF solo reduce lo que se cobra.
--    Las facturas ya emitidas no se tocan.
create or replace function public.fac_emitir(p_id uuid) returns public.ticket_fac_facturas
language plpgsql security definer set search_path to '' as $$
declare f public.ticket_fac_facturas; em public.ticket_fac_emisor; uid uuid := auth.uid();
  v_serie text; v_anio int; v_n int; v_codigo text; v_ult date; v_prev text; v_cadena text; v_huella text; v_ahora text; v_off interval;
  v_base numeric := 0; v_iva numeric := 0; v_irpf numeric; v_total numeric; v_desg jsonb;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  select * into f from public.ticket_fac_facturas where id = p_id and owner_id = uid for update;
  if f.id is null then raise exception 'Factura no encontrada' using errcode = 'P0002'; end if;
  if f.tipo <> 'emitida' or f.estado <> 'borrador' then raise exception 'Esta factura ya está emitida' using errcode = 'P0001'; end if;
  select * into em from public.ticket_fac_emisor where owner_id = uid;
  if em.owner_id is null then raise exception 'Faltan tus datos fiscales' using errcode = 'P0001'; end if;
  if coalesce(btrim(f.contacto ->> 'nombre'), '') = '' then raise exception 'Falta el nombre del cliente' using errcode = 'P0001'; end if;
  if coalesce(btrim(f.contacto ->> 'nif'), '') = '' then raise exception 'Falta el NIF del cliente' using errcode = 'P0001'; end if;
  if jsonb_array_length(f.lineas) = 0 then raise exception 'La factura no tiene líneas' using errcode = 'P0001'; end if;
  if f.fecha > (now() at time zone 'Europe/Madrid')::date then raise exception 'La fecha de la factura no puede ser futura' using errcode = 'P0001'; end if;
  if f.rectificativa and f.rectifica_id is null then raise exception 'Una rectificativa debe indicar qué factura corrige' using errcode = 'P0001'; end if;

  with li as (
    select round(coalesce((x ->> 'cantidad')::numeric, 0) * coalesce((x ->> 'precio')::numeric, 0) * (1 - least(greatest(coalesce((x ->> 'descuento')::numeric, 0), 0), 100) / 100), 2) as base,
           coalesce((x ->> 'iva')::numeric, 0) as tipo
    from jsonb_array_elements(f.lineas) x),
  g as (select tipo, sum(base) as base, round(sum(base) * tipo / 100, 2) as cuota from li group by tipo)
  select coalesce(sum(base), 0), coalesce(sum(cuota), 0), coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'base', base, 'cuota', cuota) order by tipo desc), '[]'::jsonb)
    into v_base, v_iva, v_desg from g;
  v_irpf := round(v_base * coalesce(f.irpf_pct, 0) / 100, 2);
  v_total := v_base + v_iva - v_irpf;

  v_serie := case when f.rectificativa then 'R' else coalesce(nullif(f.serie, ''), em.serie, 'F') end;
  v_anio := extract(year from f.fecha)::int;
  select max(fecha) into v_ult from public.ticket_fac_facturas
   where owner_id = uid and tipo = 'emitida' and estado <> 'borrador' and serie = v_serie and extract(year from fecha) = v_anio;
  if v_ult is not null and f.fecha < v_ult then
    raise exception 'La fecha no puede ser anterior a la última factura de la serie (%)', to_char(v_ult, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  insert into public.ticket_fac_contadores as c (owner_id, serie, anio, ultimo) values (uid, v_serie, v_anio, 1)
    on conflict (owner_id, serie, anio) do update set ultimo = c.ultimo + 1 returning ultimo into v_n;
  v_codigo := v_serie || v_anio::text || '-' || lpad(v_n::text, 4, '0');

  select r.huella into v_prev from public.ticket_fac_registro r where r.owner_id = uid and r.evento = 'alta' order by r.id desc limit 1;
  v_off := (now() at time zone 'Europe/Madrid') - (now() at time zone 'UTC');
  v_ahora := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI:SS') || case when v_off >= interval '0' then '+' else '-' end || to_char(abs(extract(epoch from v_off))::int / 3600, 'FM00') || ':' || to_char((abs(extract(epoch from v_off))::int % 3600) / 60, 'FM00');
  v_cadena := 'IDEmisorFactura=' || em.nif || '&NumSerieFactura=' || v_codigo || '&FechaExpedicionFactura=' || to_char(f.fecha, 'DD-MM-YYYY') ||
              '&TipoFactura=' || case when f.rectificativa then 'R1' else 'F1' end || '&CuotaTotal=' || to_char(v_iva, 'FM999999990.00') ||
              '&ImporteTotal=' || to_char(v_base + v_iva, 'FM999999990.00') || '&Huella=' || coalesce(v_prev, '') || '&FechaHoraHusoGenRegistro=' || v_ahora;
  v_huella := upper(encode(extensions.digest(v_cadena, 'sha256'), 'hex'));

  perform set_config('tixfast.fac_emitiendo', 'si', true);
  update public.ticket_fac_facturas set
    estado = 'emitida', serie = v_serie, numero = v_n, codigo = v_codigo,
    base = v_base, cuota_iva = v_iva, cuota_irpf = v_irpf, total = v_total, desglose = v_desg,
    emisor = to_jsonb(em) - array['owner_id','actualizado_en','color','plantilla','serie','iva_def','irpf_def','vencimiento_dias','qr'],
    plantilla = coalesce(f.plantilla, em.plantilla),
    huella = v_huella, huella_anterior = v_prev, registrada_en = now(),
    registro = jsonb_build_object('cadena', v_cadena, 'fecha_hora', v_ahora, 'tipo', case when f.rectificativa then 'R1' else 'F1' end)
  where id = f.id returning * into f;
  perform set_config('tixfast.fac_emitiendo', '', true);
  insert into public.ticket_fac_registro (owner_id, factura_id, evento, codigo, huella, huella_anterior, cadena)
    values (uid, f.id, 'alta', v_codigo, v_huella, v_prev, v_cadena);
  return f;
end $$;
revoke all on function public.fac_emitir(uuid) from public, anon;
grant execute on function public.fac_emitir(uuid) to authenticated;

-- 2) Gastos: qué documento es, qué parte se deduce y en qué trimestre se declara.
--    Los valores por defecto dejan los gastos que ya existen exactamente como estaban.
alter table public.ticket_fac_facturas
  add column if not exists documento text not null default 'factura' check (documento in ('factura','ticket','recibo')),
  add column if not exists regimen text not null default 'nacional' check (regimen in ('nacional','ue','isp')),
  add column if not exists iva_deducible numeric(5,2) not null default 100 check (iva_deducible between 0 and 100),
  add column if not exists irpf_deducible numeric(5,2) not null default 100 check (irpf_deducible between 0 and 100),
  add column if not exists modelo_retencion text check (modelo_retencion in ('111','115')),
  add column if not exists fecha_declaracion date,
  add column if not exists archivo_huella text check (length(archivo_huella) <= 64);

-- 3) Ajustes de impuestos (aparte de los datos fiscales, que se copian dentro de cada factura)
create table if not exists public.ticket_fac_ajustes (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  estimacion text not null default 'simplificada' check (estimacion in ('simplificada','normal')),
  cifra_menor_250 boolean not null default false,
  sin_130 boolean not null default false,
  modo_202 text not null default 'cuota' check (modo_202 in ('cuota','gestoria','no')),
  base_202 numeric(12,2) check (base_202 >= 0),
  gestoria_nombre text check (length(gestoria_nombre) <= 120),
  gestoria_email text check (length(gestoria_email) <= 160),
  actualizado_en timestamptz not null default now()
);

-- 4) Por trimestre: importes que no están en TIXFAST y lo que se presentó de verdad
create table if not exists public.ticket_fac_trimestres (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  anio int not null check (anio between 2020 and 2100),
  tri int not null check (tri between 1 and 4),
  otros jsonb not null default '{}'::jsonb check (jsonb_typeof(otros) = 'object' and pg_column_size(otros) < 8000),
  importe_202 numeric(12,2) check (importe_202 >= 0),
  presentados jsonb not null default '{}'::jsonb check (jsonb_typeof(presentados) = 'object' and pg_column_size(presentados) < 64000),
  actualizado_en timestamptz not null default now(),
  primary key (owner_id, anio, tri)
);

-- 5) Eventos: qué parte se suma en Impuestos (lo demás ya está en facturas)
create table if not exists public.ticket_fac_eventos (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  evento_id uuid not null references public.ticket_eventos(id) on delete cascade,
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 32000),
  actualizado_en timestamptz not null default now(),
  primary key (owner_id, evento_id)
);
create index if not exists ticket_fac_eventos_evento_idx on public.ticket_fac_eventos (evento_id);

-- 6) Presupuestos: numeración propia, fuera de las facturas, de la huella y de las sumas
create table if not exists public.ticket_fac_presupuestos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  numero int, codigo text check (length(codigo) <= 40),
  estado text not null default 'borrador' check (estado in ('borrador','enviado','aceptado','rechazado')),
  fecha date not null default current_date, validez date,
  contacto_id uuid references public.ticket_fac_contactos(id) on delete set null,
  contacto jsonb not null default '{}'::jsonb,
  lineas jsonb not null default '[]'::jsonb check (jsonb_typeof(lineas) = 'array' and jsonb_array_length(lineas) <= 200),
  base numeric(12,2) not null default 0, cuota_iva numeric(12,2) not null default 0,
  irpf_pct numeric(5,2) not null default 0, cuota_irpf numeric(12,2) not null default 0, total numeric(12,2) not null default 0,
  desglose jsonb not null default '[]'::jsonb,
  forma_pago text check (length(forma_pago) <= 60), notas text check (length(notas) <= 2000),
  plantilla text check (plantilla in ('clasica','moderna','minimal')),
  factura_id uuid references public.ticket_fac_facturas(id) on delete set null,
  creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now()
);
create unique index if not exists ticket_fac_presupuestos_codigo_uq on public.ticket_fac_presupuestos (owner_id, codigo);
create index if not exists ticket_fac_presupuestos_owner_idx on public.ticket_fac_presupuestos (owner_id, fecha desc);
create index if not exists ticket_fac_presupuestos_contacto_idx on public.ticket_fac_presupuestos (contacto_id);
create index if not exists ticket_fac_presupuestos_factura_idx on public.ticket_fac_presupuestos (factura_id);

alter table public.ticket_fac_ajustes enable row level security;
alter table public.ticket_fac_trimestres enable row level security;
alter table public.ticket_fac_eventos enable row level security;
alter table public.ticket_fac_presupuestos enable row level security;
create policy fac_ajustes_own on public.ticket_fac_ajustes for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy fac_trimestres_own on public.ticket_fac_trimestres for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy fac_eventos_own on public.ticket_fac_eventos for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy fac_presupuestos_own on public.ticket_fac_presupuestos for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.ticket_fac_ajustes, public.ticket_fac_trimestres, public.ticket_fac_eventos, public.ticket_fac_presupuestos from anon;
grant select, insert, update, delete on public.ticket_fac_ajustes, public.ticket_fac_trimestres, public.ticket_fac_eventos, public.ticket_fac_presupuestos to authenticated;

-- El número lo pone siempre el servidor. La serie «#P» del contador no puede coincidir con ninguna serie de facturas.
create or replace function public.fac_presupuesto_guardar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_n int; v_anio int;
begin
  if tg_op = 'DELETE' then
    if old.factura_id is not null then raise exception 'Este presupuesto ya tiene factura: no se puede borrar' using errcode = 'P0001'; end if;
    return old;
  end if;
  new.actualizado_en := now();
  if tg_op = 'INSERT' then
    -- También cubre a quien llame sin pasar por la app: nadie gasta el contador de otra cuenta
    if auth.uid() is not null and new.owner_id is distinct from auth.uid() then raise exception 'No tienes permiso para esto' using errcode = '42501'; end if;
    v_anio := extract(year from new.fecha)::int;
    insert into public.ticket_fac_contadores as c (owner_id, serie, anio, ultimo) values (new.owner_id, '#P', v_anio, 1)
      on conflict (owner_id, serie, anio) do update set ultimo = c.ultimo + 1 returning ultimo into v_n;
    new.numero := v_n; new.codigo := 'P' || v_anio::text || '-' || lpad(v_n::text, 4, '0'); new.factura_id := null;
    return new;
  end if;
  if new.numero is distinct from old.numero or new.codigo is distinct from old.codigo or new.owner_id is distinct from old.owner_id then
    raise exception 'El número del presupuesto no se puede cambiar' using errcode = 'P0001';
  end if;
  if old.factura_id is not null and new.factura_id is not null
     and (to_jsonb(new) - array['actualizado_en','contacto_id']) is distinct from (to_jsonb(old) - array['actualizado_en','contacto_id']) then
    raise exception 'Este presupuesto ya tiene factura: duplícalo para hacer cambios' using errcode = 'P0001';
  end if;
  if new.factura_id is not null and new.factura_id is distinct from old.factura_id
     and not exists (select 1 from public.ticket_fac_facturas f where f.id = new.factura_id and f.owner_id = new.owner_id and f.tipo = 'emitida') then
    raise exception 'Factura no encontrada' using errcode = 'P0002';
  end if;
  return new;
end $$;
revoke all on function public.fac_presupuesto_guardar() from public, anon, authenticated;
drop trigger if exists fac_presupuesto_guardar on public.ticket_fac_presupuestos;
create trigger fac_presupuesto_guardar before insert or update or delete on public.ticket_fac_presupuestos for each row execute function public.fac_presupuesto_guardar();
do $$ begin
  if to_regprocedure('public.ticket_funcion_permitida()') is not null then
    drop trigger if exists ticket_plan_ticket_fac_presupuestos on public.ticket_fac_presupuestos;
    create trigger ticket_plan_ticket_fac_presupuestos before insert on public.ticket_fac_presupuestos for each row execute function public.ticket_funcion_permitida('facturacion');
  end if;
end $$;

-- Pasa un presupuesto a borrador de factura. Si ya lo tiene, devuelve el mismo (nunca dos).
create or replace function public.fac_presupuesto_facturar(p_id uuid) returns uuid
language plpgsql security invoker set search_path to '' as $$
declare p public.ticket_fac_presupuestos; v_id uuid; v_venc int; hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  select * into p from public.ticket_fac_presupuestos where id = p_id and owner_id = auth.uid() for update;
  if p.id is null then raise exception 'Presupuesto no encontrado' using errcode = 'P0002'; end if;
  if p.factura_id is not null then return p.factura_id; end if;
  if jsonb_array_length(p.lineas) = 0 then raise exception 'El presupuesto no tiene conceptos' using errcode = 'P0001'; end if;
  select vencimiento_dias into v_venc from public.ticket_fac_emisor where owner_id = auth.uid();
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, vencimiento, contacto_id, contacto, lineas, base, cuota_iva, irpf_pct, cuota_irpf, total, desglose, forma_pago, notas, plantilla)
  values (auth.uid(), 'emitida', 'borrador', hoy, hoy + coalesce(v_venc, 30), p.contacto_id, p.contacto, p.lineas, p.base, p.cuota_iva, p.irpf_pct, p.cuota_irpf, p.total, p.desglose, p.forma_pago, p.notas, p.plantilla)
  returning id into v_id;
  update public.ticket_fac_presupuestos set factura_id = v_id, estado = 'aceptado' where id = p.id;
  return v_id;
end $$;
revoke all on function public.fac_presupuesto_facturar(uuid) from public, anon;
grant execute on function public.fac_presupuesto_facturar(uuid) to authenticated;

-- 7) Ventas de los eventos de un periodo, ya sumadas por punto (sin anuladas ni invitaciones)
create or replace function public.fac_ventas_eventos(p_desde date, p_hasta date)
returns table (evento_id uuid, punto_id uuid, total numeric, unidades bigint)
language sql stable security invoker set search_path to '' as $$
  select v.evento_id, v.punto_id, sum(v.precio), count(*)
    from public.ticket_eventos e join public.ticket_ventas v on v.evento_id = e.id
   where e.owner_id = (select auth.uid()) and e.borrado_en is null and e.fecha between p_desde and p_hasta
     and not coalesce(v.anulada, false) and coalesce(v.metodo_pago, '') not like 'invitacion%'
   group by v.evento_id, v.punto_id
$$;
revoke all on function public.fac_ventas_eventos(date, date) from public, anon;
grant execute on function public.fac_ventas_eventos(date, date) to authenticated;
