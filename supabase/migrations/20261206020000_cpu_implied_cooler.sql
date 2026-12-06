-- Cooler no declarado que igual se sabe «sin cooler» (06/12/2026).
--
-- Espejo de impliedCpuCoolerExcluded en src/lib/quality/offer-attribute-proof.ts (rama de Scrapers).
-- Cuando el título no dice nada del cooler, catalog_cpu_variant_attributes lo completa con 'excluded' si:
--   - el empaque es tray u OEM (nunca traen cooler), o
--   - el modelo está en CPU_BOX_WITHOUT_COOLER (src/lib/quality/cpu-box-cooler.ts): caja de fábrica sin
--     cooler según la ficha oficial de AMD o Intel, con la fuente en cada fila del archivo TS.
-- Un cooler declarado («sin», «con» o conflicto) siempre gana. Nunca se completa 'included'.
-- Fuera a propósito: 5800XT, 7900 y 7700 (desde el 1/8/2025 AMD vende cajas con y sin cooler).
--
-- catalog_cpu_variant_attributes la usan catalog_exact_offer_attributes (prueba exacta) y
-- catalog_explicit_offer_conflict, igual que cpuVariantAttributes en TS (prueba y conflictos).
-- catalog_offer_is_comparable acepta una prueba guardada con cooler '' si el esperado ahora es 'excluded',
-- ningún título declara el cooler (con, sin, no incluye, incluido, Wraith) y el resto coincide: espejo de
-- la excepción de attributeProofMatches (declaredCpuCooler). Sin esto, unas 405 CPU comparables frescas
-- dejaban de serlo hasta volver a revisarse (medido el 06/12 con rollback).
-- Simulación de Scrapers con las ofertas frescas del 06/12: pares ficha-tienda con prueba exacta
-- 3.894 -> 4.915. La paridad la vigila identity_parity_fixture.sql con el fixture de 115 casos.
-- Guarda: la expresión del cooler debe aparecer una sola vez tal como está en producción. Idempotente.
-- Revertir: misma operación invertida y drop function catalog_cpu_box_without_cooler.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

create or replace function public.catalog_cpu_box_without_cooler(p_text text)
returns boolean language plpgsql immutable parallel safe set search_path = pg_catalog, public as $fn$
declare chip text[] := public.catalog_chip(p_text, 'cpu');
begin
  return chip is not null and chip[1] <> 'unknown'
    and (chip[1] || ':' || chip[2] || ':' || chip[3]) = any (array['corei5:12600:k','corei5:12600:kf','corei5:13600:k','corei5:13600:kf','corei5:14600:k','corei5:14600:kf','corei7:12700:k','corei7:12700:kf','corei7:13700:k','corei7:13700:kf','corei7:14700:k','corei7:14700:kf','corei9:12900:k','corei9:12900:kf','corei9:13900:k','corei9:13900:kf','corei9:14900:k','corei9:14900:kf','ryzen5:5500:x3d','ryzen5:5600:x3d','ryzen5:7600:x','ryzen5:7600:x3d','ryzen5:9600:x','ryzen7:5700:x','ryzen7:5700:x3d','ryzen7:5800:x','ryzen7:5800:x3d','ryzen7:7700:x','ryzen7:7800:x3d','ryzen7:9700:x','ryzen7:9800:x3d','ryzen7:9850:x3d','ryzen9:5900:x','ryzen9:5900:xt','ryzen9:5950:x','ryzen9:7900:x','ryzen9:7900:x3d','ryzen9:7950:x','ryzen9:7950:x3d','ryzen9:9900:x','ryzen9:9900:x3d','ryzen9:9950:x','ryzen9:9950:x3d']);
end $fn$;

do $migration$
declare
 variant regprocedure := 'public.catalog_cpu_variant_attributes(text)'::regprocedure;
 old_cooler constant text := $p$'cooler',case when excluded and included then 'conflict' when excluded then 'excluded' when included then 'included' else '' end,$p$;
 new_cooler constant text := $p$'cooler',case when excluded and included then 'conflict' when excluded then 'excluded' when included then 'included'
   when packaging ~ '\m(tray|oem)\M' or public.catalog_cpu_box_without_cooler(t) then 'excluded' else '' end,$p$;
 definition text; occurrences integer;
begin
 select pg_get_functiondef(variant) into definition;
 if strpos(definition, 'catalog_cpu_box_without_cooler') > 0 then raise notice 'CPU_IMPLIED_COOLER_ALREADY_APPLIED'; return; end if;
 occurrences := (length(definition) - length(replace(definition, old_cooler, ''))) / length(old_cooler);
 if occurrences <> 1 then raise exception 'CPU_IMPLIED_COOLER_UNEXPECTED (%)', occurrences; end if;
 execute replace(definition, old_cooler, new_cooler);
end $migration$;

do $migration$
declare
 comparable regprocedure := 'public.catalog_offer_is_comparable(numeric,text,text,jsonb,text,text,jsonb,text)'::regprocedure;
 old_tail constant text := $p$jsonb_set(target_attributes,'{memoryType}','""'::jsonb)))$p$;
 new_tail constant text := $p$jsonb_set(target_attributes,'{memoryType}','""'::jsonb))
    or (p_category='procesadores' and p_review#>>'{proof,attributes,cooler}'='' and target_attributes->>'cooler'='excluded'
     and public.catalog_identity_text(p_name) !~ '\m(sin|no|s)\s+(cooler|disipador)\M|\mno\s+incluye\s+(cooler|disipador)\M|\m(con|c)\s+(cooler|disipador)\M|\m(cooler|disipador)\s+incluid[oa]\M|\mwraith\s+(stealth|spire|prism)\M'
     and public.catalog_identity_text(source->>'title') !~ '\m(sin|no|s)\s+(cooler|disipador)\M|\mno\s+incluye\s+(cooler|disipador)\M|\m(con|c)\s+(cooler|disipador)\M|\m(cooler|disipador)\s+incluid[oa]\M|\mwraith\s+(stealth|spire|prism)\M'
     and p_review#>'{proof,attributes}'=jsonb_set(target_attributes,'{cooler}','""'::jsonb)))$p$;
 definition text; occurrences integer;
begin
 select pg_get_functiondef(comparable) into definition;
 if strpos(definition, $p$'{proof,attributes,cooler}'$p$) > 0 then raise notice 'CPU_COOLER_LEGACY_PROOF_ALREADY_APPLIED'; return; end if;
 occurrences := (length(definition) - length(replace(definition, old_tail, ''))) / length(old_tail);
 if occurrences <> 1 then raise exception 'CPU_COOLER_LEGACY_PROOF_UNEXPECTED (%)', occurrences; end if;
 execute replace(definition, old_tail, new_tail);
end $migration$;

-- La clave de grupo de procesadores sale de los atributos exactos (catalog_group_key).
update public.catalog_product_groups g set catalog_group = public.catalog_group_key(p.name, p.category)
from public.products p
where p.id = g.id and p.category = 'procesadores'
  and g.catalog_group is distinct from public.catalog_group_key(p.name, p.category);
commit;
