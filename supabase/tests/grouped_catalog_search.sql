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
declare page jsonb; card jsonb; offers int[];
begin
  assert (select catalog_group from public.catalog_product_groups where id='grp-a')
    = (select catalog_group from public.catalog_product_groups where id='grp-b'), 'Mismo modelo exacto, mismo grupo';
  assert (select catalog_group from public.catalog_product_groups where id='grp-a')
    <> (select catalog_group from public.catalog_product_groups where id='grp-box'), 'Box es otra variante';

  page := public.search_catalog_page('i3 12100f',null,'{}',null,null,'relevance',1,24);
  select array_agg(jsonb_array_length(p->'product_prices') order by jsonb_array_length(p->'product_prices') desc)
    into offers from jsonb_array_elements(page->'products') p where p->>'id' like 'grp-%';
  -- grp-a y grp-b forman una tarjeta con ambas tiendas; grp-box queda aparte; el i5 no coincide.
  assert offers = array[2,1], format('Tarjetas: %s', offers);
  select p into card from jsonb_array_elements(page->'products') p where p->>'id' like 'grp-%' and jsonb_array_length(p->'product_prices')=2;
  assert card->>'id' = 'grp-a', format('Ganadora: %s', card->>'id');
  assert (card->>'lowest_price')::numeric = 140000 and (card->>'highest_price')::numeric = 150000,
    format('Precios del grupo: %s-%s', card->>'lowest_price', card->>'highest_price');

  -- El rango de precio siembra el grupo completo.
  page := public.search_catalog_page('i3 12100f',null,'{}',100000,null,'price-asc',1,24);
  select array_agg(jsonb_array_length(p->'product_prices') order by jsonb_array_length(p->'product_prices') desc)
    into offers from jsonb_array_elements(page->'products') p where p->>'id' like 'grp-%';
  assert offers = array[2,1], format('Tarjetas con rango: %s', offers);

  -- Placas de video (20261130010000): modelo exacto, con Max/ICE/SFF como otro SKU.
  assert public.catalog_group_key('Placa de Video Gigabyte GeForce RTX 5060 Ti 8GB Eagle OC','tarjetas-graficas')
    = public.catalog_group_key('Placa de Video Gigabyte RTX 5060 Ti Eagle OC 8GB','tarjetas-graficas'), 'Mismo SKU de placa';
  assert public.catalog_group_key('Placa de Video Gigabyte GeForce RTX 5060 Ti 8GB Eagle OC','tarjetas-graficas')
    <> public.catalog_group_key('Placa de Video Gigabyte GeForce RTX 5060 Ti 8GB Eagle Max OC','tarjetas-graficas'), 'Max es otro SKU';
  assert public.catalog_group_key('Placa de Video RTX 5060 8GB','tarjetas-graficas') like 'i:%', 'Sin serie no hay grupo de modelo';
  -- Otras categorías siguen agrupando por identidad (contrato de paginated_catalog.sql).
  assert public.catalog_group_key('Mouse Logitech G502 Hero','perifericos') like 'i:%', 'Periféricos: identidad';
  -- Un procesador sin modelo probado tampoco se agrupa.
  assert public.catalog_group_key('Procesador Intel Celeron','procesadores') like 'i:%', 'Sin prueba no hay grupo de modelo';

  -- Un cambio de nombre mueve la fila de grupo.
  update public.products set name='Procesador Intel Core i3 12100F Box' where id='grp-b';
  assert (select catalog_group from public.catalog_product_groups where id='grp-b')
    = (select catalog_group from public.catalog_product_groups where id='grp-box'), 'El trigger recalcula el grupo';
end $$;
rollback;
