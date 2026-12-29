-- Prueba de puesto_sin_conexion y puesto_subir (todo se deshace al final). Las variables :k (clave derivada)
-- y :h1… (tickets) las genera ticketera-app/src/qr/token.js: así se comprueba que app y servidor hacen la misma cuenta.
begin;
create temp table r(n text, ok boolean);
insert into auth.users values ('00000000-0000-4000-8000-0000000000aa');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000aa';
insert into ticket_eventos(id, nombre, qr_clave, ticket_style) values ('00000000-0000-4000-8000-0000000000e1', 'Prueba', repeat('ab', 32), '{"modalidad":"multipuesto"}');
insert into ticket_puntos(id, evento_id, nombre) values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000e1', 'Caja');
insert into ticket_productos(id, punto_id, nombre, precio) values ('aaaaaaaa-bbbb-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000c1', 'Hamburguesa', 9), ('cccccccc-dddd-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000c1', 'Pizza', 8);
insert into ticket_puestos(id, evento_id, nombre, comision_valor) values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000e1', 'Burger', 15), ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000e1', 'Pizzas', 20);
insert into ticket_puesto_productos values ('00000000-0000-4000-8000-0000000000b1', auth.uid(), 'hamburguesa'), ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'pizza'), ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'hamburguesa');
insert into ticket_puesto_sesiones(puesto_id, huella, caduca_en, desbloqueado_hasta)
  select p::uuid, encode(extensions.digest(repeat(s, 40), 'sha256'), 'hex'), now() + c::interval, now() + d::interval
  from (values ('00000000-0000-4000-8000-0000000000b1', 'A', '1 day', '1 hour'), ('00000000-0000-4000-8000-0000000000b2', 'B', '1 day', '-1 hour'), ('00000000-0000-4000-8000-0000000000b1', 'C', '-3 days', '-4 days'), ('00000000-0000-4000-8000-0000000000b1', 'D', '1 day', '1 hour')) x(p, s, c, d);
update ticket_puesto_sesiones set revocada = true where huella = encode(extensions.digest(repeat('D', 40), 'sha256'), 'hex');
insert into ticket_ventas(evento_id, punto_id, nombre, precio, numero, client_uuid, anulada) values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000c1', 'Hamburguesa', 9, 1, '6f1c2d3e-4a5b-4c6d-8e7f-001122334403', true);
set local role anon;
create function pg_temp.lote(variadic t text[]) returns jsonb language sql as $$ select jsonb_agg(jsonb_build_object('id', md5(x), 'hex', split_part(x, '|', 1), 't', extract(epoch from now() - interval '3 hours') * 1000)) from unnest(t) x $$;
select puesto_sin_conexion(repeat('A', 40)) as d \gset
select puesto_subir(repeat('A', 40), pg_temp.lote(:'h1', :'h3', :'hz', :'hf', 'zz')) as s1 \gset
select puesto_subir(repeat('A', 40), pg_temp.lote(:'h1')) as s2 \gset
select puesto_subir(repeat('B', 40), pg_temp.lote(:'h1' || '|otro', :'h2')) as s3 \gset
select puesto_sin_conexion(repeat('A', 40), now() - interval '1 second') as d2 \gset
select puesto_sin_conexion(repeat('B', 40)) as db \gset
select puesto_subir(repeat('C', 40), '[]') as sc \gset
select puesto_subir(repeat('D', 40), '[]') as sd \gset
select puesto_subir(repeat('A', 40), '{}') as sm \gset
select puesto_subir(repeat('A', 40), '[{"id":"no-es-id","hex":"00","t":1}]') as si \gset
reset role;
insert into r values
 ('la clave derivada coincide con la de la app', :'d'::jsonb ->> 'clave' = :'k'),
 ('la clave del evento no sale', :'d' not like '%' || repeat('ab', 32) || '%'),
 ('lo suyo lleva lo que le queda', jsonb_path_exists(:'d', '$.productos[*] ? (@.n == "Hamburguesa" && @.s == true && @.t == 7.65)')),
 ('lo ajeno sin precio y con quién lo entrega', jsonb_path_exists(:'d', '$.productos[*] ? (@.n == "Pizza" && @.s == false && @.a[0] == "Pizzas" && !exists(@.v))')),
 ('anulados', :'d'::jsonb -> 'anulados' = '["6f1c2d3e4a5b"]'),
 ('entrega subida', (:'s1'::jsonb #>> '{resultados,0,ok}')::boolean),
 ('anulado / ajeno / fabricado con la clave del puesto / ilegible', jsonb_path_query_array(:'s1', '$.resultados[*].motivo') = '["anulado","no_aqui","falso","ilegible"]'),
 ('repetir la subida no cuenta dos veces', (:'s2'::jsonb #>> '{resultados,0,repetido}')::boolean and (select count(*) = 1 from ticket_canjes where venta_uuid = '6f1c2d3e-4a5b-4c6d-8e7f-001122334401')),
 ('copia en otro móvil: no cuenta', :'s3'::jsonb #>> '{resultados,0,motivo}' = 'ya_canjeado'),
 ('sube con el PIN caducado', (:'s3'::jsonb #>> '{resultados,1,ok}')::boolean),
 ('guarda la hora real y que fue sin internet', (select bool_and(sin_conexion and canjeado_en < now() - interval '2 hours') from ticket_canjes)),
 ('la copia queda registrada como sin internet', (select sin_conexion from ticket_canje_rechazos where motivo = 'ya_canjeado')),
 ('ya canjeados: también los de otro puesto con el mismo producto', jsonb_array_length(:'d2'::jsonb -> 'usados') = 2),
 ('bloqueado no descarga', :'db'::jsonb ->> 'motivo' = 'bloqueada'),
 ('caducado hace 3 días / desvinculado / lista mal hecha', :'sc'::jsonb ->> 'motivo' = 'sesion' and :'sd'::jsonb ->> 'motivo' = 'sesion' and :'sm'::jsonb ->> 'motivo' = 'lista'),
 ('un id mal hecho no rompe el lote', :'si'::jsonb #>> '{resultados,0,motivo}' = 'ilegible'),
 ('el registro dice sin internet', jsonb_path_exists(puestos_registro('00000000-0000-4000-8000-0000000000b1'), '$.canjes[*] ? (@.sin_conexion == true)'));
select case when ok then '  ok  ' else 'FALLO ' end || n from r;
rollback;
