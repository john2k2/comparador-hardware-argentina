-- AuraGamer, BitHard, Gaming Point y Gezatek: inventario reclamable; sólo Gezatek y Gaming Point (Qloud)
-- entran a la cola de fichas.
begin;
insert into public.stores(id,name,url,is_active) values ('gezatek','Gezatek','https://gezatek.com.ar',true)
 on conflict(id) do update set is_active=true;
do $$
declare s text; tok uuid; claimed int;
begin
 assert (select count(*) from public.stores where id in ('auragamer','bithard','gamingpoint') and is_active) = 3,
  'Las tres tiendas nuevas existen y están activas';
 foreach s in array array['auragamer','bithard','gezatek','gamingpoint'] loop
  tok := gen_random_uuid();
  assert public.claim_catalog_inventory(s, tok), format('%s no se reclama como inventario', s);
  update public.catalog_inventory_sources set last_scan_token = tok, last_success_at = now() where store_id = s;
  insert into public.catalog_inventory_listings(store_id, source_id, url, title, scan_token, last_seen_at)
  values (s, 'prueba-1', format('https://%s.example/placa-de-video-prueba', s), 'placa de video prueba', tok, now());
 end loop;
 assert not public.claim_catalog_inventory('mexx', gen_random_uuid()), 'Una tienda sin inventario sigue sin reclamarse';
 select count(*) into claimed from public.claim_catalog_inventory_details(gen_random_uuid(), 48) where store_id in ('gezatek','gamingpoint');
 assert claimed = 2, format('Fichas de Gezatek y Gaming Point en la cola de detalle: %s', claimed);
 select count(*) into claimed from public.claim_catalog_inventory_details(gen_random_uuid(), 48) where store_id in ('auragamer','bithard');
 assert claimed = 0, format('AuraGamer y BitHard no usan la cola de fichas: %s', claimed);
end $$;
rollback;
