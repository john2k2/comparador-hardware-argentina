-- catalog_price_drops: baja real contra la mediana de 30 días, con historia suficiente y una fila por modelo.
begin;
insert into public.products(id,name,model,category,canonical_product_key) values
 ('drop-a','Procesador AMD Ryzen 7 7700X','7700X','procesadores','procesadores::cpu:ryzen77700x'),
 ('drop-a2','Micro AMD Ryzen 7 7700X AM5','7700X','procesadores','procesadores::cpu:ryzen77700x'),
 ('drop-flat','Procesador AMD Ryzen 5 7600','7600','procesadores','procesadores::cpu:ryzen57600'),
 ('drop-new','Procesador AMD Ryzen 5 9600X','9600X','procesadores','procesadores::cpu:ryzen59600x');
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
 ('drop-a','mexx','https://www.mexx.com.ar/producto/drop-a',800,'in-stock',now()),
 ('drop-a2','venex','https://www.venex.com.ar/producto/drop-a2',900,'in-stock',now()),
 ('drop-flat','mexx','https://www.mexx.com.ar/producto/drop-flat',1000,'in-stock',now()),
 ('drop-new','mexx','https://www.mexx.com.ar/producto/drop-new',500,'in-stock',now());
-- Ocho días de historia a 1000 para drop-a, drop-a2 y drop-flat; drop-new sólo tiene dos días.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select pid, 'mexx', 'https://www.mexx.com.ar/producto/'||pid, 1000, 'in-stock', now() - (d||' days')::interval
from unnest(array['drop-a','drop-a2','drop-flat']) pid, generate_series(2,9) d;
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select 'drop-new', 'mexx', 'https://www.mexx.com.ar/producto/drop-new', 1000, 'in-stock', now() - (d||' days')::interval
from generate_series(2,3) d;
-- Un precio mal leído un solo día no mueve la mediana.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
values ('drop-flat','mexx','https://www.mexx.com.ar/producto/drop-flat',10,'in-stock',now() - interval '5 days 2 hours');
do $$
declare got text[]; pct numeric;
begin
  set local role anon;
  select array_agg(product_id order by product_id) into got from public.catalog_price_drops(0.05, 5, 50) where product_id like 'drop-%';
  -- drop-a (-20 %) gana su modelo; drop-a2 (-10 %) es el mismo modelo; drop-flat no bajó; drop-new tiene poca historia.
  assert got = array['drop-a'], format('Bajas: %s', got);
  select drop_pct into pct from public.catalog_price_drops(0.05, 5, 50) where product_id = 'drop-a';
  assert pct = 0.2, format('Baja de drop-a: %s', pct);
  begin
    perform public.catalog_price_drops(0, 5, 50);
    raise exception 'Aceptó una baja mínima de cero';
  exception when raise_exception then
    if sqlerrm <> 'PRICE_DROPS_INVALID_REQUEST' then raise; end if;
  end;
  reset role;
end $$;
rollback;
