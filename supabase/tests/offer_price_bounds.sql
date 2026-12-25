-- Precios imposibles: no son comparables y los resúmenes se recalculan (migración 20261208130000).
-- Ejecutar después de las migraciones; no altera datos de producción (termina en rollback).
begin;
insert into public.stores(id,name,url,is_active) values ('bounds-store','Bounds','https://bounds.example',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values
 ('bounds-combo','Combo Teclado y Mouse Inalambrico Fantech','Fantech','perifericos'),
 ('bounds-gpu','Placa de Video GeForce RTX 5090 32GB','5090','tarjetas-graficas');
insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
 ('bounds-combo','bounds-store','https://bounds.example/combo-fantech',1399017490,'in-stock',now()),
 ('bounds-gpu','bounds-store','https://bounds.example/rtx-5090',10600000,'in-stock',now());
do $$
begin
 assert not public.catalog_offer_price_plausible(1399017490,'perifericos'), 'Acepta dos precios pegados';
 assert not public.catalog_offer_price_plausible(0,'procesadores'), 'Acepta precio cero';
 assert public.catalog_offer_price_plausible(49400000,'perifericos'), 'Rechaza una UPS legítima';
 assert public.catalog_offer_price_plausible(70000000,null), 'Rechaza sin categoría dentro del rango amplio';
 assert not public.catalog_offer_is_comparable(1399017490,'in-stock','https://bounds.example/combo-fantech',null,
  'Combo Teclado y Mouse Inalambrico Fantech','perifericos',null,'bounds-store'), 'La oferta imposible sigue comparable';
 assert public.catalog_offer_is_comparable(10600000,'in-stock','https://bounds.example/rtx-5090',null,
  'Placa de Video GeForce RTX 5090 32GB','tarjetas-graficas',null,'bounds-store'), 'La RTX 5090 dejó de ser comparable';
 perform public.sync_catalog_comparable_summary('bounds-combo');
 perform public.sync_catalog_comparable_summary('bounds-gpu');
 assert (select comparable_stats is null from public.catalog_price_summaries where product_id='bounds-combo'), 'El resumen muestra el precio imposible';
 assert (select (comparable_stats->>'lowest')::numeric = 10600000 from public.catalog_price_summaries where product_id='bounds-gpu'), 'El resumen perdió la RTX 5090';
 -- La oferta y su precio se conservan.
 assert (select price from public.product_prices where product_id='bounds-combo') = 1399017490, 'Se tocó la oferta';
end $$;
rollback;
