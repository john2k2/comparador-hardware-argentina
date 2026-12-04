-- AuraGamer y BitHard en la cola compartida de la Store API de WooCommerce (04/12/2026).
--
-- Pedido de la sesión de scrapers para el PR #95: en TS, WOO_SHARED_PRICE_STORE_IDS suma auragamer y
-- bithard al lote de MaxTecno, Dinobyte y Golden Tech, que refresca precios por lote. Esta migración
-- las suma a claim_catalog_feed_refresh. Click Gaming va aparte (20261204040000, PR #97).
--
-- Guarda: la lista debe ser la vigente en producción el 04/12/2026; si ya está aplicada, avisa y sigue.
-- Revertir: misma operación con la lista invertida.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 feed regprocedure := 'public.claim_catalog_feed_refresh(uuid,integer)'::regprocedure;
 old_feed text := $$v.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore')$$;
 new_feed text := $$v.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore','auragamer','bithard')$$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(feed) into definition;
 if strpos(definition, new_feed) > 0 then
  raise notice 'WOO_FEED_NEW_STORES_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_feed, ''))) / length(old_feed);
  if occurrences <> 1 then raise exception 'WOO_FEED_NEW_STORES_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_feed, new_feed);
 end if;
end $migration$;
commit;
