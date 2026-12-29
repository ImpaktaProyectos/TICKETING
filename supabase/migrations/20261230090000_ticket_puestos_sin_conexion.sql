-- =====================================================================
-- TIXFAST · LOS PUESTOS DE MULTIPUESTO TAMBIÉN CANJEAN SIN INTERNET
-- ---------------------------------------------------------------------
-- Hasta ahora, sin internet el móvil del puesto dejaba cada ticket «pendiente» y no se entregaba.
-- · puesto_sin_conexion: lo que el móvil descarga mientras hay red para poder decidir solo.
--   La clave que recibe NO es la del evento: se deriva de ella (hmac) y no permite volver atrás.
--   Con ella se reconoce un ticket, pero no se puede fabricar uno que el servidor dé por bueno:
--   al subir, ticket_canje_nucleo comprueba siempre la firma principal.
-- · puesto_subir: sube las entregas hechas sin internet, por lotes y con su hora. Repetir una subida no
--   cuenta dos veces (mismo id). Si dos móviles entregaron el mismo ticket, cuenta la primera que llega
--   y la otra queda en los rechazos como copia.
--   Acepta un móvil con las 12 h de PIN pasadas y hasta 2 días después de caducar su vínculo: son entregas
--   ya hechas y no enseña ningún dato. Un móvil desvinculado por la organización no puede subir nada.
-- · puestos_registro: añade si cada canje o rechazo se hizo sin internet.
-- No cambia ninguna tabla ni el canje con internet.
-- =====================================================================

create or replace function public.puesto_sin_conexion(p_sesion text, p_desde timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.ticket_puesto_sesiones; pu record; e record; v_ids uuid[]; v_desde timestamptz := p_desde - interval '1 minute';
begin
  m := public.ticket_puesto_movil(p_sesion);
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'sesion'); end if;
  if m.desbloqueado_hasta <= now() then return jsonb_build_object('ok', false, 'motivo', 'bloqueada'); end if;
  select * into pu from public.ticket_puestos where id = m.puesto_id;
  select id, fin, qr_clave into e from public.ticket_eventos where id = pu.evento_id;
  if coalesce(e.qr_clave, '') = '' then return jsonb_build_object('ok', false, 'motivo', 'sin_clave'); end if;

  select coalesce(array_agg(p.id), '{}') into v_ids
    from public.ticket_productos p join public.ticket_puntos pt on pt.id = p.punto_id
    join public.ticket_puesto_productos pp on pp.puesto_id = pu.id and pp.consumicion = public.ticket_consumicion(p.nombre)
   where pt.evento_id = e.id;

  return jsonb_build_object('ok', true, 'id', pu.id, 'ahora', now(), 'fin', e.fin,
    'clave', encode(extensions.hmac(convert_to('tixfast-puestos-v1', 'UTF8'), decode(e.qr_clave, 'hex'), 'sha256'), 'hex'),
    -- p = principio del id · n = nombre · s = lo entrega este puesto · v = precio · t = lo que le queda al puesto
    -- a = quién lo entrega. El precio y lo que queda, solo de lo suyo.
    'productos', coalesce((
      with x as (
        select p.id, p.nombre, p.precio, public.ticket_consumicion(p.nombre) as c
          from public.ticket_productos p join public.ticket_puntos pt on pt.id = p.punto_id where pt.evento_id = e.id)
      select jsonb_agg(jsonb_build_object('p', left(replace(x.id::text, '-', ''), 12), 'n', x.nombre, 's', pp.puesto_id is not null)
        || case when pp.puesto_id is not null then jsonb_build_object('v', x.precio, 't', x.precio
             - public.ticket_comision(x.precio, coalesce(pp.comision_tipo, pu.comision_tipo), coalesce(pp.comision_valor, pu.comision_valor)))
           else jsonb_build_object('a', coalesce((select jsonb_agg(o.nombre order by o.orden, o.nombre)
             from public.ticket_puestos o join public.ticket_puesto_productos op on op.puesto_id = o.id
             where o.evento_id = e.id and o.activo and op.consumicion = x.c), '[]'::jsonb)) end)
      from x left join public.ticket_puesto_productos pp on pp.puesto_id = pu.id and pp.consumicion = x.c), '[]'::jsonb),
    -- Ya canjeados de lo que entrega este puesto (sin decir dónde): para reconocer copias
    'usados', coalesce((select jsonb_agg(left(replace(c.venta_uuid::text, '-', ''), 12) || ':' || c.idx)
      from public.ticket_canjes c where c.evento_id = e.id and (v_desde is null or c.recibido_en > v_desde)
        and (c.puesto_id = pu.id or c.producto_id = any (v_ids))), '[]'::jsonb),
    'anulados', coalesce((select jsonb_agg(left(replace(v.client_uuid::text, '-', ''), 12))
      from public.ticket_ventas v where v.evento_id = e.id and v.anulada and v.client_uuid is not null
        and (v_desde is null or v.actualizado_en > v_desde)), '[]'::jsonb));
end $$;
revoke all on function public.puesto_sin_conexion(text, timestamptz) from public;
grant execute on function public.puesto_sin_conexion(text, timestamptz) to anon, authenticated;

-- p_lista = [{ id, hex, t }] · t = hora de la entrega en milisegundos. Máximo 50 por llamada.
create or replace function public.puesto_subir(p_sesion text, p_lista jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s record; x jsonb; r jsonb; v_out jsonb := '[]'::jsonb; v_id uuid; v_t timestamptz;
begin
  select m.id, m.dispositivo, p.id as puesto_id, p.owner_id, p.evento_id into s
    from public.ticket_puesto_sesiones m join public.ticket_puestos p on p.id = m.puesto_id join public.ticket_eventos e on e.id = p.evento_id
   where length(coalesce(p_sesion, '')) between 30 and 64 and m.huella = encode(extensions.digest(p_sesion, 'sha256'), 'hex')
     and not m.revocada and m.caduca_en > now() - interval '2 days' and p.activo and e.ticket_style ->> 'modalidad' = 'multipuesto';
  if s.id is null then return jsonb_build_object('ok', false, 'motivo', 'sesion'); end if;
  if jsonb_typeof(p_lista) is distinct from 'array' or jsonb_array_length(p_lista) > 50 then return jsonb_build_object('ok', false, 'motivo', 'lista'); end if;

  for x in select value from jsonb_array_elements(p_lista) loop
    begin
      v_id := (x ->> 'id')::uuid;
      v_t := to_timestamp((x ->> 't')::numeric / 1000);
      if v_id is null or length(coalesce(x ->> 'hex', '')) > 200 then r := jsonb_build_object('ok', false, 'motivo', 'ilegible');
      else r := public.ticket_canje_nucleo(s.owner_id, s.evento_id, x ->> 'hex', null, s.puesto_id, coalesce(s.dispositivo, 'puesto'), v_id, true, v_t); end if;
    exception
      when data_exception then r := jsonb_build_object('ok', false, 'motivo', 'ilegible');
      when others then r := jsonb_build_object('ok', false, 'motivo', 'error');   -- se queda en el móvil y se vuelve a intentar
    end;
    v_out := v_out || jsonb_build_array(r || jsonb_build_object('id', x ->> 'id'));
  end loop;
  return jsonb_build_object('ok', true, 'resultados', v_out);
end $$;
revoke all on function public.puesto_subir(text, jsonb) from public;
grant execute on function public.puesto_subir(text, jsonb) to anon, authenticated;

-- Registro de un puesto: igual que antes, con «sin_conexion»
create or replace function public.puestos_registro(p_puesto uuid, p_limite int default 2000)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pu record;
begin
  select * into pu from public.ticket_puestos where id = p_puesto and owner_id = (select auth.uid());
  perform public.ticket_dueno_evento(pu.evento_id);
  return jsonb_build_object(
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('t', c.canjeado_en, 'nombre', c.nombre, 'unidades', c.unidades, 'valor', c.valor,
        'comision', public.ticket_comision(c.valor, coalesce(pp.comision_tipo, pu.comision_tipo), coalesce(pp.comision_valor, pu.comision_valor)) * c.unidades,
        'dispositivo', c.dispositivo, 'caja', pt.nombre, 'sin_conexion', c.sin_conexion) order by c.canjeado_en desc)
      from (select * from public.ticket_canjes where puesto_id = p_puesto order by canjeado_en desc limit least(greatest(coalesce(p_limite, 2000), 1), 20000)) c
      left join public.ticket_puesto_productos pp on pp.puesto_id = p_puesto and pp.consumicion = public.ticket_consumicion(c.nombre)
      left join public.ticket_puntos pt on pt.id = c.punto_venta_id), '[]'::jsonb),
    'rechazos', coalesce((select jsonb_agg(jsonb_build_object('t', r.creado_en, 'motivo', r.motivo, 'nombre', r.detalle ->> 'nombre', 'dispositivo', r.dispositivo, 'sin_conexion', r.sin_conexion) order by r.creado_en desc)
      from (select * from public.ticket_canje_rechazos where puesto_id = p_puesto order by creado_en desc limit 1000) r), '[]'::jsonb));
end $$;
revoke all on function public.puestos_registro(uuid, int) from public, anon;
grant execute on function public.puestos_registro(uuid, int) to authenticated;
