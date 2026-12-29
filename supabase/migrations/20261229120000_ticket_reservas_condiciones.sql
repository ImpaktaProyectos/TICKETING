-- =====================================================================
-- TIXFAST · CONDICIONES DE CADA MESA (RESERVADOS VIP)
-- ---------------------------------------------------------------------
-- Cada mesa puede venderse con cualquier tarifa de su tamaño (como hasta ahora), a partir de un mínimo,
-- solo con unas tarifas concretas o con su propia tarifa. Vive en ticket_style.reservados:
--   reglas[idMesa] = { modo: "minimo"|"tarifas"|"propia", minTarifa, minimo, tarifas: [ids] }
--   tarifas[].mesaId = la mesa dueña de una tarifa propia
-- Mismas reglas que tarifasDeMesa() en src/reservasCalculo.js. El servidor las comprueba siempre al reservar.
-- =====================================================================
create or replace function public.reservas_tarifa_vale(p_cfg jsonb, p_tarifa jsonb, p_mesa uuid, p_tamano text)
returns boolean language sql immutable set search_path = '' as $$
  with g as (select p_cfg -> 'reglas' -> p_mesa::text as regla),
  m as (select g.regla ->> 'modo' as modo, g.regla,
      coalesce((select replace(x ->> 'precio', ',', '.')::numeric from jsonb_array_elements(coalesce(p_cfg -> 'tarifas', '[]')) x
          where x ->> 'id' = g.regla ->> 'minTarifa' and nullif(x ->> 'mesaId', '') is null and nullif(x ->> 'precio', '') is not null limit 1),
        case when jsonb_typeof(g.regla -> 'minimo') = 'number' then nullif((g.regla ->> 'minimo')::numeric, 0) end) as minimo,
      coalesce(nullif(p_tarifa ->> 'tamano', ''), p_tamano) = p_tamano as talla
    from g)
  select coalesce(case
    when nullif(p_tarifa ->> 'mesaId', '') is not null then m.modo = 'propia' and p_tarifa ->> 'mesaId' = p_mesa::text
    when m.modo = 'propia' then false
    when m.modo = 'tarifas' then jsonb_typeof(m.regla -> 'tarifas') = 'array' and m.regla -> 'tarifas' ? (p_tarifa ->> 'id')
    when m.modo = 'minimo' then m.talla and replace(nullif(p_tarifa ->> 'precio', ''), ',', '.')::numeric >= m.minimo
    else m.talla end, false) from m;
$$;
revoke all on function public.reservas_tarifa_vale(jsonb, jsonb, uuid, text) from public, anon, authenticated;

-- Página pública: cada mesa dice qué tarifas se pueden reservar en ella
create or replace function public.reservas_publico(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w record; e record; cfg jsonb; acc record; plano jsonb;
begin
  select * into w from public.ticket_reservas_web where token = p_token;
  if not found or not w.activo then return null; end if;
  select * into e from public.ticket_eventos where id = w.evento_id;
  if not found or coalesce(e.cerrada, false) then return null; end if;
  select * into acc from public.ticket_acceso_de(w.owner_id);
  if found and coalesce((acc.limites -> 'bloquea') ?| array['reservados', 'reserva_online'], false)
     and not (acc.plan_id = 'sin_suscripcion' and acc.fin_acceso is not null and e.creado_en <= acc.fin_acceso and coalesce(e.fecha, current_date) >= current_date - 1) then
    return null;
  end if;
  cfg := coalesce(e.ticket_style -> 'reservados', '{}'::jsonb);
  plano := case when jsonb_typeof(cfg -> 'plano') = 'object' then jsonb_build_object(
      'ancho', cfg -> 'plano' -> 'ancho', 'largo', cfg -> 'plano' -> 'largo',
      'elementos', coalesce((select jsonb_agg(jsonb_build_object('id', x -> 'id', 'tipo', x -> 'tipo', 'x', x -> 'x', 'y', x -> 'y', 'w', x -> 'w', 'h', x -> 'h',
          'rot', x -> 'rot', 'texto', x -> 'texto', 'forma', x -> 'forma', 'reservadoId', x -> 'reservadoId'))
        from jsonb_array_elements(coalesce(cfg -> 'plano' -> 'elementos', '[]')) x), '[]'::jsonb)) end;
  return jsonb_build_object(
    'ahora', now(),
    'evento', jsonb_build_object('nombre', e.nombre, 'fecha', e.fecha, 'inicio', e.inicio, 'recinto', e.recinto,
      'flyer', (select flyer_url from public.ticket_web_eventos where evento_id = e.id), 'logo', nullif(e.logo_url, '')),
    'online', jsonb_build_object('adelanto_pct', w.adelanto_pct, 'condiciones', w.condiciones, 'bebidas', w.bebidas, 'mezclas', w.mezclas, 'max_extra', w.max_extra,
      'pago', exists (select 1 from public.ticket_pago_cuentas c where c.user_id = w.owner_id and c.tipo = 'organizador' and c.estado = 'activa' and c.recibe) or w.adelanto_pct = 0),
    'plano', plano,
    'legal', public.web_legal_de(w.owner_id),
    'precio_extra', public.reservas_precio_extra(cfg),
    'tarifas', coalesce((select jsonb_agg(jsonb_build_object('id', t ->> 'id', 'nombre', t ->> 'nombre', 'precio', (t ->> 'precio')::numeric,
        'botellas', coalesce(nullif(t ->> 'botellas', '')::int, 0), 'incluye', t ->> 'incluye', 'emoji', t ->> 'emoji', 'tamano', coalesce(t ->> 'tamano', '')))
      from jsonb_array_elements(coalesce(cfg -> 'tarifas', '[]')) t
      where coalesce((t ->> 'online')::boolean, true) and nullif(t ->> 'precio', '') is not null), '[]'::jsonb),
    'mesas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'tamano', r.tamano, 'personas', r.personas,
        'libre', r.estado = 'libre',
        'tarifas', coalesce((select jsonb_agg(t ->> 'id') from jsonb_array_elements(coalesce(cfg -> 'tarifas', '[]')) t
          where coalesce((t ->> 'online')::boolean, true) and nullif(t ->> 'precio', '') is not null
            and public.reservas_tarifa_vale(cfg, t, r.id, r.tamano)), '[]'::jsonb)) order by r.orden, r.nombre)
      from public.ticket_reservados r where r.evento_id = e.id), '[]'::jsonb)
  );
end $$;

-- Al reservar: la tarifa tiene que valer para esa mesa
create or replace function public.reservas_crear(p_token uuid, p_reservado uuid, p_tarifa text, p_botellas jsonb, p_cliente jsonb, p_personas int, p_modo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w record; e record; r record; cfg jsonb; t jsonb; incl int; nbot int; extra numeric; total numeric; adelanto numeric; gastos numeric; p record; bots jsonb;
begin
  select * into w from public.ticket_reservas_web where token = p_token and activo;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'cerrada'); end if;
  if public.reservas_publico(p_token) is null then return jsonb_build_object('ok', false, 'motivo', 'cerrada'); end if;
  select * into e from public.ticket_eventos where id = w.evento_id;
  cfg := coalesce(e.ticket_style -> 'reservados', '{}'::jsonb);
  select x into t from jsonb_array_elements(coalesce(cfg -> 'tarifas', '[]')) x where x ->> 'id' = p_tarifa and coalesce((x ->> 'online')::boolean, true) limit 1;
  if t is null or nullif(t ->> 'precio', '') is null then return jsonb_build_object('ok', false, 'motivo', 'pack'); end if;
  -- Datos del cliente
  if length(btrim(coalesce(p_cliente ->> 'nombre', ''))) < 2 or length(regexp_replace(coalesce(p_cliente ->> 'telefono', ''), '\D', '', 'g')) < 9 then
    return jsonb_build_object('ok', false, 'motivo', 'datos');
  end if;
  -- Botellas: las del pack + extras (hasta el máximo); cada una con bebida y mezcla de las ofrecidas
  incl := greatest(0, coalesce(nullif(t ->> 'botellas', '')::int, 0));
  select coalesce(jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'bebida', left(btrim(coalesce(b ->> 'bebida', '')), 60), 'mezcla', left(btrim(coalesce(b ->> 'mezcla', '')), 60))), '[]'::jsonb)
    into bots from jsonb_array_elements(case when jsonb_typeof(p_botellas) = 'array' then p_botellas else '[]'::jsonb end) b;
  nbot := jsonb_array_length(bots);
  -- Imprescindible: todas las botellas del pack elegidas, y cada una con bebida y mezcla de la lista ofrecida
  if nbot < incl then return jsonb_build_object('ok', false, 'motivo', 'botellas'); end if;
  if exists (select 1 from jsonb_array_elements(bots) b
             where not (w.bebidas ? (b ->> 'bebida')) or not (w.mezclas ? (b ->> 'mezcla'))) then
    return jsonb_build_object('ok', false, 'motivo', 'botellas');
  end if;
  if nbot > incl + w.max_extra then return jsonb_build_object('ok', false, 'motivo', 'botellas'); end if;
  extra := public.reservas_precio_extra(cfg);
  if nbot > incl and extra is null then return jsonb_build_object('ok', false, 'motivo', 'botellas'); end if;
  total := round((t ->> 'precio')::numeric + greatest(nbot - incl, 0) * coalesce(extra, 0), 2);
  adelanto := round(total * w.adelanto_pct / 100.0, 2);
  gastos := public.pago_gastos(adelanto);
  -- La mesa: libre y de este evento (se bloquea la fila para que nadie la coja a la vez)
  select * into r from public.ticket_reservados where id = p_reservado and evento_id = e.id for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'mesa'); end if;
  if r.estado <> 'libre' then return jsonb_build_object('ok', false, 'motivo', 'ocupada'); end if;
  if not public.reservas_tarifa_vale(cfg, t, r.id, r.tamano) then return jsonb_build_object('ok', false, 'motivo', 'pack'); end if;
  if p_personas is not null and r.personas is not null and p_personas > r.personas then return jsonb_build_object('ok', false, 'motivo', 'personas'); end if;
  insert into public.ticket_reserva_pedidos (owner_id, evento_id, reservado_id, mesa, codigo, nombre, telefono, email, personas, tarifa_id, tarifa_nombre, botellas, total, adelanto, gastos, modo, caduca_en)
  values (w.owner_id, e.id, r.id, r.nombre, 'R-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)),
    left(btrim(p_cliente ->> 'nombre'), 120), left(btrim(p_cliente ->> 'telefono'), 40), nullif(left(lower(btrim(coalesce(p_cliente ->> 'email', ''))), 160), ''),
    case when p_personas between 1 and 500 then p_personas end, t ->> 'id', left(coalesce(t ->> 'nombre', 'Reserva'), 80), bots, total, adelanto, gastos,
    case when p_modo in ('real', 'pruebas') then p_modo end, now() + interval '35 minutes')
  returning * into p;
  update public.ticket_reservados set estado = 'pendiente', web_pedido_id = p.id, actualizado_en = now() where id = r.id;
  return jsonb_build_object('ok', true, 'id', p.id, 'acceso', p.acceso, 'codigo', p.codigo, 'mesa', p.mesa, 'evento', e.nombre, 'owner', w.owner_id,
    'total', total, 'adelanto', adelanto, 'gastos', gastos, 'caduca_en', p.caduca_en, 'email', p.email, 'token', w.token);
end $$;
revoke all on function public.reservas_crear(uuid, uuid, text, jsonb, jsonb, int, text) from public, anon, authenticated;
grant execute on function public.reservas_crear(uuid, uuid, text, jsonb, jsonb, int, text) to service_role;
