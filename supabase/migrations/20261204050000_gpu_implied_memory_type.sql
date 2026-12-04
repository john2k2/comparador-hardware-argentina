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
-- Tres funciones, igual que el lado TS (PR #100):
-- 1. catalog_exact_offer_attributes completa memoryType con la regla de arriba.
-- 2. catalog_offer_is_comparable acepta una prueba guardada con memoryType '' si ningún título trae el
--    tipo explícito y el resto coincide (attributeProofMatches en TS). Sin esto se ocultarían unas 224
--    GPU corroboradas hasta que se vuelvan a revisar.
-- 3. catalog_explicit_offer_conflict sigue comparando sólo el tipo explícito de cada título, como antes:
--    un GDDR6 escrito contra una ausencia no pasa a ser conflicto por el valor implícito.
--
-- catalog_exact_offer_attributes es IMMUTABLE y no la usa ningún índice, vista ni columna generada
-- (revisado el 04/12 en producción); catalog_group_key no mira GPU. No hay claves que recalcular.
--
-- Guardas: cada fragmento reemplazado debe aparecer una sola vez tal como está en producción. Idempotente.
-- Revertir: misma operación invertida en las tres funciones.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $migration$
declare
 patches text[][] := array[
  -- 1. Memoria implícita.
  array['public.catalog_exact_offer_attributes(text,text)',
   $p$  memory_type:=replace((regexp_match(t,'\m(gddr\s*[567]x?)\M'))[1],' ','');
$p$,
   $p$  memory_type:=replace((regexp_match(t,'\m(gddr\s*[567]x?)\M'))[1],' ','');
  if memory_type is null then
   memory_type:=case
    when chip[1]='rtx' and chip[2] in ('5060','5070','5080','5090') and chip[3] in ('','ti') then 'gddr7'
    when chip[1]='rx' and ((chip[2]='9060' and chip[3]='xt') or (chip[2]='9070' and chip[3] in ('','xt'))) then 'gddr6'
   end;
  end if;
$p$],
  -- 2. Pruebas guardadas antes de la memoria implícita.
  array['public.catalog_offer_is_comparable(numeric,text,text,jsonb,text,text,jsonb,text)',
   $p$ and p_review#>'{proof,attributes}'=target_attributes
$p$,
   $p$ and (p_review#>'{proof,attributes}'=target_attributes
    or (p_category='tarjetas-graficas' and p_review#>>'{proof,attributes,memoryType}'=''
     and public.catalog_identity_text(p_name) !~ '\mgddr\s*[567]x?\M'
     and public.catalog_identity_text(source->>'title') !~ '\mgddr\s*[567]x?\M'
     and p_review#>'{proof,attributes}'=jsonb_set(target_attributes,'{memoryType}','""'::jsonb)))
$p$],
  -- 3. Conflictos: sólo el tipo explícito.
  array['public.catalog_explicit_offer_conflict(text,text,text)',
   $p$   foreach key in array array['memory','brand','series','edition','fans','color','memoryType','clock'] loop
$p$,
   $p$   av:=replace((regexp_match(a,'\m(gddr\s*[567]x?)\M'))[1],' ',''); bv:=replace((regexp_match(b,'\m(gddr\s*[567]x?)\M'))[1],' ','');
   if av is not null and bv is not null and av<>bv then return true; end if;
   foreach key in array array['memory','brand','series','edition','fans','color','clock'] loop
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
   raise notice 'GPU_IMPLIED_MEMORY_ALREADY_APPLIED %', fn;
   continue;
  end if;
  occurrences := (length(definition) - length(replace(definition, patches[i][2], ''))) / length(patches[i][2]);
  if occurrences <> 1 then raise exception 'GPU_IMPLIED_MEMORY_UNEXPECTED % (%)', fn, occurrences; end if;
  execute replace(definition, patches[i][2], patches[i][3]);
 end loop;
end $migration$;
commit;
