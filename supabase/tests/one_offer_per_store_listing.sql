-- Una oferta por publicación: comprueba la migración 20261208120000 sobre datos de prueba.
-- Ejecutar después de las migraciones, en la base local aislada. La migración confirma su propia
-- transacción, así que los datos de prueba se insertan confirmados y se borran al final.
insert into public.stores(id,name,url,is_active) values
 ('dup-store','Dup Store','https://dup.example',true),
 ('dup-other','Dup Other','https://other.example',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category,canonical_product_key) values
 ('agrupado-procesadores-dup-cpu','Procesador AMD Ryzen 5 5600GT','5600GT','procesadores','procesadores::cpu:ryzen55600gt'),
 ('agrupado-perifericos-dup-cpu','Procesador AMD Ryzen 5 5600GT','5600GT','procesadores','perifericos::generic:amd:other:5600gt'),
 ('dup-store-123-ryzen','Procesador AMD Ryzen 5 5600GT','5600GT','procesadores','procesadores::cpu:ryzen55600gt'),
 ('agrupado-almacenamiento-alert','Disco SSD 1TB','SSD','almacenamiento','almacenamiento::generic:na:other:1tb'),
 ('agrupado-memoria-ram-alert','Disco SSD 1TB','SSD','almacenamiento','memoria-ram::generic:na:other:1tb');

do $$
declare keep uuid; stale uuid; solo uuid; other uuid; alerted uuid; alert_other uuid; listings int; rec record;
begin
 -- Ficha agrupada con clave al día y otra tienda: debe conservarse aunque su copia sea más vieja.
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('agrupado-procesadores-dup-cpu','dup-store','https://www.dup.example/ryzen-5600gt/',100,'in-stock',now()-interval '3 days') returning id into keep;
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('agrupado-procesadores-dup-cpu','dup-other','https://other.example/ryzen',95,'in-stock',now()-interval '1 day');
 -- Copia en una ficha con clave vieja, observada hace una hora a otro precio.
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated,price_condition) values
  ('agrupado-perifericos-dup-cpu','dup-store','https://dup.example/ryzen-5600gt',120,'low-stock',now()-interval '1 hour','special') returning id into stale;
 -- Copia en una ficha de tienda (no agrupada).
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('dup-store-123-ryzen','dup-store','https://dup.example/ryzen-5600gt',110,'in-stock',now()-interval '2 days') returning id into solo;
 -- Publicación con alertas en las dos fichas: alguna perdería la oferta, así que no se toca.
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('agrupado-almacenamiento-alert','dup-store','https://dup.example/ssd',50,'in-stock',now()-interval '1 day') returning id into alerted;
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('agrupado-memoria-ram-alert','dup-store','https://dup.example/ssd',55,'in-stock',now()-interval '2 days') returning id into alert_other;
 insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000d1') on conflict do nothing;
 insert into public.price_alerts(user_id,product_id,store_id) values
  ('00000000-0000-0000-0000-0000000000d1','agrupado-memoria-ram-alert','dup-store'),
  ('00000000-0000-0000-0000-0000000000d1','agrupado-almacenamiento-alert','dup-store');
 -- El inventario apuntaba a la ficha de tienda.
 insert into public.catalog_inventory_listings(store_id,source_id,url,title,product_id,last_seen_at,scan_token)
  values ('dup-store','123','https://dup.example/ryzen-5600gt/','Ryzen 5 5600GT','dup-store-123-ryzen',now(),gen_random_uuid());
 update public.catalog_offer_refresh_state set failures=2, last_result='observed' where offer_id=stale;
 assert (select count(*) from public.catalog_offer_refresh_state where offer_id in (keep,stale,solo)) = 3, 'Las copias deberían estar en la cola';
end $$;

-- Aplica de nuevo la migración (ya corrió sobre la base vacía: también prueba que es idempotente).
\ir ../migrations/20261208120000_one_offer_per_store_listing.sql

do $$
declare rec record; n int;
begin
 -- 1. Queda una sola oferta de la publicación, en la ficha agrupada con clave al día.
 select count(*) into n from public.product_prices where store_id='dup-store'
  and regexp_replace(regexp_replace(url,'^https://www[.]','https://'),'/$','')='https://dup.example/ryzen-5600gt';
 assert n = 1, format('Ofertas de la publicación: %s', n);
 select * into rec from public.product_prices where store_id='dup-store' and product_id='agrupado-procesadores-dup-cpu';
 assert rec.id is not null, 'La conservada no es la de la ficha agrupada al día';
 -- 2. Toma la observación más reciente de su misma URL, sin tocar su dictamen.
 assert rec.price = 120 and rec.stock = 'low-stock' and rec.price_condition = 'special'
  and rec.last_updated > now()-interval '2 hours' and rec.state_signature is null,
  format('Observación conservada: %s %s %s %s', rec.price, rec.stock, rec.price_condition, rec.last_updated);
 -- 3. Las fichas siguen existiendo y la agrupada conserva su otra tienda.
 assert (select count(*) from public.products where id in ('agrupado-perifericos-dup-cpu','dup-store-123-ryzen')) = 2, 'Se borró una ficha';
 assert (select count(*) from public.product_prices where product_id='agrupado-procesadores-dup-cpu') = 2, 'Perdió su otra tienda';
 -- 4. Las retiradas quedan archivadas con su estado de cola, y fuera de la cola.
 assert (select count(*) from public.catalog_merged_offer_archive a join public.product_prices k on k.id=a.survivor_offer_id
   where a.store_id='dup-store' and a.product_id in ('agrupado-perifericos-dup-cpu','dup-store-123-ryzen')) = 2, 'Archivo incompleto';
 assert (select (refresh_state->>'failures')::int from public.catalog_merged_offer_archive where product_id='agrupado-perifericos-dup-cpu') = 2,
  'El archivo no guarda el estado de cola';
 assert not exists(select 1 from public.catalog_offer_refresh_state q join public.catalog_merged_offer_archive a on a.offer_id=q.offer_id),
  'Una retirada sigue en la cola';
 -- 5. El inventario apunta a la ficha conservada.
 assert (select product_id from public.catalog_inventory_listings where store_id='dup-store' and source_id='123') = 'agrupado-procesadores-dup-cpu',
  'El inventario sigue en la ficha descartada';
 -- 6. Con alertas en las dos fichas, la publicación queda igual.
 assert (select count(*) from public.product_prices where store_id='dup-store' and url='https://dup.example/ssd') = 2, 'Se tocó una publicación con alerta';
 -- 7. El resumen de precios de la ficha conservada refleja la observación nueva.
 assert (select highest from public.catalog_price_summaries where product_id='agrupado-procesadores-dup-cpu') = 120,
  format('Resumen: %s', (select to_jsonb(s) from public.catalog_price_summaries s where product_id='agrupado-procesadores-dup-cpu'));
 -- 8. La reversión documentada devuelve las ofertas.
 insert into public.product_prices select (jsonb_populate_record(null::public.product_prices, offer)).*
  from public.catalog_merged_offer_archive where store_id='dup-store' on conflict do nothing;
 assert (select count(*) from public.product_prices where store_id='dup-store'
  and regexp_replace(regexp_replace(url,'^https://www[.]','https://'),'/$','')='https://dup.example/ryzen-5600gt') = 3, 'La reversión no devuelve las ofertas';
end $$;

-- Limpieza de los datos de prueba.
delete from public.price_alerts where user_id='00000000-0000-0000-0000-0000000000d1';
delete from public.catalog_inventory_listings where store_id='dup-store';
delete from public.catalog_merged_offer_archive where store_id='dup-store';
delete from public.products where id in ('agrupado-procesadores-dup-cpu','agrupado-perifericos-dup-cpu','dup-store-123-ryzen',
 'agrupado-almacenamiento-alert','agrupado-memoria-ram-alert');
delete from public.stores where id in ('dup-store','dup-other');
