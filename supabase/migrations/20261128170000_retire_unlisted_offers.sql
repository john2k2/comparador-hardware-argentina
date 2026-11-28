-- Publicaciones que la tienda ya no muestra ("no publicadas"). Decisión de Jonathan del 28/11/2026.
--
-- Evidencia (VPS, 28/11/2026 15:00 UTC): 12.134 ofertas con last_result 'no-observation',
-- 5 a 10 fallos seguidos y más de 7 días sin observarse (5.984 eran componentes con stock).
-- La página carga, pero el producto ya no está: Logg y Mexx con publicaciones vistas por
-- última vez entre abril y junio. El backoff de finish_catalog_refresh tope 24 h las volvía a
-- pedir todos los días y se llevaban la mayor parte del cupo diario de la cola.
--
-- Regla: una oferta se retira cuando su intento termina en 'no-observation', acumula 5 fallos
-- o más, no se observa hace más de 7 días y su tienda sí tuvo alguna observación en las
-- últimas 24 h (el parser funciona: lo que falta es esa publicación). Una tienda con el parser
-- roto no pierde su catálogo: ninguna de sus ofertas pasa la última condición.
--   * se vuelve a revisar una vez por semana (next_attempt_at = ahora + 7 días);
--   * la vista la rotula 'unlisted' (168 h) y sale de los componentes de la meta, con su conteo
--     visible en el tablero como "No publicadas";
--   * una observación nueva la devuelve sola a su motivo (failures = 0).
-- No se borran ofertas, historial, favoritos ni alertas. 'source-failed' (bloqueos, 403, red)
-- no cuenta: no prueba que la publicación haya desaparecido.
--
-- Revertir: restaurar el ELSE de finish_catalog_refresh (20261001224357) y la vista de
-- 20261008231520; las ofertas retiradas vuelven a reintentarse a medida que venza su espera,
-- o de inmediato con update catalog_offer_refresh_state set next_attempt_at=now()
-- where next_attempt_at > now() + interval '1 day' and last_result = 'no-observation'.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

do $migration$
declare
 signature regprocedure := 'public.finish_catalog_refresh(uuid,uuid,text)'::regprocedure;
 definition text;
 old_else text := $$ELSE now()+make_interval(hours=>least(24,power(2,least(q.failures,5))::integer)) END,$$;
 new_else text := $$WHEN p_result='no-observation' AND q.failures+1>=5
      AND EXISTS(SELECT 1 FROM public.product_prices o WHERE o.id=q.offer_id AND o.last_updated<now()-interval '7 days')
      AND EXISTS(SELECT 1 FROM public.product_prices o JOIN public.product_prices h ON h.store_id=o.store_id
        WHERE o.id=q.offer_id AND h.last_updated>now()-interval '24 hours')
      THEN now()+interval '7 days'
    ELSE now()+make_interval(hours=>least(24,power(2,least(q.failures,5))::integer)) END,$$;
 occurrences integer;
begin
 select pg_get_functiondef(signature) into definition;
 if strpos(definition, $$THEN now()+interval '7 days'$$) > 0 then
  raise notice 'UNLISTED_FINISH_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_else, ''))) / length(old_else);
  if occurrences <> 1 then raise exception 'UNLISTED_FINISH_UNEXPECTED (%)', occurrences; end if;
  -- Conserva propietario, permisos y search_path de CREATE OR REPLACE.
  execute replace(definition, old_else, new_else);
 end if;
end $migration$;

do $migration$
begin
 if md5(pg_get_viewdef('public.catalog_refresh_policy'::regclass)) <> '4b99ee7c156a6c75ebef65e1de1cf5ea' then
  if strpos(pg_get_viewdef('public.catalog_refresh_policy'::regclass), 'unlisted') > 0 then
   raise notice 'UNLISTED_VIEW_ALREADY_APPLIED'; return;
  end if;
  raise exception 'UNLISTED_VIEW_UNEXPECTED';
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
    when q.category in ('gabinetes','refrigeracion') then 72 else 168 end interval_hours,
  case when q.last_result = 'no-observation' and q.failures >= 5 and q.next_attempt_at > now() + interval '1 day' then 'unlisted'
    when t.product_id is not null then 'tracked'
    when coalesce(i.view_users,0) >= 5 or coalesce(i.outbound_users,0) >= 2 then 'analytics'
    when q.category in ('procesadores','tarjetas-graficas','memoria-ram','almacenamiento','motherboards','fuentes-alimentacion') then 'components'
    when q.category in ('gabinetes','refrigeracion') then 'build-support' else 'maintenance' end reason,
  q.last_attempt_at, q.next_attempt_at, q.leased_until
from public.product_prices pp
join public.stores s on s.id = pp.store_id and s.is_active = true
left join tracked t on t.product_id = pp.product_id
left join public.catalog_refresh_interest i on i.product_id = pp.product_id and i.expires_at > now()
left join public.catalog_offer_refresh_state q on q.offer_id = pp.id
$view$;
end $migration$;

-- Las que ya cumplen la regla hoy no esperan a fallar otra vez: misma condición, sin leases activos.
-- La revisión semanal se reparte entre 6 y 8 días para no juntar miles de pedidos en una corrida.
update public.catalog_offer_refresh_state q
set next_attempt_at = greatest(q.next_attempt_at, now() + interval '6 days' + random() * interval '2 days')
from public.product_prices o
where o.id = q.offer_id
  and q.last_result = 'no-observation' and q.failures >= 5
  and coalesce(q.leased_until, '-infinity'::timestamptz) <= now()
  and o.last_updated < now() - interval '7 days'
  and exists (select 1 from public.product_prices h where h.store_id = o.store_id and h.last_updated > now() - interval '24 hours');
commit;
