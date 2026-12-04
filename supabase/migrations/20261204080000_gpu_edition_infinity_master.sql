-- Ediciones de GPU "infinity" y "master" en SQL, como en TS (04/12/2026).
--
-- src/lib/product-identity.ts:387 reconoce evo, advanced, ice, aero, infinity y master (desde e2b204e);
-- catalog_exact_offer_attributes y catalog_explicit_offer_conflict sólo evo, advanced, ice y aero.
-- Siete Gigabyte AORUS (RTX 5070, 5070 Ti y 5080 de black y compragamer) con prueba guardada por TS
-- ("master", "infinity", "ice-master") no pasaban en SQL. Lo encontró la verificación de paridad del
-- deploy de 20261204050000; la sesión de scrapers ubicó la causa.
--
-- Misma lista en las dos funciones; la edición sigue ordenada y unida con '-'.
-- Además la serie sale sin espacios ('red devil' -> 'reddevil'), como compactToken en pickVariant (TS):
-- una prueba guardada por TS para una RX 9070 XT Red Devil de LionTech nunca coincidía en SQL (latente:
-- hoy sin stock). catalog_explicit_offer_conflict compara la serie de los dos títulos con la misma
-- función o con el texto crudo de ambos, así que no necesita cambio.
-- Guardas: cada patrón debe aparecer una sola vez tal como está en producción. Idempotente.
-- Revertir: misma operación invertida.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 patches text[][] := array[
  array['public.catalog_exact_offer_attributes(text,text)',
   $p$regexp_matches(t,'\m(evo|advanced|ice|aero)\M','g')$p$,
   $p$regexp_matches(t,'\m(evo|advanced|ice|aero|infinity|master)\M','g')$p$],
  array['public.catalog_explicit_offer_conflict(text,text,text)',
   $p$'\m(evo|advanced|ice|aero)\M'$p$,
   $p$'\m(evo|advanced|ice|aero|infinity|master)\M'$p$],
  array['public.catalog_exact_offer_attributes(text,text)',
   $p$  memory:=(regexp_match(t,'\mo?(\d{1,2})\s*gb\M'))[1];
$p$,
   $p$  series:=replace(series,' ','');
  memory:=(regexp_match(t,'\mo?(\d{1,2})\s*gb\M'))[1];
$p$]];
 fn regprocedure;
 definition text;
 occurrences integer;
 i integer;
begin
 for i in 1..array_length(patches,1) loop
  fn := patches[i][1]::regprocedure;
  select pg_get_functiondef(fn) into definition;
  if strpos(definition, patches[i][3]) > 0 then
   raise notice 'GPU_EDITION_ALREADY_APPLIED %', fn;
   continue;
  end if;
  occurrences := (length(definition) - length(replace(definition, patches[i][2], ''))) / length(patches[i][2]);
  if occurrences <> 1 then raise exception 'GPU_EDITION_UNEXPECTED % (%)', fn, occurrences; end if;
  execute replace(definition, patches[i][2], patches[i][3]);
 end loop;
end $migration$;
commit;
