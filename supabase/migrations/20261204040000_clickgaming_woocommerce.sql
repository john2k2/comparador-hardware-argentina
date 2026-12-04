-- Click Gaming vuelve como WooCommerce, con lote de la Store API (04/12/2026).
--
-- Pedido de la sesión de scrapers para el PR #97 (apilado sobre #95). Estaba pausada desde
-- 20261127200000 (404 en todas las URLs: dejó Qloud). La activa, la suma a claim_catalog_inventory y,
-- como el resto del lote Store API (WOO_SHARED_PRICE_STORE_IDS), a claim_catalog_feed_refresh.
--
-- Guardas: las listas deben ser las que dejan 20261204030000 (inventario) y 20261204035000 (feed);
-- si ya están aplicadas, avisa y sigue. Idempotente.
-- Revertir: misma operación con las listas invertidas e is_active=false.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

update public.stores set is_active = true, updated_at = now() where id = 'clickgaming';

do $migration$
declare
 claim regprocedure := 'public.claim_catalog_inventory(text,uuid)'::regprocedure;
 feed regprocedure := 'public.claim_catalog_feed_refresh(uuid,integer)'::regprocedure;
 old_feed text := $$v.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore','auragamer','bithard')$$;
 new_feed text := $$v.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore','auragamer','bithard','clickgaming')$$;
 old_claim text := $$'auragamer','bithard','gezatek','gamingpoint')$$;
 new_claim text := $$'auragamer','bithard','gezatek','gamingpoint','clickgaming')$$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(claim) into definition;
 if strpos(definition, new_claim) > 0 then
  raise notice 'CLICKGAMING_INVENTORY_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_claim, ''))) / length(old_claim);
  if occurrences <> 1 then raise exception 'CLICKGAMING_INVENTORY_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_claim, new_claim);
 end if;

 select pg_get_functiondef(feed) into definition;
 if strpos(definition, new_feed) > 0 then
  raise notice 'CLICKGAMING_FEED_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_feed, ''))) / length(old_feed);
  if occurrences <> 1 then raise exception 'CLICKGAMING_FEED_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_feed, new_feed);
 end if;
end $migration$;
commit;
