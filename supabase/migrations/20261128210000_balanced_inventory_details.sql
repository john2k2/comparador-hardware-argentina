-- Cola de fichas de inventario repartida entre tiendas (28/11/2026).
--
-- El inventario Qloud registró 17.163 fichas (BLACK 6.827). La cola ordenaba sólo por título y
-- antigüedad: una tanda de 48 podía salir entera de BLACK, que pide Crawl-delay de 5 s, y en los
-- 90 s del paso cabían unas 18 fichas. Ahora cada tienda recibe su turno (la primera ficha de cada
-- tienda, luego la segunda...), con la misma prioridad de componentes dentro de la tienda; el
-- runner lee cada tienda en su propio carril, en paralelo.
--
-- Guarda: la definición vigente debe ser la del inventario Qloud (20261128190000). Mismas
-- condiciones de elegibilidad, lease de 10 minutos y límite de 60.
-- Revertir: recrear la definición de 20261002004619 con la lista de 20261128190000.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
begin
 if strpos(pg_get_functiondef('public.claim_catalog_inventory_details(uuid,integer)'::regprocedure), 'store_rank') > 0 then
  raise notice 'BALANCED_DETAILS_ALREADY_APPLIED'; return;
 end if;
 if strpos(pg_get_functiondef('public.claim_catalog_inventory_details(uuid,integer)'::regprocedure),
   $$l.store_id in ('katech','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel')$$) = 0 then
  raise exception 'BALANCED_DETAILS_UNEXPECTED';
 end if;
 execute $fn$
create or replace function public.claim_catalog_inventory_details(p_token uuid,p_limit integer default 48)
returns table(store_id text,source_id text,url text,title text)
language plpgsql security invoker set search_path=pg_catalog,public as $body$
begin
 if p_token is null or p_limit<1 or p_limit>60 then raise exception 'REFRESH_INVALID_DETAIL_CLAIM'; end if;
 return query with eligible as materialized (
 select l.store_id,l.source_id,
  row_number() over (partition by l.store_id
   order by (l.title ~* '^(micro|procesador|cpu|memoria|ram|mother|placa de video|tarjeta grafica|ssd|disco|fuente)') desc,
   l.last_detail_attempt_at nulls first,l.source_id) store_rank
 from public.catalog_inventory_listings l
 join public.catalog_inventory_sources s on s.store_id=l.store_id and s.last_scan_token=l.scan_token
 where l.product_id is null and l.store_id in ('katech','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel') and s.last_success_at>now()-interval '72 hours'
 and not exists(select 1 from public.product_prices pp where pp.store_id=l.store_id
  and regexp_replace(regexp_replace(pp.url,'^https://www[.]','https://'),'/$','')=regexp_replace(regexp_replace(l.url,'^https://www[.]','https://'),'/$',''))
 and l.next_detail_at<=now() and coalesce(l.detail_leased_until,'-infinity')<=now()
 ), turns as (
 select e.store_id,e.source_id,e.store_rank from eligible e order by e.store_rank,e.store_id limit p_limit*3
 ), candidates as (
 select l.store_id,l.source_id from public.catalog_inventory_listings l
 join turns t on t.store_id=l.store_id and t.source_id=l.source_id
 where coalesce(l.detail_leased_until,'-infinity')<=now()
 order by t.store_rank,l.store_id
 limit p_limit for update of l skip locked
 ), claimed as (
 update public.catalog_inventory_listings l set detail_lease_token=p_token,detail_leased_until=now()+interval '10 minutes',detail_started_at=now()
 from candidates c where l.store_id=c.store_id and l.source_id=c.source_id returning l.store_id,l.source_id,l.url,l.title
 ) select c.store_id,c.source_id,c.url,c.title from claimed c order by c.source_id;
end $body$
$fn$;
end $migration$;
commit;
