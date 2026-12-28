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
