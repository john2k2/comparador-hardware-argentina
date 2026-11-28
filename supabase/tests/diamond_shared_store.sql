-- Diamond: fuente compartida (cola de feed) y con inventario diario.
begin;
insert into public.stores(id,name,url,is_active) values ('diamond','Diamond','https://www.diamondcomputacion.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values ('diamond-api-3267','Procesador AMD Ryzen 7 5800X3D AM4','5800X3D','procesadores');
do $$
declare offer uuid; claimed int;
begin
 assert public.claim_catalog_inventory('diamond', gen_random_uuid()), 'Diamond no se reclama como inventario';
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated)
 values ('diamond-api-3267','diamond','https://www.diamondcomputacion.com.ar/procesador-amd-ryzen-7-5800x3d-am4/p',876200,'in-stock',now()-interval '2 days')
 returning id into offer;
 insert into public.catalog_offer_refresh_state(offer_id,category) values(offer,'procesadores')
 on conflict(offer_id) do update set category=excluded.category, leased_until=null, lease_token=null, next_attempt_at='-infinity';
 select count(*) into claimed from public.claim_catalog_feed_refresh(gen_random_uuid(), 60) where store_id = 'diamond';
 assert claimed = 1, format('La oferta vencida de Diamond entra a la cola compartida: %s', claimed);
end $$;
rollback;
