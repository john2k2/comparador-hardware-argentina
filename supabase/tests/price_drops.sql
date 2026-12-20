-- catalog_price_drops: baja real contra la mediana de 30 días, con historia suficiente y una fila por modelo.
-- Desde 20261206010000: el mínimo diario arrastra el último precio de cada tienda hasta 7 días, se exigen
-- 2 tiendas con oferta fresca y quedan fuera outlet, usado y reacondicionado.
begin;
insert into public.stores(id,name,url,is_active) values ('katech','Katech','https://katech.com.ar',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category,canonical_product_key) values
 ('drop-a','Procesador AMD Ryzen 7 7700X','7700X','procesadores','procesadores::cpu:ryzen77700x'),
 ('drop-a2','Micro AMD Ryzen 7 7700X AM5','7700X','procesadores','procesadores::cpu:ryzen77700x'),
 ('drop-flat','Procesador AMD Ryzen 5 7600','7600','procesadores','procesadores::cpu:ryzen57600'),
 ('drop-new','Procesador AMD Ryzen 5 9600X','9600X','procesadores','procesadores::cpu:ryzen59600x'),
 ('drop-solo','Procesador AMD Ryzen 9 9900X','9900X','procesadores','procesadores::cpu:ryzen99900x'),
 ('drop-carry','Procesador AMD Ryzen 7 9700X','9700X','procesadores','procesadores::cpu:ryzen79700x'),
 ('drop-oem','Procesador AMD Ryzen 5 5600 (OEM) S/Cooler','5600','procesadores','procesadores::cpu:ryzen55600');
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
 ('drop-a','mexx','https://www.mexx.com.ar/producto/drop-a',800,'in-stock',now()),
 ('drop-a2','venex','https://www.venex.com.ar/producto/drop-a2',900,'in-stock',now()),
 ('drop-flat','mexx','https://www.mexx.com.ar/producto/drop-flat',1000,'in-stock',now()),
 ('drop-new','mexx','https://www.mexx.com.ar/producto/drop-new',500,'in-stock',now()),
 ('drop-a','katech','https://katech.com.ar/producto/drop-a',850,'in-stock',now()),
 ('drop-flat','katech','https://katech.com.ar/producto/drop-flat',1000,'in-stock',now()),
 ('drop-new','katech','https://katech.com.ar/producto/drop-new',900,'in-stock',now()),
 ('drop-solo','mexx','https://www.mexx.com.ar/producto/drop-solo',500,'in-stock',now()),
 ('drop-carry','katech','https://katech.com.ar/producto/drop-carry',550,'in-stock',now()),
 ('drop-carry','mexx','https://www.mexx.com.ar/producto/drop-carry',1000,'in-stock',now()),
 ('drop-oem','katech','https://katech.com.ar/producto/drop-oem',500,'in-stock',now()),
 ('drop-oem','mexx','https://www.mexx.com.ar/producto/drop-oem',900,'in-stock',now());
-- Ocho días de historia a 1000 para drop-a, drop-a2 y drop-flat; drop-new sólo tiene dos días.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select pid, 'mexx', 'https://www.mexx.com.ar/producto/'||pid, 1000, 'in-stock', now() - (d||' days')::interval
from unnest(array['drop-a','drop-a2','drop-flat']) pid, generate_series(2,9) d;
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select 'drop-new', 'mexx', 'https://www.mexx.com.ar/producto/drop-new', 1000, 'in-stock', now() - (d||' days')::interval
from generate_series(2,3) d;
-- drop-solo: baja grande pero una sola tienda hoy, no cuenta.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select 'drop-solo', 'mexx', 'https://www.mexx.com.ar/producto/drop-solo', 1000, 'in-stock', now() - (d||' days')::interval
from generate_series(2,9) d;
-- drop-carry: katech no cambió su precio (una sola fila hace 9 días, a 600); mexx cambia todos los días a 1000.
-- Con el arrastre el típico es 600, no 1000: baja de 1 - 550/600 = 8,33 %, no 45 %.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at) values
 ('drop-carry','katech','https://katech.com.ar/producto/drop-carry',600,'in-stock',now() - interval '9 days');
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select 'drop-carry', 'mexx', 'https://www.mexx.com.ar/producto/drop-carry', 1000 + d, 'in-stock', now() - (d||' days')::interval
from generate_series(2,9) d;
-- drop-oem: baja con 2 tiendas, pero la ficha lleva variante en el nombre (regla temporal 4).
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
select 'drop-oem', 'mexx', 'https://www.mexx.com.ar/producto/drop-oem', 1000, 'in-stock', now() - (d||' days')::interval
from generate_series(2,9) d;
-- Un precio mal leído un solo día no mueve la mediana.
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at)
values ('drop-flat','mexx','https://www.mexx.com.ar/producto/drop-flat',10,'in-stock',now() - interval '5 days 2 hours');
do $$
declare got text[]; pct numeric;
begin
  set local role anon;
  select array_agg(product_id order by product_id) into got from public.catalog_price_drops(0.05, 5, 50) where product_id like 'drop-%';
  -- drop-a (-20 %) gana su modelo; drop-a2 (-10 %) es el mismo modelo; drop-flat no bajó; drop-new tiene poca
  -- historia; drop-solo tiene una sola tienda; drop-carry baja 8,33 % contra el típico arrastrado; drop-oem
  -- lleva variante en el nombre.
  assert got = array['drop-a','drop-carry'], format('Bajas: %s', got);
  select drop_pct into pct from public.catalog_price_drops(0.05, 5, 50) where product_id = 'drop-carry';
  assert pct = 0.0833, format('Baja de drop-carry con arrastre: %s', pct);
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
-- El mínimo relacionado se mantiene hasta el cambio de stock y nunca incluye hoy.
set local timezone = 'America/Argentina/Buenos_Aires';
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at) values
 ('drop-a2','venex','https://www.venex.com.ar/producto/drop-a2',850,'in-stock',current_date - 9),
 ('drop-a2','venex','https://www.venex.com.ar/producto/drop-a2',830,'out-of-stock',current_date - 2),
 ('drop-a2','venex','https://www.venex.com.ar/producto/drop-a2',100,'in-stock',current_date),
 ('drop-a2','venex','https://www.venex.com.ar/producto/otra-variante',50,'in-stock',current_date - 8);
do $$
declare r record;
begin
  set local role anon;
  select * into strict r from public.catalog_drop_references('[
    {"target":"drop-a","source_id":"drop-a","merchant":"mexx","link":"https://www.mexx.com.ar/producto/drop-a"},
    {"target":"drop-a","source_id":"drop-a2","merchant":"venex","link":"https://www.venex.com.ar/producto/drop-a2"},
    {"target":"drop-a","source_id":"drop-flat","merchant":"mexx","link":"https://www.mexx.com.ar/producto/drop-flat"},
    {"target":"drop-a","source_id":"drop-a2","merchant":"venex","link":"https://www.venex.com.ar/producto/otra-variante"}
  ]');
  assert r.product_id = 'drop-a' and r.typical = 850 and r.min30 = 850 and r.days = 9, format('Historial agrupado: %s', r);
  assert not exists(select 1 from public.catalog_drop_references('[
    {"target":"drop-new","source_id":"drop-new","merchant":"mexx","link":"https://www.mexx.com.ar/producto/drop-new"}
  ]')), 'Historial demasiado corto';
  reset role;
end $$;
rollback;
