-- Click Gaming (WooCommerce): activa y con inventario reclamable.
begin;
insert into public.stores(id,name,url,is_active) values ('clickgaming','Click Gaming','https://clickgaming.com.ar',true)
 on conflict(id) do update set is_active=true;
do $$
begin
 assert public.claim_catalog_inventory('clickgaming', gen_random_uuid()), 'Click Gaming no se reclama como inventario';
 assert public.claim_catalog_inventory('auragamer', gen_random_uuid()), 'Las tiendas de 20261204030000 siguen reclamables';
end $$;
rollback;
