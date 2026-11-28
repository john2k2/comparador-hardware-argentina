-- La cola de fichas reparte turnos entre tiendas: una tienda con miles de pendientes no acapara la tanda.
begin;
insert into public.stores(id,name,url,is_active) values
 ('black','BLACK','https://black.com.ar',true), ('netgaming','Net Gaming','https://netgaming.ar',true)
 on conflict(id) do update set is_active=true;
do $$
declare tok_black uuid := gen_random_uuid(); tok_net uuid := gen_random_uuid(); stores text[];
begin
 assert public.claim_catalog_inventory('black', tok_black) and public.claim_catalog_inventory('netgaming', tok_net), 'Sin reclamo de inventario';
 update public.catalog_inventory_sources set last_scan_token = case store_id when 'black' then tok_black else tok_net end, last_success_at = now()
  where store_id in ('black','netgaming');
 insert into public.catalog_inventory_listings(store_id, source_id, url, title, scan_token, last_seen_at) values
  ('black','1','https://black.com.ar/a-1.html','placa de video a',tok_black,now()),
  ('black','2','https://black.com.ar/b-2.html','placa de video b',tok_black,now()),
  ('black','3','https://black.com.ar/c-3.html','placa de video c',tok_black,now()),
  ('netgaming','9','https://netgaming.ar/z-9.html','mouse z',tok_net,now());
 select array_agg(store_id order by store_id) into stores from public.claim_catalog_inventory_details(gen_random_uuid(), 2);
 assert stores = array['black','netgaming'], format('Turnos por tienda: %s', stores);
end $$;
rollback;
