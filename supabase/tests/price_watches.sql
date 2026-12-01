-- price_watches_due: avisa bajo el objetivo o 5 % bajo la referencia, sin repetir en 24 h salvo otra baja.
begin;
insert into public.products(id,name,model,category) values ('watch-cpu','Procesador AMD Ryzen 7 7700X','7700X','procesadores');
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated)
values ('watch-cpu','mexx','https://www.mexx.com.ar/producto/watch-cpu',900,'in-stock',now());
insert into public.price_watches(product_id,channel,destination,target_price,baseline_price,confirmed_at) values
 ('watch-cpu','email','bajo@example.test',950,1000,now()),            -- objetivo cumplido
 ('watch-cpu','email','alto@example.test',800,1000,now()),            -- objetivo no cumplido
 ('watch-cpu','telegram','111',null,1000,now()),                      -- sin objetivo: -10 % de la referencia
 ('watch-cpu','telegram','222',null,920,now()),                       -- sin objetivo: sólo -2 %
 ('watch-cpu','email','sinconfirmar@example.test',950,1000,null),     -- sin confirmar
 ('watch-cpu','telegram',null,950,1000,now());                        -- Telegram sin vincular
insert into public.price_watches(product_id,channel,destination,target_price,baseline_price,confirmed_at,last_notified_at,last_notified_price) values
 ('watch-cpu','email','reciente@example.test',950,1000,now(),now()-interval '2 hours',905),   -- ya avisado, sin otra baja
 ('watch-cpu','email','bajomas@example.test',950,1000,now(),now()-interval '2 hours',940);    -- ya avisado, bajó 4 % más
do $$
declare got text[];
begin
  assert not has_table_privilege('anon','public.price_watches','select'), 'anon no lee suscripciones';
  select array_agg(destination order by destination) into got from public.price_watches_due(50) where product_id='watch-cpu';
  assert got = array['111','bajo@example.test','bajomas@example.test'], format('Avisos: %s', got);
end $$;
rollback;
