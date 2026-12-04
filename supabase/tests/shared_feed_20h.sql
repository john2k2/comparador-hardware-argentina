-- Ejecutar después de las migraciones; no altera datos de producción.
begin;
insert into public.stores(id,name,url,is_active) values
 ('maxtecno','MaxTecno','https://maxtecno.com.ar',true),
 ('mexx','Mexx','https://mexx.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values
 ('feed-mouse','Mouse Logitech G203','G203','perifericos'),
 ('feed-case','Gabinete Lian Li Lancool 216','216','gabinetes'),
 ('feed-cpu','Procesador AMD Ryzen 7600','7600','procesadores');
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
 ('feed-mouse','maxtecno','https://maxtecno.com.ar/feed/mouse-21h',100,'in-stock',now()-interval '21 hours'),
 ('feed-case','maxtecno','https://maxtecno.com.ar/feed/case-21h',100,'in-stock',now()-interval '21 hours'),
 ('feed-cpu','maxtecno','https://maxtecno.com.ar/feed/cpu-21h',100,'in-stock',now()-interval '21 hours'),
 ('feed-mouse','mexx','https://mexx.com.ar/feed/mouse-21h',100,'in-stock',now()-interval '21 hours'),
 ('feed-case','mexx','https://mexx.com.ar/feed/case-21h',100,'in-stock',now()-interval '21 hours');
do $$
begin
 assert (select interval_hours from public.catalog_refresh_policy where url = 'https://maxtecno.com.ar/feed/mouse-21h') = 20, 'Lectura compartida: periférico a 20 h';
 assert (select reason from public.catalog_refresh_policy where url = 'https://maxtecno.com.ar/feed/mouse-21h') = 'shared-feed';
 assert (select interval_hours from public.catalog_refresh_policy where url = 'https://maxtecno.com.ar/feed/case-21h') = 20, 'Lectura compartida: gabinete a 20 h';
 assert (select reason from public.catalog_refresh_policy where url = 'https://maxtecno.com.ar/feed/cpu-21h') = 'components', 'Los componentes conservan su motivo de cobertura';
 assert (select interval_hours from public.catalog_refresh_policy where url = 'https://mexx.com.ar/feed/mouse-21h') = 168, 'Otras tiendas: mantenimiento sin cambios';
 assert (select reason from public.catalog_refresh_policy where url = 'https://mexx.com.ar/feed/mouse-21h') = 'maintenance';
 assert (select interval_hours from public.catalog_refresh_policy where url = 'https://mexx.com.ar/feed/case-21h') = 72, 'Otras tiendas: gabinete sin cambios';
 assert not has_table_privilege('anon','public.catalog_refresh_policy','select'), 'La vista sigue privada';
end $$;
rollback;
