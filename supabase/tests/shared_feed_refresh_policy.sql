-- Tiendas de lectura compartida: lo que no es componente pasa a 20 h ('shared-feed'); los componentes
-- conservan su motivo y el resto de las tiendas sigue igual.
begin;
insert into public.stores(id,name,url,is_active) values
 ('compragamer','CompraGamer','https://compragamer.com',true),
 ('mexx','Mexx','https://www.mexx.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values
 ('prueba-politica-mouse','Mouse Logitech G203','G203','perifericos'),
 ('prueba-politica-gabinete','Gabinete Lian Li Lancool 207','207','gabinetes'),
 ('prueba-politica-cpu','Procesador AMD Ryzen 5 7600 AM5','7600','procesadores');
do $$
declare offer uuid; got record;
begin
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('prueba-politica-mouse','compragamer','https://compragamer.com/producto/mouse-g203',30000,'in-stock',now()),
  ('prueba-politica-gabinete','compragamer','https://compragamer.com/producto/gabinete-207',150000,'in-stock',now()),
  ('prueba-politica-cpu','compragamer','https://compragamer.com/producto/ryzen-5-7600',363000,'in-stock',now()),
  ('prueba-politica-mouse','mexx','https://www.mexx.com.ar/productos-rubro/mouse-g203',31000,'in-stock',now());
 insert into public.catalog_offer_refresh_state(offer_id,category)
 select pp.id, p.category from public.product_prices pp join public.products p on p.id=pp.product_id
 where pp.product_id like 'prueba-politica-%'
 on conflict(offer_id) do update set category=excluded.category;

 select interval_hours, reason into got from public.catalog_refresh_policy where url='https://compragamer.com/producto/mouse-g203';
 assert got.interval_hours = 20 and got.reason = 'shared-feed', format('Periférico de CompraGamer: %s %s', got.interval_hours, got.reason);
 select interval_hours, reason into got from public.catalog_refresh_policy where url='https://compragamer.com/producto/gabinete-207';
 assert got.interval_hours = 20 and got.reason = 'shared-feed', format('Gabinete de CompraGamer: %s %s', got.interval_hours, got.reason);
 select interval_hours, reason into got from public.catalog_refresh_policy where url='https://compragamer.com/producto/ryzen-5-7600';
 assert got.interval_hours = 20 and got.reason = 'components', format('Componente de CompraGamer conserva su motivo: %s %s', got.interval_hours, got.reason);
 select interval_hours, reason into got from public.catalog_refresh_policy where url='https://www.mexx.com.ar/productos-rubro/mouse-g203';
 assert got.interval_hours = 168 and got.reason = 'maintenance', format('Periférico de otra tienda sigue igual: %s %s', got.interval_hours, got.reason);
end $$;
rollback;
