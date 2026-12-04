-- AuraGamer y BitHard: sus ofertas vencidas entran a la cola compartida (lote Store API).
begin;
insert into public.products(id,name,model,category) values ('prueba-woo-lote','Procesador AMD Ryzen 5 7600 AM5','7600','procesadores');
do $$
declare s text; offer uuid; claimed int;
begin
 foreach s in array array['auragamer','bithard'] loop
  insert into public.product_prices(product_id,store_id,url,price,stock,last_updated)
  values ('prueba-woo-lote', s, format('https://%s.example/producto/ryzen-5-7600', s), 363000, 'in-stock', now()-interval '2 days')
  returning id into offer;
  insert into public.catalog_offer_refresh_state(offer_id,category) values(offer,'procesadores')
  on conflict(offer_id) do update set category=excluded.category, leased_until=null, lease_token=null, next_attempt_at='-infinity';
 end loop;
 select count(*) into claimed from public.claim_catalog_feed_refresh(gen_random_uuid(), 60) where store_id in ('auragamer','bithard');
 assert claimed = 2, format('Ofertas vencidas de AuraGamer y BitHard en la cola compartida: %s', claimed);
end $$;
rollback;
