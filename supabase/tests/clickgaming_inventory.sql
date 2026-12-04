-- Click Gaming (WooCommerce): activa, con inventario reclamable y en la cola compartida del lote Store API.
begin;
insert into public.stores(id,name,url,is_active) values ('clickgaming','Click Gaming','https://clickgaming.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values ('prueba-clickgaming','Procesador AMD Ryzen 5 7600 AM5','7600','procesadores');
do $$
declare offer uuid; claimed int;
begin
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated)
 values ('prueba-clickgaming','clickgaming','https://clickgaming.com.ar/producto/ryzen-5-7600',363000,'in-stock',now()-interval '2 days')
 returning id into offer;
 insert into public.catalog_offer_refresh_state(offer_id,category) values(offer,'procesadores')
 on conflict(offer_id) do update set category=excluded.category, leased_until=null, lease_token=null, next_attempt_at='-infinity';
 select count(*) into claimed from public.claim_catalog_feed_refresh(gen_random_uuid(), 60) where store_id = 'clickgaming';
 assert claimed = 1, format('La oferta vencida de Click Gaming entra a la cola compartida: %s', claimed);
 assert public.claim_catalog_inventory('clickgaming', gen_random_uuid()), 'Click Gaming no se reclama como inventario';
 assert public.claim_catalog_inventory('auragamer', gen_random_uuid()), 'Las tiendas de 20261204030000 siguen reclamables';
end $$;
rollback;
