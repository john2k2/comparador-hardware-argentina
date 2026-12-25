-- Sitemap: entre fichas agrupadas con la misma clave publica la más vieja, no la actualizada más
-- recientemente, y nunca una ficha que redirige (canonical_redirect_id).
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
 -- Sin redirecciones: gana la más vieja, aunque la nueva se actualizó después.
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got = array['agrupado-rank-vieja'], format('Sin redirecciones: %s', got);
 -- La vieja redirige a la nueva: se publica la nueva.
 update public.products set canonical_redirect_id = 'agrupado-rank-nueva' where id = 'agrupado-rank-vieja';
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got = array['agrupado-rank-nueva'], format('Con redirección: %s', got);
 assert public.count_indexable_sitemap_products() = (select count(*) from public.read_indexable_sitemap_products(0, 1000)), 'count coincide con la lectura';
 -- La ganadora suma las tiendas de su perdedora: con una sola tienda propia (mexx) y katech en la
 -- perdedora, sigue entrando al sitemap; sin la redirección no entraría.
 delete from public.product_prices where product_id = 'agrupado-rank-nueva' and store_id = 'katech';
 delete from public.product_prices where product_id = 'agrupado-rank-vieja' and store_id = 'mexx';
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got = array['agrupado-rank-nueva'], format('Tiendas sumadas de la perdedora: %s', got);
 assert public.count_indexable_sitemap_products() = (select count(*) from public.read_indexable_sitemap_products(0, 1000)), 'count coincide con tiendas sumadas';
 update public.products set canonical_redirect_id = null where id = 'agrupado-rank-vieja';
 select array_agg(id) into got from public.read_indexable_sitemap_products(0, 1000) where canonical_product_key = 'prueba::rank';
 assert got is null, format('Sin redirección, una tienda cada una: %s', got);
 update public.products set canonical_redirect_id = 'agrupado-rank-nueva' where id = 'agrupado-rank-vieja';
 -- Borrar el destino deja la redirección en null (no apunta a una ficha inexistente).
 delete from public.product_prices where product_id = 'agrupado-rank-nueva';
 delete from public.products where id = 'agrupado-rank-nueva';
 assert (select canonical_redirect_id from public.products where id = 'agrupado-rank-vieja') is null, 'on delete set null';
end $$;
rollback;
