-- Publicaciones no publicadas: sólo se retiran con evidencia de que el parser de la tienda funciona.
-- Ejecutar después de las migraciones; no altera datos de producción.
begin;
insert into public.stores(id,name,url,is_active) values
 ('unlisted-ok','Unlisted OK','https://unlisted-ok.example',true),
 ('unlisted-broken','Unlisted Broken','https://unlisted-broken.example',true)
 on conflict(id) do update set is_active=true;
insert into public.products(id,name,model,category) values ('unlisted-cpu','Procesador AMD Ryzen 7600','7600','procesadores');
do $$
declare
 ghost uuid; recent uuid; blocked uuid; broken uuid; tok uuid; next_at timestamptz; pol record; cov jsonb;
 -- Prepara una oferta con fallos previos y un lease vigente para cerrarla con finish_catalog_refresh.
 prepare_offer constant text := 'insert into public.catalog_offer_refresh_state(offer_id,category,failures,last_result,lease_token,leased_until)
   values($1,''procesadores'',4,$2,$3,now()+interval ''20 minutes'')
   on conflict(offer_id) do update set category=excluded.category,failures=excluded.failures,last_result=excluded.last_result,
     lease_token=excluded.lease_token,leased_until=excluded.leased_until';
begin
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('unlisted-cpu','unlisted-ok','https://unlisted-ok.example/healthy',100,'in-stock',now()-interval '1 hour');
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('unlisted-cpu','unlisted-ok','https://unlisted-ok.example/ghost',100,'in-stock',now()-interval '30 days') returning id into ghost;
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('unlisted-cpu','unlisted-ok','https://unlisted-ok.example/recent',100,'in-stock',now()-interval '2 days') returning id into recent;
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('unlisted-cpu','unlisted-ok','https://unlisted-ok.example/blocked',100,'in-stock',now()-interval '30 days') returning id into blocked;
 insert into public.product_prices(product_id,store_id,url,price,stock,last_updated) values
  ('unlisted-cpu','unlisted-broken','https://unlisted-broken.example/ghost',100,'in-stock',now()-interval '30 days') returning id into broken;

 -- 1. Quinto 'no-observation', vieja y con la tienda sana: se retira una semana.
 tok := gen_random_uuid(); execute prepare_offer using ghost, 'no-observation', tok;
 assert public.finish_catalog_refresh(ghost, tok, 'no-observation'), 'No cierra la fantasma';
 select next_attempt_at into next_at from public.catalog_offer_refresh_state where offer_id = ghost;
 assert next_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', format('Espera fantasma: %s', next_at);
 select * into pol from public.catalog_refresh_policy where offer_id = ghost;
 assert pol.reason = 'unlisted' and pol.interval_hours = 168, format('Rótulo fantasma: %s %s', pol.reason, pol.interval_hours);

 -- 2. Vista hace 2 días: un mal día de la tienda no la retira.
 tok := gen_random_uuid(); execute prepare_offer using recent, 'no-observation', tok;
 assert public.finish_catalog_refresh(recent, tok, 'no-observation'), 'No cierra la reciente';
 select next_attempt_at into next_at from public.catalog_offer_refresh_state where offer_id = recent;
 assert next_at <= now() + interval '24 hours', format('Retira una reciente: %s', next_at);
 assert (select reason from public.catalog_refresh_policy where offer_id = recent) = 'components', 'La reciente sigue en la meta';

 -- 3. Un bloqueo (source-failed) no prueba que la publicación haya desaparecido.
 tok := gen_random_uuid(); execute prepare_offer using blocked, 'source-failed', tok;
 assert public.finish_catalog_refresh(blocked, tok, 'source-failed'), 'No cierra la bloqueada';
 select next_attempt_at into next_at from public.catalog_offer_refresh_state where offer_id = blocked;
 assert next_at <= now() + interval '24 hours', format('Retira una bloqueada: %s', next_at);

 -- 4. Tienda sin observaciones en 24 h (parser roto): no pierde su catálogo.
 tok := gen_random_uuid(); execute prepare_offer using broken, 'no-observation', tok;
 assert public.finish_catalog_refresh(broken, tok, 'no-observation'), 'No cierra la de tienda rota';
 select next_attempt_at into next_at from public.catalog_offer_refresh_state where offer_id = broken;
 assert next_at <= now() + interval '24 hours', format('Retira por parser roto: %s', next_at);
 assert (select reason from public.catalog_refresh_policy where offer_id = broken) = 'components', 'La de tienda rota sigue en la meta';

 -- 5. La cobertura muestra las retiradas aparte de los componentes.
 select jsonb_agg(g) into cov from jsonb_array_elements(public.catalog_refresh_coverage()) g where g->>'store_id' = 'unlisted-ok';
 assert exists (select 1 from jsonb_array_elements(cov) g where g->>'reason' = 'unlisted' and (g->>'total')::int = 1), format('Cobertura: %s', cov);
 assert (select sum((g->>'total')::int) from jsonb_array_elements(cov) g where g->>'reason' = 'components') = 3, format('Componentes: %s', cov);

 -- 6. Si vuelve a aparecer, vuelve sola a su motivo.
 tok := gen_random_uuid();
 update public.catalog_offer_refresh_state set lease_token = tok, leased_until = now() + interval '20 minutes' where offer_id = ghost;
 assert public.finish_catalog_refresh(ghost, tok, 'observed'), 'No cierra la reaparición';
 assert (select reason from public.catalog_refresh_policy where offer_id = ghost) = 'components', 'No vuelve a la meta';
end $$;
rollback;
