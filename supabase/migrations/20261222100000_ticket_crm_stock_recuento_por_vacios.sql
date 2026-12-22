-- Recuento por vacíos: en refrescos, cervezas, aguas y energéticas se puede contar lo consumido (cajas y botellas vacías).
-- vacias = unidades vacías contadas (null = se contó lo que queda). Con vacías, lo que queda se calcula en la app:
-- lo que entró - lo devuelto - lo roto - las vacías, para que una reposición apuntada después no descuadre.
alter table public.ticket_crm_stock_conteo_lineas add column if not exists vacias numeric
  constraint ticket_crm_stock_lineas_vacias_ck check (vacias is null or (vacias >= 0 and vacias < 10000000));

-- «Unir» artículos: suma bien las botellas abiertas (solo se guardan cuartos) y los recuentos por vacíos.
create or replace function public.ticket_crm_stock_unir_articulos(p_queda uuid, p_sobra uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mov int; v_lin int; v_sum int; v_aj int; v_rec int; v_doc int;
begin
  if v_uid is null then raise exception 'Hay que iniciar sesión' using errcode = '42501'; end if;
  if p_queda is null or p_sobra is null or p_queda = p_sobra then
    raise exception 'Elige dos bebidas distintas' using errcode = 'P0001';
  end if;
  perform 1 from ticket_crm_stock_articulos where id in (p_queda, p_sobra) and owner_id = v_uid
    group by owner_id having count(*) = 2;
  if not found then raise exception 'No se encuentran las dos bebidas' using errcode = 'P0001'; end if;
  -- Bloquea las dos para que nadie las cambie a la vez
  perform 1 from ticket_crm_stock_articulos where id in (p_queda, p_sobra) for update;

  update ticket_crm_stock_movimientos set articulo_id = p_queda
   where articulo_id = p_sobra and owner_id = v_uid;
  get diagnostics v_mov = row_count;

  -- Recuentos: si las dos estaban contadas en el mismo recuento, se suman en una sola línea
  -- (contadas las dos por vacíos: se suman los vacíos; si no, se suma lo que queda de cada una.
  --  La botella abierta va en cuartos: ½ + ¾ = una entera y ¼)
  update ticket_crm_stock_conteo_lineas q set
      cajas = case when (q.vacias is null) = (s.vacias is null) then q.cajas + s.cajas else 0 end,
      sueltas = case when (q.vacias is null) = (s.vacias is null) then q.sueltas + s.sueltas + floor(q.abierta + s.abierta) else q.total + s.total end,
      abierta = case when (q.vacias is null) = (s.vacias is null) then (q.abierta + s.abierta) - floor(q.abierta + s.abierta) else 0 end,
      vacias = q.vacias + s.vacias,
      total = q.total + s.total,
      actualizado_en = now()
    from ticket_crm_stock_conteo_lineas s
   where q.articulo_id = p_queda and s.articulo_id = p_sobra and s.conteo_id = q.conteo_id
     and q.owner_id = v_uid and s.owner_id = v_uid;
  get diagnostics v_sum = row_count;
  delete from ticket_crm_stock_conteo_lineas s
   where s.articulo_id = p_sobra and s.owner_id = v_uid
     and exists (select 1 from ticket_crm_stock_conteo_lineas q where q.conteo_id = s.conteo_id and q.articulo_id = p_queda);
  update ticket_crm_stock_conteo_lineas set articulo_id = p_queda
   where articulo_id = p_sobra and owner_id = v_uid;
  get diagnostics v_lin = row_count;

  update ticket_crm_stock_almacen_ajustes set articulo_id = p_queda
   where articulo_id = p_sobra and owner_id = v_uid;
  get diagnostics v_aj = row_count;

  -- Recetas y albaranes guardan el artículo dentro del JSON
  update ticket_crm_stock_recetas set items = replace(items::text, p_sobra::text, p_queda::text)::jsonb, actualizado_en = now()
   where owner_id = v_uid and items::text like '%' || p_sobra::text || '%';
  get diagnostics v_rec = row_count;
  update ticket_crm_stock_documentos set lineas = replace(lineas::text, p_sobra::text, p_queda::text)::jsonb, actualizado_en = now()
   where owner_id = v_uid and lineas::text like '%' || p_sobra::text || '%';
  get diagnostics v_doc = row_count;

  update ticket_crm_stock_articulos set activo = false, actualizado_en = now()
   where id = p_sobra and owner_id = v_uid;

  return jsonb_build_object('movimientos', v_mov, 'recuentos', v_lin + v_sum, 'sumados', v_sum,
    'ajustes', v_aj, 'recetas', v_rec, 'albaranes', v_doc);
end;
$$;

revoke all on function public.ticket_crm_stock_unir_articulos(uuid, uuid) from public, anon;
grant execute on function public.ticket_crm_stock_unir_articulos(uuid, uuid) to authenticated;
