-- Sitemap: entre fichas agrupadas con la misma clave publica la canónica (canonical_rank, después la más
-- vieja), no la actualizada más recientemente.
begin;
insert into public.stores(id,name,url,is_active) values ('katech','Katech','https://katech.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category,canonical_product_key,created_at,updated_at) values
 ('agrupado-rank-vieja','Placa de video prueba vieja','x','tarjetas-graficas','prueba::rank', now()-interval '30 days', now()-interval '1 day'),
 ('agrupado-rank-nueva','Placa de video prueba nueva','x','tarjetas-graficas','prueba::rank', now()-interval '2 days', now());
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated)
select pid, s, format('https://%s.example/%s', s, pid), 1000, 'in-stock', now()
from unnest(array['agrupado-rank-vieja','agrupado-rank-nueva']) pid, unnest(array['mexx','katech']) s;
do $$
declare got text[];
begin
 -- Sin rank: gana la más vieja, aunque la nueva se actualizó después.
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got = array['agrupado-rank-vieja'], format('Sin rank: %s', got);
 -- Con rank: gana la 0.
 update public.products set canonical_rank = case id when 'agrupado-rank-nueva' then 0 else 1 end where canonical_product_key = 'prueba::rank';
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got = array['agrupado-rank-nueva'], format('Con rank: %s', got);
 assert public.count_indexable_sitemap_products() = (select count(*) from public.read_indexable_sitemap_products(0, 1000)), 'count coincide con la lectura';
end $$;
rollback;
