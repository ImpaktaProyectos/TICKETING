-- ============ FACTURACIÓN · VERI*FACTU: envío de cada factura a la Agencia Tributaria ============
-- Apagado por defecto. Al activarlo, «fac_emitir» crea en la misma operación la factura y su registro encadenado;
-- la función «verifactu» los envía por orden. Las facturas anteriores ni se envían ni se tocan.

-- 1) Por qué una venta no lleva IVA (exenta, no sujeta o inversión del sujeto pasivo). Obligatorio solo con VERI*FACTU activo.
alter table public.ticket_fac_facturas add column if not exists iva_motivo text check (iva_motivo in ('E1','E2','E3','E4','E5','E6','N1','N2','S2'));

-- 2) Conexión de cada cuenta. La app nunca lee esta tabla: el certificado se guarda cifrado y solo lo usa la función del servidor.
create table if not exists public.ticket_fac_verifactu (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  activo boolean not null default false,
  instalacion uuid not null default gen_random_uuid(),
  nif text not null, certificado text not null, titular text, sello boolean not null default false, caduca_en timestamptz not null,
  prueba_ok_en timestamptz, activado_en timestamptz,
  proximo_envio timestamptz not null default now(), ocupado_hasta timestamptz not null default now(),
  fallos int not null default 0, error text,
  actualizado_en timestamptz not null default now()
);
-- 3) Registros: datos congelados y encadenados. Se crean solo desde fac_emitir y fac_vf_corregir.
create table if not exists public.ticket_fac_vf_registros (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  factura_id uuid not null references public.ticket_fac_facturas(id),
  tipo text not null check (tipo in ('alta','subsanacion')),
  instalacion uuid not null, codigo text not null, huella text not null, huella_anterior text,
  datos jsonb not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptado','con_errores','rechazado')),
  error text, mensaje text, csv text, enviado_en timestamptz,
  creado_en timestamptz not null default now()
);
create unique index if not exists ticket_fac_vf_cadena_uq on public.ticket_fac_vf_registros (owner_id, instalacion, coalesce(huella_anterior, ''));
create index if not exists ticket_fac_vf_factura_idx on public.ticket_fac_vf_registros (factura_id, id);
create index if not exists ticket_fac_vf_orden_idx on public.ticket_fac_vf_registros (owner_id, instalacion, id desc);
create index if not exists ticket_fac_vf_cola_idx on public.ticket_fac_vf_registros (owner_id, id) where estado = 'pendiente';
alter table public.ticket_fac_verifactu enable row level security;
alter table public.ticket_fac_vf_registros enable row level security;
revoke all on public.ticket_fac_verifactu, public.ticket_fac_vf_registros from public, anon, authenticated;
grant all on public.ticket_fac_verifactu, public.ticket_fac_vf_registros to service_role;
grant select on public.ticket_fac_vf_registros to authenticated;
drop policy if exists fac_vf_propios on public.ticket_fac_vf_registros;
create policy fac_vf_propios on public.ticket_fac_vf_registros for select to authenticated using (owner_id = (select auth.uid()));

-- 4) Comprobaciones
create or replace function public.fac_hora(p timestamptz) returns text language sql stable set search_path to '' as $$
  select to_char(p at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI:SS') || '+' || to_char((extract(epoch from (p at time zone 'Europe/Madrid') - (p at time zone 'UTC')) / 3600)::int, 'FM00') || ':00'
$$;
-- Misma lista que supabase/functions/_shared/verifactu.js (lo comprueba verifactu.test.mjs)
create or replace function public.fac_pais(p text) returns text language sql immutable set search_path to '' as $$
  select case when coalesce(btrim(p), '') = '' or btrim(p) = 'ES' then 'ES' else ('{"espana":"ES","alemania":"DE","austria":"AT","belgica":"BE","bulgaria":"BG","chipre":"CY","croacia":"HR","dinamarca":"DK","eslovaquia":"SK","eslovenia":"SI","estonia":"EE","finlandia":"FI","francia":"FR","grecia":"GR","hungria":"HU","irlanda":"IE","italia":"IT","letonia":"LV","lituania":"LT","luxemburgo":"LU","malta":"MT","paises bajos":"NL","polonia":"PL","portugal":"PT","republica checa":"CZ","rumania":"RO","suecia":"SE","andorra":"AD","argentina":"AR","brasil":"BR","canada":"CA","chile":"CL","china":"CN","colombia":"CO","estados unidos":"US","japon":"JP","marruecos":"MA","mexico":"MX","noruega":"NO","peru":"PE","reino unido":"GB","suiza":"CH","turquia":"TR","uruguay":"UY","venezuela":"VE"}'::jsonb) ->> translate(lower(btrim(p)), 'áéíóúàèìòùüñ', 'aeiouaeiouun') end
$$;
create or replace function public.fac_nif_valido(p text) returns boolean language plpgsql immutable set search_path to '' as $$
declare s int := 0; d int; n text; c text := right(p, 1);
begin
  if p ~ '^([0-9]{8}|[XYZKLM][0-9]{7})[A-Z]$' then
    n := case left(p, 1) when 'X' then '0' when 'Y' then '1' when 'Z' then '2' when 'K' then '' when 'L' then '' when 'M' then '' else left(p, 1) end || substr(p, 2, 7);
    return c = substr('TRWAGMYFPDXBNJZSQVHLCKE', n::int % 23 + 1, 1);
  elsif p ~ '^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$' then
    for i in 1..7 loop d := substr(p, i + 1, 1)::int; if i % 2 = 1 then d := d * 2; d := d / 10 + d % 10; end if; s := s + d; end loop;
    s := (10 - s % 10) % 10;
    return c = s::text or c = substr('JABCDEFGHI', s + 1, 1);
  end if;
  return false;
end $$;

-- 5) Emitir: igual que antes y, con VERI*FACTU activo, crea también el registro
create or replace function public.fac_emitir(p_id uuid) returns public.ticket_fac_facturas
language plpgsql security definer set search_path to '' as $$
declare f public.ticket_fac_facturas; em public.ticket_fac_emisor; uid uuid := auth.uid();
  v_serie text; v_anio int; v_n int; v_codigo text; v_ult date; v_prev text; v_cadena text; v_huella text; v_ahora text; 
  v_base numeric := 0; v_iva numeric := 0; v_irpf numeric; v_total numeric; v_desg jsonb;
  vf public.ticket_fac_verifactu; an public.ticket_fac_vf_registros; o public.ticket_fac_facturas; v_ts timestamptz; v_pais text; v_nif text; v_datos jsonb;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  -- Una emisión a la vez por cuenta: dos facturas no pueden encadenarse con la misma anterior
  perform pg_advisory_xact_lock(hashtextextended('fac_emitir:' || uid::text, 0));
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

  select * into vf from public.ticket_fac_verifactu where owner_id = uid and activo;
  if vf.owner_id is not null then
    if em.nif <> vf.nif then raise exception 'El NIF de tus datos fiscales no es el del certificado de VERI*FACTU. Revísalo en Ajustes' using errcode = 'P0001'; end if;
    v_nif := upper(regexp_replace(f.contacto ->> 'nif', '[^A-Za-z0-9]', '', 'g')); v_pais := public.fac_pais(f.contacto ->> 'pais');
    if v_pais is null then raise exception 'Revisa el país del cliente: no se reconoce «%»', f.contacto ->> 'pais' using errcode = 'P0001'; end if;
    if v_pais = 'ES' and not public.fac_nif_valido(v_nif) then raise exception 'El NIF del cliente no es correcto' using errcode = 'P0001'; end if;
    if f.fecha_operacion > f.fecha then raise exception 'La fecha de la operación no puede ser posterior a la de la factura' using errcode = 'P0001'; end if;
    if f.iva_motivo is null and exists (select 1 from jsonb_array_elements(f.lineas) x where coalesce((x ->> 'iva')::numeric, 0) = 0) then
      raise exception 'Indica por qué la venta no lleva IVA' using errcode = 'P0001';
    end if;
    select * into an from public.ticket_fac_vf_registros where owner_id = uid and instalacion = vf.instalacion order by id desc limit 1;
  end if;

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

  if vf.owner_id is not null then v_prev := an.huella;   -- al activar empieza una cadena nueva
  else select r.huella into v_prev from public.ticket_fac_registro r where r.owner_id = uid and r.evento = 'alta' order by r.id desc limit 1; end if;
  v_ts := clock_timestamp(); v_ahora := public.fac_hora(v_ts);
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
    huella = v_huella, huella_anterior = v_prev, registrada_en = v_ts, iva_motivo = case when exists (select 1 from jsonb_array_elements(f.lineas) x where coalesce((x ->> 'iva')::numeric, 0) = 0) then f.iva_motivo end,
    registro = jsonb_build_object('cadena', v_cadena, 'fecha_hora', v_ahora, 'tipo', case when f.rectificativa then 'R1' else 'F1' end, 'verifactu', vf.owner_id is not null)
  where id = f.id returning * into f;
  perform set_config('tixfast.fac_emitiendo', '', true);
  insert into public.ticket_fac_registro (owner_id, factura_id, evento, codigo, huella, huella_anterior, cadena)
    values (uid, f.id, 'alta', v_codigo, v_huella, v_prev, v_cadena);
  if vf.owner_id is not null then
    if f.rectificativa then select * into o from public.ticket_fac_facturas where id = f.rectifica_id and owner_id = uid; end if;
    v_datos := jsonb_build_object('nif', em.nif, 'razon', em.razon_social, 'codigo', v_codigo, 'fecha', f.fecha, 'fecha_operacion', f.fecha_operacion,
      'tipo', case when f.rectificativa then 'R1' else 'F1' end,
      'rectifica', case when o.codigo is not null then jsonb_build_array(jsonb_build_object('nif', coalesce(o.emisor ->> 'nif', em.nif), 'codigo', o.codigo, 'fecha', o.fecha)) else '[]'::jsonb end,
      'descripcion', (select left(string_agg(btrim(x ->> 'concepto'), ', '), 500) from jsonb_array_elements(f.lineas) x where btrim(coalesce(x ->> 'concepto', '')) <> ''),
      'destinatario', jsonb_build_object('nombre', btrim(f.contacto ->> 'nombre'), 'nif', v_nif, 'pais', v_pais),
      'desglose', (select jsonb_agg(case when (x ->> 'tipo')::numeric = 0 then x || jsonb_build_object('motivo', f.iva_motivo) else x end) from jsonb_array_elements(v_desg) x),
      'cuota', v_iva, 'importe', v_base + v_iva, 'fecha_hora', v_ahora, 'instalacion', vf.instalacion,
      'anterior', case when an.id is not null then jsonb_build_object('nif', an.datos ->> 'nif', 'codigo', an.codigo, 'fecha', an.datos ->> 'fecha', 'huella', an.huella) end, 'huella', v_huella);
    insert into public.ticket_fac_vf_registros (owner_id, factura_id, tipo, instalacion, codigo, huella, huella_anterior, datos)
      values (uid, f.id, 'alta', vf.instalacion, v_codigo, v_huella, v_prev, v_datos);
  end if;
  return f;
end $$;
revoke all on function public.fac_emitir(uuid) from public, anon;
grant execute on function public.fac_emitir(uuid) to authenticated;

-- 6) Volver a enviar una factura rechazada o aceptada con errores. Solo cambian nombre y NIF del cliente tal y como constan en Hacienda;
--    la factura no se toca. Importes, fechas o conceptos se corrigen con una rectificativa.
create or replace function public.fac_vf_corregir(p_factura uuid, p_nombre text, p_nif text) returns bigint
language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); vf public.ticket_fac_verifactu; u public.ticket_fac_vf_registros; an public.ticket_fac_vf_registros;
  d jsonb; v_nif text := upper(regexp_replace(coalesce(p_nif, ''), '[^A-Za-z0-9]', '', 'g')); v_ahora text; v_cadena text; v_huella text; v_id bigint; v_previo text;
begin
  if uid is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fac_emitir:' || uid::text, 0));
  select * into u from public.ticket_fac_vf_registros where factura_id = p_factura and owner_id = uid order by id desc limit 1;
  if u.id is null then raise exception 'Factura no encontrada' using errcode = 'P0002'; end if;
  if u.estado not in ('rechazado','con_errores') then raise exception 'Esta factura no necesita corrección' using errcode = 'P0001'; end if;
  select * into vf from public.ticket_fac_verifactu where owner_id = uid and activo;
  if vf.owner_id is null then raise exception 'VERI*FACTU no está activo' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_nombre), '') = '' or v_nif = '' then raise exception 'Faltan el nombre o el NIF del cliente' using errcode = 'P0001'; end if;
  if u.datos #>> '{destinatario,pais}' = 'ES' and not public.fac_nif_valido(v_nif) then raise exception 'El NIF del cliente no es correcto' using errcode = 'P0001'; end if;
  -- X: Hacienda nunca llegó a aceptarla · S: la tiene, pero rechazó la última corrección · N: la tiene
  v_previo := case when not exists (select 1 from public.ticket_fac_vf_registros where factura_id = p_factura and estado in ('aceptado','con_errores')) then 'X' when u.estado = 'rechazado' then 'S' else 'N' end;
  select * into an from public.ticket_fac_vf_registros where owner_id = uid and instalacion = vf.instalacion order by id desc limit 1;
  v_ahora := public.fac_hora(clock_timestamp());
  v_cadena := 'IDEmisorFactura=' || (u.datos ->> 'nif') || '&NumSerieFactura=' || u.codigo || '&FechaExpedicionFactura=' || to_char((u.datos ->> 'fecha')::date, 'DD-MM-YYYY') || '&TipoFactura=' || (u.datos ->> 'tipo') ||
    '&CuotaTotal=' || to_char((u.datos ->> 'cuota')::numeric, 'FM999999990.00') || '&ImporteTotal=' || to_char((u.datos ->> 'importe')::numeric, 'FM999999990.00') || '&Huella=' || coalesce(an.huella, '') || '&FechaHoraHusoGenRegistro=' || v_ahora;
  v_huella := upper(encode(extensions.digest(v_cadena, 'sha256'), 'hex'));
  d := u.datos || jsonb_build_object('destinatario', (u.datos -> 'destinatario') || jsonb_build_object('nombre', left(btrim(p_nombre), 120), 'nif', v_nif), 'fecha_hora', v_ahora, 'instalacion', vf.instalacion, 'huella', v_huella,
    'subsanacion', 'S', 'rechazo_previo', v_previo, 'anterior', case when an.id is not null then jsonb_build_object('nif', an.datos ->> 'nif', 'codigo', an.codigo, 'fecha', an.datos ->> 'fecha', 'huella', an.huella) end);
  insert into public.ticket_fac_vf_registros (owner_id, factura_id, tipo, instalacion, codigo, huella, huella_anterior, datos)
    values (uid, p_factura, 'subsanacion', vf.instalacion, u.codigo, v_huella, an.huella, d) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.fac_vf_corregir(uuid, text, text) from public, anon;
grant execute on function public.fac_vf_corregir(uuid, text, text) to authenticated;

-- 7) Solo para la función del servidor
create or replace function public.fac_vf_activar(p_owner uuid) returns void language plpgsql security definer set search_path to '' as $$
declare v public.ticket_fac_verifactu; e public.ticket_fac_emisor;
begin
  perform pg_advisory_xact_lock(hashtextextended('fac_emitir:' || p_owner::text, 0));
  select * into v from public.ticket_fac_verifactu where owner_id = p_owner for update;
  select * into e from public.ticket_fac_emisor where owner_id = p_owner;
  if v.owner_id is null or v.prueba_ok_en is null then raise exception 'Antes hay que probar la conexión' using errcode = 'P0001'; end if;
  if v.caduca_en <= now() then raise exception 'El certificado ha caducado' using errcode = 'P0001'; end if;
  if e.nif is distinct from v.nif then raise exception 'El certificado no corresponde al NIF de tus datos fiscales' using errcode = 'P0001'; end if;
  if not public.fac_nif_valido(e.nif) then raise exception 'El NIF de tus datos fiscales no es correcto' using errcode = 'P0001'; end if;
  update public.ticket_fac_verifactu set activo = true, activado_en = now(), error = null, fallos = 0, proximo_envio = now() where owner_id = p_owner and not activo;
end $$;
-- La ley obliga a seguir hasta el 31 de diciembre del año del primer envío
create or replace function public.fac_vf_desactivar(p_owner uuid) returns void language plpgsql security definer set search_path to '' as $$
declare v_primero timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('fac_emitir:' || p_owner::text, 0));
  if exists (select 1 from public.ticket_fac_vf_registros where owner_id = p_owner and estado = 'pendiente') then raise exception 'Hay facturas pendientes de enviar. Espera a que terminen' using errcode = 'P0001'; end if;
  select min(r.enviado_en) into v_primero from public.ticket_fac_vf_registros r join public.ticket_fac_verifactu v on v.owner_id = r.owner_id where r.owner_id = p_owner and r.creado_en >= v.activado_en;
  if date_trunc('year', v_primero at time zone 'Europe/Madrid') = date_trunc('year', now() at time zone 'Europe/Madrid') then
    raise exception 'Se puede desactivar a partir del 1 de enero: la ley obliga a seguir hasta fin de año' using errcode = 'P0001';
  end if;
  update public.ticket_fac_verifactu set activo = false where owner_id = p_owner;
end $$;
-- Un solo envío a la vez por cuenta, para no romper el orden
create or replace function public.fac_vf_ocupar(p_owner uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.ticket_fac_verifactu set ocupado_hasta = now() + interval '3 minutes' where owner_id = p_owner and activo and ocupado_hasta <= now() and proximo_envio <= now() and caduca_en > now();
  return found;
end $$;
create or replace function public.fac_vf_cola() returns setof uuid language sql stable security definer set search_path to '' as $$
  select v.owner_id from public.ticket_fac_verifactu v where v.activo and v.proximo_envio <= now() and v.ocupado_hasta <= now() and v.caduca_en > now()
    and exists (select 1 from public.ticket_fac_vf_registros r where r.owner_id = v.owner_id and r.estado = 'pendiente') order by v.proximo_envio limit 200
$$;
revoke all on function public.fac_vf_activar(uuid), public.fac_vf_desactivar(uuid), public.fac_vf_ocupar(uuid), public.fac_vf_cola() from public, anon, authenticated;
grant execute on function public.fac_vf_activar(uuid), public.fac_vf_desactivar(uuid), public.fac_vf_ocupar(uuid), public.fac_vf_cola() to service_role;
revoke all on function public.fac_hora(timestamptz), public.fac_pais(text), public.fac_nif_valido(text) from public, anon, authenticated;

-- 8) Cada 2 minutos se envía lo pendiente (solo si hay algo)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'tixfast-verifactu';
    perform cron.schedule('tixfast-verifactu', '*/2 * * * *', $c$
      select net.http_post(
        url := 'https://xnhcquehlyalwgqmdiov.supabase.co/functions/v1/verifactu',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object('accion', 'cola', 'clave', (select valor from public.ticket_pago_config where clave = 'cron_clave')),
        timeout_milliseconds := 55000)
      where exists (select 1 from public.fac_vf_cola());
    $c$);
  end if;
end $$;
