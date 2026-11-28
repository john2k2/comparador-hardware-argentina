-- Inventario por sitemap Qloud: las tiendas Qloud se reclaman y sus fichas pendientes entran a la cola de detalle.
begin;
insert into public.stores(id,name,url,is_active) values ('black','BLACK','https://black.com.ar',true)
 on conflict(id) do update set is_active=true;
do $$
declare tok uuid := gen_random_uuid(); detail_tok uuid := gen_random_uuid(); claimed int;
begin
 assert public.claim_catalog_inventory('black', tok), 'BLACK no se reclama como inventario';
 assert not public.claim_catalog_inventory('mexx', gen_random_uuid()), 'Una tienda sin inventario no se reclama';
 update public.catalog_inventory_sources set last_scan_token = tok, last_success_at = now() where store_id = 'black';
 insert into public.catalog_inventory_listings(store_id, source_id, url, title, scan_token, last_seen_at)
 values ('black', '204675', 'https://black.com.ar/placas-de-video/geforce/placa-de-video-asus-204675.html', 'placa de video asus', tok, now());
 select count(*) into claimed from public.claim_catalog_inventory_details(detail_tok, 48) where store_id = 'black';
 assert claimed = 1, format('Ficha Qloud pendiente reclamada: %s', claimed);
end $$;
rollback;
