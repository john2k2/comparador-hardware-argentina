-- product_price_history: sólo publicaciones pedidas, con stock, de 90 días, incluida la clave canónica.
-- Ejecutar después de las migraciones; no altera datos de producción.
begin;
insert into public.stores(id,name,url,is_active) values ('hist-store','Hist Store','https://hist.example',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category,canonical_product_key) values
 ('hist-a','Placa de video RTX 5060','RTX 5060','tarjetas-graficas','rtx-5060-key'),
 ('hist-b','Placa de video RTX 5060 OC','RTX 5060','tarjetas-graficas','rtx-5060-key'),
 ('hist-other','Placa de video RTX 5070','RTX 5070','tarjetas-graficas','rtx-5070-key');
insert into public.price_history(product_id,store_id,offer_url,price,stock,recorded_at) values
 ('hist-a','hist-store','https://hist.example/a',100,'in-stock',now()-interval '1 day'),
 ('hist-a','hist-store','https://hist.example/a',90,'low-stock',now()-interval '40 days'),
 ('hist-a','hist-store','https://hist.example/a',10,'out-of-stock',now()-interval '2 days'),
 ('hist-a','hist-store','https://hist.example/a',50,'in-stock',now()-interval '120 days'),
 ('hist-a','hist-store','https://hist.example/no-pedida',20,'in-stock',now()-interval '1 day'),
 ('hist-b','hist-store','https://hist.example/b',95,'in-stock',now()-interval '3 days'),
 ('hist-other','hist-store','https://hist.example/b',30,'in-stock',now()-interval '3 days');
do $$
declare
 got numeric[];
begin
 set local role anon;
 select array_agg(price order by price) into got
 from public.product_price_history('hist-a', array['https://hist.example/a','https://hist.example/b']);
 -- 100 y 90 (a, con stock, ≤90 días) y 95 (b, misma clave canónica). Fuera: agotada, 120 días,
 -- URL no pedida y otra clave canónica.
 assert got = array[90,95,100]::numeric[], format('Historial: %s', got);
 begin
  select array_agg(price) into got from public.price_history;
  assert coalesce(cardinality(got),0) = 0, 'anon no debe leer la tabla';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.product_price_history('hist-a', '{}'::text[]);
  raise exception 'Aceptó una lista vacía';
 exception when raise_exception then
  if sqlerrm <> 'PRICE_HISTORY_INVALID_REQUEST' then raise; end if;
 end;
 reset role;
end $$;
rollback;
