-- Pruebas de Facturación en una base local (nunca en producción): psql -v ON_ERROR_STOP=1 -f facturacion.sql
\set u1 '''11111111-1111-1111-1111-111111111111'''
\set u2 '''22222222-2222-2222-2222-222222222222'''
insert into auth.users values (:u1),(:u2) on conflict do nothing;
grant select,insert,update,delete on public.ticket_fac_emisor, public.ticket_fac_contactos, public.ticket_fac_facturas, public.ticket_fac_registro, public.ticket_fac_recurrentes to authenticated;  -- en Supabase ya vienen dados
revoke insert,update,delete on public.ticket_fac_contadores, public.ticket_fac_registro from authenticated;
set role authenticated; select set_config('request.jwt.claim.sub', :u1, false);
insert into ticket_fac_emisor(razon_social,nif) values('Prueba SL','B12345674');
insert into ticket_fac_facturas(id,tipo,contacto,lineas,irpf_pct) values('aaaaaaaa-0000-0000-0000-000000000001','emitida','{"nombre":"C","nif":"12345678Z"}','[{"cantidad":1,"precio":1000,"iva":21}]',15);
select fac_emitir('aaaaaaaa-0000-0000-0000-000000000001');
do $$ declare f record; begin select * into f from ticket_fac_facturas limit 1;
  assert f.total=1060, 'total a cobrar'; assert f.registro->>'cadena' like '%ImporteTotal=1210.00%', 'huella con base+IVA';
  begin update ticket_fac_facturas set iva_deducible=50; assert false,'emitida modificable'; exception when raise_exception then null; end; end $$;
insert into ticket_fac_presupuestos(id,fecha,contacto,lineas,codigo) values('bbbbbbbb-0000-0000-0000-000000000001','2027-01-02','{"nombre":"C"}','[{"cantidad":1,"precio":50,"iva":21}]','X');
insert into ticket_fac_presupuestos(fecha) values('2027-01-03');
do $$ declare a uuid; b uuid; begin
  assert (select array_agg(codigo order by codigo) from ticket_fac_presupuestos)=array['P2027-0001','P2027-0002'],'numeración';
  a:=fac_presupuesto_facturar('bbbbbbbb-0000-0000-0000-000000000001'); b:=fac_presupuesto_facturar('bbbbbbbb-0000-0000-0000-000000000001');
  assert a=b,'un solo borrador';
  begin update ticket_fac_presupuestos set notas='x' where factura_id is not null; assert false,'facturado modificable'; exception when raise_exception then null; end;
  begin delete from ticket_fac_presupuestos where factura_id is not null; assert false,'facturado borrable'; exception when raise_exception then null; end;
  delete from ticket_fac_facturas where id=a;
  assert (select factura_id is null from ticket_fac_presupuestos where codigo='P2027-0001'),'se libera al borrar el borrador';
end $$;
insert into ticket_fac_trimestres(anio,tri) values(2027,1); insert into ticket_fac_ajustes default values;
select set_config('request.jwt.claim.sub', :u2, false);
do $$ begin
  assert (select count(*) from ticket_fac_presupuestos)=0 and (select count(*) from ticket_fac_trimestres)=0 and (select count(*) from ticket_fac_ajustes)=0,'aislamiento';
  begin perform fac_presupuesto_facturar('bbbbbbbb-0000-0000-0000-000000000001'); assert false,'cruce'; exception when no_data_found then null; end;
  begin insert into ticket_fac_presupuestos(owner_id) values('11111111-1111-1111-1111-111111111111'); assert false,'alta ajena'; exception when insufficient_privilege then null; end;
end $$;
reset role; select 'FACTURACIÓN: correcto' as resultado;
-- ---------- Cola de Google Drive ----------
reset role;
do $$
declare o uuid := gen_random_uuid(); f uuid; r public.ticket_fac_drive_archivos;
begin
  insert into auth.users (id) values (o);
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, archivo_path) values (o, 'recibida', 'pendiente', '2027-02-01', o || '/a.pdf') returning id into f;
  assert not exists (select 1 from public.ticket_fac_drive_archivos where factura_id = f), 'sin conectar no se apunta nada';
  insert into public.ticket_fac_drive (owner_id, permiso) values (o, 'x');
  assert public.fac_drive_encolar_todo(o) = 1, 'copiar lo que ya hay';
  update public.ticket_fac_drive_archivos set estado = 'copiado' where factura_id = f;
  assert public.fac_drive_encolar_todo(o) = 0, 'lo copiado no se repite';
  update public.ticket_fac_facturas set estado = 'pagada' where id = f;
  assert (select estado from public.ticket_fac_drive_archivos where factura_id = f) = 'copiado', 'marcar pagada no vuelve a copiar';
  update public.ticket_fac_facturas set fecha_declaracion = '2027-04-01' where id = f;
  assert (select estado from public.ticket_fac_drive_archivos where factura_id = f) = 'pendiente', 'cambiar de trimestre mueve el archivo';
  delete from public.ticket_fac_facturas where id = f;
  select * into r from public.ticket_fac_drive_archivos where factura_id = f; assert r.borrar and r.estado = 'pendiente', 'al borrar va a la papelera';
  assert public.fac_drive_ocupar(o), 'primera copia'; assert not public.fac_drive_ocupar(o), 'dos copias a la vez no';
  assert not has_table_privilege('authenticated', 'public.ticket_fac_drive', 'select'), 'la app no lee el permiso de Google';
end $$;
select 'GOOGLE DRIVE: correcto';
-- ---------- Ventas de eventos para Impuestos ----------
do $$
declare o uuid := gen_random_uuid(); otro uuid := gen_random_uuid(); e uuid; p uuid; r record;
begin
  insert into auth.users (id) values (o), (otro);
  perform set_config('request.jwt.claim.sub', o::text, true);
  insert into public.ticket_eventos (owner_id, nombre, fecha) values (o, 'Fiesta', '2027-02-01') returning id into e;
  insert into public.ticket_puntos (owner_id, evento_id, nombre) values (o, e, 'Barra') returning id into p;
  insert into public.ticket_ventas (owner_id, evento_id, punto_id, nombre, precio, numero, anulada, metodo_pago)
    values (o, e, p, 'a', 10, 1, false, 'efectivo'), (o, e, p, 'b', 5.5, 2, null, null), (o, e, p, 'c', 99, 3, true, 'efectivo'), (o, e, p, 'd', 50, 4, false, 'invitacion');
  select * into r from public.fac_ventas_eventos('2027-01-01', '2027-12-31'); assert r.total = 15.5 and r.unidades = 2, 'sin anuladas ni invitaciones';
  assert not exists (select 1 from public.fac_ventas_eventos('2026-01-01', '2026-12-31')), 'fuera de fechas';
  perform set_config('request.jwt.claim.sub', otro::text, true);
  assert not exists (select 1 from public.fac_ventas_eventos('2027-01-01', '2027-12-31')), 'otra cuenta no ve nada';
end $$;
select 'VENTAS DE EVENTOS: correcto';
-- ---------- Banco ----------
do $$
declare o uuid := gen_random_uuid(); otro uuid := gen_random_uuid(); v uuid; w uuid; g uuid; a uuid; ab uuid; m1 uuid; m2 uuid; m3 uuid; bo uuid;
begin
  insert into auth.users (id) values (o), (otro);
  perform set_config('request.jwt.claim.sub', o::text, true); perform set_config('tixfast.fac_emitiendo', 'si', true);
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, total, codigo, serie, numero, huella) values (o, 'emitida', 'emitida', '2027-01-10', 1000, 'F1', 'F', 1, 'h') returning id into v;
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, total, codigo, serie, numero, huella) values (o, 'emitida', 'emitida', '2027-01-11', -100, 'R1', 'F', 2, 'h') returning id into ab;
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, total, pagada_en) values (o, 'recibida', 'pagada', '2027-01-12', 200, '2027-01-13') returning id into g;
  insert into public.ticket_fac_facturas (owner_id, tipo, estado, fecha, total) values (o, 'emitida', 'borrador', '2027-01-12', 50) returning id into bo;
  insert into public.ticket_fac_movimientos (owner_id, cuenta, fecha, importe, huella) values (o, 'c', '2027-02-01', 600, 'huella-1') returning id into m1;
  insert into public.ticket_fac_movimientos (owner_id, cuenta, fecha, importe, huella) values (o, 'c', '2027-02-05', 400, 'huella-2') returning id into m2;
  insert into public.ticket_fac_movimientos (owner_id, cuenta, fecha, importe, huella) values (o, 'c', '2027-02-06', -200, 'huella-3') returning id into m3;
  begin insert into public.ticket_fac_movimientos (owner_id, cuenta, fecha, importe, huella) values (o, 'c', '2027-02-01', 600, 'huella-1'); assert false, 'repetido'; exception when unique_violation then null; end;
  perform public.fac_conciliar(m1, jsonb_build_array(jsonb_build_object('factura', v, 'importe', 600)));
  assert (select estado from public.ticket_fac_facturas where id = v) = 'emitida', 'cobro parcial';
  begin perform public.fac_conciliar(m2, jsonb_build_array(jsonb_build_object('factura', v, 'importe', 400.01))); assert false, 'se pasa'; exception when raise_exception then null; end;
  perform public.fac_conciliar(m2, jsonb_build_array(jsonb_build_object('factura', v, 'importe', 400)));
  assert (select (estado, pagada_en) = ('pagada', '2027-02-05'::date) from public.ticket_fac_facturas where id = v), 'cobrada con la fecha del banco';
  perform public.fac_conciliar(m2); assert (select estado = 'emitida' and pagada_en is null from public.ticket_fac_facturas where id = v), 'deshacer';
  perform public.fac_conciliar(m1, jsonb_build_array(jsonb_build_object('factura', v, 'importe', 700), jsonb_build_object('factura', ab, 'importe', 100)));
  assert (select estado from public.ticket_fac_facturas where id = ab) = 'pagada', 'abono descontado del cobro';
  begin perform public.fac_conciliar(m2, jsonb_build_array(jsonb_build_object('factura', g, 'importe', 200))); assert false, 'cobro con gasto'; exception when raise_exception then null; end;
  begin perform public.fac_conciliar(m2, jsonb_build_array(jsonb_build_object('factura', bo, 'importe', 50))); assert false, 'borrador'; exception when raise_exception then null; end;
  perform public.fac_conciliar(m3, jsonb_build_array(jsonb_build_object('factura', g, 'importe', 200)));
  assert (select pagada_en from public.ticket_fac_facturas where id = g) = '2027-02-06', 'manda la fecha del banco';
  delete from public.ticket_fac_movimientos where id = m3;
  assert (select (estado, pagada_en) = ('pagada', '2027-01-13'::date) from public.ticket_fac_facturas where id = g), 'al borrar el movimiento recupera la fecha apuntada a mano';
  perform public.fac_conciliar(m2, '[]', 'comision'); assert (select tipo from public.ticket_fac_movimientos where id = m2) = 'comision', 'tipo';
  perform set_config('request.jwt.claim.sub', otro::text, true);
  begin perform public.fac_conciliar(m2); assert false, 'movimiento ajeno'; exception when no_data_found then null; end;
  assert not has_table_privilege('authenticated', 'public.ticket_fac_conciliaciones', 'insert') and not has_table_privilege('authenticated', 'public.ticket_fac_movimientos', 'update'), 'solo por fac_conciliar';
  perform set_config('tixfast.fac_emitiendo', '', true);
end $$;
select 'BANCO: correcto';
-- ---------- Contabilidad ----------
do $$
declare o uuid := gen_random_uuid(); bien jsonb := '[{"cuenta":"572","debe":100.5},{"cuenta":"100","haber":100.5}]'; malo jsonb;
begin
  insert into auth.users (id) values (o);
  insert into public.ticket_fac_asientos (owner_id, fecha, lineas) values (o, '2027-03-01', bien);
  foreach malo in array array['[{"cuenta":"572","debe":100},{"cuenta":"100","haber":99}]', '[{"cuenta":"572","debe":1}]', '{}', '[{"cuenta":"x","debe":1},{"cuenta":"100","haber":1}]', '[{"cuenta":"572","debe":-1},{"cuenta":"100","haber":-1}]', '[{"cuenta":"572","debe":1,"haber":1},{"cuenta":"100","haber":1}]']::jsonb[] loop
    begin insert into public.ticket_fac_asientos (owner_id, fecha, lineas) values (o, '2027-03-01', malo); assert false, malo::text; exception when check_violation then null; end;
  end loop;
  insert into public.ticket_fac_asientos (owner_id, tipo, fecha, lineas) values (o, 'apertura', '2027-01-01', bien);
  begin insert into public.ticket_fac_asientos (owner_id, tipo, fecha, lineas) values (o, 'apertura', '2027-01-01', bien); assert false, 'dos aperturas'; exception when unique_violation then null; end;
  begin insert into public.ticket_fac_asientos (owner_id, tipo, fecha, lineas) values (o, 'apertura', '2028-02-01', bien); assert false, 'apertura en febrero'; exception when check_violation then null; end;
  assert not has_table_privilege('anon', 'public.ticket_fac_asientos', 'select'), 'sin sesión no se ve';
end $$;
select 'CONTABILIDAD: correcto';
-- ---------- VERI*FACTU ----------
do $$
declare o uuid := gen_random_uuid(); a uuid; b uuid; c uuid; z uuid; f public.ticket_fac_facturas; r public.ticket_fac_vf_registros; r2 public.ticket_fac_vf_registros; x text;
  li jsonb := '[{"concepto":"Sala","cantidad":1,"precio":1000,"iva":21}]'; cli jsonb := '{"nombre":"Ana","nif":"12345678-z"}'; msg text;
begin
  foreach x in array array['12345678Z','X1234567L','B12345674','A58818501','Q2826000H','P0800000B'] loop assert public.fac_nif_valido(x), x; end loop;
  foreach x in array array['12345678A','B12345678','','123','FR12345678901'] loop assert not public.fac_nif_valido(x), x; end loop;
  assert public.fac_pais('Países Bajos') = 'NL' and public.fac_pais(null) = 'ES' and public.fac_pais('Narnia') is null, 'países';
  assert public.fac_hora('2027-07-01 10:00:00+00') = '2027-07-01T12:00:00+02:00' and public.fac_hora('2027-01-01 10:00:00+00') = '2027-01-01T11:00:00+01:00', 'hora';
  insert into auth.users (id) values (o);
  insert into public.ticket_fac_emisor (owner_id, razon_social, nif) values (o, 'Prueba SL', 'B12345674');
  perform set_config('request.jwt.claim.sub', o::text, true);
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas) values (o, 'emitida', cli, li) returning id into a; f := public.fac_emitir(a);
  assert not exists (select 1 from public.ticket_fac_vf_registros where owner_id = o) and f.huella_anterior is null, 'apagado: no se registra nada';
  insert into public.ticket_fac_verifactu (owner_id, nif, certificado, caduca_en) values (o, 'B12345674', 'x', now() + interval '1 year');
  begin perform public.fac_vf_activar(o); assert false, 'sin prueba'; exception when raise_exception then null; end;
  update public.ticket_fac_verifactu set prueba_ok_en = now() where owner_id = o; perform public.fac_vf_activar(o);
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas, irpf_pct) values (o, 'emitida', cli, li, 15) returning id into b; f := public.fac_emitir(b);
  select * into r from public.ticket_fac_vf_registros where factura_id = b;
  assert f.huella_anterior is null and r.huella = f.huella and jsonb_typeof(r.datos -> 'anterior') = 'null', 'cadena nueva al activar';
  assert (r.datos ->> 'importe')::numeric = 1210 and r.datos #>> '{destinatario,nif}' = '12345678Z' and r.datos ->> 'descripcion' = 'Sala', 'datos congelados';
  assert upper(encode(extensions.digest(f.registro ->> 'cadena', 'sha256'), 'hex')) = r.huella, 'huella';
  -- Sin IVA: hace falta el motivo. Un intento fallido no gasta número
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas) values (o, 'emitida', cli, '[{"concepto":"Clase","cantidad":1,"precio":50,"iva":0}]') returning id into c;
  begin perform public.fac_emitir(c); assert false, 'sin motivo'; exception when raise_exception then get stacked diagnostics msg = message_text; assert msg like '%no lleva IVA%', msg; end;
  update public.ticket_fac_facturas set iva_motivo = 'E1' where id = c; f := public.fac_emitir(c); assert f.numero = 3, 'sin huecos';
  select * into r2 from public.ticket_fac_vf_registros where factura_id = c;
  assert r2.huella_anterior = r.huella and r2.datos #>> '{anterior,codigo}' = r.codigo and r2.datos #>> '{desglose,0,motivo}' = 'E1', 'encadenada';
  begin update public.ticket_fac_facturas set iva_motivo = 'E2' where id = c; assert false, 'motivo modificable'; exception when raise_exception then null; end;
  foreach x in array array['{"nombre":"M","nif":"12345678A"}', '{"nombre":"M","nif":"1","pais":"Narnia"}'] loop
    insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas) values (o, 'emitida', x::jsonb, li) returning id into z;
    begin perform public.fac_emitir(z); assert false, x; exception when raise_exception then null; end;
  end loop;
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas, fecha_operacion) values (o, 'emitida', cli, li, current_date + 5) returning id into z;
  begin perform public.fac_emitir(z); assert false, 'operación futura'; exception when raise_exception then null; end;
  -- Rectificativa
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas, rectificativa, rectifica_id, motivo) values (o, 'emitida', cli, '[{"cantidad":-1,"precio":1000,"iva":21}]', true, b, 'Error') returning id into z; perform public.fac_emitir(z);
  assert (select datos ->> 'tipo' = 'R1' and datos #>> '{rectifica,0,codigo}' = r.codigo and (datos ->> 'importe')::numeric = -1210 from public.ticket_fac_vf_registros where factura_id = z), 'rectificativa';
  -- Correcciones
  begin perform public.fac_vf_corregir(b, 'Ana Ruiz', '12345678Z'); assert false, 'aún pendiente'; exception when raise_exception then null; end;
  update public.ticket_fac_vf_registros set estado = 'rechazado', enviado_en = now() where id = r.id;
  perform public.fac_vf_corregir(b, 'Ana Ruiz', '12345678Z');
  select * into r2 from public.ticket_fac_vf_registros where factura_id = b order by id desc limit 1;
  assert r2.datos ->> 'rechazo_previo' = 'X' and r2.datos ->> 'subsanacion' = 'S' and r2.datos #>> '{destinatario,nombre}' = 'Ana Ruiz' and r2.datos #>> '{anterior,codigo}' like 'R%', 'corrección tras rechazo';
  update public.ticket_fac_vf_registros set estado = 'con_errores' where id = r2.id; perform public.fac_vf_corregir(b, 'Ana R', '12345678Z');
  select * into r2 from public.ticket_fac_vf_registros where factura_id = b order by id desc limit 1; assert r2.datos ->> 'rechazo_previo' = 'N', 'ya la tiene';
  update public.ticket_fac_vf_registros set estado = 'rechazado' where id = r2.id; perform public.fac_vf_corregir(b, 'Ana R', '12345678Z');
  select * into r2 from public.ticket_fac_vf_registros where factura_id = b order by id desc limit 1; assert r2.datos ->> 'rechazo_previo' = 'S', 'corrección rechazada';
  assert (select count(*) = count(distinct coalesce(huella_anterior, '')) from public.ticket_fac_vf_registros where owner_id = o), 'cadena sin bifurcar';
  -- Desactivar
  begin perform public.fac_vf_desactivar(o); assert false, 'con pendientes'; exception when raise_exception then null; end;
  update public.ticket_fac_vf_registros set estado = 'aceptado', enviado_en = now() where owner_id = o;
  begin perform public.fac_vf_desactivar(o); assert false, 'mismo año'; exception when raise_exception then null; end;
  update public.ticket_fac_vf_registros set enviado_en = now() - interval '1 year' where owner_id = o; perform public.fac_vf_desactivar(o);
  -- NIF fiscal distinto del certificado
  update public.ticket_fac_verifactu set activo = true where owner_id = o; update public.ticket_fac_emisor set nif = 'A58818501' where owner_id = o;
  insert into public.ticket_fac_facturas (owner_id, tipo, contacto, lineas) values (o, 'emitida', cli, li) returning id into z;
  begin perform public.fac_emitir(z); assert false, 'otro NIF'; exception when raise_exception then null; end;
  assert public.fac_vf_ocupar(o) and not public.fac_vf_ocupar(o), 'un envío a la vez';
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin perform public.fac_vf_corregir(b, 'X', '12345678Z'); assert false, 'factura ajena'; exception when no_data_found then null; end;
  assert not has_table_privilege('authenticated', 'public.ticket_fac_verifactu', 'select') and not has_table_privilege('authenticated', 'public.ticket_fac_vf_registros', 'insert') and not has_table_privilege('anon', 'public.ticket_fac_vf_registros', 'select')
    and not has_function_privilege('authenticated', 'public.fac_vf_activar(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.fac_vf_ocupar(uuid)', 'execute'), 'permisos';
end $$;
select 'VERI*FACTU: correcto';
