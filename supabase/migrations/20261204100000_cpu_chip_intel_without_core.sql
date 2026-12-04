-- Procesadores Intel sin la palabra "Core" (04/12/2026).
--
-- catalog_chip('cpu') exigía "core i7 14700k"; parseCpuModelSignature (src/lib/product-identity.ts:265)
-- acepta "core" opcional: \b(?:core\s*)?i([3579])\s*(\d{4,5})([a-z]{0,2})\b. Títulos como
-- "Micro Intel I7-14700K 5.6Ghz 33Mb S.1700" (Maximus) daban null en catalog_exact_offer_attributes:
-- 76 CPU con prueba exacta guardada por TS, frescas y con stock, no eran comparables en SQL el 04/12.
-- El fixture de paridad (src/lib/quality/identity-parity.fixture.json) suma 5 de esos títulos.
--
-- catalog_chip la usan catalog_exact_offer_attributes, catalog_explicit_offer_conflict, la búsqueda
-- (search_catalog_page, catalog_matches_query, catalog_matches_prepared) y, por los atributos exactos,
-- catalog_group_key: se recalculan las claves de grupo guardadas de procesadores, como en
-- 20261201040000.
-- Guarda: el patrón debe aparecer una sola vez tal como está en producción. Idempotente.
-- Revertir: misma operación invertida y el mismo update de claves.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
do $migration$
declare
 chip regprocedure := 'public.catalog_chip(text,text)'::regprocedure;
 old_pattern constant text := $p$'\mcore\s*i([3579])\s*(\d{4,5})([a-z]{0,2})\M'$p$;
 new_pattern constant text := $p$'\m(?:core\s*)?i([3579])\s*(\d{4,5})([a-z]{0,2})\M'$p$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(chip) into definition;
 if strpos(definition, new_pattern) > 0 then raise notice 'CPU_INTEL_WITHOUT_CORE_ALREADY_APPLIED'; return; end if;
 occurrences := (length(definition) - length(replace(definition, old_pattern, ''))) / length(old_pattern);
 if occurrences <> 1 then raise exception 'CPU_INTEL_WITHOUT_CORE_UNEXPECTED (%)', occurrences; end if;
 execute replace(definition, old_pattern, new_pattern);
end $migration$;

update public.catalog_product_groups g set catalog_group = public.catalog_group_key(p.name, p.category)
from public.products p
where p.id = g.id and p.category = 'procesadores'
  and g.catalog_group is distinct from public.catalog_group_key(p.name, p.category);
commit;
