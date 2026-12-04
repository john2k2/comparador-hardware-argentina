-- Tiendas de lectura compartida: todo su catálogo cada 20 h (04/12/2026).
--
-- La web oculta las ofertas con más de 24 h, pero la política daba 168 h a lo que no es componente
-- (72 h a gabinetes y refrigeración). En las tiendas que se refrescan por lectura compartida (feed o
-- lote Store API) estaban frescas, el 04/12, sólo 138 de 11.773 ofertas de esas dos categorías
-- (build-support 137 de 1.801; maintenance 1 de 9.972), contra 6.100 de 7.462 componentes.
--
-- Esas ofertas pasan a 20 h con motivo 'shared-feed'. Va después de tracked, analytics y components
-- (los componentes conservan su motivo y su meta) y antes de build-support y maintenance; no toca
-- 'unlisted'. Tiendas: compragamer, diamond, maxtecno, dinobyte, goldentechstore, auragamer, bithard,
-- clickgaming (la lista de claim_catalog_feed_refresh y WOO_SHARED_PRICE_STORE_IDS en TS).
--
-- Capacidad (48 corridas del VPS, 03-04/12): la fase compartida cuesta ~0,18 s por oferta. 11.773
-- cada 20 h son ~14.100 por día, ~300 por corrida, ~55 s de los 17 min. La sesión de scrapers baja
-- feedLimit a 700 por corrida en TS para que la rotación conserve ~700 s.
--
-- Guarda: la vista debe ser la vigente en producción el 04/12 (md5 de pg_get_viewdef); si ya trae
-- 'shared-feed', avisa y sigue. Revertir: recrear la vista de 20261128170000.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $migration$
begin
 if strpos(pg_get_viewdef('public.catalog_refresh_policy'::regclass), 'shared-feed') > 0 then
  raise notice 'SHARED_FEED_POLICY_ALREADY_APPLIED'; return;
 end if;
 if md5(pg_get_viewdef('public.catalog_refresh_policy'::regclass)) <> '6a3cbafc8b77f07d5ea9768e41ed4694' then
  raise exception 'SHARED_FEED_POLICY_UNEXPECTED';
 end if;
 execute $view$
create or replace view public.catalog_refresh_policy with (security_invoker = true) as
with tracked as (
  select product_id from public.user_favorites
  union select product_id from public.price_alerts where is_active = true
)
select pp.id offer_id, pp.product_id, pp.store_id, pp.url, pp.last_updated,
  case when q.last_result = 'no-observation' and q.failures >= 5 and q.next_attempt_at > now() + interval '1 day' then 168
    when t.product_id is not null then 3
    when coalesce(i.view_users,0) >= 5 or coalesce(i.outbound_users,0) >= 2 then 20
    when q.category in ('procesadores','tarjetas-graficas','memoria-ram','almacenamiento','motherboards','fuentes-alimentacion') then 20
    when pp.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore','auragamer','bithard','clickgaming') then 20
    when q.category in ('gabinetes','refrigeracion') then 72 else 168 end interval_hours,
  case when q.last_result = 'no-observation' and q.failures >= 5 and q.next_attempt_at > now() + interval '1 day' then 'unlisted'
    when t.product_id is not null then 'tracked'
    when coalesce(i.view_users,0) >= 5 or coalesce(i.outbound_users,0) >= 2 then 'analytics'
    when q.category in ('procesadores','tarjetas-graficas','memoria-ram','almacenamiento','motherboards','fuentes-alimentacion') then 'components'
    when pp.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore','auragamer','bithard','clickgaming') then 'shared-feed'
    when q.category in ('gabinetes','refrigeracion') then 'build-support' else 'maintenance' end reason,
  q.last_attempt_at, q.next_attempt_at, q.leased_until
from public.product_prices pp
join public.stores s on s.id = pp.store_id and s.is_active = true
left join tracked t on t.product_id = pp.product_id
left join public.catalog_refresh_interest i on i.product_id = pp.product_id and i.expires_at > now()
left join public.catalog_offer_refresh_state q on q.offer_id = pp.id
$view$;
end $migration$;
commit;
