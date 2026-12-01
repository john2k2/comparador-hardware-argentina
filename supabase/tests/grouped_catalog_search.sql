-- Búsqueda agrupada por modelo exacto (20261129040000). No altera datos de producción.
begin;
insert into public.products(id,name,model,category,last_scraped_at) values
 ('grp-a','Procesador Intel Core i3 12100F LGA1700','i3 12100F','procesadores',now()),
 ('grp-b','Micro Intel Core I3 12100F S1700','I3 12100F','procesadores',now()-interval '1 hour'),
 ('grp-box','Procesador Intel Core i3 12100F Box','i3 12100F','procesadores',now()),
 ('grp-other','Procesador Intel Core i5 12400F LGA1700','i5 12400F','procesadores',now());
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
 ('grp-a','mexx','https://www.mexx.com.ar/producto/grp-a',150000,'in-stock',now()),
 ('grp-b','venex','https://www.venex.com.ar/producto/grp-b',140000,'in-stock',now()),
 ('grp-box','mexx','https://www.mexx.com.ar/producto/grp-box',160000,'in-stock',now()),
 ('grp-other','mexx','https://www.mexx.com.ar/producto/grp-other',200000,'in-stock',now());
do $$
declare page jsonb; offers int[];
begin
  -- Búsqueda agrupada pausada (20261201020000): cada fila es su propio grupo, como antes del 30/11.
  assert (select catalog_group from public.catalog_product_groups where id='grp-a')
    <> (select catalog_group from public.catalog_product_groups where id='grp-b'), 'Pausada: filas separadas';
  assert public.catalog_group_key('Procesador Intel Core i3 12100F LGA1700','procesadores') like 'i:%', 'Procesadores: identidad';
  page := public.search_catalog_page('i3 12100f',null,'{}',null,null,'relevance',1,24);
  select array_agg(jsonb_array_length(p->'product_prices') order by p->>'id')
    into offers from jsonb_array_elements(page->'products') p where p->>'id' like 'grp-%';
  -- Cada tarjeta muestra sólo sus propias ofertas (contrato de paginated_catalog.sql).
  assert offers = array[1,1,1], format('Tarjetas: %s', offers);
  -- El trigger mantiene la tabla al renombrar.
  update public.products set name='Procesador Intel Core i3 12100F Box' where id='grp-b';
  assert (select catalog_group from public.catalog_product_groups where id='grp-b')
    = 'i:'||public.catalog_identity_text('Procesador Intel Core i3 12100F Box'), 'El trigger recalcula el grupo';
end $$;
rollback;
