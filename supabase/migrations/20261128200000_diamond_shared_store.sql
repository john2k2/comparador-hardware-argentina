-- Diamond (diamondcomputacion.com.ar, VTEX) como fuente compartida contrastada (28/11/2026).
--
-- Su API pública de catálogo trae precio y disponibilidad. Contrastada con la ficha renderizada
-- (la ficha arma el precio con JavaScript desde esa API): Ryzen 7 5800X3D $876.200 y Tinta Epson 504
-- $36.400, iguales al precio principal visible; "En stock online" coincide con IsAvailable.
-- Una lectura del catálogo por corrida (unas 28 páginas) refresca todas sus ofertas, como CompraGamer.
--
-- Sólo amplía dos listas de tiendas, con guarda sobre la lista revisada. Idempotente.
-- Revertir: misma operación con las listas invertidas.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 feed regprocedure := 'public.claim_catalog_feed_refresh(uuid,integer)'::regprocedure;
 claim regprocedure := 'public.claim_catalog_inventory(text,uuid)'::regprocedure;
 old_feed text := $$v.store_id in ('compragamer','maxtecno','dinobyte','goldentechstore')$$;
 new_feed text := $$v.store_id in ('compragamer','diamond','maxtecno','dinobyte','goldentechstore')$$;
 old_claim text := $$p_store_id not in ('compragamer','maxtecno','katech',$$;
 new_claim text := $$p_store_id not in ('compragamer','diamond','maxtecno','katech',$$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(feed) into definition;
 if strpos(definition, new_feed) > 0 then
  raise notice 'DIAMOND_FEED_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_feed, ''))) / length(old_feed);
  if occurrences <> 1 then raise exception 'DIAMOND_FEED_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_feed, new_feed);
 end if;

 select pg_get_functiondef(claim) into definition;
 if strpos(definition, new_claim) > 0 then
  raise notice 'DIAMOND_INVENTORY_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, old_claim, ''))) / length(old_claim);
  if occurrences <> 1 then raise exception 'DIAMOND_INVENTORY_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, old_claim, new_claim);
 end if;
end $migration$;
commit;
