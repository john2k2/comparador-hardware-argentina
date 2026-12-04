-- Tiendas de lectura compartida: todo su catálogo cada 20 h (04/12/2026).
--
-- Sesión de scrapers, con medición y visto bueno de capacidad de Catálogo.
-- La web sólo muestra ofertas con <=24 h, pero esta vista daba 168 h a lo que no es componente
-- (monitores, periféricos, notebooks...) y 72 h a gabinetes y refrigeración: esas ofertas quedaban
-- ocultas la mayor parte del tiempo. El 03/12 sólo el 21 % de las 67.178 ofertas disponibles tenía
-- <=24 h (MaxTecno 16 %, CompraGamer 15 %).
--
-- En las tiendas de lectura compartida (CompraGamer y Diamond leen el catálogo entero por corrida; el
-- lote Store API de WooCommerce lee 24 publicaciones por pedido) refrescar más seguido casi no suma
-- pedidos a la tienda: cuesta escritura en la base, 0,15-0,18 s por oferta. Medición de 48 corridas
-- del VPS: ~24.000 ofertas cada 20 h son ~600 por corrida (~100 s), dentro del tope de 700 de la fase
-- compartida (PR #103), y la rotación HTML conserva ~700 s de los 17 min. VPS holgado (carga 0,4).
--
-- Cambio: para esas tiendas, lo que caía en 72 h o 168 h pasa a 20 h con motivo 'shared-feed'. No
-- cambia 'unlisted' (va primero), seguimiento (3 h), interés (20 h) ni componentes (20 h, motivo
-- 'components', que es el que mide la meta de cobertura).
--
-- Guarda: la vista vigente debe ser la de 20261128170000 (tiene 'unlisted' y no 'shared-feed').
-- Idempotente. Revertir: recrear la vista de 20261128170000_retire_unlisted_offers.sql.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 definition text := pg_get_viewdef('public.catalog_refresh_policy'::regclass);
begin
 if strpos(definition, 'shared-feed') > 0 then
  raise notice 'SHARED_FEED_20H_ALREADY_APPLIED'; return;
 end if;
 if strpos(definition, 'unlisted') = 0 then raise exception 'SHARED_FEED_20H_UNEXPECTED_VIEW'; end if;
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
