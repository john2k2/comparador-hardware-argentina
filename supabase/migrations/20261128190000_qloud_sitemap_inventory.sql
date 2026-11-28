-- Inventario por sitemap de las tiendas Qloud (28/11/2026).
--
-- HardGamers lista unas 5.000 publicaciones de BLACK y nosotros 417 (las que trajo la búsqueda por
-- categorías). El sitemap de cada tienda Qloud enumera todas sus fichas (BLACK: 7.251 URLs).
-- Como en Katech, el sitemap sólo acredita presencia: la ficha visible aporta precio y stock por
-- medio de claim_catalog_inventory_details (hasta 48 fichas por corrida, componentes primero).
--
-- Sólo amplía dos listas de tiendas. Si una función no contiene exactamente una vez la lista
-- revisada, se detiene sin tocar nada. Es idempotente.
-- Revertir: misma operación con las listas invertidas.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 claim regprocedure := 'public.claim_catalog_inventory(text,uuid)'::regprocedure;
 detail regprocedure := 'public.claim_catalog_inventory_details(uuid,integer)'::regprocedure;
 qloud constant text := $$'hypergaming','megasoft','noxie','rockethard','black','crosshair','netgaming','bracatech','mymcomputacion','compel'$$;
 old_claim text := $$p_store_id not in ('compragamer','maxtecno','katech','dinobyte','goldentechstore')$$;
 new_claim text := $$p_store_id not in ('compragamer','maxtecno','katech','dinobyte','goldentechstore',$$ || qloud || ')';
 old_detail text := $$l.store_id='katech'$$;
 new_detail text := $$l.store_id in ('katech',$$ || qloud || ')';
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(claim) into definition;
 if strpos(definition, new_claim) > 0 then
  raise notice 'QLOUD_INVENTORY_CLAIM_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_claim, ''))) / length(old_claim);
  if occurrences <> 1 then raise exception 'QLOUD_INVENTORY_CLAIM_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_claim, new_claim);
 end if;

 select pg_get_functiondef(detail) into definition;
 if strpos(definition, new_detail) > 0 then
  raise notice 'QLOUD_INVENTORY_DETAIL_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_detail, ''))) / length(old_detail);
  if occurrences <> 1 then raise exception 'QLOUD_INVENTORY_DETAIL_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_detail, new_detail);
 end if;
end $migration$;
commit;
