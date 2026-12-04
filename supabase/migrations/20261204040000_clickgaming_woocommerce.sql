-- Click Gaming vuelve como WooCommerce, con lote de la Store API (04/12/2026).
--
-- Pedido de la sesión de scrapers para el PR #97 (apilado sobre #95). Estaba pausada desde
-- 20261127200000 (404 en todas las URLs: dejó Qloud). La activa y la suma a claim_catalog_inventory.
--
-- Guarda: la lista debe ser la que deja 20261204030000; si ya está aplicada, avisa y sigue. Idempotente.
-- Revertir: misma operación con la lista invertida e is_active=false.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

update public.stores set is_active = true, updated_at = now() where id = 'clickgaming';

do $migration$
declare
 claim regprocedure := 'public.claim_catalog_inventory(text,uuid)'::regprocedure;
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
end $migration$;
commit;
