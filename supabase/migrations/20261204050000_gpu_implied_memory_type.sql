-- Tipo de memoria implícito en placas de video (04/12/2026).
--
-- Espejo SQL de la regla de la sesión de scrapers en src/lib/quality/offer-attribute-proof.ts
-- (rama tarjetas-graficas). En una muestra de 1.100 ofertas frescas con stock, unas 25 de GPU quedaban
-- sin comparar sólo porque un título decía GDDR7/GDDR6 y el otro no lo mencionaba, cuando el chip ya
-- lo determina.
--
-- Sólo completa memoryType cuando el título no lo trae; nunca pisa un valor explícito:
--   RTX 5060, 5070, 5080 y 5090, sin sufijo o Ti  -> gddr7  (la 5050 de escritorio usa GDDR6: queda afuera)
--   RX 9060 XT y RX 9070 / 9070 XT                -> gddr6  (la 9060 sin XT queda afuera)
-- Cualquier otro chip sigue igual.
--
-- La función es IMMUTABLE y no la usa ningún índice, vista ni columna generada (revisado el 04/12 en
-- producción). La leen en cada consulta catalog_offer_is_comparable, catalog_explicit_offer_conflict y
-- catalog_group_key; el agrupado de GPU está apagado, así que no hay claves guardadas que recalcular.
--
-- Guarda: la línea de memoryType debe aparecer una sola vez tal como está en producción. Idempotente.
-- Revertir: quitar el bloque agregado (misma operación invertida).
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 attrs regprocedure := 'public.catalog_exact_offer_attributes(text,text)'::regprocedure;
 old_line text := $$  memory_type:=replace((regexp_match(t,'\m(gddr\s*[567]x?)\M'))[1],' ','');
$$;
 new_lines text := $$  memory_type:=replace((regexp_match(t,'\m(gddr\s*[567]x?)\M'))[1],' ','');
  if memory_type is null then
   memory_type:=case
    when chip[1]='rtx' and chip[2] in ('5060','5070','5080','5090') and chip[3] in ('','ti') then 'gddr7'
    when chip[1]='rx' and ((chip[2]='9060' and chip[3]='xt') or (chip[2]='9070' and chip[3] in ('','xt'))) then 'gddr6'
   end;
  end if;
$$;
 definition text;
 occurrences integer;
begin
 select pg_get_functiondef(attrs) into definition;
 if strpos(definition, 'then ''gddr7''') > 0 then
  raise notice 'GPU_IMPLIED_MEMORY_ALREADY_APPLIED';
  return;
 end if;
 occurrences := (length(definition) - length(replace(definition, old_line, ''))) / length(old_line);
 if occurrences <> 1 then raise exception 'GPU_IMPLIED_MEMORY_UNEXPECTED (%)', occurrences; end if;
 execute replace(definition, old_line, new_lines);
end $migration$;
commit;
