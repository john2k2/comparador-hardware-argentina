-- AuraGamer, BitHard y Gaming Point nuevas; Gezatek reactivada en Qloud (04/12/2026).
--
-- Pedido de la sesión de scrapers para el PR #95. Gezatek estaba pausada desde 20261127200000
-- (301 y luego 404: migró sus URLs a Qloud). Gaming Point también es Qloud. AuraGamer y BitHard
-- tienen inventario propio, sin cola de fichas.
--
-- 1. Filas de las tiendas nuevas: sin fila, el inventario falla por la clave foránea (pasó con Diamond).
-- 2. Gezatek activa, con su dominio sin www.
-- 3. claim_catalog_inventory admite las cuatro tiendas.
-- 4. claim_catalog_inventory_details suma Gezatek y Gaming Point a la cola de fichas Qloud.
--
-- Guardas: cada lista se reemplaza sólo si coincide exactamente con la vigente en producción el
-- 04/12/2026; si ya está aplicada, avisa y sigue. Idempotente.
-- Revertir: misma operación con las listas invertidas, y is_active=false para las cuatro tiendas.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

insert into public.stores (id, name, url, color, logo, is_active) values
 ('auragamer', 'AuraGamer', 'https://auragamer.com.ar', '#a855f7', '/pixel-box.svg', true),
 ('bithard', 'BitHard', 'https://bithard.com.ar', '#22d3ee', '/pixel-box.svg', true),
 ('gamingpoint', 'Gaming Point', 'https://gamingpoint.com.ar', '#16a34a', '/pixel-box.svg', true)
on conflict (id) do nothing;

update public.stores set is_active = true, url = 'https://gezatek.com.ar', updated_at = now() where id = 'gezatek';

do $migration$
declare
 claim regprocedure := 'public.claim_catalog_inventory(text,uuid)'::regprocedure;
 details regprocedure := 'public.claim_catalog_inventory_details(uuid,integer)'::regprocedure;
 old_claim text := $$p_store_id not in ('compragamer','diamond','maxtecno','katech','dinobyte','goldentechstore','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel')$$;
 new_claim text := $$p_store_id not in ('compragamer','diamond','maxtecno','katech','dinobyte','goldentechstore','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel','auragamer','bithard','gezatek','gamingpoint')$$;
 old_details text := $$l.store_id in ('katech','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel')$$;
 new_details text := $$l.store_id in ('katech','hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel','gezatek','gamingpoint')$$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(claim) into definition;
 if strpos(definition, new_claim) > 0 then
  raise notice 'NEW_STORES_INVENTORY_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_claim, ''))) / length(old_claim);
  if occurrences <> 1 then raise exception 'NEW_STORES_INVENTORY_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_claim, new_claim);
 end if;

 select pg_get_functiondef(details) into definition;
 if strpos(definition, new_details) > 0 then
  raise notice 'NEW_STORES_DETAILS_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_details, ''))) / length(old_details);
  if occurrences <> 1 then raise exception 'NEW_STORES_DETAILS_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_details, new_details);
 end if;
end $migration$;
commit;
